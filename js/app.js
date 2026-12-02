/* ====================================================================
   PyBI Studio – Core Application Logic (app.js)
   Navigation, tabs, settings, themes, search, session management
   ==================================================================== */

// ============ APPLICATION STATE ============
const AppState = {
    currentPage: 'dashboard',
    originalDataset: null,
    dataset: null,
    datasetName: null,
    columns: [],
    types: {},
    charts: [],
    vizBoard: [],
    kpis: [],
    activeFilters: {},
    opsLog: [],
    ml: {
        trained: null,
        comparison: null,
        clustering: null
    },
    settings: {
        mode: 'midnight',
        accent: 'Indigo',
        brandName: 'PyBI Studio',
        brandTagline: 'BI · ML Workspace',
        previewRows: 25,
        decimals: 2
    }
};

const ACCENTS = {
    Indigo: '#6d8cff', Cyan: '#39c6d8', Emerald: '#35c98b', Amber: '#f5ad55',
    Rose: '#fb7185', Violet: '#a78bfa', Orange: '#fb923c', Teal: '#2dd4bf'
};

// ============ NAVIGATION ============
function navigateTo(page) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    const target = document.getElementById('page-' + page);
    if (target) target.classList.add('active');

    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.page === page);
    });

    AppState.currentPage = page;

    // Trigger page-specific renders
    if (page === 'explorer' && AppState.dataset) {
        if (typeof renderExplorer === 'function') renderExplorer();
    } else if (page === 'cleaning' && AppState.dataset) {
        if (typeof renderCleaning === 'function') renderCleaning();
    } else if (page === 'visualization') {
        if (typeof initVisualizationStudio === 'function') initVisualizationStudio();
        if (AppState.dataset && typeof populateVizSelects === 'function') populateVizSelects();
        if (typeof renderVizBoard === 'function') renderVizBoard();
    } else if (page === 'kpis' && AppState.dataset) {
        if (typeof populateKPISelects === 'function') populateKPISelects();
    } else if (page === 'report') {
        if (typeof renderReportPage === 'function') renderReportPage();
    } else if (page === 'ml') {
        if (typeof renderMLGuideTab === 'function') renderMLGuideTab();
        if (typeof renderSelectedMLAlgoGuide === 'function') renderSelectedMLAlgoGuide();
        if (AppState.dataset && typeof initMLSelectors === 'function') initMLSelectors();
    }
}

function toggleSidebar() {
    document.getElementById('sidebar')?.classList.toggle('open');
}

// ============ TABS HANDLER ============
document.addEventListener('click', function(e) {
    const tabBtn = e.target.closest('.tab');
    if (tabBtn) {
        const container = tabBtn.closest('.tabs-container');
        const tabId = tabBtn.dataset.tab;
        container.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
        container.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        tabBtn.classList.add('active');
        const content = document.getElementById('tab-' + tabId);
        if (content) content.classList.add('active');
    }
});

// ============ TOAST NOTIFICATIONS ============
function showToast(message, icon = 'fa-circle-check') {
    const toast = document.createElement('div');
    toast.className = 'notification-toast';
    toast.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${message}</span>`;
    document.body.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(30px)';
    }, 2800);
    setTimeout(() => toast.remove(), 3200);
}

// ============ THEME / SETTINGS ============
function initAccentGrid() {
    const grid = document.getElementById('accentGrid');
    if (!grid) return;
    grid.innerHTML = '';
    for (const [name, hex] of Object.entries(ACCENTS)) {
        const btn = document.createElement('button');
        btn.className = 'accent-btn' + (AppState.settings.accent === name ? ' active' : '');
        btn.style.background = hex;
        btn.title = name;
        btn.onclick = () => changeAccent(name, hex);
        grid.appendChild(btn);
    }
}

function changeAccent(name, hex) {
    AppState.settings.accent = name;
    document.documentElement.style.setProperty('--accent', hex);
    const r = parseInt(hex.slice(1,3), 16), g = parseInt(hex.slice(3,5), 16), b = parseInt(hex.slice(5,7), 16);
    const a2 = '#' + [r,g,b].map(c => Math.round(c * 0.7).toString(16).padStart(2, '0')).join('');
    document.documentElement.style.setProperty('--accent2', a2);
    initAccentGrid();
    saveLocalSettings();
    showToast(`Accent changed to ${name}`);
}

function changeThemeMode(mode) {
    const modes = {
        midnight: { bg:'#090e1b', side:'#0c1424', panel:'#131e31', panel2:'#18243a', line:'#25334a', text:'#edf3ff', muted:'#9aa8bf' },
        slate: { bg:'#141a22', side:'#10151c', panel:'#1c242f', panel2:'#243040', line:'#2e3947', text:'#edf3ff', muted:'#9aa8bf' },
        black: { bg:'#000000', side:'#050506', panel:'#0d0d10', panel2:'#17171c', line:'#26262d', text:'#edf3ff', muted:'#9aa8bf' },
        light: { bg:'#f4f7fb', side:'#ffffff', panel:'#ffffff', panel2:'#f8fafc', line:'#e2e8f0', text:'#0f172a', muted:'#64748b' }
    };

    const m = modes[mode] || modes.midnight;
    for (const [k, v] of Object.entries(m)) {
        document.documentElement.style.setProperty('--' + k, v);
    }

    if (mode === 'light') {
        document.body.style.background = m.bg;
    } else {
        document.body.style.background = `radial-gradient(circle at 80% -10%, rgba(27,40,80,0.9) 0, transparent 34%), ${m.bg}`;
    }

    AppState.settings.mode = mode;

    // Update radio buttons
    document.querySelectorAll('input[name="bgMode"]').forEach(r => {
        r.checked = (r.value === mode);
    });

    // Update Theme Toggle Icon
    const themeIcon = document.querySelector('.top-actions .icon-btn[title="Theme"] i');
    if (themeIcon) {
        themeIcon.className = mode === 'light' ? 'fa-solid fa-sun' : 'fa-solid fa-moon';
    }

    saveLocalSettings();
}

function toggleThemeLightDark() {
    const newMode = AppState.settings.mode === 'light' ? 'midnight' : 'light';
    changeThemeMode(newMode);
    showToast(`Switched to ${newMode} theme`);
}

function toggleThemeModeQuick() {
    toggleThemeLightDark();
}

function handleGlobalSearch(event) {
    if (event.key === 'Enter') {
        const query = (event.target.value || '').trim().toLowerCase();
        if (!query) return;

        const map = {
            'dash': 'dashboard',
            'home': 'dashboard',
            'import': 'import',
            'upload': 'import',
            'sqlite': 'import',
            'clean': 'cleaning',
            'drop': 'cleaning',
            'missing': 'cleaning',
            'dupe': 'cleaning',
            'explore': 'explorer',
            'table': 'explorer',
            'profile': 'explorer',
            'corr': 'explorer',
            'viz': 'visualization',
            'chart': 'visualization',
            'kpi': 'kpis',
            'filter': 'kpis',
            'report': 'report',
            'ml': 'ml',
            'model': 'ml',
            'train': 'ml',
            'predict': 'ml',
            'cluster': 'ml',
            'settings': 'settings'
        };

        for (const [key, page] of Object.entries(map)) {
            if (query.includes(key)) {
                navigateTo(page);
                showToast(`Navigated to ${page.toUpperCase()}`);
                return;
            }
        }
    }
}

function updateBranding() {
    const name = document.getElementById('setBrandName')?.value || 'PyBI Studio';
    const tag = document.getElementById('setBrandTag')?.value || 'BI · ML Workspace';
    document.querySelector('.brand-name').textContent = name;
    document.querySelector('.brand-sub').textContent = tag;
    document.title = name;
    AppState.settings.brandName = name;
    AppState.settings.brandTagline = tag;
    saveLocalSettings();
}

function resetSettings() {
    changeThemeMode('midnight');
    changeAccent('Indigo', '#6d8cff');
    const brandInput = document.getElementById('setBrandName');
    const tagInput = document.getElementById('setBrandTag');
    if (brandInput) brandInput.value = 'PyBI Studio';
    if (tagInput) tagInput.value = 'BI · ML Workspace';
    updateBranding();
    showToast('Settings restored to defaults');
}

function resetSession() {
    AppState.dataset = null;
    AppState.workingDataset = null;
    AppState.originalDataset = null;
    AppState.datasetName = null;
    AppState.columns = [];
    AppState.types = {};
    AppState.charts = [];
    AppState.vizBoard = [];
    AppState.kpis = [];
    AppState.activeFilters = {};
    AppState.opsLog = [];
    AppState.ml = { trained: null, comparison: null, clustering: null };
    AppState.currentVizData = null;
    ['kpi-records', 'kpi-missing', 'kpi-duplicates', 'kpi-complete'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = '—';
    });
    const step1 = document.getElementById('step-1');
    if (step1) {
        step1.classList.remove('done');
        step1.textContent = '1';
    }
    const pill = document.getElementById('activeDatasetPill');
    if (pill) pill.style.display = 'none';
    const previewEl = document.getElementById('importPreview');
    if (previewEl) previewEl.style.display = 'none';
    const vizPrev = document.getElementById('vizPreviewContainer');
    if (vizPrev) vizPrev.innerHTML = '<p class="text-muted">Upload a dataset and configure the chart</p>';
    const mlRes = document.getElementById('mlResults');
    if (mlRes) mlRes.innerHTML = '';
    const kpiCards = document.getElementById('kpiCards');
    if (kpiCards) kpiCards.innerHTML = '';
    const kpiCharts = document.getElementById('kpiCharts');
    if (kpiCharts) kpiCharts.innerHTML = '';
    updateDatasetCard();
    navigateTo('dashboard');
    showToast('Session has been reset');
}

function saveLocalSettings() {
    try {
        localStorage.setItem('pybi_settings', JSON.stringify(AppState.settings));
        if (typeof PyBI_API !== 'undefined') {
            PyBI_API.saveSettings(AppState.settings);
        }
    } catch (e) {}
}

async function loadSavedSettings() {
    try {
        let saved = null;
        if (typeof PyBI_API !== 'undefined') {
            saved = await PyBI_API.getSettings();
        }
        if (!saved) {
            const local = localStorage.getItem('pybi_settings');
            if (local) saved = JSON.parse(local);
        }
        if (saved) {
            Object.assign(AppState.settings, saved);
            if (saved.mode) changeThemeMode(saved.mode);
            if (saved.accent && ACCENTS[saved.accent]) changeAccent(saved.accent, ACCENTS[saved.accent]);
            if (saved.brandName) {
                const b = document.getElementById('setBrandName');
                if (b) b.value = saved.brandName;
                updateBranding();
            }
        }
    } catch (e) {}
}

// ============ GLOBAL QUICK SEARCH ============
function initQuickSearch() {
    const input = document.querySelector('.search-bar input');
    if (!input || input.id !== 'globalSearchInput') return;

    input.addEventListener('keydown', function(e) {
        if (e.key === 'Enter') {
            const query = input.value.trim().toLowerCase();
            if (!query) return;

            const map = {
                'dash': 'dashboard',
                'home': 'dashboard',
                'import': 'import',
                'upload': 'import',
                'clean': 'cleaning',
                'drop': 'cleaning',
                'missing': 'cleaning',
                'dupe': 'cleaning',
                'explore': 'explorer',
                'table': 'explorer',
                'profile': 'explorer',
                'corr': 'explorer',
                'viz': 'visualization',
                'chart': 'visualization',
                'kpi': 'kpis',
                'filter': 'kpis',
                'report': 'report',
                'export': 'report',
                'ml': 'ml',
                'model': 'ml',
                'train': 'ml',
                'regress': 'ml',
                'classif': 'ml',
                'cluster': 'ml',
                'setting': 'settings',
                'theme': 'settings',
                'color': 'settings'
            };

            for (const [k, page] of Object.entries(map)) {
                if (query.includes(k)) {
                    navigateTo(page);
                    showToast(`Navigated to ${page.toUpperCase()}`);
                    input.value = '';
                    return;
                }
            }

            // Fallback: search in dataset
            if (AppState.dataset) {
                navigateTo('explorer');
                const expInput = document.getElementById('explorerSearchInput');
                if (expInput) {
                    expInput.value = query;
                    onExplorerSearch(query);
                }
                input.value = '';
            }
        }
    });
}

// ============ DATASET CARD UPDATE ============
function updateDatasetCard() {
    const card = document.getElementById('datasetCard');
    if (!card) return;

    if (AppState.dataset && AppState.dataset.length) {
        const rows = AppState.dataset.length;
        const cols = AppState.columns.length;
        card.innerHTML = `
            <strong><span class="status-dot"></span>${AppState.datasetName || 'Dataset'}</strong>
            <span>${rows.toLocaleString()} rows · ${cols} columns</span>
        `;
        updateHomeKPIs();
        const sessDataset = document.getElementById('sessDataset');
        if (sessDataset) sessDataset.textContent = AppState.datasetName;
    } else {
        card.innerHTML = `
            <strong><span class="status-dot off"></span>No dataset</strong>
            <span>Upload a file to begin</span>
        `;
        const sessDataset = document.getElementById('sessDataset');
        if (sessDataset) sessDataset.textContent = '—';
    }

    const sessOps = document.getElementById('sessOps');
    const sessCharts = document.getElementById('sessCharts');
    if (sessOps) sessOps.textContent = AppState.opsLog.length;
    if (sessCharts) sessCharts.textContent = AppState.charts.length;
}

function updateHomeKPIs() {
    if (!AppState.dataset) return;
    const data = AppState.dataset;
    const rows = data.length;
    const cols = AppState.columns.length;

    let missing = 0, complete = 0;
    data.forEach(row => {
        let rowComplete = true;
        AppState.columns.forEach(col => {
            if (row[col] === null || row[col] === undefined || row[col] === '') {
                missing++;
                rowComplete = false;
            }
        });
        if (rowComplete) complete++;
    });

    const seen = new Set();
    let dupes = 0;
    data.forEach(row => {
        const key = JSON.stringify(row);
        if (seen.has(key)) dupes++;
        seen.add(key);
    });

    const elRec = document.getElementById('kpi-records');
    const elMiss = document.getElementById('kpi-missing');
    const elDup = document.getElementById('kpi-duplicates');
    const elComp = document.getElementById('kpi-complete');
    if (elRec) elRec.textContent = rows.toLocaleString();
    if (elMiss) elMiss.textContent = missing.toLocaleString();
    if (elDup) elDup.textContent = dupes.toLocaleString();
    if (elComp) elComp.textContent = complete.toLocaleString();

    const step1 = document.getElementById('step-1');
    if (step1) {
        step1.classList.add('done');
        step1.innerHTML = '<i class="fa-solid fa-check"></i>';
    }

    const pill = document.getElementById('activeDatasetPill');
    if (pill) {
        pill.textContent = `Active: ${AppState.datasetName || 'Dataset'} (${rows.toLocaleString()} rows)`;
        pill.style.display = 'inline-block';
    }
}

// ============ APP INITIALIZATION ============
document.addEventListener('DOMContentLoaded', function() {
    initAccentGrid();
    initQuickSearch();
    updateDatasetCard();
    loadSavedSettings();
    if (typeof initFileDropZone === 'function') {
        initFileDropZone();
    }

    // Initialize Visualization & ML Guides so users can explore guides anytime
    if (typeof initVisualizationStudio === 'function') initVisualizationStudio();
    if (typeof renderMLGuideTab === 'function') renderMLGuideTab();
    if (typeof renderSelectedMLAlgoGuide === 'function') renderSelectedMLAlgoGuide();
});
