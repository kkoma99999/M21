'use strict';

const express = require('express');
const router  = express.Router();

const db                            = require('../db');
const { appLog }                    = require('../utils/logger');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { MAX_AUDIT_LIMIT }           = require('../config');

// GET /api/audit
router.get('/', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const limit  = Math.min(parseInt(req.query.limit) || 200, MAX_AUDIT_LIMIT);
    const action = req.query.action || '';
    const actor  = req.query.actor  || '';

    let sql       = 'SELECT * FROM audit_log';
    const cond    = [];
    const args    = [];
    if (action) { cond.push('action = ?');      args.push(action); }
    if (actor)  { cond.push('actor LIKE ?');    args.push(`%${actor}%`); }
    if (cond.length) sql += ` WHERE ${cond.join(' AND ')}`;
    sql += ' ORDER BY id DESC LIMIT ?';
    args.push(limit);

    res.json(db.prepare(sql).all(...args));
  } catch (e) {
    appLog('WARN', `GET /audit error: ${e.message}`);
    next(e);
  }
});

module.exports = router;
