const express   = require('express');
const cors      = require('cors');
const path      = require('path');
const fs        = require('fs');
const { parse } = require('csv-parse');
const os        = require('os');
const bcrypt    = require('bcryptjs');
const jwt       = require('jsonwebtoken');
const crypto    = require('crypto');
const multer    = require('multer');
const Database  = require('better-sqlite3');

const app  = express();
const PORT = 3001;

// ─── Paths ────────────────────────────────────────────────────────────────────
const DATA_DIR        = path.join(__dirname, '../../data');
const CSV_PATH        = path.join(DATA_DIR, 'demo_dataset.csv');
const DB_PATH         = path.join(DATA_DIR, 'soc.db');
const THRESHOLDS_PATH = path.join(DATA_DIR, 'thresholds.json');
const SOURCES_PATH    = path.join(DATA_DIR, 'log_sources.json');
const LOG_PATH        = path.join(DATA_DIR, 'app.log');
const JWT_SECRET_PATH = path.join(DATA_DIR, '.jwt_secret');

// Legacy paths — read-once to seed SQLite, then ignored
const LEGACY_USERS_PATH   = path.join(DATA_DIR, 'users.json');
const LEGACY_HISTORY_PATH = path.join(DATA_DIR, 'alert_history.json');

if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

// ─── Logger ───────────────────────────────────────────────────────────────────
function appLog(level, message) {
  const line = `${new Date().toISOString()} [${level.padEnd(5)}] ${message}\n`;
  try { fs.appendFileSync(LOG_PATH, line); } catch {}
  process.stdout.write(line);
}

// ─── JWT secret ───────────────────────────────────────────────────────────────
let JWT_SECRET;
try {
  JWT_SECRET = fs.readFileSync(JWT_SECRET_PATH, 'utf8').trim();
} catch {
  JWT_SECRET = crypto.randomBytes(64).toString('hex');
  fs.writeFileSync(JWT_SECRET_PATH, JWT_SECRET);
}

// ─── SQLite DB ────────────────────────────────────────────────────────────────
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    username  TEXT UNIQUE NOT NULL,
    password  TEXT NOT NULL,
    role      TEXT NOT NULL DEFAULT 'analyst',
    email     TEXT DEFAULT '',
    enabled   INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_login TEXT
  );

  CREATE TABLE IF NOT EXISTS audit_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    alert_id   TEXT NOT NULL,
    actor      TEXT NOT NULL,
    action     TEXT NOT NULL,
    status     TEXT,
    notes      TEXT DEFAULT '',
    ip_address TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS user_profiles (
    ip          TEXT NOT NULL,
    hour        INTEGER NOT NULL,
    day_of_week INTEGER NOT NULL,
    country     TEXT DEFAULT '',
    count       INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (ip, hour, day_of_week, country)
  );

  CREATE TABLE IF NOT EXISTS device_profiles (
    ip          TEXT NOT NULL,
    port        INTEGER,
    protocol    TEXT,
    count       INTEGER NOT NULL DEFAULT 1,
    PRIMARY KEY (ip, port, protocol)
  );

  CREATE TABLE IF NOT EXISTS log_sources (
    name   TEXT PRIMARY KEY,
    config TEXT NOT NULL DEFAULT '{}'
  );

  CREATE TABLE IF NOT EXISTS approved_behaviors (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    ip         TEXT NOT NULL,
    hour       INTEGER,
    day_of_week INTEGER,
    country    TEXT DEFAULT '',
    alert_id   TEXT NOT NULL,
    approved_by TEXT NOT NULL,
    notes      TEXT DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE INDEX IF NOT EXISTS idx_audit_alert    ON audit_log(alert_id);
  CREATE INDEX IF NOT EXISTS idx_audit_actor    ON audit_log(actor);
  CREATE INDEX IF NOT EXISTS idx_approved_ip    ON approved_behaviors(ip);
  CREATE INDEX IF NOT EXISTS idx_uprof_ip       ON user_profiles(ip);
  CREATE INDEX IF NOT EXISTS idx_devprof_ip     ON device_profiles(ip);
`);

// ─── Seed users from legacy JSON or defaults ──────────────────────────────────
(function seedUsers() {
  const existing = db.prepare('SELECT COUNT(*) as n FROM users').get();
  if (existing.n > 0) return;

  let seed = [];
  try {
    const raw = JSON.parse(fs.readFileSync(LEGACY_USERS_PATH, 'utf8'));
    if (Array.isArray(raw) && raw.length) seed = raw;
  } catch {}

  if (!seed.length) {
    seed = [
      { username: 'admin',   password: bcrypt.hashSync('Admin123!',   10), role: 'admin'   },
      { username: 'analyst', password: bcrypt.hashSync('Analyst123!', 10), role: 'analyst' },
    ];
  }

  const ins = db.prepare('INSERT OR IGNORE INTO users (username, password, role) VALUES (?, ?, ?)');
  const tx  = db.transaction(() => seed.forEach(u => ins.run(u.username, u.password, u.role)));
  tx();
  appLog('INFO', 'Users seeded into SQLite');
})();

// ─── Seed audit log from legacy JSON ─────────────────────────────────────────
(function seedAuditLog() {
  const existing = db.prepare('SELECT COUNT(*) as n FROM audit_log').get();
  if (existing.n > 0) return;
  try {
    const raw = JSON.parse(fs.readFileSync(LEGACY_HISTORY_PATH, 'utf8'));
    const ins = db.prepare(
      'INSERT OR IGNORE INTO audit_log (alert_id, actor, action, status, notes, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const tx = db.transaction(() => {
      for (const [id, v] of Object.entries(raw)) {
        ins.run(id, v.updatedBy || 'unknown', 'updated', v.status || '', v.notes || '', v.updatedAt || new Date().toISOString());
      }
    });
    tx();
    appLog('INFO', 'Audit log migrated from alert_history.json');
  } catch {}
})();

// ─── Config helpers ───────────────────────────────────────────────────────────
const DEFAULT_THRESHOLDS = {
  normal_max: 0.30, yellow_max: 0.50, red_max: 0.75,
  max_recent_alerts: 12,
  ml_weight: 0.50, temporal_weight: 0.25, location_weight: 0.25,
  if_weight: 0.20, ae_weight: 0.20, rf_weight: 0.60,
};
const DEFAULT_SOURCES = {
  ldap:     { enabled: false, host: '', port: 389, baseDN: '', username: '' },
  vpn:      { enabled: false, logPath: '' },
  firewall: { enabled: false, host: '', port: 514, protocol: 'UDP' },
  geoip:    { enabled: false, dbPath: '' },
};

function loadJSON(p, defaults) {
  try { return { ...defaults, ...JSON.parse(fs.readFileSync(p, 'utf8')) }; }
  catch { return { ...defaults }; }
}
function saveJSON(p, data) { fs.writeFileSync(p, JSON.stringify(data, null, 2)); }

// ─── Seed log_sources from JSON file (one-time migration) ────────────────────
(function seedLogSources() {
  const existing = db.prepare('SELECT COUNT(*) as n FROM log_sources').get();
  if (existing.n > 0) return;

  let sources = {};
  try { sources = JSON.parse(fs.readFileSync(SOURCES_PATH, 'utf8')); } catch {}
  const merged = { ...DEFAULT_SOURCES, ...sources };

  const ins = db.prepare('INSERT OR IGNORE INTO log_sources (name, config) VALUES (?, ?)');
  const tx  = db.transaction(() => {
    for (const [name, config] of Object.entries(merged)) ins.run(name, JSON.stringify(config));
  });
  tx();
  appLog('INFO', 'Log sources seeded into SQLite');
})();

let thresholds = loadJSON(THRESHOLDS_PATH, DEFAULT_THRESHOLDS);

// ─── Multer ───────────────────────────────────────────────────────────────────
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
    filename:    (_req, file, cb) => cb(null, `upload_${Date.now()}_${file.originalname}`),
  }),
  limits: { fileSize: 300 * 1024 * 1024 },
  fileFilter: (_req, file, cb) =>
    file.originalname.endsWith('.csv') || file.mimetype === 'text/csv'
      ? cb(null, true) : cb(new Error('Only CSV files allowed')),
});

// ─── Auth helpers ─────────────────────────────────────────────────────────────
const loginAttempts = {};
const MAX_FAILURES  = 5;
const LOCKOUT_MS    = 15 * 60 * 1000;

function checkLockout(username) {
  const a = loginAttempts[username];
  if (!a?.until) return null;
  if (Date.now() < a.until) return a.until;
  delete loginAttempts[username];
  return null;
}
function recordFailure(username) {
  if (!loginAttempts[username]) loginAttempts[username] = { count: 0, until: null };
  loginAttempts[username].count++;
  if (loginAttempts[username].count >= MAX_FAILURES)
    loginAttempts[username].until = Date.now() + LOCKOUT_MS;
}
function clearFailures(username) { delete loginAttempts[username]; }

function signToken(user) {
  return jwt.sign({ username: user.username, role: user.role }, JWT_SECRET, { expiresIn: '8h' });
}
function requireAuth(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth?.startsWith('Bearer ')) return res.status(401).json({ error: 'Unauthorized' });
  try {
    req.user = jwt.verify(auth.slice(7), JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Token expired or invalid' });
  }
}
function requireAdmin(req, res, next) {
  if (req.user?.role === 'admin') return next();
  res.status(403).json({ error: 'Admin access required' });
}

// ─── Express ─────────────────────────────────────────────────────────────────
app.use(cors());
app.use(express.json());

// ─── Auth routes ─────────────────────────────────────────────────────────────
app.post('/api/auth/login', (req, res) => {
  const { username = '', password = '' } = req.body || {};
  if (!username || !password)
    return res.status(400).json({ error: 'Username and password are required' });

  const lockUntil = checkLockout(username);
  if (lockUntil) {
    const mins = Math.ceil((lockUntil - Date.now()) / 60000);
    return res.status(429).json({ error: `Account locked. Try again in ${mins} minute(s).` });
  }

  const user = db.prepare('SELECT * FROM users WHERE username = ? AND enabled = 1').get(username);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    recordFailure(username);
    const a = loginAttempts[username];
    const remaining = MAX_FAILURES - (a?.count || 0);
    const extra = remaining <= 2 ? ` ${remaining} attempt(s) before lockout.` : '';
    appLog('WARN', `Failed login for "${username}" (${remaining} remaining)`);
    return res.status(401).json({ error: `Invalid username or password.${extra}` });
  }

  clearFailures(username);
  db.prepare("UPDATE users SET last_login = datetime('now') WHERE username = ?").run(username);
  const token = signToken(user);
  appLog('INFO', `User "${username}" (${user.role}) logged in`);

  // Audit
  db.prepare('INSERT INTO audit_log (alert_id, actor, action, status, notes, ip_address) VALUES (?, ?, ?, ?, ?, ?)').run(
    'AUTH', username, 'login', '', '', req.ip || ''
  );

  res.json({ token, username: user.username, role: user.role });
});

app.post('/api/auth/logout', requireAuth, (req, res) => {
  appLog('INFO', `User "${req.user.username}" logged out`);
  db.prepare('INSERT INTO audit_log (alert_id, actor, action, status, notes, ip_address) VALUES (?, ?, ?, ?, ?, ?)').run(
    'AUTH', req.user.username, 'logout', '', '', req.ip || ''
  );
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ username: req.user.username, role: req.user.role });
});

// ─── User Management (UC10) ──────────────────────────────────────────────────
app.get('/api/users', requireAuth, requireAdmin, (_req, res) => {
  const rows = db.prepare(
    'SELECT id, username, role, email, enabled, created_at, last_login FROM users ORDER BY id'
  ).all();
  res.json(rows);
});

app.post('/api/users', requireAuth, requireAdmin, (req, res) => {
  const { username, password, role = 'analyst', email = '' } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'username and password required' });
  if (!['admin','analyst'].includes(role)) return res.status(400).json({ error: 'role must be admin or analyst' });
  if (password.length < 8) return res.status(400).json({ error: 'password must be at least 8 characters' });

  const hash = bcrypt.hashSync(password, 10);
  try {
    const result = db.prepare(
      'INSERT INTO users (username, password, role, email) VALUES (?, ?, ?, ?)'
    ).run(username, hash, role, email);
    appLog('INFO', `User "${username}" (${role}) created by "${req.user.username}"`);
    db.prepare('INSERT INTO audit_log (alert_id, actor, action, status, notes) VALUES (?, ?, ?, ?, ?)').run(
      'USER_MGMT', req.user.username, 'create_user', '', `Created user "${username}" with role "${role}"`
    );
    res.json({ ok: true, id: result.lastInsertRowid });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Username already exists' });
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/users/:username', requireAuth, requireAdmin, (req, res) => {
  const target = req.params.username;
  if (target === 'admin' && req.body.role && req.body.role !== 'admin')
    return res.status(400).json({ error: 'Cannot demote the admin account' });

  const updates = [];
  const params  = [];
  if (req.body.role  !== undefined) { updates.push('role = ?');    params.push(req.body.role); }
  if (req.body.email !== undefined) { updates.push('email = ?');   params.push(req.body.email); }
  if (req.body.enabled !== undefined) { updates.push('enabled = ?'); params.push(req.body.enabled ? 1 : 0); }
  if (req.body.password) {
    if (req.body.password.length < 8) return res.status(400).json({ error: 'password must be at least 8 characters' });
    updates.push('password = ?');
    params.push(bcrypt.hashSync(req.body.password, 10));
  }

  if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });
  params.push(target);
  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE username = ?`).run(...params);
  appLog('INFO', `User "${target}" updated by "${req.user.username}"`);
  db.prepare('INSERT INTO audit_log (alert_id, actor, action, status, notes) VALUES (?, ?, ?, ?, ?)').run(
    'USER_MGMT', req.user.username, 'update_user', '', `Updated user "${target}": ${updates.join(', ')}`
  );
  res.json({ ok: true });
});

app.delete('/api/users/:username', requireAuth, requireAdmin, (req, res) => {
  const target = req.params.username;
  if (target === req.user.username) return res.status(400).json({ error: 'Cannot delete your own account' });
  if (target === 'admin') return res.status(400).json({ error: 'Cannot delete the admin account' });

  const result = db.prepare('DELETE FROM users WHERE username = ?').run(target);
  if (result.changes === 0) return res.status(404).json({ error: 'User not found' });

  appLog('INFO', `User "${target}" deleted by "${req.user.username}"`);
  db.prepare('INSERT INTO audit_log (alert_id, actor, action, status, notes) VALUES (?, ?, ?, ?, ?)').run(
    'USER_MGMT', req.user.username, 'delete_user', '', `Deleted user "${target}"`
  );
  res.json({ ok: true });
});

// ─── Audit Trail ─────────────────────────────────────────────────────────────
app.get('/api/audit', requireAuth, requireAdmin, (req, res) => {
  const limit  = Math.min(parseInt(req.query.limit) || 200, 1000);
  const action = req.query.action || '';
  const actor  = req.query.actor  || '';

  let sql    = 'SELECT * FROM audit_log';
  const cond = [];
  const args = [];
  if (action) { cond.push('action = ?');      args.push(action); }
  if (actor)  { cond.push('actor LIKE ?');    args.push(`%${actor}%`); }
  if (cond.length) sql += ` WHERE ${cond.join(' AND ')}`;
  sql += ' ORDER BY id DESC LIMIT ?';
  args.push(limit);

  res.json(db.prepare(sql).all(...args));
});

// ─── Log routes ───────────────────────────────────────────────────────────────
app.get('/api/logs', requireAuth, requireAdmin, (req, res) => {
  const limit  = Math.min(parseInt(req.query.limit) || 200, 1000);
  const level  = (req.query.level  || 'all').toUpperCase();
  const search = (req.query.search || '').toLowerCase();

  try {
    const raw  = fs.existsSync(LOG_PATH) ? fs.readFileSync(LOG_PATH, 'utf8') : '';
    let lines  = raw.split('\n').filter(Boolean).reverse();
    if (level !== 'ALL') lines = lines.filter(l => l.includes(`[${level}`));
    if (search)          lines = lines.filter(l => l.toLowerCase().includes(search));
    const entries = lines.slice(0, limit).map(line => {
      const m = line.match(/^(\S+) \[(\w+)\s*\] (.+)$/);
      return m
        ? { timestamp: m[1], level: m[2].trim(), message: m[3] }
        : { timestamp: '', level: 'INFO', message: line };
    });
    res.json(entries);
  } catch {
    res.status(500).json({ error: 'Could not read log file' });
  }
});

app.delete('/api/logs', requireAuth, requireAdmin, (req, res) => {
  try {
    fs.writeFileSync(LOG_PATH, '');
    appLog('INFO', `Logs cleared by "${req.user.username}"`);
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to clear logs' });
  }
});

// ─── Config: thresholds ───────────────────────────────────────────────────────
app.get('/api/config/thresholds', requireAuth, requireAdmin, (_req, res) => {
  res.json(loadJSON(THRESHOLDS_PATH, DEFAULT_THRESHOLDS));
});

app.put('/api/config/thresholds', requireAuth, requireAdmin, (req, res) => {
  const {
    normal_max, yellow_max, red_max, max_recent_alerts,
    ml_weight, temporal_weight, location_weight, if_weight, ae_weight, rf_weight,
  } = req.body;

  if (!(normal_max > 0 && normal_max < yellow_max && yellow_max < red_max && red_max < 1))
    return res.status(400).json({ error: 'Must satisfy: 0 < normal < yellow < red < 1' });

  const next = {
    normal_max, yellow_max, red_max,
    max_recent_alerts: max_recent_alerts ?? 12,
    ml_weight:        ml_weight        ?? 0.50,
    temporal_weight:  temporal_weight  ?? 0.25,
    location_weight:  location_weight  ?? 0.25,
    if_weight:        if_weight        ?? 0.20,
    ae_weight:        ae_weight        ?? 0.20,
    rf_weight:        rf_weight        ?? 0.60,
  };
  saveJSON(THRESHOLDS_PATH, next);
  thresholds = next;

  appLog('INFO', `Thresholds saved by "${req.user.username}"`);
  res.json({ ok: true, thresholds: next });
});

// ─── Config: log sources ─────────────────────────────────────────────────────
app.get('/api/config/sources', requireAuth, requireAdmin, (_req, res) => {
  const rows   = db.prepare('SELECT name, config FROM log_sources').all();
  const result = { ...DEFAULT_SOURCES };
  for (const row of rows) {
    try { result[row.name] = JSON.parse(row.config); } catch {}
  }
  res.json(result);
});

app.put('/api/config/sources', requireAuth, requireAdmin, (req, res) => {
  const upsert = db.prepare('INSERT OR REPLACE INTO log_sources (name, config) VALUES (?, ?)');
  const tx = db.transaction(() => {
    for (const [name, config] of Object.entries(req.body)) {
      upsert.run(name, JSON.stringify(config));
    }
  });
  tx();
  appLog('INFO', `Log sources updated by "${req.user.username}"`);
  res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// Column normalisation
// ─────────────────────────────────────────────────────────────────────────────
const COL_MAP = {
  timestamp: 'Timestamp', time: 'Timestamp', datetime: 'Timestamp',
  packets_per_sec: 'Packets_per_sec', 'packets/sec': 'Packets_per_sec',
  attack_type: 'Attack_Type', attack: 'Attack_Type',
  source_ip: 'Source_IP',       ipv4_src_addr: 'Source_IP',
  destination_ip: 'Destination_IP', ipv4_dst_addr: 'Destination_IP',
  severity: 'Severity',
  explanation: 'Explanation',
  unified_risk_score: 'UNIFIED_RISK_SCORE', risk_score: 'UNIFIED_RISK_SCORE',
};

const VALID_SEV = new Set(['NORMAL', 'YELLOW', 'RED', 'CRITICAL']);

function normSev(raw, risk) {
  if (raw) {
    const s     = String(raw).toUpperCase().trim();
    const alias = { LOW: 'YELLOW', MEDIUM: 'YELLOW', HIGH: 'RED', BENIGN: 'NORMAL' };
    const out   = alias[s] ?? s;
    if (VALID_SEV.has(out)) return out;
  }
  const score = parseFloat(risk) || 0;
  if (score >= thresholds.red_max)    return 'CRITICAL';
  if (score >= thresholds.yellow_max) return 'RED';
  if (score >= thresholds.normal_max) return 'YELLOW';
  return 'NORMAL';
}

function calcScore(r) {
  const {
    if_weight = 0.20, ae_weight = 0.20, rf_weight = 0.60,
    ml_weight = 0.50, temporal_weight = 0.25, location_weight = 0.25,
  } = thresholds;
  const ifS = r._if ?? 0, aeS = r._ae ?? 0, rfS = r._rf ?? 0;
  const tmpS = r._tmp ?? 0, locS = r._loc ?? 0;
  if (ifS === 0 && aeS === 0 && rfS === 0) return r._rawUnified ?? 0;
  const ml = if_weight * ifS + ae_weight * aeS + rf_weight * rfS;
  return Math.min(1, Math.max(0, ml_weight * ml + temporal_weight * tmpS + location_weight * locS));
}


function buildExplanation(r) {
  const score = r._score || r._rawUnified || 0;
  const parts = [];

  const {
    if_weight = 0.20, ae_weight = 0.20, rf_weight = 0.60,
    ml_weight = 0.50, temporal_weight = 0.25, location_weight = 0.25,
  } = thresholds;

  // ML anomaly — use current weights so the contribution reflects adjusted config
  const mlScore = if_weight * (r._if || 0) + ae_weight * (r._ae || 0) + rf_weight * (r._rf || 0);
  const mlContrib = ml_weight * mlScore;
  if (mlContrib > 0.15) parts.push(`ML anomaly (${mlScore.toFixed(2)})`);

  // Temporal anomaly
  const tmpContrib = temporal_weight * (r._tmp || 0);
  const hour = parseInt(r.HOUR);
  if (tmpContrib > 0.10 && !isNaN(hour)) {
    const timeStr = `${String(hour).padStart(2,'0')}:00`;
    parts.push(`unusual time pattern (${timeStr})`);
  }

  // Location anomaly
  const locContrib = location_weight * (r._loc || 0);
  if (locContrib > 0.08 && r.SRC_COUNTRY) {
    if (r.IS_UNUSUAL_COUNTRY === '1' || r.IS_UNUSUAL_COUNTRY === 1) {
      parts.push(`unusual origin country (${r.SRC_COUNTRY})`);
    } else {
      parts.push(`location deviation (${r.SRC_COUNTRY})`);
    }
  }

  if (!parts.length) {
    if (score > 0.3) parts.push(`elevated risk score (${score.toFixed(2)})`);
    else return 'Normal traffic — no anomaly detected';
  }

  return `Score ${score.toFixed(3)}: ${parts.join(' | ')}`;
}

function preprocess(rows) {
  if (!rows.length) return rows;
  const renames = {};
  for (const key of Object.keys(rows[0])) {
    const m = COL_MAP[key.trim().toLowerCase()];
    if (m && m !== key) renames[key] = m;
  }
  return rows.map(raw => {
    const r = {};
    for (const [k, v] of Object.entries(raw)) r[renames[k] || k] = v;

    if (!r.Packets_per_sec || r.Packets_per_sec === '') {
      const inP   = parseFloat(r.IN_PKTS)  || 0;
      const outP  = parseFloat(r.OUT_PKTS) || 0;
      const durMs = parseFloat(r.FLOW_DURATION_MILLISECONDS) || 1000;
      r.Packets_per_sec = (inP + outP) / Math.max(durMs / 1000, 0.001);
    } else {
      r.Packets_per_sec = parseFloat(r.Packets_per_sec) || 0;
    }

    r._if         = parseFloat(r.IF_SCORE)       || 0;
    r._ae         = parseFloat(r.AE_SCORE)       || 0;
    r._rf         = parseFloat(r.RF_SCORE)       || 0;
    r._tmp        = parseFloat(r.TEMPORAL_SCORE) || 0;
    r._loc        = parseFloat(r.LOCATION_SCORE) || 0;
    r._rawUnified = parseFloat(r.UNIFIED_RISK_SCORE) || 0;
    r._score      = calcScore(r);
    r.Severity    = normSev(null, r._score);
    r.Attack_Type = (!r.Attack_Type || r.Attack_Type === 'Benign') ? 'Normal' : r.Attack_Type;

    // Generate richer explanation if CSV one is missing/generic
    if (!r.Explanation || r.Explanation === 'No explanation provided.' || r.Explanation === 'Normal traffic') {
      r.Explanation = buildExplanation(r);
    }
    return r;
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// CSV loader + profile builder
// ─────────────────────────────────────────────────────────────────────────────
const MAX_ROWS    = 55000;
const STEP        = 3;
const CHART_WINDOW = 150;

let csvData   = [];
let head      = 0;
let streaming = false;
let profilesBuilt = false;

function buildProfiles() {
  if (profilesBuilt || !csvData.length) return;
  profilesBuilt = true;

  appLog('INFO', 'Building user/device profiles from CSV data…');

  // Wipe stale rows from previous runs (e.g. polluted hour=0 / port=0 entries)
  db.prepare('DELETE FROM user_profiles').run();
  db.prepare('DELETE FROM device_profiles').run();

  const insProfile = db.prepare(`
    INSERT INTO user_profiles (ip, hour, day_of_week, country, count)
    VALUES (?, ?, ?, ?, 1)
    ON CONFLICT(ip, hour, day_of_week, country)
    DO UPDATE SET count = count + 1
  `);
  const insDevice = db.prepare(`
    INSERT INTO device_profiles (ip, port, protocol, count)
    VALUES (?, ?, ?, 1)
    ON CONFLICT(ip, port, protocol)
    DO UPDATE SET count = count + 1
  `);

  // Only build from first 10k rows to keep startup fast
  const sample = csvData.slice(0, 10000);
  const profileTx = db.transaction(() => {
    for (const r of sample) {
      const ip  = r.Source_IP || r.IPV4_SRC_ADDR || '';
      if (!ip) continue;

      const hr  = parseInt(r.HOUR, 10);
      const dow = parseInt(r.DAY_OF_WEEK, 10);
      const cty = (r.SRC_COUNTRY || '').trim();
      if (Number.isFinite(hr) && hr >= 0 && hr <= 23 &&
          Number.isFinite(dow) && dow >= 0 && dow <= 6 &&
          cty) {
        insProfile.run(ip, hr, dow, cty);
      }

      const port  = parseInt(r.L4_DST_PORT, 10);
      const proto = (r.PROTOCOL || '').trim();
      if (Number.isFinite(port) && port > 0 && proto) {
        insDevice.run(ip, port, proto);
      }
    }
  });
  profileTx();

  const profileCount = db.prepare('SELECT COUNT(DISTINCT ip) as n FROM user_profiles').get();
  appLog('INFO', `Profiles built for ${profileCount.n} IPs`);
}

function loadCSV() {
  return new Promise((resolve, reject) => {
    appLog('INFO', `Loading CSV (first ${MAX_ROWS} rows)…`);
    const raw = [];
    fs.createReadStream(CSV_PATH)
      .pipe(parse({ columns: true, skip_empty_lines: true, relax_quotes: true, to: MAX_ROWS }))
      .on('data', row => raw.push(row))
      .on('end', () => {
        const processed = preprocess(raw);
        processed.sort((a, b) => {
          const ta = new Date(a.Timestamp).getTime();
          const tb = new Date(b.Timestamp).getTime();
          return (isNaN(ta) ? 0 : ta) - (isNaN(tb) ? 0 : tb);
        });
        csvData = processed;
        const threats = csvData.filter(r => r.Severity !== 'NORMAL').length;
        appLog('INFO', `CSV loaded: ${csvData.length} rows (${threats} threats)`);
        buildProfiles();
        resolve();
      })
      .on('error', reject);
  });
}

// ─── Profile API ──────────────────────────────────────────────────────────────
app.get('/api/profiles/ip/:ip', requireAuth, (req, res) => {
  const ip = req.params.ip;

  const hourly = db.prepare(`
    SELECT hour, SUM(count) as total FROM user_profiles
    WHERE ip = ? GROUP BY hour ORDER BY hour
  `).all(ip);

  const daily = db.prepare(`
    SELECT day_of_week, SUM(count) as total FROM user_profiles
    WHERE ip = ? GROUP BY day_of_week ORDER BY day_of_week
  `).all(ip);

  const countries = db.prepare(`
    SELECT country, SUM(count) as total FROM user_profiles
    WHERE ip = ? AND country != '' GROUP BY country ORDER BY total DESC LIMIT 10
  `).all(ip);

  const ports = db.prepare(`
    SELECT port, protocol, count FROM device_profiles
    WHERE ip = ? ORDER BY count DESC LIMIT 10
  `).all(ip);

  const hourlyByDayRaw = db.prepare(`
    SELECT day_of_week, hour, SUM(count) as total FROM user_profiles
    WHERE ip = ? GROUP BY day_of_week, hour ORDER BY day_of_week, hour
  `).all(ip);
  // Build a 7×24 map: { [dow]: { [hour]: count } }
  const hourlyByDay = {};
  for (const row of hourlyByDayRaw) {
    if (!hourlyByDay[row.day_of_week]) hourlyByDay[row.day_of_week] = {};
    hourlyByDay[row.day_of_week][row.hour] = row.total;
  }

  // Approved behaviors for this IP (UFR8)
  const approvedBehaviors = db.prepare(
    'SELECT hour, day_of_week, country, approved_by, created_at FROM approved_behaviors WHERE ip = ? ORDER BY created_at DESC LIMIT 20'
  ).all(ip);

  // Recent alerts involving this IP
  const recentAlerts = csvData
    .filter(r => (r.Source_IP || r.IPV4_SRC_ADDR) === ip && normSev(null, calcScore(r)) !== 'NORMAL')
    .slice(0, 10)
    .map(r => {
      const score = calcScore(r);
      return {
        timestamp:   r.Timestamp,
        attackType:  r.Attack_Type,
        severity:    normSev(null, score),
        riskScore:   Math.round(score * 1000) / 1000,
        country:     r.SRC_COUNTRY || '',
        hour:        r.HOUR,
        explanation: r.Explanation,
      };
    });

  const totalSessions = hourly.reduce((s, h) => s + h.total, 0);

  res.json({
    ip,
    hourly:       hourly.map(h => ({ hour: h.hour, count: h.total })),
    daily:        daily.map(d => ({ day: d.day_of_week, count: d.total })),
    countries:    countries.map(c => ({ country: c.country, count: c.total })),
    topPorts:     ports,
    hourlyByDay,
    recentAlerts,
    approvedBehaviors,
    summary: {
      totalSessions,
      primaryCountry: countries[0]?.country || 'Unknown',
      uniqueCountries: countries.length,
    },
  });
});

app.get('/api/system/info', requireAuth, (_req, res) => {
  const cpus     = os.cpus();
  const totalMem = os.totalmem();
  const freeMem  = os.freemem();
  const toGB     = b => (b / (1024 ** 3)).toFixed(2);

  res.json({
    cpu: {
      model:    cpus[0]?.model?.trim() || 'Unknown',
      cores:    cpus.length,
      speedMHz: cpus[0]?.speed || 0,
      arch:     os.arch(),
    },
    ram: {
      totalGB: toGB(totalMem),
      freeGB:  toGB(freeMem),
      usedGB:  toGB(totalMem - freeMem),
    },
    os: {
      platform: os.platform(),
      release:  os.release(),
      hostname: os.hostname(),
    },
  });
});

app.get('/api/profiles/summary', requireAuth, (req, res) => {
  const topIPs = db.prepare(`
    SELECT ip, SUM(count) as total FROM user_profiles
    GROUP BY ip ORDER BY total DESC LIMIT 20
  `).all();

  res.json(topIPs.map(row => ({ ip: row.ip, sessions: row.total })));
});

// ─────────────────────────────────────────────────────────────────────────────
// CPU polling
// ─────────────────────────────────────────────────────────────────────────────
let prevCpu = os.cpus(), cpuPct = 0;
setInterval(() => {
  const curr = os.cpus();
  let idle = 0, total = 0;
  for (let i = 0; i < curr.length; i++) {
    const c = curr[i].times, p = prevCpu[i].times;
    idle  += c.idle - p.idle;
    total += Object.values(c).reduce((a,b)=>a+b,0) - Object.values(p).reduce((a,b)=>a+b,0);
  }
  prevCpu = curr;
  cpuPct  = total ? Math.round((1 - idle / total) * 100) : 0;
}, 1000);

// ─────────────────────────────────────────────────────────────────────────────
// Replay tick
// ─────────────────────────────────────────────────────────────────────────────
function tick() {
  if (!streaming || !csvData.length) return;
  head = (head + STEP) % csvData.length;
  if (head === 0) head = Math.min(STEP, csvData.length);
}

// ─────────────────────────────────────────────────────────────────────────────
// Streaming control
// ─────────────────────────────────────────────────────────────────────────────
app.post('/api/start', requireAuth, (req, res) => {
  if (!streaming) {
    streaming = true;
    head      = Math.min(CHART_WINDOW, csvData.length);
    appLog('INFO', `Streaming started by "${req.user.username}"`);
  }
  res.json({ ok: true });
});

app.post('/api/stop', requireAuth, (req, res) => {
  streaming = false;
  head      = 0;
  appLog('INFO', `Streaming stopped by "${req.user.username}"`);
  res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// Dashboard snapshot
// ─────────────────────────────────────────────────────────────────────────────
app.get('/api/dashboard', requireAuth, (_req, res) => {
  if (!streaming || !csvData.length || head === 0) {
    return res.json({
      streaming: false,
      metrics: { packetsPerSec:0, attackCount:0, criticalCount:0, riskVal:0, cpu:cpuPct, ram: Math.round((1-os.freemem()/os.totalmem())*100) },
      traffic:[], threats:[], severity:[], alerts:[],
      progress: { seen:0, total: csvData.length },
    });
  }

  const h         = head;
  const seen      = csvData.slice(0, h);
  const chartRows = seen.slice(-CHART_WINDOW);
  const last20    = seen.slice(-20);

  const sev = { NORMAL: 0, YELLOW: 0, RED: 0, CRITICAL: 0 };
  const typeCounts = {};
  seen.forEach(r => {
    const sv = normSev(null, calcScore(r));
    if (sev[sv] !== undefined) sev[sv]++;
    if (sv !== 'NORMAL') {
      const t = r.Attack_Type || 'Unknown';
      typeCounts[t] = (typeCounts[t] || 0) + 1;
    }
  });
  const totalThreats = sev.YELLOW + sev.RED + sev.CRITICAL;

  const sorted7 = Object.entries(typeCounts).sort((a,b) => b[1]-a[1]);
  const top7    = sorted7.slice(0,7).map(([name,value]) => ({ name, value }));
  const other   = sorted7.slice(7).reduce((s,[,v]) => s+v, 0);
  if (other > 0) top7.push({ name: 'Other', value: other });

  const avgPkts = last20.length ? last20.reduce((s,r) => s + r.Packets_per_sec, 0) / last20.length : 0;
  const avgRisk = last20.length ? last20.reduce((s,r) => s + calcScore(r), 0) / last20.length : 0;

  const maxAlerts = thresholds.max_recent_alerts || 12;
  const alerts = chartRows
    .filter(r => normSev(null, calcScore(r)) !== 'NORMAL')
    .slice(-maxAlerts).reverse()
    .map(r => {
      const score = calcScore(r);
      return {
        timestamp:   r.Timestamp,
        attackType:  r.Attack_Type,
        sourceIP:    r.Source_IP,
        destIP:      r.Destination_IP,
        sourcePort:  r.L4_SRC_PORT || '',
        destPort:    r.L4_DST_PORT || '',
        severity:    normSev(null, score),
        riskScore:   Math.round(score * 1000) / 1000,
        explanation: r.Explanation,
      };
    });

  res.json({
    streaming: true,
    metrics: {
      packetsPerSec: Math.round(avgPkts * 100) / 100,
      attackCount:   totalThreats,
      criticalCount: sev.CRITICAL,
      riskVal:       Math.round(avgRisk * 1000) / 1000,
      cpu:           cpuPct,
      ram:           Math.round((1 - os.freemem() / os.totalmem()) * 100),
    },
    traffic:  chartRows.map(r => ({ timestamp: r.Timestamp, packets: r.Packets_per_sec })),
    threats:  top7,
    severity: ['NORMAL','YELLOW','RED','CRITICAL'].map(name => ({ name, value: sev[name] })),
    alerts,
    progress: { seen: h, total: csvData.length },
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Investigation log
// ─────────────────────────────────────────────────────────────────────────────
app.get('/api/investigation', requireAuth, (_req, res) => {
  if (!streaming || head === 0) return res.json([]);

  const seen      = csvData.slice(0, head);
  const nonNormal = seen.filter(r => normSev(null, calcScore(r)) !== 'NORMAL');
  // Sort ascending so ALT-0001 is always the oldest alert — IDs stay stable as new alerts arrive
  const sorted    = [...nonNormal].sort((a, b) => {
    const ta = new Date(a.Timestamp).getTime();
    const tb = new Date(b.Timestamp).getTime();
    return (isNaN(ta) ? 0 : ta) - (isNaN(tb) ? 0 : tb);
  });

  const { if_weight = 0.20, ae_weight = 0.20, rf_weight = 0.60 } = thresholds;

  // Build approved-behavior lookup set: "ip:hour:dow:country"
  const approvedSet = new Set(
    db.prepare('SELECT ip, hour, day_of_week, country FROM approved_behaviors').all()
      .map(a => `${a.ip}:${a.hour ?? 'null'}:${a.day_of_week ?? 'null'}:${a.country}`)
  );

  // Load latest status for each alert from audit_log
  const statusMap = {};
  const audits = db.prepare(
    "SELECT alert_id, status, notes, actor, created_at FROM audit_log WHERE alert_id LIKE 'ALT-%' ORDER BY id DESC"
  ).all();
  for (const a of audits) {
    if (!statusMap[a.alert_id]) statusMap[a.alert_id] = a;
  }

  res.json(
    sorted.slice(0, 500).map((r, i) => {
      const id    = `ALT-${String(i+1).padStart(4,'0')}`;
      const score   = calcScore(r);
      const ifS   = r._if || 0, aeS = r._ae || 0, rfS = r._rf || 0;
      const mlScore = if_weight * ifS + ae_weight * aeS + rf_weight * rfS;
      const saved   = statusMap[id];
      const rowHour = r.HOUR != null ? parseInt(r.HOUR) : null;
      const rowDow  = r.DAY_OF_WEEK != null ? parseInt(r.DAY_OF_WEEK) : null;
      const rowCty  = r.SRC_COUNTRY || '';
      const approvedAsNormal = approvedSet.has(
        `${r.Source_IP || ''}:${rowHour ?? 'null'}:${rowDow ?? 'null'}:${rowCty}`
      );
      return {
        alertId:         id,
        timestamp:       r.Timestamp,
        attackType:      r.Attack_Type,
        sourceIP:        r.Source_IP,
        destIP:          r.Destination_IP,
        sourcePort:      r.L4_SRC_PORT  || '',
        destPort:        r.L4_DST_PORT  || '',
        protocol:        r.PROTOCOL     || '',
        country:         rowCty,
        hour:            rowHour ?? '',
        dayOfWeek:       rowDow  ?? '',
        severity:        normSev(null, score),
        riskScore:       Math.round(score * 1000) / 1000,
        ifScore:         Math.round(ifS  * 1000) / 1000,
        aeScore:         Math.round(aeS  * 1000) / 1000,
        rfScore:         Math.round(rfS  * 1000) / 1000,
        mlScore:         Math.round(mlScore  * 1000) / 1000,
        temporalScore:   Math.round((r._tmp || 0) * 1000) / 1000,
        locationScore:   Math.round((r._loc || 0) * 1000) / 1000,
        explanation:     buildExplanation(r),
        approvedAsNormal,
        status:          saved?.status  || 'Open',
        notes:           saved?.notes   || '',
        updatedBy:       saved?.actor   || '',
        updatedAt:       saved?.created_at || '',
      };
    })
  );
});

app.put('/api/investigation/:id', requireAuth, (req, res) => {
  const alertId = req.params.id;
  const { status, notes } = req.body;

  db.prepare(
    'INSERT INTO audit_log (alert_id, actor, action, status, notes) VALUES (?, ?, ?, ?, ?)'
  ).run(alertId, req.user.username, 'investigation_update', status || '', notes || '');

  appLog('INFO', `Alert "${alertId}" updated to "${status}" by "${req.user.username}"`);
  res.json({ success: true });
});

// UFR8 — Approve behavior as normal (profile refinement)
app.post('/api/investigation/:id/approve', requireAuth, (req, res) => {
  const alertId = req.params.id;
  const ip  = req.body.ip        || '';
  const hr  = req.body.hour      != null ? parseInt(req.body.hour)      : null;
  const dow = req.body.dayOfWeek != null ? parseInt(req.body.dayOfWeek) : null;
  const cty = req.body.country   || '';

  if (!ip) return res.status(400).json({ error: 'ip is required' });

  db.prepare(
    'INSERT INTO approved_behaviors (ip, hour, day_of_week, country, alert_id, approved_by) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(ip, hr, dow, cty, alertId, req.user.username);

  // Boost user_profiles so the approved behavior shows as normal in profile charts
  if (Number.isFinite(hr) && hr >= 0 && hr <= 23 &&
      Number.isFinite(dow) && dow >= 0 && dow <= 6 && cty) {
    db.prepare(`
      INSERT INTO user_profiles (ip, hour, day_of_week, country, count)
      VALUES (?, ?, ?, ?, 10)
      ON CONFLICT(ip, hour, day_of_week, country)
      DO UPDATE SET count = count + 10
    `).run(ip, hr, dow, cty);
  }

  db.prepare(
    'INSERT INTO audit_log (alert_id, actor, action, status, notes, ip_address) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(alertId, req.user.username, 'approve_normal', '', `Approved ${ip} at ${hr}:00 from ${cty} as normal behavior`, req.ip || '');

  appLog('INFO', `Behavior for "${ip}" (${cty}, hour=${hr}) approved as normal by "${req.user.username}"`);
  res.json({ success: true, ip, hour: hr, country: cty });
});

// Get approved behaviors for a given IP
app.get('/api/approved/:ip', requireAuth, (req, res) => {
  const rows = db.prepare(
    'SELECT * FROM approved_behaviors WHERE ip = ? ORDER BY created_at DESC'
  ).all(req.params.ip);
  res.json(rows);
});

// ─────────────────────────────────────────────────────────────────────────────
// Training log uploads
// ─────────────────────────────────────────────────────────────────────────────
const TRAINING_DIR = path.join(DATA_DIR, 'training_logs');
if (!fs.existsSync(TRAINING_DIR)) fs.mkdirSync(TRAINING_DIR, { recursive: true });

function listUploads(dir) {
  return fs.readdirSync(dir)
    .filter(n => n.endsWith('.csv'))
    .map(name => {
      const s = fs.statSync(path.join(dir, name));
      return { name, size: s.size, uploadedAt: s.mtime.toISOString() };
    })
    .sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
}

app.get('/api/admin/training-logs', requireAuth, requireAdmin, (_req, res) => {
  res.json(listUploads(TRAINING_DIR));
});

app.post('/api/admin/training-logs', requireAuth, requireAdmin, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const dest = path.join(TRAINING_DIR, req.file.originalname);
  fs.renameSync(req.file.path, dest);
  appLog('INFO', `Training log "${req.file.originalname}" uploaded by "${req.user.username}"`);
  res.json({ ok: true, name: req.file.originalname });
});

app.delete('/api/admin/training-logs/:name', requireAuth, requireAdmin, (req, res) => {
  const target = path.join(TRAINING_DIR, path.basename(req.params.name));
  if (fs.existsSync(target)) fs.unlinkSync(target);
  res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// Profile uploads
// ─────────────────────────────────────────────────────────────────────────────
const PROFILES_DIR = path.join(DATA_DIR, 'profiles');
if (!fs.existsSync(PROFILES_DIR)) fs.mkdirSync(PROFILES_DIR, { recursive: true });
['temporal', 'location'].forEach(t => {
  const d = path.join(PROFILES_DIR, t);
  if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
});

app.get('/api/profiles/uploads', requireAuth, requireAdmin, (req, res) => {
  const type = req.query.type === 'location' ? 'location' : 'temporal';
  res.json(listUploads(path.join(PROFILES_DIR, type)));
});

app.post('/api/profiles/upload/:type', requireAuth, requireAdmin, upload.single('file'), (req, res) => {
  const type = req.params.type === 'location' ? 'location' : 'temporal';
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const dest = path.join(PROFILES_DIR, type, req.file.originalname);
  fs.renameSync(req.file.path, dest);
  appLog('INFO', `${type} profile "${req.file.originalname}" uploaded by "${req.user.username}"`);
  res.json({ ok: true, name: req.file.originalname });
});

app.delete('/api/profiles/uploads/:type/:name', requireAuth, requireAdmin, (req, res) => {
  const type   = req.params.type === 'location' ? 'location' : 'temporal';
  const target = path.join(PROFILES_DIR, type, path.basename(req.params.name));
  if (fs.existsSync(target)) fs.unlinkSync(target);
  res.json({ ok: true });
});

// ─────────────────────────────────────────────────────────────────────────────
// Start
// ─────────────────────────────────────────────────────────────────────────────
async function main() {
  await loadCSV();
  setInterval(tick, 3000);
  app.listen(PORT, () => appLog('INFO', `API server started on port ${PORT}`));
}

main().catch(e => { appLog('ERROR', `Fatal: ${e.message}`); process.exit(1); });
