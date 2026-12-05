import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rPeaks, beatAgreement } from '../dsp/rpeaks.js';

const FS = 130; // the H10's ECG rate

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

// Beat times (ms) from an RR generator, starting 500 ms in, for `seconds` of signal.
function beatTimes(seconds, rrAt) {
  const beats = [];
  for (let t = 500; t < seconds * 1000 - 500; t += rrAt(t)) beats.push(t);
  return beats;
}

// Synthetic ECG in whole uV at 130 Hz: each beat is a sum of Gaussians (P, Q, R,
// S, T; offsets in ms from R, scaled with the square root of RR like QT), plus
// baseline wander, 50 Hz mains and white noise. The R wave's centre is the truth.
function ecgFrom(beats, seconds, { tAmp = 350, noise = 15, seed = 1, gain = () => 1 } = {}) {
  const n = Math.round(seconds * FS);
  const x = new Float64Array(n);
  const waves = [
    { at: -190, amp: 120, sd: 22 },
    { at: -28, amp: -140, sd: 9 },
    { at: 0, amp: 1200, sd: 10 },
    { at: 30, amp: -320, sd: 11 },
    { at: 260, amp: tAmp, sd: 42 },
  ];
  for (let k = 0; k < beats.length; k++) {
    const rr = k > 0 ? beats[k] - beats[k - 1] : beats[1] - beats[0];
    const scale = Math.sqrt(rr / 1000);
    const g = gain(k);
    for (const w of waves) {
      const centre = beats[k] + w.at * scale;
      const lo = Math.max(0, Math.floor(((centre - 5 * w.sd) * FS) / 1000));
      const hi = Math.min(n - 1, Math.ceil(((centre + 5 * w.sd) * FS) / 1000));
      for (let i = lo; i <= hi; i++) {
        const d = (i * 1000) / FS - centre;
        x[i] += g * w.amp * Math.exp(-(d * d) / (2 * w.sd * w.sd));
      }
    }
  }
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const t = i / FS;
    x[i] += 250 * Math.sin(2 * Math.PI * 0.3 * t) + 150 * Math.sin(2 * Math.PI * 0.05 * t + 1)
      + 20 * Math.sin(2 * Math.PI * 50 * t) + noise * r.normal();
    x[i] = Math.round(x[i]);
  }
  return Array.from(x);
}

const SECONDS = 300;

function restBeats(seed) {
  const r = rng(seed);
  return beatTimes(SECONDS, (t) => 950 + 60 * Math.sin(2 * Math.PI * 0.25 * t / 1000) + 15 * r.normal());
}

const cases = {
  // About 63 bpm with breathing modulation.
  rest: { beats: restBeats(11), opts: { seed: 12 } },
  // About 150 bpm: T of one beat runs close to P of the next.
  exercise: (() => {
    const r = rng(21);
    return { beats: beatTimes(SECONDS, () => 400 + 8 * r.normal()), opts: { seed: 22, noise: 30 } };
  })(),
  // T waves 80% of R's height, the classic double-count trap.
  tallT: { beats: restBeats(31), opts: { seed: 32, tAmp: 960 } },
  // Every 60th beat drops to 45% height (20% of the energy), as when contact
  // dips: below the threshold, above half of it, so only the search back finds it.
  weakBeats: { beats: restBeats(41), opts: { seed: 42, gain: (k) => (k % 60 === 30 ? 0.45 : 1) } },
};

// Plan, M4 gate: ECG-derived beats match the H10's RR within 10 ms for at least 99% of beats.
for (const [name, { beats, opts }] of Object.entries(cases)) {
  test(`${name}: at least 99% of intervals within 10 ms of the true RR`, () => {
    const peaks = rPeaks(ecgFrom(beats, SECONDS, opts), FS);
    const { agree, total, fraction } = beatAgreement(peaks, beats);
    assert.ok(fraction >= 0.99, `${agree} of ${total} intervals agree (${(fraction * 100).toFixed(2)}%)`);
    assert.ok(Math.abs(peaks.length - beats.length) <= 1, `${peaks.length} peaks for ${beats.length} beats`);
  });
}

test('a peak between samples is placed within 1 ms of the true R', () => {
  // One sample is 7.7 ms, so a detector without refinement misses by up to 3.8 ms.
  const beats = beatTimes(20, () => 1000).map((t, k) => t + (k % 7) * 1.1);
  const peaks = rPeaks(ecgFrom(beats, 20, { noise: 0 }), FS);
  assert.equal(peaks.length, beats.length);
  // Q and S shift every peak by the same small amount, so compare to the mean offset.
  const offsets = peaks.map((p, k) => p - beats[k]);
  const mean = offsets.reduce((a, b) => a + b, 0) / offsets.length;
  for (const o of offsets) assert.ok(Math.abs(o - mean) < 1, `offset ${o} vs mean ${mean}`);
});

test('beats the detector misses fail the 99% gate', () => {
  const { beats, opts } = cases.rest;
  const peaks = rPeaks(ecgFrom(beats, SECONDS, opts), FS).filter((_, k) => k % 40 !== 20);
  assert.ok(beatAgreement(peaks, beats).fraction < 0.99);
});

test('beatAgreement: hand-worked intervals', () => {
  // Reference intervals 1000, 1000, 1000; detected 1005, 989, 1000 (the 989 is out by 11).
  const got = beatAgreement([2, 1007, 1996, 2996], [0, 1000, 2000, 3000]);
  assert.deepEqual(got, { agree: 2, total: 3, fraction: 2 / 3 });
  assert.equal(beatAgreement([], [0, 1000]).fraction, 0);
});

test('under 2 s of ECG gives no peaks', () => {
  assert.deepEqual(rPeaks(new Array(2 * FS - 1).fill(0), FS), []);
});
