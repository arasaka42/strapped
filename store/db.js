// IndexedDB storage for sessions and stream chunks. The only code that touches IndexedDB.
//
// Contract: openStore() opens (creating or upgrading) the "strapped" database and
// returns an object whose methods each run in their own transaction and resolve
// once it has committed:
// - putSession(session), getSession(id), listSessions(), deleteSession(id).
//   A session is { id, type, start, end, tags, notes, gaps }; id is the caller's
//   (a string), times are ms since the Unix epoch. Sessions are stored as given.
// - putChunks(chunks): writes chunks (see chunks.js) in one transaction, all or none.
//   A chunk is keyed by [sessionId, stream, t0]; writing the same key replaces it.
// - getChunks(sessionId, stream): that stream's chunks, oldest first.
// - deleteSession(id) also deletes every chunk of that session.
// - close().
// indexedDB and IDBKeyRange default to the browser's; tests pass stand-ins.
// Typed arrays are stored by structured clone, so they read back as the same type.

import { STREAMS, streamSpec } from './chunks.js';

export const DB_NAME = 'strapped';
export const DB_VERSION = 1;

const request = (r) => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});

const committed = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
});

export async function openStore({ indexedDB = globalThis.indexedDB, IDBKeyRange = globalThis.IDBKeyRange } = {}) {
  if (!indexedDB || !IDBKeyRange) throw new Error('IndexedDB is not available in this browser');

  const open = indexedDB.open(DB_NAME, DB_VERSION);
  open.onupgradeneeded = () => {
    const db = open.result;
    if (!db.objectStoreNames.contains('sessions')) db.createObjectStore('sessions', { keyPath: 'id' });
    if (!db.objectStoreNames.contains('chunks')) db.createObjectStore('chunks', { keyPath: ['sessionId', 'stream', 't0'] });
  };
  const db = await request(open);

  const streamRange = (sessionId, stream) =>
    IDBKeyRange.bound([sessionId, stream, -Infinity], [sessionId, stream, Infinity]);

  async function run(names, mode, work) {
    const tx = db.transaction(names, mode);
    const done = committed(tx);
    const result = await work(tx);
    await done;
    return result;
  }

  return {
    async putSession(session) {
      if (typeof session?.id !== 'string' || session.id === '') {
        throw new TypeError('A session needs a non-empty string id');
      }
      return run(['sessions'], 'readwrite', (tx) => request(tx.objectStore('sessions').put(session)));
    },

    getSession(id) {
      return run(['sessions'], 'readonly', (tx) => request(tx.objectStore('sessions').get(id)));
    },

    listSessions() {
      return run(['sessions'], 'readonly', (tx) => request(tx.objectStore('sessions').getAll()));
    },

    deleteSession(id) {
      return run(['sessions', 'chunks'], 'readwrite', (tx) => {
        const chunks = tx.objectStore('chunks');
        const pending = Object.keys(STREAMS).map((stream) => request(chunks.delete(streamRange(id, stream))));
        pending.push(request(tx.objectStore('sessions').delete(id)));
        return Promise.all(pending);
      });
    },

    async putChunks(chunks) {
      for (const c of chunks) {
        const spec = streamSpec(c.stream);
        if (!(c.samples instanceof spec.type)) {
          throw new TypeError(`${c.stream} chunk samples must be a ${spec.type.name}`);
        }
      }
      return run(['chunks'], 'readwrite', (tx) => {
        const store = tx.objectStore('chunks');
        return Promise.all(chunks.map((c) => request(store.put(c))));
      });
    },

    async getChunks(sessionId, stream) {
      streamSpec(stream);
      return run(['chunks'], 'readonly', (tx) => request(tx.objectStore('chunks').getAll(streamRange(sessionId, stream))));
    },

    close() {
      db.close();
    },
  };
}
