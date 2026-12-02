// CSV export and import, one file per stream per session.
//
// Contract: exportCsv(stream, chunks) writes a header line then one line per frame,
// oldest first, each line ending in "\n". The first column is time_ms (ms since
// the Unix epoch); the rest are the stream's columns (see STREAMS in
// store/chunks.js). Numbers are written with String(), which reads back as the
// same double, so importCsv(sessionId, stream, exportCsv(stream, chunks)) gives
// chunks identical to the input when the input came from chunkFrames.
// importCsv accepts "\n" or "\r\n" line ends and one trailing empty line. It
// throws a RangeError naming the line for a header that does not match the
// stream, a line with the wrong number of fields, or a value that is not a
// number or does not fit the stream's typed array. Pure: no I/O; saving or
// downloading the text is the caller's job.

import { streamSpec, chunkFrames, chunkTimes } from '../store/chunks.js';

export function csvHeader(stream) {
  const spec = streamSpec(stream);
  return spec.rateHz ? ['time_ms', ...spec.columns] : [...spec.columns];
}

export function exportCsv(stream, chunks) {
  const spec = streamSpec(stream);
  const width = spec.columns.length;
  const lines = [csvHeader(stream).join(',')];
  const ordered = [...chunks].sort((a, b) => a.t0 - b.t0);
  for (const chunk of ordered) {
    if (chunk.stream !== stream) throw new RangeError(`exportCsv(${stream}) was given a ${chunk.stream} chunk`);
    const times = chunkTimes(chunk);
    for (let i = 0; i < times.length; i++) {
      const frame = Array.from(chunk.samples.subarray(i * width, (i + 1) * width), String);
      lines.push((spec.rateHz ? [String(times[i]), ...frame] : frame).join(','));
    }
  }
  return lines.join('\n') + '\n';
}

export function importCsv(sessionId, stream, text) {
  const spec = streamSpec(stream);
  const width = spec.columns.length;
  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();

  const header = csvHeader(stream);
  if (lines[0] !== header.join(',')) {
    throw new RangeError(`line 1: header "${lines[0]}" does not match ${stream}; expected "${header.join(',')}"`);
  }

  const frames = lines.length - 1;
  const times = new Float64Array(frames);
  const values = new spec.type(frames * width);
  const skip = spec.rateHz ? 1 : 0;
  for (let f = 0; f < frames; f++) {
    const lineNo = f + 2;
    const fields = lines[f + 1].split(',');
    if (fields.length !== header.length) {
      throw new RangeError(`line ${lineNo}: ${fields.length} fields, ${stream} needs ${header.length}`);
    }
    const nums = fields.map((s) => (s.trim() === '' ? NaN : Number(s)));
    if (!nums.every(Number.isFinite)) throw new RangeError(`line ${lineNo}: "${lines[f + 1]}" has a field that is not a number`);
    times[f] = nums[0];
    for (let c = 0; c < width; c++) {
      const v = nums[c + skip];
      values[f * width + c] = v;
      if (values[f * width + c] !== v) {
        throw new RangeError(`line ${lineNo}: ${v} does not fit ${spec.type.name} (${spec.columns[c]})`);
      }
    }
  }
  return chunkFrames(sessionId, stream, times, values);
}
