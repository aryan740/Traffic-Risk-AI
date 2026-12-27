import json
from pathlib import Path
from typing import Dict, List, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import joblib
import pandas as pd

app = FastAPI(
    title="Traffic Risk Intelligence API",
    description="Predicts traffic accident severity risk from weather, time, and roadway infrastructure data.",
    version="3.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

model = joblib.load("traffic_severity_model.pkl")
model_columns = list(joblib.load("model_columns.pkl"))

WEATHER_COLUMNS = [col for col in model_columns if col.startswith("Weather_Condition_")]
AVAILABLE_WEATHER = sorted({col.replace("Weather_Condition_", "", 1) for col in WEATHER_COLUMNS})


def _extract_feature_importances() -> List[Dict[str, object]]:
    estimator = model
    # Handle CalibratedClassifierCV wrappers gracefully
    if not hasattr(estimator, "feature_importances_") and hasattr(estimator, "calibrated_classifiers_"):
        inner = estimator.calibrated_classifiers_[0]
        estimator = getattr(inner, "estimator", getattr(inner, "base_estimator", estimator))

    if hasattr(estimator, "feature_importances_"):
        raw = estimator.feature_importances_
        pairs = sorted(zip(model_columns, raw), key=lambda x: float(x[1]), reverse=True)
        return [
            {"feature": str(name), "importance": round(float(val), 5)}
            for name, val in pairs[:20]
        ]
    return []


def _load_model_card() -> Optional[dict]:
    path = Path("model_card.json")
    if path.exists():
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            return None
    return None


GLOBAL_IMPORTANCES = _extract_feature_importances()
MODEL_CARD = _load_model_card()


class TrafficData(BaseModel):
    Hour: int = Field(..., ge=0, le=23, description="Hour of day (0-23)")
    Weekday: int = Field(..., ge=0, le=6, description="Day of week (0=Monday .. 6=Sunday)")
    Month: int = Field(..., ge=1, le=12, description="Month (1-12)")
    Temperature: float = Field(..., ge=-80, le=150, description="Temperature in Fahrenheit")
    Visibility: float = Field(..., ge=0, le=100, description="Visibility in miles")
    Wind_Speed: float = Field(..., ge=0, le=200, description="Wind speed in mph")
    Humidity: float = Field(..., ge=0, le=100, description="Relative humidity (%)")
    Junction: int = Field(..., ge=0, le=1)
    Traffic_Signal: int = Field(..., ge=0, le=1)
    Crossing: int = Field(..., ge=0, le=1)
    Stop: int = Field(..., ge=0, le=1)
    Weather: str = Field(..., min_length=1, max_length=64)

    # Optional extended features supported by the trained model columns
    Sunrise_Sunset_Night: Optional[int] = Field(default=None, ge=0, le=1)
    Pressure: Optional[float] = Field(default=None, ge=25.0, le=32.0)
    Distance: Optional[float] = Field(default=1.0, ge=0.0, le=100.0)
    Railway: Optional[int] = Field(default=0, ge=0, le=1)
    Roundabout: Optional[int] = Field(default=0, ge=0, le=1)
    Give_Way: Optional[int] = Field(default=0, ge=0, le=1)
    Station: Optional[int] = Field(default=0, ge=0, le=1)
    Amenity: Optional[int] = Field(default=0, ge=0, le=1)
    Bump: Optional[int] = Field(default=0, ge=0, le=1)
    Traffic_Calming: Optional[int] = Field(default=0, ge=0, le=1)
    No_Exit: Optional[int] = Field(default=0, ge=0, le=1)
    Start_Lat: Optional[float] = Field(default=36.77, ge=-90.0, le=90.0)
    Start_Lng: Optional[float] = Field(default=-119.41, ge=-180.0, le=180.0)


class BatchTrafficRequest(BaseModel):
    items: List[TrafficData] = Field(..., min_length=1, max_length=24)


def _encode_row(data: TrafficData) -> pd.DataFrame:
    df = pd.DataFrame(0.0, index=[0], columns=model_columns)

    numeric_map = {
        "Hour": data.Hour,
        "Weekday": data.Weekday,
        "Month": data.Month,
        "Temperature(F)": data.Temperature,
        "Visibility(mi)": data.Visibility,
        "Wind_Speed(mph)": data.Wind_Speed,
        "Humidity(%)": data.Humidity,
        "Junction": data.Junction,
        "Traffic_Signal": data.Traffic_Signal,
        "Crossing": data.Crossing,
        "Stop": data.Stop,
        "Distance(mi)": data.Distance if data.Distance is not None else 1.0,
        "Start_Lat": data.Start_Lat if data.Start_Lat is not None else 36.77,
        "Start_Lng": data.Start_Lng if data.Start_Lng is not None else -119.41,
        "Railway": data.Railway or 0,
        "Roundabout": data.Roundabout or 0,
        "Give_Way": data.Give_Way or 0,
        "Station": data.Station or 0,
        "Amenity": data.Amenity or 0,
        "Bump": data.Bump or 0,
        "Traffic_Calming": data.Traffic_Calming or 0,
        "No_Exit": data.No_Exit or 0,
    }

    for col, val in numeric_map.items():
        if col in df.columns:
            df.at[0, col] = float(val)

    if "Pressure(in)" in df.columns and data.Pressure is not None:
        df.at[0, "Pressure(in)"] = float(data.Pressure)

    if "Sunrise_Sunset_Night" in df.columns:
        is_night = data.Sunrise_Sunset_Night
        if is_night is None:
            is_night = 1 if (data.Hour < 6 or data.Hour >= 19) else 0
        df.at[0, "Sunrise_Sunset_Night"] = float(is_night)

    # Exact weather match first (prevents "Rain" lighting up "Heavy Rain", "Light Rain", etc.)
    target = data.Weather.strip().lower()
    exact_col = next((c for c in WEATHER_COLUMNS if c.replace("Weather_Condition_", "", 1).lower() == target), None)
    if exact_col:
        df.at[0, exact_col] = 1.0
    else:
        partial_col = next((c for c in WEATHER_COLUMNS if target in c.lower()), None)
        if partial_col:
            df.at[0, partial_col] = 1.0

    return df


@app.api_route("/", methods=["GET", "HEAD"])
@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "version": app.version,
        "features": len(model_columns),
        "model_type": type(model).__name__,
    }


@app.get("/metadata")
def get_metadata():
    return {
        "version": app.version,
        "model_type": type(model).__name__,
        "total_features": len(model_columns),
        "weather_conditions": AVAILABLE_WEATHER,
        "feature_importances": GLOBAL_IMPORTANCES,
        "model_card": MODEL_CARD,
    }


@app.post("/predict")
def predict_severity(data: TrafficData):
    df = _encode_row(data)
    prediction = int(model.predict(df)[0])
    probability = float(model.predict_proba(df)[0][1] * 100.0)
    return {
        "severity_class": prediction,
        "risk_score": round(probability, 2),
    }


@app.post("/explain")
def explain_prediction(data: TrafficData):
    """Lightweight perturbation-based local explanation relative to neutral daytime baseline."""
    df = _encode_row(data)
    base_prob = float(model.predict_proba(df)[0][1] * 100.0)

    neutral = {
        "Hour": 14,
        "Weekday": 2,
        "Month": 6,
        "Temperature": 72.0,
        "Visibility": 10.0,
        "Wind_Speed": 5.0,
        "Humidity": 50.0,
        "Junction": 0,
        "Traffic_Signal": 0,
        "Crossing": 0,
        "Stop": 0,
        "Weather": "Clear",
    }

    contributions = []
    for field, baseline_val in neutral.items():
        if getattr(data, field) == baseline_val:
            continue
        perturbed = data.model_copy(update={field: baseline_val})
        if field == "Hour" and data.Sunrise_Sunset_Night is None:
            perturbed = perturbed.model_copy(update={"Sunrise_Sunset_Night": 0})
        p_prob = float(model.predict_proba(_encode_row(perturbed))[0][1] * 100.0)
        delta = round(base_prob - p_prob, 2)
        if abs(delta) >= 0.05:
            contributions.append({
                "feature": field,
                "value": getattr(data, field),
                "impact_pts": delta,
            })

    contributions.sort(key=lambda c: abs(float(c["impact_pts"])), reverse=True)
    return {
        "risk_score": round(base_prob, 2),
        "contributions": contributions[:8],
    }


@app.post("/predict/batch")
def predict_batch(payload: BatchTrafficRequest):
    batch_df = pd.concat([_encode_row(item) for item in payload.items], ignore_index=True)
    preds = model.predict(batch_df)
    probs = model.predict_proba(batch_df)[:, 1] * 100.0
    return {
        "predictions": [
            {"severity_class": int(p), "risk_score": round(float(prob), 2)}
            for p, prob in zip(preds, probs)
        ]
    }
