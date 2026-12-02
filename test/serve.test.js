import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createServer } from '../tools/serve.js';

const root = resolve(fileURLToPath(import.meta.url), '..', '..');
let server;
let port;

before(async () => {
  server = createServer(root);
  await new Promise((done) => server.listen(0, 'localhost', done));
  port = server.address().port;
});
after(() => server.close());

// Raw request, so a path like /../x reaches the server without client-side normalising.
const get = (path) => new Promise((done, fail) => {
  const req = request({ host: 'localhost', port, path }, (res) => {
    let body = '';
    res.on('data', (c) => { body += c; });
    res.on('end', () => done({ status: res.statusCode, type: res.headers['content-type'], body }));
  });
  req.on('error', fail);
  req.end();
});

test('/ serves index.html as HTML', async () => {
  const r = await get('/');
  assert.equal(r.status, 200);
  assert.match(r.type, /^text\/html/);
  assert.match(r.body, /<title>strapped<\/title>/);
});

test('ES modules are served as JavaScript', async () => {
  const r = await get('/ble/heart-rate.js');
  assert.equal(r.status, 200);
  assert.match(r.type, /^text\/javascript/);
});

test('a missing file is 404', async () => {
  assert.equal((await get('/no-such-file.js')).status, 404);
});

test('dot segments are normalised by the URL parser and stay inside the root', async () => {
  assert.equal((await get('/%2e%2e/%2e%2e/no-such-file')).status, 404);
});

test('an encoded slash that would escape the root is 403', async () => {
  assert.equal((await get('/..%2f..%2fpackage.json')).status, 403);
});
