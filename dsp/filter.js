// Zero-phase Butterworth filters and a centred moving average, for the ECG and
// accelerometer maths.
//
// Contract:
// - lowpass(x, fs, fc) and highpass(x, fs, fc): second-order Butterworth
//   sections (RBJ cookbook biquads, Q = 1/sqrt(2)) run forwards then backwards,
//   so the output has no phase delay and an effective fourth-order magnitude
//   response. fs and fc in Hz, 0 < fc < fs / 2. The ends are padded by odd
//   reflection (at most one second, never more than the input) to damp edge
//   transients, then trimmed. Returns a new Float64Array of x's length.
// - bandpass(x, fs, lo, hi): highpass at lo, then lowpass at hi.
// - movingAverage(x, n): mean of the n samples centred on each sample (n odd
//   is centred exactly; n even leans one sample later); the window shrinks at
//   the ends. Returns a new Float64Array.
// Pure: no state, no I/O.

function biquad(kind, fs, fc) {
  const w = (2 * Math.PI * fc) / fs;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b = kind === 'low'
    ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2]
    : [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  return { b: b.map((v) => v / a0), a1: (-2 * cos) / a0, a2: (1 - alpha) / a0 };
}

function runOnce({ b, a1, a2 }, x) {
  const y = new Float64Array(x.length);
  // Start from the steady state for a constant input equal to x[0].
  const gain = (b[0] + b[1] + b[2]) / (1 + a1 + a2);
  let x1 = x[0], x2 = x[0], y1 = gain * x[0], y2 = y1;
  for (let i = 0; i < x.length; i++) {
    const v = b[0] * x[i] + b[1] * x1 + b[2] * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v;
    y[i] = v;
  }
  return y;
}

function zeroPhase(coef, x, fs) {
  const n = x.length;
  if (n === 0) return new Float64Array(0);
  const pad = Math.min(n - 1, Math.round(fs));
  const ext = new Float64Array(n + 2 * pad);
  for (let i = 0; i < pad; i++) {
    ext[i] = 2 * x[0] - x[pad - i];
    ext[n + pad + i] = 2 * x[n - 1] - x[n - 2 - i];
  }
  ext.set(x, pad);
  const fwd = runOnce(coef, ext).reverse();
  const back = runOnce(coef, fwd).reverse();
  return back.slice(pad, pad + n);
}

export function lowpass(x, fs, fc) {
  return zeroPhase(biquad('low', fs, fc), x, fs);
}

export function highpass(x, fs, fc) {
  return zeroPhase(biquad('high', fs, fc), x, fs);
}

export function bandpass(x, fs, lo, hi) {
  return lowpass(highpass(x, fs, lo), fs, hi);
}

export function movingAverage(x, n) {
  const out = new Float64Array(x.length);
  const before = Math.floor((n - 1) / 2);
  const after = n - 1 - before;
  const prefix = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) prefix[i + 1] = prefix[i] + x[i];
  for (let i = 0; i < x.length; i++) {
    const lo = Math.max(0, i - before);
    const hi = Math.min(x.length, i + after + 1);
    out[i] = (prefix[hi] - prefix[lo]) / (hi - lo);
  }
  return out;
}
