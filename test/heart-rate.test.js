import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHeartRate, rrTicksToMs } from '../ble/heart-rate.js';

const bytes = (...b) => new Uint8Array(b);
const view = (...b) => new DataView(new Uint8Array(b).buffer);

test('8-bit HR, no RR, contact not supported', () => {
  assert.deepEqual(parseHeartRate(bytes(0x00, 72)),
    { hr: 72, contact: null, energyKj: null, rr: [] });
});

test('8-bit HR with one RR', () => {
  assert.deepEqual(parseHeartRate(bytes(0x10, 60, 0x00, 0x04)),
    { hr: 60, contact: null, energyKj: null, rr: [1024] });
});

test('16-bit HR, no RR: 300 bpm reads as 300, not as the low byte 44', () => {
  assert.deepEqual(parseHeartRate(bytes(0x01, 0x2c, 0x01)),
    { hr: 300, contact: null, energyKj: null, rr: [] });
});

test('16-bit HR with two RR in wire order', () => {
  assert.deepEqual(parseHeartRate(bytes(0x11, 72, 0x00, 0x55, 0x03, 0x60, 0x03)),
    { hr: 72, contact: null, energyKj: null, rr: [853, 864] });
});

test('contact supported and detected', () => {
  assert.equal(parseHeartRate(bytes(0x06, 70)).contact, true);
});

test('contact supported and not detected', () => {
  assert.equal(parseHeartRate(bytes(0x04, 70)).contact, false);
});

test('energy expended is read and skipped before RR', () => {
  assert.deepEqual(parseHeartRate(bytes(0x18, 80, 0x10, 0x00, 0x00, 0x04)),
    { hr: 80, contact: null, energyKj: 16, rr: [1024] });
});

test('16-bit HR with energy expended and RR', () => {
  assert.deepEqual(parseHeartRate(bytes(0x19, 0x2c, 0x01, 0xff, 0xff, 0x00, 0x02)),
    { hr: 300, contact: null, energyKj: 65535, rr: [512] });
});

test('flag bit 4 set with no RR bytes gives an empty list', () => {
  assert.deepEqual(parseHeartRate(bytes(0x10, 60)).rr, []);
});

test('H10-style flags 0x16: contact detected, 8-bit HR, RR present', () => {
  assert.deepEqual(parseHeartRate(bytes(0x16, 64, 0xc0, 0x03)),
    { hr: 64, contact: true, energyKj: null, rr: [960] });
});

test('accepts a DataView, as Web Bluetooth delivers', () => {
  assert.equal(parseHeartRate(view(0x00, 55)).hr, 55);
});

test('accepts a Uint8Array that is a slice of a larger buffer', () => {
  const big = bytes(0xaa, 0xbb, 0x10, 61, 0x00, 0x04, 0xcc);
  assert.deepEqual(parseHeartRate(big.subarray(2, 6)),
    { hr: 61, contact: null, energyKj: null, rr: [1024] });
});

test('empty payload throws', () => {
  assert.throws(() => parseHeartRate(bytes()), RangeError);
});

test('16-bit flag with one HR byte throws', () => {
  assert.throws(() => parseHeartRate(bytes(0x01, 72)), RangeError);
});

test('energy flag with a truncated energy field throws', () => {
  assert.throws(() => parseHeartRate(bytes(0x08, 72, 0x10)), RangeError);
});

test('odd byte in the RR field throws', () => {
  assert.throws(() => parseHeartRate(bytes(0x10, 72, 0x00, 0x04, 0x01)), RangeError);
});

test('rejects input that is not bytes', () => {
  assert.throws(() => parseHeartRate([0x00, 72]), TypeError);
});

test('rrTicksToMs converts 1/1024 s ticks to ms', () => {
  assert.equal(rrTicksToMs(1024), 1000);
  assert.equal(rrTicksToMs(512), 500);
  assert.equal(rrTicksToMs(0), 0);
});
