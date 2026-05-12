'use strict';

const { STEP, CHART_WINDOW } = require('../config');

let head      = 0;
let streaming = false;

function getHead()      { return head; }
function isStreaming()  { return streaming; }

function startStreaming(csvLength) {
  if (!streaming) {
    streaming = true;
    head      = Math.min(CHART_WINDOW, csvLength);
  }
}

function stopStreaming() {
  streaming = false;
  head      = 0;
}

function tick(csvLength) {
  if (!streaming || !csvLength) return;
  head = (head + STEP) % csvLength;
  if (head === 0) head = Math.min(STEP, csvLength);
}

module.exports = { getHead, isStreaming, startStreaming, stopStreaming, tick };
