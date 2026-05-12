'use strict';

const fs = require('fs');
const { LOG_PATH } = require('../config');

function appLog(level, message) {
  const line = `${new Date().toISOString()} [${level.padEnd(5)}] ${message}\n`;
  try { fs.appendFileSync(LOG_PATH, line); } catch { }
  process.stdout.write(line);
}

module.exports = { appLog };
