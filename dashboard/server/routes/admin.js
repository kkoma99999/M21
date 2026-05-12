'use strict';

const express = require('express');
const path    = require('path');
const fs      = require('fs');
const router  = express.Router();

const { appLog }                    = require('../utils/logger');
const { listUploads }               = require('../utils/listUploads');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const upload                        = require('../middleware/upload');
const { TRAINING_DIR }              = require('../config');

// GET /api/admin/training-logs
router.get('/training-logs', requireAuth, requireAdmin, (_req, res, next) => {
  try {
    res.json(listUploads(TRAINING_DIR));
  } catch (e) {
    appLog('WARN', `GET /admin/training-logs error: ${e.message}`);
    next(e);
  }
});

// POST /api/admin/training-logs
router.post('/training-logs', requireAuth, requireAdmin, upload.single('file'), (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const safeName = path.basename(req.file.originalname);
    const dest     = path.join(TRAINING_DIR, safeName);
    fs.renameSync(req.file.path, dest);
    appLog('INFO', `Training log "${safeName}" uploaded by "${req.user.username}"`);
    res.json({ ok: true, name: safeName });
  } catch (e) {
    appLog('WARN', `POST /admin/training-logs error: ${e.message}`);
    next(e);
  }
});

// DELETE /api/admin/training-logs/:name
router.delete('/training-logs/:name', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const target = path.join(TRAINING_DIR, path.basename(req.params.name));
    if (fs.existsSync(target)) fs.unlinkSync(target);
    res.json({ ok: true });
  } catch (e) {
    appLog('WARN', `DELETE /admin/training-logs/:name error: ${e.message}`);
    next(e);
  }
});

module.exports = router;
