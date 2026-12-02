// RR artifact detection and correction: Lipponen and Tarvainen (2019).
//
// Contract: correctRr(rr) takes RR intervals in ms and returns
//   { rr, passes, artifactRate }
// - rr: the corrected RR intervals, in whole ms.
// - passes: one entry per correction pass, each { ectopic, missed, extra,
//   longshort } holding indices into that pass's input series (the first pass's
//   indices point into the caller's rr).
// - artifactRate: artifacts the first pass found, divided by the input length.
// It is a port of NeuroKit2's signal_fixpeaks(method="Kubios", iterative=True)
// on peaks at sampling_rate=1000, where the peaks are the running sum of rr
// from 0, rounded to whole ms. Passes repeat while each finds fewer artifacts
// than the one before; the corrected series is what the last such pass left.
// NeuroKit2's quirks are kept on purpose so the two agree beat for beat: inserted
// and moved beats are truncated to whole ms, and a pass may move one beat twice.
// Fewer than 2 intervals come back unchanged with no passes. Pure: no state, no I/O.

const C1 = 0.13;
const C2 = 0.17;
const ALPHA = 5.2;
const WINDOW = 91;
const MEDIAN_WINDOW = 11;
const KINDS = ['ectopic', 'missed', 'extra', 'longshort'];

export function correctRr(rr) {
  if (rr.length < 2) return { rr: [...rr], passes: [], artifactRate: 0 };

  let peaks = [0];
  let acc = 0;
  for (const x of rr) {
    acc += x;
    peaks.push(Math.round(acc));
  }

  const passes = [];
  let found = findArtifacts(peaks);
  passes.push(found);
  peaks = correct(found, peaks);
  let count = total(found);
  for (;;) {
    const next = findArtifacts(peaks);
    if (total(next) >= count) break;
    count = total(next);
    passes.push(next);
    peaks = correct(next, peaks);
  }

  const out = [];
  for (let i = 1; i < peaks.length; i++) out.push(peaks[i] - peaks[i - 1]);
  // Internally index i is the interval ending at peak i; callers see RR index i - 1.
  const shifted = passes.map((p) => Object.fromEntries(KINDS.map((k) => [k, p[k].map((i) => i - 1)])));
  return { rr: out, passes: shifted, artifactRate: total(passes[0]) / rr.length };
}

function total(a) {
  return KINDS.reduce((s, k) => s + a[k].length, 0);
}

// Classification (NeuroKit2 _find_artifacts). Index i of every array here is
// the interval ending at peak i; index 0 is a placeholder.
function findArtifacts(peaks) {
  const n = peaks.length;
  const rr = new Array(n);
  rr[0] = 0;
  for (let i = 1; i < n; i++) rr[i] = (peaks[i] - peaks[i - 1]) / 1000;
  rr[0] = n > 1 ? mean(rr.slice(1)) : 1;

  const drrs = new Array(n);
  drrs[0] = 0;
  for (let i = 1; i < n; i++) drrs[i] = rr[i] - rr[i - 1];
  drrs[0] = n > 1 ? mean(drrs.slice(1)) : 0;

  const th1 = threshold(drrs);
  for (let i = 0; i < n; i++) drrs[i] = th1[i] !== 0 ? drrs[i] / th1[i] : NaN;

  // Reflect padding by 2, as numpy's pad(..., 'reflect').
  const pad = (j) => {
    let k = j - 2;
    if (k < 0) k = -k;
    if (k > n - 1) k = 2 * (n - 1) - k;
    return drrs[k];
  };
  const s12 = new Array(n).fill(0);
  const s22 = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const d = i + 2;
    const v = drrs[i];
    if (v > 0) s12[i] = Math.max(pad(d - 1), pad(d + 1));
    else if (v < 0) s12[i] = Math.min(pad(d - 1), pad(d + 1));
    if (v >= 0) s22[i] = Math.min(pad(d + 1), pad(d + 2));
    else if (v < 0) s22[i] = Math.max(pad(d + 1), pad(d + 2));
  }

  const medrr = rolling(rr, MEDIAN_WINDOW, (w) => quantile(w, 0.5));
  const mrrs = rr.map((x, i) => {
    const m = x - medrr[i];
    return m < 0 ? m * 2 : m;
  });
  const th2 = threshold(mrrs);
  for (let i = 0; i < n; i++) mrrs[i] = th2[i] !== 0 ? mrrs[i] / th2[i] : NaN;

  const found = { ectopic: [], missed: [], extra: [], longshort: [] };
  let i = 0;
  while (i < n - 2) {
    if (Math.abs(drrs[i]) <= 1) {
      i += 1;
      continue;
    }
    const eq1 = drrs[i] > 1 && s12[i] < -C1 * drrs[i] - C2;
    const eq2 = drrs[i] < -1 && s12[i] > -C1 * drrs[i] + C2;
    if (eq1 || eq2) {
      found.ectopic.push(i);
      i += 1;
      continue;
    }
    if (!(Math.abs(drrs[i]) > 1 || Math.abs(mrrs[i]) > 3)) {
      i += 1;
      continue;
    }
    const candidates = [i];
    if (Math.abs(drrs[i + 1]) < Math.abs(drrs[i + 2])) candidates.push(i + 1);
    for (const j of candidates) {
      const eq3 = drrs[j] > 1 && s22[j] < -1;
      const eq4 = Math.abs(mrrs[j]) > 3;
      const eq5 = drrs[j] < -1 && s22[j] > 1;
      if (!(eq3 || eq4 || eq5)) {
        i += 1;
        continue;
      }
      const eq6 = Math.abs(rr[j] / 2 - medrr[j]) < th2[j];
      const eq7 = Math.abs(rr[j] + rr[j + 1] - medrr[j]) < th2[j];
      if (eq5 && eq7) {
        found.extra.push(j);
        i += 1;
        continue;
      }
      if (eq3 && eq6) {
        found.missed.push(j);
        i += 1;
        continue;
      }
      found.longshort.push(j);
      i += 1;
    }
  }
  return found;
}

function threshold(signal) {
  const abs = signal.map(Math.abs);
  const q1 = rolling(abs, WINDOW, (w) => quantile(w, 0.25));
  const q3 = rolling(abs, WINDOW, (w) => quantile(w, 0.75));
  return q1.map((a, i) => ALPHA * ((q3[i] - a) / 2));
}

// Centred rolling window, shrinking at the edges (pandas center=True, min_periods=1).
function rolling(x, width, fn) {
  const half = (width - 1) / 2;
  return x.map((_, i) => fn(x.slice(Math.max(0, i - half), Math.min(x.length, i + half + 1))));
}

// Linear interpolation between order statistics, as pandas and numpy default to.
function quantile(values, q) {
  const s = [...values].sort((a, b) => a - b);
  const pos = q * (s.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

function mean(x) {
  let sum = 0;
  for (const v of x) sum += v;
  return sum / x.length;
}

// Correction (NeuroKit2 _correct_artifacts and its helpers).
function correct(found, peaksIn) {
  let peaks = peaksIn;
  let { missed, ectopic, longshort } = found;
  const { extra } = found;
  if (extra.length) {
    const drop = new Set(extra);
    peaks = peaks.filter((_, i) => !drop.has(i));
    missed = shiftIndices(extra, missed, -1);
    ectopic = shiftIndices(extra, ectopic, -1);
    longshort = shiftIndices(extra, longshort, -1);
  }
  if (missed.length) {
    peaks = correctMissed(missed, peaks);
    ectopic = shiftIndices(missed, ectopic, 1);
    longshort = shiftIndices(missed, longshort, 1);
  }
  if (ectopic.length) peaks = correctMisaligned(ectopic, peaks);
  if (longshort.length) peaks = correctMisaligned(longshort, peaks);
  return peaks;
}

function correctMissed(idx, peaks) {
  const valid = idx.filter((i) => i > 1 && i < peaks.length).sort((a, b) => a - b);
  const added = valid.map((i) => Math.trunc(peaks[i - 1] + (peaks[i] - peaks[i - 1]) / 2));
  const out = [];
  let k = 0;
  for (let p = 0; p < peaks.length; p++) {
    while (k < valid.length && valid[k] === p) out.push(added[k++]);
    out.push(peaks[p]);
  }
  return out;
}

function correctMisaligned(idx, peaks) {
  const valid = idx.filter((i) => i > 1 && i < peaks.length - 1);
  const moved = valid.map((i) => Math.trunc(peaks[i - 1] + (peaks[i + 1] - peaks[i - 1]) / 2));
  const drop = new Set(valid);
  return peaks.filter((_, i) => !drop.has(i)).concat(moved).sort((a, b) => a - b);
}

function shiftIndices(source, update, delta) {
  if (!update.length) return update;
  let u = update;
  for (const s of source) u = u.map((x) => (x > s ? x + delta : x));
  return [...new Set(u)].sort((a, b) => a - b);
}
