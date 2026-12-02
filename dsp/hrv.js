// Time-domain HRV over one window of RR intervals.
//
// Contract: every function takes an array of RR intervals in ms (already
// artifact-corrected; see artifacts.js) and returns one number. Formulas follow
// NeuroKit2's hrv_time: SDNN uses the sample standard deviation (n - 1),
// RMSSD the mean of squared successive differences. lnRMSSD is the natural log.
// Mean HR is 60000 / mean RR, in bpm. Too few intervals for a value (fewer than
// 1 for meanRr and meanHr, fewer than 2 for the rest) give NaN. Choosing the
// window is the caller's job. Pure: no state, no I/O.

export function meanRr(rr) {
  if (rr.length < 1) return NaN;
  let sum = 0;
  for (const x of rr) sum += x;
  return sum / rr.length;
}

export function meanHr(rr) {
  return 60000 / meanRr(rr);
}

export function sdnn(rr) {
  if (rr.length < 2) return NaN;
  const m = meanRr(rr);
  let ss = 0;
  for (const x of rr) ss += (x - m) ** 2;
  return Math.sqrt(ss / (rr.length - 1));
}

export function rmssd(rr) {
  if (rr.length < 2) return NaN;
  let ss = 0;
  for (let i = 1; i < rr.length; i++) ss += (rr[i] - rr[i - 1]) ** 2;
  return Math.sqrt(ss / (rr.length - 1));
}

export function lnRmssd(rr) {
  return Math.log(rmssd(rr));
}
