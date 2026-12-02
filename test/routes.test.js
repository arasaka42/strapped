import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ROUTES, DEFAULT_ROUTE, routeFromHash } from '../ui/routes.js';

test('a hash names its page; anything else falls back to the default page', () => {
  assert.equal(routeFromHash('#/sessions'), 'sessions');
  assert.equal(routeFromHash('#sessions'), 'sessions');
  assert.equal(routeFromHash('#/sessions/abc?x=1'), 'sessions');
  assert.equal(routeFromHash('#/live'), 'live');
  for (const hash of ['', '#', '#/', '#/nowhere', '#/Sessions', undefined]) {
    assert.equal(routeFromHash(hash), DEFAULT_ROUTE, `hash ${hash}`);
  }
});

test('index.html has exactly one view per route, and the default view is the one not hidden', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const views = [...html.matchAll(/<section data-view="([^"]+)"([^>]*)>/g)];
  assert.deepEqual(views.map((m) => m[1]), ROUTES.map((r) => r.name),
    'each ROUTES entry needs one <section data-view="name"> in index.html, in the same order');
  for (const [, name, rest] of views) {
    assert.equal(/\bhidden\b/.test(rest), name !== DEFAULT_ROUTE,
      `<section data-view="${name}"> should ${name === DEFAULT_ROUTE ? 'not ' : ''}carry "hidden"`);
  }
});

test('every element id in index.html is unique, since views share one document', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dupes = ids.filter((id, i) => ids.indexOf(id) !== i);
  assert.deepEqual(dupes, [], 'rename the repeated id; give a view\'s ids its page name as a prefix');
});
