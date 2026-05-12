'use strict';

const db = require('../db');

/**
 * Insert a row into audit_log.
 *
 * @param {string} alertId
 * @param {string} actor
 * @param {string} action
 * @param {string} [status='']
 * @param {string} [notes='']
 * @param {string} [ip='']
 */
function auditLog(alertId, actor, action, status = '', notes = '', ip = '') {
  db.prepare(
    'INSERT INTO audit_log (alert_id, actor, action, status, notes, ip_address) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(alertId, actor, action, status, notes, ip);
}

module.exports = { auditLog };
