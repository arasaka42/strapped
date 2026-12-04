import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunkFrames, chunkTimes } from '../store/chunks.js';
import { loggerStream, importLogger, phoneTime } from '../io/polar-logger.js';
import { importSession } from '../io/csv.js';

// Synthetic Polar Sensor Logger files, values made up. Headers, separator, line
// ends and time formats copy files exported by the app (sources in D006):
// ECG with "\r\n", HR with a trailing ";" and short rows, sensor times in ns
// above 2^53.
const HEADERS = {
  hr: 'Phone timestamp;HR [bpm];HRV [ms];Breathing interval [rpm];',
  rr: 'Phone timestamp;RR-interval [ms]',
  ecg: 'Phone timestamp;sensor timestamp [ns];timestamp [ms];ecg [uV]',
  acc: 'Phone timestamp;sensor timestamp [ns];X [mg];Y [mg];Z [mg]',
};
const SENSOR_BASE = 599620839253491201n; // above 2^53, as exported files show
const ECG_STEP_NS = 7692288n; // the spacing seen in an exported ECG file, about 130 Hz
const ACC_STEP_NS = 5000000n;

// A start an hour ago, off the minute, whole ms (phone times carry 3 decimals); run time.
const start = () => Math.floor(Date.now() / 60000) * 60000 - 3600000 + 17234;

// Local time as the app writes it: "YYYY-MM-DDTHH:MM:SS.fff", no zone.
function stamp(ms) {
  const d = new Date(ms);
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

// ECG in packets of 73 samples. Phone times carry per-packet arrival jitter, so an
// import that used them instead of sensor times would fail. Packet `drop` is lost.
function ecgFile(t0, packets, drop = -1) {
  const rows = [HEADERS.ecg];
  const times = [];
  const values = [];
  for (let p = 0; p < packets; p++) {
    if (p === drop) continue;
    const jitter = p === 0 ? 0 : (p * 37) % 60;
    for (let i = 0; i < 73; i++) {
      const k = p * 73 + i;
      const dNs = BigInt(k) * ECG_STEP_NS;
      const exact = t0 + Number(dNs) / 1e6;
      const uv = Math.round(1200 * Math.sin(k / 11)) - 300;
      rows.push(`${stamp(Math.round(exact) + jitter)};${SENSOR_BASE + dNs};${Number(dNs) / 1e6};${uv}`);
      times.push(exact);
      values.push(uv);
    }
  }
  return { text: rows.join('\r\n') + '\r\n', times: Float64Array.from(times), values: Int32Array.from(values) };
}

function accFile(t0, frames) {
  const rows = [HEADERS.acc];
  const times = [];
  const values = [];
  for (let k = 0; k < frames; k++) {
    const dNs = BigInt(k) * ACC_STEP_NS;
    const exact = t0 + Number(dNs) / 1e6;
    const xyz = [Math.round(30 * Math.sin(k / 7)), -12 - (k % 5), 996 + (k % 9)];
    rows.push(`${stamp(Math.round(exact) + (k % 40))};${SENSOR_BASE + dNs};${xyz.join(';')}`);
    times.push(exact);
    values.push(...xyz);
  }
  return { text: rows.join('\n') + '\n', times: Float64Array.from(times), values: Int16Array.from(values) };
}

function rrFile(t0, beats) {
  const rows = [HEADERS.rr];
  const times = [];
  const values = [];
  let t = t0;
  for (let i = 0; i < beats; i++) {
    const rr = 820 + ((i * 53) % 90);
    t += rr;
    rows.push(`${stamp(t)};${rr}`);
    times.push(t);
    values.push(t, rr);
  }
  return { text: rows.join('\n') + '\n', times: Float64Array.from(times), values: Float64Array.from(values) };
}

function hrFile(t0, seconds) {
  const rows = [HEADERS.hr];
  const times = [];
  const values = [];
  for (let i = 0; i < seconds; i++) {
    const t = t0 + i * 1000 + ((i * 13) % 200);
    const hr = 60 + (i % 7);
    rows.push(i % 2 ? `${stamp(t)};${hr};1,4` : `${stamp(t)};${hr};;`);
    times.push(t);
    values.push(t, hr);
  }
  return { text: rows.join('\n') + '\n', times: Float64Array.from(times), values: Float64Array.from(values) };
}

test('phoneTime reads the local time with its fraction exactly', () => {
  const t = start() + 7;
  assert.equal(phoneTime(stamp(t)), t);
  assert.equal(phoneTime(stamp(t).slice(0, 19)), t - (t % 1000));
  assert.equal(phoneTime(`${stamp(t).slice(0, 19)}.0071`), t - (t % 1000) + 7.1);
  assert.ok(Number.isNaN(phoneTime('2026-12-03 19:40:00.000')));
  assert.ok(Number.isNaN(phoneTime('1764790800000')));
});

test('loggerStream names each stream from the header, and null for other files', () => {
  for (const [stream, header] of Object.entries(HEADERS)) assert.equal(loggerStream(`${header}\n`), stream);
  assert.equal(loggerStream('Phone timestamp;HR [bpm]\n'), 'hr');
  assert.equal(loggerStream('Phone timestamp;sensor timestamp [ns];timestamp [ms];X [mg];Y [mg];Z [mg]\n'), 'acc');
  assert.equal(loggerStream('time_ms,rr_ms\n'), null);
  assert.equal(loggerStream('Phone timestamp\n'), null);
  assert.throws(
    () => loggerStream('Phone timestamp;PP-interval [ms];error estimate [ms];blocker;contact;contact;hr [bpm]\n'),
    /line 1: Polar Sensor Logger header .* holds no stream strapped stores/,
  );
});

test('ECG takes sensor times anchored at the first phone time, and a lost packet starts a new chunk', () => {
  const t0 = start();
  const file = ecgFile(t0, 300, 40); // about 2.8 min across minute boundaries
  const chunks = importLogger('s', file.text);
  const expected = chunkFrames('s', 'ecg', file.times, file.values);
  // Count first: a deepEqual diff over thousands of chunks runs out of memory.
  assert.equal(chunks.length, expected.length, 'chunk count; phone times would split the run at every packet');
  assert.deepEqual(chunks, expected);
  assert.ok(chunks.some((c) => c.t0 === file.times[40 * 73]), 'a chunk starts right after the lost packet');
  assert.equal(chunks.reduce((n, c) => n + c.samples.length, 0), 299 * 73);
});

test('ACC reads x, y, z by column name with sensor times', () => {
  const t0 = start();
  const file = accFile(t0, 200 * 75);
  const chunks = importLogger('s', file.text);
  const expected = chunkFrames('s', 'acc', file.times, file.values);
  assert.equal(chunks.length, expected.length, 'chunk count');
  assert.deepEqual(chunks, expected);
});

test('RR and HR take phone times; HR ignores its trailing columns', () => {
  const t0 = start();
  const rr = rrFile(t0, 150);
  assert.deepEqual(importLogger('s', rr.text), chunkFrames('s', 'rr', rr.times, rr.values));
  const hr = hrFile(t0, 130);
  assert.deepEqual(importLogger('s', hr.text), chunkFrames('s', 'hr', hr.times, hr.values));
});

test('importSession takes logger files beside strapped CSVs into one session', () => {
  const t0 = start();
  const ecg = ecgFile(t0 + 500, 120);
  const rr = rrFile(t0, 80);
  const names = ['Polar_H10_ABCD1234_20261203_101500_ECG.txt', 'Polar_H10_ABCD1234_20261203_101500_RR.txt'];
  const { session, chunks } = importSession('new', 'overnight', [
    { name: names[0], text: ecg.text },
    { name: names[1], text: rr.text },
  ]);
  assert.equal(session.start, Math.min(ecg.times[0], rr.times[0]));
  assert.equal(session.end, Math.max(ecg.times.at(-1), rr.times.at(-1)));
  assert.equal(session.notes, `Imported from ${names.join(', ')}`);
  assert.deepEqual(chunks.filter((c) => c.stream === 'ecg'), chunkFrames('new', 'ecg', ecg.times, ecg.values));
  assert.equal(chunks.filter((c) => c.stream === 'rr').flatMap((c) => [...chunkTimes(c)]).length, 80);
});

test('bad logger files are refused naming the file and line', () => {
  const t = stamp(start());
  const cases = [
    ['ppi.txt', 'Phone timestamp;PP-interval [ms]\n', /ppi\.txt: line 1: .*holds no stream/],
    ['time.txt', `${HEADERS.rr}\n${t};800\n2026-12-03 10:00:00;800\n`, /time\.txt: line 3: phone time/],
    ['short.txt', `${HEADERS.rr}\n${t}\n`, /short\.txt: line 2: 1 fields, rr needs 2/],
    ['nan.txt', `${HEADERS.hr}\n${t};;\n`, /nan\.txt: line 2: HR \[bpm\] "" is not a number/],
    ['ns.txt', `${HEADERS.ecg}\n${t};5.996E17;0.0;12\n`, /ns\.txt: line 2: sensor time "5\.996E17"/],
    ['big.txt', `${HEADERS.acc}\n${t};${SENSOR_BASE};1;40000;3\n`, /big\.txt: line 2: 40000 does not fit Int16Array \(Y \[mg\]\)/],
  ];
  for (const [name, text, pattern] of cases) {
    assert.throws(() => importSession('s', 'live', [{ name, text }]), pattern, name);
  }
  assert.throws(() => importSession('s', 'live', [{ name: 'empty.txt', text: `${HEADERS.ecg}\r\n` }]), /No data rows/);
});
