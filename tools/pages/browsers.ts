// Does the page work in Chrome, in Safari's engine and in Firefox, on a computer and on a phone?
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/browsers.ts [chrome|safari|firefox] [web folder]
//   ... node tools/pages/browsers.ts --card <built page> <shard files> [chrome|safari|firefox]
//
// It needs Playwright and its browsers (`npx playwright install webkit firefox`), and uses the real
// Chrome. PLAYWRIGHT isn't needed where `import "playwright-core"` finds it. All run without a window.
//
// Without --card a stand-in takes the engine's place: no build, no world, no graphics card. The page is
// served as GitHub Pages does it (like.ts), and each browser starts as on a first visit. Looked at:
// menu, sheets, loading screen, flying, pause and error, each with everything in sight and big enough.
//
// With --card the real engine loads the real world, one browser at a time and only when nobody else has
// the graphics card. Where the browser has no WebGPU, the plain error has to show, and never a white page.
//
// Playwright's WebKit has Safari's engine, but isn't Safari on an iPhone: no notch, no bars that come and
// go, another graphics card, more memory.
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer, type AddressInfo } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { takeTurn } from '../flight/src/steps.ts';
import { temporary } from '../flight/src/temp.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const root = join(dirname(fileURLToPath(import.meta.url)), '../..');
const words = process.argv.slice(2), card = words[0] === '--card', [built, shards] = card ? words.slice(1, 3) : [];
const rest = words.slice(card ? 3 : 0), only = rest.find((w) => w in { chrome: 1, safari: 1, firefox: 1 }), folder = rest.find((w) => w !== only);
if (card && (!built || !shards)) throw new Error('Usage: browsers.ts --card <built page> <shard files> [chrome|safari|firefox]');

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const size = process.env.SIZE;                    // `SIZE=402x714,750x341` looks at these alone
const SIZES = ([['computer', 1496, 752], ['phone upright', 402, 714], ['phone with all bars', 390, 664], ['phone with small bars', 390, 698], ['small phone upright', 320, 480], ['phone on its side', 750, 341]] as const).filter(([, w, h]) => !size || size.split(',').includes(`${w}x${h}`));
const BROWSERS = [['chrome', 'chromium'], ['safari', 'webkit'], ['firefox', 'firefox']] as const;

const pw = await (async () => {
  try {
    return createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');
  } catch (e) {
    throw new Error(`Playwright isn't here (${(e as Error).message.split('\n')[0]}). Set PLAYWRIGHT to the folder of playwright-core.`);
  }
})();

// ---- what is served ----------------------------------------------------------------------------

const work = temporary('browsers-'), pictures = join(root, 'out/browsers');
mkdirSync(pictures, { recursive: true });

/** The start of a world file: its kinds of zone, and which one stands in each cell. */
function world(kinds: string[], side: number): Buffer {
  const head = Buffer.alloc(384), names = Buffer.alloc(kinds.length * 128), cells = Buffer.alloc(side * side * 64);
  head.write('WSWORLD1');
  head.writeUInt32LE(192, 12);
  [['SHRD', 128, 384, kinds.length], ['CELL', 64, 384 + names.length, side * side]].forEach(([tag, stride, from, rows], i) => {
    head.write(tag as string, 128 + i * 32);
    [stride, from, rows].forEach((n, k) => head.writeUInt32LE(n as number, 132 + i * 32 + k * 4));
  });
  kinds.forEach((k, i) => names.write(k, i * 128 + 40));
  for (let i = 0; i < side * side; i++) cells.writeUInt32LE((i + Math.floor(kinds.length / 2)) % kinds.length, i * 64);
  return Buffer.concat([head, names, cells]);
}

/** In place of the engine. `fault=` in the address is what it stops with; `ready()` lets one fly. */
const STAND_IN = `export default async () => {};
export const page_main = () => {
  const fault = new URLSearchParams(location.search).get("fault");
  let flies = false;
  window.heard = [];
  addEventListener("keydown", (e) => window.heard.push(e.code));
  window.engine2 = { state: () => (flies ? "running" : "loading"), canFly: () => flies, overlay() {}, stop() {}, mouseSpeed() {}, play: () => new Promise(() => {}), pose: async () => {}, push() {}, place: () => ({ x: 10, y: 2, z: 20, cell: [0, 0], heading: 0, walking: false, riding: false, mount: 0, swims: 0, people: 1 }),
    progress: () => ({ cell: [0, 0], at: [10, 2, 20], way: 0 }), results: () => ({ view_to: { pose: [0, 0, 0, 0, 2, 0, 0, 0] } }) };
  // The line: it breaks and waits for the page to ask again, and then goes on.
  const say = (step, value) => window.loadingScreen.port.postMessage({ step, value });
  window.asked = 0;
  window.loadingScreen.port.onmessage = ({ data }) => { if (data === "again") window.asked++; };
  window.line = { breaks(early) { if (!early) say("kinds", ["village"]); say("broken", { why: "Load failed", wait: 0 }); }, comes() { say("bytes", 1e6); } };
  // How far the world is, as the loader says it: \`early\` is every zone in simple form.
  window.comes = (now) => {
    const screen = window.loadingScreen, { progress, begin } = screen;
    screen.progress = () => ({ ...progress(), ...(progress().ready ? {} : now) });
    screen.begin = () => { if (now.early && !progress().ready) { document.getElementById("loading").remove(); flies = true; } return !!now.early || progress().ready; };
  };
  window.ready = () => { flies = true; window.loadingScreen({ ready: "yes" }); };
  if (fault) setTimeout(() => window.loadingScreen.fail(fault), 300);
};
`;
let page = built, data = shards;
if (!card) {
  [page, data] = [join(work, 'site'), join(work, 'data')];
  mkdirSync(data);
  cpSync(folder ?? join(root, 'web'), page, { recursive: true });
  writeFileSync(join(page, 'client.js'), STAND_IN);
  // index.html asks for these two itself.
  writeFileSync(join(page, 'client_bg.wasm'), '');
  writeFileSync(join(page, 'worker.js'), 'postMessage({ here: true });\n');
  writeFileSync(join(data, 'village.wshard'), Buffer.alloc(5_000_000));   // only its size is asked for
  writeFileSync(join(data, 'world.traits'), 'world 1\nhome village\nhero spirit\nhero rook\n');
  const zones = ['village', 'sky-reach', 'glowfen', 'nalati', 'brasscap', 'pine-hollow', 'mossgate', 'signal-dunes', 'cratefall', 'driftwood'];
  writeFileSync(join(data, 'world.wsworld'), world(zones, 9));
  // The colours, roads and heights on the menu's map, as the program tables puts them together.
  writeFileSync(join(data, 'world.map'), zones.map((z) => `zone ${z}\n${readFileSync(join(root, 'zones', z, 'map.txt'), 'utf8')}`).join(''));
  cpSync(join(root, 'tools/world/world.head'), join(data, 'world.traits'));   // whom one can be there: the menu reads it
}
/** A port that nobody uses just now. */
const port = await new Promise<number>((got) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => got(port)); }); });
const server = spawn(process.execPath, [join(root, 'tools/pages/like.ts'), String(port), page!, data!], { stdio: ['ignore', 'pipe', 'inherit'] });
const base = `http://127.0.0.1:${port}/`;

// ---- what is looked at -------------------------------------------------------------------------

/** Runs in the page: what is missing, out of sight, covered, or too small for a finger. */
function look([need, press, fingers]: [string[], string[], boolean]): string[] {
  const wrong: string[] = [], w = innerWidth, h = innerHeight, all = document.scrollingElement!;
  if (all.scrollWidth > w || all.scrollHeight > h) wrong.push(`the page scrolls: ${all.scrollWidth} x ${all.scrollHeight}`);
  const seen = (e: Element) => (e as any).checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest('[inert]');
  const name = (e: Element) => `"${(e.textContent ?? '').trim().slice(0, 20) || e.id || e.className}"`;
  const inside = (r: DOMRect) => r.left >= -0.5 && r.top >= -0.5 && r.right <= w + 0.5 && r.bottom <= h + 0.5;
  const boxes: [Element, DOMRect][] = [];
  // The line under the title may be missing where there is no room for it, but nothing may lie on it.
  for (const pick of [...need, ...press, '#menu .tag']) {
    const found = [...document.querySelectorAll(pick)].filter((e) => seen(e) && !(pick === '#menu .tag' && document.querySelector('#menu .sheet')));
    if (!found.length && pick !== '#menu .tag') wrong.push(`missing: ${pick}`);
    for (const e of found) {
      const r = e.getBoundingClientRect();
      if (!inside(r)) wrong.push(`out of sight: ${name(e)}`);
      boxes.push([e, r]);
    }
  }
  boxes.forEach(([a, r], i) => boxes.slice(i + 1).forEach(([b, q]) => {
    if (a === b || a.contains(b) || b.contains(a)) return;
    if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1) wrong.push(`${name(a)} lies on ${name(b)}`);
  }));
  for (const pick of press) for (const e of [...document.querySelectorAll(pick)].filter(seen)) {
    const r = e.getBoundingClientRect(), hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    if (inside(r) && hit !== e && !e.contains(hit)) wrong.push(`can't be pressed: ${name(e)}`);
    if (fingers && (r.width < 43.5 || r.height < 43.5)) wrong.push(`small for a finger: ${name(e)}, ${Math.round(r.width)} x ${Math.round(r.height)}`);
  }
  return wrong;
}

let bad = 0;
/** One browser in one size. */
async function visit(name: string, engine: string, [size, width, height]: readonly [string, number, number], run: (v: Visit) => Promise<void>, before = '', disk = false) {
  const phone = size !== 'computer', where = `${name}, ${size}`;
  const how = {
    headless: true, ...(engine === 'chromium' ? { channel: 'chrome', args: ['--mute-audio', '--use-mock-keychain', '--password-store=basic', ...(card ? [] : ['--disable-gpu'])] } : {}),
    ...(engine === 'firefox' ? { firefoxUserPrefs: { 'dom.webgpu.enabled': true, 'media.volume_scale': '0.0' } } : {}),
  };
  const what = { viewport: { width, height }, deviceScaleFactor: phone ? 3 : 2, hasTouch: phone, ...(phone && engine !== 'firefox' ? { isMobile: true, userAgent: PHONE } : {}) };
  // With `disk` a profile like a person's. Otherwise as in a private window, where Safari gives no disk.
  const profile = disk ? mkdtempSync(join(work, 'profile-')) : '';
  const browser = disk ? null : await pw[engine].launch(how);
  const context = browser ? await browser.newContext(what) : await pw[engine].launchPersistentContext(profile, { ...how, ...what });
  const say = (what: string, wrong: string[] = []) => {
    if (wrong.length) bad++;
    console.log(`${wrong.length ? 'WRONG' : 'ok   '} ${where}: ${what}${wrong.length ? `\n        ${wrong.join('\n        ')}` : ''}`);
  };
  try {
    // Like a person's browser, or there is no menu.
    await context.addInitScript(`Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); ${before}`);
    const p = await context.newPage(), errors: string[] = [];
    p.on('pageerror', (e: Error) => errors.push(`error in the page: ${e.message.slice(0, 200)}`));
    // Safari's engine says "due to access control checks" of a file of the page's own address when the page is left while that file
    // still comes, 5 ms before the next one begins. The next page asks for it anew, and it is no error. Without a next page it is one.
    let cut = 0;
    p.on('pageerror', (e: Error) => { if (/ due to access control checks\.?$/.test(e.message)) cut = Date.now(); });
    p.on('framenavigated', () => {
      for (let i = errors.length; Date.now() - cut < 250 && i--;) if (/ due to access control checks\.?$/.test(errors[i]!)) errors.splice(i, 1);
      cut = 0;
    });
    p.on('console', (m: any) => { if (m.type() === 'error' && !/\.(tables|kinds)$/.test(m.location()?.url ?? '')) errors.push(`the console: ${m.text().slice(0, 200)}`); });
    p.on('response', (r: any) => { if (r.status() >= 400 && !/\.(tables|kinds)$/.test(r.url())) errors.push(`${r.status()} ${r.url()}`); });
    p.on('crash', () => errors.push('the page crashed'));
    const file = (what: string) => join(pictures, `${name}-${width}x${height}-${what}.png`);
    await run({
      p, phone, engine, errors, say,
      check: async (what, need, press) => {
        await sleep(300);
        const wrong: string[] = await p.evaluate(look, [need, press, phone]);
        await p.screenshot({ path: file(what.replace(/\W+/g, '-')) });
        say(what, wrong);
      },
      until: async (expression, ms) => p.waitForFunction(expression, null, { timeout: ms }).then(() => true, () => false),
    });
  } catch (e) {
    say('broke off', [String((e as Error).message).replace(/\s+/g, ' ').slice(0, 700)]);
  } finally {
    await context.close();
    await browser?.close();
  }
}
interface Visit {
  p: any; phone: boolean; engine: string; errors: string[]; say(what: string, wrong?: string[]): void;
  check(what: string, need: string[], press: string[]): Promise<void>; until(expression: string, ms: number): Promise<boolean>;
}

const MODE = `document.getElementById('menu')?.dataset.mode`;
/** What the engine stopped with, as the error screen says it. */
const REASON = `(document.querySelector('#loading .fault').innerText.match(/^error.*/m)?.[0] ?? 'no reason given')`;
const ENTRIES = ['#menu .play', '#menu .item'];
/** Both thumbs, or a key, and back to the menu. The same with the stand-in and with the engine. */
async function fly(v: Visit) {
  const { p } = v;
  if (v.phone) {
    await v.check('flying', [], ['#touch button']);
    if (await p.evaluate('!!document.pointerLockElement')) v.say('PLAY by finger', ['it takes the mouse, and then a touch has no place']);
    const heard = await p.evaluate(async () => {
      const layer = document.getElementById('touch')!, engine = (window as any).engine2, push = engine.push, pushes: number[][] = [];
      let turned = 0;
      const turn = (e: MouseEvent) => { turned += e.movementX; };
      engine.push = (...way: number[]) => { pushes.push(way); push.call(engine, ...way); };
      document.addEventListener('mousemove', turn);
      const at = (type: string, pointerId: number, x: number, y: number) => layer.dispatchEvent(new PointerEvent(type, { pointerId, clientX: x * innerWidth, clientY: y * innerHeight, bubbles: true, cancelable: true, pointerType: 'touch' }));
      at('pointerdown', 11, 0.2, 0.85); at('pointermove', 11, 0.2, 0.6); at('pointerdown', 12, 0.6, 0.4); // 1 is the mouse
      for (let i = 1; i <= 8; i++) { at('pointermove', 12, 0.6 + i / 100, 0.4); await new Promise((r) => setTimeout(r, 40)); }
      at('pointerup', 11, 0.2, 0.6); at('pointerup', 12, 0.68, 0.4);
      engine.push = push;
      document.removeEventListener('mousemove', turn);
      return { ahead: pushes.some((w) => w[1]! > 0.2) && !pushes.at(-1)![1], turned };
    });
    v.say('two thumbs', [...(heard.ahead ? [] : ["pushing the left one ahead doesn't fly there, or never stops"]), ...(heard.turned > 0 ? [] : ["the right one doesn't turn the camera"])]);
    await p.locator('#touch button[aria-label=Menu]').tap();
  } else await p.keyboard.press('Escape');
  v.say('back to the menu', (await v.until(`${MODE} === 'paused'`, 3000)) ? [] : [`it is ${await p.evaluate(MODE)}`]);
}

async function standIn(v: Visit) {
  const { p } = v;
  let loads = 0;
  p.on('request', (q: any) => { if (q.isNavigationRequest() && q.frame() === p.mainFrame()) loads++; });
  await p.goto(base);
  await v.until(`crossOriginIsolated && document.querySelectorAll('#menu .card').length === 10`, 15_000);
  const [isolated, cards] = await p.evaluate(`[crossOriginIsolated, document.querySelectorAll('#menu .card').length]`);
  v.say('first visit', [...(isolated ? [] : ['no shared memory']), ...(cards === 10 ? [] : [`${cards} of 10 zones`]), ...(loads <= 2 ? [] : [`${loads} loads`])]);
  await v.check('menu', ['#menu .mark', '#menu .come', '#menu .card[aria-pressed=true]'], ENTRIES);
  for (const name of ['Controls', 'Settings']) {
    await p.locator('#menu .item', { hasText: name })[v.phone ? 'tap' : 'click']();
    await v.check(name, [], ['#menu .sheet .back']);
    if (name === 'Settings') {
      const heard = await p.evaluate(`(() => {
        const music = document.querySelector('#menu input[aria-label=Music]');
        music.value = 0;
        music.dispatchEvent(new Event('input'));
        return [music.parentElement.querySelector('output').textContent, JSON.parse(localStorage.getItem('engine2-settings')).music].join();
      })()`);
      v.say('Music off is remembered', heard === 'off,0' ? [] : [heard]);
    }
    await p.locator('#menu .sheet .back').click();
  }
  await p.locator('#menu .play')[v.phone ? 'tap' : 'click']();
  await v.check('loading screen', ['#loading .mark', '#loading .share', '#loading .top dl', '#loading .bar.all'], []);
  // The boxes below it may reach out of a small picture, so they only have to be there, and filled.
  const [boxes, rows]: number[] = await p.evaluate(`['> *', '.row'].map((s) => document.querySelectorAll('#loading [data-el=cols] ' + s).length)`);
  v.say('its detail boxes', boxes === 5 && rows! > 12 ? [] : [`there are ${boxes} with ${rows} rows`]);
  await line(v);
  await p.evaluate('window.ready()');
  v.say('flies by itself', (await v.until(`${MODE} === 'flying' && !document.getElementById('loading')`, 5000)) ? [] : [`it is ${await p.evaluate(MODE)}`]);
  const place: string = await p.evaluate('JSON.stringify(window.menuWorld.place())');
  v.say('where the player is', place === '{"cell":[0,0],"x":10,"y":2,"z":20,"kind":"pine-hollow","walking":false}' ? [] : [place]);
  await p.evaluate(`window.loadingScreen.port.postMessage({ step: 'too_much', value: { stopped: true, came: 1434e6, needed: 717e6, text: '' } })`);
  await v.until(`document.getElementById('paused')`, 3000);
  await v.check('downloading is paused', ['#paused p'], ['#paused button']);
  // At a computer the mouse steers and has no pointer, so there it is the key.
  const pressed = await (v.phone ? p.locator('#paused button').first().tap({ timeout: 15000 }) : p.keyboard.press('k')).then(() => '', (e: Error) => `: ${e.message.replace(/\s+/g, ' ').slice(0, 400)}`);
  v.say('Keep going', (await v.until(`!document.getElementById('paused')`, 3000)) === false ? [`the panel stays${pressed}`] : (await p.evaluate(MODE)) === 'flying' ? [] : [`it is ${await p.evaluate(MODE)}`]);
  await fly(v);
  await v.check('pause', ['#menu .mark'], ENTRIES);
  v.say('no errors', v.errors.splice(0));
  for (const [what, fault] of [['no card', 'no graphics card is available'], ['no WebGPU', 'this browser has no WebGPU'], ['no shared memory', 'this browser gives no shared memory'], ['anything else', 'something nobody thought of']] as const) {
    const before = p.viewportSize(), wide = !v.phone && what === 'anything else';
    if (wide) await p.setViewportSize({ width: 1728, height: 1117 });
    await p.goto(`${base}?fault=${encodeURIComponent(fault)}`);
    await v.until(`document.querySelector('#loading .fault')`, 8000);
    // The report opens by itself where it has room beside the error, on a busy computer a good while later.
    const beside: boolean = await p.evaluate(`matchMedia('(min-width: 1500px) and (min-height: 501px)').matches`);
    const came = await v.until(`document.getElementById('menu-report')`, beside ? 8000 : 1500);
    if (!came === beside) v.say(`the report beside ${what}`, [beside ? 'it never came' : 'it lies over the error']);
    await v.check(`error, ${what}`, ['#loading .mark', '#loading .fault h1', ...(came ? ['#menu-report .sheet'] : [])], v.phone ? [] : ['#loading .fault button']);
    if (came) await p.locator('#menu-report .back').click();
    if (wide) await p.setViewportSize(before!);
    const reason: string = await p.evaluate(REASON);
    if (!reason.includes(fault)) v.say(`the reason for ${what}`, [reason]);
    const text: string = await p.evaluate(`document.querySelector('#loading .fault ol')?.innerText ?? ''`);
    if (v.phone && v.engine === 'webkit' && /Chrome/.test(text)) v.say(`help for ${what}`, [`sends an iPhone to Chrome: ${text.replace(/\s+/g, ' ')}`]);
    if (v.phone) {
      const button = p.locator('#loading .fault button').first();
      await button.scrollIntoViewIfNeeded();
      await p.evaluate('window.seen = 1');   // a page that comes after this one doesn't have it
      const works = await Promise.all([p.waitForEvent('load', { timeout: 8000 }).then(() => true, () => false), button.tap({ timeout: 3000 }).catch(() => {})]);
      if (!works[0]) v.say(`"Try again" for ${what}`, ['nothing happens']);
      // On an iPhone the page that loads again goes by `fresh.html`. Whoever tapped has to end at the same words, on a new page and not on
      // the small one, and it has to stay. The next step waits for that: one into the middle of the way is cancelled, and nobody goes so.
      const words = `!/fresh\\.html$/.test(location.pathname) && document.querySelector('#loading .fault')?.innerText.includes(${JSON.stringify(fault)})`;
      const back = await v.until(`!window.seen && ${words} && (window.seen = 2)`, 8000);
      await sleep(1000);
      if (!back) v.say(`after "Try again" for ${what}`, [`the error doesn't come back within 8 s: ${p.url()}`]);
      else if (!(await p.evaluate(`window.seen === 2 && ${words}`))) v.say(`after "Try again" for ${what}`, [`the page goes on loading by itself: ${p.url()}`]);
    }
  }
}

const REFUSED = `() => { throw new DOMException('The operation is insecure.', 'SecurityError'); }`;
/** What a browser may refuse, by its settings or in a private window. */
const NO_STORAGE = `for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { get: ${REFUSED} }); navigator.storage && (StorageManager.prototype.getDirectory = async () => (${REFUSED})());`;
const NO_WORKER = `if (window.ServiceWorkerContainer) ServiceWorkerContainer.prototype.register = async () => (${REFUSED})();`;
async function noStorage({ p, say, until, errors }: Visit) {
  let loads = 0;
  p.on('request', (q: any) => { if (q.isNavigationRequest() && q.frame() === p.mainFrame()) loads++; });
  await p.goto(base);
  const there = await until(`crossOriginIsolated && document.querySelectorAll('#menu .card').length === 10`, 10_000);
  await sleep(1000);
  say('storage refused', [...(there ? [] : ['no menu with shared memory']), ...(loads === 2 ? [] : [`${loads} loads, not 2`]), ...errors]);
}
async function noWorker({ p, say, until, check }: Visit) {
  await p.goto(base);
  const said = await until(`/shared memory/.test(document.querySelector('#loading .fault h1')?.textContent ?? '') && document.querySelector('#loading .mark').checkVisibility()`, 5000);
  say('service worker refused', said ? [] : ['nothing is said within 5 s']);
  await check('error, service worker refused', ['#loading .mark', '#loading .fault h1'], []);
}

/** A phone is locked or changes its network, and the download ends. It has to go on by itself. */
async function line({ p, say, until }: Visit) {
  const wrong: string[] = [], keys = `document.querySelector('#loading [data-el=keys]').innerText`;
  for (const early of [true, false]) {
    const when = early ? 'during the world file' : 'during a zone', before: number = await p.evaluate('window.asked');
    await p.evaluate(`window.line.breaks(${early})`);
    if (!(await until(`/broke off/.test(${keys})`, 3000))) wrong.push(`${when}: nothing is said`);
    // The page can't be hidden from here, so only the browser's word that it may be back.
    await p.evaluate(`dispatchEvent(new Event('online'))`);
    if (!(await until(`window.asked === ${before + 1}`, 3000))) wrong.push(`${when}: back on the net, it doesn't ask again`);
    if (!/broke off/.test(await p.evaluate(keys))) wrong.push(`${when}: no word about it while it tries`);
    // Still nothing: the loader gives up again, and the page asks by the clock.
    await p.evaluate(`window.line.breaks(${early})`);
    if (!(await until(`window.asked === ${before + 2}`, 12_000))) wrong.push(`${when}: it doesn't ask again by the clock`);
    await p.evaluate('window.line.comes()');
    if (!(await until(`!/broke off/.test(${keys})`, 3000))) wrong.push(`${when}: it still says so after it goes on`);
  }
  say('a broken line goes on by itself', wrong);
}

/** A phone in low graphics: PLAY and the benchmark wait for the first view only. There is no second button, and no word of how much the world has. */
async function firstView(v: Visit) {
  const { p } = v, tap = (pick: string) => p.locator(pick)[v.phone ? 'tap' : 'click'](), come = `document.querySelector('#menu .come').textContent`;
  const says = (step: string, value: unknown) => p.evaluate(`window.loadingScreen.port.postMessage(${JSON.stringify({ step, value })})`);
  const near = (done: number) => says('near', { done, total: 12e6 });
  const open = async () => {
    await p.goto(base);
    await v.until(`crossOriginIsolated && window.comes && document.querySelectorAll('#menu .card').length === 10`, 15_000);
    await says('parts', null);
    await near(3e6);
  };
  const shut = `[...document.querySelectorAll('#menu .item')].filter((b) => b.disabled).map((b) => b.textContent).join()`;
  await open();
  await v.until(`/25%/.test(${come})`, 3000);
  await v.check('menu, a quarter of the first view', ['#menu .mark', '#menu .come', '#menu .card[aria-pressed=true]'], ENTRIES);
  // One can fly, but not all of the first view is here.
  await p.evaluate('window.ready()');
  await sleep(500);
  const nav: string = await p.evaluate(`document.querySelector('#menu nav').innerText`), wrong: string[] = [];
  if (/\d of \d+ MB|everything|min left/.test(nav)) wrong.push(`it speaks of the whole world: ${nav.replace(/\s+/g, ' ')}`);
  if (await p.evaluate(`document.querySelector('#menu .early').checkVisibility()`)) wrong.push('there is a second button');
  if (await p.evaluate(`'flies' in document.getElementById('menu').dataset`)) wrong.push('it is ready before the first view is here');
  v.say('before the first view', wrong);
  await near(12e6);
  const ready = await v.until(`'flies' in document.getElementById('menu').dataset && !document.getElementById('loading') && !(${shut})`, 3000);
  v.say('with the first view PLAY and the benchmark are ready', ready ? [] : [`still shut: ${await p.evaluate(shut)}; ${await p.evaluate(come)}`]);
  await v.check('menu, the first view is here', ['#menu .mark', '#menu .come', '#menu .card[aria-pressed=true]'], ENTRIES);
  await tap('#menu .play');
  v.say('PLAY with the first view', (await v.until(`${MODE} === 'flying'`, 5000)) ? [] : [`it is ${await p.evaluate(MODE)}`]);
  // The rest goes on, and a line in the corner says so. Its time is said only while something comes.
  const corner = `(document.getElementById('sharpening')?.textContent ?? '')`;
  for (let i = 0; i < 12; i++) {
    await says('rest', { missing: 370e6 - i * 1e6, total: 380e6, rate: 2e6, zones: [370e6 - i * 1e6, 380e6] });
    await sleep(500);
  }
  const flows: string = await p.evaluate(corner);
  await sleep(5500);
  const stands: string = await p.evaluate(corner);
  v.say('the rest in the corner', [...(/359 MB to go, .*(min|s\b)/.test(flows) ? [] : [`while it comes: "${flows}"`]), ...(/359 MB to go$/.test(stands.trim()) ? [] : [`5 s after the last of it: "${stands}"`])]);
  await fly(v);
  // Pressed too soon, PLAY goes on by itself.
  await open();
  await tap('#menu .play');
  await sleep(400);
  const waits = await p.evaluate(MODE);
  await v.check('loading screen before the first view', ['#loading .mark'], []);
  await p.evaluate('window.ready()');
  await near(12e6);
  const flew = await v.until(`${MODE} === 'flying' && !document.getElementById('loading')`, 5000);
  v.say('PLAY pressed too soon starts by itself', [...(waits === 'waiting' ? [] : [`after PLAY it is ${waits}`]), ...(flew ? [] : [`then it is ${await p.evaluate(MODE)}`])]);
  v.say('the first view, no errors', v.errors.splice(0));
}

/** "Fly early": there as soon as every zone is in simple form, and PLAY still waits for all of it. */
async function early(v: Visit, base: string) {
  const { p } = v, EARLY = '#menu .early', shown = `document.querySelector('${EARLY}').checkVisibility()`;
  const comes = (share: number, now: boolean, left: number | null) => p.evaluate(`window.comes(${JSON.stringify({ share, early: now, ready: false, got: share * 687e6, total: 687e6, left })})`);
  await p.goto(base);
  await v.until(`crossOriginIsolated && window.comes && document.querySelectorAll('#menu .card').length === 10`, 15_000);
  await comes(0.12, false, 64);
  await v.until(`/12%/.test(document.querySelector('#menu .come').textContent)`, 3000);
  await v.check('menu, 12% here', ['#menu .mark', '#menu .come', '#menu .card[aria-pressed=true]'], ENTRIES);
  if (await p.evaluate(shown)) v.say('Fly early', ['it is offered before there is anything to fly in']);
  await comes(0.31, true, 48);
  await v.until(shown, 3000);
  await v.check('menu, one can fly early', ['#menu .mark', '#menu .come', '#menu .card[aria-pressed=true]'], [...ENTRIES, EARLY]);
  // PLAY waits for everything, also now.
  await p.locator('#menu .play')[v.phone ? 'tap' : 'click']();
  await sleep(600);
  const waits = await p.evaluate(MODE);
  // The loading screen's own button asks the menu.
  await p.evaluate('window.menu.fly()');
  const flew = await v.until(`${MODE} === 'flying' && !document.getElementById('loading')`, 5000);
  v.say('PLAY waits for all, Fly early does not', [...(waits === 'waiting' ? [] : [`after PLAY it is ${waits}`]), ...(flew ? [] : [`after Fly early it is ${await p.evaluate(MODE)}`])]);
  await fly(v);
  await v.check('pause, while the rest comes', ['#menu .mark'], ['#menu .play', '#menu .item:not(:disabled)']);
  const held = await p.evaluate(`[...document.querySelectorAll('#menu .item')].filter((b) => b.disabled).map((b) => b.textContent)`);
  if (held.length !== 1 || !/Benchmark/.test(held[0])) v.say('the pause', [`waiting for the rest: ${JSON.stringify(held)}, not only the benchmark`]);
  await p.evaluate('window.ready()');
  v.say('the rest arrives in the pause', (await v.until(`${MODE} === 'paused' && ![...document.querySelectorAll('#menu .item')].some((b) => b.disabled)`, 3000)) ? [] : [`it is ${await p.evaluate(MODE)}`]);
  // Straight from the title, by key where there are keys.
  await p.goto(base);
  await v.until('window.comes', 8000);
  await comes(0.31, true, null);
  await v.until(shown, 3000);
  if (v.phone) await p.locator(EARLY).tap();
  else {
    await p.locator('#menu .play').focus();
    await p.keyboard.press('ArrowUp');
    await p.keyboard.press('Enter');
  }
  v.say('Fly early from the title', (await v.until(`${MODE} === 'flying'`, 5000)) ? [] : [`it is ${await p.evaluate(MODE)}`]);
  v.say('Fly early, no errors', v.errors.splice(0));
}

async function real(v: Visit) {
  const { p } = v;
  await p.goto(base);
  const began = Date.now(), fault = `document.querySelector('#loading .fault h1')`;
  await v.until(`${fault} || window.engine2?.canFly?.()`, 180_000);
  const took = ((Date.now() - began) / 1000).toFixed(1), why = await p.evaluate(`${fault} ? ${fault}.textContent + ': ' + ${REASON} : ''`);
  const gpu = await p.evaluate('navigator.gpu ? navigator.gpu.requestAdapter().then((a) => !!a, () => false) : false');
  if (why) {
    // Without a card this is right. With one it is what somebody has to look at.
    v.say(`${gpu ? 'has a card, but stopped' : 'no graphics card here, and says so'} after ${took} s`, gpu ? [why] : []);
    return v.check('error', ['#loading .mark', '#loading .fault h1'], []);
  }
  if (!(await p.evaluate('window.engine2?.canFly?.() ?? false'))) return v.say('loading', [`neither flies nor says why after ${took} s`]);
  await v.check(`menu`, ['#menu .mark'], ENTRIES);
  await p.locator('#menu .play')[v.phone ? 'tap' : 'click']();
  v.say(`could fly after ${took} s, PLAY`, (await v.until(`${MODE} === 'flying'`, 15_000)) ? [] : [`it is ${await p.evaluate(MODE)}`]);
  await sleep(3000);
  await fly(v);
  // The next visit reads the zones from the disk, if the browser gave one.
  const again = Date.now();
  await p.goto(base);
  const flies = await v.until(`${fault} || window.engine2?.canFly?.()`, 120_000) && !(await p.evaluate(fault));
  v.say(`next visit${flies ? `, could fly after ${((Date.now() - again) / 1000).toFixed(1)} s` : ''}`, flies ? [] : [await p.evaluate(`${fault} ? ${REASON} : 'it never could fly'`)]);
  v.say('no errors', v.errors);
}

try {
  await new Promise<void>((up, no) => { server.stdout.once('data', () => up()); server.once('exit', () => no(new Error('like.ts did not start'))); });
  if (card) for (let said = ''; ;) {
    const before = takeTurn(join(process.env.REPO ?? root, 'out/flight/running'), undefined, 'picture');
    if (!before) break;
    if (before.other !== said) console.log(`waiting for ${said = before.other}`);
    await sleep(2000);
  }
  for (const [name, engine] of BROWSERS) {
    if (only && only !== name) continue;
    // The tables are files that may be missing. Safari's private window is a case of its own: no disk.
    if (card && engine === 'webkit') await visit('safari-private', engine, SIZES[0]!, real);
    for (const one of card ? SIZES.filter(([n]) => n !== 'small phone upright') : SIZES) await visit(name, engine, one, card ? real : async (v) => {
      await standIn(v);
      // On a phone that is so in high graphics only.
      const light = await v.p.evaluate('window.loadingScreen.progress().light');
      if (light) await firstView(v);
      await early(v, base + (light ? '?low=0' : ''));
    }, '', card);
    if (card || (size && !size.includes('402x714'))) continue;
    await visit(name, engine, ['phone upright', 402, 714], noStorage, NO_STORAGE);
    await visit(name, engine, ['phone upright', 402, 714], noWorker, NO_WORKER);
  }
} finally {
  server.kill();
  rmSync(work, { recursive: true, force: true });
}
console.log(`${bad ? `${bad} wrong` : 'All right'}. Pictures in ${pictures}`);
process.exit(bad ? 1 : 0);
