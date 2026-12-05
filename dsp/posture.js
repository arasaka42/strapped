// Posture from the gravity vector in one accelerometer window.
//
// Contract:
// - H10_AXES: which sensor axis points to the wearer's head (up), out of the
//   chest (forward) and to the wearer's left, each as [axis index 0..2, sign].
//   A sensor at rest reads +1 g pointing away from the ground, so standing
//   reads +1 g on `up` and lying on the back +1 g on `forward`. The values are
//   an assumption until a scripted sit, lie and stand session on the strap
//   confirms them (plan, Metrics, Posture): up = -X and forward = +Z as one
//   published H10-to-Somnopose converter reads them, left = +Y to make a
//   right-handed set.
// - posture(x, y, z, axes = H10_AXES): one window of samples (three
//   equal-length arrays, any unit; the plan's window is 10 s). The mean of each
//   axis is the gravity vector (averaging is the low-pass). Returns
//   { posture, up, forward, left }: the gravity vector's direction cosines in
//   body terms, and posture 'upright' when the up component is above
//   cos 45 degrees, else 'back', 'front', 'left' or 'right' by whichever of
//   forward or left is larger in size ('left' means lying on the left side).
//   An empty window or a zero vector gives posture null.
// Pure: no state, no I/O.

export const H10_AXES = { up: [0, -1], forward: [2, 1], left: [1, 1] };

const UPRIGHT = Math.SQRT1_2;

export function posture(x, y, z, axes = H10_AXES) {
  const n = x.length;
  const none = { posture: null, up: NaN, forward: NaN, left: NaN };
  if (n === 0) return none;
  const g = [x, y, z].map((a) => {
    let s = 0;
    for (const v of a) s += v;
    return s / n;
  });
  const len = Math.hypot(...g);
  if (len === 0) return none;
  const along = ([axis, sign]) => (sign * g[axis]) / len;
  const up = along(axes.up);
  const forward = along(axes.forward);
  const left = along(axes.left);

  let name;
  if (up > UPRIGHT) name = 'upright';
  else if (Math.abs(forward) >= Math.abs(left)) name = forward > 0 ? 'back' : 'front';
  // Lying on the left side puts the wearer's right side up, so `left` reads negative.
  else name = left < 0 ? 'left' : 'right';
  return { posture: name, up, forward, left };
}
