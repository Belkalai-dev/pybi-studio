# PyBI Studio

A generic Business Intelligence and Machine Learning workbench built with **Python, FastAPI, Pandas, Scikit-Learn, HTML5, CSS3, JavaScript, and Chart.js**.

PyBI Studio starts clean with no preloaded test data—users upload their own **CSV**, **Excel (`.xlsx` / `.xls`)**, **SQLite (`.db` / `.sqlite`)**, or **JSON** dataset and move from raw data cleaning and exploration to **30 chart types** (with search, filters, guides, and importance) and **11 Machine Learning models** (with detailed guides, model importance, and feature importance).

---

## Project Structure

```text
pybi_studio/
|-- css/
|   |-- style.css            # Core layout, sidebar, themes, forms, and responsive rules
|   `-- pages.css            # Data tables, column profiles, quality bars, and guide cards
|-- img/
|   `-- logo.svg             # PyBI Studio vector logo
|-- js/
|   |-- api.js               # FastAPI REST API client with offline client-side fallback
|   |-- app.js               # Navigation, tabs, themes, accent colors, and session state
|   |-- charts.js            # Chart.js 4.4 rendering engine (all 30 chart types)
|   |-- data.js              # File upload, type inference, data cleaning, and exports
|   |-- explorer.js          # Searchable table, column profiling, correlations, inspector
|   |-- kpis.js              # Custom KPIs and reactive multi-select filtering
|   |-- ml.js                # ML training, comparison, K-Means clustering, model guides
|   |-- report.js            # Multi-chart report builder, JSON save, standalone HTML export
|   `-- visualization.js     # 30-chart catalog, live search/filter, guides & importance
|-- index.html               # Single-page application interface
|-- server.py                # FastAPI backend server (upload, profile, clean, ML, export)
|-- test_server.py           # Automated backend test suite
|-- requirements.txt         # Python dependencies
`-- README.md                # Project structure and run instructions
```

---

## How to Run

### 1. Prerequisites
- Python **3.10+**
- `pip`

### 2. Install Dependencies
```bash
cd pybi_studio
pip install -r requirements.txt
```

### 3. Start the Application
Run the FastAPI server:
```bash
python server.py
```
Or with Uvicorn:
```bash
uvicorn server:app --host 127.0.0.1 --port 8000
```

Then open your browser at:
**http://127.0.0.1:8000** (or **http://localhost:8000**)

### 4. Run Automated Tests
```bash
python test_server.py
```

---

## Key Features

- **Data Import**: Upload your own CSV/TSV, Excel (`.xlsx`/`.xls`), SQLite (`.db`/`.sqlite`), or JSON files.
- **Data Cleaning**: Non-destructive working copy with missing-value imputation (`drop`, `mean`, `median`, `mode`, `constant`, `forward_fill`), duplicate removal, column dropping, original/cleaned toggle, and CSV/JSON/SQLite export.
- **Data Explorer**: Paginated searchable preview, column profiles, quality scorecard, Pearson correlation heatmap, and column inspector.
- **Visualization Studio (30 Charts)**: Live search and category filtering across 30 chart types (Comparison, Trend & Time, Part-to-Whole, Distribution, Relationship, Business & Flow), each with a **Chart Guide** and **Importance** panel.
- **Dashboard & KPIs**: Custom KPI builder (`count`, `sum`, `mean`, `min`, `max`, `std`) with interactive category filters.
- **Report Builder**: Combine charts, reorder, export configuration as JSON, or export a standalone interactive HTML report.
- **Machine Learning Studio**:
  - **Regression**: Linear Regression, Ridge Regression (L2), SVR (RBF), Decision Tree Regressor, Random Forest Regressor.
  - **Classification**: Logistic Regression, SVC (RBF), Gaussian Naive Bayes, Decision Tree Classifier, Random Forest Classifier.
  - **Clustering**: K-Means Clustering with Elbow Inertia scan and 2D PCA projection.
  - **Model Guide & Importance**: Detailed breakdown of how each model works, why it matters, how feature importance is measured, best use cases, and limitations.
