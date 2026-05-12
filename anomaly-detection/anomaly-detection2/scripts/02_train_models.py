"""
02 train models py
Input  : data/phase1_enriched.csv 
Output : models/ isolation forest joblib, autoencoder keras,
                   random forest joblib, scaler joblib, score params joblib 
         data/phase1_test.csv held out test split for script 03 

Three models trained on the 70 % training split:
  A Isolation Forest unsupervised all rows 
  B Autoencoder unsupervised benign rows only 
  C Random Forest supervised all rows + labels 

Applied Fixes:
1. Fix: LABEL COLS updated TEMPORAL SCORE and LOCATION SCORE and IS UNUSUAL COUNTRY
   removed because they are no longer added in script 01 .
   IS WORKING HOUR and IS WEEKEND exist in raw data they are also excluded
   because they are not network features .

2. Improvement: Clear messages during saving .
"""

import sys
sys.stdout.reconfigure(encoding="utf-8")

import numpy as np
import pandas as pd
import joblib
from pathlib import Path
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler
import tensorflow as tf
from tensorflow import keras
from tensorflow.keras import layers

# Paths 
BASE_DIR   = Path(__file__).resolve().parent.parent
INPUT_CSV  = BASE_DIR / "data" / "phase1_enriched.csv"
TEST_CSV   = BASE_DIR / "data" / "phase1_test.csv"
MODELS_DIR = BASE_DIR / "models"
MODELS_DIR.mkdir(exist_ok=True)

RANDOM_STATE = 42
tf.random.set_seed(RANDOM_STATE)
np.random.seed(RANDOM_STATE)

# Columns to exclude from training features 
# These columns are labels metadata time location IPs .
# TEMPORAL SCORE or LOCATION SCORE or IS UNUSUAL COUNTRY are not here anymore 
# because script 01 no longer calculates them calculated in script 03 after split .
LABEL_COLS = [
    "Label", "Attack", "Dataset",
    "TIMESTAMP",
    "SRC_COUNTRY", "SRC_COUNTRY_ENC",
    "HOUR", "DAY_OF_WEEK", "IS_WORKING_HOUR", "IS_WEEKEND",
    "IPV4_SRC_ADDR", "IPV4_DST_ADDR",
]

CLIP_RANGE = 10.0

# 1. Load and split 

def load_and_split(path: Path):
    print(f"[1/6] Loading {path.name} …")
    df = pd.read_csv(path, low_memory=False)
    print(f"      {len(df):,} rows × {len(df.columns)} columns")

    cols_to_drop = [c for c in LABEL_COLS if c in df.columns]
    X = df.drop(columns=cols_to_drop)
    y      = df["Label"]
    attack = df["Attack"]

    print(f"      Feature columns used for training: {len(X.columns)}")

    # 70 15 15 stratified on Attack category 
    X_train, X_tmp, y_train, y_tmp, atk_train, atk_tmp = train_test_split(
        X, y, attack,
        test_size=0.30,
        stratify=attack,
        random_state=RANDOM_STATE,
    )
    X_val, X_test, y_val, y_test, atk_val, atk_test = train_test_split(
        X_tmp, y_tmp, atk_tmp,
        test_size=0.50,
        stratify=atk_tmp,
        random_state=RANDOM_STATE,
    )

    print(f"      Train : {len(X_train):,}  |  Val : {len(X_val):,}  |  Test : {len(X_test):,}")

    # Save test split features + labels + IPs + Timestamp for script 03 
    test_df = df.loc[X_test.index].copy()
    test_df.to_csv(TEST_CSV, index=False)
    print(f"      Test split saved → {TEST_CSV.name}")

    return X_train, X_val, X_test, y_train, y_val, y_test

# 2. Scale features 

def _clean_array(arr: np.ndarray) -> np.ndarray:
    arr = np.nan_to_num(arr, nan=0.0, posinf=0.0, neginf=0.0)
    return np.clip(arr, -CLIP_RANGE, CLIP_RANGE)

def scale_features(X_train, X_val, X_test):
    print("[2/6] Scaling features StandardScaler + clip 10s …")
    scaler     = StandardScaler()
    X_train_s  = _clean_array(scaler.fit_transform(X_train))
    X_val_s    = _clean_array(scaler.transform(X_val))
    X_test_s   = _clean_array(scaler.transform(X_test))
    joblib.dump(scaler, MODELS_DIR / "scaler.joblib")
    print("      Scaler saved → models/scaler.joblib")
    return X_train_s, X_val_s, X_test_s, scaler

# 3 A. Isolation Forest 

def train_isolation_forest(X_train_s: np.ndarray):
    print("[3/6] Training Model A Isolation Forest …")
    iforest = IsolationForest(
        n_estimators=200,
        contamination=0.5,
        max_features=0.8,
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    iforest.fit(X_train_s)

    raw_train = iforest.decision_function(X_train_s)
    if_min = float(raw_train.min())
    if_max = float(raw_train.max())

    joblib.dump(iforest, MODELS_DIR / "isolation_forest.joblib")
    print("      IF saved → models/isolation_forest.joblib")
    return iforest, if_min, if_max

# 3 B. Autoencoder 

def build_autoencoder(input_dim: int) -> keras.Model:
    inp = keras.Input(shape=(input_dim,))
    x   = layers.Dense(64, activation="relu")(inp)
    x   = layers.BatchNormalization()(x)
    x   = layers.Dropout(0.2)(x)
    x   = layers.Dense(32, activation="relu")(x)
    x   = layers.BatchNormalization()(x)
    x   = layers.Dropout(0.2)(x)
    x   = layers.Dense(16, activation="relu")(x)
    x   = layers.Dense(32, activation="relu")(x)
    x   = layers.BatchNormalization()(x)
    x   = layers.Dropout(0.2)(x)
    x   = layers.Dense(64, activation="relu")(x)
    x   = layers.BatchNormalization()(x)
    x   = layers.Dropout(0.2)(x)
    out = layers.Dense(input_dim, activation="linear")(x)
    model = keras.Model(inputs=inp, outputs=out)
    model.compile(optimizer="adam", loss="mse")
    return model

def train_autoencoder(X_train_s, y_train, X_val_s, y_val):
    print("[4/6] Training Model B Autoencoder …")

    X_train_benign = X_train_s[y_train.values == 0]
    X_val_benign   = X_val_s[y_val.values == 0]
    print(f"      Benign train rows : {len(X_train_benign):,}")

    input_dim   = X_train_s.shape[1]
    autoencoder = build_autoencoder(input_dim)

    callbacks = [
        keras.callbacks.EarlyStopping(
            monitor="val_loss", patience=5, restore_best_weights=True
        )
    ]
    autoencoder.fit(
        X_train_benign, X_train_benign,
        validation_data=(X_val_benign, X_val_benign),
        epochs=50,
        batch_size=256,
        callbacks=callbacks,
        verbose=1,
    )

    recon_train     = autoencoder.predict(X_train_s, batch_size=512, verbose=0)
    ae_errors_train = np.mean((X_train_s - recon_train) ** 2, axis=1)
    ae_min = float(ae_errors_train.min())
    ae_max = float(ae_errors_train.max())

    autoencoder.save(MODELS_DIR / "autoencoder.keras")
    print("      Autoencoder saved → models/autoencoder.keras")
    return autoencoder, ae_min, ae_max

# 3 C. Random Forest 

def train_random_forest(X_train_s, y_train, X_val_s, y_val):
    print("[5/6] Training Model C Random Forest …")
    # Using supervised learning on all rows 
    rf = RandomForestClassifier(
        n_estimators=200,
        max_depth=20,
        class_weight="balanced",
        random_state=RANDOM_STATE,
        n_jobs=-1,
    )
    rf.fit(X_train_s, y_train)

    val_acc = rf.score(X_val_s, y_val)
    print(f"      Validation accuracy : {val_acc:.4f}")

    joblib.dump(rf, MODELS_DIR / "random_forest.joblib")
    print("      RF saved → models/random_forest.joblib")
    return rf

# Main 

def main():
    X_train, X_val, X_test, y_train, y_val, y_test = load_and_split(INPUT_CSV)
    X_train_s, X_val_s, X_test_s, scaler           = scale_features(X_train, X_val, X_test)

    iforest, if_min, if_max     = train_isolation_forest(X_train_s)
    autoencoder, ae_min, ae_max = train_autoencoder(X_train_s, y_train, X_val_s, y_val)
    rf                          = train_random_forest(X_train_s, y_train, X_val_s, y_val)

    score_params = {
        "if_min": if_min, "if_max": if_max,
        "ae_min": ae_min, "ae_max": ae_max,
    }
    joblib.dump(score_params, MODELS_DIR / "score_params.joblib")

    print("[6/6] All models saved.")
    print()
    print("Summary")
    print(f"  models/isolation_forest.joblib")
    print(f"  models/autoencoder.keras")
    print(f"  models/random_forest.joblib")
    print(f"  models/scaler.joblib")
    print(f"  models/score_params.joblib  IF AE normalisation ranges")
    print(f"  data/phase1_test.csv        ({len(X_test):,} rows)")
    print("Done.")


if __name__ == "__main__":
    main()