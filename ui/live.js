// M1 live page: connect button, live HR, RR list and raw byte log, plus the
// secure-context and Web Bluetooth checks.
// Contract: wires DOM elements by id (in the "live" view of index.html) to
// ble/connect.js and ble/heart-rate.js, and hands skin contact and PMD frames to
// ui/streams.js (ECG and accelerometer). Bluetooth starts only from the Connect
// click. Display only; no maths beyond formatting.

import { connectH10 } from '../ble/connect.js';
import { parseHeartRate, rrTicksToMs } from '../ble/heart-rate.js';
import * as streams from './streams.js';

const RR_SHOWN = 30;
const LOG_LINES = 200;

const $ = (id) => document.getElementById(id);
const els = {
  connect: $('connect'), disconnect: $('disconnect'), status: $('status'),
  hr: $('hr'), contact: $('contact'), battery: $('battery'),
  rr: $('rr'), log: $('log'), count: $('count'),
};

let link = null;
let notifications = 0;

const mark = (id, ok, text) => {
  const el = $(id);
  el.textContent = text;
  el.className = ok ? 'ok' : 'bad';
};
mark('https', window.isSecureContext,
  `Secure context: ${window.isSecureContext ? 'yes' : 'no'} (${location.protocol})`);
const hasBluetooth = 'bluetooth' in navigator;
mark('bt', hasBluetooth, `Web Bluetooth: ${hasBluetooth ? 'available' : 'not available in this browser'}`);

const time = (ms) => new Date(ms).toLocaleTimeString([], { hour12: false }) +
  '.' + String(ms % 1000).padStart(3, '0');
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ');

function setStatus(text) { els.status.textContent = text; }

function prepend(list, text, max) {
  const li = document.createElement('li');
  li.textContent = text;
  list.prepend(li);
  while (list.children.length > max) list.lastElementChild.remove();
}

function onMeasurement(bytes, at) {
  notifications += 1;
  els.count.textContent = String(notifications);
  prepend(els.log, `${time(at)}  ${hex(bytes)}`, LOG_LINES);
  let m;
  try {
    m = parseHeartRate(bytes);
  } catch (err) {
    prepend(els.log, `${time(at)}  parse error: ${err.message}`, LOG_LINES);
    return;
  }
  els.hr.textContent = String(m.hr);
  els.contact.textContent = m.contact === null ? 'not reported' : m.contact ? 'yes' : 'no';
  streams.contact(m.contact);
  for (const ticks of m.rr) {
    prepend(els.rr, `${rrTicksToMs(ticks).toFixed(1)} ms  (${ticks})`, RR_SHOWN);
  }
}

function onBattery(percent) {
  els.battery.textContent = percent === null ? 'no Battery service' : `${percent}%`;
}

function onDisconnect() {
  link = null;
  streams.detach();
  setStatus('Disconnected');
  els.connect.disabled = false;
  els.disconnect.disabled = true;
}

els.connect.addEventListener('click', async () => {
  if (!('bluetooth' in navigator)) { setStatus('Web Bluetooth is not available in this browser'); return; }
  els.connect.disabled = true;
  setStatus('Choose the strap…');
  try {
    link = await connectH10(navigator.bluetooth, {
      onMeasurement, onBattery, onDisconnect, onPmdFrame: streams.frame,
    });
    streams.attach(link);
    setStatus(`Connected to ${link.name}`);
    els.disconnect.disabled = false;
  } catch (err) {
    setStatus(`Not connected: ${err.name || 'Error'}: ${err.message}`);
    els.connect.disabled = false;
  }
});

els.disconnect.addEventListener('click', () => { if (link) link.disconnect(); });
