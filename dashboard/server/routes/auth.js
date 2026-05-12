'use strict';

const express = require('express');
const bcrypt  = require('bcryptjs');
const router  = express.Router();

const db = require('../db');
const { appLog }                                         = require('../utils/logger');
const { auditLog }                                       = require('../utils/auditLog');
const { signToken, requireAuth }                         = require('../middleware/auth');
const { checkLockout, recordFailure, clearFailures, getRemainingAttempts } = require('../middleware/rateLimit');
const { MAX_FAILURES }                                   = require('../config');

// POST /api/auth/login
router.post('/login', (req, res, next) => {
  try {
    const { username = '', password = '' } = req.body || {};
    if (!username || !password)
      return res.status(400).json({ error: 'Username and password are required' });

    const lockUntil = checkLockout(username);
    if (lockUntil) {
      const mins = Math.ceil((lockUntil - Date.now()) / 60000);
      return res.status(429).json({ error: `Account locked. Try again in ${mins} minute(s).` });
    }

    const user = db.prepare('SELECT * FROM users WHERE username = ? AND enabled = 1').get(username);
    if (!user || !bcrypt.compareSync(password, user.password)) {
      recordFailure(username);
      const remaining = getRemainingAttempts(username);
      const extra = remaining <= 2 ? ` ${remaining} attempt(s) before lockout.` : '';
      appLog('WARN', `Failed login for "${username}" (${remaining} remaining)`);
      return res.status(401).json({ error: `Invalid username or password.${extra}` });
    }

    clearFailures(username);
    db.prepare("UPDATE users SET last_login = datetime('now') WHERE username = ?").run(username);
    const token = signToken(user);
    appLog('INFO', `User "${username}" (${user.role}) logged in`);
    auditLog('AUTH', username, 'login', '', '', req.ip || '');

    res.json({ token, username: user.username, role: user.role });
  } catch (e) {
    appLog('WARN', `Login error: ${e.message}`);
    next(e);
  }
});

// POST /api/auth/logout
router.post('/logout', requireAuth, (req, res, next) => {
  try {
    appLog('INFO', `User "${req.user.username}" logged out`);
    auditLog('AUTH', req.user.username, 'logout', '', '', req.ip || '');
    res.json({ ok: true });
  } catch (e) {
    appLog('WARN', `Logout error: ${e.message}`);
    next(e);
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  res.json({ username: req.user.username, role: req.user.role });
});

module.exports = router;
