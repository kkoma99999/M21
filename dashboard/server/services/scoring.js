'use strict';

const { getThresholds } = require('./thresholds');

const VALID_SEV = new Set(['NORMAL', 'YELLOW', 'RED', 'CRITICAL']);

// Maps raw severity labels from the CSV to our 4-tier system
function normSev(raw, risk) {
  if (raw) {
    const s = String(raw).toUpperCase().trim();
    const alias = { LOW: 'YELLOW', MEDIUM: 'YELLOW', HIGH: 'RED', BENIGN: 'NORMAL' };
    const out = alias[s] ?? s;
    if (VALID_SEV.has(out)) return out;
  }
  const t     = getThresholds();
  const score = parseFloat(risk) || 0;
  if (score >= t.red_max)    return 'CRITICAL';
  if (score >= t.yellow_max) return 'RED';
  if (score >= t.normal_max) return 'YELLOW';
  return 'NORMAL';
}

// Combines IF + AE + RF sub-scores into one ML composite, then blends
// with temporal and location signals to produce the unified risk score (0–1)
function calcScore(r, weights) {
  const {
    if_weight = 0.20, ae_weight = 0.20, rf_weight = 0.60,
    ml_weight = 0.50, temporal_weight = 0.25, location_weight = 0.25,
  } = weights ?? getThresholds();

  const ifS = r._if ?? 0, aeS = r._ae ?? 0, rfS = r._rf ?? 0;
  const tmpS = r._tmp ?? 0, locS = r._loc ?? 0;

  // Fall back to the raw CSV score when no ML sub-scores exist
  if (ifS === 0 && aeS === 0 && rfS === 0) return r._rawUnified ?? 0;

  const ml = if_weight * ifS + ae_weight * aeS + rf_weight * rfS;
  return Math.min(1, Math.max(0, ml_weight * ml + temporal_weight * tmpS + location_weight * locS));
}

// Returns only the ML composite (IF + AE + RF), used in the detail panel breakdown
function calcMlScore(r, weights) {
  const { if_weight = 0.20, ae_weight = 0.20, rf_weight = 0.60 } = weights ?? getThresholds();
  return if_weight * (r._if || 0) + ae_weight * (r._ae || 0) + rf_weight * (r._rf || 0);
}

// Produces a human-readable explanation string shown in the Investigation detail panel
function buildExplanation(r, weights) {
  const score = r._score || r._rawUnified || 0;
  const parts = [];

  const {
    if_weight = 0.20, ae_weight = 0.20, rf_weight = 0.60,
    ml_weight = 0.50, temporal_weight = 0.25, location_weight = 0.25,
  } = weights ?? getThresholds();

  const mlScore   = if_weight * (r._if || 0) + ae_weight * (r._ae || 0) + rf_weight * (r._rf || 0);
  const mlContrib = ml_weight * mlScore;
  if (mlContrib > 0.15) parts.push(`ML anomaly (${mlScore.toFixed(2)})`);

  const tmpContrib = temporal_weight * (r._tmp || 0);
  const hour       = parseInt(r.HOUR);
  if (tmpContrib > 0.10 && !isNaN(hour)) {
    parts.push(`unusual time pattern (${String(hour).padStart(2, '0')}:00)`);
  }

  const locContrib = location_weight * (r._loc || 0);
  if (locContrib > 0.08 && r.SRC_COUNTRY) {
    if (r.IS_UNUSUAL_COUNTRY === '1' || r.IS_UNUSUAL_COUNTRY === 1) {
      parts.push(`unusual origin country (${r.SRC_COUNTRY})`);
    } else {
      parts.push(`location deviation (${r.SRC_COUNTRY})`);
    }
  }

  if (!parts.length) {
    if (score > 0.3) parts.push(`elevated risk score (${score.toFixed(2)})`);
    else return 'Normal traffic — no anomaly detected';
  }

  return `Score ${score.toFixed(3)}: ${parts.join(' | ')}`;
}

module.exports = { normSev, calcScore, calcMlScore, buildExplanation };
