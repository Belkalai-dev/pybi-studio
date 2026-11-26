/* ====================================================================
   PyBI Studio – Data Handling & Cleaning (data.js)
   File upload, CSV/Excel parsing, sample data, and data cleaning engine
   ==================================================================== */

// ============ CSV PARSER ============
function parseCSV(text) {
    const lines = text.trim().split(/\r?\n/);
    if (lines.length < 2) return { columns: [], data: [] };

    // Auto-detect delimiter
    const firstLine = lines[0];
    const delims = [',', ';', '\t', '|'];
    let bestDelim = ',';
    let maxCols = 0;
    for (const d of delims) {
        const count = (firstLine.match(new RegExp('\\' + d, 'g')) || []).length;
        if (count > maxCols) { maxCols = count; bestDelim = d; }
    }

    function parseLine(line) {
        const result = [];
        let current = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const char = line[i];
            if (char === '"') {
                if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
                    current += '"';
                    i++;
                } else {
                    inQuotes = !inQuotes;
                }
            } else if (char === bestDelim && !inQuotes) {
                result.push(current.trim());
                current = '';
            } else {
                current += char;
            }
        }
        result.push(current.trim());
        return result;
    }

    const headers = parseLine(lines[0]);
    const data = [];
    for (let i = 1; i < lines.length; i++) {
        if (!lines[i].trim()) continue;
        const values = parseLine(lines[i]);
        if (values.length === headers.length) {
            const row = {};
            headers.forEach((h, idx) => {
                let v = values[idx];
                if (v === '' || v === 'null' || v === 'NA' || v === 'NaN') {
                    row[h] = null;
                } else if (!isNaN(v) && v.trim() !== '') {
                    row[h] = Number(v);
                } else {
                    row[h] = v;
                }
            });
            data.push(row);
        }
    }
    return { columns: headers, data };
}

// ============ TYPE DETECTION ============
function detectTypes(columns, data) {
    const types = {};
    const sample = data.slice(0, 100);
    columns.forEach(col => {
        const vals = sample.map(r => r[col]).filter(v => v !== null && v !== undefined && v !== '');
        if (vals.length === 0) { types[col] = 'categorical'; return; }
        const allNum = vals.every(v => typeof v === 'number' || (!isNaN(v) && v !== ''));
        if (allNum) { types[col] = 'numeric'; return; }
        const datePattern = /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/;
        const allDate = vals.every(v => datePattern.test(String(v)));
        if (allDate) { types[col] = 'datetime'; return; }
        const boolVals = new Set(vals.map(v => String(v).toLowerCase()));
        if (boolVals.size <= 3 && [...boolVals].every(v => ['true','false','0','1','yes','no'].includes(v))) {
            types[col] = 'boolean'; return;
        }
        types[col] = 'categorical';
    });
    return types;
}

// ============ FILE UPLOAD ============
let _lastUploadedFile = null;

async function handleFileUpload(event, table = null) {
    const file = event.target?.files?.[0];
    if (!file) return;
    _lastUploadedFile = file;
    if (event.target && 'value' in event.target) {
        try { event.target.value = ''; } catch (_) {}
    }

    showToast(`Uploading ${file.name}...`, 'fa-spinner');

    try {
        // Try backend upload first
        const apiRes = await PyBI_API.uploadFile(file, table);
        if (apiRes && apiRes.data) {
            handleSqliteTablesUI(apiRes.tables, apiRes.activeTable);
            setDataset(apiRes.data, apiRes.columns, apiRes.name, apiRes.types);
            if (AppState.currentPage === 'dashboard') {
                navigateTo('import');
            }
            return;
        }
    } catch (e) {
        console.warn('Backend upload fallback:', e);
    }

    // Client-side fallback (CSV and JSON)
    const lowerName = file.name.toLowerCase();
    const reader = new FileReader();
    reader.onload = function(e) {
        const text = e.target.result;
        if (lowerName.endsWith('.json')) {
            try {
                const parsed = JSON.parse(text);
                const rows = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.data) ? parsed.data : []);
                if (!rows.length || typeof rows[0] !== 'object') {
                    showToast('JSON must contain an array of record objects', 'fa-triangle-exclamation');
                    return;
                }
                const cols = Object.keys(rows[0]);
                setDataset(rows, cols, file.name);
                if (AppState.currentPage === 'dashboard') navigateTo('import');
                return;
            } catch (err) {
                showToast('Invalid JSON file format', 'fa-triangle-exclamation');
                return;
            }
        }
        const { columns, data } = parseCSV(text);
        if (data.length === 0) {
            showToast('Could not parse file. Ensure FastAPI backend is running for Excel/SQLite.', 'fa-triangle-exclamation');
            return;
        }
        setDataset(data, columns, file.name);
        if (AppState.currentPage === 'dashboard') navigateTo('import');
    };
    reader.readAsText(file);
}

function handleSqliteTablesUI(tables, activeTable) {
    const wrap = document.getElementById('sqliteTableSelectorWrap');
    const sel = document.getElementById('sqliteTableSelect');
    if (!wrap || !sel) return;
    if (Array.isArray(tables) && tables.length > 1) {
        sel.innerHTML = tables.map(t => `<option value="${t}" ${t === activeTable ? 'selected' : ''}>${t}</option>`).join('');
        wrap.style.display = 'block';
    } else {
        wrap.style.display = 'none';
    }
}

async function loadSelectedSqliteTable() {
    const sel = document.getElementById('sqliteTableSelect');
    if (!sel || !_lastUploadedFile) return;
    await handleFileUpload({ target: { files: [_lastUploadedFile] } }, sel.value);
}

// ============ DATASET INITIALIZATION ============
function setDataset(data, columns, name, types) {
    AppState.originalDataset = JSON.parse(JSON.stringify(data));
    AppState.workingDataset = data;
    AppState.dataset = data;
    AppState.columns = columns;
    AppState.datasetName = name;
    AppState.types = types || detectTypes(columns, data);
    AppState.opsLog = [];
    AppState.activeFilters = {};

    const cleanedToggle = document.getElementById('useCleanedToggle');
    if (cleanedToggle) cleanedToggle.checked = true;

    AppState.workingDataset = AppState.dataset;
    updateDatasetCard();
    showImportPreview();
    renderCleaning();
    if (typeof renderExplorer === 'function') renderExplorer();
    if (typeof populateVizSelects === 'function') populateVizSelects();
    if (typeof populateKPISelects === 'function') populateKPISelects();
    if (typeof initMLSelectors === 'function') initMLSelectors();

    showToast(`Loaded ${name} (${data.length.toLocaleString()} rows × ${columns.length} columns)`);
}

function toggleCleaned() {
    if (!AppState.originalDataset) return;
    const useCleaned = document.getElementById('useCleanedToggle')?.checked ?? true;
    if (useCleaned) {
        AppState.dataset = AppState.workingDataset || AppState.originalDataset;
    } else {
        AppState.workingDataset = AppState.dataset;
        AppState.dataset = JSON.parse(JSON.stringify(AppState.originalDataset));
    }
    AppState.columns = Object.keys(AppState.dataset[0] || {});
    AppState.types = detectTypes(AppState.columns, AppState.dataset);
    updateDatasetCard();
    renderCleaning();
    if (typeof renderExplorer === 'function') renderExplorer();
    if (typeof populateVizSelects === 'function') populateVizSelects();
    if (typeof populateKPISelects === 'function') populateKPISelects();
    if (typeof initMLSelectors === 'function') initMLSelectors();
    showToast(useCleaned ? 'Using cleaned dataset' : 'Viewing original dataset');
}

// ============ DATASET EXPORT ENGINE ============
async function exportActiveDataset(format = 'csv') {
    if (!AppState.dataset || !AppState.dataset.length) {
        showToast('No active dataset to export', 'fa-triangle-exclamation');
        return;
    }

    const baseName = (AppState.datasetName || 'dataset').replace(/\.[^/.]+$/, "");
    const filename = `${baseName}_export`;
    showToast(`Exporting ${format.toUpperCase()}...`, 'fa-spinner');

    try {
        const exported = await PyBI_API.exportData(AppState.dataset, format, filename);
        if (exported) {
            showToast(`Exported as ${format.toUpperCase()}`);
            return;
        }
    } catch (e) {
        console.warn('Backend export fallback:', e);
    }

    // Client-side fallback
    if (format === 'json') {
        const str = JSON.stringify(AppState.dataset, null, 2);
        const blob = new Blob([str], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${filename}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('Downloaded JSON export');
    } else {
        exportFilteredCSV();
    }
}

// ============ IMPORT PREVIEW ============
function showImportPreview() {
    const data = AppState.dataset;
    const cols = AppState.columns;
    if (!data) return;

    const previewEl = document.getElementById('importPreview');
    if (previewEl) previewEl.style.display = 'block';

    let missing = 0;
    data.forEach(r => cols.forEach(c => { if (r[c] === null || r[c] === undefined || r[c] === '') missing++; }));
    const seen = new Set();
    let dupes = 0;
    data.forEach(r => { const k = JSON.stringify(r); if (seen.has(k)) dupes++; seen.add(k); });

    const metricsEl = document.getElementById('importMetrics');
    if (metricsEl) {
        metricsEl.innerHTML = `
            <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Records</span><span class="kpi-icon"><i class="fa-solid fa-layer-group"></i></span></div><div class="kpi-value">${data.length.toLocaleString()}</div><div class="kpi-sub">Total rows</div></div>
            <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Columns</span><span class="kpi-icon"><i class="fa-solid fa-table-columns"></i></span></div><div class="kpi-value">${cols.length}</div><div class="kpi-sub">Detected fields</div></div>
            <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Missing Cells</span><span class="kpi-icon"><i class="fa-solid fa-circle-xmark"></i></span></div><div class="kpi-value">${missing.toLocaleString()}</div><div class="kpi-sub">${((missing/(data.length*cols.length||1))*100).toFixed(1)}% of cells</div></div>
            <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Duplicates</span><span class="kpi-icon"><i class="fa-solid fa-clone"></i></span></div><div class="kpi-value">${dupes.toLocaleString()}</div><div class="kpi-sub">Identical rows</div></div>
        `;
    }

    renderDataTable('importTable', data, cols, 25);
}

// ============ DATA TABLE COMPONENT ============
function renderDataTable(containerId, data, columns, maxRows = 25) {
    const container = document.getElementById(containerId);
    if (!container) return;
    if (!data || !data.length) {
        container.innerHTML = '<div class="empty-state"><i class="fa-solid fa-table"></i><p>No records to display</p></div>';
        return;
    }

    const rows = data.slice(0, maxRows);
    let html = '<div class="data-table-container"><table><thead><tr>';
    columns.forEach(c => {
        const type = AppState.types[c] || 'string';
        html += `<th><div style="display:flex;align-items:center;gap:6px;"><span>${c}</span><span class="profile-card-type ${type}" style="font-size:9px;">${type}</span></div></th>`;
    });
    html += '</tr></thead><tbody>';
    rows.forEach(row => {
        html += '<tr>';
        columns.forEach(c => {
            let v = row[c];
            if (v === null || v === undefined || v === '') {
                v = '<span style="color:var(--red);opacity:.6;font-style:italic;">null</span>';
            } else if (typeof v === 'number') {
                v = v.toLocaleString(undefined, { maximumFractionDigits: 2 });
            }
            html += `<td>${v}</td>`;
        });
        html += '</tr>';
    });
    html += '</tbody></table></div>';
    if (data.length > maxRows) {
        html += `<p class="text-muted" style="margin-top:8px;font-size:12px;">Showing first ${maxRows} of ${data.length.toLocaleString()} rows</p>`;
    }
    container.innerHTML = html;
}

// ============ DATA CLEANING STUDIO ============
function renderCleaning() {
    if (!AppState.dataset) return;
    const origCount = AppState.originalDataset ? AppState.originalDataset.length : AppState.dataset.length;
    const currentCount = AppState.dataset.length;

    const elOrig = document.getElementById('cleanOrigCount');
    const elWork = document.getElementById('cleanWorkCount');
    const elOps = document.getElementById('cleanOpsCount');
    if (elOrig) elOrig.textContent = `Original: ${origCount.toLocaleString()} rows`;
    if (elWork) elWork.textContent = `Cleaned: ${currentCount.toLocaleString()} rows`;
    if (elOps) elOps.textContent = `${AppState.opsLog.length} operation(s)`;

    // Tab 1: Overview
    renderCleaningOverview();
    // Tab 2: Missing Values
    renderCleaningMissing();
    // Tab 3: Duplicates
    renderCleaningDuplicates();
    // Tab 4: Drop Columns
    renderCleaningColumns();
    // Tab 5: Operations Log
    renderCleaningLog();
}

function renderCleaningOverview() {
    const container = document.getElementById('cleaningOverview');
    if (!container || !AppState.dataset) return;

    const data = AppState.dataset;
    const cols = AppState.columns;

    let missing = 0;
    data.forEach(r => cols.forEach(c => { if (r[c] === null || r[c] === undefined || r[c] === '') missing++; }));
    const totalCells = data.length * cols.length;

    const seen = new Set();
    let dupes = 0;
    data.forEach(r => { const k = JSON.stringify(r); if (seen.has(k)) dupes++; seen.add(k); });

    let html = `
        <div class="kpi-row" style="margin-bottom:20px;">
            <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Current Rows</span></div><div class="kpi-value">${data.length.toLocaleString()}</div></div>
            <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Current Columns</span></div><div class="kpi-value">${cols.length}</div></div>
            <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Missing Cells</span></div><div class="kpi-value">${missing.toLocaleString()}</div><div class="kpi-sub">${((missing/(totalCells||1))*100).toFixed(1)}%</div></div>
            <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Duplicate Rows</span></div><div class="kpi-value">${dupes.toLocaleString()}</div></div>
        </div>
        <h3><i class="fa-solid fa-table"></i> Cleaned Data Preview</h3>
        <div id="cleanTablePreview" style="margin-top:12px;"></div>
    `;
    container.innerHTML = html;
    renderDataTable('cleanTablePreview', data, cols, 15);
}

function renderCleaningMissing() {
    const container = document.getElementById('cleaningMissing');
    if (!container || !AppState.dataset) return;

    const cols = AppState.columns;
    const missingStats = cols.map(c => {
        const count = AppState.dataset.filter(r => r[c] === null || r[c] === undefined || r[c] === '').length;
        return { column: c, missing: count, pct: ((count / AppState.dataset.length) * 100).toFixed(1) };
    }).filter(s => s.missing > 0);

    let html = `
        <div style="margin-bottom:20px;">
            <h3><i class="fa-solid fa-filter-circle-xmark" style="color:var(--orange);"></i> Handle Missing Values</h3>
            <p class="text-muted">Impute missing entries or remove rows containing nulls.</p>
        </div>
        <div class="form-row" style="margin-bottom:16px;">
            <div class="form-group" style="flex:1;">
                <label>Target Column</label>
                <select id="missingTargetCol" class="form-select">
                    <option value="(all)">(All columns with missing values)</option>
                    ${cols.map(c => `<option value="${c}">${c}</option>`).join('')}
                </select>
            </div>
            <div class="form-group" style="flex:1;">
                <label>Cleaning Strategy</label>
                <select id="missingStrategy" class="form-select">
                    <option value="drop">Drop rows with missing values</option>
                    <option value="mean">Impute with Mean (Numeric only)</option>
                    <option value="median">Impute with Median (Numeric only)</option>
                    <option value="mode">Impute with Most Frequent (Mode)</option>
                    <option value="constant">Impute with Constant Value (0 or 'Unknown')</option>
                    <option value="forward_fill">Forward fill (Carry last valid value)</option>
                </select>
            </div>
            <div class="form-group" style="display:flex;align-items:flex-end;">
                <button class="btn-primary" onclick="applyMissingStrategy()"><i class="fa-solid fa-wand-magic-sparkles"></i> Apply Strategy</button>
            </div>
        </div>
    `;

    if (missingStats.length === 0) {
        html += `<div class="alert info" style="background:rgba(53,201,139,0.1);border-color:var(--green);color:var(--green);"><i class="fa-solid fa-circle-check"></i> Great job! This dataset has zero missing values.</div>`;
    } else {
        html += `
            <h4>Columns with missing values:</h4>
            <div class="table-responsive" style="margin-top:10px;">
                <table>
                    <thead><tr><th>Column</th><th>Missing Cells</th><th>Missing %</th><th>Action</th></tr></thead>
                    <tbody>
                        ${missingStats.map(s => `
                            <tr>
                                <td><b>${s.column}</b></td>
                                <td style="color:var(--orange);font-weight:600;">${s.missing.toLocaleString()}</td>
                                <td>${s.pct}%</td>
                                <td><button class="btn-sm" onclick="quickDropMissing('${s.column}')">Drop missing rows</button></td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }
    container.innerHTML = html;
}

function applyMissingStrategy() {
    if (!AppState.dataset) return;
    const col = document.getElementById('missingTargetCol').value;
    const strat = document.getElementById('missingStrategy').value;
    const beforeRows = AppState.dataset.length;

    if (strat === 'drop') {
        if (col === '(all)') {
            AppState.dataset = AppState.dataset.filter(r => AppState.columns.every(c => r[c] !== null && r[c] !== undefined && r[c] !== ''));
        } else {
            AppState.dataset = AppState.dataset.filter(r => r[col] !== null && r[col] !== undefined && r[col] !== '');
        }
        const dropped = beforeRows - AppState.dataset.length;
        AppState.opsLog.push({ type: 'Drop Missing', details: `Dropped ${dropped} rows in ${col}`, time: new Date().toLocaleTimeString() });
        showToast(`Dropped ${dropped} rows containing nulls.`);
    } else {
        // Imputation
        const colsToProcess = col === '(all)' ? AppState.columns : [col];
        colsToProcess.forEach(targetCol => {
            const vals = AppState.dataset.map(r => r[targetCol]).filter(v => v !== null && v !== undefined && v !== '');
            let fill = 0;
            if (strat === 'mean') {
                const nums = vals.map(Number).filter(n => !isNaN(n));
                fill = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;
            } else if (strat === 'median') {
                const nums = vals.map(Number).filter(n => !isNaN(n)).sort((a, b) => a - b);
                fill = nums[Math.floor(nums.length / 2)] || 0;
            } else if (strat === 'mode') {
                const counts = {};
                vals.forEach(v => counts[v] = (counts[v] || 0) + 1);
                fill = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || 'Unknown';
            } else if (strat === 'constant') {
                fill = AppState.types[targetCol] === 'numeric' ? 0 : 'Unknown';
            }

            let imputed = 0;
            let lastVal = fill;
            AppState.dataset.forEach(row => {
                if (row[targetCol] === null || row[targetCol] === undefined || row[targetCol] === '') {
                    row[targetCol] = strat === 'forward_fill' ? lastVal : fill;
                    imputed++;
                } else {
                    lastVal = row[targetCol];
                }
            });
            AppState.opsLog.push({ type: 'Impute', details: `Imputed ${imputed} cells in ${targetCol} using ${strat}`, time: new Date().toLocaleTimeString() });
        });
        showToast(`Imputed missing values using ${strat}`);
    }

    AppState.workingDataset = AppState.dataset;
    updateDatasetCard();
    renderCleaning();
    if (typeof renderExplorer === 'function') renderExplorer();
}

function quickDropMissing(column) {
    if (!AppState.dataset) return;
    const before = AppState.dataset.length;
    AppState.dataset = AppState.dataset.filter(r => r[column] !== null && r[column] !== undefined && r[column] !== '');
    const dropped = before - AppState.dataset.length;
    AppState.opsLog.push({ type: 'Drop Missing', details: `Dropped ${dropped} rows in ${column}`, time: new Date().toLocaleTimeString() });
    showToast(`Dropped ${dropped} rows from ${column}`);
    AppState.workingDataset = AppState.dataset;
    updateDatasetCard();
    renderCleaning();
}

function renderCleaningDuplicates() {
    const container = document.getElementById('cleaningDuplicates');
    if (!container || !AppState.dataset) return;

    const seen = new Set();
    const dupes = [];
    AppState.dataset.forEach((row, i) => {
        const key = JSON.stringify(row);
        if (seen.has(key)) dupes.push(row);
        seen.add(key);
    });

    let html = `
        <div style="margin-bottom:20px;">
            <h3><i class="fa-solid fa-clone" style="color:var(--cyan);"></i> Duplicate Row Detection</h3>
            <p class="text-muted">Find and eliminate identical rows across all columns.</p>
        </div>
        <div class="kpi-row" style="margin-bottom:20px;">
            <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Duplicate Rows Found</span></div><div class="kpi-value ${dupes.length ? 'text-warn' : ''}">${dupes.length.toLocaleString()}</div></div>
            <div class="kpi-card"><div class="kpi-top"><span class="kpi-label">Unique Rows</span></div><div class="kpi-value">${(AppState.dataset.length - dupes.length).toLocaleString()}</div></div>
        </div>
    `;

    if (dupes.length > 0) {
        html += `
            <button class="btn-primary" onclick="removeDuplicates()"><i class="fa-solid fa-trash"></i> Remove All ${dupes.length} Duplicates</button>
            <h4 style="margin-top:20px;">Preview of duplicate rows:</h4>
            <div id="duplicateRowsPreview" style="margin-top:10px;"></div>
        `;
    } else {
        html += `<div class="alert info" style="background:rgba(53,201,139,0.1);border-color:var(--green);color:var(--green);"><i class="fa-solid fa-circle-check"></i> No duplicate rows detected in this dataset.</div>`;
    }
    container.innerHTML = html;
    if (dupes.length > 0) {
        renderDataTable('duplicateRowsPreview', dupes, AppState.columns, 10);
    }
}

function removeDuplicates() {
    if (!AppState.dataset) return;
    const before = AppState.dataset.length;
    const seen = new Set();
    AppState.dataset = AppState.dataset.filter(row => {
        const key = JSON.stringify(row);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
    const dropped = before - AppState.dataset.length;
    AppState.opsLog.push({ type: 'Remove Duplicates', details: `Removed ${dropped} duplicate rows`, time: new Date().toLocaleTimeString() });
    showToast(`Removed ${dropped} duplicate rows`);
    AppState.workingDataset = AppState.dataset;
    updateDatasetCard();
    renderCleaning();
    if (typeof renderExplorer === 'function') renderExplorer();
}

function renderCleaningColumns() {
    const container = document.getElementById('cleaningColumns');
    if (!container || !AppState.dataset) return;

    let html = `
        <div style="margin-bottom:20px;">
            <h3><i class="fa-solid fa-table-columns" style="color:var(--violet);"></i> Drop Columns</h3>
            <p class="text-muted">Select unneeded columns or IDs to remove from the working dataset.</p>
        </div>
        <div class="columns-checklist" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:10px;margin-bottom:20px;">
            ${AppState.columns.map(c => `
                <label class="checkbox-card" style="display:flex;align-items:center;gap:10px;padding:12px;background:var(--panel);border:1px solid var(--line);border-radius:10px;cursor:pointer;">
                    <input type="checkbox" name="dropColCheckbox" value="${c}">
                    <span>${c}</span>
                </label>
            `).join('')}
        </div>
        <button class="btn-primary" onclick="dropSelectedColumns()"><i class="fa-solid fa-trash-can"></i> Drop Selected Columns</button>
    `;
    container.innerHTML = html;
}

function dropSelectedColumns() {
    const checked = Array.from(document.querySelectorAll('input[name="dropColCheckbox"]:checked')).map(cb => cb.value);
    if (!checked.length) {
        showToast('Please select at least one column to drop', 'fa-triangle-exclamation');
        return;
    }
    AppState.columns = AppState.columns.filter(c => !checked.includes(c));
    AppState.dataset = AppState.dataset.map(row => {
        const copy = { ...row };
        checked.forEach(c => delete copy[c]);
        return copy;
    });
    AppState.opsLog.push({ type: 'Drop Columns', details: `Dropped columns: ${checked.join(', ')}`, time: new Date().toLocaleTimeString() });
    showToast(`Dropped ${checked.length} column(s)`);
    AppState.workingDataset = AppState.dataset;
    updateDatasetCard();
    renderCleaning();
    if (typeof renderExplorer === 'function') renderExplorer();
    if (typeof populateVizSelects === 'function') populateVizSelects();
    if (typeof populateKPISelects === 'function') populateKPISelects();
}

function renderCleaningLog() {
    const container = document.getElementById('cleaningLog');
    if (!container) return;

    let html = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:20px;">
            <div>
                <h3><i class="fa-solid fa-clock-rotate-left" style="color:var(--accent);"></i> Cleaning Operations Log</h3>
                <p class="text-muted">History of transformations applied to this dataset.</p>
            </div>
            <div style="display:flex;gap:10px;">
                <button class="btn-secondary" onclick="exportCleanedCSV()"><i class="fa-solid fa-file-csv"></i> Export Cleaned CSV</button>
                <button class="btn-secondary" onclick="resetCleaning()"><i class="fa-solid fa-rotate-left"></i> Reset to Original</button>
            </div>
        </div>
    `;

    if (!AppState.opsLog.length) {
        html += `<p class="text-muted">No cleaning operations applied yet. All records are in original state.</p>`;
    } else {
        html += `<div class="steps-list">`;
        AppState.opsLog.forEach((op, i) => {
            html += `
                <div class="step">
                    <div class="step-n done"><i class="fa-solid fa-check"></i></div>
                    <div>
                        <b>${op.type}</b>
                        <small>${op.details} · <i>${op.time}</i></small>
                    </div>
                </div>
            `;
        });
        html += `</div>`;
    }
    container.innerHTML = html;
}

function resetCleaning() {
    if (!AppState.originalDataset) return;
    AppState.dataset = JSON.parse(JSON.stringify(AppState.originalDataset));
    AppState.columns = Object.keys(AppState.dataset[0] || {});
    AppState.types = detectTypes(AppState.columns, AppState.dataset);
    AppState.opsLog = [];
    AppState.workingDataset = AppState.dataset;
    updateDatasetCard();
    renderCleaning();
    if (typeof renderExplorer === 'function') renderExplorer();
    showToast('Reset data back to original state');
}

function exportCleanedCSV() {
    if (!AppState.dataset || !AppState.dataset.length) {
        showToast('No data to export', 'fa-triangle-exclamation');
        return;
    }
    const cols = AppState.columns;
    let csv = cols.map(c => `"${c.replace(/"/g, '""')}"`).join(',') + '\n';
    AppState.dataset.forEach(r => {
        csv += cols.map(c => {
            const val = r[c];
            if (val === null || val === undefined) return '';
            return `"${String(val).replace(/"/g, '""')}"`;
        }).join(',') + '\n';
    });
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `cleaned_${AppState.datasetName || 'dataset'}.csv`;
    link.click();
    showToast('Cleaned dataset exported as CSV');
}

function exportCleanedJSON() {
    if (!AppState.dataset || !AppState.dataset.length) {
        showToast('No data to export', 'fa-triangle-exclamation');
        return;
    }
    const jsonStr = JSON.stringify(AppState.dataset, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `cleaned_${AppState.datasetName || 'dataset'}.json`;
    link.click();
    showToast('Cleaned dataset exported as JSON');
}

// ============ FILE DROP ZONE INITIALIZER ============
function setupDropZone(dropId, inputId) {
    const dropZone = document.getElementById(dropId);
    const fileInput = document.getElementById(inputId);
    if (!dropZone || !fileInput) return;

    dropZone.addEventListener('click', (e) => {
        if (e.target !== fileInput) {
            fileInput.click();
        }
    });

    ['dragenter', 'dragover'].forEach(name => {
        dropZone.addEventListener(name, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.add('drag-active');
        });
    });

    ['dragleave', 'drop'].forEach(name => {
        dropZone.addEventListener(name, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropZone.classList.remove('drag-active');
        });
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const files = e.dataTransfer ? e.dataTransfer.files : null;
        if (files && files.length) {
            handleFileUpload({ target: { files: files } });
        }
    });
}

function initFileDropZone() {
    setupDropZone('fileDrop', 'fileInput');
    setupDropZone('dashFileDrop', 'dashFileInput');
}
