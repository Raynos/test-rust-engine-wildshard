// What happens to a page that is open while the server changes to the next release? With the real page, engine and server of both releases, in a Chrome
// without a window and without sound, on this computer. Three cases one after another:
//
//   before    the old page is open and the server changes: it has to say "load again" once and go on flying; loaded again it is in, as the same hero
//   between   a new page while the old server still runs: it goes on flying, and is in by itself once the new server stands
//   too soon  the server changes first, and somebody loads the page again before the new page is there: refused once more, and still no loop
//
// SAME=1 is for two releases that fit together, as `release.ts` says: then nobody may be refused or told anything, in either pair.
//
//   OLD_PAGE=<built page> OLD_SERVER=<its server> NEW_PAGE=<..> NEW_SERVER=<..> DATA=<the zones' files> \
//     [OLD_DATA=<those of the old page, if they are others>] OUT=<folder for the pictures> TURN=<file that says who has the graphics card> [HERO=name NUMBER=its choice in a message] node tools/people/takeover.ts
//
// Both pages as they go online, laid out by `prepare.ts`: one that isn't has no menu. Each with its own world, since a page may not read the next one's.
// Exit 1: something was WRONG. Exit 4: not valid, it says nothing for or against the page.
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { join } from 'node:path';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { heldByParent, takeTurn } from '../flight/src/steps.ts';

const { OLD_PAGE, OLD_SERVER, NEW_PAGE, NEW_SERVER, DATA, OLD_DATA = DATA, OUT, TURN, HERO = 'windrider', NUMBER = '8' } = process.env as Record<string, string>;
for (const [name, v] of Object.entries({ OLD_PAGE, OLD_SERVER, NEW_PAGE, NEW_SERVER, DATA, OUT, TURN })) if (!v) throw new Error(`${name} is missing: see the head of this file`);
mkdirSync(OUT!, { recursive: true });
if (!heldByParent(TURN!)) for (let said = ''; ;) { const o = takeTurn(TURN!, undefined, 'timing'); if (!o) break; if (o.other !== said) console.log(new Date().toTimeString().slice(0, 8), 'waiting for', (said = o.other).slice(0, 60)); await sleep(1000); }
const t0 = Date.now(), say = (...a: unknown[]) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(6), ...a);
const rows: string[] = []; let bad = 0;
const is = (what: string, good: boolean, more: unknown = '') => { if (!good) bad++; const l = `${good ? 'ok   ' : 'WRONG'} ${what}${more === '' ? '' : `: ${more}`}`; rows.push(l); say(l); };
const over = (why: string): never => { say(`NOT VALID: ${why}`); process.exit(4); };
setTimeout(() => over('over time'), 720_000).unref();

const port = await new Promise<number>((g) => { const s = createServer(); s.listen(0, '127.0.0.1', () => { const p = (s.address() as AddressInfo).port; s.close(() => g(p)); }); });
let server: ChildProcess | undefined;
process.on('exit', () => server?.kill());
/** Another server, at the same address as the one before. */
async function change(to: 'old' | 'new', page: 'old' | 'new' = to) {
  if (server) { const gone = new Promise((r) => server!.once('exit', r)); server.kill(); await gone; }
  server = spawn(to === 'old' ? OLD_SERVER! : NEW_SERVER!, ['--dir', page === 'old' ? OLD_PAGE! : NEW_PAGE!, '--data', page === 'old' ? OLD_DATA! : DATA!, '--port', String(port)], { stdio: ['ignore', 'pipe', 'inherit'] });
  server.stdout!.on('data', () => {});
  for (let i = 0; !(await stats()); i++) { if (i > 100) over(`the ${to} server doesn't answer`); await sleep(100); }
  say(`--- the ${to} server, with the ${page} page`);
}
const stats = () => fetch(`http://127.0.0.1:${port}/live/stats`).then((r) => r.json() as Promise<{ people: number }>, () => null);

const c = await Chrome.start({ headed: false, width: 960, height: 600, flags: ['--disable-renderer-backgrounding', '--disable-background-timer-throttling'] });
if (!/^Chrome|^Headless/.test(c.version)) over(`which browser is this: ${c.version}`);
/** Every line that a page opened, with its first word, the reason of its end, and the hero in the last word about oneself. */
interface Line { at: number; hello?: string; ended?: string; last?: string }
const lines = new Map<string, Line>(); let loads = 0;
c.cdp.on('Page.frameNavigated', (p: any) => { if (!p.frame.parentId && p.frame.url.startsWith('http')) loads++; });
// The engine is a worker, and starts live.js, which holds the line, as a worker of its own. So whoever comes is asked for its own workers too, and waits
// until it is heard: else the first word is gone.
c.cdp.on('Target.attachedToTarget', (p: any) => {
  if (!/worker/.test(p.targetInfo.type)) return;
  const ask = (how: string, more = {}) => c.cdp.send(how, more, p.sessionId).catch(() => {});
  void ask('Network.enable'); void ask('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }); void ask('Runtime.runIfWaitingForDebugger');
});
await c.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
const line = (id: string): Line => { let l = lines.get(id); if (!l) lines.set(id, l = { at: Date.now() }); return l; };
c.cdp.on('Network.webSocketCreated', (p: any) => { line(p.requestId); });
c.cdp.on('Network.webSocketFrameSent', (p: any) => {
  const l = line(p.requestId), b = Buffer.from(p.response.payloadData, 'base64');
  l.hello ??= b.toString('hex');
  if (b[0] === 1 || b[0] === 2) l.last = b.toString('hex');
});
c.cdp.on('Network.webSocketFrameReceived', (p: any) => { if (p.response.opcode === 8) line(p.requestId).ended = Buffer.from(p.response.payloadData, 'base64').toString('latin1').replace(/[^ -~]/g, '.'); });
c.cdp.on('Network.webSocketClosed', (p: any) => { line(p.requestId).ended ??= 'closed without a word'; });
const since = (from: number) => [...lines.values()].filter((l) => l.at >= from);
const told = (all: Line[]) => all.map((l) => `+${((l.at - t0) / 1000).toFixed(1)} s ${l.hello?.slice(0, 24) ?? 'nothing said'} -> ${l.ended ?? 'open'}`).join('; ');

const MODE = `document.getElementById('menu')?.dataset.mode`;
const now = () => c.evaluate<{ mode: string; people: number; frames: number; hero: string; saved: string }>(`(() => ({ mode: ${MODE}, people: engine2.place()?.people ?? null, frames: engine2.progress().frames ?? engine2.place()?.clock ?? 0, hero: engine2.hero(), saved: JSON.parse(localStorage.getItem('engine2-settings') ?? '{}').hero }))()`);
const shot = async (name: string) => writeFileSync(join(OUT!, `${name}.png`), await c.screenshot());
/** Loads the page as a player does, presses PLAY and walks. */
async function plays(how: () => Promise<unknown>) {
  await how();
  if (!(await c.waitFor(`window.engine2?.canFly?.()`, 120_000, 250).catch(() => null))) over('the page never flies');
  for (let i = 0; i < 40 && (await c.evaluate(MODE)) !== 'flying'; i++) { await c.evaluate(`document.querySelector('#menu .play')?.click()`, undefined, true); await sleep(500); }
  if ((await c.evaluate(MODE)) !== 'flying') over(`after PLAY it is ${await c.evaluate(MODE)}, the engine says ${await c.evaluate('engine2.state?.()')}: ${String(await c.evaluate('document.body.innerText')).slice(0, 300)}`);
}
/** Until it is so, or the time is up. */
const until = async (ms: number, so: () => Promise<boolean>) => { const from = Date.now(); while (Date.now() - from < ms) { if (await so().catch(() => false)) return (Date.now() - from) / 1000; await sleep(250); } return null; };
const isIn = async () => (await stats())?.people === 1 && ((await now()).people ?? 0) >= 1;
const url = `http://127.0.0.1:${port}/?menu=1`;   // on this computer the page has a menu only if it is asked for

/** What the page says of the line. Pages up to release 51 have no such line. */
const states = () => c.evaluate<string>(`document.querySelector('#states[data-shown]')?.innerText.replace(/\\s+/g, ' ') ?? ''`).catch(() => '');
const hasStates = () => c.evaluate<boolean>(`!!document.getElementById('states')`).catch(() => false);
if (process.env.SAME) {
  for (const [page, first, then] of [['new', 'old', 'new'], ['old', 'new', 'old']] as const) {
    await change(first, page);
    let from = Date.now();
    await plays(() => c.goto(url));
    const comes = await until(20_000, isIn);
    is(`the ${page} page is in at the ${first} server`, comes !== null, comes === null ? told(since(from)) : `${comes.toFixed(1)} s after PLAY`);
    const said = new Set<string>();
    for (let i = 0; i < 40; i++) { const l = await states(); if (l) said.add(l); await sleep(250); }
    is('and is told nothing', said.size === 0, [...said].join(' | '));
    await shot(`same-${page}-page-${first}-server`);
    const pages = loads;
    from = Date.now();
    await change(then, page);
    const back = await until(45_000, isIn);
    is(`and in by itself at the ${then} server that comes after it`, back !== null && loads === pages, `${back} s, ${told(since(from))}, loaded ${loads - pages} times`);
    say('the first words and how they ended:', told(since(from)), 'the server says', JSON.stringify(await stats()).slice(0, 300));
    is('never refused', (await now()).people !== -1);
  }
  await c.close(); server?.kill();
  say(bad ? `${bad} WRONG` : 'All is well.');
  process.exit(bad ? 1 : 0);
}

// ---- before: the old page is open
await change('old');
await c.goto(url);
await c.evaluate(`localStorage.setItem('engine2-settings', JSON.stringify({ hero: ${JSON.stringify(HERO)} }))`);
await plays(() => c.goto(url));
if ((await until(20_000, isIn)) === null) over(`the old page never came in at the old server: ${told(since(0))}`);
await sleep(5000);
say('the old page is in', JSON.stringify(await now()), told(since(0)));
await shot('1-old-page-old-server');
const first = await heroOnTheLine();
let from = Date.now(), pages = loads;
await change('new', 'old');
const refused = await until(15_000, async () => (await now()).people === -1);
is('the old page is told to load again', refused !== null, refused === null ? JSON.stringify(await now()) : `after ${refused.toFixed(1)} s`);
if (await hasStates()) is('in one line: the server is the newer one, and no other page is there yet', (await until(10_000, async () => /^server is updating/i.test(await states()))) !== null, await states());
await shot('2-old-page-new-server');
await sleep(40_000);
let l = since(from);
// Chrome no longer shows a line's last word. That it was "another release" the page itself says: -1 people comes of that alone.
is('and once, with the reason', l.length === 1 && !!l[0]!.ended && (await now()).people === -1, told(l));
is('it never loads by itself', loads === pages, `${loads - pages} times`);
is('and flies on', (await now()).mode === 'flying' && await moves());

// ---- too soon: loaded again, but the new page isn't there yet
from = Date.now(); pages = loads;
await plays(() => c.goto(url));
const again = await until(15_000, async () => (await now()).people === -1);
await sleep(15_000);
is('loaded before the new page is there, it is told once more, and flies', again !== null && loads - pages === 1 && since(from).filter((x) => x.ended).length === 1 && await moves(), `${told(since(from))}; loaded ${loads - pages} times`);

// ---- the new page is there, too
await change('new');
from = Date.now(); pages = loads;
if (await hasStates()) {
  const offered = await until(150_000, async () => /^new version/i.test(await states()));
  is('it says by itself that a new version is there, and doesn\'t load it', offered !== null && loads === pages, `${await states()}, after ${offered} s, loaded ${loads - pages} times`);
  await shot('3-a-new-version');
  // The page that is pressed can still fly until the new one begins: so first the load, then the rest.
  await plays(async () => { await c.evaluate(`document.querySelector('#states button[data-what=load]').click()`); await until(20_000, async () => loads > pages); });
  is('its button loads once', loads - pages === 1, `${loads - pages} times`);
} else await plays(() => c.goto(url));
const came = await until(20_000, isIn);
is('loaded again it is in', came !== null, came === null ? told(since(from)) : `${came.toFixed(1)} s after PLAY`);
await sleep(5000);
const me = await now(), second = await heroOnTheLine();
is('as the same hero', me.saved === HERO && me.hero !== 'failed' && first === Number(NUMBER) && second === Number(NUMBER), `saved ${me.saved}, ${me.hero}; number ${first} at the old server, ${second} at the new one, ${NUMBER} is right`);
await shot('3-new-page-new-server');

if (process.env.PART === '1') await ends();        // two minutes instead of four, where the line at the card is long

// ---- between: the new page and the old server
from = Date.now(); pages = loads;
await change('old', 'new');
await sleep(45_000);
l = since(from);
const there = await now();
is('the new page flies on beside the old server', there.mode === 'flying' && loads === pages && await moves(), `people ${there.people}, loaded ${loads - pages} times`);
say('its lines:', told(l));
await shot('4-new-page-old-server');
from = Date.now();
await plays(() => c.goto(url));
await sleep(8000);
say('the new page, loaded from there:', JSON.stringify(await now()), told(since(from)));
pages = loads;
await change('new');
// It asks again after 45 to 75 s.
const joins = await until(90_000, isIn);
is('and is in by itself once the new server stands', joins !== null && loads === pages, joins === null ? told(since(from)) : `after ${joins.toFixed(1)} s, loaded ${loads - pages} times`);
await shot('5-new-page-new-server-again');
is('the same hero still', (await heroOnTheLine()) === Number(NUMBER));

/** The number of the hero in what the page said last about itself. The first 16 bytes hold it as crates/net/src/state.rs packs them; release 50 has 4 bits of it. */
async function heroOnTheLine(): Promise<number | null> {
  const open = [...lines.values()].filter((x) => !x.ended).at(-1);
  if (!open?.last) return null;
  const b = Buffer.from(open.last, 'hex'), at = 12, word = b.readBigUInt64LE(at) | b.readBigUInt64LE(at + 8) << 64n;
  // Behind the four bits stand six of the age, and behind those nothing: they end at bit 128.
  const low = Number(word >> 118n & 15n), high = b[at + 17]! >> 1;
  return low | high << 4;
}
async function moves() { const a = (await c.evaluate<number>('engine2.place()?.clock ?? 0')), n = await c.evaluate<number>('new Promise((r) => { let k = 0; const t = performance.now(), go = () => { k++; performance.now() - t < 1000 ? requestAnimationFrame(go) : r(k); }; go(); })'); return n > 5 && (await c.evaluate<number>('engine2.place()?.clock ?? 0')) !== a; }

/** The whole list once more, and the end. */
async function ends(): Promise<never> {
  console.log(`\n${rows.join('\n')}\n${bad ? `${bad} WRONG` : 'ALL RIGHT'}`);
  const faults = c.console.filter((x) => x.level !== 'warning'); if (faults.length) console.log(`errors in the console: ${faults.length}\n${[...new Set(faults.map((x) => x.text.slice(0, 200)))].join('\n')}`);
  await c.close();
  process.exit(bad ? 1 : 0);
}
await ends();
