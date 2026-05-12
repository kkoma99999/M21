"""
phase2 step2 score eval py
Task Apply AI models Inference and evaluate final performance on Phase 2

Applied Fixes
1 Compatibility LABEL COLS perfectly match script 02 and 03 TEMPORAL SCORE and LOCATION SCORE are calculated in phase2 step1 prepare py and come ready in phase2 enriched csv not removed from X raw
2 Fix TEMPORAL SCORE and LOCATION SCORE read directly from df calculated without leakage in Step 1 and used in Unified Score
3 Improvement Clear error messages and check for column existence before use
4 Improvement Print full confusion matrix with FPR
"""

import sys
sys.stdout.reconfigure(encoding="utf-8")

import numpy as np
import pandas as pd
import joblib
from pathlib import Path
from tensorflow import keras
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score,
    f1_score, confusion_matrix, roc_auc_score,
)

BASE_DIR     = Path(__file__).resolve().parent.parent
ENRICHED_CSV = BASE_DIR / "data" / "phase2_enriched.csv"
SCORED_CSV   = BASE_DIR / "data" / "phase2_final_results.csv"
MODELS_DIR   = BASE_DIR / "models"

# Columns excluded from Features not used in predict
# TEMPORAL SCORE LOCATION SCORE and IS UNUSUAL COUNTRY calculated in Step 1
# and kept in df but excluded from X raw because models were not trained on them
LABEL_COLS = [
    "Label", "Attack", "Dataset",
    "TIMESTAMP",
    "SRC_COUNTRY", "SRC_COUNTRY_ENC",
    "HOUR", "DAY_OF_WEEK", "IS_WORKING_HOUR", "IS_WEEKEND",
    "IPV4_SRC_ADDR", "IPV4_DST_ADDR",
    "TEMPORAL_SCORE", "LOCATION_SCORE", "IS_UNUSUAL_COUNTRY",
]

CLIP_RANGE = 10.0
THRESHOLD  = 0.50

# Helpers

def classify_severity(score_series: pd.Series) -> pd.Series:
    s    = score_series.values
    tier = np.where(s >= 0.75, "CRITICAL",
           np.where(s >= 0.50, "RED",
           np.where(s >= 0.30, "YELLOW", "NORMAL")))
    return pd.Series(tier, index=score_series.index)

def build_explanation(row) -> str:
    parts = []
    if row["ML_ANOMALY_SCORE"] > 0.5:
        parts.append(f"Network anomaly ({row['ML_ANOMALY_SCORE']:.2f})")
    if row.get("TEMPORAL_SCORE", 0) > 0.5:
        parts.append("Off-hours activity")
    if row.get("LOCATION_SCORE", 0) > 0.5:
        parts.append(f"Unusual location ({row.get('SRC_COUNTRY', 'Unknown')})")
    return " | ".join(parts) if parts else "Normal traffic"

# Main

def main():
    # 1 Load
    print("[1/3] Loading Phase 2 Data and Phase 1 Models …")

    if not ENRICHED_CSV.exists():
        print(f"ERROR: {ENRICHED_CSV} not found Run phase2 step1 prepare py first.")
        sys.exit(1)

    df = pd.read_csv(ENRICHED_CSV, low_memory=False)
    print(f"      Loaded: {len(df):,} rows × {len(df.columns)} columns")

    # Check for Label existence
    if "Label" not in df.columns:
        print("ERROR: 'Label' column not found in enriched CSV.")
        sys.exit(1)
    y_true = df["Label"].values

    # Extract Features exactly what script 02 excludes
    cols_to_drop = [c for c in LABEL_COLS if c in df.columns]
    X_raw = df.drop(columns=cols_to_drop)
    print(f"      Feature columns: {len(X_raw.columns)}")

    # Load models
    scaler      = joblib.load(MODELS_DIR / "scaler.joblib")
    iforest     = joblib.load(MODELS_DIR / "isolation_forest.joblib")
    rf          = joblib.load(MODELS_DIR / "random_forest.joblib")
    autoencoder = keras.models.load_model(MODELS_DIR / "autoencoder.keras")
    score_params= joblib.load(MODELS_DIR / "score_params.joblib")

    X_s = np.clip(
        np.nan_to_num(scaler.transform(X_raw), nan=0.0, posinf=0.0, neginf=0.0),
        -CLIP_RANGE, CLIP_RANGE,
    )
    print("      Models loaded successfully.")

    # 2 Score
    print("[2/3] Scoring Traffic AI and Context …")

    # Isolation Forest
    raw_if   = iforest.decision_function(X_s)
    if_score = np.clip(
        (score_params["if_max"] - raw_if) / (score_params["if_max"] - score_params["if_min"] + 1e-9),
        0, 1,
    )

    # Autoencoder
    recon    = autoencoder.predict(X_s, batch_size=512, verbose=0)
    ae_err   = np.mean((X_s - recon) ** 2, axis=1)
    ae_score = np.clip(
        (ae_err - score_params["ae_min"]) / (score_params["ae_max"] - score_params["ae_min"] + 1e-9),
        0, 1,
    )

    # Random Forest
    rf_score = rf.predict_proba(X_s)[:, 1]

    df["IF_SCORE"] = if_score
    df["AE_SCORE"] = ae_score
    df["RF_SCORE"] = rf_score

    df["ML_ANOMALY_SCORE"] = (
        0.20 * if_score + 0.20 * ae_score + 0.60 * rf_score
    ).astype(np.float32)

    # Read contextual scores from Step 1 calculated without leakage
    temporal_score = df["TEMPORAL_SCORE"] if "TEMPORAL_SCORE" in df.columns else pd.Series(0.0, index=df.index)
    location_score = df["LOCATION_SCORE"] if "LOCATION_SCORE" in df.columns else pd.Series(0.0, index=df.index)

    df["UNIFIED_RISK_SCORE"] = (
        0.50 * df["ML_ANOMALY_SCORE"] +
        0.25 * temporal_score           +
        0.25 * location_score
    ).astype(np.float32)

    df["SEVERITY"]    = classify_severity(df["UNIFIED_RISK_SCORE"])
    df["EXPLANATION"] = df.apply(build_explanation, axis=1)

    # 3 Evaluate
    print("[3/3] Evaluating System Performance on Phase 2 …\n")
    y_pred = (df["UNIFIED_RISK_SCORE"] >= THRESHOLD).astype(int)

    cm          = confusion_matrix(y_true, y_pred, labels=[0, 1])
    tn, fp, fn, tp = cm.ravel()
    fpr         = fp / (fp + tn) if (fp + tn) > 0 else 0.0

    try:
        auc = roc_auc_score(y_true, df["UNIFIED_RISK_SCORE"])
        auc_str = f"{auc:.4f}"
    except ValueError:
        auc_str = "N/A single class"

    print(" Phase 2 Evaluation Results ")
    print(f"  Accuracy  : {accuracy_score(y_true, y_pred):.4f}")
    print(f"  Precision : {precision_score(y_true, y_pred, zero_division=0):.4f}")
    print(f"  Recall    : {recall_score(y_true, y_pred, zero_division=0):.4f}")
    print(f"  F1 Score  : {f1_score(y_true, y_pred, zero_division=0):.4f}")
    print(f"  ROC-AUC   : {auc_str}")
    print(f"  FPR       : {fpr:.6f}  False Positive Rate")
    print()
    print(f"  Confusion Matrix TN={tn}, FP={fp}, FN={fn}, TP={tp}")
    print(f"  Severity breakdown:")
    print(df["SEVERITY"].value_counts().to_string(header=False))

    df.to_csv(SCORED_CSV, index=False)
    print(f"\nFinal results saved → {SCORED_CSV.name}")


if __name__ == "__main__":
    main()