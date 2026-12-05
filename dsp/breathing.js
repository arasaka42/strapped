// Breathing rate from chest movement (accelerometer) and from RR modulation.
//
// Contract:
// - breathingFromAcc(x, y, z, fs): one window of accelerometer samples (three
//   equal-length arrays, any unit, the H10 gives mG) at fs Hz. The window is
//   averaged down to about 10 Hz, each axis has its straight-line trend removed,
//   and the samples are projected on the direction they move most (the first
//   principal component), since breathing tilts the chest rather than changing
//   the gravity vector's length. Returns dominantRate of that signal.
// - breathingFromRr(rr): RR intervals in ms. Each interval is placed at the end
//   of its beat, the series is linearly resampled at 4 Hz and detrended, then
//   dominantRate is taken. Choosing the window (60 s in the plan) is the
//   caller's job.
// - dominantRate(signal, fs, loHz = 0.04, hiHz = 0.7): Hann-windowed spectrum
//   on a 0.001 Hz grid across the breathing band (low enough for 4-7-8
//   breathing at about 3 per minute). Returns { rateBpm, peakShare }: rateBpm
//   the peak frequency in breaths per minute, peakShare the fraction of the
//   band's power within 0.02 Hz of the peak (near 1 for steady breathing, low
//   for noise). Fewer than 8 samples give { rateBpm: NaN, peakShare: 0 }.
// Pure: no state, no I/O.

const STEP_HZ = 0.001;
const SHARE_HZ = 0.02;

function detrend(v) {
  const n = v.length;
  const mx = (n - 1) / 2;
  let my = 0;
  for (const y of v) my += y;
  my /= n;
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (i - mx) * (v[i] - my);
    sxx += (i - mx) ** 2;
  }
  const slope = sxx > 0 ? sxy / sxx : 0;
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = v[i] - my - slope * (i - mx);
  return out;
}

export function dominantRate(signal, fs, loHz = 0.04, hiHz = 0.7) {
  const n = signal.length;
  if (n < 8) return { rateBpm: NaN, peakShare: 0 };
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = signal[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));

  const freqs = [];
  const power = [];
  for (let f = loHz; f <= hiHz + 1e-9; f += STEP_HZ) {
    const step = (2 * Math.PI * f) / fs;
    let re = 0, im = 0;
    for (let i = 0; i < n; i++) {
      re += w[i] * Math.cos(step * i);
      im -= w[i] * Math.sin(step * i);
    }
    freqs.push(f);
    power.push(re * re + im * im);
  }

  let best = 0;
  let total = 0;
  for (let k = 0; k < power.length; k++) {
    total += power[k];
    if (power[k] > power[best]) best = k;
  }
  let near = 0;
  for (let k = 0; k < power.length; k++) if (Math.abs(freqs[k] - freqs[best]) <= SHARE_HZ) near += power[k];
  return { rateBpm: freqs[best] * 60, peakShare: total > 0 ? near / total : 0 };
}

function firstComponent(axes) {
  const n = axes[0].length;
  const cov = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) cov[a][b] += axes[a][i] * axes[b][i];
  }
  // Power iteration from a start that is not orthogonal to any axis.
  let v = [1, 0.7, 0.4];
  for (let it = 0; it < 100; it++) {
    const next = [0, 1, 2].map((a) => cov[a][0] * v[0] + cov[a][1] * v[1] + cov[a][2] * v[2]);
    const len = Math.hypot(...next);
    if (len === 0) break;
    v = next.map((c) => c / len);
  }
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = v[0] * axes[0][i] + v[1] * axes[1][i] + v[2] * axes[2][i];
  return out;
}

export function breathingFromAcc(x, y, z, fs) {
  const factor = Math.max(1, Math.round(fs / 10));
  const m = Math.floor(x.length / factor);
  const axes = [x, y, z].map((axis) => {
    const out = new Float64Array(m);
    for (let j = 0; j < m; j++) {
      let s = 0;
      for (let i = j * factor; i < (j + 1) * factor; i++) s += axis[i];
      out[j] = s / factor;
    }
    return detrend(out);
  });
  return dominantRate(firstComponent(axes), fs / factor);
}

export function breathingFromRr(rr) {
  if (rr.length < 2) return dominantRate([], 4);
  const times = [];
  let t = 0;
  for (const v of rr) {
    t += v;
    times.push(t / 1000);
  }
  const out = [];
  let k = 0;
  for (let s = times[0]; s <= times[times.length - 1]; s += 0.25) {
    while (times[k + 1] < s) k++;
    const f = (s - times[k]) / (times[k + 1] - times[k] || 1);
    out.push(rr[k] + f * ((rr[k + 1] ?? rr[k]) - rr[k]));
  }
  return dominantRate(detrend(out), 4);
}
