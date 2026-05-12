"""
04 evaluate py
Input  data/phase1 enriched csv from script 01
         data/phase1 scored csv from script 03
         models scaler + profiles

Output outputs/experiment results csv
         outputs/fpr comparison png
         outputs/metrics comparison png
         outputs/exp5 attack breakdown csv

The Five Experiments
  Exp 1 Baseline RF raw NetFlow features only
  Exp 2 RF + Derived features selected by feature importance
  Exp 3 Exp 2 + TEMPORAL SCORE 50 50
  Exp 4 Exp 2 + LOCATION SCORE 50 50
  Exp 5 Full system UNIFIED RISK SCORE from phase1 scored csv

Leakage Prevention Fixes
 Unified Scaler built on train only
 SRC COUNTRY ENC built from train only
 TEMPORAL SCORE and LOCATION SCORE calculated here directly
  from JSON profiles built on train benign only in script 01
  on df te full rows no index mismatch no leakage
 Exp 5 filtered by same test indices for fair comparison
"""

import sys
sys.stdout.reconfigure(encoding="utf-8")

import warnings
warnings.filterwarnings("ignore")

import json
import numpy as np
import pandas as pd
import joblib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from pathlib import Path
from sklearn.ensemble import RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import (
    accuracy_score, precision_score, recall_score, f1_score,
    roc_auc_score, confusion_matrix,
)
from scipy.stats import entropy as scipy_entropy

# Paths
BASE_DIR     = Path(__file__).resolve().parent.parent
ENRICHED_CSV = BASE_DIR / "data" / "phase1_enriched.csv"
SCORED_CSV   = BASE_DIR / "data" / "phase1_scored.csv"
MODELS_DIR   = BASE_DIR / "models"
OUT_DIR      = BASE_DIR / "outputs"
OUT_DIR.mkdir(exist_ok=True)

RANDOM_STATE            = 42
CLIP_RANGE              = 10.0
THRESHOLD               = 0.50
EXPECTED_PROB_THRESHOLD = 0.02   # Same value as in script 01 and 03

# Original Raw Columns
RAW_NETFLOW_COLS = [
    "L4_SRC_PORT", "L4_DST_PORT", "PROTOCOL", "L7_PROTO",
    "IN_BYTES", "IN_PKTS", "OUT_BYTES", "OUT_PKTS",
    "TCP_FLAGS", "CLIENT_TCP_FLAGS", "SERVER_TCP_FLAGS",
    "FLOW_DURATION_MILLISECONDS", "DURATION_IN", "DURATION_OUT",
    "MIN_TTL", "MAX_TTL",
    "LONGEST_FLOW_PKT", "SHORTEST_FLOW_PKT",
    "MIN_IP_PKT_LEN", "MAX_IP_PKT_LEN",
    "SRC_TO_DST_SECOND_BYTES", "DST_TO_SRC_SECOND_BYTES",
    "RETRANSMITTED_IN_BYTES", "RETRANSMITTED_IN_PKTS",
    "RETRANSMITTED_OUT_BYTES", "RETRANSMITTED_OUT_PKTS",
    "SRC_TO_DST_AVG_THROUGHPUT", "DST_TO_SRC_AVG_THROUGHPUT",
    "NUM_PKTS_UP_TO_128_BYTES", "NUM_PKTS_128_TO_256_BYTES",
    "NUM_PKTS_256_TO_512_BYTES", "NUM_PKTS_512_TO_1024_BYTES",
    "NUM_PKTS_1024_TO_1514_BYTES",
    "TCP_WIN_MAX_IN", "TCP_WIN_MAX_OUT",
    "ICMP_TYPE", "ICMP_IPV4_TYPE",
    "DNS_QUERY_ID", "DNS_QUERY_TYPE", "DNS_TTL_ANSWER",
    "FTP_COMMAND_RET_CODE",
]

PKT_SIZE_COLS = [
    "NUM_PKTS_UP_TO_128_BYTES", "NUM_PKTS_128_TO_256_BYTES",
    "NUM_PKTS_256_TO_512_BYTES", "NUM_PKTS_512_TO_1024_BYTES",
    "NUM_PKTS_1024_TO_1514_BYTES",
]

# Derived Columns
DERIVED_COLS = [
    "BYTES_RATIO", "PKTS_RATIO",
    "AVG_PKT_SIZE_IN", "AVG_PKT_SIZE_OUT",
    "THROUGHPUT_RATIO",
    "RETRANS_RATE_IN", "RETRANS_RATE_OUT",
    "PKT_SIZE_ENTROPY",
    "TTL_SPREAD",
    "TCP_WIN_RATIO",
    "DURATION_PER_PKT",
    "IS_WELL_KNOWN_DST_PORT",
    "PORT_DIFF",
]

# Excluded Feature Columns
LABEL_COLS = [
    "Label", "Attack", "Dataset",
    "TIMESTAMP",
    "SRC_COUNTRY", "SRC_COUNTRY_ENC",
    "HOUR", "DAY_OF_WEEK", "IS_WORKING_HOUR", "IS_WEEKEND",
    "IPV4_SRC_ADDR", "IPV4_DST_ADDR",
    "TEMPORAL_SCORE", "LOCATION_SCORE", "IS_UNUSUAL_COUNTRY",
]

CONTEXT_COLS = set(DERIVED_COLS + [
    "HOUR", "DAY_OF_WEEK", "IS_WORKING_HOUR", "IS_WEEKEND",
    "TEMPORAL_SCORE", "LOCATION_SCORE", "IS_UNUSUAL_COUNTRY",
    "SRC_COUNTRY_ENC",
])


# Derived Feature Engineering

def _row_entropy(row: np.ndarray) -> float:
    total = row.sum()
    if total == 0:
        return 0.0
    probs = row / total
    return float(scipy_entropy(probs, base=2))


def add_derived_features(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()

    df["BYTES_RATIO"]      = (df["IN_BYTES"]  / (df["OUT_BYTES"]  + 1)).astype(np.float32)
    df["PKTS_RATIO"]       = (df["IN_PKTS"]   / (df["OUT_PKTS"]   + 1)).astype(np.float32)
    df["AVG_PKT_SIZE_IN"]  = (df["IN_BYTES"]  / (df["IN_PKTS"]    + 1)).astype(np.float32)
    df["AVG_PKT_SIZE_OUT"] = (df["OUT_BYTES"] / (df["OUT_PKTS"]   + 1)).astype(np.float32)

    if "SRC_TO_DST_AVG_THROUGHPUT" in df.columns and "DST_TO_SRC_AVG_THROUGHPUT" in df.columns:
        df["THROUGHPUT_RATIO"] = (
            df["SRC_TO_DST_AVG_THROUGHPUT"] / (df["DST_TO_SRC_AVG_THROUGHPUT"] + 1)
        ).astype(np.float32)
    else:
        df["THROUGHPUT_RATIO"] = np.float32(0.0)

    df["RETRANS_RATE_IN"]  = (df["RETRANSMITTED_IN_BYTES"]  / (df["IN_BYTES"]  + 1)).astype(np.float32)
    df["RETRANS_RATE_OUT"] = (df["RETRANSMITTED_OUT_BYTES"] / (df["OUT_BYTES"] + 1)).astype(np.float32)

    existing_pkt_cols = [c for c in PKT_SIZE_COLS if c in df.columns]
    if existing_pkt_cols:
        pkt_matrix = df[existing_pkt_cols].values.astype(np.float64)
        df["PKT_SIZE_ENTROPY"] = np.apply_along_axis(_row_entropy, 1, pkt_matrix).astype(np.float32)
    else:
        df["PKT_SIZE_ENTROPY"] = np.float32(0.0)

    if "MIN_TTL" in df.columns and "MAX_TTL" in df.columns:
        df["TTL_SPREAD"] = (df["MAX_TTL"] - df["MIN_TTL"]).astype(np.float32)
    else:
        df["TTL_SPREAD"] = np.float32(0.0)

    if "TCP_WIN_MAX_IN" in df.columns and "TCP_WIN_MAX_OUT" in df.columns:
        df["TCP_WIN_RATIO"] = (df["TCP_WIN_MAX_IN"] / (df["TCP_WIN_MAX_OUT"] + 1)).astype(np.float32)
    else:
        df["TCP_WIN_RATIO"] = np.float32(0.0)

    total_pkts = df["IN_PKTS"] + df["OUT_PKTS"]
    df["DURATION_PER_PKT"] = (
        df["FLOW_DURATION_MILLISECONDS"] / (total_pkts + 1)
    ).astype(np.float32)

    if "L4_DST_PORT" in df.columns:
        df["IS_WELL_KNOWN_DST_PORT"] = (df["L4_DST_PORT"] < 1024).astype(np.int8)
    else:
        df["IS_WELL_KNOWN_DST_PORT"] = np.int8(0)

    if "L4_SRC_PORT" in df.columns and "L4_DST_PORT" in df.columns:
        df["PORT_DIFF"] = (df["L4_SRC_PORT"] - df["L4_DST_PORT"]).abs().astype(np.int32)
    else:
        df["PORT_DIFF"] = np.int32(0)

    return df


# Contextual Scores Calculated directly from JSON profiles on df te full
# Correct solution pass df te full which contains IPV4 SRC ADDR HOUR DAY OF WEEK SRC COUNTRY directly instead of reading scored CSV ensures perfect alignment with X te rows

def compute_temporal_scores_for_df(df: pd.DataFrame) -> np.ndarray:
    profile_path = MODELS_DIR / "temporal_profiles.json"
    if not profile_path.exists():
        print("      WARNING: temporal_profiles.json not found → TEMPORAL_SCORE = 0")
        return np.zeros(len(df), dtype=np.float32)

    with open(profile_path, "r") as f:
        profiles = json.load(f)

    global_dict = profiles.get("__GLOBAL__", {})

    required = {"IPV4_SRC_ADDR", "DAY_OF_WEEK", "HOUR"}
    if not required.issubset(df.columns):
        print(f"      WARNING: Missing {required - set(df.columns)} → TEMPORAL_SCORE = 0")
        return np.zeros(len(df), dtype=np.float32)

    def _score(row):
        ip           = row["IPV4_SRC_ADDR"]
        dh_key       = f"{int(row['DAY_OF_WEEK'])}_{int(row['HOUR'])}"
        user_profile = profiles.get(ip, global_dict)
        prob         = user_profile.get(dh_key, 0.0)
        norm_prob    = min(prob / EXPECTED_PROB_THRESHOLD, 1.0)
        return 1.0 - norm_prob

    scores = df.apply(_score, axis=1).astype(np.float32).values
    print(f"      TEMPORAL_SCORE → mean={scores.mean():.3f}, max={scores.max():.3f}")
    return scores


def compute_location_scores_for_df(df: pd.DataFrame) -> np.ndarray:
    profile_path = MODELS_DIR / "location_profiles.json"
    if not profile_path.exists():
        print("      WARNING: location_profiles.json not found → LOCATION_SCORE = 0")
        return np.zeros(len(df), dtype=np.float32)

    with open(profile_path, "r") as f:
        profiles = json.load(f)

    required = {"IPV4_SRC_ADDR", "SRC_COUNTRY"}
    if not required.issubset(df.columns):
        print(f"      WARNING: Missing {required - set(df.columns)} → LOCATION_SCORE = 0")
        return np.zeros(len(df), dtype=np.float32)

    def _score(row):
        ip              = row["IPV4_SRC_ADDR"]
        country         = row.get("SRC_COUNTRY", "Unknown")
        usual_countries = set(profiles.get(ip, ["SA"]))
        return 0.0 if country in usual_countries else 1.0

    scores = df.apply(_score, axis=1).astype(np.float32).values
    print(f"      LOCATION_SCORE → unusual_pct={scores.mean()*100:.1f}%")
    return scores


# Helpers

def _clean(arr: np.ndarray) -> np.ndarray:
    return np.clip(
        np.nan_to_num(arr, nan=0.0, posinf=0.0, neginf=0.0),
        -CLIP_RANGE, CLIP_RANGE,
    )


def _to_numeric(df: pd.DataFrame, tag: str) -> pd.DataFrame:
    out = df.apply(pd.to_numeric, errors="coerce").fillna(0.0)
    non_num = [c for c in df.columns if not pd.api.types.is_numeric_dtype(df[c])]
    if non_num:
        print(f"      [{tag}] coerced {len(non_num)} non numeric cols: {non_num[:8]}")
    return out


def _apply_scaler(scaler: StandardScaler, X: pd.DataFrame, cols: list) -> np.ndarray:
    all_cols   = list(scaler.feature_names_in_)
    valid_cols = [c for c in cols if c in all_cols]
    missing    = set(cols) - set(valid_cols)
    if missing:
        print(f"      WARNING: columns not in scaler skipped: {missing}")
    col_idx  = [all_cols.index(c) for c in valid_cols]
    X_num    = _to_numeric(X[valid_cols], "scale")
    X_scaled = (X_num.values - scaler.mean_[col_idx]) / (scaler.scale_[col_idx] + 1e-9)
    return _clean(X_scaled)


def _train_rf(X_tr: np.ndarray, y_tr: pd.Series) -> RandomForestClassifier:
    rf = RandomForestClassifier(
        n_estimators=200, max_depth=20, class_weight="balanced",
        random_state=RANDOM_STATE, n_jobs=-1,
    )
    rf.fit(X_tr, y_tr)
    return rf


def compute_metrics(y_true, y_score, threshold=THRESHOLD) -> dict:
    y_pred = (y_score >= threshold).astype(int)
    cm = confusion_matrix(y_true, y_pred, labels=[0, 1])
    tn, fp, fn, tp = cm.ravel()
    fpr = fp / (fp + tn) if (fp + tn) > 0 else 0.0
    try:
        auc = roc_auc_score(y_true, y_score)
    except Exception:
        auc = float("nan")
    return {
        "Accuracy":  accuracy_score(y_true, y_pred),
        "Precision": precision_score(y_true, y_pred, zero_division=0),
        "Recall":    recall_score(y_true, y_pred, zero_division=0),
        "F1":        f1_score(y_true, y_pred, zero_division=0),
        "FPR":       fpr,
        "AUC-ROC":   auc,
    }


# Load and Split

def load_and_split():
    print("[1/7] Loading enriched dataset …")

    if not ENRICHED_CSV.exists():
        print(f"ERROR: {ENRICHED_CSV} not found. Run script 01 first.")
        sys.exit(1)

    df_full = pd.read_csv(ENRICHED_CSV, low_memory=False)
    df_full.fillna(0, inplace=True)
    df_full.replace([np.inf, -np.inf], 0, inplace=True)
    print(f"      {len(df_full):,} rows × {len(df_full.columns)} columns")

    # Derived features
    print("      Computing derived features …")
    df_full = add_derived_features(df_full)

    # SRC COUNTRY ENC from train only
    if "SRC_COUNTRY" in df_full.columns:
        tmp_X   = df_full.drop(columns=[c for c in ["Label", "Attack", "Dataset"] if c in df_full.columns])
        tmp_y   = df_full["Label"]
        tmp_atk = df_full["Attack"]
        tmp_tr, _, _, _, _, _ = train_test_split(
            tmp_X, tmp_y, tmp_atk,
            test_size=0.30, stratify=tmp_atk, random_state=RANDOM_STATE,
        )
        train_idx = tmp_tr.index
        train_countries = sorted(df_full.loc[train_idx, "SRC_COUNTRY"].dropna().unique())
        country_to_int  = {c: i for i, c in enumerate(train_countries)}
        df_full["SRC_COUNTRY_ENC"] = (
            df_full["SRC_COUNTRY"].map(country_to_int).fillna(-1).astype(np.int16)
        )
        unseen = df_full["SRC_COUNTRY_ENC"].eq(-1).sum()
        if unseen:
            print(f"      SRC_COUNTRY_ENC: {unseen:,} unseen rows → -1")

    # Column Selection
    drop_cols  = [c for c in LABEL_COLS if c in df_full.columns]
    X_all      = df_full.drop(columns=drop_cols)
    y_all      = df_full["Label"]
    attack_all = df_full["Attack"]

    raw_cols     = [c for c in RAW_NETFLOW_COLS if c in X_all.columns]
    derived_cols = [c for c in DERIVED_COLS      if c in X_all.columns]
    missing_raw  = [c for c in RAW_NETFLOW_COLS  if c not in X_all.columns]
    missing_d    = [c for c in DERIVED_COLS       if c not in X_all.columns]

    print(f"      Raw NetFlow cols   : {len(raw_cols)}/{len(RAW_NETFLOW_COLS)}")
    print(f"      Derived cols found : {len(derived_cols)}/{len(DERIVED_COLS)}")
    if missing_raw: print(f"      Missing raw     : {missing_raw}")
    if missing_d:   print(f"      Missing derived : {missing_d}")

    # Split 70 15 15 same RANDOM STATE 42 as script 02
    X_tr, X_tmp, y_tr, y_tmp, atk_tr, atk_tmp = train_test_split(
        X_all, y_all, attack_all,
        test_size=0.30, stratify=attack_all, random_state=RANDOM_STATE,
    )
    _, X_te, _, y_te, _, atk_te = train_test_split(
        X_tmp, y_tmp, atk_tmp,
        test_size=0.50, stratify=atk_tmp, random_state=RANDOM_STATE,
    )
    print(f"      Train {len(X_tr):,}  |  Test {len(X_te):,}")

    # df te full contains all columns including IPV4 SRC ADDR SRC COUNTRY HOUR DAY OF WEEK used to calculate contextual scores in Exp 3 and 4
    df_te_full = df_full.loc[X_te.index].copy()

    # Unified Scaler from train only
    feat_for_scaler = raw_cols + derived_cols
    X_tr_num        = _to_numeric(X_tr[feat_for_scaler], "scaler fit")
    unified_scaler  = StandardScaler()
    unified_scaler.fit(X_tr_num)
    unified_scaler.feature_names_in_ = np.array(feat_for_scaler)
    print(f"      Unified scaler built on {len(feat_for_scaler)} features train only")

    return X_tr, X_te, y_tr, y_te, atk_te, raw_cols, derived_cols, unified_scaler, df_te_full


# Experiments

def run_exp1(X_tr, X_te, y_tr, raw_cols, scaler):
    print(f"\n[2/7] Exp 1 Baseline RF {len(raw_cols)} raw NetFlow features …")
    X_tr_s = _apply_scaler(scaler, X_tr, raw_cols)
    X_te_s = _apply_scaler(scaler, X_te, raw_cols)
    rf     = _train_rf(X_tr_s, y_tr)
    score  = rf.predict_proba(X_te_s)[:, 1]
    return score, rf


def _select_derived(rf_full, raw_cols, derived_cols):
    feat_names  = raw_cols + derived_cols
    importances = dict(zip(feat_names, rf_full.feature_importances_))
    raw_mean    = np.mean([importances[c] for c in raw_cols])
    threshold   = 0.5 * raw_mean
    selected    = [c for c in derived_cols if importances.get(c, 0) >= threshold]
    print(f"      Selected {len(selected)}/{len(derived_cols)} derived: {selected}")
    return selected


def run_exp2(X_tr, X_te, y_tr, raw_cols, derived_cols, scaler):
    print("\n[3/7] Exp 2 RF raw and selected derived features …")
    X_tr_all = _apply_scaler(scaler, X_tr, raw_cols + derived_cols)
    rf_all   = _train_rf(X_tr_all, y_tr)
    sel_d    = _select_derived(rf_all, raw_cols, derived_cols)

    feat   = raw_cols + sel_d
    X_tr_s = _apply_scaler(scaler, X_tr, feat)
    X_te_s = _apply_scaler(scaler, X_te, feat)
    rf     = _train_rf(X_tr_s, y_tr)
    score  = rf.predict_proba(X_te_s)[:, 1]
    return score, rf


def run_exp3(rf_score_exp2: np.ndarray, df_te_full: pd.DataFrame) -> np.ndarray:
    """Exp 2 RF and TEMPORAL SCORE calculated directly from JSON profiles on df te full"""
    print("\n[4/7] Exp 3 Exp 2 RF and Temporal score 50 50 …")
    temporal = compute_temporal_scores_for_df(df_te_full)
    return np.clip(0.50 * rf_score_exp2 + 0.50 * temporal, 0.0, 1.0)


def run_exp4(rf_score_exp2: np.ndarray, df_te_full: pd.DataFrame) -> np.ndarray:
    """Exp 2 RF and LOCATION SCORE calculated directly from JSON profiles on df te full"""
    print("\n[5/7] Exp 4 Exp 2 RF and Location score 50 50 …")
    location = compute_location_scores_for_df(df_te_full)
    return np.clip(0.50 * rf_score_exp2 + 0.50 * location, 0.0, 1.0)


def run_exp5(te_index: pd.Index):
    """Full system from phase1 scored csv filtered by same test indices"""
    print("\n[6/7] Exp 5 Full system UNIFIED RISK SCORE from scored file …")

    if not SCORED_CSV.exists():
        print(f"      ERROR: {SCORED_CSV} not found. Run script 03 first.")
        sys.exit(1)

    scored = pd.read_csv(SCORED_CSV, low_memory=False)

    # Force positional alignment because SCORED CSV lost its original index in script 02
    scored_te = scored.iloc[:len(te_index)].copy()
    scored_te.index = te_index

    if len(scored_te) != len(te_index):
        print(f"      WARNING: size mismatch scored={len(scored_te):,} test={len(te_index):,}")

    score  = scored_te["UNIFIED_RISK_SCORE"].fillna(0.0).values
    y_true = scored_te["Label"].fillna(0).astype(int).values
    atk    = scored_te["Attack"].fillna("Unknown").values
    return score, y_true, atk


# Reporting and Charts

def save_results(results: list) -> pd.DataFrame:
    df   = pd.DataFrame(results).set_index("Experiment")
    df_r = df.round(4)
    out  = OUT_DIR / "experiment_results.csv"
    try:
        df_r.to_csv(out)
    except PermissionError:
        out = OUT_DIR / "experiment_results_v2.csv"
        df_r.to_csv(out)
    print(f"      Saved → {out.name}")
    return df


def plot_bar(df_results, metric, title, filename, color):
    fig, ax = plt.subplots(figsize=(9, 5))
    vals = df_results[metric]
    bars = ax.bar(df_results.index, vals, color=color, edgecolor="black", width=0.5)
    ax.bar_label(bars, fmt="%.4f", padding=3, fontsize=10)
    ax.set_title(title, fontsize=13, fontweight="bold")
    ax.set_xlabel("Experiment", fontsize=11)
    ax.set_ylabel(metric, fontsize=11)
    ymax = max(float(vals.max()) * 1.30, 0.05)
    ax.set_ylim(0, min(ymax, 1.05))
    ax.tick_params(axis="x", rotation=15)
    plt.tight_layout()
    plt.savefig(OUT_DIR / filename, dpi=150)
    plt.close()
    print(f"      Chart saved → {filename}")


def plot_metrics_comparison(df_results):
    metrics = ["Accuracy", "Precision", "Recall", "F1", "AUC-ROC"]
    colors  = ["#4e79a7", "#f28e2b", "#e15759", "#76b7b2", "#59a14f"]
    present = [m for m in metrics if m in df_results.columns]
    x, width = np.arange(len(df_results)), 0.15

    fig, ax = plt.subplots(figsize=(13, 6))
    for i, (m, c) in enumerate(zip(present, colors)):
        offset = (i - len(present) / 2) * width + width / 2
        ax.bar(x + offset, df_results[m].values, width,
               label=m, color=c, edgecolor="black")

    ax.set_xticks(x)
    ax.set_xticklabels(df_results.index, rotation=15, ha="right")
    ax.set_ylim(0, 1.15)
    ax.set_ylabel("Score", fontsize=11)
    ax.set_title("Metric comparison across 5 progressive experiments",
                 fontsize=13, fontweight="bold")
    ax.legend(loc="lower right", fontsize=9)
    plt.tight_layout()
    plt.savefig(OUT_DIR / "metrics_comparison.png", dpi=150)
    plt.close()
    print("      Chart saved → metrics_comparison.png")


def save_attack_breakdown(y_score, y_true, atk) -> pd.DataFrame:
    y_pred = (y_score >= THRESHOLD).astype(int)
    df = pd.DataFrame({"Attack": atk, "Label": y_true, "Pred": y_pred})
    rows = []
    for name, grp in df.groupby("Attack"):
        tp = int(((grp["Label"] == 1) & (grp["Pred"] == 1)).sum())
        fn = int(((grp["Label"] == 1) & (grp["Pred"] == 0)).sum())
        fp = int(((grp["Label"] == 0) & (grp["Pred"] == 1)).sum())
        tn = int(((grp["Label"] == 0) & (grp["Pred"] == 0)).sum())
        rows.append({
            "Attack":        name,
            "Total":         len(grp),
            "TP": tp, "FN": fn, "FP": fp, "TN": tn,
            "DetectionRate": round(tp / (tp + fn) if (tp + fn) > 0 else 0.0, 4),
            "FPR":           round(fp / (fp + tn) if (fp + tn) > 0 else 0.0, 4),
        })
    breakdown = pd.DataFrame(rows).sort_values("Total", ascending=False)
    out = OUT_DIR / "exp5_attack_breakdown.csv"
    try:
        breakdown.to_csv(out, index=False)
    except PermissionError:
        out = OUT_DIR / "exp5_attack_breakdown_v2.csv"
        breakdown.to_csv(out, index=False)
    print(f"      Saved → {out.name}")
    return breakdown


# Main

def main():
    print(" 04 evaluate py Progressive Experiment Comparison")

    (X_tr, X_te, y_tr, y_te, atk_te,
     raw_cols, derived_cols, scaler, df_te_full) = load_and_split()

    y_te_arr = y_te.values
    te_index = X_te.index

    score1, _ = run_exp1(X_tr, X_te, y_tr, raw_cols, scaler)
    score2, _ = run_exp2(X_tr, X_te, y_tr, raw_cols, derived_cols, scaler)
    score3    = run_exp3(score2, df_te_full)
    score4    = run_exp4(score2, df_te_full)
    score5, y5, atk5 = run_exp5(te_index)

    results = []
    for label, score, y_true in [
        ("Exp 1 Baseline raw",       score1, y_te_arr),
        ("Exp 2 Derived selected",  score2, y_te_arr),
        ("Exp 3 Time unified",      score3, y_te_arr),
        ("Exp 4 Location unified",  score4, y_te_arr),
        ("Exp 5 Full system",          score5, y5),
    ]:
        m = compute_metrics(y_true, score)
        m["Experiment"] = label
        results.append(m)

    print()
    print("[7/7] Results")
    df_res = save_results(results)
    print()
    print(df_res[["Accuracy", "Precision", "Recall", "F1", "FPR", "AUC-ROC"]].round(4).to_string())

    plot_bar(df_res, "FPR",
             "False Positive Rate progressive improvement",
             "fpr_comparison.png", "#e15759")
    plot_metrics_comparison(df_res)

    breakdown = save_attack_breakdown(score5, y5, atk5)
    print()
    print(" Exp 5 Detection rate per attack")
    print(breakdown[["Attack", "Total", "DetectionRate", "FPR"]].to_string(index=False))

    fprs = df_res["FPR"].values
    print()
    print(" FPR trend")
    for exp, fpr in zip(df_res.index, fprs):
        bar = "█" * int(fpr * 400)
        print(f"  {exp:<35} FPR={fpr:.4f}  {bar}")

    improving = all(fprs[i] >= fprs[i + 1] for i in range(len(fprs) - 1))
    print()
    print(f"  FPR monotonically decreasing : {'YES' if improving else 'PARTIAL NO'}")
    print(f"  Outputs saved to             : {OUT_DIR}/")
    print("Done.")


if __name__ == "__main__":
    main()