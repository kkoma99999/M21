Kestrel
=======

A Security Operations Center (SOC) dashboard that monitors network traffic
and automatically detects cybersecurity threats. It combines a Python ML
pipeline that scores network flows with a Node.js/React dashboard where
analysts investigate and triage alerts in real time.


ARCHITECTURE
------------

  anomaly-detection/      Python ML pipeline
    Phase 1: train models on labeled data
    Phase 2: score new traffic -> phase2_final_results.csv
                    |
  dashboard/server/       Node.js / Express backend
    Loads CSV, re-scores rows, streams 3 rows every 3 s
                    |
  dashboard/client/       React frontend
    Live traffic chart, alert investigation, IP profiles


ML PIPELINE  (anomaly-detection/)
----------------------------------

Trains three models on labeled NetFlow data and applies them to new
traffic to produce per-row risk scores. Written in Python 3.11.

PHASE 1 - Train & Evaluate (run once on labeled data):

  01_feature_engineering.py
      Derives network features; builds temporal + location behavioral
      profiles from training-only benign rows; outputs phase1_enriched.csv

  02_train_models.py
      Trains Isolation Forest, Autoencoder (Keras), and Random Forest;
      saves models and scaler to models/

  03_unified_scoring.py
      Scores held-out test set; computes ML_ANOMALY_SCORE,
      TEMPORAL_SCORE, LOCATION_SCORE, UNIFIED_RISK_SCORE; classifies
      severity (NORMAL / YELLOW / RED / CRITICAL)

  04_evaluate.py    [optional]
      Runs 5 comparative experiments; produces accuracy/FPR charts
      in outputs/

PHASE 2 - Inference (run on new unlabeled traffic):

  phase2_step1_prepare.py
      Enriches new CSV with derived features and contextual scores
      using Phase 1 profiles

  phase2_step2_score_eval.py
      Applies trained models; computes final UNIFIED_RISK_SCORE;
      generates plain-English explanations -> phase2_final_results.csv

Risk scoring formula:
  ML_composite  = 0.20*IF + 0.20*AE + 0.60*RF
  UNIFIED_RISK  = 0.50*ML + 0.25*TEMPORAL + 0.25*LOCATION  (clamped 0-1)

  CRITICAL  >= 0.75
  RED       >= 0.50
  YELLOW    >= 0.30
  NORMAL     < 0.30

Run order:
  cd anomaly-detection/anomaly-detection2
  .venv\Scripts\activate
  python scripts/01_feature_engineering.py
  python scripts/02_train_models.py
  python scripts/03_unified_scoring.py
  python scripts/04_evaluate.py
  python scripts/phase2_step1_prepare.py
  python scripts/phase2_step2_score_eval.py
  copy data\phase2_final_results.csv ..\..\dashboard\server\data\


SOC DASHBOARD  (dashboard/)
-----------------------------

Loads phase2_final_results.csv, streams it row-by-row to simulate live
traffic, and presents analysts with investigation tools.

Tech stack:
  Backend    Node.js + Express
  Database   SQLite (better-sqlite3)
  Auth       JWT + bcryptjs
  Frontend   React 18 + Vite
  Charts     Recharts + Canvas API

Quick start:
  cd dashboard
  npm install
  cd server && npm install && cd ..
  cd client && npm install && cd ..

  [Place phase2_final_results.csv at dashboard/server/data/]

  npm run dev

  Server   -> http://localhost:3001
  Frontend -> http://localhost:5173

Default credentials:
  Username   Password      Role
  --------   --------      ----
  admin      Admin123!     Admin (full access)
  analyst    Analyst123!   Analyst (view + investigate)


DOCUMENTATION
-------------

  CODEBASE.md          Architecture, data flow, API endpoints, scoring
                       formula, and glossary

  PROJECT_STRUCTURE.md Every file and folder explained in plain language
