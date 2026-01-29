# Produktidee:

Browser-Extension für Chrome & Firefox um Produktdaten von der Open Food Facts Seite in eine konfigurierte Grocy Installation zu importieren

Die Machbarkeit ist **zu 100% gegeben**, da sowohl Open Food Facts (OFF) als auch Grocy gut dokumentierte REST-APIs besitzen.

Hier ist die Prüfung deiner Idee und ein detailliertes technisches Konzept.

---

### 1. Prüfung der Idee & Herausforderungen

Bevor wir in den Code gehen, müssen wir drei logische Hürden betrachten, die im Konzept gelöst werden müssen:

1. **Mengeneinheiten (Quantity Units):** Grocy erzwingt beim Anlegen eines Produkts eine `qu_id_purchase` (Einkaufseinheit) und `qu_id_stock` (Bestandseinheit). OFF liefert Strings (z.B. "300g" oder "1 Liter"). Das Plugin muss wissen, welche ID in deiner Grocy-Installation "Gramm" oder "Stück" entspricht.
* *Lösung:* In den Plugin-Einstellungen muss der User eine "Standard-Einheit" (z.B. Stück) auswählen können, oder das Plugin versucht, Einheiten intelligent zu mappen.


2. **Barcode-Erkennung:** Wir müssen sicherstellen, dass wir den Barcode korrekt aus der URL oder dem DOM der OFF-Seite extrahieren.
3. **CORS (Cross-Origin Resource Sharing):** Da das Plugin von einer Domain (`openfoodfacts.org`) auf eine andere (dein Server) zugreift, muss das Plugin als Browser-Extension die entsprechenden `host_permissions` im Manifest haben, um CORS-Fehler zu umgehen.

---

### 2. Technisches Konzept (Browser Extension Manifest V3)

Wir nutzen den modernen **Manifest V3** Standard.

#### A. Architektur-Komponenten

1. **Popup (UI):** Ein kleines Fenster beim Klick auf das Icon. Zeigt Status an ("Lade Daten...", "Erfolg", "Fehler") und bietet Zugriff auf die Einstellungen.
2. **Options Page (Einstellungen):** Hier speicherst du:
* Grocy URL (z.B. `https://grocy.meinserver.de`)
* Grocy API Key
* OFF User/Passwort (optional, OFF API ist für *Lesen* offen, aber Auth ist gut für Limits)
* *Wichtig:* Mapping-Einstellungen (z.B. Standard `qu_id` für neue Produkte).


3. **Content Script:** Läuft auf `world.openfoodfacts.org`. Es liest nur den Barcode aus der URL oder der Seite.
4. **Background Service Worker:** Führt die eigentlichen API-Calls durch, um die Geschäftslogik zentral zu halten und CORS-Probleme zu minimieren.

#### B. Datenfluss-Diagramm

1. **User:** Klickt Extension-Icon auf `.../product/12345678/nutella`.
2. **Extension:** Extrahiert EAN `12345678` aus der URL.
3. **Extension -> OFF API:** `GET /api/v2/product/12345678`.
4. **Extension:** Empfängt JSON (Name, Kalorien, Bild-URL).
5. **Extension -> Grocy API:** `GET /api/objects/products?query[]=barcode=12345678`.
6. **Logik-Weiche:**
* *Fall A (Produkt existiert nicht):*
* Mapping der OFF-Felder auf Grocy-Felder.
* `POST /api/objects/products` (Neuanlage).


* *Fall B (Produkt existiert):*
* Ermittlung der `product_id`.
* Aktualisierung der Felder (z.B. Kalorien aktualisieren, Bild setzen).
* `PUT /api/objects/products/{id}`.




7. **Extension -> UI:** Zeigt "Erfolgreich an Grocy gesendet" an.

---

### 3. API Endpunkte & Daten-Mapping

Hier sind die konkreten technischen Details für die Implementierung.

#### Open Food Facts (Quelle)

* **URL:** `https://world.openfoodfacts.org/api/v2/product/{ean}.json`
* **Relevante Felder:**
* `product.product_name` -> Grocy `name`
* `product.nutriments.energy-kcal_100g` -> Grocy `calories`
* `product.image_url` -> Grocy `picture_file_name` (Download nötig oder URL-Referenz)



#### Grocy (Ziel)

Wir benötigen primär den Entity-Endpunkt `/objects/products` und für die Konfiguration `/objects/quantity_units`.

**Konfiguration (Optionen-Seite):**
1.  **Verbindungstest:** `GET /api/system/info` (Prüft Erreichbarkeit & Version).
2.  **Einheiten laden:** `GET /api/objects/quantity_units` (Lädt Liste für Dropdown).

**Payload für Erstellung (POST):**

```json
{
  "name": "Nutella 400g",
  "barcode": "12345678",
  "qu_id_purchase": "1",  // Muss konfiguriert werden! (z.B. ID für 'Glas')
  "qu_id_stock": "2",     // Muss konfiguriert werden! (z.B. ID für 'Gramm')
  "qu_factor_purchase_to_stock": "400",
  "calories": 540,
  "location_id": 1        // Standard-Lagerplatz (konfigurierbar)
}

```

---

### 4. Entwurf der `manifest.json`

Das ist das Herzstück der Extension.

```json
{
  "manifest_version": 3,
  "name": "OFF to Grocy",
  "version": "1.0",
  "permissions": [
    "storage",       // Für API Keys
    "activeTab",     // Um die URL des aktuellen Tabs zu lesen
    "scripting"      // Um Code in die Seite zu injizieren (optional)
  ],
  "host_permissions": [
    "https://*.openfoodfacts.org/*",
    "http://*/*",    // Nötig, da deine Grocy URL unbekannt (oder spezifisch user-definiert) ist
    "https://*/*"
  ],
  "action": {
    "default_popup": "popup.html",
    "default_icon": "icon.png"
  },
  "options_page": "options.html",
  "background": {
    "service_worker": "background.js"
  }
}

```

### 5. Ablauflogik (Pseudocode für `popup.js` / `background.js`)

```javascript
async function handleSync() {
    // 1. Konfiguration laden
    const config = await chrome.storage.sync.get(['grocyUrl', 'grocyKey', 'defaultQuId']);
    
    // 2. Barcode aus aktuellem Tab holen
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    const barcode = extractBarcodeFromUrl(tab.url); // Regex Logik
    
    if (!barcode) return showError("Kein Barcode gefunden");

    // 3. Daten von OFF holen
    const offResponse = await fetch(`https://world.openfoodfacts.org/api/v2/product/${barcode}`);
    const offData = await offResponse.json();
    
    // 4. In Grocy prüfen
    const grocyCheck = await fetch(`${config.grocyUrl}/api/objects/products?query[]=barcode=${barcode}`, {
        headers: { "GROCY-API-KEY": config.grocyKey }
    });
    const grocyExisting = await grocyCheck.json();

    if (grocyExisting.length > 0) {
        // UPDATE LOGIK
        const productId = grocyExisting[0].id;
        const updatePayload = {
            name: offData.product.product_name,
            calories: offData.product.nutriments['energy-kcal_100g']
            // ... weitere Felder die aktualisiert werden sollen
        };
        await updateGrocyProduct(productId, updatePayload);
        showSuccess("Produkt aktualisiert!");
    } else {
        // CREATE LOGIK
        const newPayload = {
            name: offData.product.product_name,
            barcode: barcode,
            qu_id_purchase: config.defaultQuId, // Wichtig!
            qu_id_stock: config.defaultQuId,
            qu_factor_purchase_to_stock: 1,
            location_id: 1 // Default Location
        };
        await createGrocyProduct(newPayload);
        showSuccess("Produkt angelegt!");
    }
}

```

### Zusammenfassung & Empfehlung

Das Konzept ist solide. Der kritischste Punkt für die User Experience ist das **Mapping der Einheiten**.

**Meine Empfehlung für Version 1.0 (MVP):**
Mache es nicht zu kompliziert.

1. In den Einstellungen muss der User *einmalig* seine Grocy-Einheiten abrufen (Button "Lade Einheiten").
2. Er wählt eine "Standard-Einheit für Importe" (z.B. "Stück" oder "Packung").
3. Beim Import wird *immer* diese Einheit genommen. Das Fein-Tuning (z.B. Umrechnung von Packung auf Gramm) macht man dann lieber sauber in Grocy selbst, statt zu versuchen, die unstrukturierten Strings von OFF im Plugin zu parsen.

Möchtest du, dass ich dir die **Dateistruktur und den Code für das `manifest.json` und das `popup.js**` als Startpunkt erstelle?