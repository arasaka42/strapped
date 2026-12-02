// Heart Rate Measurement parser (GATT characteristic 0x2A37, Heart Rate Service 0x180D).
//
// Contract: parseHeartRate(bytes) takes one notification's value, as a DataView
// (what Web Bluetooth delivers) or a Uint8Array, and returns
//   { hr, contact, energyKj, rr }
// - hr: heart rate in bpm, from an 8-bit or 16-bit field (flags bit 0).
// - contact: true or false when the sensor reports skin contact (flags bit 2 set),
//   null when it does not support contact detection.
// - energyKj: accumulated energy in kJ when present (flags bit 3), else null.
// - rr: RR intervals in 1/1024 s ticks, in the order they appear on the wire;
//   empty when flags bit 4 is clear. Convert with rrTicksToMs.
// Multi-byte fields are little-endian. A payload too short for its flags, or with
// an odd byte left in the RR field, throws a RangeError; the caller decides what
// to do with a malformed notification. The function is pure: no state, no I/O.
//
// Source: Bluetooth SIG Heart Rate Service v1.0, section 3.1.1.

export const HEART_RATE_SERVICE = 0x180d;
export const HEART_RATE_MEASUREMENT = 0x2a37;

const HR_16_BIT = 0x01;
const CONTACT_DETECTED = 0x02;
const CONTACT_SUPPORTED = 0x04;
const ENERGY_PRESENT = 0x08;
const RR_PRESENT = 0x10;

export function parseHeartRate(bytes) {
  const view = toView(bytes);
  const need = (offset, size, field) => {
    if (offset + size > view.byteLength) {
      throw new RangeError(
        `Heart Rate Measurement too short: ${view.byteLength} bytes, ${field} needs ${offset + size}`);
    }
  };

  need(0, 1, 'flags');
  const flags = view.getUint8(0);
  let offset = 1;

  let hr;
  if (flags & HR_16_BIT) {
    need(offset, 2, '16-bit HR');
    hr = view.getUint16(offset, true);
    offset += 2;
  } else {
    need(offset, 1, '8-bit HR');
    hr = view.getUint8(offset);
    offset += 1;
  }

  const contact = flags & CONTACT_SUPPORTED ? Boolean(flags & CONTACT_DETECTED) : null;

  let energyKj = null;
  if (flags & ENERGY_PRESENT) {
    need(offset, 2, 'energy expended');
    energyKj = view.getUint16(offset, true);
    offset += 2;
  }

  const rr = [];
  if (flags & RR_PRESENT) {
    const left = view.byteLength - offset;
    if (left % 2 !== 0) {
      throw new RangeError(`Heart Rate Measurement RR field has an odd length: ${left} bytes`);
    }
    for (; offset < view.byteLength; offset += 2) {
      rr.push(view.getUint16(offset, true));
    }
  }

  return { hr, contact, energyKj, rr };
}

// RR ticks (1/1024 s) to milliseconds, unrounded.
export function rrTicksToMs(ticks) {
  return (ticks * 1000) / 1024;
}

function toView(bytes) {
  if (bytes instanceof DataView) return bytes;
  if (bytes instanceof Uint8Array) return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  throw new TypeError('parseHeartRate expects a DataView or Uint8Array');
}
