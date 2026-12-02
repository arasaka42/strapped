// Connect to a Polar H10 and stream Heart Rate Measurement notifications.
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
// Resolves to { name, disconnect() } once notifications are started; rejects if
// the chooser is cancelled or any GATT step fails. No reconnect: a dropped link
// stays dropped until the caller connects again.
//
// Both the Heart Rate and PMD services are requested up front (plan: connection
// sequence) so M2 can open PMD without a second permission prompt.

export const PMD_SERVICE = 'fb005c80-02e7-f387-1cad-8acd2d8df0c8';

export const REQUEST_OPTIONS = Object.freeze({
  filters: [{ namePrefix: 'Polar H10' }],
  optionalServices: ['heart_rate', 'battery_service', PMD_SERVICE],
});

export async function connectH10(bluetooth, { onMeasurement, onBattery, onDisconnect }) {
  const device = await bluetooth.requestDevice(REQUEST_OPTIONS);
  device.addEventListener('gattserverdisconnected', () => onDisconnect());
  const server = await device.gatt.connect();

  const hrService = await server.getPrimaryService('heart_rate');
  const measurement = await hrService.getCharacteristic('heart_rate_measurement');
  measurement.addEventListener('characteristicvaluechanged', (event) => {
    const value = event.target.value;
    const copy = new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
    onMeasurement(copy, Date.now());
  });
  await measurement.startNotifications();

  onBattery(await readBattery(server));

  return {
    name: device.name,
    disconnect: () => device.gatt.disconnect(),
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
