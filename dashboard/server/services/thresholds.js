'use strict';

const fs = require('fs');
const { THRESHOLDS_PATH, DEFAULT_THRESHOLDS } = require('../config');

function _load() {
  try { return { ...DEFAULT_THRESHOLDS, ...JSON.parse(fs.readFileSync(THRESHOLDS_PATH, 'utf8')) }; }
  catch { return { ...DEFAULT_THRESHOLDS }; }
}

let current = _load();

function getThresholds() { return current; }

function setThresholds(next) {
  fs.writeFileSync(THRESHOLDS_PATH, JSON.stringify(next, null, 2));
  current = next;
}

module.exports = { getThresholds, setThresholds };
