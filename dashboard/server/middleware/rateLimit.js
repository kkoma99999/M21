'use strict';

const { MAX_FAILURES, LOCKOUT_MS } = require('../config');

const loginAttempts = {};

function checkLockout(username) {
  const a = loginAttempts[username];
  if (!a?.until) return null;
  if (Date.now() < a.until) return a.until;
  delete loginAttempts[username];
  return null;
}

function recordFailure(username) {
  if (!loginAttempts[username]) loginAttempts[username] = { count: 0, until: null };
  loginAttempts[username].count++;
  if (loginAttempts[username].count >= MAX_FAILURES)
    loginAttempts[username].until = Date.now() + LOCKOUT_MS;
}

function clearFailures(username) {
  delete loginAttempts[username];
}

function getRemainingAttempts(username) {
  const a = loginAttempts[username];
  return MAX_FAILURES - (a?.count || 0);
}

module.exports = { checkLockout, recordFailure, clearFailures, getRemainingAttempts };
