'use strict';

const express = require('express');
const fs      = require('fs');
const router  = express.Router();

const { LOG_PATH, MAX_LOG_LIMIT }   = require('../config');
const { appLog }                    = require('../utils/logger');
const { requireAuth, requireAdmin } = require('../middleware/auth');

// GET /api/logs
router.get('/', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const limit  = Math.min(parseInt(req.query.limit) || 200, MAX_LOG_LIMIT);
    const level  = (req.query.level  || 'all').toUpperCase();
    const search = (req.query.search || '').toLowerCase();

    const raw   = fs.existsSync(LOG_PATH) ? fs.readFileSync(LOG_PATH, 'utf8') : '';
    let lines   = raw.split('\n').filter(Boolean).reverse();
    if (level !== 'ALL') lines = lines.filter(l => l.includes(`[${level}`));
    if (search)          lines = lines.filter(l => l.toLowerCase().includes(search));

    const entries = lines.slice(0, limit).map(line => {
      const m = line.match(/^(\S+) \[(\w+)\s*\] (.+)$/);
      return m
        ? { timestamp: m[1], level: m[2].trim(), message: m[3] }
        : { timestamp: '', level: 'INFO', message: line };
    });
    res.json(entries);
  } catch (e) {
    appLog('WARN', `GET /logs error: ${e.message}`);
    next(e);
  }
});

// DELETE /api/logs
router.delete('/', requireAuth, requireAdmin, (req, res, next) => {
  try {
    fs.writeFileSync(LOG_PATH, '');
    appLog('INFO', `Logs cleared by "${req.user.username}"`);
    res.json({ ok: true });
  } catch (e) {
    appLog('WARN', `DELETE /logs error: ${e.message}`);
    next(e);
  }
});

module.exports = router;
