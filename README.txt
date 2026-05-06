================================================================================
  SMEs SECURITY MONITORING DASHBOARD
  React + Node.js  |  Real-time Network Threat Detection
================================================================================

OVERVIEW
--------
A full-stack, real-time security monitoring dashboard built for Small and
Medium Enterprises (SMEs). The system replays a curated network traffic dataset
in chronological order, simulating live threat detection and alerting.

Key capabilities:
  - Live traffic volume chart (packets/sec over time)
  - Threat distribution breakdown by attack type (Donut chart)
  - Severity overview — NORMAL / YELLOW / RED / CRITICAL (Bar chart)
  - Real-time KPI cards: Detected Attacks, Critical Alerts, CPU, RAM
  - Alert Investigation Log with triage tools for security analysts
  - Full light / dark mode toggle


DATASET
-------
File : data/demo_dataset.csv
Rows : 50,000 network flow records
Ratio: 90% benign traffic  +  10% attacks (DoS, DDoS, Brute Force, Scanning…)
Order: Sorted latest → oldest (2023-12-30 down to 2023-01-01)

Source dataset: NF-ToN-IoT-v2, NF-BoT-IoT-v2, NF-UNSW-NB15-v2,
                NF-CSE-CIC-IDS2018-v2  (combined, pre-labelled)

The script used to generate demo_dataset.csv from the original is included at:
  data/build_demo_dataset.py


PROJECT STRUCTURE
-----------------
SMEs_Security_Dashboard_Submission/
│
├── README.txt                        ← You are here
│
├── data/
│   ├── demo_dataset.csv              ← Dataset used by the dashboard
│   └── build_demo_dataset.py         ← Script that created demo_dataset.csv
│
└── dashboard/
    ├── package.json                  ← Root: runs both server + client together
    │
    ├── server/
    │   ├── package.json              ← Server dependencies (Express, csv-parse)
    │   └── index.js                  ← Node.js/Express API server (port 3001)
    │
    └── client/
        ├── package.json              ← Client dependencies (React, Recharts, Vite)
        ├── index.html
        ├── vite.config.js
        └── src/
            ├── main.jsx
            ├── App.jsx               ← Router + theme state (light/dark)
            ├── App.css               ← All styles + CSS design tokens
            ├── components/
            │   ├── Header.jsx        ← Sticky nav + theme toggle
            │   ├── MetricCard.jsx    ← KPI cards (packets, attacks, CPU, RAM)
            │   ├── TrafficChart.jsx  ← Area chart — packets/sec over time
            │   ├── SystemHealth.jsx  ← CPU/RAM bars + threat probability index
            │   ├── ThreatDonut.jsx   ← Donut chart — attack type breakdown
            │   ├── SeverityBar.jsx   ← Horizontal bar — severity distribution
            │   └── AlertsTable.jsx   ← Recent alerts table
            └── pages/
                ├── Dashboard.jsx          ← Main dashboard + launch screen
                └── AlertInvestigation.jsx ← Analyst triage log


REQUIREMENTS
------------
  - Node.js v18 or higher  →  https://nodejs.org  (download LTS)
  - Python 3 (only needed if regenerating the dataset — not required to run)


HOW TO RUN
----------
Step 1 — Install dependencies (first time only):

    Open PowerShell or Command Prompt, then run each line separately:

        cd C:\path\to\SMEs_Security_Dashboard_Submission\dashboard

        cd server
        npm install
        cd ..

        cd client
        npm install
        cd ..

        npm install

Step 2 — Start the dashboard:

        $env:PATH = "C:\Program Files\nodejs;$env:PATH"   ← PowerShell only
        npm run dev

    This starts:
        API server  →  http://localhost:3001
        Dashboard   →  http://localhost:5173

Step 3 — Open http://localhost:5173 in your browser.

Step 4 — Click "▶ Start Monitoring" on the launch screen to begin streaming.


DEMO WALKTHROUGH
----------------
1. Launch screen appears — dashboard is idle, no data shown yet.
2. Press "Start Monitoring" — data begins streaming chronologically.
3. Traffic chart populates with packets/sec over time.
4. KPI cards update: Detected Attacks, Critical Alerts, CPU usage, Risk score.
5. Threat Distribution (donut) and Severity Overview (bar) grow in real-time.
6. Recent Alerts table shows the latest non-normal security events.
7. Navigate to "Investigation Log" to triage alerts:
     - Filter by severity (CRITICAL / RED / YELLOW)
     - Filter by status   (Open / Acknowledged / Closed)
     - Search by IP, attack type, or explanation text
     - Select multiple alerts for bulk Acknowledge / Close
     - Add analyst notes and save per alert
     - Open alerts are highlighted with a coloured left border
     - Closed alerts are dimmed
8. Toggle light/dark mode with the ☀/☽ button in the header.


TECH STACK
----------
  Backend  : Node.js, Express, csv-parse
  Frontend : React 18, React Router, Recharts, Vite
  Styling  : Pure CSS with custom properties (no CSS framework)
  Data     : CSV flat file — no database required


================================================================================
