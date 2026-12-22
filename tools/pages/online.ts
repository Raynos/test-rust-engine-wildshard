// How a built page goes online, for `prepare.ts`, `like.ts` and `line.ts`: GitHub Pages can't send the two
// headers that shared memory needs, so index.html becomes `first.html`, which starts the service worker
// `isolate.js`, and that one answers with the real page, now page.html.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const START = '<script type="module">', here = import.meta.dirname, read = (name: string) => readFileSync(join(here, name), 'utf8');
const once = (text: string, what: string, name: string) => { if (text.split(what).length !== 2) throw new Error(`${name} should have exactly one ${what}`); };
/** What the page needs at once, in that order. The menu's pictures can wait. */
const FIRST = ['page.html', 'phone.js', 'menu.css', 'menu.js', 'loading.js', 'client.js', 'worker.js', 'client_bg.wasm', 'loading.webp'];

/** The files that stand online in place of the built index.html, by name. */
export function online(dist: string, data: string): Record<string, string> {
  const html = readFileSync(join(dist, 'index.html'), 'utf8'), js = read('isolate.js'), none = 'const BEGIN = [];';
  once(html, START, 'index.html');
  once(js, none, 'isolate.js');
  const begin = readdirSync(data).filter((n) => /^begin\..*\.bin$/.test(n)).map((n) => `data/${n}`);
  const first = [...FIRST.filter((n) => n === 'page.html' || existsSync(join(dist, n))), ...(begin.length ? begin : ['data/world.wsworld'])];
  return {
    'index.html': read('first.html'),
    // Without shared memory the engine can't run, and the loading screen says so.
    'page.html': html.replace(START, `${START}\n  if (!crossOriginIsolated) await new Promise(() => {});`),
    'isolate.js': js.replace(none, `const BEGIN = ${JSON.stringify(first)};`),
  };
}
