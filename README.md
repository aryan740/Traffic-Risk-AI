<div align="center">

<img src="./assets/icon.svg" alt="Traffic Risk Intelligence logo" width="76" height="76" />

# Traffic Risk Intelligence

**Predictive traffic accident severity dashboard with live Open-Meteo weather, interactive route risk mapping, 7×24 weekly heatmaps, explainability, and PWA support.**

[![Live Dashboard](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-059669?style=for-the-badge&logo=githubpages&logoColor=white)](https://aryan740.github.io/Traffic-Risk-AI/)
[![FastAPI Backend](https://img.shields.io/badge/API-Hugging%20Face%20Spaces-2563eb?style=for-the-badge&logo=huggingface&logoColor=white)](https://aryan7004-traffic-risk-api.hf.space/docs)
[![Python](https://img.shields.io/badge/Python-3.10+-3776AB?style=for-the-badge&logo=python&logoColor=white)](./api.py)
[![Scikit-Learn](https://img.shields.io/badge/ML-Scikit--Learn-F7931E?style=for-the-badge&logo=scikitlearn&logoColor=white)](./train_calibrated.py)
[![PWA Ready](https://img.shields.io/badge/PWA-Installable-0f172a?style=for-the-badge)](./manifest.json)

<br />

<img src="./assets/traffic-risk-demo.gif" alt="Traffic Risk Intelligence interactive demo" width="100%" />

</div>

---

## Overview

**Traffic Risk Intelligence** is a decoupled full-stack machine learning web application that estimates the probability that a traffic incident occurring under given atmospheric, temporal, and roadway conditions falls into the **severe / high-impact** class (vs. minor).

The frontend is an installable static **Progressive Web App (PWA)** deployed on **GitHub Pages**, communicating with a containerized **FastAPI + Scikit-Learn** inference API hosted on **Hugging Face Spaces**, enriched client-side with real-time **Open-Meteo** weather data and **Leaflet / OpenStreetMap** routing visualizations.

---

## Highlights & Features

| Feature | Description |
| :--- | :--- |
| **Live Weather Auto-Fill** | Search any city or click **Use My Location** (GPS) to fetch live temperature, visibility, wind speed, humidity, pressure, WMO weather code, and local time via **Open-Meteo** (free, no API key). |
| **Route Risk Analyzer** | Enter Origin & Destination cities (or click directly on the **Leaflet** map) to sample **5 waypoints** along the corridor, pull live weather per waypoint, and score each segment with the ML model. |
| **24-Hour Risk Curve** | Interactive SVG area chart sweeping 8 time slots (`00:00` → `21:00`) with hover tooltips, safest/peak window callouts, and click-to-load hour controls. |
| **7×24 Weekly Risk Heatmap** | Full Mon–Sun × 3-hour risk matrix (56 queries with live progress bar) highlighting the safest and highest-risk slots of the week. |
| **Explainability & Model Card** | Tabbed modal showing architecture, the 92-column feature schema, live Gini `feature_importances_` from `/metadata`, optional `POST /explain` perturbation impacts, and honest holdout-metric support via `model_card.json`. |
| **Scenario Comparison & Presets** | One-click presets (`Clear Commute`, `Rush Hour Rain`, `Dense Night Fog`, `Winter Blizzard`, `Thunderstorm`), Randomize/Reset, pin up to 3 runs side-by-side with delta badges, and shareable URL query links. |
| **History, Export & Cold-Start UX** | Local session history (click to restore), JSON copy, CSV export, live API health pill with latency readout, elapsed timer during HF cold starts, and retryable error states. |
| **US ↔ Metric & Dark Mode** | Seamless `°F / mi / mph` ↔ `°C / km / km/h` conversion across inputs, narratives, comparisons, and history. Full light/dark themes including dark-styled Leaflet map tiles. |
| **Installable PWA** | Web app manifest (`manifest.json`), SVG maskable icon, network-first app-shell service worker (`sw.js`), and automatic install prompt support. |
| **Calibration Pipeline** | Reproducible `train_calibrated.py` comparing SMOTE `RandomForestClassifier`, `CalibratedClassifierCV`, and `HistGradientBoostingClassifier`, outputting `model_card.json`. |

---

## Screenshots

<table>
  <tr>
    <td width="50%" align="center">
      <img src="./assets/dashboard-preview.png" alt="Dark mode dashboard preview" width="100%" /><br />
      <sub><b>Dark Mode Dashboard</b> — Live Chicago weather & radial risk gauge</sub>
    </td>
    <td width="50%" align="center">
      <img src="./assets/route-map.png" alt="Interactive route risk map" width="100%" /><br />
      <sub><b>Route Risk Analyzer</b> — Live 5-waypoint scoring (NYC → Boston)</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <img src="./assets/weekly-heatmap.png" alt="24-hour curve and 7x24 weekly risk heatmap" width="85%" /><br />
      <sub><b>24-Hour Curve &amp; 7×24 Weekly Heatmap</b> — Safest vs. peak travel windows across the week</sub>
    </td>
  </tr>
</table>

---

## Architecture

```mermaid
flowchart LR
    U["User Browser / Installed PWA"] --> GH["GitHub Pages<br/>(HTML, CSS, JS, sw.js)"]
    GH -->|"Live Weather & Geocoding"| OM["Open-Meteo API<br/>(No API Key)"]
    GH -->|"Map Tiles"| OSM["Leaflet + OpenStreetMap"]
    GH -->|"POST /predict, /predict/batch,<br/>/explain, GET /metadata"| HF["Hugging Face Spaces<br/>(Docker + FastAPI)"]
    HF --> RF["Scikit-Learn Model<br/>(92 features, SMOTE)"]
```

---

## API Reference (`api.py` v3.0)

| Method & Endpoint | Purpose |
| :--- | :--- |
| `GET /`, `HEAD /`, `GET /health` | Health check returning status, API version, feature count, and model type. |
| `GET /metadata` | Returns supported weather categories, top global `feature_importances_`, and optional `model_card.json`. |
| `POST /predict` | Strict Pydantic-validated prediction returning `{ severity_class, risk_score }`. |
| `POST /predict/batch` | Batch inference (up to 24 rows per request) powering fast 24h curves, heatmaps, and routes. |
| `POST /explain` | Lightweight perturbation-based feature impacts relative to a neutral daytime Clear baseline. |

> **Compatibility note:** The frontend automatically probes `/metadata`, `/predict/batch`, and `/explain` once per session and gracefully falls back to `/predict` whenever connected to an older v2 container.

---

## Model & Data Details

- **Training Dataset:** Subset of the US Traffic Accidents dataset (`Start_Lat`, `Start_Lng`, temporal, weather, and roadway infrastructure features).
- **Feature Schema (`model_columns.pkl` — 92 columns):**
  - `41` weather condition one-hot indicators
  - `23` wind direction one-hot indicators
  - `14` roadway infrastructure flags (`Junction`, `Traffic_Signal`, `Crossing`, `Stop`, `Railway`, `Roundabout`, `Give_Way`, `Station`, etc.)
  - `7` temporal & spatial fields (`Hour`, `Weekday`, `Month`, `Sunrise_Sunset_Night`, `Start_Lat`, `Start_Lng`, `Distance(mi)`)
  - `5` atmospheric measurements (`Temperature(F)`, `Visibility(mi)`, `Wind_Speed(mph)`, `Humidity(%)`, `Pressure(in)`)
  - `2` regional state encodings (`State_OH`, `State_WV`)
- **Class Imbalance:** Handled via **SMOTE** (Synthetic Minority Over-sampling Technique).
- **Weather Encoding Fix (`api.py` v3.0):** Uses exact-match-first lookup so `"Rain"` matches `Weather_Condition_Rain` cleanly instead of setting every column containing `"rain"` to `1`.
- **Known Limitation:** Raw historical accident probabilities can look counter-intuitive because drivers slow down in severe weather and severe weather occurs less frequently. **Educational ML demo only** — do not rely on it for real-world driving safety decisions.

---

## Local Setup & Retraining

### 1. Clone the repository
```bash
git clone https://github.com/aryan740/Traffic-Risk-AI.git
cd Traffic-Risk-AI
```

### 2. Run the FastAPI backend locally
```bash
pip install -r requirements.txt
uvicorn api:app --reload --port 7860
```

### 3. Serve the frontend PWA locally
```bash
python -m http.server 8000
```
Open `http://localhost:8000` in your browser.

### 4. Retrain & calibrate (optional)
```bash
pip install pandas scikit-learn imbalanced-learn joblib
python train_calibrated.py --csv US_Accidents_March23.csv --sample 200000 --method sigmoid
```
This evaluates **RandomForest (SMOTE)**, **Calibrated RandomForest**, and **HistGradientBoosting (SMOTE)** on a holdout split, writes the best compressed `traffic_severity_model.pkl`, updates `model_columns.pkl`, and generates **`model_card.json`** (ROC-AUC, F1, Precision, Recall, Brier Score, confusion matrix, and real feature importances).

---

## Project Structure

```text
Traffic-Risk-AI/
├── index.html                 # Semantic HTML5 layout, route map, heatmap, tabbed Model Card
├── style.css                  # Responsive bento grid, light/dark themes, Leaflet styling
├── script.js                  # Open-Meteo, Leaflet routes, 24h curve, 7×24 heatmap, PWA logic
├── manifest.json              # Web App Manifest for installable PWA
├── sw.js                      # Network-first app-shell service worker
├── api.py                     # Hardened FastAPI v3.0 inference & explainability server
├── train_calibrated.py        # Reproducible SMOTE + probability calibration training pipeline
├── compress.py                # Joblib model compression utility
├── Dockerfile                 # Non-root container image for Hugging Face Spaces (port 7860)
├── requirements.txt           # Backend Python dependencies
├── traffic_severity_model.pkl # Compressed trained Random Forest artifact
├── model_columns.pkl          # Exact 92-column feature schema
└── assets/
    ├── icon.svg               # App icon & favicon
    ├── dashboard-preview.png  # Dark mode hero screenshot
    ├── route-map.png          # Route Risk Analyzer screenshot
    ├── weekly-heatmap.png     # 24h curve & 7×24 heatmap screenshot
    └── traffic-risk-demo.gif  # Animated walkthrough GIF
```

---

## Tech Stack

- **Frontend:** HTML5, CSS3 (Custom Properties, Grid, Dark Mode), Vanilla JS (ES6+), Leaflet, Open-Meteo API, PWA (`manifest.json` + Service Worker)
- **Backend:** Python 3.10, FastAPI, Uvicorn, Pydantic v2, Docker (Hugging Face Spaces)
- **ML:** Scikit-Learn, Pandas, Joblib, SMOTE (`imbalanced-learn`)

## License & Author

Built by **Aryan Goyat** — [GitHub](https://github.com/aryan740) · [LinkedIn](https://www.linkedin.com/in/aryan-goyat-35b985286/) · [Portfolio](https://aryan740.github.io/Portfolio/)
