'use strict';

const fs = require('fs');
const bcrypt = require('bcryptjs');
const Database = require('better-sqlite3');

const {
  DB_PATH, LEGACY_USERS_PATH, LEGACY_HISTORY_PATH,
  SOURCES_PATH, BCRYPT_ROUNDS, DEFAULT_SOURCES,
} = require('../config');
const { appLog } = require('../utils/logger');

// ─── Open DB ─────────────────────────────────────────────────────────────────
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ─── Schema ───────────────────────────────────────────────────────────────────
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

// ─── Seed users ───────────────────────────────────────────────────────────────
(function seedUsers() {
  const existing = db.prepare('SELECT COUNT(*) as n FROM users').get();
  if (existing.n > 0) return;

  let seed = [];
  try {
    const raw = JSON.parse(fs.readFileSync(LEGACY_USERS_PATH, 'utf8'));
    if (Array.isArray(raw) && raw.length) seed = raw;
  } catch { }

  if (!seed.length) {
    seed = [
      { username: 'admin',   password: bcrypt.hashSync('Admin123!',   BCRYPT_ROUNDS), role: 'admin' },
      { username: 'analyst', password: bcrypt.hashSync('Analyst123!', BCRYPT_ROUNDS), role: 'analyst' },
    ];
  }

  const ins = db.prepare('INSERT OR IGNORE INTO users (username, password, role) VALUES (?, ?, ?)');
  const tx  = db.transaction(() => seed.forEach(u => ins.run(u.username, u.password, u.role)));
  tx();
  appLog('INFO', 'Users seeded into SQLite');
})();

// ─── Seed audit_log ───────────────────────────────────────────────────────────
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
  } catch { }
})();

// ─── Seed log_sources ─────────────────────────────────────────────────────────
(function seedLogSources() {
  const existing = db.prepare('SELECT COUNT(*) as n FROM log_sources').get();
  if (existing.n > 0) return;

  let sources = {};
  try { sources = JSON.parse(fs.readFileSync(SOURCES_PATH, 'utf8')); } catch { }
  const merged = { ...DEFAULT_SOURCES, ...sources };

  const ins = db.prepare('INSERT OR IGNORE INTO log_sources (name, config) VALUES (?, ?)');
  const tx  = db.transaction(() => {
    for (const [name, config] of Object.entries(merged)) ins.run(name, JSON.stringify(config));
  });
  tx();
  appLog('INFO', 'Log sources seeded into SQLite');
})();

module.exports = db;
