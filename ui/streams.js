// Live view, PMD part: starts ECG and accelerometer once the strap reports skin
// contact, draws the ECG trace, and shows the M2 gate numbers per stream.
//
// Contract: wires DOM elements by id (in the "live" view of index.html).
// live.js calls attach(link) after connect, contact(value) with each Heart Rate
// notification's skin-contact field (true, false or null), frame(bytes, at) with
// each PMD data notification, and detach() when the link drops. Streams start
// once per connection, at the first contact that is true or not reported.
// "contact lost" is logged each time contact goes from true to false.
// "Save raw frames" downloads every frame kept so far (up to CAPTURE_LIMIT) as
// JSON { savedAt, device, frames: [{ at, hex }] }, for test/fixtures/private/.
// Display only: numbers come from ble/pmd.js and dsp/stream.js.

import {
  MEASUREMENT, ECG_SETTINGS, ACC_SETTINGS, startCommand, parseFrame, pmdTimeToUnixMs,
} from '../ble/pmd.js';
import { windowSummary, magnitude } from '../dsp/stream.js';
import { createTrace } from './chart.js';

export const WINDOW_MS = 60000;
export const CAPTURE_LIMIT = 5000;
const LOG_LINES = 100;

const $ = (id) => document.getElementById(id);
const trace = createTrace($('ecg-trace'), 5 * ECG_SETTINGS.sampleRate);

const streams = {
  [MEASUREMENT.ecg]: { key: 'ecg', name: 'ECG', settings: ECG_SETTINGS },
  [MEASUREMENT.acc]: { key: 'acc', name: 'Accelerometer', settings: ACC_SETTINGS },
};

let link = null;
let started = false;
let lastContact = null;
let captured = [];
const errorsLogged = new Set();

function resetStreams() {
  for (const s of Object.values(streams)) {
    s.frames = [];
    $(`${s.key}-type`).textContent = '-';
    $(`${s.key}-count`).textContent = '0';
    $(`${s.key}-rate`).textContent = '-';
    $(`${s.key}-order`).textContent = '-';
  }
}
resetStreams();

const time = (ms) => new Date(ms).toLocaleTimeString([], { hour12: false });
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

function log(text) {
  const li = document.createElement('li');
  li.textContent = `${time(Date.now())}  ${text}`;
  const list = $('pmd-log');
  list.prepend(li);
  while (list.children.length > LOG_LINES) list.lastElementChild.remove();
}

function setStatus(text) { $('pmd-status').textContent = text; }

export function attach(newLink) {
  link = newLink;
  started = false;
  lastContact = null;
  captured = [];
  errorsLogged.clear();
  resetStreams();
  trace.clear();
  $('capture-count').textContent = '0';
  $('capture-save').disabled = true;
  if (!link.pmd) {
    setStatus('This strap has no PMD service, so no ECG or accelerometer.');
    log('no PMD service');
  } else {
    setStatus('Waiting for skin contact to start ECG and accelerometer…');
  }
}

export function detach() {
  if (link) log('link dropped');
  link = null;
  setStatus('Not connected.');
}

export function contact(value) {
  if (lastContact === true && value === false) log('contact lost');
  if (lastContact === false && value === true) log('contact back');
  lastContact = value;
  if (link?.pmd && !started && value !== false) {
    started = true;
    startStreams(link);
  }
}

async function startStreams(current) {
  for (const [measurement, s] of Object.entries(streams)) {
    try {
      await current.pmd.command(startCommand(Number(measurement), s.settings));
      log(`${s.name} started (${s.settings.sampleRate} Hz)`);
    } catch (err) {
      log(`${s.name} did not start: ${err.message}`);
    }
  }
  if (link === current) setStatus('Streaming. Gate: 60 s counts, rising timestamps, about 1,000 mG standing still.');
}

export function frame(bytes, at) {
  if (captured.length < CAPTURE_LIMIT) {
    captured.push({ at, hex: hex(bytes) });
    $('capture-count').textContent = String(captured.length);
    $('capture-save').disabled = false;
  }
  let f;
  try {
    f = parseFrame(bytes);
  } catch (err) {
    if (!errorsLogged.has(err.message)) { errorsLogged.add(err.message); log(`frame not read: ${err.message}`); }
    return;
  }
  const s = streams[f.measurement];
  if (!s) return;
  const n = f.samples.length / f.channels;
  s.frames.push({ at, ts: pmdTimeToUnixMs(f.timestamp), n });
  while (s.frames.length && s.frames[0].at <= at - WINDOW_MS) s.frames.shift();
  const summary = windowSummary(s.frames, at, WINDOW_MS);

  $(`${s.key}-type`).textContent = `${f.compressed ? 'compressed ' : ''}${f.frameType}`;
  $(`${s.key}-count`).textContent = summary.count.toLocaleString();
  $(`${s.key}-rate`).textContent = summary.rateHz === null ? '-' : `${summary.rateHz.toFixed(1)} Hz`;
  const order = $(`${s.key}-order`);
  order.textContent = summary.increasing ? 'rising' : 'NOT rising';
  order.className = summary.increasing ? 'ok' : 'bad';

  if (f.measurement === MEASUREMENT.ecg) {
    trace.push(f.samples);
  } else {
    const [x, y, z] = f.samples.slice(-3);
    $('acc-xyz').textContent = `${x}, ${y}, ${z}`;
    $('acc-mag').textContent = magnitude(x, y, z).toFixed(0);
  }
}

$('capture-save').addEventListener('click', () => {
  const body = JSON.stringify({ savedAt: new Date().toISOString(), device: link?.name ?? null, frames: captured }, null, 1);
  const url = URL.createObjectURL(new Blob([body], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `pmd-frames-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
