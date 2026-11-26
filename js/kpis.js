/* ====================================================================
   PyBI Studio – Dashboard & KPIs Studio (kpis.js)
   Custom KPI Builder, Reactive Multi-Select Filters,
   and live recalculated charts from the filtered records
   ==================================================================== */

function populateKPISelects() {
    const sel = document.getElementById('kpiColumn');
    if (!sel) return;
    sel.innerHTML = '<option value="(rows)">(rows - record count)</option>';
    AppState.columns.forEach(col => {
        sel.innerHTML += `<option value="${col}">${col}</option>`;
    });

    renderKPICards();
    renderKPIFilters();
    renderKPICharts();
}

function addKPI() {
    const labelInput = document.getElementById('kpiLabel');
    const col = document.getElementById('kpiColumn').value;
    const op = document.getElementById('kpiOp').value;
    const label = labelInput.value.trim() || `${op.toUpperCase()} of ${col}`;

    AppState.kpis.push({
        id: 'kpi_' + Date.now(),
        label,
        column: col,
        op
    });

    labelInput.value = '';
    renderKPICards();
    showToast(`Added KPI: ${label}`);
}

function removeKPI(idx) {
    AppState.kpis.splice(idx, 1);
    renderKPICards();
}

function getFilteredData() {
    if (!AppState.dataset) return [];
    if (!AppState.activeFilters || !Object.keys(AppState.activeFilters).length) {
        return AppState.dataset;
    }

    return AppState.dataset.filter(row => {
        for (const [col, filterVal] of Object.entries(AppState.activeFilters)) {
            if (Array.isArray(filterVal) && filterVal.length > 0) {
                if (!filterVal.includes(String(row[col]))) return false;
            } else if (typeof filterVal === 'object' && filterVal !== null) {
                const num = Number(row[col]);
                if (!isNaN(num)) {
                    if (filterVal.min !== undefined && num < filterVal.min) return false;
                    if (filterVal.max !== undefined && num > filterVal.max) return false;
                }
            }
        }
        return true;
    });
}

function renderKPICards() {
    const container = document.getElementById('kpiCards');
    if (!container) return;

    if (!AppState.kpis.length) {
        // Pre-populate sensible starter KPIs if empty
        if (AppState.dataset && AppState.columns.length) {
            AppState.kpis = [
                { id: 'k1', label: 'Total Records', column: '(rows)', op: 'count' }
            ];
            const numCols = AppState.columns.filter(c => AppState.types[c] === 'numeric');
            if (numCols.length) {
                AppState.kpis.push({ id: 'k2', label: `Total ${numCols[0]}`, column: numCols[0], op: 'sum' });
                AppState.kpis.push({ id: 'k3', label: `Average ${numCols[0]}`, column: numCols[0], op: 'mean' });
            }
        }
    }

    const filtered = getFilteredData();
    let html = '';

    AppState.kpis.forEach((kpi, idx) => {
        let val = '—';
        if (filtered.length) {
            if (kpi.column === '(rows)') {
                val = filtered.length.toLocaleString();
            } else {
                const nums = filtered.map(r => r[kpi.column]).filter(v => typeof v === 'number');
                if (nums.length) {
                    if (kpi.op === 'sum') val = nums.reduce((a,b) => a+b, 0);
                    else if (kpi.op === 'mean') val = nums.reduce((a,b) => a+b, 0) / nums.length;
                    else if (kpi.op === 'min') val = Math.min(...nums);
                    else if (kpi.op === 'max') val = Math.max(...nums);
                    else if (kpi.op === 'count') val = nums.length;
                    else if (kpi.op === 'median') {
                        const s = [...nums].sort((a,b) => a-b);
                        const m = Math.floor(s.length / 2);
                        val = s.length % 2 === 0 ? (s[m-1] + s[m])/2 : s[m];
                    } else if (kpi.op === 'std') {
                        const meanVal = nums.reduce((a, b) => a + b, 0) / nums.length;
                        const variance = nums.reduce((acc, v) => acc + Math.pow(v - meanVal, 2), 0) / nums.length;
                        val = Math.sqrt(variance);
                    }
                    if (typeof val === 'number') {
                        val = val.toLocaleString(undefined, { maximumFractionDigits: AppState.settings.decimals || 2 });
                    }
                }
            }
        }

        html += `
            <div class="kpi-card" style="position:relative;">
                <button onclick="removeKPI(${idx})" title="Remove KPI" style="position:absolute;top:10px;right:10px;background:none;border:none;color:var(--muted);cursor:pointer;font-size:12px;">
                    <i class="fa-solid fa-xmark"></i>
                </button>
                <div class="kpi-top">
                    <span class="kpi-label">${kpi.label}</span>
                    <span class="kpi-icon"><i class="fa-solid fa-gauge-high"></i></span>
                </div>
                <div class="kpi-value">${val}</div>
                <div class="kpi-sub">${kpi.op.toUpperCase()}(${kpi.column}) · ${filtered.length.toLocaleString()} rows</div>
            </div>
        `;
    });

    container.innerHTML = html;
}

function renderKPIFilters() {
    let filterContainer = document.getElementById('kpiFiltersBar');
    if (!filterContainer) {
        const kpiPage = document.getElementById('page-kpis');
        if (!kpiPage) return;
        filterContainer = document.createElement('div');
        filterContainer.id = 'kpiFiltersBar';
        filterContainer.className = 'card';
        filterContainer.style.marginBottom = '20px';
        const defineCard = kpiPage.querySelector('.card');
        if (defineCard) defineCard.after(filterContainer);
    }

    if (!AppState.dataset) {
        filterContainer.innerHTML = '<p class="text-muted">Load a dataset to configure interactive filters.</p>';
        return;
    }

    const filtered = getFilteredData();
    const catCols = AppState.columns.filter(c => AppState.types[c] === 'categorical').slice(0, 4);

    let html = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">
            <div style="display:flex;align-items:center;gap:10px;">
                <h3 style="font-size:15px;"><i class="fa-solid fa-filter" style="color:var(--accent);"></i> Interactive Dashboard Filters</h3>
                <span class="pill" style="font-size:11px;background:rgba(109,140,255,0.15);color:var(--accent);">
                    Showing ${filtered.length.toLocaleString()} of ${AppState.dataset.length.toLocaleString()} rows (${((filtered.length/AppState.dataset.length)*100).toFixed(0)}%)
                </span>
            </div>
            <div style="display:flex;gap:8px;">
                <button class="btn-sm" onclick="resetKPIFilters()"><i class="fa-solid fa-rotate-left"></i> Reset Filters</button>
                <button class="btn-sm" onclick="exportFilteredData()"><i class="fa-solid fa-file-csv"></i> Export Filtered CSV</button>
            </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(200px, 1fr));gap:14px;">
    `;

    catCols.forEach(col => {
        const uniqueVals = [...new Set(AppState.dataset.map(r => String(r[col] ?? '')))].slice(0, 8);
        const activeVals = AppState.activeFilters[col] || [];

        html += `
            <div style="background:var(--panel2);padding:10px 12px;border-radius:10px;border:1px solid var(--line);">
                <div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:6px;text-transform:uppercase;">${col}</div>
                <div style="display:flex;flex-wrap:wrap;gap:4px;">
                    ${uniqueVals.map(val => {
                        const isSelected = activeVals.includes(val);
                        return `
                            <button class="chip ${isSelected ? 'active' : ''}" style="cursor:pointer;border:1px solid ${isSelected ? 'var(--accent)' : 'transparent'};background:${isSelected ? 'rgba(109,140,255,0.3)' : 'var(--panel)'};" onclick="toggleKPIFilter('${col}', '${val}')">
                                ${val}
                            </button>
                        `;
                    }).join('')}
                </div>
            </div>
        `;
    });

    html += `</div>`;
    filterContainer.innerHTML = html;
}

function toggleKPIFilter(col, val) {
    if (!AppState.activeFilters[col]) {
        AppState.activeFilters[col] = [];
    }
    const idx = AppState.activeFilters[col].indexOf(val);
    if (idx >= 0) {
        AppState.activeFilters[col].splice(idx, 1);
        if (AppState.activeFilters[col].length === 0) delete AppState.activeFilters[col];
    } else {
        AppState.activeFilters[col].push(val);
    }

    renderKPICards();
    renderKPIFilters();
    renderKPICharts();
}

function resetKPIFilters() {
    AppState.activeFilters = {};
    renderKPICards();
    renderKPIFilters();
    renderKPICharts();
    showToast('All filters cleared');
}

function renderKPICharts() {
    const container = document.getElementById('kpiCharts');
    if (!container || !AppState.dataset) return;

    const filtered = getFilteredData();
    const catCols = AppState.columns.filter(c => AppState.types[c] === 'categorical');
    const numCols = AppState.columns.filter(c => AppState.types[c] === 'numeric');

    if (!catCols.length || !numCols.length) {
        container.innerHTML = '';
        return;
    }

    container.innerHTML = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:20px;">
            <div class="card">
                <h3><i class="fa-solid fa-chart-simple" style="color:var(--accent);"></i> ${numCols[0]} by ${catCols[0]} (Filtered)</h3>
                <div style="height:300px;position:relative;margin-top:10px;"><canvas id="kpiChart1"></canvas></div>
            </div>
            <div class="card">
                <h3><i class="fa-solid fa-chart-pie" style="color:var(--green);"></i> Distribution of ${catCols[catCols.length > 1 ? 1 : 0]} (Filtered)</h3>
                <div style="height:300px;position:relative;margin-top:10px;"><canvas id="kpiChart2"></canvas></div>
            </div>
        </div>
    `;

    // Chart 1: Bar
    const agg1 = aggregateData(filtered, catCols[0], numCols[0], 'sum');
    renderChart('kpiChart1', 'bar', agg1.labels, agg1.values, '');

    // Chart 2: Donut
    const targetCat = catCols[catCols.length > 1 ? 1 : 0];
    const agg2 = aggregateData(filtered, targetCat, numCols[0], 'count');
    renderChart('kpiChart2', 'doughnut', agg2.labels, agg2.values, '');
}

function exportFilteredData() {
    const filtered = getFilteredData();
    if (!filtered.length) {
        showToast('No filtered records to export', 'fa-triangle-exclamation');
        return;
    }
    const cols = AppState.columns;
    let csv = cols.map(c => `"${c}"`).join(',') + '\n';
    filtered.forEach(r => {
        csv += cols.map(c => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(',') + '\n';
    });
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `filtered_${AppState.datasetName || 'data'}.csv`;
    a.click();
    showToast(`Exported ${filtered.length.toLocaleString()} filtered records`);
}
