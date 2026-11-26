/* ====================================================================
   PyBI Studio – Report Builder Studio (report.js)
   Multi-chart reports, reordering, duplicate, delete,
   JSON configuration save/load, and standalone HTML export
   ==================================================================== */

function renderReportPage() {
    const list = document.getElementById('reportChartsList');
    if (!list) return;

    if (!AppState.charts.length) {
        list.innerHTML = `
            <div class="empty-state">
                <i class="fa-solid fa-file-lines"></i>
                <p>The report is currently empty.</p>
                <div style="margin-top:14px;display:flex;gap:10px;justify-content:center;">
                    <button class="btn-primary" onclick="generateStarterCharts()"><i class="fa-solid fa-wand-magic-sparkles"></i> Generate Starter Charts</button>
                    <button class="btn-secondary" onclick="navigateTo('visualization')"><i class="fa-solid fa-plus"></i> Build a Chart</button>
                </div>
            </div>
        `;
        return;
    }

    let html = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit, minmax(420px, 1fr));gap:20px;">
            ${AppState.charts.map((c, i) => `
                <div class="card" style="position:relative;border:1px solid var(--line);">
                    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
                        <input type="text" class="form-input" value="${c.title}" style="font-weight:700;font-size:14px;background:transparent;border:1px solid transparent;padding:4px 6px;" onchange="updateReportChartTitle(${i}, this.value)">
                        <div style="display:flex;gap:4px;">
                            <button class="btn-sm" title="Move Up" onclick="moveReportChart(${i}, -1)" ${i === 0 ? 'disabled' : ''}><i class="fa-solid fa-arrow-up"></i></button>
                            <button class="btn-sm" title="Move Down" onclick="moveReportChart(${i}, 1)" ${i === AppState.charts.length - 1 ? 'disabled' : ''}><i class="fa-solid fa-arrow-down"></i></button>
                            <button class="btn-sm" title="Duplicate" onclick="duplicateReportChart(${i})"><i class="fa-solid fa-copy"></i></button>
                            <button class="btn-sm" title="Delete" style="color:var(--red);" onclick="deleteReportChart(${i})"><i class="fa-solid fa-trash"></i></button>
                        </div>
                    </div>
                    <div style="height:260px;position:relative;">
                        <canvas id="reportChartCanvas_${i}"></canvas>
                    </div>
                    <div style="display:flex;justify-content:space-between;margin-top:10px;font-size:11px;color:var(--muted);">
                        <span>Type: <b>${c.type}</b> · ${c.agg || 'val'} of ${c.y} by ${c.x}</span>
                        <span>${c.labels?.length || 0} categories</span>
                    </div>
                </div>
            `).join('')}
        </div>
    `;

    list.innerHTML = html;

    // Draw Chart.js instances
    requestAnimationFrame(() => {
        AppState.charts.forEach((c, i) => {
            renderChart(`reportChartCanvas_${i}`, c.type, c.labels, c.values, '', c.extraOptions || {});
        });
    });
}

function addReportChart() {
    navigateTo('visualization');
    showToast('Search and configure any of the 30 chart types, then click "Add to report"');
}

function updateReportChartTitle(idx, newTitle) {
    if (AppState.charts[idx]) {
        AppState.charts[idx].title = newTitle;
    }
}

function moveReportChart(idx, dir) {
    const target = idx + dir;
    if (target < 0 || target >= AppState.charts.length) return;
    const temp = AppState.charts[idx];
    AppState.charts[idx] = AppState.charts[target];
    AppState.charts[target] = temp;
    renderReportPage();
}

function duplicateReportChart(idx) {
    const clone = JSON.parse(JSON.stringify(AppState.charts[idx]));
    clone.id = 'chart_' + Date.now();
    clone.title += ' (Copy)';
    AppState.charts.splice(idx + 1, 0, clone);
    updateDatasetCard();
    renderReportPage();
    showToast('Chart duplicated');
}

function deleteReportChart(idx) {
    AppState.charts.splice(idx, 1);
    updateDatasetCard();
    renderReportPage();
    showToast('Chart removed from report');
}

function generateStarterCharts() {
    if (!AppState.dataset) {
        showToast('Please load a dataset first', 'fa-triangle-exclamation');
        return;
    }

    const nums = AppState.columns.filter(c => AppState.types[c] === 'numeric');
    const cats = AppState.columns.filter(c => AppState.types[c] === 'categorical');

    if (!cats.length || !nums.length) {
        showToast('Need at least 1 category and 1 numeric column', 'fa-triangle-exclamation');
        return;
    }

    AppState.charts = [];

    // Chart 1: Bar
    const agg1 = aggregateData(AppState.dataset, cats[0], nums[0], 'sum');
    AppState.charts.push({
        id: 'starter_1',
        type: 'bar',
        x: cats[0],
        y: nums[0],
        agg: 'sum',
        title: `Total ${nums[0]} by ${cats[0]}`,
        labels: agg1.labels,
        values: agg1.values
    });

    // Chart 2: Donut
    if (cats.length > 1) {
        const agg2 = aggregateData(AppState.dataset, cats[1], nums[0], 'sum');
        AppState.charts.push({
            id: 'starter_2',
            type: 'doughnut',
            x: cats[1],
            y: nums[0],
            agg: 'sum',
            title: `${nums[0]} Distribution by ${cats[1]}`,
            labels: agg2.labels,
            values: agg2.values
        });
    }

    // Chart 3: Line / Area
    if (nums.length > 1) {
        const agg3 = aggregateData(AppState.dataset, cats[0], nums[1], 'mean');
        AppState.charts.push({
            id: 'starter_3',
            type: 'line',
            x: cats[0],
            y: nums[1],
            agg: 'mean',
            title: `Average ${nums[1]} by ${cats[0]}`,
            labels: agg3.labels,
            values: agg3.values
        });
    }

    updateDatasetCard();
    renderReportPage();
    showToast(`Generated ${AppState.charts.length} starter charts`);
}

function exportReportJSON() {
    const config = {
        title: document.getElementById('reportTitle')?.value || 'PyBI Studio Report',
        datasetName: AppState.datasetName,
        generatedAt: new Date().toISOString(),
        charts: AppState.charts,
        kpis: AppState.kpis
    };
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `report_${AppState.datasetName || 'pybi'}.json`;
    a.click();
    showToast('Report configuration exported as JSON');
}

function exportReportHTML() {
    if (!AppState.charts.length) {
        showToast('Add at least one chart before exporting', 'fa-triangle-exclamation');
        return;
    }

    const title = document.getElementById('reportTitle')?.value || 'PyBI Studio Report';
    const chartConfigs = AppState.charts.map(c => ({
        type: c.type,
        title: c.title,
        labels: c.labels,
        values: c.values,
        extraOptions: c.extraOptions || {}
    }));

    const rendererScript = [
        'const chartInstances = {};',
        `const CHART_PALETTE = ${JSON.stringify(CHART_PALETTE)};`,
        getChartColors.toString(),
        getChartColorsAlpha.toString(),
        hexAlpha.toString(),
        defaultGridScales.toString(),
        renderChart.toString()
    ].join('\n');

    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${title}</title>
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&display=swap" rel="stylesheet">
    <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
    <style>
        body { font-family: 'Inter', sans-serif; background: #090e1b; color: #edf3ff; padding: 30px; margin: 0; }
        .header { margin-bottom: 30px; border-bottom: 1px solid #25334a; padding-bottom: 20px; }
        .title { font-size: 26px; font-weight: 800; margin-bottom: 6px; }
        .meta { color: #9aa8bf; font-size: 13px; }
        .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(450px, 1fr)); gap: 24px; }
        .card { background: #131e31; border: 1px solid #25334a; border-radius: 16px; padding: 20px; box-shadow: 0 8px 24px rgba(0,0,0,0.2); }
        .card-title { font-size: 15px; font-weight: 700; margin-bottom: 16px; color: #6d8cff; }
        .chart-container { height: 300px; position: relative; }
    </style>
</head>
<body>
    <div class="header">
        <div class="title">${title}</div>
        <div class="meta">Dataset: ${AppState.datasetName || 'Workspace Data'} · Generated on ${new Date().toLocaleString()} · Powered by PyBI Studio</div>
    </div>
    <div class="grid">
        ${chartConfigs.map((c, i) => `
            <div class="card">
                <div class="card-title">${c.title}</div>
                <div class="chart-container"><canvas id="exportCanvas_${i}"></canvas></div>
            </div>
        `).join('')}
    </div>
    <script>
        ${rendererScript}
        const configs = ${JSON.stringify(chartConfigs)};
        configs.forEach((cfg, idx) => {
            renderChart('exportCanvas_' + idx, cfg.type, cfg.labels, cfg.values, '', cfg.extraOptions || {});
        });
    </script>
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: 'text/html' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `report_${Date.now()}.html`;
    a.click();
    showToast('Standalone interactive HTML report exported!');
}
