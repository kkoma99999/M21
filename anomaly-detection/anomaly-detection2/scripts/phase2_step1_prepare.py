"""
phase2 step1 prepare py
Task Prepare Phase 2 data Inference Mode

Does not train any new profiles
Loads saved JSON profiles from Phase 1 to evaluate time and location anomalies

Applied Fixes
1 Fragility fix All columns are verified to exist before use Clear warning messages instead of unexpected exceptions
2 Fix PKT SIZE COLS filtered to include only those actually present in data
3 Compatibility same EXPECTED PROB THRESHOLD used in 03 unified scoring py
4 Fix IS WORKING HOUR and IS WEEKEND if not present in phase2 eval subset csv they are derived from TIMESTAMP
"""

import sys
sys.stdout.reconfigure(encoding="utf-8")

import json
import numpy as np
import pandas as pd
from pathlib import Path
from scipy.stats import entropy as scipy_entropy

# Paths
BASE_DIR   = Path(__file__).resolve().parent.parent
INPUT_CSV  = BASE_DIR / "data" / "phase2_eval_subset.csv"
OUTPUT_CSV = BASE_DIR / "data" / "phase2_enriched.csv"
MODELS_DIR = BASE_DIR / "models"

SAUDI_WEEKEND           = [4, 5]   # Fri Sat
EXPECTED_PROB_THRESHOLD = 0.02    # Matches Phase 1

PKT_SIZE_COLS = [
    "NUM_PKTS_UP_TO_128_BYTES", "NUM_PKTS_128_TO_256_BYTES",
    "NUM_PKTS_256_TO_512_BYTES", "NUM_PKTS_512_TO_1024_BYTES",
    "NUM_PKTS_1024_TO_1514_BYTES",
]

# Step 0 Ensure temporal columns exist

def ensure_temporal_columns(df: pd.DataFrame) -> pd.DataFrame:
    """
    HOUR DAY OF WEEK IS WORKING HOUR and IS WEEKEND exist in phase1
    but might be missing in phase2 Derived from TIMESTAMP if needed
    """
    missing_temporal = [c for c in ["HOUR", "DAY_OF_WEEK", "IS_WORKING_HOUR", "IS_WEEKEND"]
                        if c not in df.columns]

    if not missing_temporal:
        return df   # Everything is present

    if "TIMESTAMP" not in df.columns:
        print(f"      WARNING: TIMESTAMP missing cannot derive {missing_temporal} Setting to 0.")
        for c in missing_temporal:
            df[c] = 0
        return df

    ts = pd.to_datetime(df["TIMESTAMP"], errors="coerce")
    if "HOUR" in missing_temporal:
        df["HOUR"] = ts.dt.hour.fillna(0).astype(np.int8)
    if "DAY_OF_WEEK" in missing_temporal:
        df["DAY_OF_WEEK"] = ts.dt.dayofweek.fillna(0).astype(np.int8)
    if "IS_WORKING_HOUR" in missing_temporal:
        df["IS_WORKING_HOUR"] = ((df["HOUR"] >= 8) & (df["HOUR"] < 17)).astype(np.int8)
    if "IS_WEEKEND" in missing_temporal:
        df["IS_WEEKEND"] = df["DAY_OF_WEEK"].isin(SAUDI_WEEKEND).astype(np.int8)

    print(f"      Derived temporal columns: {missing_temporal}")
    return df

# Layer 1 Derived Network Features

def _row_entropy(row: np.ndarray) -> float:
    total = row.sum()
    if total == 0:
        return 0.0
    probs = row / total
    return float(scipy_entropy(probs, base=2))

def add_network_features(df: pd.DataFrame) -> pd.DataFrame:
    print("[1/3] Adding Network features Derived from NetFlow …")

    # Check basic columns
    for pair in [("IN_BYTES", "OUT_BYTES"), ("IN_PKTS", "OUT_PKTS")]:
        for col in pair:
            if col not in df.columns:
                print(f"      WARNING: Column '{col}' missing setting to 0.")
                df[col] = 0

    df["BYTES_RATIO"]      = (df["IN_BYTES"]  / (df["OUT_BYTES"]  + 1)).astype(np.float32)
    df["PKTS_RATIO"]       = (df["IN_PKTS"]   / (df["OUT_PKTS"]   + 1)).astype(np.float32)
    df["AVG_PKT_SIZE_IN"]  = (df["IN_BYTES"]  / (df["IN_PKTS"]    + 1)).astype(np.float32)
    df["AVG_PKT_SIZE_OUT"] = (df["OUT_BYTES"] / (df["OUT_PKTS"]   + 1)).astype(np.float32)

    if "SRC_TO_DST_AVG_THROUGHPUT" in df.columns and "DST_TO_SRC_AVG_THROUGHPUT" in df.columns:
        df["THROUGHPUT_RATIO"] = (
            df["SRC_TO_DST_AVG_THROUGHPUT"] / (df["DST_TO_SRC_AVG_THROUGHPUT"] + 1)
        ).astype(np.float32)

    # Only existing columns
    existing_pkt_cols = [c for c in PKT_SIZE_COLS if c in df.columns]
    if existing_pkt_cols:
        pkt_matrix = df[existing_pkt_cols].values.astype(np.float64)
        df["PKT_SIZE_ENTROPY"] = np.apply_along_axis(_row_entropy, 1, pkt_matrix).astype(np.float32)
    else:
        print("      WARNING: PKT_SIZE_COLS not found PKT_SIZE_ENTROPY = 0.")
        df["PKT_SIZE_ENTROPY"] = np.float32(0.0)

    if "L4_SRC_PORT" in df.columns and "L4_DST_PORT" in df.columns:
        df["PORT_DIFF"] = (df["L4_SRC_PORT"] - df["L4_DST_PORT"]).abs().astype(np.int32)
    else:
        print("      WARNING: L4_SRC_PORT or L4_DST_PORT missing PORT_DIFF = 0.")
        df["PORT_DIFF"] = np.int32(0)

    return df

# Layer 2 Temporal Inference

def process_temporal_inference(df: pd.DataFrame) -> pd.DataFrame:
    print("[2/3] Evaluating Temporal Risk Using Phase 1 Profiles …")

    profile_path = MODELS_DIR / "temporal_profiles.json"
    if not profile_path.exists():
        print("      ERROR: temporal_profiles.json not found Run Phase 1 first.")
        df["TEMPORAL_SCORE"] = np.float32(0.0)
        return df

    with open(profile_path, "r") as f:
        profiles = json.load(f)

    global_dict = profiles.get("__GLOBAL__", {})

    required = {"IPV4_SRC_ADDR", "DAY_OF_WEEK", "HOUR"}
    if not required.issubset(df.columns):
        missing = required - set(df.columns)
        print(f"      WARNING: Missing columns {missing}. TEMPORAL_SCORE = 0.")
        df["TEMPORAL_SCORE"] = np.float32(0.0)
        return df

    def _score(row):
        ip           = row["IPV4_SRC_ADDR"]
        dh_key       = f"{int(row['DAY_OF_WEEK'])}_{int(row['HOUR'])}"
        user_profile = profiles.get(ip, global_dict)
        prob         = user_profile.get(dh_key, 0.0)
        norm_prob    = min(prob / EXPECTED_PROB_THRESHOLD, 1.0)
        return 1.0 - norm_prob

    df["TEMPORAL_SCORE"] = df.apply(_score, axis=1).astype(np.float32)
    print(f"      TEMPORAL_SCORE → mean={df['TEMPORAL_SCORE'].mean():.3f}")
    return df

# Layer 3 Location Inference

def process_location_inference(df: pd.DataFrame) -> pd.DataFrame:
    print("[3/3] Evaluating Location Risk Using Phase 1 Profiles …")

    profile_path = MODELS_DIR / "location_profiles.json"
    if not profile_path.exists():
        print("      ERROR: location_profiles.json not found Run Phase 1 first.")
        df["LOCATION_SCORE"]  = np.float32(0.0)
        df["IS_UNUSUAL_COUNTRY"] = np.int8(0)
        return df

    with open(profile_path, "r") as f:
        profiles = json.load(f)

    required = {"IPV4_SRC_ADDR", "SRC_COUNTRY"}
    if not required.issubset(df.columns):
        missing = required - set(df.columns)
        print(f"      WARNING: Missing columns {missing}. LOCATION_SCORE = 0.")
        df["LOCATION_SCORE"]     = np.float32(0.0)
        df["IS_UNUSUAL_COUNTRY"] = np.int8(0)
        return df

    def _score(row):
        ip              = row["IPV4_SRC_ADDR"]
        country         = row.get("SRC_COUNTRY", "Unknown")
        usual_countries = set(profiles.get(ip, ["SA"]))
        return 0 if country in usual_countries else 1

    is_unusual = df.apply(_score, axis=1).astype(np.int8)
    df["IS_UNUSUAL_COUNTRY"] = is_unusual
    df["LOCATION_SCORE"]     = is_unusual.astype(np.float32)
    print(f"      LOCATION_SCORE → unusual_pct={df['LOCATION_SCORE'].mean()*100:.1f}%")
    return df

# Main

def main():
    print(" Starting Phase 2 Preparation ")

    if not INPUT_CSV.exists():
        print(f"ERROR: {INPUT_CSV} not found.")
        sys.exit(1)

    df = pd.read_csv(INPUT_CSV, low_memory=False)
    print(f"      Loaded: {len(df):,} rows × {len(df.columns)} columns")

    df.fillna(0, inplace=True)
    df.replace([np.inf, -np.inf], 0, inplace=True)

    df = ensure_temporal_columns(df)
    df = add_network_features(df)
    df = process_temporal_inference(df)
    df = process_location_inference(df)

    df.to_csv(OUTPUT_CSV, index=False)
    print(f"\nSUCCESS: Phase 2 Enriched Data saved → {OUTPUT_CSV.name}")
    print(f"         {len(df):,} rows × {len(df.columns)} columns")


if __name__ == "__main__":
    main()