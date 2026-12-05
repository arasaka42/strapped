import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breathingFromAcc, breathingFromRr, dominantRate } from '../dsp/breathing.js';

const FS = 200; // the H10's accelerometer rate used here
const WINDOW_S = 60; // the plan's breathing window

// Seeded random numbers so every run is the same (mulberry32), plus a normal draw.
function rng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return { next, normal };
}

// Breathing shapes, 0 (out) to 1 (in), as a function of seconds.
const paced = (bpm) => (t) => 0.5 - 0.5 * Math.cos((2 * Math.PI * bpm * t) / 60);
// 4-7-8: 4 s in, 7 s hold, 8 s out, a 19 s cycle (about 3.16 per minute).
const fourSevenEight = (t) => {
  const c = t % 19;
  if (c < 4) return 0.5 - 0.5 * Math.cos((Math.PI * c) / 4);
  if (c < 11) return 1;
  return 0.5 + 0.5 * Math.cos((Math.PI * (c - 11)) / 8);
};

// Accelerometer in mG: gravity along `rest` (a unit vector in sensor axes), the
// chest tilting by up to `tiltDeg` with each breath (a rotation, so the vector's
// length stays 1,000 mG), plus a heartbeat wobble, slow drift and white noise.
function accFrom(shape, { rest = [0, 0, 1], tiltDeg = 1.5, driftDegPerS = 0.004, noise = 10, seed = 1 } = {}) {
  const r = rng(seed);
  // Rotate in the plane of `rest` and an axis perpendicular to it.
  const perp = Math.abs(rest[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const dot = perp[0] * rest[0] + perp[1] * rest[1] + perp[2] * rest[2];
  const u = perp.map((c, i) => c - dot * rest[i]);
  const len = Math.hypot(...u);
  const side = u.map((c) => c / len);
  const n = WINDOW_S * FS;
  const x = [], y = [], z = [];
  for (let i = 0; i < n; i++) {
    const t = i / FS;
    const a = ((tiltDeg * Math.PI) / 180) * shape(t) + driftDegPerS * t * (Math.PI / 180);
    const g = rest.map((c, k) => 1000 * (Math.cos(a) * c + Math.sin(a) * side[k]));
    const beat = 4 * Math.sin(2 * Math.PI * 1.1 * t);
    x.push(g[0] + beat + noise * r.normal());
    y.push(g[1] + noise * r.normal());
    z.push(g[2] + beat + noise * r.normal());
  }
  return { x, y, z };
}

// RR with respiratory sinus arrhythmia at `bpm`, for one window.
function rrFrom(bpm, seed) {
  const r = rng(seed);
  const rr = [];
  for (let t = 0; t < WINDOW_S * 1000;) {
    const v = 900 + 45 * Math.sin((2 * Math.PI * bpm * t) / 60000) + 10 * r.normal();
    rr.push(Math.round(v));
    t += v;
  }
  return rr;
}

// Plan: breathing rate is checked against counted breaths on a paced timer. The
// H10 reference (Kubios on RR) came within about 1 breath per minute, so 1 is the bound here.
const within1 = (got, want) => Math.abs(got - want) <= 1;

for (const [name, shape, bpm, opts] of [
  ['6 per minute, upright', paced(6), 6, { rest: [-1, 0, 0] }],
  ['12 per minute, lying on the back', paced(12), 12, { rest: [0, 0, 1] }],
  ['18 per minute, lying on the side', paced(18), 18, { rest: [0, 1, 0], seed: 3 }],
  ['30 per minute, upright', paced(30), 30, { rest: [-1, 0, 0], seed: 4 }],
  ['4-7-8, about 3.16 per minute', fourSevenEight, 60 / 19, { rest: [0, 0, 1], seed: 5 }],
  // Slumping 4 degrees over the minute, more than the breathing tilt itself.
  ['4-7-8 while slowly slumping', fourSevenEight, 60 / 19, { rest: [-1, 0, 0], driftDegPerS: 4 / 60, seed: 6 }],
]) {
  test(`accelerometer: ${name} reads within 1 breath per minute`, () => {
    const { x, y, z } = accFrom(shape, opts);
    const got = breathingFromAcc(x, y, z, FS);
    assert.ok(within1(got.rateBpm, bpm), `read ${got.rateBpm.toFixed(2)}, breathed ${bpm.toFixed(2)}`);
  });
}

for (const bpm of [6, 12, 18]) {
  test(`RR modulation: ${bpm} per minute reads within 1 breath per minute`, () => {
    const got = breathingFromRr(rrFrom(bpm, bpm));
    assert.ok(within1(got.rateBpm, bpm), `read ${got.rateBpm.toFixed(2)}, breathed ${bpm}`);
  });
}

// Seeded Fisher-Yates shuffle, as in the DFA test.
function shuffled(values, seed) {
  const r = rng(seed);
  const out = [...values];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(r.next() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

test('shuffled accelerometer samples lose the breathing peak', () => {
  const { x, y, z } = accFrom(paced(12), { rest: [0, 0, 1] });
  const clean = breathingFromAcc(x, y, z, FS);
  const order = shuffled([...x.keys()], 20261205);
  const mixed = breathingFromAcc(order.map((i) => x[i]), order.map((i) => y[i]), order.map((i) => z[i]), FS);
  assert.ok(clean.peakShare > 0.5, `clean peak share ${clean.peakShare}`);
  assert.ok(mixed.peakShare < 0.2, `shuffled peak share ${mixed.peakShare} still looks like breathing`);
});

test('dominantRate: a pure 0.2 Hz sine reads 12 per minute with nearly all the power', () => {
  const s = Array.from({ length: 600 }, (_, i) => Math.sin(2 * Math.PI * 0.2 * (i / 10)));
  const got = dominantRate(s, 10);
  assert.ok(Math.abs(got.rateBpm - 12) < 0.1, `read ${got.rateBpm}`);
  assert.ok(got.peakShare > 0.9, `peak share ${got.peakShare}`);
});

test('too few samples give NaN', () => {
  assert.ok(Number.isNaN(dominantRate([1, 2, 3], 10).rateBpm));
  assert.ok(Number.isNaN(breathingFromRr([900]).rateBpm));
});
