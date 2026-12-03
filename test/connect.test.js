import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectH10, REQUEST_OPTIONS, PMD_SERVICE, PMD_TIMEOUT_MS } from '../ble/connect.js';
import { PMD_CONTROL, PMD_DATA, MEASUREMENT, ECG_SETTINGS, startCommand, stopCommand } from '../ble/pmd.js';

// A fake navigator.bluetooth with one H10. `battery` is a percent, or null for no Battery service.
// `pmd` false leaves out the PMD service; `answer(bytes)` returns the control-point
// response to indicate for a written command, or null for none.
function fakeBluetooth({ battery = 87, cancel = false, pmd = false, answer = (b) => [0xf0, b[0], b[1], 0x00, 0x00] } = {}) {
  const calls = { requestOptions: null, notificationsStarted: false, disconnected: false, order: [], written: [] };
  const measurement = new EventTarget();
  measurement.startNotifications = async () => { calls.notificationsStarted = true; calls.order.push('hr'); };

  const services = {
    heart_rate: { getCharacteristic: async (name) => {
      assert.equal(name, 'heart_rate_measurement');
      return measurement;
    } },
  };
  if (battery !== null) {
    services.battery_service = { getCharacteristic: async () => ({
      readValue: async () => new DataView(new Uint8Array([battery]).buffer),
    }) };
  }

  const control = new EventTarget();
  const data = new EventTarget();
  const indicate = (target, payload) => {
    const buf = new Uint8Array([0xee, ...payload, 0xee]).buffer;
    target.value = new DataView(buf, 1, payload.length);
    target.dispatchEvent(new Event('characteristicvaluechanged'));
  };
  if (pmd) {
    control.startNotifications = async () => { calls.order.push('pmd-control'); };
    data.startNotifications = async () => { calls.order.push('pmd-data'); };
    control.writeValueWithResponse = async (bytes) => {
      calls.written.push([...bytes]);
      const response = answer(bytes);
      if (response) setTimeout(() => indicate(control, response), 0);
    };
    services[PMD_SERVICE] = { getCharacteristic: async (uuid) => {
      if (uuid === PMD_CONTROL) return control;
      if (uuid === PMD_DATA) return data;
      throw new Error(`NotFoundError: ${uuid}`);
    } };
  }

  const device = new EventTarget();
  device.name = 'Polar H10 ABCD1234';
  device.gatt = {
    connect: async () => ({
      getPrimaryService: async (name) => {
        if (!services[name]) throw new Error(`NotFoundError: ${name}`);
        return services[name];
      },
    }),
    disconnect: () => { calls.disconnected = true; device.dispatchEvent(new Event('gattserverdisconnected')); },
  };

  const bluetooth = {
    requestDevice: async (options) => {
      calls.requestOptions = options;
      if (cancel) throw new Error('NotFoundError: User cancelled the requestDevice() chooser.');
      return device;
    },
  };

  // Deliver one notification whose DataView is a window into a larger buffer, as a real stack may.
  const notify = (...payload) => {
    const buf = new Uint8Array([0xee, ...payload, 0xee]).buffer;
    measurement.value = new DataView(buf, 1, payload.length);
    measurement.dispatchEvent(new Event('characteristicvaluechanged'));
  };
  return { bluetooth, calls, notify, frame: (...payload) => indicate(data, payload), indicateControl: (...p) => indicate(control, p) };
}

const collector = () => {
  const seen = { measurements: [], battery: undefined, disconnects: 0 };
  return {
    seen,
    handlers: {
      onMeasurement: (bytes, at) => seen.measurements.push({ bytes: [...bytes], at }),
      onBattery: (p) => { seen.battery = p; },
      onDisconnect: () => { seen.disconnects += 1; },
      onPmdFrame: (bytes, at) => { (seen.frames ??= []).push({ bytes: [...bytes], at }); },
    },
  };
};

test('requests H10 by name prefix with Heart Rate, Battery and PMD services', async () => {
  const { bluetooth, calls } = fakeBluetooth();
  await connectH10(bluetooth, collector().handlers);
  assert.deepEqual(calls.requestOptions, {
    filters: [{ namePrefix: 'Polar H10' }],
    optionalServices: ['heart_rate', 'battery_service', PMD_SERVICE],
  });
  assert.equal(calls.requestOptions, REQUEST_OPTIONS);
});

test('starts notifications and passes each raw value with its receipt time', async () => {
  const { bluetooth, calls, notify } = fakeBluetooth();
  const { seen, handlers } = collector();
  const before = Date.now();
  const link = await connectH10(bluetooth, handlers);
  notify(0x16, 64, 0xc0, 0x03);
  assert.equal(calls.notificationsStarted, true);
  assert.equal(link.name, 'Polar H10 ABCD1234');
  assert.deepEqual(seen.measurements.map((m) => m.bytes), [[0x16, 64, 0xc0, 0x03]]);
  assert.ok(seen.measurements[0].at >= before && seen.measurements[0].at <= Date.now());
});

test('reports the battery level when the Battery service exists', async () => {
  const { bluetooth } = fakeBluetooth({ battery: 87 });
  const { seen, handlers } = collector();
  await connectH10(bluetooth, handlers);
  assert.equal(seen.battery, 87);
});

test('reports null battery when the Battery service is missing', async () => {
  const { bluetooth } = fakeBluetooth({ battery: null });
  const { seen, handlers } = collector();
  await connectH10(bluetooth, handlers);
  assert.equal(seen.battery, null);
});

test('disconnect() drops the link and fires onDisconnect', async () => {
  const { bluetooth, calls } = fakeBluetooth();
  const { seen, handlers } = collector();
  const link = await connectH10(bluetooth, handlers);
  link.disconnect();
  assert.equal(calls.disconnected, true);
  assert.equal(seen.disconnects, 1);
});

test('a cancelled chooser rejects and calls no handler', async () => {
  const { bluetooth } = fakeBluetooth({ cancel: true });
  const { seen, handlers } = collector();
  await assert.rejects(connectH10(bluetooth, handlers), /cancelled/);
  assert.equal(seen.battery, undefined);
  assert.equal(seen.measurements.length, 0);
});

test('without a PMD service the link still connects, with pmd null', async () => {
  const { bluetooth } = fakeBluetooth({ pmd: false });
  const link = await connectH10(bluetooth, collector().handlers);
  assert.equal(link.pmd, null);
});

test('opens Heart Rate, then PMD control indications, then PMD data, and passes each frame on', async () => {
  const { bluetooth, calls, frame } = fakeBluetooth({ pmd: true });
  const { seen, handlers } = collector();
  const link = await connectH10(bluetooth, handlers);
  assert.deepEqual(calls.order, ['hr', 'pmd-control', 'pmd-data']);
  assert.equal(calls.written.length, 0, 'no stream starts before the caller asks (after skin contact)');
  frame(0x00, 1, 2, 3, 4, 5, 6, 7, 8, 0x00, 0xe8, 0x03, 0x00);
  assert.deepEqual(seen.frames.map((f) => f.bytes), [[0x00, 1, 2, 3, 4, 5, 6, 7, 8, 0x00, 0xe8, 0x03, 0x00]]);
  assert.ok(link.pmd);
});

test('a PMD command writes its bytes and resolves on the matching success response', async () => {
  const { bluetooth, calls } = fakeBluetooth({ pmd: true });
  const link = await connectH10(bluetooth, collector().handlers);
  const start = startCommand(MEASUREMENT.ecg, ECG_SETTINGS);
  const response = await link.pmd.command(start);
  assert.deepEqual(calls.written, [[...start]]);
  assert.equal(response.ok, true);
  assert.equal(response.measurement, MEASUREMENT.ecg);
});

test('commands run one at a time, each answered in order', async () => {
  const { bluetooth, calls } = fakeBluetooth({ pmd: true });
  const link = await connectH10(bluetooth, collector().handlers);
  const results = await Promise.all([
    link.pmd.command(stopCommand(MEASUREMENT.ecg)),
    link.pmd.command(stopCommand(MEASUREMENT.acc)),
  ]);
  assert.deepEqual(calls.written, [[0x03, 0x00], [0x03, 0x02]]);
  assert.deepEqual(results.map((r) => [r.opcode, r.measurement]), [[3, 0], [3, 2]]);
});

test('a non-success status rejects, naming the status', async () => {
  const { bluetooth } = fakeBluetooth({ pmd: true, answer: (b) => [0xf0, b[0], b[1], 0x06] });
  const link = await connectH10(bluetooth, collector().handlers);
  await assert.rejects(link.pmd.command(stopCommand(MEASUREMENT.ecg)), /already in that state \(status 6\)/);
});

test('a command with no answer rejects after the timeout, and the next command still runs', async (t) => {
  let silent = true;
  const { bluetooth, calls } = fakeBluetooth({ pmd: true, answer: (b) => (silent ? null : [0xf0, b[0], b[1], 0x00]) });
  const link = await connectH10(bluetooth, collector().handlers);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const first = link.pmd.command(stopCommand(MEASUREMENT.ecg));
  await Promise.resolve();
  t.mock.timers.tick(PMD_TIMEOUT_MS);
  await assert.rejects(first, /no answer within/);
  t.mock.timers.reset();
  silent = false;
  const second = await link.pmd.command(stopCommand(MEASUREMENT.acc));
  assert.equal(second.ok, true);
  assert.equal(calls.written.length, 2);
});
