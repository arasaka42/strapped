import { test } from 'node:test';
import assert from 'node:assert/strict';
import { posture, H10_AXES } from '../dsp/posture.js';

const FS = 200;
const WINDOW_S = 10; // the plan's posture window

// Seeded random numbers so every run is the same (mulberry32), plus a normal draw.
function rng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
}

const deg = (d) => (d * Math.PI) / 180;

// One window in mG, from where "away from the ground" points in body terms
// ({ up, forward, left }, a unit vector), written into sensor axes by H10_AXES.
// `bounce` adds a 2 Hz up-and-down movement of that many mG, as in walking.
function windowFrom(body, { bounce = 0, noise = 15, seed = 1 } = {}) {
  const normal = rng(seed);
  const axes = [[], [], []];
  for (let i = 0; i < WINDOW_S * FS; i++) {
    const s = [0, 0, 0];
    const lift = bounce * Math.sin((2 * Math.PI * 2 * i) / FS);
    for (const part of ['up', 'forward', 'left']) {
      const [axis, sign] = H10_AXES[part];
      s[axis] += sign * (1000 * body[part] + (part === 'up' ? lift : 0));
    }
    for (let k = 0; k < 3; k++) axes[k].push(s[k] + noise * normal());
  }
  return axes;
}

// A scripted sit, lie and stand session (plan, Metrics, Posture), one window each.
const script = [
  ['standing', { up: 1, forward: 0, left: 0 }, {}, 'upright'],
  ['sitting, leaning back 30 degrees', { up: Math.cos(deg(30)), forward: Math.sin(deg(30)), left: 0 }, {}, 'upright'],
  ['walking', { up: 1, forward: 0, left: 0 }, { bounce: 300 }, 'upright'],
  ['lying on the back', { up: 0, forward: 1, left: 0 }, {}, 'back'],
  ['propped up 30 degrees on pillows', { up: Math.sin(deg(30)), forward: Math.cos(deg(30)), left: 0 }, {}, 'back'],
  ['lying on the left side', { up: 0, forward: 0, left: -1 }, {}, 'left'],
  ['lying on the right side', { up: 0, forward: 0, left: 1 }, {}, 'right'],
  ['lying on the front', { up: 0, forward: -1, left: 0 }, {}, 'front'],
  ['half-turned onto the left side', { up: 0, forward: Math.cos(deg(60)), left: -Math.sin(deg(60)) }, {}, 'left'],
];

test('a scripted sit, lie and stand session reads one posture per window', () => {
  const got = script.map(([, body, opts], k) => posture(...windowFrom(body, { ...opts, seed: k + 1 })).posture);
  assert.deepEqual(got, script.map(([, , , want]) => want));
});

test('the same session read with the strap turned a quarter turn fails', () => {
  // Swapping the up and left axes is what a wrong axis assumption looks like.
  const turned = { up: H10_AXES.left, forward: H10_AXES.forward, left: H10_AXES.up };
  const got = script.map(([, body, opts], k) => posture(...windowFrom(body, { ...opts, seed: k + 1 }), turned).posture);
  assert.notDeepEqual(got, script.map(([, , , want]) => want));
});

test('direction cosines: standing reads up 1, forward 0, left 0', () => {
  const got = posture([-1000, -1000], [0, 0], [0, 0]);
  assert.deepEqual(got, { posture: 'upright', up: 1, forward: 0, left: 0 });
});

test('an empty or zero window has no posture', () => {
  assert.equal(posture([], [], []).posture, null);
  assert.equal(posture([0], [0], [0]).posture, null);
});
