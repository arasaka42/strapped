import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chunkFrames, chunkTimes, frameTime } from '../store/chunks.js';
import { exportCsv, importCsv, csvHeader } from '../io/csv.js';

// A minute-aligned start an hour ago, computed at run time.
const minuteStart = () => Math.floor(Date.now() / 60000) * 60000 - 3600000;

function ecgRun(t0, frames) {
  const times = new Float64Array(frames);
  const values = new Int32Array(frames);
  for (let i = 0; i < frames; i++) {
    times[i] = frameTime(t0, i, 130);
    values[i] = Math.round(800 * Math.sin(i / 7)) - 200;
  }
  return { times, values };
}

test('a regular stream splits at each wall-clock minute', () => {
  const t0 = minuteStart();
  const { times, values } = ecgRun(t0, 130 * 150); // 2.5 minutes
  const chunks = chunkFrames('s', 'ecg', times, values);
  assert.deepEqual(chunks.map((c) => c.samples.length), [7800, 7800, 3900]);
  for (const c of chunks) {
    const t = chunkTimes(c);
    assert.equal(Math.floor(t[0] / 60000), Math.floor(t.at(-1) / 60000), 'a chunk crosses a minute');
  }
});

test('a gap in a regular stream starts a new chunk', () => {
  const t0 = minuteStart();
  const a = ecgRun(t0, 1300);
  const b = ecgRun(t0 + 20000, 1300); // 10 s after a ends
  const times = Float64Array.from([...a.times, ...b.times]);
  const values = Int32Array.from([...a.values, ...b.values]);
  const chunks = chunkFrames('s', 'ecg', times, values);
  assert.deepEqual(chunks.map((c) => c.t0), [t0, t0 + 20000]);
});

test('an irregular stream keeps its own times and splits by minute', () => {
  const t0 = minuteStart();
  const times = Float64Array.from([t0 + 10, t0 + 1003.5, t0 + 59999, t0 + 60000, t0 + 61020]);
  const values = new Float64Array(times.length * 2);
  times.forEach((t, i) => { values[2 * i] = t; values[2 * i + 1] = 60 + i; });
  const chunks = chunkFrames('s', 'hr', times, values);
  assert.deepEqual(chunks.map((c) => c.t0), [t0 + 10, t0 + 60000]);
  assert.deepEqual([...chunkTimes(chunks[1])], [t0 + 60000, t0 + 61020]);
});

test('export writes the header and one line per frame', () => {
  const t0 = minuteStart();
  const chunks = [{ sessionId: 's', stream: 'acc', t0, samples: Int16Array.from([1, -2, 1000, 3, 4, -8000]) }];
  assert.equal(exportCsv('acc', chunks), `time_ms,x_mg,y_mg,z_mg\n${t0},1,-2,1000\n${t0 + 5},3,4,-8000\n`);
  assert.deepEqual(csvHeader('rr'), ['time_ms', 'rr_ms']);
});

test('import accepts Windows line ends', () => {
  const t0 = minuteStart();
  const text = `time_ms,rr_ms\r\n${t0},976.5625\r\n${t0 + 900},1000.9765625\r\n`;
  const [chunk] = importCsv('s', 'rr', text);
  assert.deepEqual([...chunk.samples], [t0, 976.5625, t0 + 900, 1000.9765625]);
});

test('import names the line of a bad header, field count or value', () => {
  const t0 = minuteStart();
  assert.throws(() => importCsv('s', 'ecg', 'time,ecg\n'), /line 1: header/);
  assert.throws(() => importCsv('s', 'ecg', `time_ms,ecg_uv\n${t0},5,6\n`), /line 2: 3 fields/);
  assert.throws(() => importCsv('s', 'ecg', `time_ms,ecg_uv\n${t0},5\n${t0 + 1},abc\n`), /line 3: .* not a number/);
  assert.throws(() => importCsv('s', 'ecg', `time_ms,ecg_uv\n${t0},12.5\n`), /line 2: 12.5 does not fit Int32Array/);
  assert.throws(() => importCsv('s', 'acc', `time_ms,x_mg,y_mg,z_mg\n${t0},40000,0,0\n`), /does not fit Int16Array/);
});

test('built to fail: a CSV with a dropped row does not round-trip', () => {
  const t0 = minuteStart();
  const { times, values } = ecgRun(t0, 130 * 90);
  const chunks = chunkFrames('s', 'ecg', times, values);
  const lines = exportCsv('ecg', chunks).split('\n');
  lines.splice(5000, 1);
  const back = importCsv('s', 'ecg', lines.join('\n'));
  assert.notDeepEqual(back, chunks);
  // The dropped row shows up as a gap: one more chunk than was written.
  assert.equal(back.length, chunks.length + 1);
});
