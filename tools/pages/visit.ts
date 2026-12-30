// A real first visit: PLAY is pressed at once, waits until all of the world is here, and then the world stands there finished.
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/visit.ts <built page> <shard files> [chrome|safari|mac] [options]
//   MAY_GO_OUT=1 PLAYWRIGHT=/path/to/playwright-core node tools/pages/visit.ts --at https://example.org/ [chrome|safari|mac]
//
// Red is: one can't press PLAY, or it doesn't say that it waits; a button that lets one in before; in, and parts of zones
// still come; never in; a part of the first view that changes its shape in the first seconds, while one stands still; a
// second without a new picture; an error; too many requests.
//
//   --mbit 200           the line. As fast as the disk, nobody would have to wait
//   --limit 180          seconds until one has to be in
//   --watch 10           seconds that one stands still after that
//   --break button       breaks the page on purpose: a button to fly early, 2 s after PLAY. It has to go red, as the next four have to
//   --break early        it lets one in before all is here
//   --break never        the engine's worker never answers
//   --break shape        it lets one in before the first view is sharp. Parts still come then too, and the rule for those is left out, so that
//                        this one goes red by itself
//   --break pictures     the pictures end two seconds after one is in
//   --break twice        only with --stand-in and --refuse 30:9: it tries every 2 s while the server refuses. It has to go red
//   --requests 3500      so many requests at most in the whole visit. Without it as in `REQUESTS`
//   --private            a private window, which keeps nothing on disk. Its pieces are smaller, so there are more requests
//   --refuse 1500:60     the server refuses everything (status 429) after so many requests in so many seconds. Without
//                        it, it never does. The page has to say so and to wait. Each of its loaders may only try once in
//                        a while (`pauses.ts`), and all of the world has to be here in the end
//   --turn <file>        where one stands in line for the card, if this copy of the tools isn't the repository
//   --stand-in           a stand-in for the engine and the world, without a card: tries this check, not the page.
//                        <built page> is web/ then, and there are no shard files
//
// One visit each: Chrome on a computer (chrome), Safari's engine in the size of an iPhone (safari), and the same engine in
// the size of a Mac with a mouse and no touch (mac), which gets the computers' picture. All without a window. Each has a new
// profile and an address of its own, since Safari's engine keeps files by address beside the profile. The page is
// served as GitHub Pages does it (`line.ts`), or is the one that is online. When something is red the page's own words
// stand below it. In out/visit: a picture of the world, up to four of the loading screen (`-loading-1.png`), and all that
// the loading screen said with its seconds (`-said.txt`). The stand-in's go into out/visit-stand-in.
//
// It needs the real graphics card, so it stands in the shared line (out/flight/running).
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { cpus, loadavg } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { decodePng } from '../flight/src/picture.ts';
import { takeTurn } from '../flight/src/steps.ts';
import { temporary } from '../flight/src/temp.ts';
import { serve, type Site } from './line.ts';
import { asked, madeOf } from './names.ts';
import { askerOf, pausesIn, silentIn, wholeOnes } from './pauses.ts';
import { mustBeOpen, noWayOut, stayInside } from '../flight/src/inside.ts';

const { values: o, positionals } = parseArgs({ allowPositionals: true, options: {
  at: { type: 'string' }, mbit: { type: 'string', default: '200' }, limit: { type: 'string' }, watch: { type: 'string', default: '10' },
  requests: { type: 'string' }, refuse: { type: 'string' }, private: { type: 'boolean', default: false },
  break: { type: 'string' }, turn: { type: 'string' }, 'stand-in': { type: 'boolean', default: false },
} });
const ENGINES = [['chrome', 'chromium'], ['safari', 'webkit'], ['mac', 'webkit']] as const;
const only = positionals.find((w) => ENGINES.some(([n]) => n === w)), [built, shards] = positionals.filter((w) => w !== only), standIn = o['stand-in'];
if (o.at ? built || o.break : !built || (!shards && !standIn)) throw new Error('Usage: visit.ts <built page> <shard files> [chrome|safari|mac], or --at <address>; see the top of the file');
if (o.at) mustBeOpen(o.at);
if (o.break && !['button', 'early', 'never', 'shape', 'pictures', ...(standIn && o.refuse ? ['twice'] : [])].includes(o.break)) throw new Error('--break is button, early, never, shape or pictures, or twice with --stand-in and --refuse');
const limit = Number(o.limit ?? (o.refuse ? 420 : 180)), watch = Number(o.watch), [refuseAt, refuseIn] = (o.refuse ?? '').split(':').map(Number) as [number, number];
/** So many requests may a whole visit take: with a disk, and in a private window. Release 39.1 took 2,921 and 2,861 in
 * Chrome and 1,720 in a private window of Safari's engine (24 December 2026, 50 Mbit/s, one visit each), and this is a
 * tenth more. Safari's engine with a disk was counted straight after Chrome's visit, as `publish.sh` runs it, by turns
 * (the night after, 200 Mbit/s, all of it within half a minute): 39.1 took 3,034, 2,899 and 2,934, release 40 took
 * 2,903, 2,978 and 2,621. Single visits scatter from there to 3,154, which release 40 took in a run of `publish.sh`,
 * so limits from one visit and from three were too tight. This one is the 3,154 and a tenth more.
 * In visits with half a turn, release 39 took 6,200 and more in the first minute alone, and GitHub Pages refused.
 *
 * Until a zone is asked for in fewer and larger parts, which is written but not measured yet, 5,000 in Chrome with a disk: the zones of
 * release 52 are 486 MB and not 416, in more and smaller parts, and its visits took 4,711, 4,765 and 4,660, all of it in half a minute at
 * 200 Mbit/s. That is below the 6,200 that GitHub Pages refused, and a page that is refused waits and asks again. Then it goes back to 3,200. */
const REQUESTS: Record<string, [number, number]> = { chrome: [5000, 3150], safari: [3469, 1900], mac: [5000, 3150] };   // mac: as Chrome's, since it asks for the same files; its own limit isn't measured
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core'), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const root = join(dirname(fileURLToPath(import.meta.url)), '../..'), out = join(root, standIn ? 'out/visit-stand-in' : 'out/visit'), work = temporary('visit-');
mkdirSync(out, { recursive: true });
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';

// ---- what is served ------------------------------------------------------------------------------

/** A world file with one kind of zone in 3 x 3 cells: enough for the menu. */
function world(): Buffer {
  const all = Buffer.alloc(384 + 128 + 9 * 64);
  all.write('WSWORLD1');
  all.writeUInt32LE(192, 12);
  [['SHRD', 128, 384, 1], ['CELL', 64, 512, 9]].forEach(([tag, stride, from, rows], i) => {
    all.write(tag as string, 128 + i * 32);
    [stride, from, rows].forEach((n, k) => all.writeUInt32LE(n as number, 132 + i * 32 + k * 4));
  });
  all.write('village', 384 + 40);
  return all;
}
/** In place of the engine: the world comes in 40 requests from the third second on, and when all is here one is in. When the server
 *  refuses, it is tried once after 4.5 s and then every 9 s. */
const STAND_IN = (broken: string) => `export default async () => {};
export const page_main = () => {
  const began = performance.now(), screen = window.loadingScreen, { progress, begin } = screen, view = document.getElementById("view");
  let frames = 0, flies = 0, here = false, began_to_load = false;
  const ask = (part) => fetch("data/village.wshard", { headers: { Range: "bytes=" + part }, cache: "no-store" }).then((r) => r.status === 429);
  const load = async () => {
    let refused = (await Promise.all(Array.from({ length: 40 }, (_, i) => ask(i + "-" + i)))).includes(true);
    if (refused) document.getElementById("loading").insertAdjacentHTML("beforeend", "<p role=status>The server has asked us to slow down</p>");
    for (let wait = 4500; refused; wait = 9000) {
      await new Promise((go) => setTimeout(go, ${broken === 'twice'} ? 2000 : wait));
      refused = await ask("0-0");
    }
    here = true;
  };
  window.engine2 = { state: () => "loading", canFly: () => !!flies, overlay() {}, stop() {}, mouseSpeed() {}, play: () => new Promise(() => {}), pose: async () => {},
    progress: () => ({ frames, cell: [0, 0], at: [0, 2, 0], way: 0 }), results: () => ({ view_to: { pose: [0, 0, 0, 0, 2, 0, 0, 0] }, stream: { detail: 1, brain: { easing: ${broken === 'shape'} && flies && performance.now() - flies > 3000 ? 400 : 0 } } }) };
  const late = () => performance.now() - began > 3000;
  const leave = () => { if (flies) return; flies = performance.now(); document.getElementById("loading")?.remove(); };
  screen.progress = () => {
    if (late() && !began_to_load) { began_to_load = true; setTimeout(load, ${broken === 'early'} ? 2000 : 0); }
    const ready = ${broken !== 'never'} && late() && (here || ${broken === 'early'});
    if (ready) leave();
    return { ...progress(), ready, share: ready ? 1 : 0.3, got: 2e8, total: 7e8, left: 20, early: false };
  };
  screen.begin = () => !!flies;
  const draw = () => {
    requestAnimationFrame(draw);
    if (${broken === 'pictures'} && flies && performance.now() - flies > 2000) return;
    frames++;
    const g = view.getContext("2d");
    for (let i = 0; i < 400; i++) { g.fillStyle = "hsl(" + Math.random() * 360 + " 60% 50%)"; g.fillRect(Math.random() * view.width, Math.random() * view.height, 9, 9); }
  };
  draw();
};
`;
/** The same page, broken on purpose where somebody said so. */
function pageToTry(): [page: string, data: string] {
  if (!standIn && !o.break) return [built!, shards!];
  const page = join(work, 'page'), data = shards ?? join(work, 'data');
  cpSync(built!, page, { recursive: true });
  if (o.break === 'button') writeFileSync(join(page, 'menu.js'), `${readFileSync(join(page, 'menu.js'), 'utf8')}
    setTimeout(() => document.body.insertAdjacentHTML("beforeend", '<button style="position:fixed;z-index:99;top:0">Fly now</button>'), 2500);`);
  if (standIn) {
    mkdirSync(data);
    writeFileSync(join(data, asked(madeOf(built!), 'world.wsworld')), world());
    writeFileSync(join(data, 'village.wshard'), Buffer.alloc(1000));
    writeFileSync(join(page, 'client.js'), STAND_IN(o.break ?? ''));
    writeFileSync(join(page, 'client_bg.wasm'), '');
    writeFileSync(join(page, 'worker.js'), 'postMessage({ here: true });\n');
  } else if (o.break !== 'button') {
    const change = (name: string, how: (was: string) => string) => { const file = join(page, name), was = readFileSync(file, 'utf8'), now = how(was); if (now === was) throw new Error(`--break ${o.break} finds nothing to break in ${name}`); writeFileSync(file, now); };
    // Of one worker that is stuck nobody hears a word. Of the other one hears everything, but it draws no more.
    if (o.break === 'never') change('worker.js', () => 'self.onmessage = () => {};\npostMessage({ here: true });\n');
    else if (o.break === 'early' || o.break === 'shape') change('loading.js', (was) => was.replace('if (!fit || lacks()) ', 'if (fit) return true;\n    if (!fit || lacks()) '));
    else change('worker.js', (was) => `{
      let ended = false;
      const next = self.requestAnimationFrame.bind(self);
      self.requestAnimationFrame = (draw) => next((at) => (ended ? 0 : draw(at)));
      new BroadcastChannel("visit.ts").onmessage = () => setTimeout(() => { ended = true; }, 2000);
    }\n${was}`);
  }
  return [page, data];
}

// ---- one visit -----------------------------------------------------------------------------------

/** Runs in the page from its first moment on, ten times a second, so that nothing is missed between two questions from here. */
const WATCH = `(() => {
  Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false });
  const seen = (e) => !!e && e.checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const text = (pick) => [...document.querySelectorAll(pick)].filter(seen).map((e) => e.innerText.replace(/\\s+/g, " ").trim()).filter(Boolean).join(" | "), ask = (f) => { try { return f() ?? null; } catch { return null; } };
  /** A button that can be pressed while one waits, and says that it leads in. */
  const way = (mode) => [...document.querySelectorAll(mode === "waiting" ? "button" : ".early")].filter((b) => seen(b) && !b.disabled && /\\b(fly|play|enter|start|go in)\\b/i.test(b.innerText)).map((b) => b.innerText.replace(/\\s+/g, " ").trim())[0] ?? "";
  window.looks = [];
  setInterval(() => {
    const how = ask(() => window.loadingScreen?.progress?.()) ?? {}, mode = document.getElementById("menu")?.dataset.mode ?? "no menu", stream = mode === "flying" ? ask(() => window.engine2.results(true).stream) : null, play = document.querySelector("#menu .play");
    looks.push({ at: Date.now(), mode, play: seen(play) && !play.disabled, before: way(mode), share: how.share ?? 0, frames: ask(() => window.engine2.progress().frames) ?? 0, easing: stream?.brain.easing ?? null, detail: stream?.detail ?? null,
      state: ask(() => window.engine2.state()) ?? "no engine", fault: text("#loading .fault"), says: text(mode === "waiting" ? "#loading" : "[role=alert], [role=status], #menu .come, #menu-note, #paused"), isolated: self.crossOriginIsolated,
      line: mode === "waiting" ? [text("#loading .share"), text('#loading [data-el="bytes"]'), text('#loading [data-el="now"]')].join("  ") : "" });
  }, 100);
})()`;
interface Look { at: number; mode: string; play: boolean; before: string; share: number; frames: number; easing: number | null; detail: number | null; state: string; fault: string; says: string; isolated: boolean; line: string }

/** What is wrong with a visit in which one stood still for `watch` seconds after one was in, or "". `asked`: when a part of a zone was asked for. */
function judge(looks: Look[], pressed: number, asked: number[], watch: number): string {
  const way = looks.find((l) => l.before), since = (at: number, from: number) => `${((at - from) / 1000).toFixed(1)} s`;
  if (way) return `a button lets one in before all is here: "${way.before}"`;
  const waits = looks.find((l) => l.at >= pressed && l.mode === 'waiting'), begins = looks.find((l) => l.mode === 'flying');
  if (!begins) return 'one never got in';
  if (!waits) return 'PLAY was pressed, and it never said that it waits. That says nothing if all was here by then: --mbit has to be less';
  if (!waits.says) return 'it waits, and says nothing';
  const late = asked.filter((at) => at > begins.at + 500);
  if (late.length) return `one was in before all was here: ${late.length} parts of zones were asked for after that, the last one ${since(late.at(-1)!, begins.at)} later`;
  const still = looks.filter((l) => l.at >= begins.at && l.at <= begins.at + watch * 1000);
  if (still.some((l) => l.mode !== 'flying' || l.fault)) return 'one was in, and then it ended';
  if (!still.length || still.at(-1)!.at < begins.at + watch * 1000 - 1500) return 'one was in, and then the page didn\'t answer any more';
  let last = still[0]!;
  for (const l of still) {
    if (l.frames > last.frames) last = l;
    else if (l.at - last.at > 1000) return `no new picture for more than a second, ${since(last.at, begins.at)} after one was in`;
  }
  if (still.some((l) => l.easing === null)) return 'the engine doesn\'t say whether shapes change, so nobody knows';
  const moves = still.filter((l, i) => l.easing! > 0 || (i > 0 && l.detail !== still[i - 1]!.detail));
  if (moves.some((l) => l.easing! > FEW) || Math.abs(still.at(-1)!.detail! - still[0]!.detail!) > 0.02) return `shapes changed while one stood still: in ${moves.length} of ${still.length} looks, from ${since(moves[0]!.at, begins.at)} to ${since(moves.at(-1)!.at, begins.at)} after one was in, up to ${Math.max(...moves.map((l) => l.easing!))} at once, detail ${still[0]!.detail} to ${still.at(-1)!.detail}`;
  return '';
}

/** So many shapes at once may still fade over in the first seconds without the visit being wrong: 53.1 had 28 of thousands, for less than a second. They are told. */
const FEW = 60;
const fading = (looks: Look[], from: number, to: number) => looks.filter((l) => l.at >= from && l.at <= to && l.easing! > 0);

/** The world stands in the middle of a picture. What is empty has one colour there, or a few. `lit`: how much of all of it isn't black. */
function drawn(png: Buffer, scale: number): { stands: boolean; lit: number } {
  const { width, height, rgba } = decodePng(png), half = 100 * scale, colours = new Set<number>();
  for (let y = (height >> 1) - half; y < (height >> 1) + half; y += 3) for (let x = (width >> 1) - half; x < (width >> 1) + half; x += 3) {
    const at = (y * width + x) * 4;
    colours.add((rgba[at]! >> 3 << 10) | (rgba[at + 1]! >> 3 << 5) | (rgba[at + 2]! >> 3));
  }
  let lit = 0;
  for (let at = 0; at < rgba.length; at += 4) if (Math.max(rgba[at]!, rgba[at + 1]!, rgba[at + 2]!) > 16) lit++;
  return { stands: colours.size > 40, lit: lit / (width * height) };
}

/** The page's own word: its canvas, drawn from inside the page straight after one of its pictures. The other pictures come from the browser. */
const OWN = `new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
  const view = document.getElementById("view"), to = document.createElement("canvas");
  to.width = view.width; to.height = view.height;
  try { to.getContext("2d").drawImage(view, 0, 0); done(to.toDataURL("image/png")); } catch (e) { done("not: " + e); }
})))`;

/** What the loading screen counted, without its clock, which always runs: how much, how many MB, and the line that says what it does. Each
 *  once, with the seconds since the visit began, and how long the same stood at most. */
function wordsOf(looks: Look[], began: number): { lines: string[]; longest: number } {
  const lines: string[] = [], waits = looks.filter((l) => l.mode === 'waiting' && l.line.trim());
  let from = 0, longest = 0;
  waits.forEach((l, i) => {
    if (!i || l.line !== waits[i - 1]!.line) { lines.push(`${((l.at - began) / 1000).toFixed(1)} s  ${l.line}`); from = l.at; }
    longest = Math.max(longest, l.at - from);
  });
  return { lines, longest };
}

async function visit(name: (typeof ENGINES)[number][0], engine: string, site: Site | null): Promise<boolean> {
  const phone = name === 'safari', profile = mkdtempSync(join(work, 'profile-')), said: string[] = [], looks: Look[] = [];
  const how = {
    headless: true, ...(name === 'mac' ? { ...noWayOut(), ignoreHTTPSErrors: true, viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 } : phone ? { ...noWayOut(), ignoreHTTPSErrors: true, viewport: { width: 402, height: 714 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: PHONE }
      : { channel: process.env.CHANNEL ?? 'chrome', args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', ...stayInside(), ...(site ? [site.trust] : []), ...(standIn ? ['--disable-gpu'] : [])], viewport: { width: 1496, height: 752 }, deviceScaleFactor: 2 }),
  };
  const alone = o.private ? await pw[engine].launch(how) : null, context = alone ? await alone.newContext(how) : await pw[engine].launchPersistentContext(profile, how);
  try {
    await context.addInitScript(WATCH);
    const p = await context.newPage(), began = Date.now(), since = (at = Date.now()) => ((at - began) / 1000).toFixed(1);
    p.on('pageerror', (e: Error) => said.push(`error: ${e.message.slice(0, 300)}`));
    p.on('console', (m: any) => { if (['error', 'warning'].includes(m.type())) said.push(`console: ${m.text().slice(0, 300)}`); });
    p.on('crash', () => said.push('the page crashed'));
    /** Everything that the page saw since the last question. One that hangs doesn't answer. */
    const look = () => Promise.race([p.evaluate('window.looks?.splice(0) ?? []').then((now: Look[]) => { looks.push(...now); return true; }, () => false), sleep(3000).then(() => false)]);
    const until = async (seconds: number, done: (l: Look) => boolean, each = async (_: Look) => {}) => { for (const end = Date.now() + seconds * 1000; Date.now() < end; await sleep(100)) { const from = looks.length; await look(); if (looks.slice(from).some((l) => l.fault || done(l)) || said.includes('the page crashed')) break; if (looks.length > from) await each(looks.at(-1)!); } return looks.find(done); };
    const red = async (what: string) => {
      const file = join(out, `${name}.png`), answers = await look(), l = looks.at(-1), taken = await p.screenshot({ path: file, timeout: 5000 }).then(() => true, () => false);
      console.log(`WRONG ${name}: ${what}`);
      if (!answers) console.log('        the page itself doesn\'t answer any more; this is what it said last');
      const turns = looks.filter((x, i) => i === 0 || x.mode !== looks[i - 1]!.mode || x.isolated !== looks[i - 1]!.isolated);
      console.log(`        what it was: ${turns.map((x) => `${since(x.at)} s ${x.mode} (${Math.floor(x.share * 100)}%)`).join(', ')}`);
      if (l) console.log(`        it is ${l.mode}, the engine says ${l.state}, ${Math.floor(l.share * 100)}% is here, ${l.frames} pictures so far${l.isolated ? '' : ', no shared memory'}`);
      for (const line of [...(l ? [l.fault, l.says] : []).filter(Boolean).map((s) => `the page: "${s}"`), ...new Set(said)].slice(0, 14)) console.log(`        ${line}`);
      if (taken) console.log(`        picture: ${file}`);
      return false;
    };
    // The page online gets an address of its own too.
    void p.goto(site?.url ?? `${o.at}${o.at!.includes('?') ? '&' : '?'}visit=${began.toString(36)}`, { waitUntil: 'commit' }).catch((e: Error) => said.push(`it can't be opened: ${e.message.split('\n')[0]}`));
    if (!(await until(40, (l) => l.play && l.isolated))) return await red('PLAY never came in 40 s');
    const wrong: string = await p.locator('#menu .play')[phone ? 'tap' : 'click']({ timeout: 5000 }).then(() => '', (e: Error) => e.message.replace(/\s+/g, ' ').slice(0, 300)), pressed = Date.now();
    if (wrong) return await red(`PLAY was there after ${since()} s, but can't be pressed: ${wrong}`);
    // GitHub Pages gives a file another mark (ETag) every few minutes, with the same bytes. Here it happens all the time.
    const marks = standIn ? 0 : setInterval(() => site?.another(), 3000);
    // Two pictures of the loading screen while files come, and two while it gets ready. More would hold up what is timed here.
    const taken = { files: 0, ready: 0 };
    let takenAt = 0;
    const begins = await until(limit, (l) => l.mode === 'flying', async (l) => {
      const what = /the graphics,|getting ready/i.test(l.line) ? 'ready' : 'files';
      if (l.mode !== 'waiting' || !l.line.trim() || taken[what] > 1 || (what === 'files' && (l.share < 0.3 || l.at - takenAt < 3000))) return;
      takenAt = l.at;
      taken[what]++;
      await p.screenshot({ path: join(out, `${name}-loading-${taken.files + taken.ready}.png`), timeout: 5000 }).catch(() => {});
    });
    clearInterval(marks);
    const { lines, longest } = wordsOf(looks, began);
    writeFileSync(join(out, `${name}-said.txt`), lines.join('\n') + '\n');
    console.log(`      the loading screen changed ${Math.max(0, lines.length - 1)} times and stood still for ${(longest / 1000).toFixed(1)} s at most; the last: "${lines.at(-1) ?? ''}"`);
    if (begins && o.break === 'pictures' && !standIn) await p.evaluate('new BroadcastChannel("visit.ts").postMessage("end")');
    if (begins) for (const end = begins.at + watch * 1000 + 500; Date.now() < end; await sleep(500)) if (!(await look())) break;
    if (site) writeFileSync(join(out, `${name}-asked.json`), JSON.stringify({ began, in: begins?.at, asked: site.asked }));
    const zones = (site?.asked ?? []).filter((a) => a.name.endsWith('.wshard')), why = judge(looks, pressed, !standIn && o.break === 'shape' ? [] : zones.map((a) => a.at), watch) || (site ? counted(name, site, looks) : '');
    if (why) return await red(`${why}${begins ? '' : `, ${limit} s`}`);
    // What the browser itself gives of the page, as somebody sees it: the first one that Safari's engine gives of a canvas may be empty (away.ts). A picture without the world is kept (`-empty-1.png`) and told, and one more taken.
    const file = join(out, `${name}.png`), scale = phone ? 3 : 2, tries: string[] = [];
    for (let stands = false; !stands;) {
      const png: Buffer = await p.screenshot({ path: file, timeout: 10_000 }), is = drawn(png, scale);
      stands = is.stands;
      tries.push(`${Math.round(is.lit * 100)}%`);
      if (!stands) writeFileSync(join(out, `${name}-empty-${tries.length}.png`), png);
      if (!stands && tries.length === 5) break;
      if (!stands) await sleep(500);
    }
    const own: string = await Promise.race([p.evaluate(OWN), sleep(5000).then(() => 'not: no answer')]).catch((e: Error) => `not: ${e.message.slice(0, 200)}`);
    if (own.startsWith('data:')) writeFileSync(join(out, `${name}-own.png`), Buffer.from(own.slice(own.indexOf(',') + 1), 'base64'));
    const ownLit = own.startsWith('data:') ? `${Math.round(drawn(Buffer.from(own.slice(own.indexOf(',') + 1), 'base64'), 1).lit * 100)}%` : own;
    console.log(`      not black in the browser's pictures: ${tries.join(', ')}; in the page's own: ${ownLit}`);
    if (tries.length === 5) return await red('it counts pictures, but the middle of the screen is empty in five pictures one after the other');
    if (said.some((s) => s.startsWith('error') || s.startsWith('the page crashed'))) return await red('one is in, but not without errors');
    const whole = site ? wholeOnes(zones, site.has) : [];
    if (whole.length || said.some((s) => /not a part|can't be had/.test(s))) return await red(`the server's files got another mark on the way, and then ${whole.length} of ${zones.length} parts of zones came as whole files`);
    const still = looks.filter((l) => l.at >= begins!.at);
    console.log(`ok    ${name}: PLAY pressed after ${since(pressed)} s, in after ${since(begins!.at)} s, then ${watch} s with ${fading(looks, begins!.at, begins!.at + watch * 1000).length || 'no'} looks in which a few shapes still faded over, and ${Math.round((still.at(-1)!.frames - still[0]!.frames) / ((still.at(-1)!.at - still[0]!.at) / 1000))} pictures a second. ${file}`);
    return true;
  } catch (e) {
    console.log(`WRONG ${name}: broke off: ${String((e as Error).message).replace(/\s+/g, ' ').slice(0, 500)}`);
    return false;
  } finally {
    await Promise.race([context.close().then(() => alone?.close()), sleep(10_000)]);
  }
}

/** What is wrong with the requests of the whole visit. GitHub Pages refuses everything after some thousands in a few minutes, for all who share an address. */
function counted(name: string, site: Site, looks: Look[]): string {
  const began = site.asked[0]!.at, all = site.asked, refused = all.filter((a) => a.status === 429);
  const sort = (a: (typeof all)[number]) => (/\.wshard$/.test(a.name) ? (a.end - a.start < 200_000 ? 'small parts of zones' : 'larger ones') : /\.tables$/.test(a.name) ? 'tables' : /\.wshero$/.test(a.name) ? 'people' : /^data\//.test(a.name) ? 'the world\'s own' : 'the page');
  const sums = new Map<string, number>();
  for (const a of all) sums.set(sort(a), (sums.get(sort(a)) ?? 0) + 1);
  console.log(`      ${all.length} requests for ${(all.reduce((sum, a) => sum + a.sent, 0) / 1e6).toFixed(0)} MB, ${all.filter((a) => a.cut).length} broken off, ${refused.length} refused; ${[...sums].map(([what, n]) => `${what} ${n}`).join(', ')}`);
  // All that was asked for from the first refusal until the server answered again, and by whom.
  const pauses = pausesIn(all), after = (at: number) => `${((at - began) / 1000).toFixed(1)} s`;
  for (const p of pauses) {
    console.log(`      refused from ${after(p.from)} on, and answered again ${p.to < Infinity ? `after ${after(p.to)}` : 'never'}. Asked for meanwhile:`);
    for (const a of p.asked) console.log(`        ${after(a.at)} ${askerOf(a.name)}: ${a.name} ${a.range || 'whole'}, ${a.status}`);
  }
  const most = Number(o.requests ?? REQUESTS[name]![Number(o.private)]);
  if (!o.refuse) return refused.length ? `the server refused ${refused.length} requests, after ${all.indexOf(refused[0]!)}` : all.length > most ? `the visit took ${all.length} requests, and ${most} are allowed` : '';
  if (!refused.length) return 'the server never had to refuse anything, which says nothing';
  const soon = pauses.flatMap((p) => p.wrong);
  if (soon.length) return `the server asked for a pause, and ${soon.length} requests came in the middle of it: ${soon.slice(0, 5).join('; ')}`;
  return silentIn(pauses, looks.filter((l) => l.mode === 'waiting').map((l) => ({ at: l.at, text: l.says }))).join('; ') || (looks.some((l) => /slow down/.test(l.says)) ? '' : 'the server asked for a pause, and the page never said so');
}

let bad = 0;
try {
  if (!standIn) for (let said = ''; ;) {
    const before = takeTurn(o.turn ?? join(root, 'out/flight/running'), undefined, 'timing');
    if (!before) break;
    if (before.other !== said) console.log(`waiting for ${said = before.other}`);
    await sleep(2000);
  }
  const [page, data] = o.at ? [] : pageToTry();
  for (const [name, engine] of ENGINES) {
    if (only && only !== name) continue;
    // Another port each time is another address.
    const site = page ? await serve(page, data!, work) : null;
    site?.line(Number(o.mbit) || null, 50);
    if (o.refuse) site?.refuse(refuseAt, refuseIn);
    if (!(await visit(name, engine, site))) bad++;
    site?.close();
  }
  if (bad && loadavg()[0]! > 5 * cpus().length) console.log(`This Mac was very busy (${loadavg()[0]!.toFixed(0)}), which makes everything late.`);
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
process.exit(bad ? 1 : 0);
