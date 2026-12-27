# Traffic Risk Intelligence

**Live Demo:** [View Dashboard](https://aryan740.github.io/Traffic-Risk-AI/)  
**Live API Endpoint:** `https://aryan7004-traffic-risk-api.hf.space/predict`  
**Interactive API Docs:** `https://aryan7004-traffic-risk-api.hf.space/docs`

## Overview
**Traffic Risk Intelligence** is a full-stack machine learning web application that predicts the severity probability of traffic accidents based on weather, time-of-day, and roadway infrastructure telemetry.

It uses a decoupled architecture: a responsive static dashboard hosted on **GitHub Pages** connected to a containerized **FastAPI + Scikit-Learn** inference API on **Hugging Face Spaces**.

## Key Features
- **Live ML Prediction Gauge:** Animated SVG radial gauge, 5-segment threat meter, binary class readout, and latency badge.
- **Cold-Start Resilience:** Live API health indicator in the header, button lock with elapsed timer, automatic cold-start notice, and retryable error states.
- **Synced Controls & Unit Toggle:** Sliders + numeric inputs with inline validation, instant **US (°F / mi / mph) ↔ Metric (°C / km / km/h)** conversion, and exposed `Humidity` & `Stop Sign` controls.
- **Quick Scenario Presets & Shareable Links:** One-click scenarios (`Clear Commute`, `Rush Hour Rain`, `Dense Night Fog`, `Winter Blizzard`, `Thunderstorm`), randomize/reset buttons, and URL query-string sharing.
- **24-Hour Risk Curve:** Sweeps 8 time slots across the day (`00:00` → `21:00`) using your current weather & road setup to reveal the safest and highest-risk travel windows (uses `/predict/batch` when available, with automatic fallback to `/predict`).
- **Scenario Comparison & History:** Pin up to 3 scenarios side-by-side with delta badges, keep local prediction history, restore past inputs in one click, copy JSON payloads, or export history to CSV.
- **Dark / Light Theme & Accessibility:** Full dark mode, semantic HTML5 landmarks, keyboard focus states, properly linked labels, `aria-live` updates, and responsive mobile-first CSS grid.
- **Hardened FastAPI Backend (`api.py`):** Strict Pydantic range validation, exact-match-first weather one-hot encoding (prevents `"Rain"` from triggering multiple rain columns simultaneously), optional extended model features (`Sunrise_Sunset_Night`, `Pressure`, `Railway`, `Roundabout`, `Give_Way`, `Station`), `/health`, `/metadata`, and `/predict/batch`.

## Tech Stack
- **Frontend:** HTML5, CSS3 (Custom Properties, Grid, Dark Mode), Vanilla JavaScript
- **Backend:** Python 3.10, FastAPI, Uvicorn, Pydantic, Docker (Hugging Face Spaces)
- **Machine Learning:** Scikit-Learn (`RandomForestClassifier`), Pandas, Joblib, SMOTE

## Local Setup

1. **Clone the repository:**
```bash
git clone https://github.com/aryan740/Traffic-Risk-AI.git
cd Traffic-Risk-AI
```

2. **Install dependencies and run the API locally:**
```bash
pip install -r requirements.txt
uvicorn api:app --reload --port 7860
```

3. **Open the dashboard:**
Serve the folder locally (e.g. `python -m http.server 8000`) and open `http://localhost:8000`.
