'use strict';

const fs   = require('fs');
const path = require('path');

/**
 * Return a sorted list of CSV files in `dir`.
 * @param {string} dir  Absolute path to the directory
 * @returns {{ name: string, size: number, uploadedAt: string }[]}
 */
function listUploads(dir) {
  return fs.readdirSync(dir)
    .filter(n => n.endsWith('.csv'))
    .map(name => {
      const s = fs.statSync(path.join(dir, name));
      return { name, size: s.size, uploadedAt: s.mtime.toISOString() };
    })
    .sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
}

module.exports = { listUploads };
