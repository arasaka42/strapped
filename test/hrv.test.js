import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { meanRr, meanHr, sdnn, rmssd, lnRmssd } from '../dsp/hrv.js';

const ref = JSON.parse(readFileSync(new URL('./fixtures/nk-reference.json', import.meta.url)));

// Plan, M4 gate: RMSSD within 1% of NeuroKit2. The other time-domain values use the same bound.
const withinPct = (actual, expected, pct) => Math.abs(actual - expected) <= Math.abs(expected) * pct / 100;

test('hand-worked series: 1000, 1010, 990, 1000 ms', () => {
  const rr = [1000, 1010, 990, 1000];
  // Successive differences 10, -20, 10: mean square 600 / 3 = 200.
  assert.equal(rmssd(rr), Math.sqrt(200));
  assert.equal(lnRmssd(rr), Math.log(Math.sqrt(200)));
  // Deviations 0, 10, -10, 0 from 1000: sum of squares 200, over n - 1 = 3.
  assert.equal(sdnn(rr), Math.sqrt(200 / 3));
  assert.equal(meanRr(rr), 1000);
  assert.equal(meanHr(rr), 60);
});

test('too few intervals give NaN', () => {
  assert.ok(Number.isNaN(rmssd([1000])));
  assert.ok(Number.isNaN(sdnn([1000])));
  assert.ok(Number.isNaN(meanHr([])));
});

for (const [name, { rr, expected }] of Object.entries(ref.series)) {
  test(`${name}: time-domain values within 1% of NeuroKit2 ${ref.neurokit2}`, () => {
    for (const [fn, key] of [[rmssd, 'rmssd'], [lnRmssd, 'lnRmssd'], [sdnn, 'sdnn'], [meanHr, 'meanHr']]) {
      const got = fn(rr);
      assert.ok(withinPct(got, expected[key], 1), `${key}: got ${got}, NeuroKit2 ${expected[key]}`);
    }
  });
}

test('the 1% check fails on a series that is off by 2%', () => {
  const { rr, expected } = ref.series.rest;
  const scaled = rr.map((x) => x * 1.02);
  assert.equal(withinPct(rmssd(scaled), expected.rmssd, 1), false);
});
