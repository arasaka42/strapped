import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dfaAlpha1 } from '../dsp/dfa.js';

const ref = JSON.parse(readFileSync(new URL('./fixtures/nk-reference.json', import.meta.url)));

// Plan, M4 gate: DFA alpha1 within 0.05 of NeuroKit2.
const withinGate = (actual, expected) => Math.abs(actual - expected) <= 0.05;

test('fixture was made with box sizes 4 to 16, the default here', () => {
  assert.deepEqual(ref.dfaScales, [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
});

for (const [name, { rr, expected }] of Object.entries(ref.series)) {
  test(`${name}: alpha1 within 0.05 of NeuroKit2 ${ref.neurokit2}`, () => {
    const got = dfaAlpha1(rr);
    assert.ok(withinGate(got, expected.dfaAlpha1), `got ${got}, NeuroKit2 ${expected.dfaAlpha1}`);
  });
}

// Seeded shuffle so the run is repeatable (mulberry32, then Fisher-Yates).
function shuffled(values, seed) {
  let s = seed >>> 0;
  const rand = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...values];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

test('shuffled RR fails the alpha1 gate: shuffling drives alpha1 toward 0.5', () => {
  const { rr, expected } = ref.series.correlated;
  const got = dfaAlpha1(shuffled(rr, 20261202));
  assert.equal(withinGate(got, expected.dfaAlpha1), false,
    `shuffled alpha1 ${got} still passes against NeuroKit2's ${expected.dfaAlpha1} for the ordered series`);
  assert.ok(Math.abs(got - 0.5) < 0.2, `shuffled alpha1 ${got} is not near 0.5`);
});

test('a series no longer than the largest box gives NaN', () => {
  assert.ok(Number.isNaN(dfaAlpha1(new Array(16).fill(800))));
});
