// Page routing for the app shell. Pure: no DOM.
//
// Contract: each page is addressed by a hash of the form "#/<name>". ROUTES lists
// the pages in navigation order. routeFromHash(hash) returns the named page, or
// DEFAULT_ROUTE for an empty, unknown or malformed hash.

export const ROUTES = Object.freeze([
  Object.freeze({ name: 'live', label: 'Live' }),
  Object.freeze({ name: 'sessions', label: 'Sessions' }),
]);

export const DEFAULT_ROUTE = 'live';

export function routeFromHash(hash) {
  const name = String(hash ?? '').replace(/^#\/?/, '').split(/[/?#]/)[0];
  return ROUTES.some((r) => r.name === name) ? name : DEFAULT_ROUTE;
}
