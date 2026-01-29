document.addEventListener('DOMContentLoaded', () => {
    const grocyUrlInput = document.getElementById('grocy-url');
    const grocyKeyInput = document.getElementById('grocy-key');
    const quWeightSelect = document.getElementById('qu-weight');
    const quVolumeSelect = document.getElementById('qu-volume');
    const quUnitSelect = document.getElementById('qu-unit');
    const quFallbackSelect = document.getElementById('qu-fallback');
    const defaultLocationInput = document.getElementById('default-location');
    const statusDiv = document.getElementById('status');
    const testBtn = document.getElementById('test-connection-btn');
    const saveBtn = document.getElementById('save-btn');
    const logViewer = document.getElementById('log-viewer');
    const refreshLogsBtn = document.getElementById('refresh-logs-btn');
    const clearLogsBtn = document.getElementById('clear-logs-btn');

    // Helper to show status
    function showStatus(msg, type = 'info') {
        statusDiv.textContent = msg;
        statusDiv.className = type;
        if (type === 'success') {
            setTimeout(() => {
                statusDiv.textContent = '';
                statusDiv.className = '';
            }, 3000);
        }
    }

    // Load saved settings
    chrome.storage.sync.get(['grocyUrl', 'grocyKey', 'quWeight', 'quVolume', 'quUnit', 'quFallback', 'defaultQuId', 'defaultLocationId', 'preferredLanguage'], (items) => {
        if (items.grocyUrl) grocyUrlInput.value = items.grocyUrl;
        if (items.grocyKey) grocyKeyInput.value = items.grocyKey;
        if (items.preferredLanguage) {
             const langSelect = document.getElementById('preferred-language');
             if (langSelect) langSelect.value = items.preferredLanguage;
        }

        if (items.defaultLocationId) {
             const opt = document.createElement('option');
             opt.value = items.defaultLocationId;
             opt.textContent = `Gespeichert (ID: ${items.defaultLocationId})`;
             opt.selected = true;
             defaultLocationInput.appendChild(opt);
             defaultLocationInput.disabled = false;
        }

        // Restore Unit Mappings (or legacy defaultQuId as fallback)
        const restoreQu = (selectElement, savedValue, legacyValue) => {
            const val = savedValue || legacyValue;
            if (val) {
                const opt = document.createElement('option');
                opt.value = val;
                opt.textContent = `Gespeichert (ID: ${val})`;
                opt.selected = true;
                selectElement.appendChild(opt);
                selectElement.disabled = false;
            }
        };

        restoreQu(quWeightSelect, items.quWeight, items.defaultQuId);
        restoreQu(quVolumeSelect, items.quVolume, items.defaultQuId);
        restoreQu(quUnitSelect, items.quUnit, items.defaultQuId);
        restoreQu(quFallbackSelect, items.quFallback, items.defaultQuId);
    });

    // Test Connection & Load Units
    testBtn.addEventListener('click', async () => {
        const url = grocyUrlInput.value.replace(/\/$/, "");
        const apiKey = grocyKeyInput.value;

        if (!url || !apiKey) {
            showStatus('Bitte URL und API Key eingeben.', 'error');
            return;
        }

        testBtn.disabled = true;
        testBtn.textContent = 'Lade...';
        showStatus('Verbinde mit Grocy...');

        try {
            // 1. Check System Info
            const infoRes = await fetch(`${url}/api/system/info`, {
                headers: { 'GROCY-API-KEY': apiKey }
            });
            
            if (!infoRes.ok) throw new Error(`Verbindung fehlgeschlagen: ${infoRes.status}`);
            const infoData = await infoRes.json();
            
            // Load Units & Locations
            const [unitsRes, locRes] = await Promise.all([
                fetch(`${url}/api/objects/quantity_units`, { headers: { "GROCY-API-KEY": apiKey } }),
                fetch(`${url}/api/objects/locations`, { headers: { "GROCY-API-KEY": apiKey } })
            ]);

            if (!unitsRes.ok) throw new Error('Konnte Einheiten nicht laden.');
            if (!locRes.ok) throw new Error('Konnte Lagerplätze nicht laden.');

            const unitsData = await unitsRes.json();
            const locData = await locRes.json();

            // Populate Locations
            const savedLocId = defaultLocationInput.value;
            defaultLocationInput.innerHTML = '';
            
            locData.sort((a, b) => a.name.localeCompare(b.name));
            locData.forEach(loc => {
                const opt = document.createElement('option');
                opt.value = loc.id;
                opt.textContent = loc.name;
                if (String(loc.id) === String(savedLocId)) opt.selected = true;
                defaultLocationInput.appendChild(opt);
            });
            defaultLocationInput.disabled = false;

            // Populate Units
            const populateQu = (selectElement) => {
                const savedVal = selectElement.value; // Capture potentially restored value
                selectElement.innerHTML = '';
                unitsData.forEach(unit => {
                    const opt = document.createElement('option');
                    opt.value = unit.id;
                    opt.textContent = unit.name;
                    if (String(unit.id) === String(savedVal)) opt.selected = true;
                    selectElement.appendChild(opt);
                });
                selectElement.disabled = false;
            };

            unitsData.sort((a, b) => a.name.localeCompare(b.name));
            
            populateQu(quWeightSelect);
            populateQu(quVolumeSelect);
            populateQu(quUnitSelect);
            populateQu(quFallbackSelect);

            // Try to detect Language from Grocy
            try {
                const configRes = await fetch(`${url}/api/system/config`, { headers: { "GROCY-API-KEY": apiKey } });
                if (configRes.ok) {
                   const configData = await configRes.json();
                   if (configData.LOCALE) {
                       const lang = configData.LOCALE.substring(0, 2).toLowerCase();
                       const langSelect = document.getElementById('preferred-language');
                       if (langSelect && langSelect.querySelector(`option[value="${lang}"]`)) {
                           langSelect.value = lang;
                       }
                   }
                }
            } catch (e) { console.log("Language detection failed", e); }

            showStatus(`Verbindung OK! Grocy ${infoData.grocy_version.Version}. ${unitsData.length} Einheiten geladen.`, 'success');

        } catch (error) {
            console.error(error);
            showStatus(error.message, 'error');
        } finally {
            testBtn.disabled = false;
            testBtn.textContent = '1. Verbindung testen & Einheiten laden';
        }
    });

    // Save Settings
    saveBtn.addEventListener('click', () => {
        const grocyUrl = grocyUrlInput.value.replace(/\/$/, "");
        const grocyKey = grocyKeyInput.value;
        const defaultLocationId = defaultLocationInput.value;
        const preferredLanguage = document.getElementById('preferred-language').value;
        
        const quWeight = quWeightSelect.value;
        const quVolume = quVolumeSelect.value;
        const quUnit = quUnitSelect.value;
        const quFallback = quFallbackSelect.value;

        if (!quFallback) {
            showStatus('Bitte zumindest eine Fallback-Einheit wählen.', 'error');
            return;
        }

        chrome.storage.sync.set({
            grocyUrl,
            grocyKey,
            defaultLocationId,
            preferredLanguage,
            quWeight,
            quVolume,
            quUnit,
            quFallback,
            defaultQuId: quFallback // Legacy support
        }, () => {
            showStatus('Einstellungen erfolgreich gespeichert!', 'success');
        });
    });

    // Log Viewer Logic
    function loadLogs() {
        chrome.storage.local.get(['logs'], (result) => {
            const logs = result.logs || [];
            if (logs.length === 0) {
                logViewer.value = "Keine Logs vorhanden.";
            } else {
                // Determine order? Newest last is standard for logs, usually scroll to bottom.
                // Let's show newest at the bottom.
                logViewer.value = logs.join('\n');
                logViewer.scrollTop = logViewer.scrollHeight;
            }
        });
    }

    refreshLogsBtn.addEventListener('click', loadLogs);
    
    clearLogsBtn.addEventListener('click', () => {
        chrome.storage.local.set({ logs: [] }, () => {
            loadLogs();
        });
    });

    // Initial Load
    loadLogs();
});
