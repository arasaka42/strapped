// Sessions page: list saved sessions, export each stream as CSV, import strapped
// CSVs or Polar Sensor Logger files as a new session, delete a session.
//
// Contract: wires DOM elements by id (in the "sessions" view of index.html) to
// store/db.js and io/csv.js. show() reloads the list. The store is opened on the
// first show(). Delete takes two clicks on the same button, with no browser dialog.
// Display only; no maths beyond formatting.

import { openStore } from '../store/db.js';
import { STREAMS } from '../store/chunks.js';
import { exportCsv, importSession, csvFileName } from '../io/csv.js';

const CONFIRM_MS = 4000;

const $ = (id) => document.getElementById(id);
const els = {
  form: $('import'), files: $('import-files'), type: $('import-type'), go: $('import-go'),
  status: $('sessions-status'), list: $('sessions-list'),
};

let storePromise = null;
const store = () => (storePromise ??= openStore());

function setStatus(text, ok = true) {
  els.status.textContent = text;
  els.status.className = `status ${ok ? '' : 'bad'}`;
}

const dateTime = (ms) => new Date(ms).toLocaleString([], {
  weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
});

function duration(ms) {
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return 'under 1 min';
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportStream(session, stream) {
  try {
    const chunks = await (await store()).getChunks(session.id, stream);
    if (chunks.length === 0) {
      setStatus(`This session has no ${stream} data.`);
      return;
    }
    const name = csvFileName(session, stream);
    download(name, exportCsv(stream, chunks));
    setStatus(`Saved ${name}.`);
  } catch (err) {
    setStatus(`Export failed: ${err.message}`, false);
  }
}

function deleteButton(session) {
  const button = el('button', { className: 'danger', textContent: 'Delete' });
  let timer = null;
  button.addEventListener('click', async () => {
    if (!timer) {
      button.textContent = 'Tap again to delete';
      timer = setTimeout(() => { timer = null; button.textContent = 'Delete'; }, CONFIRM_MS);
      return;
    }
    clearTimeout(timer);
    button.disabled = true;
    try {
      await (await store()).deleteSession(session.id);
      setStatus(`Deleted the ${session.type} session from ${dateTime(session.start)}.`);
      await show();
    } catch (err) {
      setStatus(`Delete failed: ${err.message}`, false);
      button.disabled = false;
    }
  });
  return button;
}

function sessionItem(session) {
  const exports = el('div', { className: 'actions' },
    ...Object.keys(STREAMS).map((stream) => {
      const b = el('button', { textContent: `${stream.toUpperCase()} CSV`, title: `Export ${stream} as CSV` });
      b.addEventListener('click', () => exportStream(session, stream));
      return b;
    }),
    deleteButton(session));
  return el('li', { className: 'card session' },
    el('div', { className: 'session-head' },
      el('span', { className: 'tag', textContent: session.type }),
      el('strong', { textContent: dateTime(session.start) }),
      el('span', { className: 'muted', textContent: duration(session.end - session.start) })),
    session.notes ? el('p', { className: 'muted notes', textContent: session.notes }) : '',
    exports);
}

export async function show() {
  let sessions;
  try {
    sessions = await (await store()).listSessions();
  } catch (err) {
    storePromise = null;
    setStatus(`Could not open storage: ${err.message}`, false);
    return;
  }
  sessions.sort((a, b) => b.start - a.start);
  els.list.replaceChildren(...sessions.map(sessionItem));
  if (sessions.length === 0) {
    els.list.append(el('li', { className: 'empty muted', textContent: 'No sessions saved yet. Import files above to add one.' }));
  }
}

els.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const picked = [...els.files.files];
  if (picked.length === 0) return;
  els.go.disabled = true;
  try {
    const files = await Promise.all(picked.map(async (f) => ({ name: f.name, text: await f.text() })));
    const { session, chunks } = importSession(crypto.randomUUID(), els.type.value, files);
    const db = await store();
    await db.putChunks(chunks);
    await db.putSession(session);
    els.form.reset();
    setStatus(`Imported ${files.length} file${files.length === 1 ? '' : 's'} as a ${session.type} session.`);
    await show();
  } catch (err) {
    setStatus(`Import failed: ${err.message}`, false);
  } finally {
    els.go.disabled = false;
  }
});
