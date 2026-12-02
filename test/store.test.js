import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../store/db.js';
import { chunkFrames, frameTime, STREAMS } from '../store/chunks.js';
import { exportCsv, importCsv } from '../io/csv.js';

// Minimal in-memory IndexedDB stand-in: just the calls store/db.js makes.
// Values are stored and returned by structured clone, as the browser does.
// Requests succeed on a microtask; a transaction completes on the next macrotask.
function fakeIndexedDB() {
  const databases = new Map();
  const typeRank = (k) => (typeof k === 'number' ? 0 : typeof k === 'string' ? 1 : Array.isArray(k) ? 2 : -1);
  const cmp = (a, b) => {
    const ra = typeRank(a);
    const rb = typeRank(b);
    if (ra < 0 || rb < 0) throw new Error(`fake IndexedDB: unsupported key ${a} / ${b}`);
    if (ra !== rb) return ra - rb;
    if (ra < 2) return a < b ? -1 : a > b ? 1 : 0;
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const c = cmp(a[i], b[i]);
      if (c !== 0) return c;
    }
    return a.length - b.length;
  };
  class KeyRange {
    constructor(lower, upper) { this.lower = lower; this.upper = upper; }
    static bound(lower, upper) { return new KeyRange(lower, upper); }
    includes(k) { return cmp(k, this.lower) >= 0 && cmp(k, this.upper) <= 0; }
  }
  const matches = (query, key) => (query instanceof KeyRange ? query.includes(key) : cmp(query, key) === 0);

  const later = (fn) => {
    const r = { result: undefined, error: null, onsuccess: null, onerror: null };
    queueMicrotask(() => {
      try { r.result = fn(); r.onsuccess?.(); } catch (e) { r.error = e; r.onerror?.(); }
    });
    return r;
  };

  function objectStore(rows, keyPath) {
    const keyOf = (v) => (Array.isArray(keyPath) ? keyPath.map((p) => v[p]) : v[keyPath]);
    const sorted = () => [...rows.values()].sort((a, b) => cmp(a.key, b.key));
    return {
      put: (value) => later(() => {
        const key = keyOf(value);
        rows.set(JSON.stringify(key), { key, value: structuredClone(value) });
        return key;
      }),
      get: (key) => later(() => structuredClone(rows.get(JSON.stringify(key))?.value)),
      getAll: (query) => later(() => sorted().filter((r) => query === undefined || matches(query, r.key))
        .map((r) => structuredClone(r.value))),
      delete: (query) => later(() => {
        for (const [k, r] of rows) if (matches(query, r.key)) rows.delete(k);
      }),
    };
  }

  const indexedDB = {
    open(name) {
      const req = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
      setTimeout(() => {
        let stores = databases.get(name);
        const fresh = !stores;
        if (fresh) databases.set(name, (stores = new Map()));
        req.result = {
          objectStoreNames: { contains: (n) => stores.has(n) },
          createObjectStore: (n, { keyPath }) => { stores.set(n, { rows: new Map(), keyPath }); },
          transaction(names) {
            const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
            tx.objectStore = (n) => {
              if (!names.includes(n)) throw new Error(`fake IndexedDB: ${n} is not in this transaction`);
              return objectStore(stores.get(n).rows, stores.get(n).keyPath);
            };
            setTimeout(() => tx.oncomplete?.());
            return tx;
          },
          close() {},
        };
        if (fresh) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
  return { indexedDB, IDBKeyRange: KeyRange };
}

// Deterministic pseudo-random numbers in [0, 1).
function lcg(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

// A synthetic 10-minute session, computed at run time. It starts 12.345678 s into
// a minute, so it spans 11 wall-clock minutes and later chunks start on fractional
// ms, which a lossy time format would break. ECG has a 2-second gap inside one
// minute, so it has one extra chunk.
function syntheticSession() {
  const start = Math.floor(Date.now() / 60000) * 60000 - 3600000 + 12345.678;
  const end = start + 600000;
  const rand = lcg(42);
  const frames = {};

  const regular = (stream, gaps, fill) => {
    const { rateHz, columns } = STREAMS[stream];
    const times = [];
    const values = [];
    for (let i = 0; frameTime(start, i, rateHz) < end; i++) {
      const t = frameTime(start, i, rateHz);
      if (gaps.some(([a, b]) => t >= a && t < b)) continue;
      times.push(t);
      for (let c = 0; c < columns.length; c++) values.push(fill(i, c));
    }
    frames[stream] = { times: Float64Array.from(times), values: STREAMS[stream].type.from(values) };
  };
  regular('ecg', [[start + 250000, start + 252000]], (i) => Math.round(1500 * Math.sin(i / 9) + 300 * (rand() - 0.5)));
  regular('acc', [], (i, c) => Math.round([30, -980, 120][c] + 200 * (rand() - 0.5)));

  const hr = [];
  const rr = [];
  for (let t = start + 400; t < end; t += 950 + Math.round(100 * rand())) {
    hr.push(t, 50 + Math.round(30 * rand()));
    const beats = Math.floor(rand() * 3);
    for (let b = 0; b < beats; b++) rr.push(t, (Math.round(700 + 400 * rand()) * 1000) / 1024);
  }
  for (const [stream, flat] of [['hr', hr], ['rr', rr]]) {
    const values = Float64Array.from(flat);
    frames[stream] = { times: values.filter((_, i) => i % 2 === 0), values };
  }

  const session = { id: `synthetic-${start}`, type: 'live', start, end, tags: [], notes: '', gaps: [] };
  return { session, frames };
}

const concat = (chunks) => chunks.flatMap((c) => [...c.samples]);

test('M3 gate: export then import of a 10-minute session gives identical arrays, per stream', async () => {
  const { session, frames } = syntheticSession();
  const store = await openStore(fakeIndexedDB());
  await store.putSession(session);
  for (const [stream, { times, values }] of Object.entries(frames)) {
    await store.putChunks(chunkFrames(session.id, stream, times, values));
  }

  for (const stream of Object.keys(STREAMS)) {
    const saved = await store.getChunks(session.id, stream);
    const back = importCsv(session.id, stream, exportCsv(stream, saved));
    assert.deepEqual(back, saved, `${stream}: chunks differ after the round-trip`);
    assert.deepEqual(concat(back), [...frames[stream].values], `${stream}: samples differ from what was recorded`);
    assert.equal(saved.length, stream === 'ecg' ? 12 : 11, `${stream}: chunk count`);
  }
  assert.deepEqual(await store.getSession(session.id), session);
});

test('chunks read back in time order, as the same typed array type', async () => {
  const store = await openStore(fakeIndexedDB());
  const t0 = Math.floor(Date.now() / 60000) * 60000;
  const late = { sessionId: 'a', stream: 'ecg', t0: t0 + 60000, samples: Int32Array.from([3]) };
  const early = { sessionId: 'a', stream: 'ecg', t0, samples: Int32Array.from([1, 2]) };
  await store.putChunks([late, early, { sessionId: 'b', stream: 'ecg', t0, samples: Int32Array.from([9]) }]);
  const got = await store.getChunks('a', 'ecg');
  assert.deepEqual(got.map((c) => c.t0), [t0, t0 + 60000]);
  assert.ok(got[0].samples instanceof Int32Array);
  assert.deepEqual(await store.getChunks('a', 'acc'), []);
});

test('saved chunks survive closing and reopening the database', async () => {
  const idb = fakeIndexedDB();
  const t0 = Math.floor(Date.now() / 60000) * 60000;
  const first = await openStore(idb);
  await first.putChunks([{ sessionId: 'a', stream: 'hr', t0, samples: Float64Array.from([t0, 61]) }]);
  first.close();
  const second = await openStore(idb);
  assert.equal((await second.getChunks('a', 'hr')).length, 1);
});

test('deleting a session deletes its chunks and leaves other sessions', async () => {
  const store = await openStore(fakeIndexedDB());
  const t0 = Math.floor(Date.now() / 60000) * 60000;
  for (const id of ['a', 'b']) {
    await store.putSession({ id, type: 'live', start: t0, end: t0 + 1000, tags: [], notes: '', gaps: [] });
    await store.putChunks([
      { sessionId: id, stream: 'ecg', t0, samples: Int32Array.from([1]) },
      { sessionId: id, stream: 'acc', t0, samples: Int16Array.from([1, 2, 3]) },
    ]);
  }
  await store.deleteSession('a');
  assert.equal(await store.getSession('a'), undefined);
  assert.deepEqual(await store.getChunks('a', 'ecg'), []);
  assert.deepEqual(await store.getChunks('a', 'acc'), []);
  assert.equal((await store.getChunks('b', 'acc')).length, 1);
  assert.deepEqual((await store.listSessions()).map((s) => s.id), ['b']);
});

test('a chunk of the wrong array type or an id-less session is refused', async () => {
  const store = await openStore(fakeIndexedDB());
  await assert.rejects(store.putChunks([{ sessionId: 'a', stream: 'ecg', t0: 0, samples: [1, 2] }]), /must be a Int32Array/);
  await assert.rejects(store.putSession({ type: 'live' }), /non-empty string id/);
});
