// Whoever taps a link in X, Instagram or the like gets the page in that app's own window, which never has shared memory: `inside.js`
// says so at once, before anything of the game is asked for. And a good browser never sees that, not for a moment, however slow its
// line is: its first visit has no shared memory yet either. In Chrome without a window, with a stand-in for the engine.
//   PLAYWRIGHT=<its folder> node --test tools/pages/inside.test.ts      runs it in Safari's engine as well
//   PICTURES=<folder>                                                   leaves the screens there, as phones show them
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { after, test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { noWayOut } from '../flight/src/inside.ts';
import { online } from './online.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.wasm': 'application/wasm' };
const work = mkdtempSync(join(tmpdir(), 'inside-')), dist = join(work, 'dist'), data = join(work, 'data');
after(() => rmSync(work, { recursive: true, force: true }));
mkdirSync(data);
cpSync(WEB, dist, { recursive: true });
for (const [name, text] of [['client.js', 'export default async () => {}; export const page_main = () => { window.engine2 = { state: () => "loading", canFly: () => false, overlay() {}, stop() {} }; };'], ['worker.js', 'postMessage({ here: true });'], ['client_bg.wasm', '']] as const) writeFileSync(join(dist, name), text);

/** What the running test has opened. `check` closes it, however the test ends. */
let opened: (() => unknown)[] = [];
const closes = <T extends { close(): unknown }>(it: T) => { opened.push(() => it.close()); return it; };
/** So long a test may take. Alone the longest takes about 12 s; beside all the others one ran into 63 s. */
const LIMIT = Number(process.env.LIMIT ?? 300_000), LATE = `not done after ${LIMIT / 1000} s`;

/** A line of 1 Mbit/s with 300 ms to the server, or one on which only the service worker's own file comes 10 s late. */
type Line = 'fast' | 'slow' | 'late worker';
/** GitHub's server: no headers for shared memory. It counts what it was asked for, and the bytes. */
async function site(line: Line = 'fast') {
  const pages = online(dist, data), asked: string[] = [], sent = { bytes: 0 };
  let free = 0;
  const server = createServer(async (ask, answer) => {
    const path = new URL(ask.url!, 'http://x').pathname, file = path === '/' ? 'index.html' : path.slice(1);
    asked.push(file);
    let body: Buffer;
    try { body = Buffer.from(pages[file] ?? readFileSync(join(dist, file))); } catch { return void answer.writeHead(404).end(); }
    if (line === 'late worker' && file === 'isolate.js') await sleep(10_000);
    if (line === 'slow') await sleep(300);
    answer.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' });
    // All answers share the one line.
    for (let at = 0; line === 'slow' && at < body.length; at += 6250) {
      free = Math.max(free, performance.now()) + 50;
      await sleep(free - performance.now());
      answer.write(body.subarray(at, at + 6250));
    }
    sent.bytes += body.length;
    answer.end(line === 'slow' ? undefined : body);
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  // Under this name the page sends its reports. Nothing leaves this computer all the same, and `SEES` hears them.
  return closes({ url: `http://app.localhost:${(server.address() as AddressInfo).port}/`, asked, sent, close: () => { server.closeAllConnections(); server.close(); } });
}

/** Goes ahead of every page: whether the screen was ever up, even for a moment, in any load; what was reported; and what was copied. */
const SEES = `(() => {
  const add = (name, what) => localStorage.setItem(name, JSON.stringify([...JSON.parse(localStorage.getItem(name) ?? "[]"), what]));
  let is; Object.defineProperty(window, "insideAnApp", { get: () => is, set(v) { is = v; add("shown", Math.round(performance.now())); } });
  const real = window.fetch; window.fetch = (to, how) => /[?&]kind=/.test(String(to)) ? (add("reports", [String(to).replace(/.*kind=/, ""), String(how?.body)]), Promise.resolve(new Response("1"))) : real(to, how);
  window.copied = null; if (navigator.clipboard) Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { if (window.forbids) throw new Error("no"); window.copied = t; } } });
})();`;
/** An app on an iPhone that isn't a browser: WebKit has no service workers there. */
const NONE = 'delete Navigator.prototype.serviceWorker;';
/** What Chromium's WebView does: that header means nothing. Chrome takes only the last list of these, so the other names stand here too. */
const WEBVIEW = ['--disable-features=BackForwardCache,Translate,MediaRouter,OptimizationHints,CrossOriginOpenerPolicy'];

const HUNG = 'the browser gives no answer';
/** Chrome without a window hangs now and then when a tab goes to a second address, on an empty page as well (159, about one time in eight). */
const answers = <T>(asked: Promise<T>) => Promise.race([asked, sleep(6000).then((): never => { throw new Error(HUNG); })]);
/** A test that begins anew when the browser gives no answer at all, and for no other reason. Four times without one is red, and so is one that isn't
 *  done in time. Its browser and its server are closed in every case, else this file would never end. */
const check = (name: string, how: { skip?: string | false }, run: () => Promise<void>) => test(name, how, async () => {
  for (let turn = 1; ; turn++) {
    let late: NodeJS.Timeout | undefined;
    const work = run();
    work.catch(() => {});
    try { return await Promise.race([work, new Promise<never>((_, no) => { late = setTimeout(() => no(new Error(LATE)), LIMIT); })]); } catch (e) {
      if ((e as Error).message !== HUNG || turn === 4) throw e;
      console.error(`${name}: ${HUNG}, once more`);
    } finally {
      clearTimeout(late);
      const all = opened;
      opened = [];
      await Promise.all(all.map(async (close) => close()).map((done) => Promise.race([done.catch(() => {}), new Promise<void>((r) => { setTimeout(r, 10_000).unref(); })])));
    }
  }
});

interface Tab { goto(url: string): Promise<unknown>; evaluate<T>(what: string): Promise<T>; picture(name: string): Promise<unknown>; /** From now on the browser calls itself that. */ named?(ua: string): Promise<unknown>; close(): Promise<unknown> }
interface How { ua?: string; first?: string; flags?: string[]; brands?: string[]; engine?: 'chrome' | 'safari' }
const SAFARI = !!process.env.PLAYWRIGHT, PICTURES = process.env.PICTURES;
async function tab({ ua, first = '', flags = [], brands, engine = 'chrome' }: How = {}): Promise<Tab> {
  const [width, height] = /iPhone/.test(ua ?? '') ? [402, 714] : [412, 780], phone = /Mobile/.test(ua ?? ''), init = SEES + first;
  if (engine === 'safari') {
    const { webkit } = createRequire(import.meta.url)(process.env.PLAYWRIGHT!), browser = await webkit.launch(noWayOut());
    closes(browser);
    const context = await browser.newContext({ ...(ua ? { userAgent: ua } : {}), ...(phone ? { viewport: { width, height }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } : {}) }), page = await context.newPage();
    await page.addInitScript(init);
    return { goto: (url) => page.goto(url, { waitUntil: 'commit' }), evaluate: (what) => page.evaluate(what), picture: (name) => page.screenshot({ path: join(PICTURES!, name) }), close: () => browser.close() };
  }
  const chrome = await Chrome.start({ headed: false, width: 800, height: 900, flags: ['--disable-gpu', ...flags] });
  closes(chrome);
  await chrome.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
  if (phone) await chrome.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 3, mobile: true });
  if (ua) await chrome.send('Emulation.setUserAgentOverride', { userAgent: ua, ...(brands ? { userAgentMetadata: { brands: brands.map((brand) => ({ brand, version: '159' })), platform: 'Android', platformVersion: '16.0.0', architecture: '', model: '', mobile: true } } : {}) });
  return { goto: (url) => answers(chrome.send('Page.navigate', { url })), evaluate: (what) => answers(chrome.evaluate(what)), named: (userAgent) => chrome.send('Emulation.setUserAgentOverride', { userAgent }), close: () => chrome.close(),
    picture: async (name) => writeFileSync(join(PICTURES!, name), Buffer.from((await answers(chrome.send('Page.captureScreenshot', { format: 'png' })) as { data: string }).data, 'base64')) };
}
async function until(t: Tab, what: string, ms = 20_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(25)) if (await t.evaluate(`!!(${what})`).catch((e: Error) => { if (e.message === HUNG || /closed/.test(e.message)) throw e; return false; })) return;
  assert.fail(`it never came to: ${what}, but to ${await t.evaluate('JSON.stringify([crossOriginIsolated, localStorage.getItem("shown"), document.body?.innerText.slice(0, 300)])').catch(String)}`);
}
const list = <T>(t: Tab, name: string) => t.evaluate<T[]>(`JSON.parse(localStorage.getItem(${JSON.stringify(name)}) ?? "[]")`);

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 27_2_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)', DROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 9 Pro Build/BP4A.251205.006; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/159.0.7500.50 Mobile Safari/537.36';
const SAFARI_PHONE = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1`, CHROME_PHONE = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
/** The browser's line and the app it stands for. The first of each phone are those of the reports 65, 66 and 67. */
const APPS: [string, string, How?][] = [
  [`${IOS} Mobile/15E148 Twitter for iPhone/11.50`, 'the X app'], [`${DROID} TwitterAndroid`, 'the X app'],
  [`${IOS} Mobile/23C55 Instagram 410.0.0.29.70 (iPhone17,1; iOS 27_2_1; en_US; en; scale=3.00; 1206x2622; 123456789)`, 'the Instagram app'], [`${DROID} Instagram 410.0.0.41.70 Android (36/16; 420dpi; 1280x2856; Google; Pixel 9 Pro; caiman; caiman; en_US; 123456789)`, 'the Instagram app'],
  [`${IOS} Mobile/23C55 [FBAN/FBIOS;FBAV/540.0.0.30.70;FBBV/1;FBDV/iPhone17,1;FBMD/iPhone;FBSN/iOS;FBSV/27.2.1]`, 'the Facebook app'], [`${DROID} [FB_IAB/FB4A;FBAV/540.0.0.30.70;IABMV/1;]`, 'the Facebook app'],
  [`${IOS} Mobile/15E148 musical_ly_43.0.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US BytedanceWebview/d8a21c6`, 'the TikTok app'], [`${DROID} trill_430000 JsSdk/1.0 NetType/WIFI AppName/musical_ly BytedanceWebview/d8a21c6`, 'the TikTok app'],
  [`${IOS} Mobile/15E148 Reddit/Version 2026.50.0/Build 620001/iOS Version 27.2.1`, 'the Reddit app'], [`${DROID} Reddit/2026.50.0`, 'the Reddit app'],
  [`${IOS} Mobile/15E148 Discord/310.0`, 'the Discord app'], [`${DROID} Discord-Android/310010`, 'the Discord app'],
  [`${IOS} Mobile/15E148`, 'an app'], [DROID, 'an app'], [CHROME_PHONE, 'an app', { brands: ['Android WebView', 'Chromium'] }],
];
const ADDRESS = '?world=village&zone=pine-hollow&twclid=a%2Fb%3D1&s=20#at;x=1';
/** Reads an intent link as Android does: Intent.parseUri takes all before the last "#" for the address. */
function readsIntent(href: string) {
  const cut = href.lastIndexOf('#');
  assert.ok(href.startsWith('intent:') && href.startsWith('#Intent;', cut) && href.endsWith(';end'), href);
  const said = Object.fromEntries(href.slice(cut + 8, -4).split(';').map((p) => p.split(/=(.*)/s) as [string, string]));
  return { address: `${said.scheme}:${href.slice(7, cut)}`, app: said.package };
}

for (const engine of ['chrome', 'safari'] as const) for (const [ua, app, more] of APPS) {
  const ios = /iPhone OS/.test(ua);
  // Only iPhones have Safari's engine, and only Android has Chrome's.
  if (engine === 'safari' && !ios) continue;
  check(`${engine}: ${ua.replace(/^.*(like Gecko\)|Mobile Safari\/537\.36)/, ios ? 'iPhone' : 'Android')}${more?.brands ? ', by its brand' : ''} is ${app}`, { skip: engine === 'safari' && !SAFARI && 'PLAYWRIGHT names no folder' }, async () => {
    const s = await site(), t = await tab({ ua, engine, ...(ios ? { first: NONE } : { flags: WEBVIEW }), ...more });
    try {
      const link = s.url + ADDRESS;
      await t.goto(link);
      await until(t, 'document.querySelector("main h1")');
      assert.equal(await t.evaluate('document.querySelector("h1").textContent'), `You're inside ${app}`);
      const [at] = await list<number>(t, 'shown');
      assert.ok(at! < 1000, `it stood there after ${at} ms`);
      if (PICTURES && app === 'the X app') { await sleep(200); await t.picture(`inside-${ios ? 'iphone' : 'android'}-${engine}.png`); }
      assert.equal(await t.evaluate('document.querySelector("p").textContent'), `This game doesn't run in here. Open it in ${ios ? 'Safari' : 'Chrome'}.`);
      const buttons = await t.evaluate<string[]>('[...document.querySelectorAll("button")].map((b) => b.textContent)');
      assert.deepEqual(buttons, ios ? ['Copy the link'] : ['Open in Chrome', 'Copy the link'], 'nothing opens Safari for sure, so no button says so');
      if (!ios) {
        // Nothing here knows such a link, as in a WebView whose app doesn't. Tapped twice, all stays as it was, and the button below still copies.
        const before = await t.evaluate<string>('window.stays = document.querySelector("main").outerHTML');
        for (let taps = 0; taps < 2; taps++) { await t.evaluate('document.querySelector("button").click()'); await sleep(300); }
        assert.deepEqual(await t.evaluate('[window.stays === document.querySelector("main").outerHTML, location.href, document.querySelectorAll("iframe").length, document.querySelector("iframe").checkVisibility()]'), [true, link, 1, false], before);
        assert.deepEqual(readsIntent(await t.evaluate('document.querySelector("iframe").getAttribute("src")')), { address: link, app: 'com.android.chrome' });
      }
      await t.evaluate('[...document.querySelectorAll("button")].at(-1).click()');
      await until(t, 'window.copied !== null');
      assert.equal(await t.evaluate('window.copied'), link, 'the whole address is copied');
      const text = await t.evaluate<string>('document.body.innerText');
      assert.match(text, ios ? /Open in Safari/ : /three dots/);
      if (PICTURES && app === 'the X app') { await sleep(100); await t.picture(`inside-${ios ? 'iphone' : 'android'}-${engine}-copied.png`); }
      assert.ok(await t.evaluate('document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight'), 'all of it is on the screen');
      await sleep(500);
      assert.deepEqual(s.asked.filter((f) => f !== 'favicon.ico'), ['index.html'], 'nothing else was asked for');
      assert.ok(s.sent.bytes < 30_000, `${s.sent.bytes} bytes`);
      // The same visit, once more.
      await t.goto(`${s.url}?again=1`);
      await until(t, 'document.querySelector("main h1") && location.search === "?again=1"');
      const reports = await list<[string, string]>(t, 'reports');
      assert.deepEqual(reports.map(([kind]) => kind), ['inside-an-app'], 'one report for a visit');
      assert.ok(reports[0]![1].startsWith(`inside   ${app.replace(/^the (.*) app$/, '$1')}\n`), reports[0]![1]);
      assert.doesNotMatch(reports[0]![1], /Pixel|iPhone1|twclid|pine|123456789/, 'neither the model, nor what hung on the address');
    } finally { await t.close(); s.close(); }
  });
}

check('where the app forbids copying, the link stands there and is marked', {}, async () => {
  const s = await site(), t = await tab({ ua: APPS[0]![0], first: `${NONE} window.forbids = true; document.execCommand = () => false;` });
  try {
    await t.goto(s.url + ADDRESS);
    await until(t, 'document.querySelector("main h1")');
    await t.evaluate('document.querySelector("button").click()');
    await until(t, 'document.querySelector("code")');
    assert.deepEqual(await t.evaluate('[document.querySelector("code").textContent, String(getSelection())]'), [s.url + ADDRESS, s.url + ADDRESS]);
  } finally { await t.close(); s.close(); }
});

check('a WebView that has our service worker from an earlier visit hears it at once too', {}, async () => {
  const s = await site(), t = await tab({ flags: WEBVIEW });
  try {
    // What report 67 met: the page came again from the service worker, and had no shared memory all the same.
    await t.goto(s.url);
    await until(t, 'navigator.serviceWorker.controller && window.loadingScreen');
    assert.equal(await t.evaluate('crossOriginIsolated'), false);
    await sleep(1000);
    await t.named!(`${DROID} TwitterAndroid`);
    const before = s.asked.length;
    await t.goto(`${s.url}?zone=mossgate#x`);
    await until(t, 'document.querySelector("main h1") && location.search === "?zone=mossgate"');
    assert.equal(await t.evaluate('document.querySelector("h1").textContent'), "You're inside the X app");
    await sleep(500);
    assert.deepEqual([await t.evaluate('!!window.loadingScreen || !!window.begun || !!document.getElementById("loading")'), s.asked.slice(before).filter((f) => f !== 'favicon.ico')], [false, ['page.html']], 'and nothing of the game begins');
  } finally { await t.close(); s.close(); }
});

/** Browsers that can open the game. Their first visit has no shared memory until the page has loaded once more. */
const GOOD: [string, How][] = [['Chrome on a computer', {}], ['Chrome on Android', { ua: CHROME_PHONE }], ["Chrome's private window", { flags: ['--incognito'] }],
  ['Safari on a Mac', { engine: 'safari' }], ['Safari on an iPhone', { engine: 'safari', ua: SAFARI_PHONE }]];
const KIT = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)', HOME = 'Object.defineProperty(Navigator.prototype, "standalone", { get: () => true });';
/** The other browsers of an iPhone, which are Safari inside and say so, and the game on its home screen, which doesn't. */
const IPHONES: [string, How][] = [['Chrome on an iPhone', { ua: `${KIT} CriOS/159.0.7500.50 Mobile/15E148 Safari/604.1` }], ['Brave on an iPhone', { ua: `${KIT} Version/27.2 Mobile/15E148 Safari/604.1` }],
  ['Firefox on an iPhone', { ua: `${KIT} FxiOS/148.0 Mobile/15E148 Safari/605.1.15` }], ['the game on the home screen', { ua: `${KIT} Mobile/15E148`, first: HOME }]];
/** A window of WebKit in a program for the Mac has service workers (seen on macOS 26.7), so it can open the game too. */
const PROGRAM: [string, How] = ['a program on a Mac with a web view', { ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)' }];
for (const line of ['fast', 'slow', 'late worker'] as const) for (const [name, how] of line === 'fast' ? [...GOOD, ...[...IPHONES, PROGRAM].map(([name, how]) => [name, { ...how, engine: 'safari' }] as [string, How])] : GOOD)
  check(`${name}, its first visit, ${line}: the screen never comes, not for a moment`, { skip: how.engine === 'safari' && !SAFARI && 'PLAYWRIGHT names no folder' }, async () => {
    const s = await site(line), t = await tab(how);
    try {
      const began = Date.now();
      await t.goto(s.url + ADDRESS);
      await until(t, 'crossOriginIsolated && window.loadingScreen', 120_000);
      if (line === 'late worker') assert.ok(Date.now() - began > 9_500, 'the service worker did come late');
      await sleep(1000);
      assert.deepEqual([await list(t, 'shown'), await t.evaluate('!!window.insideAnApp')], [[], false]);
      assert.ok(!(await list<[string, string]>(t, 'reports')).some(([kind]) => kind === 'inside-an-app'));
      // And the second visit.
      await t.goto(s.url);
      await until(t, 'crossOriginIsolated && window.loadingScreen && !location.search', 120_000);
      assert.deepEqual(await list(t, 'shown'), []);
    } finally { await t.close(); s.close(); }
  });

for (const [name, how] of [['Safari on an iPhone', { ua: SAFARI_PHONE }], ...IPHONES] as [string, How][])
  check(`${name} without a service worker, as in an old private window, keeps the words for that`, {}, async () => {
    const s = await site(), t = await tab({ ...how, first: NONE + (how.first ?? '') });
    try {
      await t.goto(s.url);
      await until(t, `document.querySelector("#loading .fault h1")?.textContent === "This page can't get shared memory"`);
      assert.match(await t.evaluate('document.querySelector("#loading .fault").innerText'), /not in a private one/);
      assert.deepEqual(await list(t, 'shown'), []);
    } finally { await t.close(); s.close(); }
  });
