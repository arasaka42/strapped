// Window numbers for the PMD streams (ECG, accelerometer), as the M2 gate reads
// them. Pure.
//
// Contract:
// - windowSummary(frames, now, windowMs): frames are { at, ts, n } in arrival
//   order: `at` the receipt time (ms, wall clock), `ts` the device timestamp
//   (ms, any epoch), `n` the frame's sample count. Only frames received within
//   windowMs before `now` (now - windowMs < at <= now) count. Returns
//   { count, rateHz, increasing }:
//   - count: total samples in the window.
//   - rateHz: samples per second by the device clock, from the first to the last
//     frame in the window (the first frame's samples come before its stamp, so
//     they are left out); null with fewer than two frames or no device time span.
//   - increasing: true when every frame's ts is above the one before it.
// - magnitude(x, y, z): length of one accelerometer vector, in its own unit.

export function windowSummary(frames, now, windowMs) {
  let count = 0;
  let first = null;
  let last = null;
  let afterFirst = 0;
  let increasing = true;
  for (const f of frames) {
    if (!(f.at > now - windowMs && f.at <= now)) continue;
    count += f.n;
    if (first === null) {
      first = f;
    } else {
      if (!(f.ts > last.ts)) increasing = false;
      afterFirst += f.n;
    }
    last = f;
  }
  const span = first && last !== first ? (last.ts - first.ts) / 1000 : 0;
  return { count, rateHz: span > 0 ? afterFirst / span : null, increasing };
}

export function magnitude(x, y, z) {
  return Math.sqrt(x * x + y * y + z * z);
}
