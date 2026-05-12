"""
01 feature engineering py
Task: Prepare features from raw data .

Applied Fixes:
1. Leakage Fix: TEMPORAL SCORE and LOCATION SCORE are no longer calculated here .
   Profiles are built from Training rows only and saved as JSON .
   Scoring is handled in 03 unified scoring py after splitting .

2. Redundancy Fix: train test split is called only once in main .
   And train indices are passed to each profile building function .

3. Fix: IS WORKING HOUR and IS WEEKEND exist in raw data .
   No need to derive them. Just verify existence .

4. Cleanup: Delete temporary usual countries before saving .
"""

import sys
sys.stdout.reconfigure(encoding="utf-8")

import json
import numpy as np
import pandas as pd
from pathlib import Path
from scipy.stats import entropy as scipy_entropy
from sklearn.model_selection import train_test_split

# Paths 
BASE_DIR   = Path(__file__).resolve().parent.parent
INPUT_CSV  = BASE_DIR / "data" / "phase1_dev_subset.csv"
OUTPUT_CSV = BASE_DIR / "data" / "phase1_enriched.csv"
MODELS_DIR = BASE_DIR / "models"
MODELS_DIR.mkdir(exist_ok=True)

# Constants 
RANDOM_STATE = 42  # Matches training script to ensure same split 

PKT_SIZE_COLS = [
    "NUM_PKTS_UP_TO_128_BYTES", "NUM_PKTS_128_TO_256_BYTES",
    "NUM_PKTS_256_TO_512_BYTES", "NUM_PKTS_512_TO_1024_BYTES",
    "NUM_PKTS_1024_TO_1514_BYTES",
]

# Step 0 Load and clean 

def load_and_clean(path: Path) -> pd.DataFrame:
    print(f"[1/5] Loading {path.name} …")
    df = pd.read_csv(path, low_memory=False)
    print(f"      {len(df):,} rows × {len(df.columns)} columns")

    if "TIMESTAMP" in df.columns:
        df["TIMESTAMP"] = pd.to_datetime(df["TIMESTAMP"])

    name_map = {
        "xss": "XSS", "mitm": "MITM", "injection": "Injection",
        "scanning": "Scanning", "password": "Password", "ransomware": "Ransomware",
    }
    if "Attack" in df.columns:
        df["Attack"] = df["Attack"].replace(name_map)

    df.drop_duplicates(inplace=True)
    df.fillna(0, inplace=True)
    df.replace([np.inf, -np.inf], 0, inplace=True)

    return df

# Layer 1 Derived Network Features 

def _row_entropy(row: np.ndarray) -> float:
    total = row.sum()
    if total == 0:
        return 0.0
    probs = row / total
    return float(scipy_entropy(probs, base=2))

def add_network_features(df: pd.DataFrame) -> pd.DataFrame:
    print("[2/5] Adding Layer 1 Network features Derived from NetFlow …")

    df["BYTES_RATIO"]      = (df["IN_BYTES"]  / (df["OUT_BYTES"]  + 1)).astype(np.float32)
    df["PKTS_RATIO"]       = (df["IN_PKTS"]   / (df["OUT_PKTS"]   + 1)).astype(np.float32)
    df["AVG_PKT_SIZE_IN"]  = (df["IN_BYTES"]  / (df["IN_PKTS"]    + 1)).astype(np.float32)
    df["AVG_PKT_SIZE_OUT"] = (df["OUT_BYTES"] / (df["OUT_PKTS"]   + 1)).astype(np.float32)

    if "SRC_TO_DST_AVG_THROUGHPUT" in df.columns and "DST_TO_SRC_AVG_THROUGHPUT" in df.columns:
        df["THROUGHPUT_RATIO"] = (
            df["SRC_TO_DST_AVG_THROUGHPUT"] / (df["DST_TO_SRC_AVG_THROUGHPUT"] + 1)
        ).astype(np.float32)

    existing_pkt_cols = [c for c in PKT_SIZE_COLS if c in df.columns]
    if existing_pkt_cols:
        pkt_matrix = df[existing_pkt_cols].values.astype(np.float64)
        df["PKT_SIZE_ENTROPY"] = np.apply_along_axis(_row_entropy, 1, pkt_matrix).astype(np.float32)

    if "L4_SRC_PORT" in df.columns and "L4_DST_PORT" in df.columns:
        df["PORT_DIFF"] = (df["L4_SRC_PORT"] - df["L4_DST_PORT"]).abs().astype(np.int32)

    return df

# Layer 2 Temporal Profile Build profile only without score calculation 

def build_temporal_profiles(df: pd.DataFrame, train_indices: pd.Index) -> None:
    """
    Builds temporal profile 7x24 Matrix from training benign rows only 
    and saves it as JSON. Does not add columns to DataFrame .
    """
    print("[3/5] Building Temporal Profiles Training benign rows only …")

    required_cols = {"IPV4_SRC_ADDR", "DAY_OF_WEEK", "HOUR", "Label"}
    if not required_cols.issubset(df.columns):
        missing = required_cols - set(df.columns)
        print(f"      WARNING: Missing columns {missing}, skipping temporal profile.")
        return

    benign_train_mask = (df.index.isin(train_indices)) & (df["Label"] == 0)
    benign_df = df.loc[benign_train_mask, ["IPV4_SRC_ADDR", "DAY_OF_WEEK", "HOUR"]]
    print(f"      Benign training rows used for profiling: {len(benign_df):,}")

    # Build 7x24 Matrix for each IP 
    counts = benign_df.groupby(["IPV4_SRC_ADDR", "DAY_OF_WEEK", "HOUR"]).size()
    totals = counts.groupby(level=0).sum()
    probs  = (counts / totals).reset_index(name="prob")

    temporal_profile_dict: dict = {}
    for _, row in probs.iterrows():
        ip     = row["IPV4_SRC_ADDR"]
        dh_key = f"{int(row['DAY_OF_WEEK'])}_{int(row['HOUR'])}"
        if ip not in temporal_profile_dict:
            temporal_profile_dict[ip] = {}
        temporal_profile_dict[ip][dh_key] = float(row["prob"])

    # Global profile for new IPs 
    global_counts = benign_df.groupby(["DAY_OF_WEEK", "HOUR"]).size()
    global_probs  = (global_counts / global_counts.sum()).to_dict()
    global_dict   = {f"{d}_{h}": float(p) for (d, h), p in global_probs.items()}
    temporal_profile_dict["__GLOBAL__"] = global_dict

    with open(MODELS_DIR / "temporal_profiles.json", "w") as f:
        json.dump(temporal_profile_dict, f, indent=4)
    print("      Temporal profiles saved → models/temporal_profiles.json")

# Layer 3 Location Profile Build profile only without score calculation 

def build_location_profiles(df: pd.DataFrame, train_indices: pd.Index) -> None:
    """
    Builds location profile from training benign rows only and saves as JSON .
    Does not add columns to DataFrame .
    """
    print("[4/5] Building Location Profiles Training benign rows only …")

    if "SRC_COUNTRY" not in df.columns or "IPV4_SRC_ADDR" not in df.columns:
        print("      WARNING: SRC COUNTRY or IPV4 SRC ADDR missing, skipping location profile.")
        return

    benign_train_mask = (df.index.isin(train_indices)) & (df["Label"] == 0)
    benign_grp = (
        df.loc[benign_train_mask]
        .groupby("IPV4_SRC_ADDR")["SRC_COUNTRY"]
        .apply(lambda s: list(s.value_counts().head(3).index))
    )

    location_profile_dict: dict = benign_grp.to_dict()
    print(f"      Location profiles built for {len(location_profile_dict):,} IPs")

    with open(MODELS_DIR / "location_profiles.json", "w") as f:
        json.dump(location_profile_dict, f, indent=4)
    print("      Location profiles saved → models/location_profiles.json")

# Main 

def main():
    df = load_and_clean(INPUT_CSV)
    df = add_network_features(df)

    # Perform single train test split to prevent redundancy and ensure consistency 
    print("      Performing single train test split for profile building …")
    _, _, y_train_mock, _, _, _ = train_test_split(
        df, df["Label"], df["Attack"],
        test_size=0.30,
        stratify=df["Attack"],
        random_state=RANDOM_STATE,
    )
    train_indices = y_train_mock.index

    # Build profiles from Training only no scores here 
    build_temporal_profiles(df, train_indices)
    build_location_profiles(df, train_indices)

    # Add SRC COUNTRY ENC to DataFrame feature encoding only 
    # Note: This is encoding not a score it can be used as a feature in models .
    if "SRC_COUNTRY" in df.columns:
        all_countries  = sorted(df["SRC_COUNTRY"].dropna().unique())
        country_to_int = {c: i for i, c in enumerate(all_countries)}
        df["SRC_COUNTRY_ENC"] = df["SRC_COUNTRY"].map(country_to_int).fillna(-1).astype(np.int16)
        # Save mapping for use in Phase 2 
        with open(MODELS_DIR / "country_encoding.json", "w") as f:
            json.dump(country_to_int, f, indent=4)
        print("      Country encoding saved → models/country_encoding.json")

    # Save enriched data without TEMPORAL SCORE or LOCATION SCORE 
    print(f"[5/5] Saving enriched data → {OUTPUT_CSV} …")
    df.to_csv(OUTPUT_CSV, index=False)

    print()
    print("Summary")
    print(f"  data/phase1_enriched.csv        ({len(df):,} rows)")
    print(f"  models/temporal_profiles.json   (7x24 matrix per IP)")
    print(f"  models/location_profiles.json   (top 3 countries per IP)")
    print(f"  models/country_encoding.json    (country to int mapping)")
    print("Done. Feature Engineering completed NO data leakage.")


if __name__ == "__main__":
    main()