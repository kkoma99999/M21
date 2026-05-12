# Kestrel SOC Dashboard — Codebase Documentation

## Table of Contents

1. [What This System Does](#1-what-this-system-does)
2. [Tech Stack](#2-tech-stack)
3. [Project Structure](#3-project-structure)
4. [How Data Flows](#4-how-data-flows)
5. [Server — Configuration & Startup](#5-server--configuration--startup)
6. [Server — Database](#6-server--database)
7. [Server — Authentication & Security](#7-server--authentication--security)
8. [Server — Services (Core Logic)](#8-server--services-core-logic)
9. [Server — Routes (API Endpoints)](#9-server--routes-api-endpoints)
10. [Server — Utilities](#10-server--utilities)
11. [Client — Application Shell](#11-client--application-shell)
12. [Client — Pages](#12-client--pages)
13. [Client — Components](#13-client--components)
14. [Client — Utilities](#14-client--utilities)
15. [Risk Scoring Formula](#15-risk-scoring-formula)
16. [Key Concepts Glossary](#16-key-concepts-glossary)

---

## 1. What This System Does

Kestrel is a **Security Operations Center (SOC) dashboard** — a web application that monitors network traffic and automatically detects cybersecurity threats.

It works in three stages:

```
CSV File (pre-analysed network traffic)
        ↓
Server loads it, scores every row, classifies severity
        ↓
Dashboard streams rows slowly to simulate live traffic
        ↓
Analysts investigate alerts, update statuses, approve false positives
```

The CSV file contains network flow records (connections between machines) that have already been processed by machine learning models offline. The server reads the ML scores from those records and combines them into a single **unified risk score** per row, then classifies each row as `NORMAL`, `YELLOW`, `RED`, or `CRITICAL`.

---

## 2. Tech Stack

| Layer | Technology | Purpose |
|---|---|---|
| Backend runtime | Node.js | Server-side JavaScript |
| Backend framework | Express.js | HTTP routing and middleware |
| Database | SQLite (better-sqlite3) | Users, audit logs, profiles, approved behaviors |
| Authentication | JSON Web Tokens (JWT) | Stateless login sessions |
| Password hashing | bcryptjs | Secure password storage |
| CSV parsing | csv-parse | Reading the traffic data file |
| File uploads | multer | Handling CSV file uploads |
| Frontend framework | React 18 | UI components |
| Frontend build | Vite | Development server and bundler |
| Frontend routing | React Router v6 | Page navigation |
| Charts | Recharts | Donut and bar charts |
| Traffic chart | Canvas API | Custom live scrolling line chart |
| Icons | Lucide React | UI icons |

---

## 3. Project Structure

```
dashboard/
├── package.json              ← Root: runs server + client together
│
├── server/                   ← Express backend
│   ├── index.js              ← Entry point — starts the server
│   ├── config.js             ← All constants and default values
│   ├── db/
│   │   └── index.js          ← SQLite schema, seeding, exports db
│   ├── middleware/
│   │   ├── auth.js           ← JWT generation and validation
│   │   ├── errorHandler.js   ← Centralised error responses
│   │   ├── rateLimit.js      ← Login lockout logic
│   │   └── upload.js         ← Multer file upload config
│   ├── routes/
│   │   ├── auth.js           ← /api/auth/*
│   │   ├── users.js          ← /api/users/*
│   │   ├── audit.js          ← /api/audit
│   │   ├── logs.js           ← /api/logs
│   │   ├── config.js         ← /api/config/*
│   │   ├── dashboard.js      ← /api/dashboard, /api/start, /api/stop
│   │   ├── investigation.js  ← /api/investigation/*, /api/approved/*
│   │   ├── profiles.js       ← /api/profiles/*
│   │   ├── system.js         ← /api/system/info
│   │   └── admin.js          ← /api/admin/*
│   ├── services/
│   │   ├── csv.js            ← CSV loading, scoring, preprocessing
│   │   ├── streaming.js      ← Replay head pointer state
│   │   └── thresholds.js     ← Live threshold config (get/set)
│   └── utils/
│       ├── logger.js         ← appLog() writes to file + stdout
│       ├── auditLog.js       ← Single helper for audit_log inserts
│       └── listUploads.js    ← Lists CSV files in a directory
│
├── client/                   ← React frontend
│   ├── vite.config.js        ← Dev server + /api proxy to port 3001
│   └── src/
│       ├── main.jsx          ← React entry point
│       ├── App.jsx           ← Router, layout shell, theme, polling
│       ├── App.css           ← Global styles and design tokens
│       ├── context/
│       │   └── AuthContext.jsx   ← Login state, token management
│       ├── pages/
│       │   ├── Login.jsx
│       │   ├── Dashboard.jsx
│       │   ├── AlertInvestigation.jsx
│       │   ├── UserProfile.jsx
│       │   ├── UserManagement.jsx
│       │   ├── AuditTrail.jsx
│       │   ├── Logs.jsx
│       │   ├── ConfigThresholds.jsx
│       │   ├── ConfigSources.jsx
│       │   ├── ConfigProfiles.jsx
│       │   └── AdminUpload.jsx
│       ├── components/
│       │   ├── Header.jsx        ← Sidebar navigation
│       │   ├── MetricCard.jsx    ← Single stat display
│       │   ├── TrafficChart.jsx  ← Canvas scrolling line chart
│       │   ├── AlertsTable.jsx   ← Recent alerts mini-table
│       │   ├── SeverityBar.jsx   ← NORMAL/YELLOW/RED/CRITICAL bars
│       │   ├── SystemHealth.jsx  ← CPU/RAM bars + hardware info
│       │   └── ThreatDonut.jsx   ← Attack type donut chart
│       └── utils/
│           ├── api.js            ← apiFetch() — auth-aware HTTP client
│           ├── constants.js      ← SEV_STYLE, STATUS_STYLE, POLL timings
│           ├── endpoints.js      ← API.dashboard, API.investigation, etc.
│           └── time.js           ← timeAgo() helper
```

---

## 4. How Data Flows

### Startup

```
server/index.js
  └── loadCSV()               reads CSV file from disk
        └── preprocess()      normalises column names, computes scores
              └── calcScore() combines IF + AE + RF + temporal + location
        └── buildProfiles()   populates user_profiles and device_profiles in SQLite
  └── setInterval(tick, 3s)  starts the streaming replay timer
  └── app.listen(3001)
```

### Live Dashboard Polling

```
Browser (every 3 seconds)
  → GET /api/dashboard
      └── reads csvData[0..head]    (the "seen so far" slice)
      └── aggregates severity counts, threat types, avg packets/risk
      └── returns metrics + alerts + traffic points
  → React updates charts and metric cards
```

### Alert Investigation

```
Browser (every 5 seconds)
  → GET /api/investigation
      └── filters csvData[0..head] for non-NORMAL rows
      └── sorts by timestamp
      └── loads latest status from audit_log (one query)
      └── checks approved_behaviors set
      └── returns up to 500 alerts with full details

Analyst updates an alert
  → PUT /api/investigation/ALT-0042  { status, notes }
      └── inserts row in audit_log
      └── next poll reflects the new status
```

### Approve as Normal (False Positive)

```
Analyst clicks "Approve as Normal"
  → POST /api/investigation/ALT-0042/approve  { ip, hour, dayOfWeek, country }
      └── inserts into approved_behaviors
      └── increments user_profiles count for that IP+hour+DOW+country by 10
      └── future investigation responses flag that IP pattern as approvedAsNormal
```

---

## 5. Server — Configuration & Startup

### `server/config.js`

All tunable constants live here. Nothing is hardcoded elsewhere.

| Constant | Value | Meaning |
|---|---|---|
| `PORT` | `3001` (or env) | Server port |
| `MAX_ROWS` | `55 000` | Max rows loaded from CSV |
| `STEP` | `3` | Rows advanced per tick |
| `CHART_WINDOW` | `150` | Visible rows in traffic chart |
| `TICK_INTERVAL_MS` | `3 000` | ms between stream ticks |
| `MAX_FAILURES` | `5` | Failed logins before lockout |
| `LOCKOUT_MS` | `900 000` | 15-minute lockout duration |
| `TOKEN_EXPIRY` | `'8h'` | JWT lifetime |
| `BCRYPT_ROUNDS` | `10` | Password hashing cost |
| `PROFILE_SAMPLE_SIZE` | `10 000` | Rows used to build profiles |
| `PROFILE_BOOST` | `10` | Score added when behavior approved |

Default risk thresholds:

| Band | Score range |
|---|---|
| NORMAL | 0.00 – 0.30 |
| YELLOW | 0.30 – 0.50 |
| RED | 0.50 – 0.75 |
| CRITICAL | 0.75 – 1.00 |

Default scoring weights:

| Component | Weight |
|---|---|
| ML composite → final score | 50% |
| Temporal anomaly → final score | 25% |
| Location anomaly → final score | 25% |
| Isolation Forest → ML composite | 20% |
| Autoencoder → ML composite | 20% |
| Random Forest → ML composite | 60% |

### `server/index.js`

The entry point does four things:

1. Creates all required directories if they don't exist (`data/`, `uploads/`, `training_logs/`, `profiles/`)
2. Mounts all route modules
3. Registers the central error handler last
4. Calls `loadCSV()`, then starts the tick interval and the HTTP server

---

## 6. Server — Database

### `server/db/index.js`

Opens the SQLite file with WAL journaling (faster concurrent reads) and foreign key enforcement. Creates the schema on first run.

#### Tables

**`users`** — Analyst and admin accounts

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | Auto-increment |
| username | TEXT UNIQUE | Login name |
| password | TEXT | bcrypt hash |
| role | TEXT | `'admin'` or `'analyst'` |
| email | TEXT | Optional |
| enabled | INTEGER | 1 = active, 0 = disabled |
| created_at | TEXT | ISO datetime |
| last_login | TEXT | Updated on each login |

**`audit_log`** — Every action taken in the system

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | Auto-increment |
| alert_id | TEXT | e.g. `ALT-0042`, `AUTH`, `USER_MGMT` |
| actor | TEXT | Username who took the action |
| action | TEXT | `login`, `investigation_update`, `approve_normal`, etc. |
| status | TEXT | New status value if applicable |
| notes | TEXT | Free-text |
| ip_address | TEXT | Request IP |
| created_at | TEXT | ISO datetime |

**`user_profiles`** — Behavioural baseline per IP

| Column | Type | Notes |
|---|---|---|
| ip | TEXT | Source IP address |
| hour | INTEGER | 0–23 |
| day_of_week | INTEGER | 0 (Sun) – 6 (Sat) |
| country | TEXT | Source country |
| count | INTEGER | How many times this pattern seen |

Primary key is `(ip, hour, day_of_week, country)` — no duplicates, just increments count.

**`device_profiles`** — Port/protocol baseline per IP

| Column | Type | Notes |
|---|---|---|
| ip | TEXT | Source IP |
| port | INTEGER | Destination port |
| protocol | TEXT | e.g. `TCP`, `UDP` |
| count | INTEGER | Frequency |

**`approved_behaviors`** — Analyst-confirmed false positives

Records which `ip + hour + day_of_week + country` combinations have been approved as normal traffic by an analyst.

**`log_sources`** — External integration configuration

Stores one row per source name (`ldap`, `vpn`, `firewall`, `geoip`) with its config as a JSON string.

#### Seeding on First Run

When the database is empty, it seeds from legacy JSON files if they exist, or falls back to defaults:

- **Users**: admin / `Admin123!` and analyst / `Analyst123!`
- **Audit log**: migrated from `alert_history.json`
- **Log sources**: merged from `log_sources.json` + defaults

---

## 7. Server — Authentication & Security

### `server/middleware/auth.js`

**JWT Secret** is loaded from `.jwt_secret` file on startup. If the file doesn't exist, a random 64-byte secret is generated and saved.

**`signToken(user)`** — Creates a JWT containing `{ username, role }`, expiring in 8 hours.

**`requireAuth`** — Middleware that reads the `Authorization: Bearer <token>` header, verifies it, and attaches the decoded payload to `req.user`. Returns 401 if missing or expired.

**`requireAdmin`** — Middleware that checks `req.user.role === 'admin'`. Returns 403 otherwise. Always used after `requireAuth`.

### `server/middleware/rateLimit.js`

Tracks failed login attempts per username in memory.

```
First failure  → count = 1
...
5th failure    → locked until now + 15 minutes
6th attempt    → "Account locked. Try again in N minute(s)."
Successful login → counter cleared
```

Because it's in-memory, the counter resets if the server restarts. For production, this should be moved to Redis or the database.

### `server/middleware/upload.js`

Configures multer for CSV file uploads:
- Files stored in `data/uploads/` with a timestamp prefix
- Max size: 300 MB
- Only `.csv` files accepted (checked by extension and MIME type)
- `path.basename()` applied to the original filename to prevent path traversal attacks

### `server/middleware/errorHandler.js`

The last middleware registered in `index.js`. Catches any error passed via `next(e)`:
- Logs the real error message via `appLog`
- Returns the error message directly for 4xx errors
- Returns a generic `"Internal server error"` for 5xx errors (hides implementation details)

---

## 8. Server — Services (Core Logic)

### `server/services/csv.js`

This is the most important file in the server. It handles all data loading and scoring.

#### Column Normalisation

CSV files from different sources use different column names. The `COL_MAP` dictionary maps variant names to canonical ones:

```
'timestamp' → 'Timestamp'
'ipv4_src_addr' → 'Source_IP'
'packets_per_sec' → 'Packets_per_sec'
...etc
```

#### `preprocess(rows)`

Runs once at startup on the raw CSV rows. For each row it:

1. Renames columns using `COL_MAP`
2. Calculates `Packets_per_sec` from `IN_PKTS + OUT_PKTS / duration` if not already present
3. Extracts six score fields from the CSV columns:
   - `_if` ← `IF_SCORE` (Isolation Forest)
   - `_ae` ← `AE_SCORE` (Autoencoder)
   - `_rf` ← `RF_SCORE` (Random Forest)
   - `_tmp` ← `TEMPORAL_SCORE`
   - `_loc` ← `LOCATION_SCORE`
   - `_rawUnified` ← `UNIFIED_RISK_SCORE`
4. Computes `_score` using the configurable formula (see Section 15)
5. Classifies `Severity` as NORMAL / YELLOW / RED / CRITICAL
6. Sets `Attack_Type` to `'Normal'` if the row was labelled `'Benign'`
7. Generates a human-readable `Explanation` if the CSV doesn't provide one

#### `buildProfiles(csvData)`

Runs once after loading. Iterates the first 10 000 rows and populates:
- `user_profiles`: counts of `(ip, hour, dow, country)` tuples
- `device_profiles`: counts of `(ip, port, protocol)` tuples

These are used later by the `/api/profiles/ip/:ip` endpoint to show behavioural charts.

#### `loadCSV()`

Streams the CSV file with a row limit of 55 000. After parsing, sorts all rows by `Timestamp` ascending (oldest first), stores in the `csvData` module variable, then calls `buildProfiles`.

### `server/services/streaming.js`

Manages the replay state:

- `head` — current index into `csvData`. The dashboard only shows rows `[0..head]`.
- `streaming` — whether the replay is active.

`tick(csvLength)` is called every 3 seconds by `setInterval` in `index.js`. It advances `head` by `STEP` (3 rows). When `head` reaches the end it wraps back to the beginning, creating an infinite loop through the dataset.

`startStreaming` initialises `head` to `CHART_WINDOW` (150) so there is immediately something to display.

### `server/services/thresholds.js`

Loads thresholds from `thresholds.json` into memory on startup. The `getThresholds()` function returns the current in-memory object. `setThresholds(next)` saves to disk and updates the in-memory value. All scoring functions call `getThresholds()` so threshold changes take effect immediately on the next request — no restart needed.

---

## 9. Server — Routes (API Endpoints)

### Authentication — `/api/auth`

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/login` | None | Login with username + password, returns JWT |
| POST | `/api/auth/logout` | User | Records logout in audit log |
| GET | `/api/auth/me` | User | Returns `{ username, role }` for the token |

### Users — `/api/users`

All endpoints require admin role.

| Method | Path | Description |
|---|---|---|
| GET | `/api/users` | List all users |
| POST | `/api/users` | Create user (username, password ≥8 chars, role, email) |
| PUT | `/api/users/:username` | Update role / email / enabled / password |
| DELETE | `/api/users/:username` | Delete (cannot delete self or `admin`) |

### Dashboard — `/api/dashboard`

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/start` | User | Begin replay streaming |
| POST | `/api/stop` | User | Stop replay, reset head |
| GET | `/api/dashboard` | User | Full dashboard snapshot |

The dashboard response contains:

```json
{
  "streaming": true,
  "metrics": {
    "packetsPerSec": 1240.5,
    "attackCount": 312,
    "criticalCount": 14,
    "riskVal": 0.623,
    "cpu": 34,
    "ram": 61
  },
  "traffic": [ { "timestamp": "...", "packets": 980 }, ... ],
  "threats": [ { "name": "DDoS", "value": 120 }, ... ],
  "severity": [
    { "name": "NORMAL", "value": 4200 },
    { "name": "YELLOW", "value": 180 },
    { "name": "RED",    "value": 90  },
    { "name": "CRITICAL","value": 14 }
  ],
  "alerts": [ { "timestamp": "...", "attackType": "...", "severity": "RED", ... } ],
  "progress": { "seen": 1500, "total": 55000 }
}
```

### Investigation — `/api/investigation`

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/investigation` | User | List all non-NORMAL alerts seen so far |
| PUT | `/api/investigation/:id` | User | Update status and notes for an alert |
| POST | `/api/investigation/:id/approve` | User | Mark alert pattern as approved normal |
| GET | `/api/approved/:ip` | User | List approved behaviors for an IP |

Alert IDs are generated as `ALT-0001`, `ALT-0002`, etc. based on position in the sorted list. The status (Open / Acknowledged / Closed) lives in `audit_log`, not in the CSV data.

### Configuration — `/api/config`

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/config/thresholds` | Admin | Get current scoring thresholds and weights |
| PUT | `/api/config/thresholds` | Admin | Update thresholds (validates `0 < normal < yellow < red < 1`) |
| GET | `/api/config/sources` | Admin | Get log source configurations |
| PUT | `/api/config/sources` | Admin | Update log source configurations |

### Profiles — `/api/profiles`

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/profiles/summary` | User | Top 20 IPs by session count |
| GET | `/api/profiles/ip/:ip` | User | Full behavioural profile for one IP |
| GET | `/api/profiles/uploads` | Admin | List uploaded profile CSVs |
| POST | `/api/profiles/upload/:type` | Admin | Upload temporal or location profile |
| DELETE | `/api/profiles/uploads/:type/:name` | Admin | Delete a profile file |

### Other Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/system/info` | User | CPU, RAM, OS info |
| GET | `/api/audit` | Admin | Query audit log (filters: action, actor, limit) |
| GET | `/api/logs` | Admin | Read app.log (filters: level, search, limit) |
| DELETE | `/api/logs` | Admin | Clear app.log |
| GET | `/api/admin/training-logs` | Admin | List training log files |
| POST | `/api/admin/training-logs` | Admin | Upload training log CSV |
| DELETE | `/api/admin/training-logs/:name` | Admin | Delete training log |

---

## 10. Server — Utilities

### `server/utils/logger.js`

`appLog(level, message)` writes a formatted line to both stdout and `data/app.log`:

```
2025-05-11T10:23:45.123Z [INFO ] User "admin" logged in
2025-05-11T10:23:48.456Z [WARN ] Failed login for "bob" (4 remaining)
```

### `server/utils/auditLog.js`

A single function `auditLog(alertId, actor, action, status, notes, ip)` that inserts a row into `audit_log`. Used in every route that needs to record an action, instead of repeating the SQL string.

### `server/utils/listUploads.js`

`listUploads(dir)` reads a directory and returns an array of `{ name, size, uploadedAt }` for every `.csv` file, sorted newest first.

---

## 11. Client — Application Shell

### `client/vite.config.js`

The Vite dev server runs on port 5173. Any request to `/api/*` is automatically forwarded to `http://localhost:3001` — this means the React app never has to think about the backend's host or port.

### `client/src/utils/api.js` — `apiFetch`

Every HTTP request in the app goes through this function:

```js
apiFetch('/api/dashboard')
  .then(r => r.json())
  .then(data => ...)
```

It automatically:
- Reads the JWT from `localStorage` (`soc-auth-token`)
- Adds `Authorization: Bearer <token>` header
- Sets `Content-Type: application/json`
- **Throws an error** if the server returns a non-2xx status code (so callers don't need to check `r.ok`)

### `client/src/context/AuthContext.jsx`

Provides `{ user, loading, login, logout }` to the whole app via React context.

On startup, it calls `GET /api/auth/me` to check if the stored token is still valid. If it is, `user` is set to `{ username, role }`. If not (expired, invalid, or missing), the token is removed and `user` is `null`.

`login(username, password)` calls `POST /api/auth/login`, stores the returned token, and updates `user`.

`logout()` calls `POST /api/auth/logout` (to record it in the audit log) and clears the token.

### `client/src/App.jsx`

The top-level component that wires everything together:

- **`ProtectedRoute`** — wraps routes that need auth. If `adminOnly` is set and the user is not admin, redirects to `/`.
- **`TopBar`** — shows the current page breadcrumb, a LIVE indicator, the event counter (seen / total), and the theme toggle button.
- **`AppShell`** — polls `GET /api/dashboard` every 5 seconds to update the critical alert count badge in the sidebar. Handles the theme (dark/light) stored in `localStorage`.

---

## 12. Client — Pages

### `Login.jsx`

Simple form with username and password fields. Shows default credentials as a hint. Calls `login()` from `AuthContext` and redirects to `/` on success.

### `Dashboard.jsx`

The main view. Polls `GET /api/dashboard` every 3 seconds and renders:

| Section | Components used |
|---|---|
| Network Telemetry | 4 × `MetricCard` (packets/sec, attacks, CPU, critical) |
| Traffic Monitor | `TrafficChart` (canvas scrolling chart) |
| System Health | `SystemHealth` (CPU/RAM bars) |
| Threat Intelligence | `ThreatDonut` + `SeverityBar` |
| Active Alerts | `AlertsTable` |

On mount it calls `POST /api/start` if streaming is not already active.

### `AlertInvestigation.jsx`

The most complex page (~870 lines). Shows the full list of flagged alerts with investigation tools.

**Features:**
- Table with sortable columns (timestamp, severity, risk score, status)
- Filter chips for severity (CRITICAL / RED / YELLOW) and status (Open / Acknowledged / Closed)
- Free-text search across IP, attack type, explanation, alert ID, ports
- Inline notes + status dropdown per row
- Bulk selection with bulk status change
- Side panel with full alert detail:
  - Network information (source/dest IP, port, protocol, country, hour, day)
  - Score breakdown bars (Isolation Forest, Autoencoder, Random Forest, ML composite, temporal, location)
  - "Approve as Normal" button — sends the IP + time pattern to the server so it stops triggering alerts
  - Investigation notes and status with save button
- Auto-refreshes every 5 seconds

### `UserProfile.jsx`

Two views in one page:

**Browser view** — Search box + table of top 20 IPs by session count.

**Profile view** (when an IP is selected) — Full behavioural analysis:
- Hourly bar chart (activity by hour of day)
- Day-of-week distribution bars
- Country distribution (horizontal bars)
- Hourly breakdown by day of week (heatmap grid)
- Approved behaviors table
- Recent anomalies list

### `UserManagement.jsx`

Admin-only. CRUD interface for user accounts:
- Table of all users with role badge, enabled/disabled toggle
- Create modal (username, password, role, email)
- Edit modal (role, email, optional new password)
- Delete with confirmation
- Cannot delete `admin` account or your own account

### `AuditTrail.jsx`

Admin-only. Searchable audit log viewer:
- Filter by action type and actor name
- Configurable row limit
- Colour-coded action badges (login = green, delete = red, update = amber)

### `Logs.jsx`

Admin-only. Application log file viewer:
- Tabs for All / INFO / WARN / ERROR with counts
- Live search across log messages
- Auto-refreshes every 5 seconds
- Clear all logs button

### `ConfigThresholds.jsx`

Admin-only. Visual configuration of the scoring system:
- Sliders for the three severity tier boundaries (normal, yellow, red)
- Visual tier bar shows what the current boundaries look like
- Max recent alerts control
- Weight sliders for the three top-level components (ML, temporal, location) with sum indicator
- Weight sliders for the three ML sub-models (IF, AE, RF)
- Reset to defaults button

### `ConfigSources.jsx`

Admin-only. Toggle and configure external data integrations:
- LDAP / Active Directory (host, port, base DN, bind username)
- VPN log file path
- Firewall / Syslog (host, port, UDP or TCP)
- GeoIP database path

### `ConfigProfiles.jsx`

Admin-only. Upload behavioural baseline CSVs:
- **Temporal profiles** — define normal working hours per user/department
- **Location profiles** — define normal source countries per user/department

These are stored for offline ML retraining, not used by the live scoring pipeline.

### `AdminUpload.jsx`

Admin-only. Upload new traffic datasets (CSV files up to 300 MB) for the data science team to retrain ML models. Files are stored in `data/training_logs/`.

---

## 13. Client — Components

### `Header.jsx` — Sidebar Navigation

The left sidebar. Shows:
- Logo (switches between dark/light version based on theme)
- **Monitor** section: Dashboard, Investigation, Profiles (visible to all)
- **Admin** section: User Management, Audit Trail, System Logs (admin only)
- **Config** dropdown: Thresholds, Log Sources, Traffic Profiles, Upload Dataset (admin only)
- Critical alert count badge on the Dashboard link
- User avatar, username, role, and logout button at the bottom

### `MetricCard.jsx`

Displays a single number with a label and icon. Used four times on the Dashboard for packets/sec, attack count, CPU%, and critical count.

### `TrafficChart.jsx`

A custom canvas-based chart (not Recharts) that shows network packets per second over time with a smooth scrolling animation.

- Draws a bezier curve through the last 90 data points
- Fills the area under the curve with a green gradient
- Auto-scales the Y-axis to the data range
- Animates continuously using `requestAnimationFrame` — between data refreshes (every 3 seconds) the chart scrolls left pixel-by-pixel
- A pulsing dot marks the latest data point

### `AlertsTable.jsx`

A compact table showing the most recent non-NORMAL alerts. Used in the Dashboard. Each IP is a link to its profile page. Clicking "View all" opens the full investigation page.

### `SeverityBar.jsx`

A horizontal stacked bar chart showing the count of each severity level. Uses Recharts.

### `SystemHealth.jsx`

Fetches `GET /api/system/info` on mount and displays:
- CPU usage bar (red if > 80%)
- RAM usage bar (red if > 80%)
- CPU model, core count, architecture
- Total / used / free RAM in GB

### `ThreatDonut.jsx`

A donut chart showing the breakdown of attack types among all detected threats. Uses Recharts. The centre label shows the total threat count.

---

## 14. Client — Utilities

### `utils/api.js`

`apiFetch(url, options)` — the single HTTP function used by the entire frontend. Automatically attaches the auth token and throws on errors.

### `utils/constants.js`

Shared display constants:

```js
SEV_STYLE   // severity → { badge class, CSS color }
STATUS_STYLE // status → { text color, background color }
SEV_ORDER   // severity → sort priority number
STATUS_ORDER // status → sort priority number
POLL        // polling intervals: dashboard (3s), alerts (5s), headerStats (5s)
```

### `utils/endpoints.js`

All API URL strings in one place:

```js
API.dashboard           // '/api/dashboard'
API.investigation       // '/api/investigation'
API.investigationId(id) // '/api/investigation/ALT-0042'
API.profileIp(ip)       // '/api/profiles/ip/192.168.1.1'
// ...etc
```

### `utils/time.js`

`timeAgo(timestamp)` — converts an ISO timestamp to a human-readable relative string: `"just now"`, `"5m ago"`, `"3h ago"`, `"2d ago"`.

---

## 15. Risk Scoring Formula

This is how the server calculates each row's unified risk score.

### Step 1 — ML Composite Score

Combines the three model scores using configurable weights:

```
ML_composite = (if_weight × IF_SCORE) + (ae_weight × AE_SCORE) + (rf_weight × RF_SCORE)

Default: ML_composite = (0.20 × IF) + (0.20 × AE) + (0.60 × RF)
```

The Random Forest (RF) gets the highest weight by default because it is the most reliable classifier.

### Step 2 — Unified Risk Score

Combines the ML composite with temporal and location anomaly signals:

```
score = (ml_weight × ML_composite) + (temporal_weight × TEMPORAL_SCORE) + (location_weight × LOCATION_SCORE)

Default: score = (0.50 × ML_composite) + (0.25 × TEMPORAL) + (0.25 × LOCATION)
```

The result is clamped to `[0, 1]`.

**Special case**: If all three ML scores are zero (the models returned nothing), the raw `UNIFIED_RISK_SCORE` from the CSV is used directly.

### Step 3 — Severity Classification

```
score ≥ red_max  (0.75) → CRITICAL
score ≥ yellow_max (0.50) → RED
score ≥ normal_max (0.30) → YELLOW
score < normal_max → NORMAL
```

All thresholds are configurable by an admin via the Thresholds page.

### Explanation Generation

For each non-NORMAL alert, the server generates a plain-English explanation:

```
Score 0.812: ML anomaly (0.73) | unusual origin country (CN)
Score 0.541: unusual time pattern (03:00) | location deviation (RU)
```

---

## 16. Key Concepts Glossary

| Term | Meaning |
|---|---|
| **Alert** | A single network flow row where the risk score exceeds the NORMAL threshold |
| **Alert ID** | Stable identifier like `ALT-0042` assigned by position in the sorted non-NORMAL list |
| **Approved behavior** | An analyst-confirmed `IP + hour + day + country` pattern that should not trigger alerts |
| **Audit log** | Database record of every action taken by any user |
| **CSV file** | The pre-processed network traffic dataset loaded at server startup |
| **Head pointer** | The index into the CSV array up to which data has been "streamed" |
| **IF** | Isolation Forest — unsupervised ML model that detects anomalies by isolating unusual rows |
| **AE** | Autoencoder — neural network that detects anomalies by measuring reconstruction error |
| **RF** | Random Forest — supervised ML classifier trained to label attack types |
| **Streaming** | Simulated live feed created by advancing the head pointer every 3 seconds |
| **Temporal score** | Anomaly score based on whether traffic occurred at an unusual time for that IP |
| **Location score** | Anomaly score based on whether the source country is unusual for that IP |
| **Unified risk score** | Final combined score from 0.0 (safe) to 1.0 (certain threat) |
| **User profile** | Behavioural baseline for an IP — which hours, days, countries it normally appears from |
| **WAL** | Write-Ahead Logging — SQLite mode that allows faster concurrent reads and writes |
| **JWT** | JSON Web Token — a signed, self-contained login credential stored in the browser |
| **Role** | Either `admin` (full access) or `analyst` (cannot manage users or change config) |
