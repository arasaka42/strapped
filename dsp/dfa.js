// DFA alpha1: detrended fluctuation analysis of an RR series.
//
// Contract: dfaAlpha1(rr, { minBox = 4, maxBox = 16 }) takes RR intervals in ms
// (artifact-corrected) and returns the slope of log2 F(n) against log2 n over
// every integer box size n from minBox to maxBox. It matches NeuroKit2's
// fractal_dfa(rr, scale=range(minBox, maxBox + 1)) with its defaults: the
// series is integrated after removing its mean, boxes overlap by half (start
// step floor(n / 2), the last start strictly below length - n), each box is
// detrended by a least-squares line, F(n) is the root mean of the boxes'
// residual variances, and boxes with variance at or below 1e-8 of the largest
// are dropped. Returns NaN when the series is not longer than maxBox or a box
// size has no variance left. Pure: no state, no I/O.
//
// Reading it: about 1 for correlated (rest-like) series, 0.5 for uncorrelated
// noise, which is what shuffling an RR series produces.

export function dfaAlpha1(rr, { minBox = 4, maxBox = 16 } = {}) {
  const n = rr.length;
  if (n <= maxBox || minBox < 2 || maxBox <= minBox) return NaN;

  let mean = 0;
  for (const x of rr) mean += x;
  mean /= n;
  const y = new Float64Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += rr[i] - mean;
    y[i] = acc;
  }

  const logN = [];
  const logF = [];
  for (let box = minBox; box <= maxBox; box++) {
    const f = fluctuation(y, box);
    if (!Number.isFinite(f) || f <= 0) return NaN;
    logN.push(Math.log2(box));
    logF.push(Math.log2(f));
  }
  return slope(logN, logF);
}

function fluctuation(y, box) {
  const step = Math.floor(box / 2);
  // x = 0..box-1, so its mean and spread are fixed for every box of this size.
  const xMean = (box - 1) / 2;
  let sxx = 0;
  for (let k = 0; k < box; k++) sxx += (k - xMean) ** 2;

  const variances = [];
  for (let start = 0; start < y.length - box; start += step) {
    let yMean = 0;
    for (let k = 0; k < box; k++) yMean += y[start + k];
    yMean /= box;
    let sxy = 0;
    for (let k = 0; k < box; k++) sxy += (k - xMean) * (y[start + k] - yMean);
    const b = sxy / sxx;
    // Least-squares residuals have mean 0, so their variance is their mean square.
    let ss = 0;
    for (let k = 0; k < box; k++) {
      const r = y[start + k] - yMean - b * (k - xMean);
      ss += r * r;
    }
    variances.push(ss / box);
  }

  const max = Math.max(...variances);
  const kept = variances.filter((v) => v > 1e-8 * max);
  if (kept.length === 0) return NaN;
  let sum = 0;
  for (const v of kept) sum += v;
  return Math.sqrt(sum / kept.length);
}

function slope(x, y) {
  const n = x.length;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += x[i];
    my += y[i];
  }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (x[i] - mx) * (y[i] - my);
    sxx += (x[i] - mx) ** 2;
  }
  return sxy / sxx;
}
