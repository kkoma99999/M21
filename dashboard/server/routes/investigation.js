'use strict';

const express = require('express');
const router  = express.Router();

const db                    = require('../db');
const { appLog }            = require('../utils/logger');
const { auditLog }          = require('../utils/auditLog');
const { requireAuth }       = require('../middleware/auth');
const { getCsvData }                                   = require('../services/csv');
const { normSev, calcScore, calcMlScore, buildExplanation } = require('../services/scoring');
const { getThresholds }     = require('../services/thresholds');
const { getHead, isStreaming } = require('../services/streaming');
const { MAX_INVESTIGATION_ALERTS, PROFILE_BOOST } = require('../config');

// GET /api/investigation
router.get('/investigation', requireAuth, (_req, res, next) => {
  try {
    if (!isStreaming() || getHead() === 0) return res.json([]);

    const csvData = getCsvData();
    const head    = getHead();
    const seen    = csvData.slice(0, head);

    const nonNormal = seen.filter(r => r.Severity !== 'NORMAL');
    const sorted    = [...nonNormal].sort((a, b) => {
      const ta = new Date(a.Timestamp).getTime();
      const tb = new Date(b.Timestamp).getTime();
      return (isNaN(ta) ? 0 : ta) - (isNaN(tb) ? 0 : tb);
    });

    const { if_weight = 0.20, ae_weight = 0.20, rf_weight = 0.60 } = getThresholds();

    const approvedSet = new Set(
      db.prepare('SELECT ip, hour, day_of_week, country FROM approved_behaviors').all()
        .map(a => `${a.ip}:${a.hour ?? 'null'}:${a.day_of_week ?? 'null'}:${a.country}`)
    );

    const statusMap = Object.fromEntries(
      db.prepare(`
        SELECT alert_id, status, notes, actor, created_at
        FROM audit_log
        WHERE id IN (
          SELECT MAX(id) FROM audit_log
          WHERE alert_id LIKE 'ALT-%'
          GROUP BY alert_id
        )
      `).all().map(a => [a.alert_id, a])
    );

    res.json(
      sorted.slice(0, MAX_INVESTIGATION_ALERTS).map((r, i) => {
        const id       = `ALT-${String(i + 1).padStart(4, '0')}`;
        const score    = calcScore(r);
        const ifS        = r._if || 0, aeS = r._ae || 0, rfS = r._rf || 0;
        const mlSubScore = calcMlScore(r, { if_weight, ae_weight, rf_weight });
        const saved    = statusMap[id];
        const rowHour  = r.HOUR != null ? parseInt(r.HOUR) : null;
        const rowDow   = r.DAY_OF_WEEK != null ? parseInt(r.DAY_OF_WEEK) : null;
        const rowCty   = r.SRC_COUNTRY || '';
        const approvedAsNormal = approvedSet.has(
          `${r.Source_IP || ''}:${rowHour ?? 'null'}:${rowDow ?? 'null'}:${rowCty}`
        );
        return {
          alertId:       id,
          timestamp:     r.Timestamp,
          attackType:    r.Attack_Type,
          sourceIP:      r.Source_IP,
          destIP:        r.Destination_IP,
          sourcePort:    r.L4_SRC_PORT || '',
          destPort:      r.L4_DST_PORT || '',
          protocol:      r.PROTOCOL    || '',
          country:       rowCty,
          hour:          rowHour ?? '',
          dayOfWeek:     rowDow  ?? '',
          severity:      normSev(null, score),
          riskScore:     Math.round(score   * 1000) / 1000,
          ifScore:       Math.round(ifS     * 1000) / 1000,
          aeScore:       Math.round(aeS     * 1000) / 1000,
          rfScore:       Math.round(rfS     * 1000) / 1000,
          mlScore:       Math.round(mlSubScore * 1000) / 1000,
          temporalScore: Math.round((r._tmp || 0) * 1000) / 1000,
          locationScore: Math.round((r._loc || 0) * 1000) / 1000,
          explanation:   buildExplanation(r),
          approvedAsNormal,
          status:    saved?.status    || 'Open',
          notes:     saved?.notes     || '',
          updatedBy: saved?.actor     || '',
          updatedAt: saved?.created_at || '',
        };
      })
    );
  } catch (e) {
    appLog('WARN', `GET /investigation error: ${e.message}`);
    next(e);
  }
});

// PUT /api/investigation/:id
router.put('/investigation/:id', requireAuth, (req, res, next) => {
  try {
    const alertId = req.params.id;
    const { status, notes } = req.body;
    auditLog(alertId, req.user.username, 'investigation_update', status || '', notes || '');
    appLog('INFO', `Alert "${alertId}" updated to "${status}" by "${req.user.username}"`);
    res.json({ success: true });
  } catch (e) {
    appLog('WARN', `PUT /investigation/:id error: ${e.message}`);
    next(e);
  }
});

// POST /api/investigation/:id/approve  (UFR8)
router.post('/investigation/:id/approve', requireAuth, (req, res, next) => {
  try {
    const alertId = req.params.id;
    const ip  = req.body.ip  || '';
    const hr  = req.body.hour       != null ? parseInt(req.body.hour)       : null;
    const dow = req.body.dayOfWeek  != null ? parseInt(req.body.dayOfWeek)  : null;
    const cty = req.body.country    || '';

    if (!ip) return res.status(400).json({ error: 'ip is required' });

    db.prepare(
      'INSERT INTO approved_behaviors (ip, hour, day_of_week, country, alert_id, approved_by) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(ip, hr, dow, cty, alertId, req.user.username);

    if (Number.isFinite(hr) && hr >= 0 && hr <= 23 &&
        Number.isFinite(dow) && dow >= 0 && dow <= 6 && cty) {
      db.prepare(`
        INSERT INTO user_profiles (ip, hour, day_of_week, country, count)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(ip, hour, day_of_week, country)
        DO UPDATE SET count = count + ?
      `).run(ip, hr, dow, cty, PROFILE_BOOST, PROFILE_BOOST);
    }

    auditLog(alertId, req.user.username, 'approve_normal', '', `Approved ${ip} at ${hr}:00 from ${cty} as normal behavior`, req.ip || '');
    appLog('INFO', `Behavior for "${ip}" (${cty}, hour=${hr}) approved as normal by "${req.user.username}"`);
    res.json({ success: true, ip, hour: hr, country: cty });
  } catch (e) {
    appLog('WARN', `POST /investigation/:id/approve error: ${e.message}`);
    next(e);
  }
});

// GET /api/approved/:ip
router.get('/approved/:ip', requireAuth, (req, res, next) => {
  try {
    const rows = db.prepare(
      'SELECT * FROM approved_behaviors WHERE ip = ? ORDER BY created_at DESC'
    ).all(req.params.ip);
    res.json(rows);
  } catch (e) {
    appLog('WARN', `GET /approved/:ip error: ${e.message}`);
    next(e);
  }
});

module.exports = router;
