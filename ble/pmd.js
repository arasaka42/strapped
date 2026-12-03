// Polar Measurement Data (PMD): control-point commands and data-frame parsing.
// Pure functions over bytes; no Bluetooth calls here (ble/connect.js writes and
// subscribes).
//
// Contract, from the plan's "PMD service" and "Data frames" sections and Polar's
// own SDK (polar-ble-sdk, BlePMDClient.kt, PmdDataFrame.kt, EcgData.kt, AccData.kt):
// - A command is [opcode, measurement type, settings...]; each setting is
//   [setting type, count 1, value uint16 LE].
// - The device answers on the control point: [0xF0, opcode, measurement type,
//   status, more, params...]. Status 0 is success.
// - A data frame is [measurement type, timestamp uint64 LE, frame type, payload].
//   Bit 7 of the frame type marks a delta-compressed payload; bits 0..6 are the
//   frame type proper.
// - parseFrame returns samples interleaved by channel (acc: x, y, z), as plain
//   numbers in the stream's unit (ECG µV, acc mG), and the raw timestamp as a
//   BigInt. It throws on a frame it cannot decode, naming the measurement and
//   frame type; it never guesses.
// Which frame types the H10 really sends, ECG signedness, and the timestamp's
// unit and epoch are the plan's "to confirm against real frames" items. The
// layouts here are the SDK's until a captured frame confirms them.

export const PMD_CONTROL = 'fb005c81-02e7-f387-1cad-8acd2d8df0c8';
export const PMD_DATA = 'fb005c82-02e7-f387-1cad-8acd2d8df0c8';

export const MEASUREMENT = Object.freeze({ ecg: 0x00, acc: 0x02 });
export const OPCODE = Object.freeze({ getSettings: 0x01, start: 0x02, stop: 0x03 });
export const SETTING = Object.freeze({ sampleRate: 0x00, resolution: 0x01, range: 0x02 });
export const RESPONSE_CODE = 0xf0;

// Status codes from the SDK's PmdControlPointResponseCode.
export const STATUS = Object.freeze({
  0: 'success', 1: 'invalid opcode', 2: 'invalid measurement type', 3: 'not supported',
  4: 'invalid length', 5: 'invalid parameter', 6: 'already in that state',
  7: 'invalid resolution', 8: 'invalid sample rate', 9: 'invalid range', 10: 'invalid MTU',
  11: 'invalid number of channels', 12: 'invalid state', 13: 'device in charger',
});

// The settings M2 streams with (plan: ECG 130 Hz 14-bit; acc 200 Hz 16-bit ±8 G).
export const ECG_SETTINGS = Object.freeze({ sampleRate: 130, resolution: 14 });
export const ACC_SETTINGS = Object.freeze({ sampleRate: 200, resolution: 16, range: 8 });

// PMD timestamps count from 2000-01-01T00:00:00Z (plan, to confirm in M2).
export const PMD_EPOCH_MS = Date.UTC(2000, 0, 1);

export function startCommand(measurement, settings) {
  const bytes = [OPCODE.start, measurement];
  for (const [name, value] of Object.entries(settings)) {
    if (!(name in SETTING)) throw new RangeError(`Unknown PMD setting "${name}"; expected ${Object.keys(SETTING).join(', ')}`);
    if (!Number.isInteger(value) || value < 0 || value > 0xffff) throw new RangeError(`PMD setting ${name}=${value} must be a uint16`);
    bytes.push(SETTING[name], 1, value & 0xff, value >> 8);
  }
  return Uint8Array.from(bytes);
}

export function stopCommand(measurement) {
  return Uint8Array.of(OPCODE.stop, measurement);
}

// Parses a control-point indication. Throws if byte 0 is not the response code.
export function parseControlResponse(bytes) {
  if (bytes.length < 4 || bytes[0] !== RESPONSE_CODE) {
    throw new RangeError(`Not a PMD control-point response: ${hex(bytes)} (expected F0 opcode type status)`);
  }
  const status = bytes[3];
  return {
    opcode: bytes[1],
    measurement: bytes[2],
    status,
    statusText: STATUS[status] ?? `unknown status ${status}`,
    ok: status === 0,
    more: status === 0 && bytes.length > 4 && bytes[4] !== 0,
    params: status === 0 && bytes.length > 5 ? bytes.slice(5) : new Uint8Array(0),
  };
}

// Raw (uncompressed) layouts: bytes per channel value, channels, measurement unit.
const RAW = {
  [MEASUREMENT.ecg]: { 0: { bytes: 3, channels: 1 } },
  [MEASUREMENT.acc]: { 0: { bytes: 1, channels: 3 }, 1: { bytes: 2, channels: 3 }, 2: { bytes: 3, channels: 3 } },
};
// Delta-compressed layouts: reference-sample resolution in bits, channels.
// (The SDK's compressed acc type 0 arrives in G with a scale factor; it is not
// an H10 type, so it is left out and throws.)
const DELTA = {
  [MEASUREMENT.acc]: { 1: { resolution: 16, channels: 3 } },
};

const NAMES = { [MEASUREMENT.ecg]: 'ECG', [MEASUREMENT.acc]: 'accelerometer' };

export function parseFrame(bytes) {
  if (bytes.length < 10) throw new RangeError(`PMD frame too short: ${bytes.length} bytes, need at least 10 (${hex(bytes)})`);
  const measurement = bytes[0];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const timestamp = view.getBigUint64(1, true);
  const compressed = (bytes[9] & 0x80) !== 0;
  const frameType = bytes[9] & 0x7f;
  const payload = bytes.subarray(10);
  const name = NAMES[measurement] ?? `measurement type ${measurement}`;
  const label = `${name} ${compressed ? 'compressed' : 'raw'} frame type ${frameType}`;

  let channels;
  let samples;
  if (compressed) {
    const layout = DELTA[measurement]?.[frameType];
    if (!layout) throw new RangeError(`Unsupported PMD ${label}`);
    channels = layout.channels;
    samples = decodeDeltaFrames(payload, layout.channels, layout.resolution);
  } else {
    const layout = RAW[measurement]?.[frameType];
    if (!layout) throw new RangeError(`Unsupported PMD ${label}`);
    channels = layout.channels;
    samples = readSignedLE(payload, layout.bytes, layout.channels, label);
  }
  return { measurement, timestamp, frameType, compressed, channels, samples };
}

// Fixed-width signed little-endian values, interleaved by channel.
function readSignedLE(payload, width, channels, label) {
  const step = width * channels;
  if (payload.length === 0 || payload.length % step !== 0) {
    throw new RangeError(`PMD ${label}: payload of ${payload.length} bytes is not a non-zero multiple of ${step}`);
  }
  const out = new Array(payload.length / width);
  for (let i = 0, o = 0; o < payload.length; i++, o += width) {
    let v = 0;
    for (let b = width - 1; b >= 0; b--) v = v * 256 + payload[o + b];
    const top = 2 ** (8 * width);
    out[i] = v >= top / 2 ? v - top : v;
  }
  return out;
}

// Delta-compressed payload: one reference sample (each channel a signed LE value
// of ceil(resolution / 8) bytes), then blocks of [delta bit width, sample count,
// packed deltas]. Deltas are signed, `width` bits each, packed least significant
// bit first, interleaved by channel; each sample is the previous one plus its delta.
export function decodeDeltaFrames(payload, channels, resolution) {
  const refBytes = Math.ceil(resolution / 8);
  if (payload.length < refBytes * channels) {
    throw new RangeError(`Delta frame of ${payload.length} bytes is shorter than its reference sample (${refBytes * channels} bytes)`);
  }
  const out = [];
  let offset = 0;
  for (let c = 0; c < channels; c++, offset += refBytes) {
    let v = 0;
    for (let b = refBytes - 1; b >= 0; b--) v = v * 256 + payload[offset + b];
    out.push(signExtend(v % 2 ** resolution, resolution));
  }
  while (offset < payload.length) {
    if (offset + 2 > payload.length) throw new RangeError(`Delta frame ends inside a block header at byte ${offset}`);
    const width = payload[offset];
    const count = payload[offset + 1];
    offset += 2;
    const bits = width * count * channels;
    const length = Math.ceil(bits / 8);
    if (offset + length > payload.length) {
      throw new RangeError(`Delta block at byte ${offset - 2} needs ${length} bytes, ${payload.length - offset} left`);
    }
    let bit = offset * 8;
    for (let s = 0; s < count; s++) {
      for (let c = 0; c < channels; c++) {
        let d = 0;
        for (let k = 0; k < width; k++, bit++) {
          if (payload[bit >> 3] & (1 << (bit & 7))) d += 2 ** k;
        }
        out.push(out[out.length - channels] + signExtend(d, width));
      }
    }
    offset += length;
  }
  return out;
}

function signExtend(v, bits) {
  return v >= 2 ** (bits - 1) ? v - 2 ** bits : v;
}

// Unix ms of a PMD timestamp, read as nanoseconds since PMD_EPOCH_MS.
export function pmdTimeToUnixMs(timestamp) {
  return PMD_EPOCH_MS + Number(timestamp / 1000n) / 1000;
}

const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ');
