# SMEs Security Dashboard

## What this project is

Graduation Project (CS495, IMSIU) — **Time-and-Location-Aware Intelligent System for Network Anomaly Detection in SMEs**.

The thesis: traditional IDS uses only packet/flow features. This project adds **temporal profiles** (per-user working-hours baselines) and **location profiles** (GeoIP/ASN baselines), combined with unsupervised ML (Isolation Forest + Autoencoder) into a unified risk score with explainable yellow/red/critical alerts.

**Current state**: the React/Node dashboard replays a pre-labelled CSV with ML scores already computed offline. The trained ML models exist in a separate folder and will be integrated as the **final step** — the live FastAPI scoring service is deferred. GeoIP, profile-building, and log ingestion described in the report are NOT implemented yet.

## Stack

| Layer | Current | Target (per report) |
|---|---|---|
| Frontend | React 18, React Router, Recharts, Vite, custom CSS | (same) |
| Backend API | Node.js + Express + csv-parse | Node.js + Express |
| ML scoring | none — scores are in the CSV | Python + FastAPI service running Isolation Forest + Autoencoder |
| GeoIP | none — country read from CSV | MaxMind GeoLite2 |
| Storage | in-memory + CSV | SQLite (alerts, users, profiles, audit log) |
| Log ingestion | static CSV replay | syslog receiver + AD/VPN/firewall parsers |
| Auth | session-based, admin/analyst roles | (same) |

## Run

```powershell
cd dashboard
npm run install:all     # first time only
npm run dev             # starts API (3001) + client (5173)
```

Default creds: `admin / Admin123!` · `analyst / Analyst123!`

Dataset: `data/demo_dataset.csv` (50,000 rows, 90% benign / 10% attacks). Click "Initialize Monitoring" on the launch screen to begin streaming.

## Project structure

```
dashboard/
  client/src/
    pages/        Dashboard, AlertInvestigation, Login, Logs,
                  ConfigThresholds, ConfigSources, ConfigProfiles, AdminUpload
    components/   Header, MetricCard, TrafficChart, SystemHealth,
                  ThreatDonut, SeverityBar, AlertsTable
    context/      AuthContext
  server/         Express API (index.js), session auth
data/
  demo_dataset.csv
  build_demo_dataset.py
GPreport.pdf      Graduation project report (the spec)
```

## Implementation gaps (priority order)

These map to requirements in `GPreport.pdf` Chapter III. Address top-to-bottom.

1. **[DEFERRED — DO LAST] Real ML scoring service** — trained models exist in a separate folder. Final step: wrap them in a Python FastAPI `/score` endpoint and have the Node API call it per event instead of reading CSV scores. Until then, the CSV-baked scores (`ifScore`/`aeScore`/`rfScore`/`riskScore`) are the demo source of truth. Maps to **SFR5, SFR6**.

2. **[HIGH] Persistent database** — SFR7 says alerts must be stored for retrieval. Add SQLite with tables: `users`, `alerts`, `audit_log`, `user_profiles`, `device_profiles`, `log_sources`. Currently everything is in-memory.

3. **[HIGH] GeoIP enrichment** — SFR2: enrich IPs to country/region/ASN at runtime. Use MaxMind GeoLite2 (free). Currently country is a CSV column.

4. **[HIGH] Per-user/device profile builder** — SFR3, SFR4. Batch job that aggregates user history into hour-of-day / day-of-week distributions and country/ASN frequencies. Profiles must be queryable.

5. **[HIGH] UC5 — View User/Device Profile page** — no UI exists. Should show a user's typical working hours, usual countries/ASNs, and overlay the current alert's behavior on top of the baseline. This is what visually demonstrates "time- and location-aware".

6. **[MEDIUM] Live explainability** — alerts currently use a static `explanation` field from the CSV. Generate it: "score 0.82 — login at 03:14 (deviation from 09–17 baseline) from RU (user usually connects from SA/AE)".

7. **[MEDIUM] UC10 — User management UI** — admin can't create/disable users or assign roles via the UI. Need `/api/users` CRUD + a page.

8. **[MEDIUM] Audit trail** — SNFR9. Acknowledge/close actions need to be recorded with `(actor_id, action, target_alert, timestamp, notes)` and viewable.

9. **[LOW] Real log ingestion connectors** — SFR1: syslog receiver, AD event log parser, VPN/firewall parsers. Out-of-scope for a demo; the CSV replay is acceptable as a stand-in if documented.

10. **[LOW] Profile refinement (UFR8)** — mechanism to update profiles when new legitimate behavior is observed. Can be a manual "approve as normal" action on an alert.

## Conventions

- Frontend uses Barlow Condensed (labels/headings) + IBM Plex Mono (data values). Sharp corners (≤2px radius). Vivid green `#00e676` is the primary accent — not blue/cyan.
- Pages and components use plain CSS in `App.css` (no CSS-in-JS framework).
- API endpoints under `/api/*`. Session cookie auth — admin role required for `/config/*`, `/logs`, `/admin/*`.
