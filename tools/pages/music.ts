// Does `web/music.js` play the right piece at the right place, in Chrome's, Safari's and Firefox's engines?
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/pages/music.ts [chromium|webkit|firefox] [folder with the music]
//
// NEVER MAKES A SOUND: before anything else runs, each page gets its loudspeakers taken away. What would go there
// goes into a meter instead, and the test stops if that isn't so. The page is a small stand-in with a place that the
// test moves; the script and the files (out/music, by `tools/music/render.ts`) are the real ones.
import { readFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { lengths } from '../music/lengths.ts';

const root = join(import.meta.dirname, '../..'), words = process.argv.slice(2), ENGINES = ['chromium', 'webkit', 'firefox'] as const;
const only = words.find((w) => (ENGINES as readonly string[]).includes(w)), files = words.find((w) => w !== only) ?? join(root, 'out/music');
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');

// What the script says about the files.
const script = readFileSync(join(root, 'web/music.js'), 'utf8'), EDGE = Number(/EDGE = ([\d.]+)/.exec(script)![1]);
const LOOPS = lengths();

const PAGE = `<!doctype html><title>music</title><div id="menu" data-mode="title"></div><button style="position:fixed;inset:0;width:100%">PLAY</button><script>
  window.here = { cell: [0, 0], x: 0, y: 2, z: 0, kind: "village", walking: true };
  window.whole = window.sharp = false;
  window.menuWorld = { place: () => window.here, says: (zone, what) => { const n = ${JSON.stringify(Object.fromEntries(LOOPS))}[zone || "roads"]; return what === "music" && n ? (zone ? [String(n)] : ["roads", String(n)]) : undefined; } };
  window.loadingScreen = { progress: () => ({ ready: window.whole, sharp: window.sharp }) };
  window.wrong = [];
  addEventListener("error", (e) => wrong.push(e.message));
  addEventListener("unhandledrejection", (e) => wrong.push(String(e.reason)));
</script><script src="./music.js"></script>`;

let asked: string[] = [], broken = '';
const server = createServer((ask, answer: ServerResponse) => {
  const path = new URL(ask.url!, 'http://x').pathname, name = path.split('/').at(-1)!;
  if (path === '/') return void answer.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
  if (path === '/music.js') return void answer.writeHead(200, { 'content-type': 'text/javascript' }).end(script);
  if (!path.startsWith('/data/')) return void answer.writeHead(404).end();
  asked.push(name);
  if (broken === 'gone') return void answer.writeHead(404).end('nothing here');
  if (broken === 'garbage') return void answer.writeHead(200, { 'content-type': 'audio/mp4' }).end('this is no music');
  answer.writeHead(200, { 'content-type': 'audio/mp4' }).end(readFileSync(join(files, name)));
});
await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;

/** Runs in the page before its own scripts: no node ever reaches the loudspeakers but one with gain 0. */
function deaf(wants: boolean) {
  const w = window as any;
  if (wants) w.wantsMusic = true;
  const { connect } = AudioNode.prototype as any;
  w.unpacked = 0;
  w.meters = [];
  (AudioNode.prototype as any).connect = function (to: any, ...rest: any[]) {
    if (!(to instanceof AudioDestinationNode) || to.context instanceof OfflineAudioContext) return connect.call(this, to, ...rest);
    const meter = to.context.createAnalyser(), none = to.context.createGain();
    none.gain.value = 0;
    meter.fftSize = 8192;
    connect.call(meter, none);
    connect.call(none, to);
    w.meters.push(meter);
    connect.call(this, meter);
    return to;
  };
  // How often a volume was told to a browser.
  const target = AudioParam.prototype.setTargetAtTime;
  w.told = 0;
  AudioParam.prototype.setTargetAtTime = function (...a: any) { w.told++; return (target as any).apply(this, a); };
  const decode = OfflineAudioContext.prototype.decodeAudioData;
  OfflineAudioContext.prototype.decodeAudioData = function (...a: any) { w.unpacked++; return (decode as any).apply(this, a); };
  /** The level now, in dB. */
  w.level = () => {
    const d = new Float32Array(8192);
    w.meters.at(-1)?.getFloatTimeDomainData(d);
    return Math.round(10 * Math.log10(d.reduce((s, v) => s + v * v, 0) / d.length + 1e-12));
  };
  w.deaf = true;
}

let bad = 0;
for (const engine of ENGINES.filter((e) => !only || e === only)) {
  const args = engine === 'chromium' ? ['--mute-audio', '--disable-gpu', '--use-mock-keychain', '--password-store=basic', '--autoplay-policy=user-gesture-required'] : [];
  const browser = await pw[engine].launch({ headless: true, args, ...(engine === 'firefox' ? { firefoxUserPrefs: { 'media.volume_scale': '0.0' } } : {}) });
  const check = (what: string, right: boolean, seen: unknown = '') => {
    if (!right) bad++;
    console.log(`${right ? 'ok   ' : 'WRONG'} ${engine}: ${what}${seen === '' ? '' : ` (${typeof seen === 'string' ? seen : JSON.stringify(seen)})`}`);
  };
  const open = async (wants = true, settings = '') => {
    const context = await browser.newContext(), page = await context.newPage();
    if (settings) await page.addInitScript((s: string) => localStorage.setItem('engine2-settings', s), settings);
    await page.addInitScript(deaf, wants);
    asked = [];
    await page.goto(base);
    if (!(await page.evaluate(() => (window as any).deaf && AudioNode.prototype.connect.toString().includes('AudioDestinationNode')))) throw new Error(`${engine}: the loudspeakers are still there`);
    const now = () => page.evaluate(() => (window as any).music?.now());
    const until = async (what: string, right: (n: any) => boolean, most = 15_000) => {
      const began = Date.now();
      let n = await now();
      while (!right(n) && Date.now() - began < most) { await page.waitForTimeout(100); n = await now(); }
      check(what, right(n), n && { plays: n.playing, next: n.next, state: n.state, after: Date.now() - began });
      return n;
    };
    const go = (to: object, mode = 'flying') => page.evaluate(([to, mode]: [object, string]) => {
      Object.assign((window as any).here, to);
      document.getElementById('menu')!.dataset.mode = mode;
    }, [to, mode]);
    return { context, page, now, until, go, level: () => page.evaluate(() => (window as any).level()), wrong: () => page.evaluate(() => (window as any).wrong) };
  };
  const plays = (...names: string[]) => (n: any) => !n?.changing && JSON.stringify(n?.playing) === JSON.stringify(names);
  try {
    broken = '';
    let v = await open(false);
    await v.page.mouse.click(50, 50);
    await v.page.waitForTimeout(700);
    check('a tool that drives the page hears nothing and loads nothing', (await v.now()) === undefined && !asked.length);
    await v.context.close();

    v = await open();
    await v.go({}, 'flying');
    await v.page.waitForTimeout(700);
    check('nothing is fetched before a press', !asked.length, asked);
    await v.page.mouse.click(50, 50);
    await v.page.waitForTimeout(1200);
    check('nothing is fetched while the world still comes', !asked.length, asked);
    check('but the loudspeakers are ready from the press on', (await v.now()).state === 'running', await v.now());
    await v.page.evaluate(() => { (window as any).whole = true; });
    await v.page.waitForTimeout(1200);
    check('nor while the picture is not sharp yet', !asked.length, asked);
    await v.page.evaluate(() => { (window as any).sharp = true; });
    await v.until('the village plays after it', plays('village'));
    await v.page.waitForTimeout(900);
    const loud = await v.level();
    check('and it sounds', loud > -50, `${loud} dB`);
    check('only the piece of this place was fetched', String(asked) === 'music-village.m4a', asked);
    const told = () => v.page.evaluate(() => (window as any).told), calm = await told();
    await v.page.waitForTimeout(3000);
    check('while nothing changes the volume is not told again', (await told()) === calm, `${calm}, then ${await told()} times`);
    await v.go({}, 'paused');
    await v.page.waitForTimeout(1800);
    const under = await v.level();
    check('quieter under the menu, but there', under > -70 && under < loud - 3, `${under} dB`);
    check('for which it was told once', (await told()) === calm + 1, `${calm}, then ${await told()} times`);
    const volume = (to: number) => v.page.evaluate((to: number) => (window as any).music.volume(to), to), was: number = await v.page.evaluate(() => (window as any).music.volume());
    for (let i = 1; i <= 10; i++) await volume(was * (1 + i / 1000));
    check('many steps that nobody hears add up to one that is told', (await told()) === calm + 2 || (await told()) === calm + 3, `${calm}, then ${await told()} times`);
    await volume(was);
    await v.go({}, 'flying');
    await v.go({ x: 252 });
    await v.page.waitForTimeout(2500);
    check('at the border the zone stays', plays('village')(await v.now()));
    await v.go({ x: 262 });
    await v.page.waitForTimeout(600);
    await v.go({ x: 252 });
    await v.page.waitForTimeout(2200);
    check('a short step over it changes nothing', plays('village')(await v.now()), asked);
    await v.go({ x: 262 });
    const both = await v.until('two pieces during the change', (n) => n.changing && n.playing.length === 2);
    check('no more than two', both.playing.length <= 2);
    await v.until('then the road', plays('roads'));
    await v.go({ cell: [1, 0], x: -248, kind: 'cratefall' });
    await v.page.waitForTimeout(2500);
    check('the road stays until one is well inside', plays('roads')(await v.now()));
    await v.go({ x: -235 });
    await v.until('then the zone', plays('cratefall'));
    const before = asked.length;
    await v.go({ x: -262 });
    await v.until('back on the road', plays('roads'));
    check('each file is fetched once', asked.length === before && new Set(asked).size === asked.length, asked);
    // 200 metres in a second through the zones.
    await v.page.evaluate(() => {
      const w = window as any, kinds = ['nalati', 'brasscap', 'glowfen'];
      let far = 562.5 + 200;
      w.flight = setInterval(() => { far += 20; const cell = Math.round(far / 562.5); w.here = { ...w.here, cell: [cell, 0], x: far - cell * 562.5, kind: kinds[cell % 3] }; }, 100);
    });
    await v.page.waitForTimeout(9000);
    check('whoever crosses zones in seconds hears the road, and fetches nothing', plays('roads')(await v.now()) && asked.length <= before + 1, asked.slice(before));
    await v.page.evaluate(() => clearInterval((window as any).flight));
    await v.go({ cell: [5, 0], x: 0, kind: 'glowfen' });
    await v.until('and the zone where one stops', plays('glowfen'));
    // A cell without a piece of its own.
    await v.go({ kind: 'nine-dragon' });
    await v.until('a zone without music has that of the roads', plays('roads'));

    // The tab goes away: tests can't hide one, so the page is told so.
    const hide = (yes: boolean) => v.page.evaluate((yes: boolean) => {
      Object.defineProperty(document, 'visibilityState', { value: yes ? 'hidden' : 'visible', configurable: true });
      Object.defineProperty(document, 'hidden', { value: yes, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, yes);
    await hide(true);
    await v.until('silent in a hidden tab', (n) => n.state === 'suspended', 3000);
    await hide(false);
    await v.until('goes on when it is seen again', (n) => n.state === 'running', 3000);
    await v.page.evaluate(() => (window as any).music.volume(0));
    await v.until('off: nothing plays and nothing is held', (n) => n.state === 'suspended' && !n.playing.length && !n.packed.length, 3000);
    await v.page.evaluate(() => (window as any).music.volume(1));
    await v.until('on again', plays('roads'));
    await v.page.waitForTimeout(1500);
    const again = await v.level();
    check('and it sounds again', again > -50, `${again} dB`);
    check('no error in the page', !(await v.wrong()).length, await v.wrong());
    await v.context.close();

    v = await open(true, '{"music":0}');
    await v.page.evaluate(() => { (window as any).whole = (window as any).sharp = true; });
    await v.page.mouse.click(50, 50);
    await v.page.waitForTimeout(1500);
    check('off is remembered, and then nothing is fetched', !asked.length && (await v.now()).volume === 0, asked);
    await v.context.close();

    // Each file as this browser unpacks it: what follows the loop's end has to be what follows its beginning.
    v = await open();
    const loops: string[] = await v.page.evaluate(async ([loops, edge]: [[string, number][], number]) => {
      const wrong: string[] = [];
      for (const [name, secs] of loops) {
        const file = await fetch(`./data/music-${name}.m4a`);
        const b = await new OfflineAudioContext(2, 1, 32_000).decodeAudioData(await file.arrayBuffer());
        const n = Math.round(secs * 32_000), first = Math.round(edge * 32_000), d = b.getChannelData(0);
        let off = 0, all = 0;
        for (let i = first - 3000; i < first + 3000; i++) { off += (d[i]! - d[i + n]!) ** 2; all += d[i]! ** 2; }
        const db = 10 * Math.log10(off / all);
        if (b.duration < secs + edge || !(db < -12)) wrong.push(`${name}: ${b.duration.toFixed(2)} s, differs by ${db.toFixed(0)} dB`);
      }
      return wrong;
    }, [LOOPS, EDGE]);
    check(`all ${LOOPS.length} files are there, and each goes on where it began`, LOOPS.length > 0 && !loops.length, loops);
    await v.context.close();

    for (broken of ['gone', 'garbage']) {
      v = await open();
      await v.page.evaluate(() => { (window as any).whole = (window as any).sharp = true; });
      await v.page.mouse.click(50, 50);
      await v.page.waitForTimeout(3000);
      const n = await v.now(), wrong = await v.wrong();
      check(`a file that is ${broken}: silence, one try, no error`, !n.playing.length && asked.length === 1 && !wrong.length, { asked, wrong });
      await v.context.close();
    }
  } finally {
    await browser.close();
  }
}
server.close();
console.log(bad ? `${bad} WRONG` : 'all right');
process.exitCode = bad ? 1 : 0;
