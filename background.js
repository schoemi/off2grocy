// Background Service Worker
// Handles API calls and centralized logic

console.log("Grocy OFF Extension: Background Worker started.");

// Logger Helper with Queue to prevent Race Conditions
let logQueue = Promise.resolve();

async function logMessage(msg, type = 'info') {
    const timestamp = new Date().toLocaleTimeString();
    const entry = `[${timestamp}] [${type.toUpperCase()}] ${msg}`;
    console.log(entry); // Console

    // Enqueue storage operation
    logQueue = logQueue.then(async () => {
        try {
            const data = await chrome.storage.local.get(['logs']);
            let logs = data.logs || [];
            logs.push(entry);
            if (logs.length > 50) logs = logs.slice(-50); // Keep last 50
            await chrome.storage.local.set({ logs });
        } catch (e) {
            console.error("Logging failed", e);
        }
    });
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "import_product") {
        logMessage(`Start Import für Barcode: ${request.barcode} (Bild-Import: ${request.importImage})`);
        
        handleImport(request.barcode, request.importImage, request.addToShoppingList)
            .then(result => {
                logMessage(`Import erfolgreich: ${result.name}`, 'success');
                sendResponse({ status: "success", data: result });
            })
            .catch(error => {
                logMessage(`Import Fehler: ${error.message}`, 'error');
                sendResponse({ status: "error", message: error.message });
            });
        
        return true; // Keep channel open for async response
    }
});

async function handleImport(barcode, importImage, addToShoppingList) {
    // 1. Load Configuration
    const config = await chrome.storage.sync.get(['grocyUrl', 'grocyKey', 'quWeight', 'quVolume', 'quUnit', 'quFallback', 'defaultQuId', 'defaultLocationId', 'preferredLanguage']);
    
    // Config Migration / Fallback logic
    const quFallback = config.quFallback || config.defaultQuId;
    const quWeight = config.quWeight || quFallback; 
    const quVolume = config.quVolume || quFallback;
    const quUnit = config.quUnit || quFallback;

    logMessage(`Konfiguration geladen: QU_FB=${quFallback}, Loc=${config.defaultLocationId}, Lang=${config.preferredLanguage}`);

    if (!config.grocyUrl || !config.grocyKey || !quFallback) {
        throw new Error("Konfiguration fehlt! Bitte Einstellungen prüfen.");
    }

    const GROCY_API_URL = config.grocyUrl.replace(/\/$/, "");
    const GROCY_API_KEY = config.grocyKey;

    // 2. Fetch data from Open Food Facts
    const offResponse = await fetch(`https://world.openfoodfacts.org/api/v2/product/${barcode}`);
    if (!offResponse.ok) {
        throw new Error(`Open Food Facts API Fehler: ${offResponse.status}`);
    }
    const offData = await offResponse.json();

    if (offData.status === 0 || !offData.product) {
        throw new Error("Produkt in Open Food Facts nicht gefunden.");
    }

    const productData = offData.product;
    const lang = config.preferredLanguage || 'de';
    // Prioritize configured language
    const productName = productData['product_name_' + lang] || productData.product_name || "Unbekanntes Produkt";
    
    // Unit Logic
    // We try to determine the best QU ID based on OFF data and user config
    let quId = quFallback;
    let factor = 1; // Unused for Create Product but good for logic

    const rawUnit = (productData.product_quantity_unit || productData.quantity_unit || "").toLowerCase();
    
    // Weight
    if (['g', 'kg', 'mg', 'oz', 'lb'].includes(rawUnit)) {
        quId = quWeight;
    } 
    // Volume
    else if (['ml', 'l', 'cl', 'dl', 'fl-oz'].includes(rawUnit)) {
        quId = quVolume;
    } 
    // Unit / Fallback
    else {
        // If OFF doesn't give a unit, or says something weird, we stick to Unit or Fallback
        quId = quUnit !== quFallback ? quUnit : quFallback;
    }

    logMessage(`Einheiten-Logik: OFF-Unit='${rawUnit}' -> Grocy-ID=${quId}`);

    const calories = productData.nutriments ? (productData.nutriments["energy-kcal_100g"] || 0) : 0;
    const imageUrl = productData.image_url || productData.image_front_url; 
    
    // 3. Check if product exists in Grocy
    const checkUrl = new URL(`${GROCY_API_URL}/api/objects/product_barcodes`);
    checkUrl.searchParams.append('query[]', `barcode=${barcode}`);

    logMessage(`Prüfe Grocy auf existierenden Barcode...`);

    const checkResponse = await fetch(checkUrl.toString(), {
        headers: { "GROCY-API-KEY": GROCY_API_KEY }
    });

    if (!checkResponse.ok) {
        throw new Error(`Grocy Barcode Check Fehler (${checkResponse.status})`);
    }

    const existingBarcodes = await checkResponse.json();
    
    if (existingBarcodes && existingBarcodes.length > 0) {
        // UPDATE EXISTING PRODUCT
        const product_id = existingBarcodes[0].product_id;
        logMessage(`Barcode gefunden. Produkt ID: ${product_id}. Lade aktuelle Daten...`);

        // Need to fetch current product data
        const productRes = await fetch(`${GROCY_API_URL}/api/objects/products/${product_id}`, {
            headers: { "GROCY-API-KEY": GROCY_API_KEY }
        });
        
        if (!productRes.ok) throw new Error("Konnte existierendes Produkt nicht laden.");
        const existingProduct = await productRes.json();

        // Handle Image Upload if requested
        let pictureFileName = existingProduct.picture_file_name;
        if (importImage && imageUrl) {
            logMessage(`Debug: Rufe uploadImage auf...`);
            const uploaded = await uploadImage(imageUrl, barcode, GROCY_API_URL, GROCY_API_KEY);
            logMessage(`Debug: uploadImage returned: ${uploaded}`);
            
            // ONLY update filename if upload was successful (returns string) and different
            if (uploaded) {
                pictureFileName = uploaded;
            } else {
                logMessage('Debug: Uploaded war null/falsy, behalte alten Dateinamen.');
            }
        }

        const updatePayload = {
            name: productName,
            calories: Number(calories) || 0,
            picture_file_name: pictureFileName,
            qu_id_purchase: Number(existingProduct.qu_id_purchase),
            qu_id_stock: Number(existingProduct.qu_id_stock),
            location_id: Number(existingProduct.location_id)
        };

        logMessage(`Update Payload: Pic=${pictureFileName}, Loc=${updatePayload.location_id}`);

        const updateUrl = `${GROCY_API_URL}/api/objects/products/${product_id}`;
        const updateRes = await fetch(updateUrl, {
            method: 'PUT',
            headers: {
                "GROCY-API-KEY": GROCY_API_KEY,
                "Content-Type": "application/json"
            },
            body: JSON.stringify(updatePayload)
        });

        if (!updateRes.ok) throw new Error(`Fehler beim Aktualisieren: ${updateRes.status}`);
        
        if (addToShoppingList) {
            await addProductToShoppingList(product_id, GROCY_API_URL, GROCY_API_KEY);
        }

        return { type: 'updated', name: productName };

    } else {
        // CREATE NEW PRODUCT
        logMessage("Barcode nicht bekannt. Erstelle neues Produkt...");

        // Handle Image Upload if requested
        let pictureFileName = null;
        if (importImage && imageUrl) {
            pictureFileName = await uploadImage(imageUrl, barcode, GROCY_API_URL, GROCY_API_KEY);
        }

        const newPayload = {
            name: productName,
            picture_file_name: pictureFileName,
            qu_id_purchase: Number(quId),
            qu_id_stock: Number(quId),
            location_id: Number(config.defaultLocationId) || 1,
            calories: Number(calories) || 0,
            min_stock_amount: 0,
            default_best_before_days: 0, 
            default_best_before_days_after_open: 0, 
            default_best_before_days_after_freezing: 0,
            default_best_before_days_after_thawing: 0,
            due_type: 1, 
            active: 1
        };

        logMessage(`Create Payload: Pic=${pictureFileName}, Loc=${newPayload.location_id}`);

        const createUrl = `${GROCY_API_URL}/api/objects/products`;
        const createRes = await fetch(createUrl, {
            method: 'POST',
            headers: {
                "GROCY-API-KEY": GROCY_API_KEY,
                "Content-Type": "application/json"
            },
            body: JSON.stringify(newPayload)
        });

        if (!createRes.ok) {
            const errText = await createRes.text();
            throw new Error(`Fehler beim Erstellen des Produkts: ${errText.substring(0, 100)}`);
        }

        const createdProduct = await createRes.json();
        const newProductId = createdProduct.created_object_id;
        logMessage(`Produkt erstellt (ID: ${newProductId}). Füge Barcode hinzu...`);

        // ADD BARCODE TO PRODUCT
        const barcodePayload = {
            product_id: newProductId,
            barcode: barcode
        };

        const barcodeRes = await fetch(`${GROCY_API_URL}/api/objects/product_barcodes`, {
            method: 'POST',
            headers: {
                "GROCY-API-KEY": GROCY_API_KEY,
                "Content-Type": "application/json"
            },
            body: JSON.stringify(barcodePayload)
        });

        if (addToShoppingList) {
            await addProductToShoppingList(newProductId, GROCY_API_URL, GROCY_API_KEY);
        }

        return { type: 'created', name: productName };
    }
}

async function addProductToShoppingList(productId, grocyUrl, grocyKey) {
    if (!productId) return;
    logMessage(`Füge Produkt ${productId} zur Einkaufsliste hinzu...`);
    const payload = {
        product_id: parseInt(productId),
        product_amount: 1,
        list_id: 1 // Default list
    };
    
    try {
        const res = await fetch(`${grocyUrl}/api/stock/shoppinglist/add-product`, {
             method: 'POST',
             headers: {
                 "GROCY-API-KEY": grocyKey,
                 "Content-Type": "application/json"
             },
             body: JSON.stringify(payload)
        });
        if (res.ok) {
            logMessage('Produkt erfolgreich auf Einkaufsliste gesetzt.', 'success');
        } else {
            const txt = await res.text();
            let errMsg = txt;
            try { errMsg = JSON.parse(txt).error_message || txt; } catch(e){}
            logMessage(`Fehler beim Setzen auf Einkaufsliste: ${errMsg}`, 'warn');
        }
    } catch (e) {
        logMessage(`Shopping List Request Error: ${e.message}`, 'error');
    }
}

// Helper function to upload image to Grocy
async function uploadImage(imageUrl, barcode, grocyUrl, grocyKey) {
    if (!imageUrl) return null;
    
    try {
        logMessage(`Versuche Bild-Download von: ${imageUrl}`);
        const imgRes = await fetch(imageUrl);
        if (!imgRes.ok) {
            logMessage(`Bild-Download fehlgeschlagen: ${imgRes.status}`, 'warn');
            return null;
        }
        
        const blob = await imgRes.blob();
        
        // Determine extension & Clean Content-Type
        let ext = 'jpg';
        const rawContentType = imgRes.headers.get('content-type');
        let contentType = 'application/octet-stream';

        if (rawContentType) {
            contentType = rawContentType.split(';')[0].trim().toLowerCase(); // Remove charset etc.
            
            if (contentType === 'image/png') ext = 'png';
            else if (contentType === 'image/webp') ext = 'webp';
            else if (contentType === 'image/jpeg') ext = 'jpg';
            else if (contentType === 'image/jpg') ext = 'jpg';
        }
        
        // Use standard filename format with prefix to ensure validity
        const fileName = `${barcode.trim()}.${ext}`; 

        logMessage(`Upload startet: Name=${fileName}, Type=${contentType}, Size=${blob.size}`);

        // Grocy API expects Base64 encoded filename in the URL
        const encodedFileName = btoa(fileName);
        const uploadUrl = `${grocyUrl}/api/files/productpictures/${encodedFileName}`;
        
        const uploadRes = await fetch(uploadUrl, {
            method: 'PUT',
            headers: {
                "GROCY-API-KEY": grocyKey,
                "Content-Type": contentType
            },
            body: blob
        });

        if (uploadRes.ok) {
            logMessage(`Bild erfolgreich hochgeladen: ${fileName}`);
            return fileName;
        } else {
            const err = await uploadRes.text();
            // Try to extract JSON message
            let errMsg = err;
            try { errMsg = JSON.parse(err).error_message || err; } catch(e){}
            
            logMessage(`Bild-Upload fehlgeschlagen (${uploadRes.status}): ${errMsg}`, 'warn');
            return null;
        }
    } catch (e) {
        logMessage(`Fehler beim Bild-Upload: ${e.message}`, 'warn');
        return null;
    }
}
