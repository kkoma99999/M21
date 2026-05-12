'use strict';

const express = require('express');
const path    = require('path');
const fs      = require('fs');
const router  = express.Router();

const db                            = require('../db');
const { appLog }                    = require('../utils/logger');
const { listUploads }               = require('../utils/listUploads');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const upload                        = require('../middleware/upload');
const { getCsvData }         = require('../services/csv');
const { normSev, calcScore } = require('../services/scoring');
const { PROFILES_DIR }              = require('../config');

// GET /api/profiles/summary
router.get('/summary', requireAuth, (_req, res, next) => {
  try {
    const topIPs = db.prepare(`
      SELECT ip, SUM(count) as total FROM user_profiles
      GROUP BY ip ORDER BY total DESC LIMIT 20
    `).all();
    res.json(topIPs.map(row => ({ ip: row.ip, sessions: row.total })));
  } catch (e) {
    appLog('WARN', `GET /profiles/summary error: ${e.message}`);
    next(e);
  }
});

// GET /api/profiles/ip/:ip
router.get('/ip/:ip', requireAuth, (req, res, next) => {
  try {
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

    const hourlyByDay = {};
    for (const row of hourlyByDayRaw) {
      if (!hourlyByDay[row.day_of_week]) hourlyByDay[row.day_of_week] = {};
      hourlyByDay[row.day_of_week][row.hour] = row.total;
    }

    const approvedBehaviors = db.prepare(
      'SELECT hour, day_of_week, country, approved_by, created_at FROM approved_behaviors WHERE ip = ? ORDER BY created_at DESC LIMIT 20'
    ).all(ip);

    const csvData = getCsvData();
    const recentAlerts = csvData
      .filter(r => (r.Source_IP || r.IPV4_SRC_ADDR) === ip && r.Severity !== 'NORMAL')
      .slice(0, 10)
      .map(r => ({
        timestamp:  r.Timestamp,
        attackType: r.Attack_Type,
        severity:   r.Severity,
        riskScore:  Math.round(r._score * 1000) / 1000,
        country:    r.SRC_COUNTRY || '',
        hour:       r.HOUR,
        explanation: r.Explanation,
      }));

    const totalSessions = hourly.reduce((s, h) => s + h.total, 0);

    res.json({
      ip,
      hourly:    hourly.map(h => ({ hour: h.hour, count: h.total })),
      daily:     daily.map(d => ({ day: d.day_of_week, count: d.total })),
      countries: countries.map(c => ({ country: c.country, count: c.total })),
      topPorts:  ports,
      hourlyByDay,
      recentAlerts,
      approvedBehaviors,
      summary: {
        totalSessions,
        primaryCountry: countries[0]?.country || 'Unknown',
        uniqueCountries: countries.length,
      },
    });
  } catch (e) {
    appLog('WARN', `GET /profiles/ip/:ip error: ${e.message}`);
    next(e);
  }
});

// GET /api/profiles/uploads
router.get('/uploads', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const type = req.query.type === 'location' ? 'location' : 'temporal';
    res.json(listUploads(path.join(PROFILES_DIR, type)));
  } catch (e) {
    appLog('WARN', `GET /profiles/uploads error: ${e.message}`);
    next(e);
  }
});

// POST /api/profiles/upload/:type
router.post('/upload/:type', requireAuth, requireAdmin, upload.single('file'), (req, res, next) => {
  try {
    const type = req.params.type === 'location' ? 'location' : 'temporal';
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const safeName = path.basename(req.file.originalname);
    const dest     = path.join(PROFILES_DIR, type, safeName);
    fs.renameSync(req.file.path, dest);
    appLog('INFO', `${type} profile "${safeName}" uploaded by "${req.user.username}"`);
    res.json({ ok: true, name: safeName });
  } catch (e) {
    appLog('WARN', `POST /profiles/upload/:type error: ${e.message}`);
    next(e);
  }
});

// DELETE /api/profiles/uploads/:type/:name
router.delete('/uploads/:type/:name', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const type   = req.params.type === 'location' ? 'location' : 'temporal';
    const target = path.join(PROFILES_DIR, type, path.basename(req.params.name));
    if (fs.existsSync(target)) fs.unlinkSync(target);
    res.json({ ok: true });
  } catch (e) {
    appLog('WARN', `DELETE /profiles/uploads/:type/:name error: ${e.message}`);
    next(e);
  }
});

module.exports = router;
