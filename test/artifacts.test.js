import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { correctRr } from '../dsp/artifacts.js';
import { rmssd } from '../dsp/hrv.js';
import { dfaAlpha1 } from '../dsp/dfa.js';

const ref = JSON.parse(readFileSync(new URL('./fixtures/nk-reference.json', import.meta.url)));
const nk = `NeuroKit2 ${ref.neurokit2}`;

for (const [name, { rr: raw, expected }] of Object.entries(ref.artifacts)) {
  test(`${name}: first pass classifies artifacts as ${nk} does`, () => {
    assert.deepEqual(correctRr(raw).passes[0], expected.firstPass);
  });

  test(`${name}: last pass matches ${nk}`, () => {
    assert.deepEqual(correctRr(raw).passes.at(-1), expected.lastPass);
  });

  test(`${name}: corrected RR matches ${nk} beat for beat`, () => {
    assert.deepEqual(correctRr(raw).rr, expected.rr);
  });

  test(`${name}: artifact rate is first-pass artifacts over input length`, () => {
    const n = Object.values(expected.firstPass).reduce((s, a) => s + a.length, 0);
    assert.equal(correctRr(raw).artifactRate, n / raw.length);
  });

  test(`${name}: RMSSD and alpha1 on the corrected series agree with ${nk}`, () => {
    const { rr } = correctRr(raw);
    const m = expected.metrics;
    assert.ok(Math.abs(rmssd(rr) - m.rmssd) <= m.rmssd * 0.01, `RMSSD ${rmssd(rr)} vs ${m.rmssd}`);
    assert.ok(Math.abs(dfaAlpha1(rr) - m.dfaAlpha1) <= 0.05, `alpha1 ${dfaAlpha1(rr)} vs ${m.dfaAlpha1}`);
  });

  test(`${name}: input differs from ${nk}'s output, so the beat-for-beat check can fail`, () => {
    assert.notDeepEqual(raw, expected.rr);
  });
}

test('fewer than 2 intervals come back unchanged', () => {
  assert.deepEqual(correctRr([900]), { rr: [900], passes: [], artifactRate: 0 });
});
