import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MEASUREMENT, ECG_SETTINGS, ACC_SETTINGS, PMD_EPOCH_MS,
  startCommand, stopCommand, parseControlResponse, parseFrame, decodeDeltaFrames, pmdTimeToUnixMs,
} from '../ble/pmd.js';

const bytes = (hex) => Uint8Array.from(hex.trim().split(/\s+/), (h) => parseInt(h, 16));
const u24 = (v) => { const u = v < 0 ? v + 2 ** 24 : v; return [u & 0xff, (u >> 8) & 0xff, (u >> 16) & 0xff]; };
const u16 = (v) => { const u = v < 0 ? v + 2 ** 16 : v; return [u & 0xff, u >> 8]; };

// A PMD data frame: [measurement, timestamp uint64 LE, frame type, payload].
function frame(measurement, timestamp, frameType, payload) {
  const out = new Uint8Array(10 + payload.length);
  out[0] = measurement;
  new DataView(out.buffer).setBigUint64(1, timestamp, true);
  out[9] = frameType;
  out.set(payload, 10);
  return out;
}

// Packs signed deltas LSB first, `width` bits each, as the plan and Polar's SDK describe.
function packDeltas(deltas, width) {
  const out = new Uint8Array(Math.ceil((deltas.length * width) / 8));
  let bit = 0;
  for (const d of deltas) {
    const u = d < 0 ? d + 2 ** width : d;
    for (let k = 0; k < width; k++, bit++) if (Math.floor(u / 2 ** k) % 2) out[bit >> 3] |= 1 << (bit & 7);
  }
  return out;
}

test('start and stop commands match the plan bytes exactly', () => {
  assert.deepEqual([...startCommand(MEASUREMENT.ecg, ECG_SETTINGS)], [...bytes('02 00 00 01 82 00 01 01 0E 00')]);
  assert.deepEqual([...startCommand(MEASUREMENT.acc, ACC_SETTINGS)], [...bytes('02 02 00 01 C8 00 01 01 10 00 02 01 08 00')]);
  assert.deepEqual([...stopCommand(MEASUREMENT.ecg)], [0x03, 0x00]);
  assert.deepEqual([...stopCommand(MEASUREMENT.acc)], [0x03, 0x02]);
});

test('a start command refuses an unknown setting or a value outside uint16', () => {
  assert.throws(() => startCommand(MEASUREMENT.ecg, { rate: 130 }), /Unknown PMD setting "rate"/);
  assert.throws(() => startCommand(MEASUREMENT.ecg, { sampleRate: 70000 }), /uint16/);
});

test('control-point responses give opcode, measurement and status', () => {
  const ok = parseControlResponse(bytes('F0 02 00 00 00'));
  assert.equal(ok.ok, true);
  assert.equal(ok.opcode, 2);
  assert.equal(ok.measurement, 0);
  assert.equal(ok.statusText, 'success');

  const already = parseControlResponse(bytes('F0 02 02 06'));
  assert.equal(already.ok, false);
  assert.equal(already.statusText, 'already in that state');

  const settings = parseControlResponse(bytes('F0 01 00 00 00 00 01 82 00'));
  assert.deepEqual([...settings.params], [0x00, 0x01, 0x82, 0x00]);

  assert.throws(() => parseControlResponse(bytes('02 00 00 00')), /Not a PMD control-point response/);
});

test('ECG raw type 0 reads signed 24-bit little-endian µV and the uint64 timestamp', () => {
  const values = [1000, -1000, 0, 2 ** 23 - 1, -(2 ** 23)];
  const ts = 2n ** 63n + 12345n; // top bit set: must stay unsigned
  const f = parseFrame(frame(MEASUREMENT.ecg, ts, 0x00, values.flatMap(u24)));
  assert.equal(f.measurement, MEASUREMENT.ecg);
  assert.equal(f.timestamp, ts);
  assert.equal(f.frameType, 0);
  assert.equal(f.compressed, false);
  assert.equal(f.channels, 1);
  assert.deepEqual(f.samples, values);
});

test('accelerometer raw types 0, 1 and 2 read signed x, y, z in 1, 2 and 3 bytes', () => {
  const xyz = [-15, 990, -20, 4, -1, 1003];
  assert.deepEqual(parseFrame(frame(2, 1n, 0x01, xyz.flatMap(u16))).samples, xyz);
  assert.deepEqual(parseFrame(frame(2, 1n, 0x02, xyz.flatMap(u24))).samples, xyz);
  const small = [-15, 99, -20];
  assert.deepEqual(parseFrame(frame(2, 1n, 0x00, small.map((v) => (v + 256) % 256))).samples, small);
});

test('a hand-worked delta frame decodes to the reference sample plus running deltas', () => {
  // Reference (1, 2, 3); one block of width 2, count 2 with deltas (1, -1, 0) and (-2, 1, 1).
  // Packed LSB first: 01 11 00 10 | 01 01 -> 0x8D, 0x05.
  const payload = bytes('01 00 02 00 03 00 02 02 8D 05');
  assert.deepEqual(decodeDeltaFrames(payload, 3, 16), [1, 2, 3, 2, 1, 3, 0, 2, 4]);
});

test('compressed accelerometer type 1 frames decode across several blocks and widths', () => {
  const ref = [-12, 1001, 30];
  const blocks = [
    { width: 3, deltas: [[1, -2, 3], [-4, 0, 1]] },
    { width: 7, deltas: [[63, -64, 5], [-1, 1, 0], [10, -10, 2]] },
    { width: 0, deltas: [[0, 0, 0]] },
  ];
  const payload = [...ref.flatMap(u16)];
  const expected = [...ref];
  for (const { width, deltas } of blocks) {
    payload.push(width, deltas.length, ...packDeltas(deltas.flat(), width));
    for (const d of deltas) {
      const last = expected.slice(-3);
      expected.push(last[0] + d[0], last[1] + d[1], last[2] + d[2]);
    }
  }
  const f = parseFrame(frame(MEASUREMENT.acc, 99n, 0x81, payload));
  assert.equal(f.compressed, true);
  assert.equal(f.frameType, 1);
  assert.deepEqual(f.samples, expected);
});

test('frames that cannot be decoded throw, naming what is wrong', () => {
  assert.throws(() => parseFrame(bytes('00 01 02 03')), /too short/);
  assert.throws(() => parseFrame(frame(MEASUREMENT.ecg, 1n, 0x80, [1, 2, 3])), /Unsupported PMD ECG compressed frame type 0/);
  assert.throws(() => parseFrame(frame(MEASUREMENT.acc, 1n, 0x80, [1, 2, 3])), /Unsupported PMD accelerometer compressed frame type 0/);
  assert.throws(() => parseFrame(frame(9, 1n, 0x00, [1, 2, 3])), /measurement type 9/);
  assert.throws(() => parseFrame(frame(MEASUREMENT.ecg, 1n, 0x00, [1, 2, 3, 4])), /not a non-zero multiple of 3/);
  assert.throws(() => parseFrame(frame(MEASUREMENT.ecg, 1n, 0x00, [])), /not a non-zero multiple of 3/);
  assert.throws(() => decodeDeltaFrames(Uint8Array.of(0, 0, 0, 0, 0, 0, 8, 4, 1), 3, 16), /needs 12 bytes/);
});

test('a PMD timestamp reads as nanoseconds since 2000-01-01 UTC', () => {
  const now = Date.now();
  const ns = BigInt(now - PMD_EPOCH_MS) * 1_000_000n + 250_000n;
  assert.equal(pmdTimeToUnixMs(ns), now + 0.25);
  assert.equal(new Date(PMD_EPOCH_MS).toISOString(), '2000-01-01T00:00:00.000Z');
});
