import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunkFrames, frameTime } from '../store/chunks.js';
import { exportCsv, detectStream, importSession, csvFileName } from '../io/csv.js';

// A start an hour ago, off the minute and off the ms, computed at run time.
const start = () => Math.floor(Date.now() / 60000) * 60000 - 3600000 + 17234.5;

function ecgChunks(id, t0, frames) {
  const times = new Float64Array(frames);
  const values = new Int32Array(frames);
  for (let i = 0; i < frames; i++) {
    times[i] = frameTime(t0, i, 130);
    values[i] = Math.round(900 * Math.sin(i / 9));
  }
  return chunkFrames(id, 'ecg', times, values);
}

function rrChunks(id, t0, beats) {
  const times = new Float64Array(beats);
  const values = new Float64Array(beats * 2);
  let t = t0;
  for (let i = 0; i < beats; i++) {
    const rr = 800 + 40 * Math.sin(i / 5) + 0.9765625;
    t += rr;
    times[i] = t;
    values[2 * i] = t;
    values[2 * i + 1] = rr;
  }
  return chunkFrames(id, 'rr', times, values);
}

test('detectStream names the stream from the header line', () => {
  assert.equal(detectStream('time_ms,hr_bpm\n1,60\n'), 'hr');
  assert.equal(detectStream('time_ms,rr_ms\r\n'), 'rr');
  assert.equal(detectStream('time_ms,ecg_uv\n'), 'ecg');
  assert.equal(detectStream('time_ms,x_mg,y_mg,z_mg\n'), 'acc');
  assert.throws(() => detectStream('Phone timestamp;HR [bpm]\n'), /line 1: .*expected one of "time_ms,hr_bpm"/);
});

test('importSession round-trips two streams into one session with first and last times', () => {
  const t0 = start();
  const ecg = ecgChunks('old', t0, 130 * 150);
  const rr = rrChunks('old', t0 + 2000, 160);
  const files = [
    { name: 'a-ecg.csv', text: exportCsv('ecg', ecg) },
    { name: 'a-rr.csv', text: exportCsv('rr', rr) },
  ];
  const { session, chunks } = importSession('new', 'morning', files);

  const lastRr = rr.at(-1).samples.at(-2);
  const lastEcg = frameTime(ecg.at(-1).t0, ecg.at(-1).samples.length - 1, 130);
  assert.deepEqual(session, {
    id: 'new', type: 'morning', start: t0, end: Math.max(lastRr, lastEcg),
    tags: [], notes: 'Imported from a-ecg.csv, a-rr.csv', gaps: [],
  });
  const relabel = (cs) => cs.map((c) => ({ ...c, sessionId: 'new' }));
  assert.deepEqual(chunks.filter((c) => c.stream === 'ecg'), relabel(ecg));
  assert.deepEqual(chunks.filter((c) => c.stream === 'rr'), relabel(rr));
});

test('importSession names the file that fails, and refuses a second file for one stream', () => {
  const t0 = start();
  const rr = exportCsv('rr', rrChunks('s', t0, 10));
  assert.throws(() => importSession('s', 'live', [{ name: 'bad.csv', text: 'nope\n1\n' }]), /^RangeError: bad\.csv: line 1/);
  assert.throws(
    () => importSession('s', 'live', [{ name: 'one.csv', text: rr }, { name: 'two.csv', text: rr }]),
    /two\.csv: a second rr file \(the first was one\.csv\)/,
  );
  assert.throws(() => importSession('s', 'live', [{ name: 'empty.csv', text: 'time_ms,hr_bpm\n' }]), /No data rows/);
});

test('csvFileName stamps the UTC start, type and stream', () => {
  const t = Date.UTC(new Date().getUTCFullYear(), 0, 2, 3, 4, 5, 678);
  const y = new Date(t).getUTCFullYear();
  assert.equal(csvFileName({ start: t, type: 'overnight' }, 'ecg'), `strapped-${y}-01-02T03-04-05Z-overnight-ecg.csv`);
});
