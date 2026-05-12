# Project Structure — File & Folder Guide

Every file and folder in this project explained in plain language.

---

```
dashboard/
```
The root of the entire project. Contains both the server and the client as separate sub-projects.

---

## Root Level

```
dashboard/
├── package.json
├── node_modules/
├── CODEBASE.md
└── PROJECT_STRUCTURE.md   ← this file
```

| File / Folder | What it is |
|---|---|
| `package.json` | The root project file. Contains one command: `npm run dev`, which starts the server and the client at the same time using a tool called `concurrently`. |
| `node_modules/` | Automatically created by `npm install`. Contains the `concurrently` and `wait-on` packages used to run both apps together. **Never edit this folder.** |
| `CODEBASE.md` | Full technical documentation of how the entire system works (architecture, data flow, API endpoints, scoring formula, glossary). |
| `PROJECT_STRUCTURE.md` | This file. A guide to every file and folder. |

---

## `server/` — The Backend

The server is a Node.js application built with Express. It reads the CSV data, runs the scoring logic, stores data in a database, and exposes an API that the frontend calls.

```
server/
├── index.js
├── package.json
├── node_modules/
├── config.js
├── db/
├── middleware/
├── routes/
├── services/
└── utils/
```

| File / Folder | What it is |
|---|---|
| `index.js` | **The entry point.** This is the file you run to start the server (`node index.js`). It creates folders if they don't exist, registers all the routes, and calls the CSV loader before listening on port 3001. |
| `package.json` | Lists all the server's dependencies (Express, SQLite, JWT, bcrypt, etc.) and defines the `start` script. |
| `node_modules/` | All installed server libraries. Created by `npm install`. **Never edit.** |
| `config.js` | **All the constants in one place.** File paths, port number, timing values, default thresholds, default scoring weights. If you need to change a number (like the port or the lockout time), this is the only place you change it. |

---

### `server/db/`

```
server/db/
└── index.js
```

| File | What it is |
|---|---|
| `index.js` | Opens the SQLite database file. Creates all 6 tables if they don't exist yet (users, audit_log, user_profiles, device_profiles, log_sources, approved_behaviors). Also seeds the database with default users (admin / analyst) on the very first run. Every other file in the server imports `db` from here to run database queries. |

---

### `server/middleware/`

Middleware are small functions that run in the middle of every HTTP request — before the route handler does its work.

```
server/middleware/
├── auth.js
├── errorHandler.js
├── rateLimit.js
└── upload.js
```

| File | What it is |
|---|---|
| `auth.js` | Handles login tokens (JWT). Contains three things: `signToken` (creates a token when a user logs in), `requireAuth` (blocks requests with no valid token), and `requireAdmin` (blocks requests from non-admin users). |
| `errorHandler.js` | A single function registered at the end of the server. If any route crashes or calls `next(error)`, this catches it and sends a clean error response to the browser instead of crashing the server. |
| `rateLimit.js` | Tracks failed login attempts per username. After 5 failed attempts, the account is locked for 15 minutes. Stored in memory (resets if server restarts). |
| `upload.js` | Configures the file upload handler (multer). Sets where uploaded files go (`data/uploads/`), the max size (300 MB), and ensures only `.csv` files are accepted. |

---

### `server/routes/`

Each file here handles one group of API endpoints. A route receives an HTTP request, does something (reads DB, processes data), and sends a response back.

```
server/routes/
├── auth.js
├── users.js
├── audit.js
├── logs.js
├── config.js
├── dashboard.js
├── investigation.js
├── profiles.js
├── system.js
└── admin.js
```

| File | Endpoints it handles | What it does |
|---|---|---|
| `auth.js` | `POST /api/auth/login` `POST /api/auth/logout` `GET /api/auth/me` | Login (checks password, returns token), logout (records it), and "who am I" (returns username and role from the token). |
| `users.js` | `GET/POST/PUT/DELETE /api/users` | Full user management — list users, create, update (role/email/password), and delete. Admin only. Protects the `admin` account from being deleted or demoted. |
| `audit.js` | `GET /api/audit` | Returns the audit log with optional filters (action type, actor name, row limit). Admin only. |
| `logs.js` | `GET /api/logs` `DELETE /api/logs` | Reads the `app.log` file and returns its lines as JSON (with filters for level and search). Also lets an admin clear the log file. |
| `config.js` | `GET/PUT /api/config/thresholds` `GET/PUT /api/config/sources` | Read and update the risk score thresholds and external log source settings. Admin only. Changes take effect immediately — no restart needed. |
| `dashboard.js` | `POST /api/start` `POST /api/stop` `GET /api/dashboard` | Controls the data stream (start/stop) and returns the full dashboard snapshot: metrics, traffic chart data, threat breakdown, severity counts, and recent alerts. Also runs the CPU usage monitor. |
| `investigation.js` | `GET /api/investigation` `PUT /api/investigation/:id` `POST /api/investigation/:id/approve` `GET /api/approved/:ip` | The alert investigation system. Returns all non-normal alerts seen so far with their status and scores. Lets analysts update a status, save notes, and mark a behaviour as approved (false positive). |
| `profiles.js` | `GET /api/profiles/summary` `GET /api/profiles/ip/:ip` `GET/POST/DELETE /api/profiles/uploads` | IP behaviour profiles — top IPs by activity, full hourly/country/port breakdown for one IP, and management of uploaded profile CSV files. |
| `system.js` | `GET /api/system/info` | Returns hardware info: CPU model, core count, RAM total/free/used, OS details. |
| `admin.js` | `GET/POST/DELETE /api/admin/training-logs` | Upload, list, and delete training log CSV files. These are stored for the data science team to use for retraining ML models. |

---

### `server/services/`

Services contain the **core business logic** — the most important calculations and data management that multiple routes depend on.

```
server/services/
├── csv.js
├── streaming.js
└── thresholds.js
```

| File | What it is |
|---|---|
| `csv.js` | **The heart of the server.** Loads the CSV file, normalises column names from different formats, computes the unified risk score for every row using the ML + temporal + location formula, classifies severity (NORMAL/YELLOW/RED/CRITICAL), builds user and device behaviour profiles in the database, and generates plain-English explanations for anomalies. |
| `streaming.js` | Manages a "head pointer" — an index that moves forward through the CSV data every 3 seconds to simulate a live data feed. The dashboard only shows rows up to the current head position. `startStreaming`, `stopStreaming`, `tick`, `getHead`, and `isStreaming` are all here. |
| `thresholds.js` | Stores the current risk thresholds in memory. `getThresholds()` returns the current values; `setThresholds()` saves new values to disk and updates memory instantly. All scoring functions use `getThresholds()` so admin changes apply immediately. |

---

### `server/utils/`

Small helper functions used across multiple files.

```
server/utils/
├── logger.js
├── auditLog.js
└── listUploads.js
```

| File | What it is |
|---|---|
| `logger.js` | Exports one function: `appLog(level, message)`. Writes a formatted line to both the terminal and `data/app.log`. Every important event in the server is recorded through this function. |
| `auditLog.js` | Exports one function: `auditLog(alertId, actor, action, ...)`. Inserts a row into the `audit_log` table. Used in every route that needs to record a user action (login, status update, user creation, etc.). |
| `listUploads.js` | Exports one function: `listUploads(dir)`. Reads a folder and returns a list of all `.csv` files with their name, size, and upload date. Used in both the admin and profiles routes. |

---

## `client/` — The Frontend

The client is a React application built with Vite. It is what the analyst sees in the browser. It talks to the server through the API.

```
client/
├── index.html
├── package.json
├── vite.config.js
├── node_modules/
├── public/
├── dist/
└── src/
```

| File / Folder | What it is |
|---|---|
| `index.html` | The single HTML file the browser loads. React takes over from here and builds the rest of the page using JavaScript. |
| `package.json` | Lists all client dependencies (React, React Router, Recharts, Lucide icons) and defines the `dev` and `build` scripts. |
| `vite.config.js` | Configures the development server. The important part: any request to `/api/*` is automatically forwarded to `http://localhost:3001` (the server). This means the React app doesn't need to know the server's address. |
| `node_modules/` | All installed client libraries. **Never edit.** |
| `public/` | Static files served directly. Contains the logo images in dark and light versions. |
| `dist/` | The built production version of the app. Created when you run `npm run build`. Not used during development. |

---

### `client/src/` — Source Code

```
client/src/
├── main.jsx
├── App.jsx
├── App.css
├── context/
├── pages/
├── components/
└── utils/
```

| File | What it is |
|---|---|
| `main.jsx` | The React entry point. Just two lines — imports React and renders the `<App />` component into the `index.html` page. |
| `App.jsx` | The application shell. Sets up the router (which page to show for which URL), the top bar (breadcrumb + live indicator + theme toggle), and polls the server every 5 seconds to update the critical alert badge in the sidebar. |
| `App.css` | All global styles for the app — CSS variables for colours, fonts, spacing, component base styles (badges, cards, buttons, table). Changing a colour here changes it everywhere. |

---

### `client/src/context/`

```
client/src/context/
└── AuthContext.jsx
```

| File | What it is |
|---|---|
| `AuthContext.jsx` | Manages who is logged in. Stores the current user (`{ username, role }`) and the login token. On startup it asks the server "is my token still valid?" and sets the user accordingly. Provides `login()` and `logout()` functions used by the Login page and the sidebar. Every page can call `useAuth()` to get the current user. |

---

### `client/src/pages/`

Each file is one full page of the application. Pages are only shown when the URL matches their route.

```
client/src/pages/
├── Login.jsx
├── Dashboard.jsx
├── AlertInvestigation.jsx
├── UserProfile.jsx
├── UserManagement.jsx
├── AuditTrail.jsx
├── Logs.jsx
├── ConfigThresholds.jsx
├── ConfigSources.jsx
├── ConfigProfiles.jsx
└── AdminUpload.jsx
```

| File | URL | Who can see it | What it shows |
|---|---|---|---|
| `Login.jsx` | `/login` | Anyone | Username and password form. Redirects to the dashboard on success. |
| `Dashboard.jsx` | `/` | All users | The main real-time view. Metric cards, live traffic chart, threat donut, severity bars, and a recent alerts table. Refreshes every 3 seconds. |
| `AlertInvestigation.jsx` | `/alerts` | All users | The full investigation log. Table of all non-normal alerts with filters, search, sorting, bulk actions, and a side panel for viewing scores, writing notes, and approving false positives. |
| `UserProfile.jsx` | `/profiles` or `/profiles/:ip` | All users | Browse all IPs or view a detailed behaviour profile for one IP (hourly chart, country breakdown, approved behaviours, recent alerts). |
| `UserManagement.jsx` | `/users` | Admin only | Create, edit, enable/disable, and delete analyst accounts. |
| `AuditTrail.jsx` | `/audit` | Admin only | View the full history of actions taken by all users (logins, status updates, user changes). |
| `Logs.jsx` | `/logs` | Admin only | View the server application log. Filter by INFO/WARN/ERROR. Clear the log. |
| `ConfigThresholds.jsx` | `/config/thresholds` | Admin only | Adjust the risk score boundaries (what score counts as YELLOW vs RED vs CRITICAL) and the ML model weights. |
| `ConfigSources.jsx` | `/config/sources` | Admin only | Configure external data source connections (LDAP, VPN, Firewall, GeoIP). |
| `ConfigProfiles.jsx` | `/config/profiles` | Admin only | Upload temporal and location baseline CSVs used to define normal behaviour patterns. |
| `AdminUpload.jsx` | `/admin/upload` | Admin only | Upload new training datasets (CSV) for the data science team to retrain the ML models. |

---

### `client/src/components/`

Components are reusable UI building blocks used inside pages. A page is made up of multiple components.

```
client/src/components/
├── Header.jsx
├── MetricCard.jsx
├── TrafficChart.jsx
├── AlertsTable.jsx
├── SeverityBar.jsx
├── SystemHealth.jsx
└── ThreatDonut.jsx
```

| File | What it is | Used in |
|---|---|---|
| `Header.jsx` | The left sidebar. Shows the logo, navigation links (with active highlighting), the critical alert badge, and the logged-in user's name and logout button. | `App.jsx` |
| `MetricCard.jsx` | A single box showing one number with a label and icon (e.g. "1,240 Packets/sec"). Takes a colour, icon, value, and unit as props. | `Dashboard.jsx` |
| `TrafficChart.jsx` | A custom canvas-based scrolling line chart. Draws the packets-per-second graph with smooth animation. Uses the browser's `requestAnimationFrame` API for smooth motion between data updates. | `Dashboard.jsx` |
| `AlertsTable.jsx` | A compact table of the most recent non-normal alerts. IP addresses are clickable links to their profile page. | `Dashboard.jsx` |
| `SeverityBar.jsx` | A horizontal bar chart showing the count of NORMAL / YELLOW / RED / CRITICAL rows. | `Dashboard.jsx` |
| `SystemHealth.jsx` | Shows CPU and RAM usage bars plus hardware info (CPU model, core count, RAM sizes). Fetches `/api/system/info` itself on load. | `Dashboard.jsx` |
| `ThreatDonut.jsx` | A donut (ring) chart showing the breakdown of attack types among all detected threats. The centre shows the total count. | `Dashboard.jsx` |

---

### `client/src/utils/`

Small helper files used across multiple pages and components.

```
client/src/utils/
├── api.js
├── constants.js
├── endpoints.js
└── time.js
```

| File | What it is |
|---|---|
| `api.js` | Exports `apiFetch(url, options)`. This is the **only function** used to make HTTP requests in the entire frontend. It automatically adds the login token to every request and throws an error if the server returns a failure response. |
| `constants.js` | Shared display values used by multiple pages: severity colours and badge styles, status colours, sort priorities, and the polling interval timings (3 seconds for dashboard, 5 seconds for alerts). |
| `endpoints.js` | All API URL strings in one object (`API.dashboard`, `API.investigation`, `API.investigationId(id)`, etc.). If a server route ever changes, it only needs to be updated here. |
| `time.js` | Exports `timeAgo(timestamp)`. Converts an ISO date string to a human-readable relative time like `"5m ago"`, `"2h ago"`, `"3d ago"`. |

---

## `data/` — Runtime Data (auto-created)

This folder is created automatically when the server starts for the first time. You will not see it in the source code repository.

```
data/
├── soc.db                 ← SQLite database file
├── app.log                ← Server log file
├── phase2_final_results.csv  ← The main traffic dataset
├── thresholds.json        ← Saved threshold config
├── log_sources.json       ← Saved log source config
├── .jwt_secret            ← Auto-generated JWT signing key (hidden file)
├── uploads/               ← Temporary multer upload staging area
├── training_logs/         ← Uploaded training datasets
└── profiles/
    ├── temporal/          ← Uploaded temporal profile CSVs
    └── location/          ← Uploaded location profile CSVs
```

| File / Folder | What it is |
|---|---|
| `soc.db` | The SQLite database. Contains all users, audit logs, IP profiles, device profiles, approved behaviors, and log source configs. This is the most important runtime file — back it up. |
| `app.log` | A plain text log of every event on the server (logins, errors, config changes, data loads). Viewable from the Sys Logs page in the dashboard. |
| `phase2_final_results.csv` | The network traffic dataset that the system analyses. Each row is one network connection with pre-computed ML scores. This file is loaded into memory on startup. |
| `thresholds.json` | Saves the current risk score thresholds. Loaded on startup. Updated when an admin changes thresholds in the UI. |
| `log_sources.json` | Saves external log source configuration (LDAP, VPN, etc.). |
| `.jwt_secret` | A random secret key used to sign login tokens. Generated once on first startup. If deleted, all existing login sessions become invalid. |
| `uploads/` | Where multer temporarily stores files during upload before they are moved to their final destination. |
| `training_logs/` | Uploaded CSV datasets for ML model retraining. |
| `profiles/temporal/` | Uploaded temporal profile CSVs (normal work hours per user). |
| `profiles/location/` | Uploaded location profile CSVs (normal source countries per user). |

---

## Quick Reference — "Where do I find...?"

| What you want to change | Where to look |
|---|---|
| Port number or any timing constant | `server/config.js` |
| Default risk thresholds or ML weights | `server/config.js` → `DEFAULT_THRESHOLDS` |
| Database tables or columns | `server/db/index.js` |
| Login / lockout logic | `server/middleware/auth.js` and `server/middleware/rateLimit.js` |
| How the risk score is calculated | `server/services/csv.js` → `calcScore()` |
| How the live stream works | `server/services/streaming.js` |
| A specific API endpoint | `server/routes/<name>.js` |
| The sidebar navigation links | `client/src/components/Header.jsx` |
| All the page routes (which URL shows which page) | `client/src/App.jsx` |
| The login / auth state | `client/src/context/AuthContext.jsx` |
| API URL strings | `client/src/utils/endpoints.js` |
| Severity colours or polling intervals | `client/src/utils/constants.js` |
| How HTTP requests are made | `client/src/utils/api.js` → `apiFetch()` |
| The live scrolling traffic chart | `client/src/components/TrafficChart.jsx` |
| The alert investigation table | `client/src/pages/AlertInvestigation.jsx` |
| Global CSS and colour variables | `client/src/App.css` |
