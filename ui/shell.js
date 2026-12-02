// App shell: one top-level page, one view per route, switched by the URL hash.
//
// Contract: index.html holds a <nav id="nav"> and one <section data-view="<name>">
// per entry of ROUTES (ui/routes.js). Views are hidden, never removed, so a live
// Bluetooth link and its page state survive moving between pages. A view module
// may export show(), called each time its view becomes visible.

import { ROUTES, routeFromHash } from './routes.js';
import * as live from './live.js';
import * as sessions from './sessions.js';

const views = { live, sessions };

const nav = document.getElementById('nav');
for (const { name, label } of ROUTES) {
  const a = document.createElement('a');
  a.href = `#/${name}`;
  a.textContent = label;
  a.dataset.route = name;
  nav.append(a);
}

function render() {
  const current = routeFromHash(location.hash);
  for (const section of document.querySelectorAll('[data-view]')) {
    section.hidden = section.dataset.view !== current;
  }
  for (const a of nav.querySelectorAll('a')) {
    if (a.dataset.route === current) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  const label = ROUTES.find((r) => r.name === current).label;
  document.title = `${label} · strapped`;
  views[current].show?.();
}

window.addEventListener('hashchange', render);
render();
