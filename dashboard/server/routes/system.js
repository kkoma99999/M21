'use strict';

const express = require('express');
const os      = require('os');
const router  = express.Router();

const { requireAuth } = require('../middleware/auth');
const { appLog }      = require('../utils/logger');

// GET /api/system/info
router.get('/info', requireAuth, (_req, res, next) => {
  try {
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
  } catch (e) {
    appLog('WARN', `GET /system/info error: ${e.message}`);
    next(e);
  }
});

module.exports = router;
