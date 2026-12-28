// Plays the takes of `film-steps.ts` in the page and in the Mac app at the same time, with the same keys, and compares the two.
//
//   APP=<the program> PAGE=<a built page> DATA=<the world's files, for both> OUT=<folder> TURN=<file that says who has the graphics card>
//     node tools/app/film.ts all|<take,take> [idle]
//
// Both are out of sight and make no sound. App and page have to be from the same crates/physics, or their numbers differ for that reason alone.
// For each step: what has to come out in both, how far the app may be from the page, and a picture of both from the same second of it, as
// <take>-<nth>-<step>-page.png and -app.png. `idle`: no key that matters is pressed, and nobody is put on the lift. Then each take has to end in
// WRONG, in both, and the last line says whether it did. SIDES=app or page: only that one. SIDES=toy: neither, only to try this script; with
// TOY=0.8 the second one is a fifth slower, and has to be told apart.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { Chrome } from '../flight/src/chrome.ts';
import { heldByParent, takeTurn } from '../flight/src/steps.ts';
import { App, PITCH } from './app.ts';
import { CELLS, TAKES, type Act, type Ladder, type Measured, type Must, type Same, type Take, type V } from './film-steps.ts';

/** How things stand. `at` in metres from the middle of the world, `way` 2 is on foot, `clock` is the world's own. */
interface Now { t: number; at: V; way: number; heading: number; rides: number; horse: number; rescued: number; pushed: number; stands: number; clock: number }
interface Side {
  readonly name: string;
  now(): Promise<Now>;
  key(code: string, down: boolean): Promise<unknown>;
  look(right: number, down: number): Promise<unknown>;
  /** Goes there, and waits until what belongs into the picture has come. */
  go(cell: number[], eye: V, yaw: number, pitch: number): Promise<unknown>;
  /** The same without waiting. */
  put(cell: number[], eye: V, yaw: number, pitch: number): Promise<unknown>;
  /** Says who one is then, once they are there. */
  hero(name: string): Promise<string>;
  shot(file: string): Promise<unknown>;
  /** What went wrong in it so far. */
  health(): Promise<{ good: boolean; says: string }>;
  end(): Promise<void>;
}

const { APP, PAGE, DATA, OUT, TURN, SIDES = 'page,app' } = process.env as Record<string, string>, [which = '', fault = ''] = process.argv.slice(2);
const takes = which === 'all' ? TAKES : which.split(',').map((n) => { const t = TAKES.find((t) => t.name === n); if (!t) throw new Error(`no take "${n}": ${TAKES.map((t) => t.name).join(', ')}`); return t; });
if (!['', 'idle'].includes(fault)) throw new Error(`no fault "${fault}"`);
const idle = fault === 'idle', EYES = 1.7, SIZE: [number, number] = [1280, 720], sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let t0 = Date.now(); const secs = () => (Date.now() - t0) / 1000, say = (...a: unknown[]) => console.log(secs().toFixed(1).padStart(6), ...a);

/** Until a new body is on for a second and a half. Right after the choice the word is still about the one before. */
async function worn(on: () => Promise<boolean>): Promise<boolean> {
  await sleep(400); let since = Date.now();
  for (const end = since + 60_000; Date.now() < end; await sleep(100)) { if (!await on()) since = Date.now(); else if (Date.now() - since > 1500) return true; }
  return false;
}

class MacApp implements Side {
  readonly name = 'app'; readonly #app: App;
  private constructor(app: App) { this.#app = app; }
  static async open(): Promise<MacApp> {
    const app = await App.start({ program: APP!, data: DATA!, size: SIZE, menu: false }), up = await app.ready(); if (!up.good) throw new Error(`the app isn't ready: ${JSON.stringify(up.t)}`);
    return new MacApp(app);
  }
  async now() { const t = await this.#app.tell() as unknown as Omit<Now, 't'>; if (t.clock === undefined) throw new Error("this app doesn't tell the world's clock: it is too old"); return { ...t, t: Date.now() }; }
  key(code: string, down: boolean) { return this.#app.do(`${down ? 'down' : 'up'}:${code}`); }
  look(right: number, down: number) { return this.#app.do(`look:${right},${down}`); }
  go(cell: number[], eye: V, yaw: number, pitch: number) { return this.#app.go(cell, eye, yaw, pitch); }
  put(cell: number[], eye: V, yaw: number, pitch: number) { return this.go(cell, eye, yaw, pitch); }
  async hero(name: string) {
    for (let i = 0; i < 14 && (await this.#app.tell()).who !== name; i++) await this.#app.do('hero');
    if (await worn(async () => (await this.#app.tell()).hero === 'on')) return name;
    const t = await this.#app.tell(); return `${t.who}, ${t.hero}`;
  }
  shot(file: string) { return this.#app.do(`shot:${file}`); }
  health() { return this.#app.health(); }
  end() { return this.#app.end(); }
}

class WebPage implements Side {
  readonly name = 'page'; readonly #c: Chrome;
  private constructor(c: Chrome) { this.#c = c; }
  static async open(url: string): Promise<WebPage> {
    const c = await Chrome.start({ headed: false, width: SIZE[0], height: SIZE[1], flags: ['--force-color-profile=srgb'] });
    await c.send('Emulation.setDeviceMetricsOverride', { width: SIZE[0], height: SIZE[1], deviceScaleFactor: 1, mobile: false });
    // Reports of errors stay here.
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source: '{ const was = window.fetch; window.fetch = (to, how) => /reports/.test(String(to?.url ?? to)) ? Promise.resolve(new Response("1")) : was(to, how); }' });
    await c.goto(`${url}?menu=0&world=world&overlay=0&hero=spirit`);
    // It loads itself once more to be isolated, and whoever asks in that moment gets an error.
    for (const end = Date.now() + 100_000; !await c.evaluate('!!window.engine2?.canFly?.()').catch(() => false);) { if (Date.now() > end) throw new Error("the page isn't ready after 100 s"); await sleep(150); }
    return new WebPage(c);
  }
  async now() {
    const p = await this.#c.evaluate<any>('(() => { const p = engine2.progress(), a = engine2.place(); return a && { cell: p.cell, at: p.at, way: p.way, heading: p.heading, rides: p.rides, horse: p.horse, rescued: p.rescued, pushed: p.pushed, stands: p.stands, clock: a.clock }; })()', 20_000);
    if (!p) throw new Error('the page says nothing of where one is');
    return { ...p, at: [p.cell[0] * PITCH + p.at[0], p.at[1], p.cell[1] * PITCH + p.at[2]], t: Date.now() } as Now;
  }
  key(code: string, down: boolean) { return this.#c.evaluate(`void document.body.dispatchEvent(new KeyboardEvent('${down ? 'keydown' : 'keyup'}', { code: '${code}', bubbles: true, cancelable: true }))`); }
  look(right: number, down: number) { return this.#c.evaluate(`void document.dispatchEvent(new MouseEvent('mousemove', { buttons: 1, movementX: ${right}, movementY: ${down} }))`); }
  put(cell: number[], eye: V, yaw: number, pitch: number) { return this.#c.evaluate(`void engine2.pose(${JSON.stringify([0, ...cell, ...eye, yaw, pitch])})`); }
  async go(cell: number[], eye: V, yaw: number, pitch: number) {
    const end = Date.now() + 20_000;
    await this.#c.evaluate(`Promise.race([engine2.pose(${JSON.stringify([0, ...cell, ...eye, yaw, pitch])}), new Promise((r) => setTimeout(r, 20000))]).then(() => 0)`, 30_000);
    // Until nothing was on its way for half a second.
    for (let calm = 0; calm < 5 && Date.now() < end; await sleep(100)) calm = await this.#c.evaluate('(() => { const s = engine2.results(true).stream, b = s.brain; return s.waiting + b.queued + b.in_flight + b.easing + b.cut_left + b.want_left; })()') === 0 ? calm + 1 : 0;
  }
  async hero(name: string) {
    await this.#c.evaluate(`void engine2.hero('${name}')`);
    return await worn(() => this.#c.evaluate<boolean>("engine2.hero() === 'on'")) ? name : `${name}, ${await this.#c.evaluate('engine2.hero()')}`;
  }
  async shot(file: string) { await writeFile(file, await this.#c.screenshot()); }
  async health() {
    const bad = this.#c.console.filter((l) => l.level !== 'warning').map((l) => l.text.slice(0, 200)), r = await this.#c.evaluate<any>('(() => { const r = engine2.results(true); return { state: r.state, error: r.error ?? null }; })()').catch((e: Error) => ({ state: '?', error: e.message }));
    if (this.#c.crashed) bad.push(this.#c.crashed); if (r.error) bad.push(String(r.error)); return { good: !bad.length, says: bad.slice(0, 3).join(' | ') || `state ${r.state}, no error` };
  }
  end() { return this.#c.close(); }
}

/** Nothing is drawn: somebody who goes 5 m/s where the keys say. Good enough to see whether this script gets through. */
class Toy implements Side {
  readonly name: string; #at: V = [0, 0, 0]; #yaw = 0; #held = new Set<string>(); #way = 0; #rides = 0; #last = Date.now(); #pushed = 0; #calls = 0;
  #fast: number;
  constructor(name: string, fast = 1) { this.name = name; this.#fast = fast; }
  async now() {
    await sleep(3); const t = Date.now(), s = (t - this.#last) / 1000; this.#last = t; const h = this.#held, go = (h.has('KeyW') ? 6 * this.#fast : 0) - (h.has('KeyS') ? 1 : 0); if (h.has('KeyA')) this.#yaw += s;
    this.#at[0] -= Math.sin(this.#yaw) * go * s; this.#at[2] -= Math.cos(this.#yaw) * go * s; if (h.has('KeyW')) this.#pushed += s;
    if (h.has('Space') || h.has('KeyW') && Math.abs(this.#yaw - Math.PI / 2) < .01) this.#at[1] += 3 * s; else if (h.has('KeyQ') || h.has('KeyS')) this.#at[1] -= 3 * s;
    return { t, at: [...this.#at] as V, way: this.#way, heading: this.#yaw, rides: +(this.#rides > 0), horse: +(this.#rides > 1), rescued: 0, pushed: this.#pushed, stands: 1, clock: t / 1000 % 1e5 };
  }
  async key(code: string, down: boolean) { await this.now(); if (!down) return void this.#held.delete(code); this.#held.add(code); if (code === 'KeyF') this.#way = 2 - this.#way; if (code === 'KeyH') this.#rides = this.#rides ? 0 : 2; if (code === 'KeyB') this.#rides = this.#rides ? 0 : 1; }
  async look() {}
  async go(cell: number[], eye: V, yaw: number) { this.#at = [cell[0]! * PITCH + eye[0], eye[1], cell[1]! * PITCH + eye[2]]; this.#yaw = yaw; this.#way = 0; }
  put(cell: number[], eye: V, yaw: number) { return this.go(cell, eye, yaw); }
  async hero(name: string) { return name; }
  async shot() { this.#calls++; await sleep(60); }
  async health() { return { good: true, says: `${this.#calls} pictures of nothing` }; }
  async end() {}
}

/** What came out in one step, on one side. */
interface Row { step: string; got: Partial<Measured>; must: Must; same: Same; error?: string }

function measure(all: Now[]): Measured {
  const a = all[0]!, b = all.at(-1)!, by = b.clock - a.clock, wall = (b.t - a.t) / 1000, took = by > .01 && Math.abs(by - wall) < 5 ? by : wall, y = all.map((n) => n.at[1]), top = Math.max(...y), low = Math.min(...y);
  const ahead = Math.hypot(b.at[0] - a.at[0], b.at[2] - a.at[2]), every = (f: (n: Now) => boolean) => +all.every(f); let turned = 0;
  for (let i = 1; i < all.length; i++) { const d = all[i]!.heading - all[i - 1]!.heading; turned += Math.atan2(Math.sin(d), Math.cos(d)); }
  // The pace once it goes evenly: a straight line through the way over the world's clock, without the first two fifths. A busy Mac hears a key late.
  let way = 0; const on = all.map((n, i) => { if (i) way += Math.hypot(n.at[0] - all[i - 1]!.at[0], n.at[2] - all[i - 1]!.at[2]); return [n.clock - a.clock, way] as const; }).filter(([s]) => s >= by * .4);
  const ms = on.reduce((q, [s]) => q + s, 0) / on.length, mw = on.reduce((q, [, w]) => q + w, 0) / on.length, pace = on.reduce((q, [s, w]) => q + (s - ms) * (w - mw), 0) / Math.max(1e-6, on.reduce((q, [s]) => q + (s - ms) ** 2, 0));
  return {
    secs: took, ahead, pace, speed: ahead / took, down: a.at[1] - b.at[1], sink: (a.at[1] - b.at[1]) / took, high: top - a.at[1], swing: Math.max(top - a.at[1], a.at[1] - low),
    walks: every((n) => n.way === 2), rides: every((n) => n.rides === 1), horse: every((n) => n.horse === 1), rode: +all.some((n) => n.rides === 1), back: b.rescued - a.rescued, pushed: b.pushed - a.pushed, turned: Math.abs(turned),
  };
}
/** What isn't as it must be. */
const faults = (got: Partial<Measured>, must: Must) => (Object.entries(must) as [keyof Measured, [number, number]][]).filter(([k, [from, to]]) => !((got[k] ?? NaN) >= from && (got[k] ?? NaN) <= to)).map(([k, r]) => `${k} should be ${r[0] === r[1] ? r[0] : r.join(' to ')}`);
/** Where the app isn't as the page. */
const apart = (app: Partial<Measured>, page: Partial<Measured>, same: Same) => (Object.entries(same) as [keyof Measured, [number, number]][]).filter(([k, [part, least]]) => !(Math.abs((app[k] ?? NaN) - (page[k] ?? NaN)) <= Math.max(Math.abs(page[k] ?? 0) * part, least))).map(([k, [part, least]]) => `${k} is over ${part * 100} % and ${least} from the page's`);

/** One side goes through one take. Whatever breaks off ends only this take on this side. */
async function play(side: Side, take: Take, dir: string): Promise<Row[]> {
  const rows: Row[] = [], cell = CELLS[take.zone]!, held = new Set<string>(); let nth = 0;
  const file = (step: string) => join(dir, `${take.name}-${String(nth++).padStart(2, '0')}-${step}-${side.name}.png`.replaceAll(' ', '_'));
  const add = (step: string, got: Partial<Measured>, must: Must = {}, same: Same = {}) => { rows.push({ step, got, must, same }); };
  const press = async (code: string) => { await side.key(code, true); await sleep(80); await side.key(code, false); };
  const foot = async (on: boolean) => { for (let i = 0; i < 10 && ((await side.now()).way === 2) !== on; i++) { await press('KeyF'); await sleep(300); } };
  const local = (n: Now): V => [n.at[0] - cell[0] * PITCH, n.at[1], n.at[2] - cell[1] * PITCH];
  const reached = (l: Ladder, what: 'top' | 'foot', n: Now) => { const [x, y, z] = local(n), h = y - EYES - l.foot[1]; return what === 'foot' ? h < .6 : h > l.high - .35 && -((x - l.foot[0]) * l.off[0] + (z - l.foot[2]) * l.off[1]) > -.1; };
  /** Holds keys and looks 20 times a second. The picture is from the middle, and `until` ends it sooner. */
  const hold = async (codes: string[], time: number, picture?: string, keep = false, until?: (n: Now) => boolean): Promise<Now[]> => {
    if (!idle) for (const c of codes) if (!held.has(c)) { held.add(c); await side.key(c, true); }
    const all = [await side.now()], from = Date.now(), mid = from + (until ? 1000 : time * 500); let shot = picture;
    while (Date.now() - from < time * 1000) {
      await sleep(40); if (shot && Date.now() >= mid) { await side.shot(shot); shot = undefined; }
      const n = await side.now(); all.push(n); if (until?.(n)) break;
    }
    if (!keep) for (const c of [...held]) { held.delete(c); await side.key(c, false); }
    if (shot) await side.shot(shot);
    return all;
  };
  const act = async (a: Act): Promise<void> => {
    if (a.do === 'go') { await foot(false); await side.go(cell, a.eye, a.yaw, a.pitch ?? 0); }
    else if (a.do === 'foot') await foot(a.on);
    else if (a.do === 'wait') await sleep(a.secs * 1000);
    else if (a.do === 'rest') { for (let was = 1e9, still = 0, k = 0; still < 4 && k < 60; k++) { await sleep(80); const y = (await side.now()).at[1]; still = Math.abs(y - was) < .03 ? still + 1 : 0; was = y; } }
    else if (a.do === 'look') await side.look(a.right, a.down);
    else if (a.do === 'hero') { if (a.flies) await foot(false); const from = Date.now(); let there = false;
      // The others are looked at until two seconds after the new body: the seat that one of them gives up shows only in pictures.
      const seen = a.watch ? (async () => { for (let i = 0; !there || i < 4; i++) { await side.shot(file(`${a.name}_${((Date.now() - from) / 1000).toFixed(1)}s`)).catch(() => {}); await sleep(500); if (i > 40) break; } })() : undefined;
      const who = idle ? 'spirit, and nobody was chosen' : await side.hero(a.name); there = true; const took = (Date.now() - from) / 1000; await seen; if (a.flies) await foot(true); await sleep(a.flies ? 1500 : 700); await side.shot(file(a.name)); rows.push({ step: a.name, got: a.watch ? { secs: took } : {}, must: a.within ? { secs: [0, a.within] } : {}, same: {}, error: who === a.name ? undefined : `it is ${who}` }); }
    else if (a.do === 'press') {
      const so = (n: Now) => a.until === 'off' ? n.rides === 0 : a.until === 'horse' ? n.horse === 1 : n.rides === 1 && n.horse === 0, from = Date.now();
      // Without a key nobody was on it, so that getting off proves nothing.
      if (!idle) await press(a.code); let good = false; while (!(good = so(await side.now())) && Date.now() - from < (idle ? 1 : a.within) * 1000) await sleep(100);
      rows.push({ step: a.as, got: { secs: (Date.now() - from) / 1000 }, must: {}, same: {}, error: good ? undefined : `not so after ${idle ? 1 : a.within} s: ${a.until}` });
    } else if (a.do === 'hold') {
      const l = take.ladder, all = await hold(a.codes, idle ? Math.min(a.secs, 3) : a.secs, a.as && file(a.as), a.keep, a.until && l ? (n) => reached(l, a.until!, n) : undefined);
      if (a.as) add(a.as, measure(all), a.must, a.same);
    } else if (a.do === 'crate') {
      let all: Now[] = [];
      for (const d of idle ? a.sides.slice(0, 1) : a.sides) {
        const eye: V = [a.home[0] - Math.sin(d) * 1.7, a.home[1] + EYES + .4, a.home[2] - Math.cos(d) * 1.7]; await foot(false); await side.go(cell, eye, d + Math.PI, -.1); await foot(true); await sleep(1200);
        await side.shot(file('before')); all = await hold(['KeyW'], a.secs, file(a.as)); await sleep(2500); all.push(await side.now()); if (measure(all).pushed >= a.must.pushed![0]) break;
      }
      await side.shot(file('after')); add(a.as, measure(all), a.must, a.same);
    } else {
      const eye: V = [a.at[0], a.at[1] + 1.8, a.at[2]]; await foot(false); await side.go(cell, [eye[0], eye[1] + .2, eye[2]], .6, -.2);
      // Out of the air a slow picture can miss the deck. That says nothing about standing on it, so it is tried again, a little earlier each time.
      let on = await side.now(), good = false;
      for (let early = 0; early < 6 && !good; early++) {
        const { clock } = await side.now(); let at = Math.floor(clock / a.period) * a.period + a.phase - early * .15; while (at < clock + .8) at += a.period;
        await sleep((at - clock) * 1000); await side.put(cell, eye, .6, -.2); if (!idle) await press('KeyF'); await sleep(900); on = await side.now();
        good = on.way === 2 && on.stands === 1 && Math.abs(on.at[1] - EYES - a.at[1]) < 1; if (idle) break; if (!good) { say(`${side.name}: try ${early + 1} missed the deck, feet at ${(on.at[1] - EYES).toFixed(2)}, way ${on.way}`); await foot(false); }
      }
      if (!good && !idle) throw new Error('nobody stands on it');
      for (let k = 1; k <= a.rounds; k++) {
        const all = [on], half = on.clock + (k - .5) * a.period; let shot = false;
        for (let n = on; n.clock < on.clock + k * a.period; all.push(n)) { await sleep(40); if (!shot && n.clock >= half) { shot = true; await side.shot(file(`${a.as} ${k}`)); } n = await side.now(); }
        add(`${a.as} ${k}`, measure(all), a.must, a.same);
      }
    }
  };
  try {
    if (take.hero !== wears.get(side)) { const who = await side.hero(take.hero); wears.set(side, take.hero); if (who !== take.hero) rows.push({ step: 'who', got: {}, must: {}, same: {}, error: `it is ${who}` }); }
    for (const a of take.acts) await act(a);
    if (take.acts.some((a) => a.do === 'hero')) wears.delete(side);
  } catch (e) { rows.push({ step: 'broke off', got: {}, must: {}, same: {}, error: (e as Error).message.slice(0, 300) }); }
  for (const c of held) await side.key(c, false).catch(() => {});
  return rows;
}
const wears = new Map<Side, string>();

const dir = resolve(OUT ?? 'out', `film${fault && `-${fault}`}`); mkdirSync(dir, { recursive: true });
let url = ''; const wants = SIDES.split(',');
if (wants.includes('page')) {
  // It packs its files first. That needs no card, so it is done before the turn.
  const port = await new Promise<number>((got) => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => got(port)); }); });
  const server = spawn(process.execPath, ['--no-warnings', join(import.meta.dirname, '../pages/like.ts'), String(port), PAGE!, DATA!], { stdio: ['ignore', 'pipe', 'inherit'] });
  process.on('exit', () => server.kill()); await new Promise((up, no) => { server.stdout.once('data', up); server.once('exit', () => no(new Error('the server ended'))); }); url = `http://127.0.0.1:${port}/`;
}
if (!wants.includes('toy') && !(TURN && heldByParent(TURN))) { if (!TURN) throw new Error('TURN is missing'); for (let told = ''; ;) { const o = takeTurn(TURN, undefined, 'timing'); if (!o) break; if (o.other !== told) say('waiting for', (told = o.other).slice(0, 80)); await sleep(1000); } }
t0 = Date.now(); const lines: string[] = [], red = new Map<string, Set<string>>(); let bad = 0, shown = 0; const LIMIT = Number(process.env.LIMIT ?? 280);
const is = (good: boolean, text: string) => { if (!good) bad++; const l = `${good ? 'ok   ' : 'WRONG'} ${text}`; lines.push(l); say(l); };
const finish = (code: number): never => { console.log(`\n${lines.join('\n')}\nload ${loadavg()[0]!.toFixed(0)}, ${secs().toFixed(0)} s of the turn, pictures in ${dir}`); process.exit(code); };
setTimeout(() => { is(false, `OVER TIME after ${LIMIT} s`); finish(3); }, LIMIT * 1000).unref();
const num = (got: Partial<Measured>, of: (keyof Measured)[]) => of.filter((k) => got[k] !== undefined).map((k) => `${k} ${got[k]!.toFixed(2)}`).join(', ');

let sides: Side[] = [];
try {
  sides = await Promise.all(wants.flatMap((w): Promise<Side>[] => w === 'toy' ? [Promise.resolve(new Toy('page')), Promise.resolve(new Toy('app', Number(process.env.TOY ?? 1)))] : [w === 'app' ? MacApp.open() : WebPage.open(url)])); say('both can fly');
  for (const s of sides) wears.set(s, s.name === 'app' ? '' : 'spirit');
  for (const take of takes) {
    if (secs() > LIMIT - 25) { is(false, `${take.name}: no time left for it`); continue; }
    for (const f of [sides.map((s) => s.name)].flat()) red.set(`${take.name} ${f}`, new Set());
    const all = await Promise.all(sides.map((s) => play(s, take, dir))), of = (name: string) => all[sides.findIndex((s) => s.name === name)];
    for (const [i, s] of sides.entries()) for (const r of all[i]!) {
      const keys = [...new Set([...Object.keys(r.must), ...Object.keys(r.same), ...r.got.secs === undefined ? [] : ['secs']])] as (keyof Measured)[], page = s.name === 'app' ? of('page')?.find((p) => p.step === r.step) : undefined;
      const wrong = [...r.error ? [r.error] : [], ...faults(r.got, r.must), ...page ? apart(r.got, page.got, r.same) : []]; shown++; if (wrong.length) red.get(`${take.name} ${s.name}`)!.add(r.step);
      is(!wrong.length, `${take.name}, ${r.step}, ${s.name.padEnd(4)} ${num(r.got, keys)}${wrong.length ? `   ${wrong.join('; ')}` : ''}`);
    }
    if (!all.every((r) => r.length === all[0]!.length)) is(false, `${take.name}: the two sides have ${all.map((r) => r.length).join(' and ')} steps`);
  }
  for (const s of sides) { const h = await s.health(); is(h.good, `${s.name}: nothing failed in it, ${h.says}`); }
} catch (e) { is(false, `broke off: ${(e as Error).message.slice(0, 400)}`); } finally { await Promise.race([Promise.all(sides.map((s) => s.end().catch(() => {}))), sleep(12_000)]); }
if (idle) {
  const green = [...red].filter(([, r]) => !r.size).map(([n]) => n), all = red.size > 0 && !green.length && red.size === takes.length * sides.length;
  console.log(all ? `RED AS IT SHOULD BE: all ${red.size} takes without keys` : `NOT RED: ${green.join(', ') || 'not all were tried'}`); finish(all ? 0 : 1);
}
console.log(bad ? `${bad} WRONG` : `ALL RIGHT: ${shown} steps in ${takes.length} takes`); finish(bad ? 1 : 0);
