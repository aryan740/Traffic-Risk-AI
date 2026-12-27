"""
Reproducible training & probability-calibration pipeline for Traffic Risk Intelligence.

Compares:
  1. RandomForestClassifier (baseline, SMOTE-balanced)
  2. CalibratedClassifierCV (RandomForest + isotonic/sigmoid probability calibration)
  3. HistGradientBoostingClassifier (calibrated gradient boosting baseline)

Outputs:
  - traffic_severity_model.pkl (compressed with joblib compress=5)
  - model_columns.pkl
  - model_card.json (real holdout metrics, confusion matrix, feature importances)

Usage:
  pip install pandas scikit-learn imbalanced-learn joblib
  python train_calibrated.py --csv US_Accidents_March23.csv --sample 200000
"""

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from imblearn.over_sampling import SMOTE
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from sklearn.model_selection import train_test_split


BASE_FEATURES = [
    "Start_Lat",
    "Start_Lng",
    "Distance(mi)",
    "Temperature(F)",
    "Humidity(%)",
    "Pressure(in)",
    "Visibility(mi)",
    "Wind_Speed(mph)",
    "Amenity",
    "Bump",
    "Crossing",
    "Give_Way",
    "Junction",
    "No_Exit",
    "Railway",
    "Roundabout",
    "Station",
    "Stop",
    "Traffic_Calming",
    "Traffic_Signal",
    "Turning_Loop",
]


def load_and_prepare(csv_path: str, sample_size: int, seed: int):
    df = pd.read_csv(csv_path)
    if sample_size and len(df) > sample_size:
        df = df.sample(n=sample_size, random_state=seed)

    df["Start_Time"] = pd.to_datetime(df["Start_Time"], errors="coerce")
    df = df.dropna(subset=["Start_Time", "Severity"])

    df["Hour"] = df["Start_Time"].dt.hour
    df["Weekday"] = df["Start_Time"].dt.weekday
    df["Month"] = df["Start_Time"].dt.month
    # Binary severity: 0 = minor (1-2), 1 = severe (3-4)
    y = (df["Severity"] >= 3).astype(int)

    cols = [c for c in BASE_FEATURES if c in df.columns] + ["Hour", "Weekday", "Month"]
    cat_cols = [c for c in ["Weather_Condition", "Sunrise_Sunset", "Wind_Direction", "State"] if c in df.columns]

    X = df[cols + cat_cols].copy()
    for c in cols:
        X[c] = pd.to_numeric(X[c], errors="coerce").fillna(X[c].median() if X[c].notna().any() else 0.0)
    X = pd.get_dummies(X, columns=cat_cols, drop_first=True, dtype=float)
    return X, y


def evaluate(name: str, model, X_test: pd.DataFrame, y_test: pd.Series):
    preds = model.predict(X_test)
    probs = model.predict_proba(X_test)[:, 1]
    return {
        "model_name": name,
        "accuracy": round(float(accuracy_score(y_test, preds)), 4),
        "precision": round(float(precision_score(y_test, preds, zero_division=0)), 4),
        "recall": round(float(recall_score(y_test, preds, zero_division=0)), 4),
        "f1": round(float(f1_score(y_test, preds, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_test, probs)), 4),
        "brier_score": round(float(brier_score_loss(y_test, probs)), 4),
        "confusion_matrix": confusion_matrix(y_test, preds).tolist(),
    }


def main():
    parser = argparse.ArgumentParser(description="Train and calibrate Traffic Risk severity classifier.")
    parser.add_argument("--csv", required=True, help="Path to US Accidents CSV dataset.")
    parser.add_argument("--sample", type=int, default=200000, help="Max rows to sample (0 = use all).")
    parser.add_argument("--method", choices=["sigmoid", "isotonic"], default="sigmoid", help="Calibration method.")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    print(f"Loading dataset from {args.csv}...")
    X, y = load_and_prepare(args.csv, args.sample, args.seed)
    print(f"Prepared {len(X):,} rows × {X.shape[1]} features (positive rate: {y.mean():.2%})")

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=args.seed, stratify=y
    )

    smote = SMOTE(random_state=args.seed)
    X_train_bal, y_train_bal = smote.fit_resample(X_train, y_train)
    print(f"SMOTE balanced train set: {len(X_train_bal):,} rows")

    rf_base = RandomForestClassifier(
        n_estimators=120,
        max_depth=16,
        min_samples_leaf=4,
        n_jobs=-1,
        random_state=args.seed,
    )
    rf_base.fit(X_train_bal, y_train_bal)

    rf_cal = CalibratedClassifierCV(rf_base, method=args.method, cv=3)
    rf_cal.fit(X_test.iloc[: len(X_test) // 2], y_test.iloc[: len(y_test) // 2])

    hgb = HistGradientBoostingClassifier(
        max_depth=8,
        learning_rate=0.06,
        max_iter=200,
        random_state=args.seed,
    )
    hgb.fit(X_train_bal, y_train_bal)

    holdout_X = X_test.iloc[len(X_test) // 2 :]
    holdout_y = y_test.iloc[len(y_test) // 2 :]

    candidates = [
        ("RandomForest (SMOTE)", rf_base),
        (f"RandomForest + Calibration ({args.method})", rf_cal),
        ("HistGradientBoosting (SMOTE)", hgb),
    ]
    results = [evaluate(name, mdl, holdout_X, holdout_y) for name, mdl in candidates]
    for r in results:
        print(f"{r['model_name']}: ROC-AUC={r['roc_auc']}  F1={r['f1']}  Brier={r['brier_score']}")

    # Pick model with highest ROC-AUC, tie-break on lowest Brier score
    best_name, best_model = max(
        zip([c[0] for c in candidates], [c[1] for c in candidates]),
        key=lambda pair: (
            next(r for r in results if r["model_name"] == pair[0])["roc_auc"],
            -next(r for r in results if r["model_name"] == pair[0])["brier_score"],
        ),
    )
    best_metrics = next(r for r in results if r["model_name"] == best_name)

    joblib.dump(best_model, "traffic_severity_model.pkl", compress=5)
    joblib.dump(list(X.columns), "model_columns.pkl")

    # Save global feature importances from base Random Forest
    top_importances = sorted(
        zip(X.columns, rf_base.feature_importances_),
        key=lambda x: x[1],
        reverse=True,
    )[:20]

    card = {
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "selected_model": best_name,
        "dataset_rows": int(len(X)),
        "train_rows_after_smote": int(len(X_train_bal)),
        "holdout_rows": int(len(holdout_X)),
        "positive_rate": round(float(y.mean()), 4),
        "n_features": int(X.shape[1]),
        "metrics": best_metrics,
        "comparison": results,
        "feature_importances": [
            {"feature": str(name), "importance": round(float(val), 5)}
            for name, val in top_importances
        ],
    }
    Path("model_card.json").write_text(json.dumps(card, indent=2), encoding="utf-8")
    print(f"Saved best model ({best_name}) and model_card.json.")


if __name__ == "__main__":
    main()
