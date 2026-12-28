// What a phone shows while one plays, and whether each button does its thing: `web/touch.js`, `map.js` and `menu.js`.
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/thumbs.ts [chromium|webkit] [402x654] [--out folder]
//
// In Chromium and in Safari's engine, without a window, without sound and without the graphics card. A stand-in takes the engine's
// place: it knows on foot, air, mounts and water, hears the same keys, and shows a still picture. Looked at in each size: that no two
// things overlap, that all of it is in sight and large enough, that there are never more than three buttons for the right thumb, that
// each does its thing by touch, and that two taps, a long press and two fingers change neither the zoom nor what is marked. A photo of
// each state goes to out/thumbs.
//
// Playwright's WebKit has no fingers that stay down, no magnifying glass and no bars: those only a real iPhone shows.
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { lettersOf } from './online.ts';

const root = join(import.meta.dirname, '../..'), WEB = join(root, 'web'), words = process.argv.slice(2), at = words.indexOf('--out');
const out = at < 0 ? join(root, 'out/thumbs') : words.splice(at, 2)[1]!, sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');
const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1';
const SIZES = ([[320, 480], [390, 664], [402, 654], [402, 714], [750, 341], [820, 1106], [1180, 745]] as const).filter(([w, h]) => !words.some((s) => /^\d+x\d+$/.test(s)) || words.includes(`${w}x${h}`));
const BROWSERS = ['chromium', 'webkit'].filter((b) => !words.some((w) => /^(chromium|webkit)$/.test(w)) || words.includes(b));
mkdirSync(out, { recursive: true });

// ---- what is served ----------------------------------------------------------------------------

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const KINDS = ['village', 'sky-reach', 'nalati', 'brasscap', 'pine-hollow', 'mossgate', 'signal-dunes', 'cratefall', 'driftwood'];
/** Two more a row: with as many kinds as cells in a row each column would be one kind. The village stands in the middle. */
const kindAt = (i: number): number => (i + 2 * Math.floor(i / 9) + 6) % KINDS.length;
/** The world's cells, as `online.ts` writes them into the page: nine times nine, the village in the middle. */
const ZONES = JSON.stringify({ names: KINDS, sizes: KINDS.map(() => 1e6), cells: lettersOf([...Array(81)].map((_, i) => kindAt(i))) });
/** In place of the engine: `is` is what one does, and the keys change it as they do in the engine. */
const STAND_IN = `export default async () => {};
export const page_main = () => {
  const is = window.is = { walking: false, riding: false, way: 0, mount: 0, swims: 0, rides: "", steed: "horse", offers: null, people: 1, heading: 0.6, x: 10, z: 20, cell: [0, 0] };
  const STEEDS = { horse: [2, "jumps"], boat: [6, "goes"], ship: [7, "rises"], manta: [8, "rises"] };
  const heard = window.heard = [], pushes = window.pushes = [];
  const rides = (n, what) => Object.assign(is, { mount: n, riding: n > 0, rides: what, walking: true, way: 2, swims: 0 });
  addEventListener("keyup", (e) => heard.push("-" + e.code));
  addEventListener("keydown", (e) => {
    heard.push(e.code);
    if (e.code === "KeyF") Object.assign(is, { walking: !is.walking, way: is.walking ? 1 : 2, mount: 0, riding: false, rides: "", swims: 0 });
    if (e.code === "KeyB") is.mount === 1 ? rides(0, "") : rides(1, "jumps");
    if (e.code === "KeyH" && is.steed) is.mount > 1 ? rides(0, "") : rides(...STEEDS[is.steed]);
    if (e.code === "KeyN" && !is.walking) is.way = is.way ? 0 : 1;
  });
  let frames = 0;
  setInterval(() => { frames += 6; }, 100);
  window.turned = 0;
  document.addEventListener("mousemove", (e) => { window.turned += e.movementX; });
  window.engine2 = { state: () => "running", canFly: () => true, overlay(on) { window.numbers = on; }, stop() {}, mouseSpeed() {}, play: () => new Promise(() => {}), pose: async () => {}, says: () => ["fps 62.4  worst 17.9 ms", ...Array(16).fill("shadows  1.24 ms   lights 0.87 ms   ground 212 k")].join("\\n"), callMe: (n) => n,
    push: (...way) => { pushes.push(way); }, place: () => ({ ...is, y: 2 }), progress: () => ({ cell: is.cell, at: [is.x, 2, is.z], way: is.way, frames, heading: is.heading }), results: () => ({ view_to: { pose: [0, 0, 0, 0, 2, 0, 0, 0] } }) };
  // A still picture where the engine would draw.
  window.paint = async (file) => {
    const view = document.getElementById("view"), img = new Image();
    img.src = file;
    await img.decode();
    const k = Math.max(innerWidth / img.width, innerHeight / img.height) * devicePixelRatio, g = view.getContext("2d");
    [view.width, view.height] = [innerWidth * devicePixelRatio, innerHeight * devicePixelRatio];
    g.drawImage(img, (view.width - img.width * k) / 2, (view.height - img.height * k) / 2, img.width * k, img.height * k);
  };
  document.getElementById("version").textContent = "page 194668ba · engine 194668ba · 27 Dec 10:21";
  window.loadingScreen({ ready: "yes", sharp: true });
};
`;
/** Where a file of the page lies: the menu's pictures are in the zones' own folders, and `web/zones.sh` gives them these names. */
const lies = (file: string) => {
  const [, above, zone, wide] = /^\/menu\/(above-)?([a-z0-9-]+?)(-wide)?\.webp$/.exec(file) ?? [];
  return zone ? join(root, 'zones', zone, 'menu', `${above ? 'above' : wide ? 'wide' : 'card'}.webp`) : join(WEB, file);
};
const server = createServer((ask, answer) => {
  const file = new URL(ask.url!, 'http://x').pathname.replace(/^\/$/, '/index.html');
  answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store').setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
  if (file === '/client.js') return void answer.setHeader('content-type', 'text/javascript').end(STAND_IN);
  if (file === '/worker.js') return void answer.end('postMessage({ here: true });');
  if (file === '/client_bg.wasm' || file.startsWith('/data/')) return void answer.end();
  try {
    const body = readFileSync(lies(file));
    answer.end(file === '/index.html' ? String(body).replace('<head>', `<head><script type="application/json" id="zones">${ZONES}</script>`) : body);
  } catch { answer.writeHead(404).end(); }
});
await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

// ---- what is looked at -------------------------------------------------------------------------

/** What one does, the buttons that belong to it, and a picture for the photo. */
const STATES: [string, object, string[], string][] = [
  ['on foot', { walking: true, way: 2, steed: 'horse' }, ['FLY', 'JUMP', 'RIDE'], 'loading-tall.webp'],
  ['on foot, no mount here', { walking: true, way: 2, steed: '' }, ['BOARD', 'FLY', 'JUMP'], 'menu/mossgate-wide.webp'],
  ['on foot, somebody near', { walking: true, way: 2, steed: 'horse', offers: 'Talk' }, ['FLY', 'JUMP', 'TALK'], 'menu/brasscap-wide.webp'],
  ['flying', { way: 1 }, ['DOWN', 'LAND', 'UP'], 'menu/sky-reach-wide.webp'],
  ['riding', { walking: true, riding: true, way: 2, mount: 2, rides: 'jumps' }, ['GET OFF', 'JUMP'], 'menu/nalati-wide.webp'],
  ['on the ship', { walking: true, riding: true, way: 2, mount: 7, rides: 'rises' }, ['DOWN', 'GET OFF', 'UP'], 'menu/sky-reach-wide.webp'],
  ['in the boat', { walking: true, riding: true, way: 2, mount: 6, rides: 'goes' }, ['GET OFF'], 'menu/driftwood-wide.webp'],
  ['swimming', { walking: true, way: 2, swims: 1, steed: 'boat' }, ['DOWN', 'RIDE', 'UP'], 'menu/driftwood-wide.webp'],
  ['under water, no mount', { walking: true, way: 2, swims: 2, steed: '' }, ['DOWN', 'UP'], 'menu/driftwood-wide.webp'],
];
const NOTHING = { walking: false, riding: false, way: 0, mount: 0, swims: 0, rides: '', steed: 'horse', offers: null };

/** Runs in the page: the buttons for the right thumb, and what is wrong with where things are. */
function look(): { words: string[]; wrong: string[] } {
  const wrong: string[] = [], w = innerWidth, h = innerHeight, seen = (e: Element) => (e as any).checkVisibility({ visibilityProperty: true, opacityProperty: true });
  const word = (e: Element) => [...e.querySelectorAll('span')].map((s) => s.textContent).join(' ') || e.textContent || e.getAttribute('aria-label') || e.id || e.className;
  const all = [...document.querySelectorAll('#touch button, #touch .stick, #minimap, #fps, #hud-say, #states, #version, #overlay, #sharpening, #waits, #note, #menu-note, #paused')].filter(seen), boxes = all.map((e) => e.getBoundingClientRect());
  all.forEach((e, i) => {
    const r = boxes[i]!;
    if (r.left < 8 || r.top < 8 || r.right > w - 8 || r.bottom > h - 8) wrong.push(`${word(e)} is at the edge: ${[r.left, r.top, r.right, r.bottom].map(Math.round)}`);
    if (e.tagName === 'BUTTON' && (r.width < 48 || r.height < (e.id === 'fps' ? 30 : 48))) wrong.push(`${word(e)} is ${r.width} x ${r.height}`);
    if (e.closest('#touch') && e.scrollWidth > e.clientWidth + 1) wrong.push(`${word(e)} is wider than its button`);
    boxes.slice(i + 1).forEach((q, k) => { if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 0 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 0) wrong.push(`${word(e)} lies on ${word(all[i + 1 + k]!)}`); });
  });
  if (all.some((e) => ['version', 'overlay'].includes(e.id))) wrong.push('the version or the table of numbers is on the picture');
  return { words: [...document.querySelectorAll('#touch button:not(.menu)')].filter(seen).map(word).sort(), wrong };
}

let bad = 0, good = 0;
const MODE = `document.getElementById('menu').dataset.mode`;
async function visit(engine: string, [width, height]: readonly [number, number]) {
  const where = `${engine} ${width}x${height}`, say = (what: string, wrong: string[] = []) => {
    if (wrong.length) bad++; else good++;
    if (wrong.length || process.env.ALL) console.log(`${wrong.length ? 'WRONG' : 'ok   '} ${where}: ${what}${wrong.length ? `\n        ${wrong.join('\n        ')}` : ''}`);
  };
  const same = (what: string, is: unknown, should: unknown) => say(what, JSON.stringify(is) === JSON.stringify(should) ? [] : [`it is ${JSON.stringify(is)} and should be ${JSON.stringify(should)}`]);
  const browser = await pw[engine].launch({ headless: true, ...(engine === 'chromium' ? { args: ['--mute-audio', '--disable-gpu'] } : {}) });
  try {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: PHONE });
    await context.addInitScript(`Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }); window.lamp = null; Object.defineProperty(window, 'keepAwake', { get: () => (who, on) => { window.lamp = who + ' ' + on; }, set() {} });`);
    const p = await context.newPage(), errors: string[] = [];
    p.on('pageerror', (e: Error) => errors.push(e.message.slice(0, 300)));
    const until = (expression: string, ms = 20_000) => p.waitForFunction(expression, null, { timeout: ms }).then(() => true, () => false);
    const mode = async (is: string) => { if (!await until(`${MODE} === '${is}'`)) say(`mode ${is}`, [`it is ${await p.evaluate(MODE)}`]); };
    const photo = (name: string) => p.screenshot({ path: join(out, `${engine}-${width}x${height}-${name.replace(/\W+/g, '-')}.png`) });
    const put = (is: object) => p.evaluate(`Object.assign(window.is, ${JSON.stringify({ ...NOTHING, ...is })})`), button = (word: string) => p.locator(`#touch button:visible`, { hasText: new RegExp(`^${word.replace(' ', '\\s*')}$`) });
    /** The word stands on a button that takes a press: a new one is deaf for a moment. */
    const press = async (word: string) => { await button(word).waitFor({ timeout: 5000 }); await sleep(450); await button(word).tap({ timeout: 5000 }); await sleep(350); };
    await p.goto(base);
    await until(`document.querySelectorAll('#menu .card').length === 9 && document.getElementById('menu').hasAttribute('data-flies')`);
    same('two fingers may only scroll the menu', await p.evaluate(`[getComputedStyle(document.body).touchAction, 'playing' in document.documentElement.dataset]`), ['pan-x pan-y', false]);
    const cdp = engine === 'chromium' ? await context.newCDPSession(p) : null, touch = (type: string, ...points: number[][]) => cdp!.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const scale = () => p.evaluate('visualViewport.scale');
    /** Whatever lets two fingers zoom. What scrolls by itself doesn't take it from the page around it: an iPhone zoomed in the sheets. */
    const zooms = () => p.evaluate(() => [...document.querySelectorAll('html, body, body *')].filter((e) => !(e instanceof SVGElement) && /auto|manipulation|pinch-zoom/.test(getComputedStyle(e).touchAction)).map((e) => `${e.tagName} ${e.id || e.className}`));
    /** Two fingers, so far from the middle of what is seen, and then so far. */
    const pinch = async (from: number, to: number) => {
      const at = (d: number) => [[width / 2 - d, height / 2], [width / 2 + d, height / 2]];
      await touch('touchStart', ...at(from));
      for (let i = 1; i <= 12; i++) { await touch('touchMove', ...at(from + (to - from) * i / 12)); await sleep(16); }
      await touch('touchEnd');
      await sleep(500);
    };
    same('nothing in the menu lets two fingers zoom', await zooms(), []);
    if (cdp) {
      await pinch(30, 120);
      same('two fingers apart in the menu', await scale(), 1);
    }
    await p.locator('#menu .play').tap();
    await mode('flying');
    if (!await until(`document.getElementById('minimap')?.checkVisibility()`)) say('the small map', ['it never came']);
    same("the zone's name first, in the line under the map", await until(`/^[A-Z ]+$/.test(document.getElementById('fps').dataset.says ?? '')`, 3000), true);
    await sleep(4200);                         // the zone's name goes, and the pictures a second stand there

    // Outside the ring the small map's picture is empty: on an iPhone two corners of the zone's name stayed there.
    same('nothing below the round map', await p.evaluate(() => {
      const face = document.querySelector('#minimap canvas') as HTMLCanvasElement, dots = face.width / face.getBoundingClientRect().width, from = Math.ceil((document.getElementById('minimap')!.clientWidth + 10 + 10) * dots);
      return face.getContext('2d')!.getImageData(0, from, face.width, face.height - from).data.some((v) => v > 0);
    }), false);

    // Each state: its buttons and no others, where they should be.
    for (const [name, is, words, picture] of STATES) {
      await put(is);
      await p.evaluate(`window.paint('./${picture}')`);
      if (!await until(`(() => { const now = (${look})().words; return now.join() === ${JSON.stringify(words.join())}; })()`, 4000)) say(name, [`the buttons are ${(await p.evaluate(look)).words}, and should be ${words}`]);
      const { words: now, wrong } = await p.evaluate(look);
      say(name, [...wrong, ...(now.length > 3 ? [`${now.length} buttons`] : [])]);
      await photo(name);
    }

    // Each button by touch, one after another as somebody would play.
    await put({ walking: true, way: 2 });
    const does = async (word: string, is: object, keys: string[]) => {
      await p.evaluate('void (heard.length = 0)');
      await press(word);
      const now = await p.evaluate(`Object.fromEntries(${JSON.stringify(Object.keys(is))}.map((k) => [k, is[k]]))`), heard: string[] = await p.evaluate('heard');
      same(`${word} by touch`, [now, keys.every((k) => heard.includes(k))], [is, true]);
    };
    await does('JUMP', { walking: true }, ['Space', '-Space']);
    await does('RIDE', { mount: 2 }, ['KeyH']);
    await does('JUMP', { mount: 2 }, ['Space', '-Space']);
    await does('GET OFF', { mount: 0, walking: true }, ['KeyH']);
    await does('FLY', { walking: false }, ['KeyF']);
    await does('LAND', { walking: true }, ['KeyF']);
    await put({ walking: true, way: 2, steed: '' });
    await does('BOARD', { mount: 1 }, ['KeyB']);
    await does('GET OFF', { mount: 0 }, ['KeyB']);
    await put({ walking: true, way: 2, offers: 'Talk' });
    await does('TALK', { walking: true }, ['KeyE']);
    // What somebody says lies over the picture. The touch is refused there too, and the page gives the click itself: in 52 it gave none, and nobody could end a talk.
    const tells = async (at: string, ...answers: string[]) => {
      await p.evaluate(`void (heard.length = 0, talking.hear('talk', ${JSON.stringify(['Edda', 'Baker', `${at} ${answers.length ? `- ${answers.length}` : ''}`.trim(), ...answers, 'Good day.'].join('\n'))}))`);
      await sleep(900);
    };
    const pressed = () => p.evaluate(`heard.filter((k) => !k.startsWith('-'))`), hushes = () => p.evaluate(`talking.hear('talk', '')`);
    await tells('1 2');
    await photo('talk');
    await p.locator('#talk .shut').tap({ timeout: 5000 });
    same('x on the talk by touch', await pressed(), ['Hush']);
    await tells('1 2');
    await p.locator('#talk .more').tap({ timeout: 5000 });
    same('Continue by touch', await pressed(), ['KeyE']);
    await tells('2 2');
    same('at the end it is another word', await p.evaluate(`document.querySelector('#talk .more span').textContent`), 'Finish');
    await p.locator('#talk .more').tap({ timeout: 5000 });
    same('Finish by touch', await pressed(), ['KeyE']);
    await tells('1 2', '3 Bread', '5 Nothing');
    await p.locator('#talk .asks button').nth(1).tap({ timeout: 5000 });
    same('an answer by touch', await pressed(), ['Answer5']);
    // Whoever reads quickly taps quickly: each tap is one step, and Safari must not take two of them for a zoom.
    await tells('1 3');
    const lines = (await p.locator('#talk .box p').boundingBox())!;
    for (let i = 0; i < 2; i++) { await p.touchscreen.tap(lines.x + lines.width / 2, lines.y + 12); await sleep(90); }
    await sleep(400);
    same('two quick taps are two steps, and no zoom', [await pressed(), await scale()], [['KeyE', 'KeyE'], 1]);
    same('the touch is refused on the talk too', await p.evaluate(() => ['#talk .talk', '#talk .shut'].map((s) => { const e = new Event('touchstart', { bubbles: true, cancelable: true }); document.querySelector(s)!.dispatchEvent(e); return e.defaultPrevented; })), [true, true]);
    await hushes();
    await sleep(400);
    // The connection's line has buttons too: to try again, to load the new release.
    await p.evaluate(`(() => { const e = document.getElementById('states'), b = document.createElement('button'); b.textContent = 'Try now'; b.className = 'stands-in'; window.tried = 0; b.addEventListener('click', () => { window.tried += 1; }); e.append(b); e.dataset.shown = ''; })()`);
    await p.locator('#states .stands-in').tap({ timeout: 5000 });
    same("a button in the connection's line by touch", await p.evaluate('window.tried'), 1);
    await p.evaluate(`document.querySelector('#states .stands-in').remove(); delete document.getElementById('states').dataset.shown`);
    await put({ walking: true, way: 2, swims: 1, steed: '' });
    await does('UP', { swims: 1 }, ['Space', '-Space']);
    await put({ way: 1 });
    for (const [word, sign] of [['UP', 1], ['DOWN', -1]] as const) {
      await p.evaluate('void (pushes.length = 0)');
      await does(word, { way: 1 }, []);
      const ups: number[] = await p.evaluate('pushes.map((w) => w[2])');
      say(`${word} goes there, and stops`, ups.some((v) => v * sign > 0.05) && !ups.at(-1) && !ups.some((v) => v * sign < 0) ? [] : [JSON.stringify(ups)]);
    }
    // Twice quickly on what becomes another button: the second one is nobody's wish.
    await put({ walking: true, way: 2 });
    await sleep(600);
    const twice = await button('RIDE').boundingBox();
    await press('FLY');
    await sleep(500);
    const land = await button('LAND').boundingBox();
    for (const is of [{ mount: 2, rides: 'jumps' }, { mount: 6, rides: 'goes' }]) {
      await put({ walking: true, riding: true, way: 2, ...is });
      await sleep(500);
      const off = await button('GET OFF').boundingBox();
      same('GET OFF is there too', [off.x, off.y], [twice.x, twice.y]);
    }
    await put({ way: 1 });
    await sleep(600);
    same('LAND is where RIDE was', [land.x, land.y], [twice.x, twice.y]);
    await p.touchscreen.tap(land.x + 28, land.y + 28);
    await sleep(170);
    await p.touchscreen.tap(land.x + 28, land.y + 28);
    await sleep(400);
    same('LAND twice quickly lands, and calls no horse', await p.evaluate('[is.walking, is.mount]'), [true, 0]);

    // The stick and the other thumb.
    const thumbs = await p.evaluate(async () => {
      const w = window as any, layer = document.getElementById('touch')!, stick = layer.querySelector('.stick')!, wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), got: Record<string, unknown> = {};
      const at = (type: string, pointerId: number, x: number, y: number) => layer.dispatchEvent(new PointerEvent(type, { pointerId, clientX: x, clientY: y, bubbles: true, cancelable: true, pointerType: 'touch' }));
      const r = stick.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, long = () => { const [r, a] = w.pushes.at(-1); return Math.round(Math.hypot(r, a) * 100) / 100; };
      at('pointerdown', 11, x, y);
      at('pointermove', 11, x, y - 25); got.walks = [w.pushes.at(-1)[1] > 0.2 && long() < 0.8, w.heard.lastIndexOf('ShiftLeft') <= w.heard.lastIndexOf('-ShiftLeft')];
      at('pointermove', 11, x, y - 52); got.runs = [long(), w.heard.lastIndexOf('ShiftLeft') > w.heard.lastIndexOf('-ShiftLeft')];
      w.turned = 0;
      at('pointerdown', 12, innerWidth * 0.6, innerHeight * 0.4); at('pointermove', 12, innerWidth * 0.6 + 30, innerHeight * 0.4); got.turns = w.turned > 50;
      at('pointerup', 12, innerWidth * 0.6 + 30, innerHeight * 0.4); at('pointerup', 11, x, y - 52);
      got.stops = [long(), w.heard.lastIndexOf('-ShiftLeft') > w.heard.lastIndexOf('ShiftLeft'), stick.className];
      Object.assign(w.is, { walking: false, way: 1, mount: 0 });
      await wait(500);
      at('pointerdown', 13, x, y);
      const flies = [20, 52, 70, 90].map((d) => { at('pointermove', 13, x, y - d); return long(); });
      at('pointerup', 13, x, y - 90);
      got.flies = [flies[0]! > 0 && flies[0]! < 0.2, flies[1], flies[2]! > 0.4 && flies[2]! < 1, flies[3]];
      return got;
    });
    same('the two thumbs', thumbs, { walks: [true, true], runs: [1, true], turns: true, stops: [0, true, 'stick rest'], flies: [true, 0.35, true, 1] });

    // What a browser does with fingers.
    const calm = `[visualViewport.scale, getSelection().toString(), 'playing' in document.documentElement.dataset, getComputedStyle(document.getElementById('touch')).touchAction]`, quiet = [1, '', true, 'none'];
    await put({ walking: true, way: 2 });
    const spots = [[width * 0.5, height * 0.45], [width * 0.2, height * 0.8], [width - 60, height - 60], [width - 70, 60]] as const;
    for (const [x, y] of spots.slice(0, 3)) { for (let i = 0; i < 2; i++) { await p.touchscreen.tap(x, y); await sleep(60); } await sleep(400); }
    same('two taps', await p.evaluate(calm), quiet);
    if (cdp) {
      for (const [x, y] of spots.slice(0, 3)) { await touch('touchStart', [x, y]); await sleep(900); await touch('touchEnd'); }
      same('a long press', await p.evaluate(calm), quiet);
      // The left thumb runs, and the right one jumps meanwhile: real fingers, and both let go at once.
      await put({ walking: true, way: 2 });
      await sleep(600);
      const ring = await p.locator('#touch .stick').boundingBox(), jump = await button('JUMP').boundingBox(), [sx, sy] = [ring.x + ring.width / 2, ring.y + ring.height / 2];
      await touch('touchStart', [sx, sy]);
      await touch('touchMove', [sx, sy - 52]);
      await p.evaluate('void (heard.length = 0, turned = 0)');
      await touch('touchStart', [sx, sy - 52], [jump.x + 38, jump.y + 38]);
      await sleep(120);
      const lit = await p.evaluate(`[document.querySelector('#touch .main').classList.contains('held'), heard.includes('Space'), pushes.at(-1)[1] > 0.9]`);
      await touch('touchEnd');
      await sleep(80);
      same('a jump while running', [lit, await p.evaluate(`[document.querySelector('#touch .main').classList.contains('held'), heard.includes('-Space'), pushes.at(-1).map(Math.abs), turned]`)], [[true, true, true], [false, true, [0, 0, 0], 0]]);
      await touch('touchStart', [width * 0.4, height * 0.5], [width * 0.6, height * 0.5]);
      for (let i = 1; i <= 8; i++) await touch('touchMove', [width * (0.4 - i / 30), height * 0.5], [width * (0.6 + i / 30), height * 0.5]);
      await touch('touchEnd');
      await sleep(300);
      same('two fingers apart', await p.evaluate(calm), quiet);
    }
    // In Safari's engine too the touch itself is refused, on everything but the page's own buttons and fields.
    const refused = await p.evaluate(() => ['#touch', '#touch .main', '#touch .menu', '#minimap', '#view'].map((s) => {
      const e = new Event('touchstart', { bubbles: true, cancelable: true });
      document.querySelector(s)!.dispatchEvent(e);
      return e.defaultPrevented;
    }));
    same('the touch is refused', refused, [true, true, true, true, true]);
    same('the screen stays on', await p.evaluate('lamp'), 'touch true');

    // Two lines of news, and all numbers: nothing lies on them or on the buttons, and a tap on the line under the map ends the numbers.
    for (const [name, is] of STATES.map(([n, i]) => [n, i] as const)) {
      await put(is);
      await p.evaluate(`document.getElementById('hud-say').textContent = '${name === 'on foot' ? 'Connection lost. Next try in 5\u00a0s' : 'The server is being started anew. You go on from here in about 20\u00a0s'}'`);
      await sleep(350);
      const { wrong } = await p.evaluate(look);
      say(`${name}, with a message`, [...wrong, ...await p.evaluate(`(() => { const e = document.getElementById('hud-say'), h = e.getBoundingClientRect().height; return h > 50 || h < 20 || ${name === 'on foot' && width > 380 ? 'h > 32' : 'false'} || e.scrollHeight > e.clientHeight + 2 ? ['the message is ' + h + ' high, its text ' + e.scrollHeight] : []; })()`)]);
      if (name === 'on foot') await photo('message');
    }
    await p.evaluate(`document.getElementById('hud-say').textContent = ''`);
    same('without words no message', await p.evaluate(`document.getElementById('hud-say').checkVisibility()`), false);
    // The engine's own lines and the download's, the longest there are, all at once.
    const LINES: Record<string, string> = { waits: 'The solid shapes ahead are still loading. Noclip in the menu flies on.', note: 'No mount here.', sharpening: 'engine-test.example.org has asked us to slow down. 112 MB to go, and it goes on by itself.' };
    await p.evaluate(`document.getElementById('hud-say').textContent = 'The server is being started anew. You go on from here in about 20 s'; for (const [id, text] of Object.entries(${JSON.stringify(LINES)})) { const e = document.createElement('div'); e.id = id; e.className = 'stands-in'; e.textContent = text; document.body.append(e); }`);
    await put({ walking: true, way: 2 });
    await sleep(500);
    say('all lines at once', (await p.evaluate(look)).wrong);
    await photo('all lines');
    // The same with the connection's message in its place, as the page of the network makes it.
    await p.evaluate(`(() => { const e = document.createElement('div'); e.id = 'states'; e.className = 'stands-in'; e.dataset.shown = ''; e.textContent = 'Connection lost. Next try in 5\u00a0s. The world stays as it is'; e.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:var(--say,14px);max-width:var(--wide);width:max-content;box-sizing:border-box;padding:6px 12px;font:13px/1.35 monospace;background:#000c;color:#fff;z-index:24'; document.body.append(e); document.documentElement.style.setProperty('--states', Math.ceil(e.getBoundingClientRect().height) + 'px'); })()`);
    await sleep(200);
    const under = await p.evaluate(look);
    say("with the connection's message", [...under.wrong, ...(await p.evaluate(`document.getElementById('hud-say').checkVisibility()`) ? ['two messages at once'] : [])]);
    await p.evaluate(`document.querySelector('#states.stands-in').remove(); document.documentElement.style.removeProperty('--states');`);
    await p.evaluate(`for (const e of document.querySelectorAll('.stands-in')) e.remove(); document.getElementById('hud-say').textContent = '';`);

    // The line under the map, alone and with what the network says.
    const says = async (states: string) => { await p.evaluate(`void (window.states = ${states})`); await sleep(700); return p.evaluate(`document.getElementById('fps').dataset.says`); };
    same('frames alone', await says('undefined'), '62 FPS');
    same('no answer yet', await says('{ numbers: () => ({ latency: null, line: "lost" }) }'), '62 FPS · --');
    same('frames and latency', await says('{ numbers: () => ({ latency: 24.4, line: "live" }) }'), '62 FPS · 24 ms');
    await p.locator('#fps').tap();
    same('all numbers by a tap', await until(`document.getElementById('numbers').checkVisibility()`, 3000), true);
    await sleep(600);
    say('all numbers lie on no button', await p.evaluate(() => {
      const t = document.getElementById('numbers')!.getBoundingClientRect(), wrong: string[] = [];
      for (const e of document.querySelectorAll('#touch button, #touch .stick, #minimap, #fps')) {
        const r = e.getBoundingClientRect();
        if ((e as any).checkVisibility() && Math.min(r.right, t.right) > Math.max(r.left, t.left) && Math.min(r.bottom, t.bottom) > Math.max(r.top, t.top)) wrong.push(`on ${e.textContent || e.id || e.className}`);
      }
      if (t.height < 60) wrong.push(`${t.height} high`);
      return wrong;
    }));
    await photo('all numbers');
    await p.locator('#fps').tap();
    same('and gone again', await until(`!document.getElementById('numbers').checkVisibility()`, 3000), true);

    // A picture that is zoomed all the same: two fingers get one out, everywhere, and once it is at 1 all is shut again. In Safari's engine
    // nothing can zoom here, so there it is only told so. That the fingers bring it back to exactly 1 there, an iPhone has shown.
    const passes = () => p.evaluate(() => ['html', 'body', '#view', '#touch', '#touch .main', '#touch .menu', '#minimap'].map((s) => {
      const e = document.querySelector(s)!, start = new Event('gesturestart', { bubbles: true, cancelable: true });
      e.dispatchEvent(start);
      return [getComputedStyle(e).touchAction === 'pinch-zoom', !start.defaultPrevented].join();
    }).filter((v, i, all) => all.indexOf(v) === i));
    const line = () => p.evaluate(() => { const e = document.getElementById('zoomed')!, r = e.getBoundingClientRect(), v = visualViewport!; return (e as any).checkVisibility() && r.left >= v.offsetLeft && r.right <= v.offsetLeft + v.width && r.top >= v.offsetTop && r.bottom <= v.offsetTop + v.height; });
    same('two fingers may not zoom', [await passes(), await line()], [['false,false'], false]);
    if (cdp) await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 });
    else await p.evaluate(`Object.defineProperty(visualViewport, 'scale', { value: 2, configurable: true }), visualViewport.dispatchEvent(new Event('resize'))`);
    await sleep(500);
    same('zoomed, they may', [await scale(), await passes(), await line()], [2, ['true,true'], true]);
    await photo('zoomed');
    if (cdp) await pinch(170 * width / 402, 20);
    else await p.evaluate(`delete visualViewport.scale, visualViewport.dispatchEvent(new Event('resize'))`);
    await sleep(500);
    same('back at 1 they may not', [await scale(), await passes(), await line()], [1, ['false,false'], false]);
    if (cdp) {
      await pinch(30, 120);
      same('and two fingers apart change nothing', await scale(), 1);
    }
    await put({ walking: true, way: 2 });
    await sleep(400);
    same('the stick stands still after it', await p.evaluate('pushes.at(-1).map(Math.abs)'), [0, 0, 0]);

    // The round map opens the large one, and everything comes back.
    await put({ way: 1 });
    await sleep(500);
    const before = await p.evaluate(look);
    same('nothing in the game lets two fingers zoom', await zooms(), []);
    await p.locator('#minimap').tap();
    await mode('map');
    same('nothing on the map lets two fingers zoom', await zooms(), []);
    await sleep(700);
    same('under the map no buttons', (await p.evaluate(look)).words, []);
    await photo('large map');
    await p.locator('#map .close').tap();
    await mode('flying');
    await sleep(300);
    same('after the map', await p.evaluate(look), before);

    // The menu: what has moved there, and everything comes back as it was.
    await press('');
    await mode('paused');
    await sleep(500);
    await photo('menu');
    const menu = await p.evaluate(() => {
      const wrong: string[] = [], all = [...document.querySelectorAll('#menu nav button, #menu .cards, #version')].filter((e) => (e as any).checkVisibility()), boxes = all.map((e) => e.getBoundingClientRect());
      all.forEach((e, i) => {
        const r = boxes[i]!, word = e.textContent!.slice(0, 20);
        if (r.top < 0 || r.bottom > innerHeight + 0.5 || r.left < -0.5 || (r.right > innerWidth + 0.5)) wrong.push(`out of sight: ${word}`);
        if (e.tagName === 'BUTTON' && r.height < 43.5) wrong.push(`${word} is ${r.height} high`);
        boxes.slice(i + 1).forEach((q, k) => { if (Math.min(r.right, q.right) - Math.max(r.left, q.left) > 1 && Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top) > 1) wrong.push(`${word} lies on ${all[i + 1 + k]!.textContent!.slice(0, 20)}`); });
      });
      if (!all.some((e) => e.id === 'version')) wrong.push('no version in the menu');
      return wrong;
    });
    say('the menu', menu);
    same('in the menu one scrolls, and the lamp is off', await p.evaluate(`[getComputedStyle(document.body).touchAction, 'playing' in document.documentElement.dataset, lamp, [...document.querySelectorAll('.moves .item')].filter((b) => b.checkVisibility()).map((b) => b.textContent).join()]`), ['pan-x pan-y', false, 'touch false', 'Board,Noclip']);
    await p.locator('#menu .item', { hasText: 'Settings' }).tap();
    await sleep(300);
    await photo('settings');
    // Each sheet, also scrolled down, and the sliders in it go with one finger.
    const sheet = async (name: string) => {
      await p.evaluate(`for (const e of document.querySelectorAll('#menu details')) e.open = true`);
      await sleep(100);
      same(`nothing in ${name} lets two fingers zoom`, await zooms(), []);
      if (!cdp) return;
      for (const end of [0, 1e6]) {
        await p.evaluate(`document.querySelector('#menu .sheet').scrollTop = ${end}`);
        await pinch(30, 120);
        same(`two fingers apart in ${name}${end ? ', scrolled down' : ''}`, await scale(), 1);
      }
      await p.evaluate(`document.querySelector('#menu .sheet').scrollTop = 0`);
      if (!await p.evaluate(`(() => { const e = document.querySelector('#menu .sheet'); return e.scrollHeight > e.clientHeight + 60; })()`)) return;
      // From inside the sheet: on a wide screen it ends above the middle of the cards.
      const box = (await p.locator('#menu .sheet').boundingBox())!, x = box.x + box.width / 2, from = Math.min(height * 0.7, box.y + box.height - 24);
      await touch('touchStart', [x, from]);
      for (let i = 1; i <= 10; i++) { await touch('touchMove', [x, from - height * 0.04 * i]); await sleep(16); }
      await touch('touchEnd');
      await sleep(400);
      same(`one finger scrolls ${name}`, await p.evaluate(`document.querySelector('#menu .sheet').scrollTop > 20`), true);
    };
    await sheet('settings');
    for (const slider of await p.locator('#menu .sheet input[type=range]').all()) {
      const name = await slider.getAttribute('aria-label') ?? 'speed';
      same(`${name}: up and down scrolls, along it is the slider's`, await slider.evaluate((e: Element) => getComputedStyle(e).touchAction), 'pan-y');
      if (!cdp) continue;
      await slider.scrollIntoViewIfNeeded();
      const box = (await slider.boundingBox())!, y = box.y + box.height / 2, value = () => slider.evaluate((e: any) => (e.value - e.min) / (e.max - e.min));
      for (const [from, to] of [[0.5, 0.95], [0.95, 0.1]]) {
        await touch('touchStart', [box.x + box.width * from, y]);
        for (let i = 1; i <= 12; i++) { await touch('touchMove', [box.x + box.width * (from + (to - from) * i / 12), y]); await sleep(16); }
        await touch('touchEnd');
        await sleep(200);
        const now = await value();
        same(`${name}: a finger draws it to ${to}`, Math.abs(now - to) < 0.12 || now, true);
      }
    }
    const field = p.locator('#menu input.name');
    await field.scrollIntoViewIfNeeded();
    await field.tap();
    await field.fill('Test Heron');
    same("one's name can be written", [await field.inputValue(), await p.evaluate(`getComputedStyle(document.querySelector('#menu input.name')).webkitUserSelect`)], ['Test Heron', 'text']);
    await p.locator('#menu .sheet .back').tap();
    await p.locator('#menu .item', { hasText: 'Controls' }).tap();
    await sleep(300);
    await sheet('controls');
    await p.locator('#menu .sheet .back').tap();
    await p.locator('#menu .play').tap();
    await mode('flying');
    await sleep(400);
    same('after the menu', await p.evaluate(look), before);
    await press('');
    await mode('paused');
    await p.evaluate('void (heard.length = 0)');
    await p.locator('.moves .item', { hasText: 'Noclip' }).tap();
    await mode('flying');
    await sleep(300);
    same('Noclip from the menu', await p.evaluate(`[is.way, heard.includes('KeyN')]`), [0, true]);
    await put({ walking: true, way: 2 });
    await press('');
    await mode('paused');
    await photo('menu on foot');
    await p.evaluate('void (heard.length = 0)');
    await p.locator('.moves .item', { hasText: 'Wave' }).tap();
    await mode('flying');
    await sleep(300);
    same('Wave from the menu closes it and waves', await p.evaluate(`heard.includes('KeyV')`), true);
    say('no errors', errors);
    await context.close();
  } catch (e) {
    say('broke off', [String((e as Error).stack).slice(0, 900)]);
  } finally { await browser.close(); }
}
for (const engine of BROWSERS) for (const size of SIZES) await visit(engine, size);
server.close();
console.log(`${good} right, ${bad} wrong. Photos: ${out}`);
process.exitCode = bad ? 1 : 0;
