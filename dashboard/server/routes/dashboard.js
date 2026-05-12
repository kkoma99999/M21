'use strict';

const express = require('express');
const os      = require('os');
const router  = express.Router();

const { appLog }      = require('../utils/logger');
const { requireAuth } = require('../middleware/auth');
const { getCsvData }                     = require('../services/csv');
const { normSev, calcScore }             = require('../services/scoring');
const { getThresholds }                  = require('../services/thresholds');
const { getHead, isStreaming, startStreaming, stopStreaming } = require('../services/streaming');
const { CHART_WINDOW, CPU_POLL_INTERVAL_MS } = require('../config');

// ─── CPU polling ──────────────────────────────────────────────────────────────
let prevCpu = os.cpus();
let cpuPct  = 0;

const sumTimes = t => Object.values(t).reduce((a, b) => a + b, 0);

setInterval(() => {
  const curr = os.cpus();
  let idle = 0, total = 0;
  for (let i = 0; i < curr.length; i++) {
    const c = curr[i].times, p = prevCpu[i].times;
    idle  += c.idle - p.idle;
    total += sumTimes(c) - sumTimes(p);
  }
  prevCpu = curr;
  cpuPct  = total ? Math.round((1 - idle / total) * 100) : 0;
}, CPU_POLL_INTERVAL_MS);

// POST /api/start
router.post('/start', requireAuth, (req, res, next) => {
  try {
    startStreaming(getCsvData().length);
    appLog('INFO', `Streaming started by "${req.user.username}"`);
    res.json({ ok: true });
  } catch (e) {
    appLog('WARN', `POST /start error: ${e.message}`);
    next(e);
  }
});

// POST /api/stop
router.post('/stop', requireAuth, (req, res, next) => {
  try {
    stopStreaming();
    appLog('INFO', `Streaming stopped by "${req.user.username}"`);
    res.json({ ok: true });
  } catch (e) {
    appLog('WARN', `POST /stop error: ${e.message}`);
    next(e);
  }
});

// GET /api/dashboard
router.get('/dashboard', requireAuth, (_req, res, next) => {
  try {
    const csvData   = getCsvData();
    const streaming = isStreaming();
    const head      = getHead();
    const ramPct    = Math.round((1 - os.freemem() / os.totalmem()) * 100);

    if (!streaming || !csvData.length || head === 0) {
      return res.json({
        streaming: false,
        metrics: { packetsPerSec: 0, attackCount: 0, criticalCount: 0, riskVal: 0, cpu: cpuPct, ram: ramPct },
        traffic: [], threats: [], severity: [], alerts: [],
        progress: { seen: 0, total: csvData.length },
      });
    }

    const h         = head;
    const seen      = csvData.slice(0, h);
    const chartRows = seen.slice(-CHART_WINDOW);
    const last20    = seen.slice(-20);

    const sev        = { NORMAL: 0, YELLOW: 0, RED: 0, CRITICAL: 0 };
    const typeCounts = {};
    seen.forEach(r => {
      const sv = r.Severity; // pre-computed at load time
      if (sev[sv] !== undefined) sev[sv]++;
      if (sv !== 'NORMAL') {
        const t = r.Attack_Type || 'Unknown';
        typeCounts[t] = (typeCounts[t] || 0) + 1;
      }
    });
    const totalThreats = sev.YELLOW + sev.RED + sev.CRITICAL;

    const sorted7 = Object.entries(typeCounts).sort((a, b) => b[1] - a[1]);
    const top7    = sorted7.slice(0, 7).map(([name, value]) => ({ name, value }));
    const other   = sorted7.slice(7).reduce((s, [, v]) => s + v, 0);
    if (other > 0) top7.push({ name: 'Other', value: other });

    const avgPkts = last20.length ? last20.reduce((s, r) => s + r.Packets_per_sec, 0) / last20.length : 0;
    const avgRisk = last20.length ? last20.reduce((s, r) => s + r._score, 0) / last20.length : 0;

    const thresholds = getThresholds();
    const maxAlerts  = thresholds.max_recent_alerts || 12;

    // Deduplicate: filter using pre-computed Severity, then map once
    const alerts = chartRows
      .filter(r => r.Severity !== 'NORMAL')
      .slice(-maxAlerts).reverse()
      .map(r => ({
        timestamp:  r.Timestamp,
        attackType: r.Attack_Type,
        sourceIP:   r.Source_IP,
        destIP:     r.Destination_IP,
        sourcePort: r.L4_SRC_PORT || '',
        destPort:   r.L4_DST_PORT || '',
        severity:   r.Severity,
        riskScore:  Math.round(r._score * 1000) / 1000,
        explanation: r.Explanation,
      }));

    res.json({
      streaming: true,
      metrics: {
        packetsPerSec: Math.round(avgPkts * 100) / 100,
        attackCount:   totalThreats,
        criticalCount: sev.CRITICAL,
        riskVal:       Math.round(avgRisk * 1000) / 1000,
        cpu:           cpuPct,
        ram:           ramPct,
      },
      traffic:   chartRows.map(r => ({ timestamp: r.Timestamp, packets: r.Packets_per_sec })),
      threats:   top7,
      severity:  ['NORMAL', 'YELLOW', 'RED', 'CRITICAL'].map(name => ({ name, value: sev[name] })),
      alerts,
      progress:  { seen: h, total: csvData.length },
    });
  } catch (e) {
    appLog('WARN', `GET /dashboard error: ${e.message}`);
    next(e);
  }
});

module.exports = router;
