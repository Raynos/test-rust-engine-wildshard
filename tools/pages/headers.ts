// The two headers that give a page shared memory. All servers here send them with every file but one: `web/fresh.html` is there
// to be without, so that Safari takes a new process. `crates/server` and `isolate.js` have the same rule.
export const FRESH = 'fresh.html';

/** `path`: what the browser asked for, from the first slash on. */
export const isolation = (path: string): Record<string, string> =>
  path === `/${FRESH}` ? {} : { 'cross-origin-opener-policy': 'same-origin', 'cross-origin-embedder-policy': 'require-corp' };
