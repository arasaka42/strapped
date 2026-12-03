// Shared live chart: a scrolling trace of the newest samples on a canvas.
//
// Contract: createTrace(canvas, capacity) returns { push(values), clear() }.
// push takes an array of numbers, keeps the newest `capacity`, and schedules one
// redraw per animation frame. The trace fills the canvas's CSS width, scaled to
// the device pixel ratio, with the vertical range fitted to the samples shown.
// Colours come from the page's --accent and --line custom properties. Drawing
// only; the caller decides what the numbers mean.

export function createTrace(canvas, capacity) {
  const buffer = new Float64Array(capacity);
  let size = 0;
  let head = 0; // index of the next write
  let pending = false;

  function draw() {
    pending = false;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(canvas.clientWidth * ratio);
    const height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    const style = getComputedStyle(canvas);
    ctx.clearRect(0, 0, width, height);
    ctx.strokeStyle = style.getPropertyValue('--line').trim() || '#ccc';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height / 2);
    ctx.lineTo(width, height / 2);
    ctx.stroke();
    if (size < 2) return;

    const start = (head - size + capacity) % capacity;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < size; i++) {
      const v = buffer[(start + i) % capacity];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (hi === lo) { hi += 1; lo -= 1; }
    const pad = 6 * ratio;
    const xStep = width / (capacity - 1);
    const y = (v) => pad + (height - 2 * pad) * (hi - v) / (hi - lo);

    ctx.strokeStyle = style.getPropertyValue('--accent').trim() || '#c2185b';
    ctx.lineWidth = 1.5 * ratio;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    const x0 = (capacity - size) * xStep;
    for (let i = 0; i < size; i++) {
      const v = buffer[(start + i) % capacity];
      if (i === 0) ctx.moveTo(x0, y(v));
      else ctx.lineTo(x0 + i * xStep, y(v));
    }
    ctx.stroke();
  }

  function schedule() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(draw);
  }

  return {
    push(values) {
      for (const v of values) {
        buffer[head] = v;
        head = (head + 1) % capacity;
        if (size < capacity) size += 1;
      }
      schedule();
    },
    clear() {
      size = 0;
      head = 0;
      schedule();
    },
  };
}
