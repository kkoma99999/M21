"""
03 unified scoring py
Input data/phase1 test csv held out test split from script 02
         models all trained models + profiles
Output data/phase1 scored csv

Applied Fixes
1 Leakage fix TEMPORAL SCORE and LOCATION SCORE are now calculated here using profiles saved from Training only JSON This means Test rows are evaluated as completely unknown exactly as expected in reality
2 Fix IS UNUSUAL COUNTRY also calculated here from location profiles json
3 Improvement Clear error messages for each missing file
"""

import sys
sys.stdout.reconfigure(encoding="utf-8")

import json
import numpy as np
import pandas as pd
import joblib
from pathlib import Path
from tensorflow import keras

# Paths
BASE_DIR   = Path(__file__).resolve().parent.parent
TEST_CSV   = BASE_DIR / "data" / "phase1_test.csv"
SCORED_CSV = BASE_DIR / "data" / "phase1_scored.csv"
MODELS_DIR = BASE_DIR / "models"

# Columns excluded from Features not used in predict
LABEL_COLS = [
    "Label", "Attack", "Dataset",
    "TIMESTAMP",
    "SRC_COUNTRY", "SRC_COUNTRY_ENC",
    "HOUR", "DAY_OF_WEEK", "IS_WORKING_HOUR", "IS_WEEKEND",
    "IPV4_SRC_ADDR", "IPV4_DST_ADDR",
    # These columns will be calculated here and should not be in the data
    "TEMPORAL_SCORE", "LOCATION_SCORE", "IS_UNUSUAL_COUNTRY",
]

CLIP_RANGE           = 10.0
EXPECTED_PROB_THRESHOLD = 0.02  # Probability threshold for temporal normalization

# 1 Load

def load_everything():
    print("[1/6] Loading test data and models …")

    for p in [TEST_CSV]:
        if not p.exists():
            print(f"ERROR: {p} not found. Run script 02 first.")
            sys.exit(1)

    df = pd.read_csv(TEST_CSV, low_memory=False)
    print(f"      Test set: {len(df):,} rows × {len(df.columns)} columns")

    cols_to_drop = [c for c in LABEL_COLS if c in df.columns]
    X_raw = df.drop(columns=cols_to_drop)
    y     = df["Label"].values if "Label" in df.columns else np.zeros(len(df))

    scaler      = joblib.load(MODELS_DIR / "scaler.joblib")
    iforest     = joblib.load(MODELS_DIR / "isolation_forest.joblib")
    rf          = joblib.load(MODELS_DIR / "random_forest.joblib")
    autoencoder = keras.models.load_model(MODELS_DIR / "autoencoder.keras")
    score_params= joblib.load(MODELS_DIR / "score_params.joblib")

    X_s = np.clip(
        np.nan_to_num(scaler.transform(X_raw), nan=0.0, posinf=0.0, neginf=0.0),
        -CLIP_RANGE, CLIP_RANGE,
    )

    print(f"      Feature matrix shape: {X_s.shape}")
    print("      All models loaded successfully.")
    return df, X_raw, X_s, y, iforest, autoencoder, rf, score_params

# 2 Contextual Scores Calculated here for the first time after splitting

def compute_temporal_scores(df: pd.DataFrame) -> pd.Series:
    """
    Uses temporal profiles json built from Training only to evaluate each row in Test No leakage
    """
    profile_path = MODELS_DIR / "temporal_profiles.json"
    if not profile_path.exists():
        print("      WARNING: temporal profiles json not found TEMPORAL SCORE = 0.")
        return pd.Series(0.0, index=df.index, dtype=np.float32)

    with open(profile_path, "r") as f:
        profiles = json.load(f)

    global_dict = profiles.get("__GLOBAL__", {})

    required = {"IPV4_SRC_ADDR", "DAY_OF_WEEK", "HOUR"}
    if not required.issubset(df.columns):
        print(f"      WARNING: Missing columns {required - set(df.columns)}. TEMPORAL SCORE = 0.")
        return pd.Series(0.0, index=df.index, dtype=np.float32)

    def _score(row):
        ip     = row["IPV4_SRC_ADDR"]
        dh_key = f"{int(row['DAY_OF_WEEK'])}_{int(row['HOUR'])}"
        user_profile = profiles.get(ip, global_dict)
        prob         = user_profile.get(dh_key, 0.0)
        norm_prob    = min(prob / EXPECTED_PROB_THRESHOLD, 1.0)
        return 1.0 - norm_prob

    scores = df.apply(_score, axis=1).astype(np.float32)
    print(f"      TEMPORAL_SCORE  → mean={scores.mean():.3f}, max={scores.max():.3f}")
    return scores


def compute_location_scores(df: pd.DataFrame) -> tuple[pd.Series, pd.Series]:
    """
    Uses location profiles json built from Training only to evaluate each row in Test No leakage Returns LOCATION SCORE and IS UNUSUAL COUNTRY
    """
    profile_path = MODELS_DIR / "location_profiles.json"
    if not profile_path.exists():
        print("      WARNING: location profiles json not found LOCATION SCORE = 0.")
        zeros = pd.Series(0.0, index=df.index, dtype=np.float32)
        return zeros, zeros.astype(np.int8)

    with open(profile_path, "r") as f:
        profiles = json.load(f)

    required = {"IPV4_SRC_ADDR", "SRC_COUNTRY"}
    if not required.issubset(df.columns):
        print(f"      WARNING: Missing columns {required - set(df.columns)}. LOCATION SCORE = 0.")
        zeros = pd.Series(0.0, index=df.index, dtype=np.float32)
        return zeros, zeros.astype(np.int8)

    def _score(row):
        ip              = row["IPV4_SRC_ADDR"]
        country         = row.get("SRC_COUNTRY", "Unknown")
        # If the IP has no previous profile we consider SA safe by default
        usual_countries = set(profiles.get(ip, ["SA"]))
        return 0 if country in usual_countries else 1

    is_unusual = df.apply(_score, axis=1).astype(np.int8)
    loc_score  = is_unusual.astype(np.float32)
    print(f"      LOCATION_SCORE  → unusual_pct={loc_score.mean()*100:.1f}%")
    return loc_score, is_unusual

# 3 ML Scores

def score_isolation_forest(iforest, X_s: np.ndarray, params: dict) -> np.ndarray:
    raw   = iforest.decision_function(X_s)
    score = (params["if_max"] - raw) / (params["if_max"] - params["if_min"] + 1e-9)
    return np.clip(score, 0.0, 1.0).astype(np.float32)

def score_autoencoder(autoencoder, X_s: np.ndarray, params: dict) -> np.ndarray:
    recon  = autoencoder.predict(X_s, batch_size=512, verbose=0)
    errors = np.mean((X_s - recon) ** 2, axis=1)
    score  = (errors - params["ae_min"]) / (params["ae_max"] - params["ae_min"] + 1e-9)
    return np.clip(score, 0.0, 1.0).astype(np.float32)

def score_random_forest(rf, X_s: np.ndarray) -> np.ndarray:
    return rf.predict_proba(X_s)[:, 1].astype(np.float32)

# 4 Combine

def compute_unified_score(df: pd.DataFrame, if_score, ae_score, rf_score,
                          temporal_score, location_score) -> pd.DataFrame:
    df = df.copy()
    df["IF_SCORE"]        = if_score
    df["AE_SCORE"]        = ae_score
    df["RF_SCORE"]        = rf_score
    df["TEMPORAL_SCORE"]  = temporal_score.values
    df["LOCATION_SCORE"]  = location_score.values

    df["ML_ANOMALY_SCORE"] = (
        0.20 * df["IF_SCORE"] +
        0.20 * df["AE_SCORE"] +
        0.60 * df["RF_SCORE"]
    ).astype(np.float32)

    weighted = (
        0.50 * df["ML_ANOMALY_SCORE"] +
        0.25 * df["TEMPORAL_SCORE"]   +
        0.25 * df["LOCATION_SCORE"]
    )

    df["UNIFIED_RISK_SCORE"] = np.where(
        df["ML_ANOMALY_SCORE"] >= 0.85,
        np.maximum(df["ML_ANOMALY_SCORE"], weighted),
        weighted
    ).astype(np.float32)

    return df

# 5 Severity and Explanation

def classify_severity(score_series: pd.Series) -> pd.Series:
    s    = score_series.values
    tier = np.where(s >= 0.75, "CRITICAL",
           np.where(s >= 0.50, "RED",
           np.where(s >= 0.30, "YELLOW", "NORMAL")))
    return pd.Series(tier, index=score_series.index)

def build_explanation(row) -> str:
    parts = []
    if row["ML_ANOMALY_SCORE"] > 0.5:
        parts.append(f"Network behavior anomaly ({row['ML_ANOMALY_SCORE']:.2f})")
    if row.get("TEMPORAL_SCORE", 0) > 0.5:
        parts.append(f"Off hours activity Hour: {int(row.get('HOUR', 0))}")
    if row.get("LOCATION_SCORE", 0) > 0.5:
        parts.append(f"Unusual location ({row.get('SRC_COUNTRY', 'Unknown')})")
    return " | ".join(parts) if parts else "Normal traffic patterns"

# Main

def main():
    df, X_raw, X_s, y, iforest, autoencoder, rf, score_params = load_everything()

    # Contextual scores No leakage calculated from profiles built on Training only
    print("[2/6] Computing TEMPORAL SCORE from saved profiles …")
    temporal_score = compute_temporal_scores(df)

    print("[3/6] Computing LOCATION SCORE from saved profiles …")
    location_score, is_unusual = compute_location_scores(df)
    df["IS_UNUSUAL_COUNTRY"] = is_unusual

    # ML scores
    print("[4/6] Scoring with Isolation Forest …")
    if_score = score_isolation_forest(iforest, X_s, score_params)

    print("[5/6] Scoring with Autoencoder …")
    ae_score = score_autoencoder(autoencoder, X_s, score_params)

    print("[6/6] Scoring with Random Forest …")
    rf_score = score_random_forest(rf, X_s)

    # Combine
    print("      Computing unified scores and explanations …")
    df = compute_unified_score(df, if_score, ae_score, rf_score,
                               temporal_score, location_score)
    df["SEVERITY"]    = classify_severity(df["UNIFIED_RISK_SCORE"])
    df["EXPLANATION"] = df.apply(build_explanation, axis=1)

    df.to_csv(SCORED_CSV, index=False)

    print(f"\nSUCCESS: Scored data saved → {SCORED_CSV.name}")
    print(f"Severity breakdown:\n{df['SEVERITY'].value_counts().to_string()}")


if __name__ == "__main__":
    main()