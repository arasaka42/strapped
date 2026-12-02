// Stream definitions and per-minute chunking. Pure: no state, no I/O.
//
// Contract: a chunk is { sessionId, stream, t0, samples }.
// - stream is one of the keys of STREAMS.
// - samples is a typed array of the stream's type, interleaved by frame:
//   one frame holds one value per column (acc frames are x, y, z).
// - Regular streams (rateHz set) hold values only; frame i is at
//   t0 + i * 1000 / rateHz ms. A chunk is one contiguous run: a gap starts
//   a new chunk.
// - Irregular streams (rateHz null) carry their own time as column 0, in ms
//   since the Unix epoch; t0 is the first frame's time.
// - Every frame of a chunk falls in the same wall-clock minute
//   (Math.floor(time / 60000)), so chunks are per minute per stream.
// Times are ms since the Unix epoch. Which clock fills them is the caller's job.

export const STREAMS = Object.freeze({
  hr: Object.freeze({ columns: ['time_ms', 'hr_bpm'], type: Float64Array, rateHz: null }),
  rr: Object.freeze({ columns: ['time_ms', 'rr_ms'], type: Float64Array, rateHz: null }),
  ecg: Object.freeze({ columns: ['ecg_uv'], type: Int32Array, rateHz: 130 }),
  acc: Object.freeze({ columns: ['x_mg', 'y_mg', 'z_mg'], type: Int16Array, rateHz: 200 }),
});

export function streamSpec(stream) {
  const spec = STREAMS[stream];
  if (!spec) throw new RangeError(`Unknown stream "${stream}"; expected one of ${Object.keys(STREAMS).join(', ')}`);
  return spec;
}

const minuteOf = (ms) => Math.floor(ms / 60000);

// Time of frame i in a regular-stream chunk. Export and chunking both use this,
// so a time written to CSV and read back gives the same chunk boundaries.
export function frameTime(t0, i, rateHz) {
  return t0 + (i * 1000) / rateHz;
}

// Splits frames into per-minute chunks.
// times: one time (ms) per frame. values: the stream's typed array, interleaved
// (for irregular streams it includes the time column). For a regular stream, a
// frame whose time is more than half a period from where the run predicts
// starts a new chunk (a gap).
export function chunkFrames(sessionId, stream, times, values) {
  const spec = streamSpec(stream);
  const width = spec.columns.length;
  if (!(values instanceof spec.type)) {
    throw new TypeError(`${stream} values must be a ${spec.type.name}, got ${values?.constructor?.name}`);
  }
  if (values.length !== times.length * width) {
    throw new RangeError(`${stream}: ${values.length} values for ${times.length} frames of ${width} columns`);
  }

  const chunks = [];
  let start = 0;
  let t0 = times[0];
  const close = (end) => {
    chunks.push({ sessionId, stream, t0, samples: values.slice(start * width, end * width) });
  };

  for (let n = 1; n < times.length; n++) {
    let at = times[n];
    let breaks = false;
    if (spec.rateHz) {
      const expected = frameTime(t0, n - start, spec.rateHz);
      if (Math.abs(at - expected) > 500 / spec.rateHz) breaks = true;
      else at = expected;
    }
    if (breaks || minuteOf(at) !== minuteOf(t0)) {
      close(n);
      start = n;
      t0 = times[n];
    }
  }
  if (times.length > 0) close(times.length);
  return chunks;
}

// Times of every frame in a chunk, as chunkFrames and the CSV export see them.
export function chunkTimes(chunk) {
  const spec = streamSpec(chunk.stream);
  const width = spec.columns.length;
  const frames = chunk.samples.length / width;
  const times = new Float64Array(frames);
  for (let i = 0; i < frames; i++) {
    times[i] = spec.rateHz ? frameTime(chunk.t0, i, spec.rateHz) : chunk.samples[i * width];
  }
  return times;
}
