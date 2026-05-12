'use strict';

const fs            = require('fs');
const { parse }     = require('csv-parse');
const { CSV_PATH, MAX_ROWS } = require('../config');
const { getThresholds }      = require('./thresholds');
const { calcScore, buildExplanation } = require('./scoring');
const { buildProfiles }      = require('./profileBuilder');
const { appLog }             = require('../utils/logger');

// Maps common variant column names from different CSV exports to our standard names
const COL_MAP = {
  timestamp: 'Timestamp', time: 'Timestamp', datetime: 'Timestamp',
  packets_per_sec: 'Packets_per_sec', 'packets/sec': 'Packets_per_sec',
  attack_type: 'Attack_Type', attack: 'Attack_Type',
  source_ip: 'Source_IP', ipv4_src_addr: 'Source_IP',
  destination_ip: 'Destination_IP', ipv4_dst_addr: 'Destination_IP',
  severity: 'Severity',
  explanation: 'Explanation',
  unified_risk_score: 'UNIFIED_RISK_SCORE', risk_score: 'UNIFIED_RISK_SCORE',
};

// Renames raw CSV columns to standard names, computes derived fields,
// and calculates risk scores for every row
function preprocess(rows) {
  if (!rows.length) return rows;

  const renames = {};
  for (const key of Object.keys(rows[0])) {
    const mapped = COL_MAP[key.trim().toLowerCase()];
    if (mapped && mapped !== key) renames[key] = mapped;
  }

  const t = getThresholds(); // read once for the whole batch

  return rows.map(raw => {
    const r = {};
    for (const [k, v] of Object.entries(raw)) r[renames[k] || k] = v;

    // Derive packets/sec from raw flow fields if the column is missing
    if (!r.Packets_per_sec || r.Packets_per_sec === '') {
      const inP   = parseFloat(r.IN_PKTS)  || 0;
      const outP  = parseFloat(r.OUT_PKTS) || 0;
      const durMs = parseFloat(r.FLOW_DURATION_MILLISECONDS) || 1000;
      r.Packets_per_sec = (inP + outP) / Math.max(durMs / 1000, 0.001);
    } else {
      r.Packets_per_sec = parseFloat(r.Packets_per_sec) || 0;
    }

    r._if         = parseFloat(r.IF_SCORE)           || 0;
    r._ae         = parseFloat(r.AE_SCORE)           || 0;
    r._rf         = parseFloat(r.RF_SCORE)           || 0;
    r._tmp        = parseFloat(r.TEMPORAL_SCORE)     || 0;
    r._loc        = parseFloat(r.LOCATION_SCORE)     || 0;
    r._rawUnified = parseFloat(r.UNIFIED_RISK_SCORE) || 0;
    r._score      = calcScore(r, t);
    r.Severity    = r._score >= t.red_max    ? 'CRITICAL'
                  : r._score >= t.yellow_max ? 'RED'
                  : r._score >= t.normal_max ? 'YELLOW'
                  : 'NORMAL';
    r.Attack_Type = (!r.Attack_Type || r.Attack_Type === 'Benign') ? 'Normal' : r.Attack_Type;

    if (!r.Explanation || r.Explanation === 'No explanation provided.' || r.Explanation === 'Normal traffic') {
      r.Explanation = buildExplanation(r, t);
    }

    return r;
  });
}

let csvData = [];

function getCsvData() { return csvData; }

// Streams the CSV file, preprocesses all rows, sorts by timestamp, then
// hands off to profileBuilder to populate the behaviour baseline tables
function loadCSV() {
  return new Promise((resolve, reject) => {
    appLog('INFO', `Loading CSV (first ${MAX_ROWS} rows)…`);
    const raw = [];
    fs.createReadStream(CSV_PATH)
      .pipe(parse({ columns: true, skip_empty_lines: true, relax_quotes: true, to: MAX_ROWS }))
      .on('data', row => raw.push(row))
      .on('end', () => {
        const processed = preprocess(raw);
        processed.sort((a, b) => {
          const ta = new Date(a.Timestamp).getTime();
          const tb = new Date(b.Timestamp).getTime();
          return (isNaN(ta) ? 0 : ta) - (isNaN(tb) ? 0 : tb);
        });
        csvData = processed;
        const threats = csvData.filter(r => r.Severity !== 'NORMAL').length;
        appLog('INFO', `CSV loaded: ${csvData.length} rows (${threats} threats)`);
        buildProfiles(csvData);
        resolve();
      })
      .on('error', reject);
  });
}

module.exports = { getCsvData, loadCSV };
