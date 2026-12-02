import { test } from 'node:test';
import assert from 'node:assert/strict';
import { connectH10, REQUEST_OPTIONS, PMD_SERVICE } from '../ble/connect.js';

// A fake navigator.bluetooth with one H10. `battery` is a percent, or null for no Battery service.
function fakeBluetooth({ battery = 87, cancel = false } = {}) {
  const calls = { requestOptions: null, notificationsStarted: false, disconnected: false };
  const measurement = new EventTarget();
  measurement.startNotifications = async () => { calls.notificationsStarted = true; };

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
  return { bluetooth, calls, notify };
}

const collector = () => {
  const seen = { measurements: [], battery: undefined, disconnects: 0 };
  return {
    seen,
    handlers: {
      onMeasurement: (bytes, at) => seen.measurements.push({ bytes: [...bytes], at }),
      onBattery: (p) => { seen.battery = p; },
      onDisconnect: () => { seen.disconnects += 1; },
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
