'use strict';

const path = require('path');

// ─── Paths ────────────────────────────────────────────────────────────────────
const DATA_DIR           = path.join(__dirname, '../../data');
const CSV_PATH           = path.join(DATA_DIR, 'phase2_final_results.csv');
const DB_PATH            = path.join(DATA_DIR, 'soc.db');
const THRESHOLDS_PATH    = path.join(DATA_DIR, 'thresholds.json');
const SOURCES_PATH       = path.join(DATA_DIR, 'log_sources.json');
const LOG_PATH           = path.join(DATA_DIR, 'app.log');
const JWT_SECRET_PATH    = path.join(DATA_DIR, '.jwt_secret');
const LEGACY_USERS_PATH  = path.join(DATA_DIR, 'users.json');
const LEGACY_HISTORY_PATH = path.join(DATA_DIR, 'alert_history.json');
const UPLOAD_DIR         = path.join(DATA_DIR, 'uploads');
const TRAINING_DIR       = path.join(DATA_DIR, 'training_logs');
const PROFILES_DIR       = path.join(DATA_DIR, 'profiles');

// ─── Server ───────────────────────────────────────────────────────────────────
const PORT        = process.env.PORT || 3001;
const CORS_ORIGIN = process.env.CORS_ORIGIN || 'http://localhost:3000';

// ─── Tuning constants ─────────────────────────────────────────────────────────
const MAX_ROWS                  = 55000;
const STEP                      = 3;
const CHART_WINDOW              = 150;
const MAX_FAILURES              = 5;
const LOCKOUT_MS                = 15 * 60 * 1000;
const TOKEN_EXPIRY              = '8h';
const BCRYPT_ROUNDS             = 10;
const PROFILE_SAMPLE_SIZE       = 10000;
const PROFILE_BOOST             = 10;
const MAX_AUDIT_LIMIT           = 1000;
const MAX_LOG_LIMIT             = 1000;
const MAX_INVESTIGATION_ALERTS  = 500;
const TICK_INTERVAL_MS          = 3000;
const CPU_POLL_INTERVAL_MS      = 1000;

// ─── Defaults ─────────────────────────────────────────────────────────────────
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

module.exports = {
  PORT, CORS_ORIGIN,
  DATA_DIR, CSV_PATH, DB_PATH, THRESHOLDS_PATH, SOURCES_PATH, LOG_PATH,
  JWT_SECRET_PATH, LEGACY_USERS_PATH, LEGACY_HISTORY_PATH,
  UPLOAD_DIR, TRAINING_DIR, PROFILES_DIR,
  MAX_ROWS, STEP, CHART_WINDOW,
  MAX_FAILURES, LOCKOUT_MS, TOKEN_EXPIRY, BCRYPT_ROUNDS,
  PROFILE_SAMPLE_SIZE, PROFILE_BOOST,
  MAX_AUDIT_LIMIT, MAX_LOG_LIMIT, MAX_INVESTIGATION_ALERTS,
  TICK_INTERVAL_MS, CPU_POLL_INTERVAL_MS,
  DEFAULT_THRESHOLDS, DEFAULT_SOURCES,
};
