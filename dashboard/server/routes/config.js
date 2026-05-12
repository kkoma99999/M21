'use strict';

const express = require('express');
const router  = express.Router();

const db                            = require('../db');
const { appLog }                    = require('../utils/logger');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { getThresholds, setThresholds } = require('../services/thresholds');
const { DEFAULT_SOURCES }           = require('../config');

// GET /api/config/thresholds
router.get('/thresholds', requireAuth, requireAdmin, (_req, res) => {
  res.json(getThresholds());
});

// PUT /api/config/thresholds
router.put('/thresholds', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const {
      normal_max, yellow_max, red_max, max_recent_alerts,
      ml_weight, temporal_weight, location_weight, if_weight, ae_weight, rf_weight,
    } = req.body;

    if (!(normal_max > 0 && normal_max < yellow_max && yellow_max < red_max && red_max < 1))
      return res.status(400).json({ error: 'Must satisfy: 0 < normal < yellow < red < 1' });

    const next = {
      normal_max, yellow_max, red_max,
      max_recent_alerts: max_recent_alerts ?? 12,
      ml_weight:         ml_weight         ?? 0.50,
      temporal_weight:   temporal_weight   ?? 0.25,
      location_weight:   location_weight   ?? 0.25,
      if_weight:         if_weight         ?? 0.20,
      ae_weight:         ae_weight         ?? 0.20,
      rf_weight:         rf_weight         ?? 0.60,
    };
    setThresholds(next);
    appLog('INFO', `Thresholds saved by "${req.user.username}"`);
    res.json({ ok: true, thresholds: next });
  } catch (e) {
    appLog('WARN', `PUT /config/thresholds error: ${e.message}`);
    next(e);
  }
});

// GET /api/config/sources
router.get('/sources', requireAuth, requireAdmin, (_req, res, next) => {
  try {
    const rows   = db.prepare('SELECT name, config FROM log_sources').all();
    const result = { ...DEFAULT_SOURCES };
    for (const row of rows) {
      try { result[row.name] = JSON.parse(row.config); }
      catch (pe) { appLog('WARN', `Failed to parse log_sources config for "${row.name}": ${pe.message}`); }
    }
    res.json(result);
  } catch (e) {
    appLog('WARN', `GET /config/sources error: ${e.message}`);
    next(e);
  }
});

// PUT /api/config/sources
router.put('/sources', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const upsert = db.prepare('INSERT OR REPLACE INTO log_sources (name, config) VALUES (?, ?)');
    const tx = db.transaction(() => {
      for (const [name, config] of Object.entries(req.body)) {
        upsert.run(name, JSON.stringify(config));
      }
    });
    tx();
    appLog('INFO', `Log sources updated by "${req.user.username}"`);
    res.json({ ok: true });
  } catch (e) {
    appLog('WARN', `PUT /config/sources error: ${e.message}`);
    next(e);
  }
});

module.exports = router;
