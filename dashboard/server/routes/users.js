'use strict';

const express = require('express');
const bcrypt  = require('bcryptjs');
const router  = express.Router();

const db                         = require('../db');
const { appLog }                 = require('../utils/logger');
const { auditLog }               = require('../utils/auditLog');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { BCRYPT_ROUNDS }          = require('../config');

// GET /api/users
router.get('/', requireAuth, requireAdmin, (_req, res, next) => {
  try {
    const rows = db.prepare(
      'SELECT id, username, role, email, enabled, created_at, last_login FROM users ORDER BY id'
    ).all();
    res.json(rows);
  } catch (e) {
    appLog('WARN', `GET /users error: ${e.message}`);
    next(e);
  }
});

// POST /api/users
router.post('/', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const { username, password, role = 'analyst', email = '' } = req.body || {};
    if (!username || !password) return res.status(400).json({ error: 'username and password required' });
    if (!['admin', 'analyst'].includes(role)) return res.status(400).json({ error: 'role must be admin or analyst' });
    if (password.length < 8) return res.status(400).json({ error: 'password must be at least 8 characters' });

    const hash = bcrypt.hashSync(password, BCRYPT_ROUNDS);
    try {
      const result = db.prepare(
        'INSERT INTO users (username, password, role, email) VALUES (?, ?, ?, ?)'
      ).run(username, hash, role, email);
      appLog('INFO', `User "${username}" (${role}) created by "${req.user.username}"`);
      auditLog('USER_MGMT', req.user.username, 'create_user', '', `Created user "${username}" with role "${role}"`);
      res.json({ ok: true, id: result.lastInsertRowid });
    } catch (inner) {
      if (inner.message.includes('UNIQUE')) return res.status(409).json({ error: 'Username already exists' });
      appLog('WARN', `POST /users DB error: ${inner.message}`);
      throw inner;
    }
  } catch (e) {
    appLog('WARN', `POST /users error: ${e.message}`);
    next(e);
  }
});

// PUT /api/users/:username
router.put('/:username', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const target = req.params.username;
    if (target === 'admin' && req.body.role && req.body.role !== 'admin')
      return res.status(400).json({ error: 'Cannot demote the admin account' });

    const updates = [], params = [];
    const set = (col, val) => { updates.push(`${col} = ?`); params.push(val); };

    if (req.body.role    !== undefined) set('role',    req.body.role);
    if (req.body.email   !== undefined) set('email',   req.body.email);
    if (req.body.enabled !== undefined) set('enabled', req.body.enabled ? 1 : 0);
    if (req.body.password) {
      if (req.body.password.length < 8) return res.status(400).json({ error: 'password must be at least 8 characters' });
      set('password', bcrypt.hashSync(req.body.password, BCRYPT_ROUNDS));
    }

    if (!updates.length) return res.status(400).json({ error: 'Nothing to update' });
    params.push(target);
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE username = ?`).run(...params);
    appLog('INFO', `User "${target}" updated by "${req.user.username}"`);
    auditLog('USER_MGMT', req.user.username, 'update_user', '', `Updated user "${target}": ${updates.join(', ')}`);
    res.json({ ok: true });
  } catch (e) {
    appLog('WARN', `PUT /users/:username error: ${e.message}`);
    next(e);
  }
});

// DELETE /api/users/:username
router.delete('/:username', requireAuth, requireAdmin, (req, res, next) => {
  try {
    const target = req.params.username;
    if (target === req.user.username) return res.status(400).json({ error: 'Cannot delete your own account' });
    if (target === 'admin')           return res.status(400).json({ error: 'Cannot delete the admin account' });

    const result = db.prepare('DELETE FROM users WHERE username = ?').run(target);
    if (result.changes === 0) return res.status(404).json({ error: 'User not found' });

    appLog('INFO', `User "${target}" deleted by "${req.user.username}"`);
    auditLog('USER_MGMT', req.user.username, 'delete_user', '', `Deleted user "${target}"`);
    res.json({ ok: true });
  } catch (e) {
    appLog('WARN', `DELETE /users/:username error: ${e.message}`);
    next(e);
  }
});

module.exports = router;
