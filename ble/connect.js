// Connect to a Polar H10, stream Heart Rate Measurement notifications, and open
// the PMD service for ECG and accelerometer streams.
//
// Contract: connectH10(bluetooth, handlers) must be called from a user gesture
// (a click), because Chrome only opens its device chooser from one. `bluetooth`
// is navigator.bluetooth, passed in so tests can supply a fake.
// handlers:
//   onMeasurement(bytes, receivedAt) — every 0x2A37 notification as a Uint8Array
//     copy of the raw value, with Date.now() at receipt. Parsing is the caller's.
//   onBattery(percent | null) — once after connect; null when the strap has no
//     Battery service (0x180F) or the read fails.
//   onDisconnect() — when the GATT link drops, for any reason.
//   onPmdFrame(bytes, receivedAt) — optional; every PMD data notification as a
//     Uint8Array copy, with Date.now() at receipt. Parsing is the caller's.
// Resolves to { name, disconnect(), pmd } once notifications are started; rejects
// if the chooser is cancelled or any Heart Rate GATT step fails. No reconnect: a
// dropped link stays dropped until the caller connects again.
//
// pmd is null when the strap has no PMD service, else { command(bytes) }:
// writes one control-point command (ble/pmd.js builds them) and resolves to the
// parsed response (parseControlResponse) once the matching indication arrives.
// Rejects when the status is not success, naming the status, or when no answer
// comes within PMD_TIMEOUT_MS. Commands are sent one at a time, in call order.
//
// Sequence (plan, Connection sequence): Heart Rate notifications, then the PMD
// control point's indications, then PMD data notifications. Starting a stream
// is the caller's, after skin contact.

import { PMD_CONTROL, PMD_DATA, parseControlResponse } from './pmd.js';

export const PMD_SERVICE = 'fb005c80-02e7-f387-1cad-8acd2d8df0c8';
export const PMD_TIMEOUT_MS = 5000;

export const REQUEST_OPTIONS = Object.freeze({
  filters: [{ namePrefix: 'Polar H10' }],
  optionalServices: ['heart_rate', 'battery_service', PMD_SERVICE],
});

const copyOf = (value) => new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));

export async function connectH10(bluetooth, { onMeasurement, onBattery, onDisconnect, onPmdFrame = () => {} }) {
  const device = await bluetooth.requestDevice(REQUEST_OPTIONS);
  device.addEventListener('gattserverdisconnected', () => onDisconnect());
  const server = await device.gatt.connect();

  const hrService = await server.getPrimaryService('heart_rate');
  const measurement = await hrService.getCharacteristic('heart_rate_measurement');
  measurement.addEventListener('characteristicvaluechanged', (event) => {
    onMeasurement(copyOf(event.target.value), Date.now());
  });
  await measurement.startNotifications();

  const pmd = await openPmd(server, onPmdFrame);

  onBattery(await readBattery(server));

  return {
    name: device.name,
    disconnect: () => device.gatt.disconnect(),
    pmd,
  };
}

async function openPmd(server, onPmdFrame) {
  let service;
  try {
    service = await server.getPrimaryService(PMD_SERVICE);
  } catch {
    return null;
  }
  const control = await service.getCharacteristic(PMD_CONTROL);
  let waiting = null; // { opcode, measurement, resolve, reject, timer }
  control.addEventListener('characteristicvaluechanged', (event) => {
    if (!waiting) return;
    let response;
    try {
      response = parseControlResponse(copyOf(event.target.value));
    } catch {
      return;
    }
    if (response.opcode !== waiting.opcode || response.measurement !== waiting.measurement) return;
    const { resolve, reject, timer } = waiting;
    waiting = null;
    clearTimeout(timer);
    if (response.ok) resolve(response);
    else reject(new Error(`PMD command ${response.opcode} for measurement ${response.measurement} failed: ${response.statusText} (status ${response.status})`));
  });
  await control.startNotifications();

  const data = await service.getCharacteristic(PMD_DATA);
  data.addEventListener('characteristicvaluechanged', (event) => {
    onPmdFrame(copyOf(event.target.value), Date.now());
  });
  await data.startNotifications();

  let queue = Promise.resolve();
  const send = (bytes) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      waiting = null;
      reject(new Error(`PMD command ${bytes[0]} for measurement ${bytes[1]}: no answer within ${PMD_TIMEOUT_MS} ms`));
    }, PMD_TIMEOUT_MS);
    waiting = { opcode: bytes[0], measurement: bytes[1], resolve, reject, timer };
    const write = control.writeValueWithResponse ? control.writeValueWithResponse(bytes) : control.writeValue(bytes);
    write.catch((err) => {
      clearTimeout(timer);
      waiting = null;
      reject(err);
    });
  });

  return {
    command(bytes) {
      const result = queue.then(() => send(bytes));
      queue = result.catch(() => {});
      return result;
    },
  };
}

async function readBattery(server) {
  try {
    const service = await server.getPrimaryService('battery_service');
    const level = await service.getCharacteristic('battery_level');
    const value = await level.readValue();
    return value.getUint8(0);
  } catch {
    return null;
  }
}
