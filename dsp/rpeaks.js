// R-peak detection in ECG, and the M4 check of ECG beats against the H10's RR.
//
// Contract:
// - rPeaks(ecg, fs): ecg is one lead in any linear unit (the H10 gives uV),
//   sampled at fs Hz. Returns the R-peak times in ms from the first sample,
//   rising, refined between samples by parabolic interpolation. Detection is
//   Pan-Tompkins style: band-pass 5 to 15 Hz, five-point derivative, squaring,
//   a centred 150 ms moving average, then adaptive thresholds (signal and noise
//   levels updated with weight 0.125, threshold a quarter of the way from noise
//   to signal) with a 250 ms refractory period and a search back at half the
//   threshold when no beat comes for 1.66 average intervals. Each detection is
//   placed at the highest sample of the 0.5 Hz high-passed ECG within 100 ms,
//   so R is taken to point up. Inputs shorter than 2 s give no peaks.
// - beatAgreement(peaksMs, refBeatsMs, tolMs = 10, reachMs = 50): refBeatsMs
//   are the reference beat times on the same clock as peaksMs. For each pair of
//   neighbouring reference beats, the nearest detected peak to each (within
//   reachMs) is found; the interval agrees when both exist, differ, and their
//   interval is within tolMs of the reference interval. Returns
//   { agree, total, fraction }, total being the number of reference intervals.
//   Putting the H10's RR on the ECG clock is the caller's job.
// Pure: no state, no I/O.

import { bandpass, highpass, movingAverage } from './filter.js';

const REFRACTORY_S = 0.25;
const WINDOW_S = 0.15;
const LOCATE_S = 0.1;

export function rPeaks(ecg, fs) {
  const n = ecg.length;
  if (n < 2 * fs) return [];

  const band = bandpass(ecg, fs, 5, 15);
  const energy = new Float64Array(n);
  for (let i = 2; i < n - 2; i++) {
    const d = (2 * band[i + 2] + band[i + 1] - band[i - 1] - 2 * band[i - 2]) / 8;
    energy[i] = d * d;
  }
  const mwi = movingAverage(energy, Math.round(WINDOW_S * fs));

  const candidates = [];
  for (let i = 1; i < n - 1; i++) {
    if (mwi[i] > mwi[i - 1] && mwi[i] >= mwi[i + 1]) candidates.push(i);
  }

  // Learning phase: the first 2 s set the starting levels.
  let first = 0;
  let sum = 0;
  for (let i = 0; i < 2 * fs; i++) {
    first = Math.max(first, mwi[i]);
    sum += mwi[i];
  }
  let spki = first / 3;
  let npki = sum / (2 * fs) / 2;
  let threshold = npki + 0.25 * (spki - npki);

  const refractory = Math.round(REFRACTORY_S * fs);
  const qrs = [];
  let lastIndex = -1; // index into candidates of the last accepted beat
  const averageRr = () => {
    const k = Math.min(8, qrs.length - 1);
    return (qrs[qrs.length - 1] - qrs[qrs.length - 1 - k]) / k;
  };

  for (let c = 0; c < candidates.length; c++) {
    const p = candidates[c];
    const v = mwi[p];

    if (qrs.length >= 3 && p - qrs[qrs.length - 1] > 1.66 * averageRr()) {
      let best = -1;
      for (let k = lastIndex + 1; k < c; k++) {
        const q = candidates[k];
        if (q - qrs[qrs.length - 1] <= refractory || p - q <= refractory) continue;
        if (mwi[q] > threshold / 2 && (best < 0 || mwi[q] > mwi[candidates[best]])) best = k;
      }
      if (best >= 0) {
        qrs.push(candidates[best]);
        lastIndex = best;
        spki = 0.25 * mwi[candidates[best]] + 0.75 * spki;
        threshold = npki + 0.25 * (spki - npki);
      }
    }

    const last = qrs[qrs.length - 1];
    if (v > threshold) {
      if (last === undefined || p - last > refractory) {
        qrs.push(p);
        lastIndex = c;
        spki = 0.125 * v + 0.875 * spki;
      } else if (v > mwi[last]) {
        qrs[qrs.length - 1] = p;
        lastIndex = c;
      }
    } else {
      npki = 0.125 * v + 0.875 * npki;
    }
    threshold = npki + 0.25 * (spki - npki);
  }

  const clean = highpass(ecg, fs, 0.5);
  const reach = Math.round(LOCATE_S * fs);
  const out = [];
  for (const p of qrs) {
    let best = Math.max(1, p - reach);
    for (let i = best; i <= Math.min(n - 2, p + reach); i++) if (clean[i] > clean[best]) best = i;
    const a = clean[best - 1], b = clean[best], c = clean[best + 1];
    const curve = a - 2 * b + c;
    const shift = curve < 0 ? (0.5 * (a - c)) / curve : 0;
    const t = ((best + shift) * 1000) / fs;
    if (out.length === 0 || t > out[out.length - 1]) out.push(t);
  }
  return out;
}

function nearest(sorted, t) {
  let lo = 0, hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < t) lo = mid + 1; else hi = mid;
  }
  let best = lo;
  if (lo > 0 && Math.abs(sorted[lo - 1] - t) <= Math.abs(sorted[lo] - t)) best = lo - 1;
  return best;
}

export function beatAgreement(peaksMs, refBeatsMs, tolMs = 10, reachMs = 50) {
  const total = Math.max(0, refBeatsMs.length - 1);
  let agree = 0;
  if (peaksMs.length > 0) {
    const match = refBeatsMs.map((t) => {
      const i = nearest(peaksMs, t);
      return Math.abs(peaksMs[i] - t) <= reachMs ? i : -1;
    });
    for (let k = 0; k < total; k++) {
      const a = match[k], b = match[k + 1];
      if (a < 0 || b < 0 || a === b) continue;
      const got = peaksMs[b] - peaksMs[a];
      const want = refBeatsMs[k + 1] - refBeatsMs[k];
      if (Math.abs(got - want) <= tolMs) agree++;
    }
  }
  return { agree, total, fraction: total > 0 ? agree / total : 0 };
}
