// How a built page goes online, for `prepare.ts`, `like.ts` and `line.ts`: GitHub Pages can't send the two
// headers that shared memory needs, so index.html becomes `first.html`, which starts the service worker
// `isolate.js`, and that one answers with the real page, now page.html.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';
import { VERSIONS } from './fits.ts';
import { list as names, lying, plain, today } from './names.ts';

const START = '<script type="module">', CHARSET = '<meta charset="utf-8">', here = import.meta.dirname, read = (name: string) => readFileSync(join(here, name), 'utf8');
const once = (text: string, what: string, name: string) => { if (text.split(what).length !== 2) throw new Error(`${name} should have exactly one ${what}`); };
/** What the page needs at once, in that order. The menu's pictures can wait. */
const FIRST = ['page.html', 'phone.js', 'menu.css', 'menu.js', 'loading.js', 'client.js', 'worker.js', 'client_bg.wasm', 'loading.webp'];

/** Files beside the zones that the page only asks for when somebody needs them. */
export const LATE = /^([\w-]+\.wshero|music-[\w-]+\.m4a)$/;
/** As `isolate.js` reckons it. */
export const hashOf = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex').slice(0, 16);
/** page.html or isolate.js for a file that goes out with other content than it was built with. `page` is the page.html
 *  that says what it was. */
export function renamed(text: string, page: string, name: string, bytes: Buffer): string {
  const was = JSON.parse(/id="files">([^<]*)</.exec(page)?.[1] ?? '{}')[name];
  return was ? text.replaceAll(was, hashOf(bytes)) : text;
}
/** The page's own files with their hashes: the service worker keeps them from one visit to the next. */
function filesOf(dist: string): Record<string, string> {
  const names = ['', 'menu/'].flatMap((folder) => (existsSync(join(dist, folder)) ? readdirSync(join(dist, folder)).map((n) => folder + n) : []));
  return Object.fromEntries(names.filter((n) => /\.(js|css|wasm|webp)$/.test(n) && n !== 'isolate.js').sort().map((n) => [n, hashOf(readFileSync(join(dist, n)))]));
}

/** Page and server that both are ours: on GitHub Pages nobody meets anybody, so its menu leads to where they do. Empty: no such line in the menu. */
const OTHERS = process.env.OTHERS ?? 'https://rust-engine-test.wildshard.io/';
/** Who asks us to slow down when they do: the page can't know whose server it comes from. */
const HOST = 'GitHub';

/** The zones of a world file: their names, the row that the file has of each, which one stands in each cell or -1, and the cells' quarter turns. */
export interface InWorld { names: string[]; rows: Buffer[]; stands: number[]; turns: number[] }
/** Reads a world file, packed or not. Null if it is none. */
export function inWorld(sent: Buffer): InWorld | null {
  // `prepare.ts` packs it.
  const file = sent.length > 4 && sent.readUInt32LE(0) === 0xfd2fb528 ? zstdDecompressSync(sent) : sent;
  if (file.toString('latin1', 0, 8) !== 'WSWORLD1') return null;
  const tables: Record<string, { stride: number; from: number; rows: number }> = {};
  for (let at = 128; at < file.readUInt32LE(12); at += 32) tables[file.toString('latin1', at, at + 4)] = { stride: file.readUInt32LE(at + 4), from: file.readUInt32LE(at + 8), rows: file.readUInt32LE(at + 12) };
  const { SHRD: zones, CELL: places } = tables;
  if (!zones || !places) return null;
  const rows = [...Array(zones.rows)].map((_, i) => file.subarray(zones.from + i * zones.stride, zones.from + (i + 1) * zones.stride));
  const names = rows.map((row) => row.toString('utf8', 40, 80).replace(/\0.*$/s, ''));
  const stands = [...Array(places.rows)].map((_, i) => file.readUInt32LE(places.from + i * places.stride)).map((kind) => (kind < zones.rows ? kind : -1));
  return { names, rows, stands, turns: [...Array(places.rows)].map((_, i) => file[places.from + i * places.stride + 4]! & 3) };
}

/** Two letters for each cell, row after row: the zone's number with 36 digits, or two dots for none. `web/menu.js` reads them. */
export function lettersOf(stands: readonly number[]): string {
  const most = Math.max(...stands);
  if (most >= 36 ** 2) throw new Error(`the world has more than ${36 ** 2} kinds of zone, and two letters can't name them: online.ts and web/menu.js need three`);
  return stands.map((kind) => (kind < 0 ? '..' : kind.toString(36).padStart(2, '0'))).join('');
}

/** Which zones the world has, the bytes of each one's file, and which one stands in each cell, so that neither the
 *  menu nor the loading screen has to ask for that. */
function zonesOf(sent: Buffer, data: string): { names: string[]; sizes: number[]; cells: string; turns?: number[]; traits?: string } | null {
  const world = inWorld(sent);
  if (!world) return null;
  const { names, turns } = world, cells = lettersOf(world.stands);
  const sizes = names.map((n) => join(data, `${n}.wshard`)).map((f) => (existsSync(f) ? statSync(f).size : 0));
  // Of the quarter turns nothing is said if there are none, as in today's world.
  // What the zones say of themselves: the menu shows it before anything else has come.
  const traits = lying(data, 'world.traits');
  return { names, sizes, cells, ...(turns.some(Boolean) ? { turns } : {}), ...(existsSync(traits) ? { traits: readFileSync(traits, 'utf8') } : {}) };
}

/** The files that stand online in place of the built index.html, by name. */
export function online(dist: string, data: string): Record<string, string> {
  const html = readFileSync(join(dist, 'index.html'), 'utf8'), js = read('isolate.js'), none = 'const BEGIN = [];', empty = 'const WAIT = "";', upright = 'const TALL = ""', tall = 'loading-tall.webp';
  // A page inside a script, so nothing in it may end that script.
  const wait = `const WAIT = ${JSON.stringify(read('wait.html')).replaceAll('</', '<\\/').replaceAll('<!--', '<\\!--')};`, opens = read('first.html');
  // Before all else in both pages: is this the window of another app?
  const app = '<script>/* inside.js */</script>', nameless = 'const BUILD = ""', inside = read('inside.js'), build = /<meta name="build" content="([^"]*)"/.exec(html)?.[1] ?? '';
  const asks = `<script>\n${inside.replace(nameless, () => `const BUILD = ${JSON.stringify(build)}`)}</script>`;
  if (/<\/script|<!--/i.test(inside)) throw new Error('inside.js would end its own script');
  once(inside, nameless, 'inside.js');
  once(opens, app, 'first.html');
  once(js, empty, 'isolate.js');
  once(opens, empty, 'first.html');
  once(html, START, 'index.html');
  once(js, none, 'isolate.js');
  once(js, upright, 'isolate.js');
  const begin = readdirSync(data).filter((n) => /^begin\..*\.bin$/.test(n)).map((n) => `data/${n}`);
  if (begin.length > 1) throw new Error(`${data} has ${begin.length} begin files, and only one can be the right one: ${begin.join(' ')}`);
  // The page knows the file by its name before it asks, so it can see on its disk whether it has it already.
  const heads = `${CHARSET}\n${asks}\n<meta name="made" content="${names(data)}">${begin.length ? `\n<meta name="begin" content="${begin[0]}">` : ''}\n<meta name="host" content="${HOST}">${OTHERS ? `\n<meta name="others" content="${OTHERS}">` : ''}`;
  once(html, CHARSET, 'index.html');
  const all = today(data), named = (n: string) => all.get(n) ?? n;
  const world = lying(data, 'world.wsworld'), zones = existsSync(world) ? zonesOf(readFileSync(world), data) : null;
  // Each address in the page names the file's content too: Safari takes what it has in memory without asking anybody,
  // for ten minutes, and that may be of the last release.
  const own = filesOf(dist), there = (names: string[]) => names.filter((n) => existsSync(lying(data, n))), ofWorld = zones ? there(['world.wsworld', 'world.kinds', 'world.traits', 'world.map']) : [];
  // What lies beside the zones' files, which the engine keeps itself: without this it came again with every visit.
  const beside = zones ? there([...['winds', 'water', 'carries', 'ways', 'grain'].map((e) => `world.${e}`), ...zones.names.map((n) => `${n}.floor`), ...VERSIONS.flatMap((v) => [`${v}world.wsworld`, `${v}world.kinds`, `${v}world.ways`, ...zones.names.map((n) => `${v}${n}.floor`)])]) : [];
  // Heroes and music are kept too, but nobody asks for one ahead of time.
  const late = readdirSync(data).filter((n) => LATE.test(n)).map((n) => `data/${n}`);
  const kept = { ...own, ...Object.fromEntries([...[...ofWorld, ...beside].map((n) => [`data/${named(n)}`, lying(data, n)]), ...late.map((n) => [n, join(data, n.slice(5))])].map(([n, path]) => [n, hashOf(readFileSync(path!))])) };
  const files = `\n<script type="application/json" id="files">${JSON.stringify(kept)}</script>`;
  // How long each file of the release is, also those that the engine keeps itself: the loading screen counts all that comes.
  const release = [...new Set([...names(data).split(/\s+/).filter(Boolean), ...readdirSync(data).filter((n) => n.endsWith('.wshard') || LATE.test(n))])];
  const long = release.flatMap((n) => { const path = [n, plain(n)].map((f) => join(data, f)).find((f) => existsSync(f)); return path ? [[`data/${n}`, statSync(path).size] as const] : []; });
  const weighed = [...Object.keys(own).map((n) => [n, statSync(join(dist, n)).size] as const), ...long];
  const weights = zones ? `\n<script type="application/json" id="weights">${JSON.stringify(Object.fromEntries(weighed))}</script>` : '';
  const address = (name: string) => (own[name] ? `${name}?v=${own[name]}` : name);
  const list = zones ? `\n<script type="application/json" id="zones">${JSON.stringify(zones).replaceAll('<', '\\u003c')}</script>` : '';
  const first = [...FIRST.filter((n) => n === 'page.html' || existsSync(join(dist, n))).map(address), ...(begin.length ? begin : (ofWorld.length ? ofWorld : ['world.wsworld']).map((n) => `data/${named(n)}`))];
  return {
    'index.html': opens.replace(empty, () => wait).replace(app, () => asks),
    // Without shared memory the engine can't run, and the loading screen says so.
    'page.html': html.replace(/"\.\/([\w/-]+\.\w+)"/g, (_, name) => `"./${address(name)}"`).replace(CHARSET, () => heads + files + weights + list).replace(START, `${START}\n  if (!crossOriginIsolated) await new Promise(() => {});`),
    'isolate.js': js.replace(none, `const BEGIN = ${JSON.stringify(first)};`).replace(upright, `const TALL = ${JSON.stringify(own[tall] ? address(tall) : '')}`).replace(empty, () => wait),
  };
}
