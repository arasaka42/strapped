import { test } from 'node:test';
import assert from 'node:assert/strict';
import { windowSummary, magnitude } from '../dsp/stream.js';

// 60 s of ECG-like frames: 73 samples every 73/130 s, device clock and wall clock in step.
function ecgFrames(now, seconds) {
  const frames = [];
  const period = (73 / 130) * 1000;
  for (let t = now - seconds * 1000 + period; t <= now; t += period) frames.push({ at: t, ts: t + 5e11, n: 73 });
  return frames;
}

test('a steady 130 Hz stream gives about 7,800 samples a minute, at 130 Hz by the device clock', () => {
  const now = Date.now();
  const s = windowSummary(ecgFrames(now, 60), now, 60000);
  assert.ok(Math.abs(s.count - 7800) <= 78, `count ${s.count} should be within 1% of 7,800`);
  assert.ok(Math.abs(s.rateHz - 130) < 0.01, `rate ${s.rateHz}`);
  assert.equal(s.increasing, true);
});

test('only frames received inside the window count', () => {
  const now = Date.now();
  const frames = [
    { at: now - 60000, ts: 1, n: 50 }, // exactly 60 s old: outside
    { at: now - 59999, ts: 2, n: 10 },
    { at: now - 1, ts: 3, n: 10 },
    { at: now + 1, ts: 4, n: 50 }, // in the future: outside
  ];
  const s = windowSummary(frames, now, 60000);
  assert.equal(s.count, 20);
  assert.equal(s.rateHz, 10 / 0.001);
});

test('built to fail: a device timestamp that repeats or goes back clears "increasing"', () => {
  const now = Date.now();
  const back = [{ at: now - 2, ts: 100, n: 5 }, { at: now - 1, ts: 99, n: 5 }];
  const same = [{ at: now - 2, ts: 100, n: 5 }, { at: now - 1, ts: 100, n: 5 }];
  assert.equal(windowSummary(back, now, 60000).increasing, false);
  assert.equal(windowSummary(same, now, 60000).increasing, false);
  assert.equal(windowSummary(same, now, 60000).rateHz, null);
});

test('no rate from fewer than two frames', () => {
  const now = Date.now();
  assert.deepEqual(windowSummary([], now, 60000), { count: 0, rateHz: null, increasing: true });
  assert.deepEqual(windowSummary([{ at: now, ts: 1, n: 73 }], now, 60000), { count: 73, rateHz: null, increasing: true });
});

test('magnitude of a still strap is about 1,000 mG', () => {
  assert.equal(magnitude(0, 0, 1000), 1000);
  assert.equal(magnitude(600, 0, -800), 1000);
});
