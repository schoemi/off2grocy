# Grocy Open Food Facts Importer (Browser Extension)

Eine Chrome/Firefox Browser-Erweiterung, die Produktdaten von [Open Food Facts (OFF)](https://world.openfoodfacts.org/) mit nur einem Klick in deine lokale [Grocy](https://grocy.info/)-Installation importiert.

## 🚀 Funktionen

*   **Produkt-Import:** Übernimmt Produktname und Kalorien automatisch.
*   **Bilder-Import:** Lädt das Produktbild von OFF herunter und speichert es direkt in Grocy.
*   **Barcode-Management:**
    *   Erstellt neue Produkte, wenn der Barcode unbekannt ist.
    *   Verknüpft neue Barcodes mit existierenden Produkten, falls das Produkt bereits vorhanden ist.
*   **Intelligentes Einheiten-Mapping:** Unterscheidet automatisch zwischen Gewichts- (g, kg) und Volumeneinheiten (ml, l) und ordnet sie deinen Grocy-Einheiten zu.
*   **Standort-Zuweisung:** Legt neue Produkte automatisch in deinem gewünschten Standard-Lagerplatz ab.
*   **Einkaufsliste:** Optionales Feature, um importierte Produkte direkt auf die Einkaufsliste zu setzen.
*   **Mehrsprachigkeit:** Wähle deine bevorzugte Sprache (z.B. Deutsch), damit Produktnamen korrekt lokalisiert werden (z.B. "Nuss-Nougat-Creme" statt "Hazelnut Spread").

## 📦 Installation

Da diese Erweiterung (noch) nicht im Chrome Web Store verfügbar ist, muss sie als "entpackte Erweiterung" installiert werden.

1.  Lade dieses Repository herunter oder klone es.
2.  Öffne deinen Browser (Chrome, Edge, Brave, etc.).
3.  Gehe zu den **Erweiterungen** (`chrome://extensions/`).
4.  Aktiviere oben rechts den **Entwicklermodus**.
5.  Klicke auf **"Entpackte Erweiterung laden"**.
6.  Wähle den Ordner `grocy-off-widget` aus.

## ⚙️ Konfiguration

Nach der Installation musst du das Plugin einmalig mit deinem Grocy verbinden:

1.  Klicke auf das Erweiterungs-Icon und wähle **"Einstellungen"** (oder Rechtsklick auf das Icon -> Optionen).
2.  **Grocy URL:** Die Adresse deiner Grocy-Instanz (z.B. `https://grocy.meinserver.de`).
3.  **API Key:** Erstelle in Grocy unter "Manage API Keys" einen neuen Schlüssel und füge ihn hier ein.
4.  Klicke auf **1. Verbindung testen & Daten laden**.
5.  **Konfiguriere die Mappings:**
    *   **Standard Lagerplatz:** Wo sollen neue Produkte landen?
    *   **Einheiten:** Wähle die passenden Grocy-Einheiten für Gewicht (z.B. "Gramm"), Volumen (z.B. "Milliliter") und Stück/Packung.
    *   **Sprache:** Wähle die Sprache, in der Produktnamen importiert werden sollen.
6.  Klicke auf **2. Einstellungen speichern**.

## 📖 Bedienung

1.  Navigiere auf [Open Food Facts](https://world.openfoodfacts.org/) zu einem Produkt.
2.  Klicke auf das **Grocy-Icon** in deiner Browser-Leiste.
3.  Das Popup zeigt den erkannten Barcode an.
4.  Wähle optional:
    *   ☑️ **Bild importieren**
    *   ☑️ **Auf Einkaufsliste**
5.  Klicke auf **Importieren**.

Das Plugin prüft nun im Hintergrund, ob das Produkt existiert, legt es an oder aktualisiert es und gibt dir eine Erfolgsmeldung zurück.

## 🛠️ Fehlerbehebung

*   **Import schlägt fehl?** Prüfe in den Einstellungen das **Logbuch** (ganz unten). Dort stehen detaillierte Fehlermeldungen der Grocy API.
*   **Bild fehlt?** Manchmal blockiert Grocy den Upload, wenn Dateinamen Sonderzeichen enthalten. Das Plugin korrigiert dies automatisch, aber schau ins Log, falls es dennoch hakt.
*   **Falsche Sprache?** Stelle sicher, dass in den Einstellungen die korrekte "Bevorzugte Sprache" gewählt ist.

## 🔒 Datenschutz

Diese Erweiterung kommuniziert **ausschließlich** direkt zwischen deinem Browser, der Open Food Facts API und deinem eigenen Grocy-Server. Es werden keine Daten an Dritte oder Analyse-Server gesendet.
