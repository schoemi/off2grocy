document.addEventListener('DOMContentLoaded', async () => {
    const statusDiv = document.getElementById('status');
    const barcodeDisplay = document.getElementById('barcode-display');
    const importBtn = document.getElementById('import-btn');
    const settingsBtn = document.getElementById('settings-btn');
    const importImageChk = document.getElementById('chk-import-image');
    const shoppingListChk = document.getElementById('chk-add-shopping-list');
    let currentBarcode = null;

    // Load Checkbox state
    chrome.storage.local.get(['optImportImage', 'optAddToShoppingList'], (result) => {
        if (result.optImportImage !== undefined) importImageChk.checked = result.optImportImage;
        if (result.optAddToShoppingList !== undefined) shoppingListChk.checked = result.optAddToShoppingList;
    });

    settingsBtn.addEventListener('click', () => {
        if (chrome.runtime.openOptionsPage) {
            chrome.runtime.openOptionsPage();
        } else {
            window.open(chrome.runtime.getURL('options/options.html'));
        }
    });

    // Helper for status
    function setStatus(msg, color = '#666') {
        statusDiv.textContent = msg;
        statusDiv.style.color = color;
    }

    // Check current tab for Barcode
    chrome.tabs.query({active: true, currentWindow: true}, (tabs) => {
        const tab = tabs[0];
        if (!tab || !tab.url) return;

        // Regex for Open Food Facts URLs
        // Matches .../product/12345/name or .../produkt/12345/name
        const match = tab.url.match(/(?:product|produkt)\/(\d+)/);
        
        if (match && match[1]) {
            currentBarcode = match[1];
            barcodeDisplay.textContent = currentBarcode;
            barcodeDisplay.style.fontWeight = 'bold';
            importBtn.disabled = false;
            setStatus("Produkt erkannt. Bereit zum Import.");
        } else {
            setStatus("Kein Open Food Facts Produkt erkannt.", "orange");
            barcodeDisplay.textContent = "-";
        }
    });

    // Handle Import Click
    importBtn.addEventListener('click', () => {
        if (!currentBarcode) return;

        const doImportImage = importImageChk.checked;
        const doAddToShoppingList = shoppingListChk.checked;

        // Save preference
        chrome.storage.local.set({ 
            optImportImage: doImportImage,
            optAddToShoppingList: doAddToShoppingList
        });

        importBtn.disabled = true;
        importBtn.textContent = "Läuft...";
        setStatus("Sende Daten an Grocy..."); // Default uses grey (#666)

        chrome.runtime.sendMessage(
            { 
                action: "import_product", 
                barcode: currentBarcode, 
                importImage: doImportImage, 
                addToShoppingList: doAddToShoppingList 
            },
            (response) => {
                importBtn.disabled = false;
                importBtn.textContent = "Importieren";

                if (chrome.runtime.lastError) {
                    setStatus("Fehler: " + chrome.runtime.lastError.message, "red");
                    return;
                }

                if (response && response.status === "success") {
                    const typeText = response.data.type === 'created' ? 'angelegt' : 'aktualisiert';
                    setStatus(`Erfolg! "${response.data.name}" wurde ${typeText}.`, "green");
                } else {
                    setStatus("Fehler: " + (response ? response.message : "Unbekannt"), "red");
                }
            }
        );
    });
});
