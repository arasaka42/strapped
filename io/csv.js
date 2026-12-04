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
//
// detectStream(text) names the stream whose header matches the text's first line,
// or throws a RangeError listing the headers it accepts.
// importSession(sessionId, type, files) reads files [{ name, text }], at most one
// per stream, into { session, chunks }. Each file is a strapped CSV or a Polar
// Sensor Logger file (io/polar-logger.js), told apart by its first line. The session is { id, type, start, end,
// tags: [], notes, gaps: [] }, start and end being the first and last frame times
// across all files. It throws a RangeError naming the file for a bad file, a
// second file for the same stream, or when no file has a data row.
// csvFileName(session, stream) is "strapped-<start, UTC>-<type>-<stream>.csv".

import { STREAMS, streamSpec, chunkFrames, chunkTimes } from '../store/chunks.js';
import { loggerStream, importLogger } from './polar-logger.js';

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

export function detectStream(text) {
  const first = text.split(/\r?\n/, 1)[0];
  const streams = Object.keys(STREAMS);
  const found = streams.find((s) => csvHeader(s).join(',') === first);
  if (!found) {
    const accepted = streams.map((s) => `"${csvHeader(s).join(',')}"`).join(', ');
    throw new RangeError(`line 1: header "${first}" is not a strapped CSV; expected one of ${accepted}`);
  }
  return found;
}

export function importSession(sessionId, type, files) {
  const chunks = [];
  const seen = new Map();
  let start = Infinity;
  let end = -Infinity;
  for (const { name, text } of files) {
    let stream;
    let fileChunks;
    try {
      const logger = loggerStream(text);
      stream = logger ?? detectStream(text);
      fileChunks = logger ? importLogger(sessionId, text) : importCsv(sessionId, stream, text);
    } catch (err) {
      throw new RangeError(`${name}: ${err.message}`);
    }
    if (seen.has(stream)) {
      throw new RangeError(`${name}: a second ${stream} file (the first was ${seen.get(stream)}); import one file per stream`);
    }
    seen.set(stream, name);
    for (const chunk of fileChunks) {
      const times = chunkTimes(chunk);
      start = Math.min(start, times[0]);
      end = Math.max(end, times.at(-1));
      chunks.push(chunk);
    }
  }
  if (chunks.length === 0) throw new RangeError('No data rows in the chosen files');
  const names = files.map((f) => f.name).join(', ');
  const session = { id: sessionId, type, start, end, tags: [], notes: `Imported from ${names}`, gaps: [] };
  return { session, chunks };
}

export function csvFileName(session, stream) {
  const stamp = new Date(session.start).toISOString().slice(0, 19).replaceAll(':', '-');
  return `strapped-${stamp}Z-${session.type}-${stream}.csv`;
}
