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
import { noWayOut, stayInside } from '../flight/src/inside.ts';

const root = join(import.meta.dirname, '../..'), words = process.argv.slice(2), ENGINES = ['chromium', 'webkit', 'firefox'] as const;
const only = words.find((w) => (ENGINES as readonly string[]).includes(w)), files = words.find((w) => w !== only) ?? join(root, 'out/music');
const pw = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? 'playwright-core');

// What the script says about the files.
const script = readFileSync(join(root, 'web/music.js'), 'utf8'), EDGE = Number(/EDGE = ([\d.]+)/.exec(script)![1]);
const LOOPS = lengths();

const PAGE = `<!doctype html><title>music</title><div id="menu" data-mode="title"></div><button style="position:fixed;inset:0;width:100%">PLAY</button><script>
  window.here = { cell: [0, 0], x: 0, y: 2, z: 0, kind: "village", walking: true };
  window.whole = window.sharp = false;
  window.graphics = { phone: /iPhone/.test(navigator.userAgent) };
  window.menuWorld = { place: () => window.here, says: (zone, what) => { const n = ${JSON.stringify(Object.fromEntries(LOOPS))}[zone || "roads"]; return what === "music" && n ? (zone ? [String(n)] : ["roads", String(n)]) : undefined; } };
  window.loadingScreen = { progress: () => ({ ready: window.whole, sharp: window.sharp }) };
  window.wrong = [];
  addEventListener("error", (e) => wrong.push(e.message));
  addEventListener("unhandledrejection", (e) => wrong.push(String(e.reason)));
</script><script src="./music.js"></script>`;

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';
/** Seconds of unpacked music that a phone and a computer may hold: three parts of two seconds of the piece that plays, and as much of the one
 *  that comes; five of each on a computer. The shortest piece has 91. */
const MOST = { phone: 13, computer: 21 };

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
  // Seconds of music that lie there unpacked: whole pieces from when they are unpacked until no source has them any more, and every
  // smaller buffer that was ever made, whether it is used again or not. `most` is the most there ever was.
  const wholes = new Map<any, { waits: boolean; users: number }>();
  let made = 0;
  w.most = 0;
  w.held = () => [...wholes].reduce((sum, [b, is]) => sum + (is.waits || is.users ? b.duration : 0), made);
  const count = () => { w.most = Math.max(w.most, w.held()); };
  const decode = OfflineAudioContext.prototype.decodeAudioData;
  OfflineAudioContext.prototype.decodeAudioData = function (...a: any) {
    w.unpacked++;
    return (decode as any).apply(this, a).then((b: AudioBuffer) => { wholes.set(b, { waits: true, users: 0 }); count(); return b; });
  };
  w.AudioBuffer = new Proxy(AudioBuffer, { construct(of, a) { const b: any = new of(...(a as [any])); made += b.duration; count(); return b; } });
  const own = Object.getOwnPropertyDescriptor(AudioBufferSourceNode.prototype, 'buffer')!;
  Object.defineProperty(AudioBufferSourceNode.prototype, 'buffer', {
    ...own,
    set(b: any) {
      const old = wholes.get(own.get!.call(this)), is = wholes.get(b);
      if (old) old.users--;
      if (is) { is.users++; is.waits = false; }
      own.set!.call(this, b);
    },
  });
  // What each part that plays holds, and when it plays, for a page that asks for it.
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, when = 0, offset = 0, ...rest: any[]) {
    w.heard?.push({ when, sides: [0, 1].map((c) => this.buffer!.getChannelData(c).slice(Math.round(offset * 32_000))) });
    return (start as any).call(this, when, offset, ...rest);
  };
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
  const args = engine === 'chromium' ? ['--mute-audio', '--disable-gpu', '--use-mock-keychain', '--password-store=basic', ...stayInside(), '--autoplay-policy=user-gesture-required'] : [];
  const browser = await pw[engine].launch({ headless: true, args, ...(engine === 'chromium' ? { channel: 'chrome' } : noWayOut()), ...(engine === 'webkit' && process.env.WEBKIT ? { executablePath: process.env.WEBKIT } : {}), ...(engine === 'firefox' ? { firefoxUserPrefs: { 'media.volume_scale': '0.0' } } : {}) });
  const check = (what: string, right: boolean, seen: unknown = '') => {
    if (!right) bad++;
    console.log(`${right ? 'ok   ' : 'WRONG'} ${engine}: ${what}${seen === '' ? '' : ` (${typeof seen === 'string' ? seen : JSON.stringify(seen)})`}`);
  };
  const open = async (wants = true, settings = '', phone = false, address = '') => {
    const context = await browser.newContext(phone ? { userAgent: PHONE } : {}), page = await context.newPage();
    if (settings) await page.addInitScript((s: string) => localStorage.setItem('engine2-settings', s), settings);
    await page.addInitScript(deaf, wants);
    asked = [];
    await page.goto(base + address);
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
      const w = window as any, kinds = ['nalati', 'brasscap', 'mossgate'];
      let far = 562.5 + 200;
      w.flight = setInterval(() => { far += 20; const cell = Math.round(far / 562.5); w.here = { ...w.here, cell: [cell, 0], x: far - cell * 562.5, kind: kinds[cell % 3] }; }, 100);
    });
    await v.page.waitForTimeout(9000);
    check('whoever crosses zones in seconds hears the road, and fetches nothing', plays('roads')(await v.now()) && asked.length <= before + 1, asked.slice(before));
    await v.page.evaluate(() => clearInterval((window as any).flight));
    await v.go({ cell: [5, 0], x: 0, kind: 'mossgate' });
    await v.until('and the zone where one stops', plays('mossgate'));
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

    // Nobody ever holds a whole piece, and two at a change least of all.
    for (const who of ['phone', 'computer'] as const) {
    const is = who === 'phone';
    v = await open(true, '', is);
    await v.page.evaluate(() => { (window as any).whole = (window as any).sharp = true; });
    await v.page.mouse.click(50, 50);
    await v.until(`a ${who}: the village plays`, plays('village'));
    await v.go({ x: 262 });
    await v.until(`a ${who}: then the road`, plays('roads'));
    await v.go({ cell: [1, 0], x: 0, kind: 'cratefall' });
    await v.until(`a ${who}: then the next zone`, plays('cratefall'));
    const most: number = await v.page.evaluate(() => (window as any).most);
    check(`a ${who} never holds more than ${MOST[who]} s of unpacked music, at two changes`, most > 0 && most <= MOST[who], `${most.toFixed(1)} s, ${(most * 0.256).toFixed(1)} MB`);
    await v.page.waitForTimeout(is ? 8000 : 14_000);
    const on = await v.level(), later: number = await v.page.evaluate(() => (window as any).most);
    check(`a ${who}: it still sounds seconds later, in the same memory`, on > -50 && later === most, `${on} dB, ${later.toFixed(1)} s`);
    await v.go({}, 'measuring');
    await v.page.waitForTimeout(is ? 9000 : 13_000);
    await v.go({}, 'flying');
    await v.page.waitForTimeout(2500);
    check(`a ${who}: and again after a measurement`, (await v.level()) > -50, `${await v.level()} dB`);
    check(`a ${who}: no error in the page`, !(await v.wrong()).length, await v.wrong());
    await v.context.close();

    // The parts put together are the piece, sample for sample, over the end of the loop as well: so the loop is a short one here. And what the
    // loudspeakers would get of them is what they would get of the piece written out without a loop: both are rendered without a sound, at the speakers' own rate.
    v = await open(true, '', is);
    const LOOP = 9.4285625;
    await v.page.evaluate((loop: number) => {
      const w = window as any;
      w.menuWorld.says = (_: string, what: string) => (what === 'music' ? [String(loop)] : undefined);
      w.heard = [];
      w.whole = w.sharp = true;
    }, LOOP);
    await v.page.mouse.click(50, 50);
    await v.until(`a ${who}: a piece with a short loop plays`, plays('village'));
    await v.page.waitForTimeout(9000);
    // Another tab in between: the parts go on where they were.
    const away = (yes: boolean) => v.page.evaluate((yes: boolean) => {
      Object.defineProperty(document, 'visibilityState', { value: yes ? 'hidden' : 'visible', configurable: true });
      Object.defineProperty(document, 'hidden', { value: yes, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, yes);
    await away(true);
    await v.until(`a ${who}: silent in a hidden tab`, (n) => n.state === 'suspended', 3000);
    await v.page.waitForTimeout(3000);
    await away(false);
    await v.until(`a ${who}: and on again`, (n) => n.state === 'running', 3000);
    await v.page.waitForTimeout(10_000);
    const same: { parts: number; seconds: number; off: number; heard: Record<number, number>; where: unknown; looped: unknown } = await v.page.evaluate(async ([loop, edge]: [number, number]) => {
      const w = window as any, heard = w.heard.splice(0), at = (h: any) => Math.round((h.when - heard[0].when) * 32_000);
      const whole = await new OfflineAudioContext(2, 1, 32_000).decodeAudioData(await (await fetch('./data/music-village.m4a')).arrayBuffer());
      // The last part goes out where the next one would begin.
      const n = at(heard.at(-1)) + 64_000, long = Math.round(loop * 32_000);
      let off = 0;
      for (const c of [0, 1]) {
        const sum = new Float32Array(n + 1000), side = whole.getChannelData(c);
        for (const h of heard) h.sides[c].forEach((v: number, i: number) => { sum[at(h) + i]! += v; });
        for (let i = 0; i < n; i++) off = Math.max(off, Math.abs(sum[i]! - side[Math.round(edge * 32_000) + (i % long)]!));
      }
      // How far the two are apart at most: where one part goes over into the next, where the loop begins anew, and anywhere else. `loud`: of all of it, in dB.
      const speakers: Record<number, number> = {}, where: Record<number, { joins: number; loops: number; else: number; loud: number }> = {}, looped: Record<number, number> = {}, secs = Math.floor(n / 32_000);
      for (const rate of [44_100, 48_000]) {
        const render = async (put: (to: OfflineAudioContext) => void) => { const to = new OfflineAudioContext(2, secs * rate, rate); put(to); return to.startRendering(); };
        const parts = await render((to) => { for (const h of heard) { const b = new AudioBuffer({ numberOfChannels: 2, length: h.sides[0].length, sampleRate: 32_000 }); h.sides.forEach((s: any, c: number) => b.copyToChannel(s, c)); const from = to.createBufferSource(); from.buffer = b; from.connect(to.destination); from.start(at(h) / 32_000); } });
        const one = await render((to) => { const from = to.createBufferSource(); Object.assign(from, { buffer: whole, loop: true, loopStart: edge, loopEnd: edge + loop }); from.connect(to.destination); from.start(0, edge); });
        // The judge: the finished piece written out from its start to its end, once more behind itself for each loop, and played without a loop.
        const flat = await render((to) => {
          const b = new AudioBuffer({ numberOfChannels: 2, length: secs * 32_000 + 1000, sampleRate: 32_000 });
          for (const c of [0, 1]) { const side = whole.getChannelData(c); b.copyToChannel(Float32Array.from({ length: b.length }, (_, i) => side[Math.round(edge * 32_000) + (i % long)]!), c); }
          const from = to.createBufferSource(); from.buffer = b; from.connect(to.destination); from.start(0);
        });
        speakers[rate] = 0;
        const joins = heard.map((h: any) => at(h) / 32_000), ends = Array.from({ length: Math.ceil(secs / loop) }, (_, k) => k * loop), near = (l: number[], s: number, long = 0) => l.some((x) => s > x - 0.002 && s < x + long + 0.002); // one part goes over into the next for 20 ms
        const found = where[rate] = { joins: 0, loops: 0, else: 0, loud: 0 }; let sum = 0;
        for (const c of [0, 1]) { const a = parts.getChannelData(c), b = flat.getChannelData(c), old = one.getChannelData(c); for (let i = 0; i < a.length - rate / 100; i++) { // at the very end the next part is missing
          const d = Math.abs(a[i]! - b[i]!); sum += d * d; looped[rate] = Math.max(looped[rate] ?? 0, Math.abs(old[i]! - b[i]!));
          if (d < 1e-6) continue;
          const kind = near(ends, i / rate) ? 'loops' : near(joins, i / rate, 0.02) ? 'joins' : 'else';
          found[kind] = Math.max(found[kind], d); speakers[rate] = Math.max(speakers[rate]!, d);
        } }
        found.loud = Math.round(10 * Math.log10(sum / 2 / one.length + 1e-20));
      }
      return { parts: heard.length, seconds: n / 32_000, off, heard: speakers, where, looped };
    }, [LOOP, EDGE]);
    check(`a ${who}: the parts are the piece, sample for sample, through two ends of the loop and a hidden tab`, same.seconds > 2 * LOOP && same.off < 1e-6, same);
    // One step of 16 bits is 3e-5. A part that doesn't end in two samples of zero is above it, 4e-5 or 2.5e-4 (both were measured): the browser
    // reads on behind the last sample in a straight line through the last two. With two zeros nothing is left of that.
    check(`a ${who}: and the loudspeakers would get the same, at 44100 and at 48000`, Object.values(same.heard).every((d) => d < 3e-5), { ...same.heard, where: same.where, 'one whole piece in a loop instead': same.looped });
    await v.context.close();
    }

    // A phone whose browser has no such decoder.
    v = await open(true, '', true);
    await v.page.evaluate(() => { const w = window as any; delete w.AudioDecoder; w.whole = w.sharp = true; });
    await v.page.mouse.click(50, 50);
    await v.until('a phone that cannot unpack in parts plays all the same', plays('village'));
    await v.context.close();

    // The way back: a computer that is told so unpacks each piece as a whole, once.
    v = await open(true, '', false, '?music=0');
    await v.page.evaluate(() => { (window as any).whole = (window as any).sharp = true; });
    await v.page.mouse.click(50, 50);
    await v.until('a computer with music=0 plays', plays('village'));
    check('and has the whole piece', (await v.page.evaluate(() => [(window as any).unpacked, (window as any).most])).every((n: number, i: number) => i ? n > 90 : n === 1), await v.page.evaluate(() => (window as any).most));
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
