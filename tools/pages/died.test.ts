// What we hear of a phone where the page fails: also when the browser ends the page, when there is no graphics card, and
// when it can't read the scripts. In Chrome without a window that calls itself a phone's, with a stand-in for the engine.
// The page's process really is ended. No report leaves this computer.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import { test } from 'node:test';
import { Chrome, sleep } from '../flight/src/chrome.ts';

const WEB = join(import.meta.dirname, '../../web'), TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' };
const PHONE = 'Mozilla/5.0 (Linux; Android 10; SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36';
/** Reports go to this server instead, and WebGL names the chip that the test wants. */
const HEARS = `<head><script>{
  const was = fetch, to = (a) => "/report?" + String(a).split("?")[1];
  window.fetch = (a, how) => String(a).includes("workers.dev") ? was(to(a), { method: "POST", body: how.body }) : was(a, how);
  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (how, a) { return open.call(this, how, a.includes("workers.dev") ? to(a) : a); };
  // As Android's Chrome answers. A page that asks for the phone's model would get it.
  Object.defineProperty(navigator, "userAgentData", { value: { getHighEntropyValues: async (asked) => ({ platform: "Android", platformVersion: "16.0.0", fullVersionList: [{ brand: "Google Chrome", version: "159.0.8154.113" }],
    ...(asked.includes("model") ? { platform: "Android SM-S921B" } : {}) }) } });
  HTMLCanvasElement.prototype.getContext = () => ({ getExtension: (n) => n === "WEBGL_debug_renderer_info" ? { UNMASKED_RENDERER_WEBGL: 1 } : null, getParameter: () => "ANGLE (Samsung Electronics Co., Ltd., Samsung Xclipse 940)" });
}</script>`;
const NO_CARD = "no graphics card is available. Either the browser's graphics process crashed, or its graphics acceleration is off";

test('a phone tells what went wrong, whatever that was', async (t) => {
  const reports: { kind: string; text: string }[] = [];
  let broken = false;
  const server = createServer(async (ask, answer) => {
    const url = new URL(ask.url!, 'http://x'), file = url.pathname === '/' ? '/index.html' : url.pathname;
    if (file === '/report') {
      let text = '';
      for await (const part of ask) text += part;
      reports.push({ kind: url.searchParams.get('kind') ?? '', text });
      return void answer.end('1');
    }
    answer.setHeader('cross-origin-opener-policy', 'same-origin').setHeader('cross-origin-embedder-policy', 'require-corp').setHeader('cache-control', 'no-store');
    answer.setHeader('content-type', TYPES[extname(file)] ?? 'application/octet-stream');
    if (file === '/client.js') return void answer.end('export default () => new Promise(() => {}); export const page_main = () => {};');
    if (file === '/loading.js' && broken) return void answer.end('const a = 1 %%% 2;');
    try {
      const body = readFileSync(join(WEB, file));
      answer.end(file === '/index.html' ? String(body).replace('<head>', HEARS) : body);
    } catch { answer.writeHead(404).end(); }
  });
  await new Promise<void>((up) => server.unref().listen(0, '127.0.0.1', up));
  const chrome = await Chrome.start({ headed: false, width: 412, height: 800, flags: ['--disable-gpu', `--user-agent=${PHONE}`] });
  const until = async (is: () => boolean | Promise<boolean>, what: string) => {
    for (const end = Date.now() + 20_000; !(await is()); await sleep(50)) if (Date.now() > end) assert.fail(`${what}. Reports: ${reports.map((r) => r.kind).join(', ') || 'none'}`);
  };
  const home = `http://demo.localhost:${(server.address() as AddressInfo).port}/?menu=0&x=somebody`;
  const opens = async () => { await chrome.goto(home); await until(() => chrome.evaluate<boolean>('!!window.loadingScreen?.port').catch(() => false), 'the page did not open'); };
  const marked = (flew: boolean) => until(() => chrome.evaluate<boolean>(`JSON.parse(localStorage.getItem("loading-last"))?.flew === ${flew}`), 'nothing was written down');
  /** Ends the page's process, as a phone short of memory does. */
  const ends = async () => {
    void chrome.send('Page.crash').catch(() => {});
    await sleep(500);
    // The line to the page ended with its process: it still takes a new address, and then the tab gets a new one. Chrome
    // now and then leaves that one without an answer too, and answers on the next.
    for (let tries = 1; ; tries++) {
      await chrome.send('Page.navigate', { url: 'about:blank' }, 2000).catch(() => {});
      await sleep(300);
      const { targetInfos } = await chrome.cdp.send('Target.getTargets');
      const { targetId } = targetInfos.find((one: { type: string }) => one.type === 'page');
      chrome.session = (await chrome.cdp.send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
      const answers = await chrome.send('Page.enable', {}, 2000).then(() => chrome.send('Runtime.enable', {}, 2000)).then(() => true, () => false);
      if (answers) return;
      if (tries === 5) assert.fail('no line to the tab after its page ended');
    }
  };
  const of = (kind: string) => reports.filter((r) => r.kind === kind);
  const shown = () => chrome.evaluate<string>('document.body.innerText');
  try {
    await opens();
    await t.test('ended while it loads: the next page says so, also when it comes at once', async () => {
      await marked(false);
      await ends();
      await opens();
      await until(() => of('died').length === 1, 'no report of the end');
      assert.match(of('died')[0]!.text, /^The page before this one stopped at \d+ % and said nothing/);
      assert.match(of('died')[0]!.text, /\ndoing    engine code/i);
    });
    await t.test('left on purpose: no report', async () => {
      await marked(false);
      await opens();
      await sleep(500);
      assert.equal(of('died').length, 1);
    });
    await t.test('ended in flight', async () => {
      await chrome.evaluate('loadingScreen.port.postMessage({ step: "rest", value: { missing: 0, total: 0, zones: [] } }); loadingScreen({ ready: true, sharp: true }); 1');
      await marked(true);
      await ends();
      await opens();
      await until(() => of('died').length === 2, 'no report of the end in flight');
      assert.match(of('died')[1]!.text, /^The page before this one stopped in flight and said nothing/);
      assert.match(await shown(), /Last time this page stopped in flight/);
    });
    await t.test('ended in flight: the report has what the last minute was like', async () => {
      await chrome.evaluate(`loadingScreen.counts = () => ({ frames: performance.now() * .03, sentBytes: performance.now() * 2000, wasmBytes: 61e6, cardWait: 35 });
        loadingScreen.port.postMessage({ step: "rest", value: { missing: 0, total: 0, zones: [] } }); loadingScreen({ ready: true, sharp: true }); setTimeout(() => dispatchEvent(new Event("resize")), 3000); 1`);
      await until(() => chrome.evaluate<boolean>('(JSON.parse(localStorage.getItem("loading-last"))?.text ?? "").includes("the last minute")'), 'no row was written down');
      await ends();
      await opens();
      await until(() => of('died').length === 3, 'no report of the end after a while');
      const { text } = of('died')[2]!, rows = text.split('\n').filter((l) => l.includes(' FPS, '));
      assert.match(text, /\ngraphics Low\n/);
      assert.match(rows[0]!, /^ +\d+ s +(29|30|31)\.\d FPS, \d+(\.\d)? MB to the card, 61(\.0)? MB in the drawing worker, the card 35 ms at most so far, the page [\d,]+ ms late, another size$/);
      assert.ok(rows.length <= 12 && rows.every((r) => r.length < 220), 'the collector takes 64 KB, and this has to stay far below');
      assert.doesNotMatch(text, /somebody|SM-S921B/);
    });
    await t.test('no graphics card: the chip has a name, zones that wait for long too, and the words are for a phone', async () => {
      // Zones that wait for long to be open, as the loader tells them: the first of them opens in the end.
      const says = (step: string, value: unknown) => chrome.evaluate(`loadingScreen.port.postMessage({ step: ${JSON.stringify(step)}, value: ${JSON.stringify(value)} }); 1`);
      await says('kinds', ['pine-hollow', 'glowfen']);
      await says('late', [0, 0, 12, 1, 1, 14]);
      await says('late', [1, 1, 20]);
      await sleep(200);
      await chrome.evaluate(`loadingScreen({ error: ${JSON.stringify(NO_CARD)} }); 1`);
      await until(() => of('fault').length === 1, 'no report of the fault');
      const { text } = of('fault')[0]!;
      assert.match(text, /\nchip     .*Xclipse 940/);
      assert.match(text, /\nlate     Pine Hollow was being opened for 12\.0 s\nlate     Glowfen waited until one can fly for 20\.0 s and still does\n/);
      assert.match(text, /\nversions Android 16\.0\.0, Google Chrome 159\.0\.8154\.113\n/);
      assert.match(text, /\nwebgpu (yes|no)/);
      assert.doesNotMatch(text, /somebody|SM-S921B/);
      assert.match(await shown(), /Browsers can't use this phone's graphics chip yet/i);
      assert.doesNotMatch(await shown(), /chrome:\/\/|every Chrome window/);
    });
    await t.test('nothing new for 30 s: only time in view counts, and the report says where the drawing worker is', async () => {
      await opens();
      // Ten times as fast, and hidden. In `at` is when it was shown again, on the same clock. It has started anew after a sleep once
      // already, so it doesn't do that again, 8 s after it is shown: `woke.test.ts`.
      await chrome.evaluate(`{ window.name = "loading-woke"; const was = performance.now.bind(performance), from = was(); performance.now = () => from + (was() - from) * 10;
        window.hides = true; Object.defineProperty(document, "hidden", { get: () => window.hides }); document.dispatchEvent(new Event("visibilitychange"));
        loadingScreen.counts = () => ({ frames: 0, beats: 1, passes: 0, pass: 5 }); } 1`);
      await sleep(6000);
      assert.equal(of('silent').length, 0, 'a hidden page gets no pictures, so its silence says nothing');
      await chrome.evaluate('window.hides = false; document.dispatchEvent(new Event("visibilitychange")); 1');
      await until(() => of('silent').length === 1, 'no report of the silence in view');
      const { text } = of('silent')[0]!, [, hidden] = text.match(/\nseen     in view now, hidden once, ([\d.]+) s in all, woke up once, screen kept on: .+\n/) ?? assert.fail(text);
      assert.ok(Number(hidden) >= 55, `${hidden} s hidden`);
      assert.match(text, /\npasses   0 done, of 1 frames that the browser gave, now drawing\n/);
    });
    await t.test("scripts that the browser can't read", async () => {
      broken = true;
      await chrome.goto(home);
      await until(() => of('no-start').length === 1, 'no report of the scripts');
      assert.match(of('no-start')[0]!.text, /SyntaxError.*loading\.js/);
      assert.match(await shown(), /This page couldn't start/);
    });
  } finally {
    await chrome.close();
    server.close();
  }
});
