// Polar Sensor Logger import: one exported text file per stream.
//
// Format, as the app writes it (Polar publishes no spec; D006 lists the files it
// was read from): a header line, fields separated by ";", "\n" or "\r\n" line
// ends. Column 0 is "Phone timestamp", the phone's local time with no zone,
// "YYYY-MM-DDTHH:MM:SS" plus an optional fraction. The streams strapped stores:
// - hr:  "HR [bpm]"; the header may carry more columns and end in ";", and rows
//        may stop early (HRV and breathing columns left empty).
// - rr:  "RR-interval [ms]".
// - ecg: "sensor timestamp [ns]", "ecg [uV]" (and "timestamp [ms]", not read).
// - acc: "sensor timestamp [ns]", "X [mg]", "Y [mg]", "Z [mg]".
//
// Contract: loggerStream(text) names the stream of a logger file from its first
// line, returns null when that line is not a logger header (it does not start
// "Phone timestamp;"), and throws a RangeError for a logger header that holds
// none of the streams above (a PPI file, for one).
// importLogger(sessionId, text) reads one file into chunks (see store/chunks.js).
// Columns are found by name, so extra or reordered columns are ignored; a row
// needs every column read, and nothing more.
// Times, ms since the Unix epoch:
// - hr and rr frames take their phone time, read in the runtime's time zone.
// - ecg and acc frames take the sensor time, moved so the file's first frame sits
//   at its phone time. The strap's clock is not set to real time, so only
//   differences from the first frame are used. They are taken as BigInt, since
//   sensor times exceed 2^53 ns.
// It throws a RangeError naming the line for a bad time, a row too short, or a
// value that is not a number or does not fit the stream's typed array. A file
// with a header and no rows gives no chunks. Pure: no I/O.

import { streamSpec, chunkFrames } from '../store/chunks.js';

const PHONE = 'Phone timestamp';
const SENSOR = 'sensor timestamp [ns]';

// Value columns per stream, in the order of STREAMS' columns (time excluded).
const LOGGER = Object.freeze({
  hr: { values: ['HR [bpm]'], sensor: false },
  rr: { values: ['RR-interval [ms]'], sensor: false },
  ecg: { values: ['ecg [uV]'], sensor: true },
  acc: { values: ['X [mg]', 'Y [mg]', 'Z [mg]'], sensor: true },
});

const PHONE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?$/;

// Phone timestamp to ms since the epoch, in the runtime's local zone; NaN if malformed.
// The fraction is read as digits, so ".007" gives exactly 7 ms.
export function phoneTime(field) {
  const m = PHONE_TIME.exec(field.trim());
  if (!m) return NaN;
  const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number);
  const ms = new Date(y, mo - 1, d, h, mi, s).getTime();
  const frac = m[7] ?? '';
  return ms + (frac ? Number(frac) / 10 ** (frac.length - 3) : 0);
}

function headerOf(text) {
  return text.split(/\r?\n/, 1)[0].split(';').map((s) => s.trim());
}

export function loggerStream(text) {
  const header = headerOf(text);
  if (header[0] !== PHONE || header.length < 2) return null;
  const found = Object.keys(LOGGER).find((stream) => {
    const { values, sensor } = LOGGER[stream];
    return values.every((v) => header.includes(v)) && (!sensor || header.includes(SENSOR));
  });
  if (!found) {
    throw new RangeError(`line 1: Polar Sensor Logger header "${header.join(';')}" holds no stream strapped stores (HR, RR, ECG, ACC)`);
  }
  return found;
}

export function importLogger(sessionId, text) {
  const stream = loggerStream(text);
  if (!stream) throw new RangeError(`line 1: not a Polar Sensor Logger file (it must start "${PHONE};")`);
  const spec = streamSpec(stream);
  const { values: names, sensor } = LOGGER[stream];
  const header = headerOf(text);
  const cols = names.map((n) => header.indexOf(n));
  const sensorCol = sensor ? header.indexOf(SENSOR) : -1;
  const needs = Math.max(...cols, sensorCol) + 1;

  const lines = text.split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  const frames = lines.length - 1;

  const width = spec.columns.length;
  const skip = spec.rateHz ? 0 : 1;
  const times = new Float64Array(frames);
  const values = new spec.type(frames * width);
  let anchorMs = NaN;
  let anchorNs = 0n;
  for (let f = 0; f < frames; f++) {
    const lineNo = f + 2;
    const fields = lines[f + 1].split(';');
    if (fields.length < needs) {
      throw new RangeError(`line ${lineNo}: ${fields.length} fields, ${stream} needs ${needs}`);
    }
    const phone = phoneTime(fields[0]);
    if (!Number.isFinite(phone)) {
      throw new RangeError(`line ${lineNo}: phone time "${fields[0]}" is not YYYY-MM-DDTHH:MM:SS.fff`);
    }
    let time = phone;
    if (sensor) {
      const raw = fields[sensorCol].trim();
      if (!/^-?\d+$/.test(raw)) throw new RangeError(`line ${lineNo}: sensor time "${raw}" is not a whole number of ns`);
      const ns = BigInt(raw);
      if (f === 0) {
        anchorMs = phone;
        anchorNs = ns;
      }
      time = anchorMs + Number(ns - anchorNs) / 1e6;
    }
    times[f] = time;
    if (skip) values[f * width] = time;
    for (let c = 0; c < cols.length; c++) {
      const s = fields[cols[c]].trim();
      const v = s === '' ? NaN : Number(s);
      if (!Number.isFinite(v)) throw new RangeError(`line ${lineNo}: ${names[c]} "${s}" is not a number`);
      const at = f * width + skip + c;
      values[at] = v;
      if (values[at] !== v) throw new RangeError(`line ${lineNo}: ${v} does not fit ${spec.type.name} (${names[c]})`);
    }
  }
  return chunkFrames(sessionId, stream, times, values);
}
