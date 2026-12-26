// Does the file of the hero in the zone ahead come in time, and is no more land missing for it? Two pages against each
// other: WITH, whose fetcher lets a hero's file go before finer land, and WITHOUT.
//
//   WITH=<built page> WITHOUT=<built page> CELLS=<the zones' files> OUT=<folder for pictures and packed files> \
//     node --no-warnings tools/pages/heroahead.ts <0 or 1>
//
// Both pages have to be built without <meta name="made">, and CELLS has the files' plain names, as `line.ts` wants them.
// MBIT=10 is the line in flight. TURN: the file that says who has the graphics card, out/flight/running if left out.
// SOFT=1: one flight WITH in software drawing, without the card and without waiting for a turn. DRY=1 only says the ways.
//
// Every flight has a browser of its own, so its store is empty and each hero really comes over the line. It stands
// 411 m before an edge for 4 s at 40 Mbit/s and then flies at 54 m/s over two edges. Once one can fly, the page loads all
// zones around, 391 MB: a long stand on a fast line leaves nothing to come in the flight, and then the script stops.
// Six flights a turn: with, without, without, with, with, without, each way once with and once without. Both turns together
// have 12 edges for each page, and one turn takes less than five minutes.
//
// Late: from when the body should change, 34 m past the edge (`change.rs`), until the file is here and 0.08 s more for
// reading it. A picture of each way with and without from the same two places, 140 m and 700 m from the start.
//
// SOFT says only whether land is asked to wait: at 10 Mbit/s it has to be, at 50 never. Software drawing has 256 texture
// layers, and all pools that a page gives by itself need 1,024, so there only `pools=tiny` opens.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { Chrome } from '../flight/src/chrome.ts';
import { takeTurn } from '../flight/src/steps.ts';
import { serve, type Site } from './line.ts';

type Way = { cell: [number, number]; d: [number, number]; yaw: number; to: [number, number][] };
/** When, x and z in the world, height, pixels wrong near by and anywhere, pieces under way, and what the page says of one's hero. */
type Look = [at: number, x: number, z: number, y: number, near: number, seen: number, comes: number, hero: string];
type Page = 'with' | 'without';
type Sum = { late: number[]; near: number[]; seen: number[]; land: number };

const env = (name: string): string => { const v = process.env[name]; if (!v) throw new Error(`${name} is missing, see the top of this file`); return v; };
const PART = Number(process.argv[2] ?? 0), MBIT = Number(process.env.MBIT ?? 10), SOFT = !!process.env.SOFT, CELL = 562.5, EDGE = 34, BEFORE = 135;
const TURN = process.env.TURN ?? join(import.meta.dirname, '../../out/flight/running'), SHOTS = [140, 700], LEAST_MB = 5, WRONG_PX = 13.6;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)), now = () => new Date().toTimeString().slice(0, 8), load = () => loadavg()[0]!.toFixed(1);
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length, share = (v: number[]) => v.filter((x) => x > WRONG_PX).length / v.length * 100;

/** As crates/client/src/who.rs has them. In the other zones nobody lives, so one is the spirit there. */
const HERO: Record<string, string> = { cratefall: 'rook', nalati: 'rider', 'signal-dunes': 'courier', driftwood: 'castaway', mossgate: 'lamplighter', brasscap: 'drifter', 'sky-reach': 'windrider', 'pine-hollow': 'hunter' };

/** Which zone lies in which cell: from world.json, or from world.wsworld, see docs/format.md. */
function worldOf(folder: string): { half: number; name: (cell: [number, number]) => string } {
  const text = join(folder, 'world.json'), short = (file: string) => file.replace(/\..*$/, '');
  if (existsSync(text)) {
    const w = JSON.parse(readFileSync(text, 'utf8')) as { half: number; shards: string[]; cells: { shard: number }[] }, n = 2 * w.half + 1;
    return { half: w.half, name: ([x, z]) => short(w.shards[w.cells[(z + w.half) * n + x + w.half]!.shard]!) };
  }
  const d = readFileSync(join(folder, 'world.wsworld'));
  const part = (tag: string): [number, number, number] => { const i = d.indexOf(tag); if (i < 0 || i > 4096) throw new Error(`no ${tag} in world.wsworld`); return [d.readUInt32LE(i + 4), d.readUInt32LE(i + 8), d.readUInt32LE(i + 12)]; };
  const [step, at] = part('SHRD'), [size, from, count] = part('CELL'), n = Math.sqrt(count), half = (n - 1) / 2;
  if (step !== 128 || size !== 64 || n % 2 !== 1) throw new Error('world.wsworld has another shape than this reads');
  const name = (k: number) => d.toString('utf8', at + 40 + k * step, d.indexOf(0, at + 40 + k * step));
  return { half, name: ([x, z]) => short(name(d.readUInt32LE(from + ((z + half) * n + x + half) * size))) };
}

const CELLS = env('CELLS'), world = worldOf(CELLS), hero = (c: [number, number]) => HERO[world.name(c)] ?? 'spirit';

/** Six ways over two edges whose heroes live nowhere within 400 m of the start, so that nobody has fetched them there. */
function waysOf(): Way[] {
  const all: Way[] = [], ways: Way[] = [], seen = new Map<string, number>();
  const sides: { d: [number, number]; yaw: number }[] = [{ d: [1, 0], yaw: -Math.PI / 2 }, { d: [0, -1], yaw: 0 }, { d: [-1, 0], yaw: Math.PI / 2 }, { d: [0, 1], yaw: Math.PI }];
  for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) for (const { d, yaw } of sides) {
    const to = [1, 2].map((k): [number, number] => [x + k * d[0], z + k * d[1]]), [b, c] = to.map(hero), near: string[] = [];
    for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) if (Math.max(Math.abs(-BEFORE * d[0] - i * CELL), Math.abs(-BEFORE * d[1] - k * CELL)) < 655) near.push(hero([x + i, z + k]));
    if (b !== 'spirit' && c !== 'spirit' && b !== c && !near.includes(b!) && !near.includes(c!)) all.push({ cell: [x, z], d, yaw, to });
  }
  for (let k = 0; ways.length < 6 && k < 4 * all.length; k++) {
    const way = all[(k * 53) % all.length]!, who = way.to.map(hero);
    if (ways.includes(way) || who.some((n) => (seen.get(n) ?? 0) > 1) || (k < all.length && who.every((n) => seen.has(n)))) continue;
    for (const n of who) seen.set(n, (seen.get(n) ?? 0) + 1);
    ways.push(way);
  }
  return ways;
}

const ways = waysOf();
if (process.env.DRY) {
  for (const w of ways) console.log(w.cell.join(), world.name(w.cell), '->', w.to.map((c) => `${world.name(c)} (${hero(c)})`).join(' -> '));
  process.exit(0);
}
const OUT = env('OUT'); mkdirSync(OUT, { recursive: true });
const folders: Record<Page, string> = { with: env('WITH'), without: SOFT ? '' : env('WITHOUT') };
for (let said = ''; !SOFT;) {
  const o = takeTurn(TURN);
  if (!o) break;
  if (o.other !== said) console.log(now(), 'waiting for', (said = o.other).slice(0, 70));
  await sleep(1000);
}
const began = Date.now(), spent = () => (Date.now() - began) / 1000;
console.log(now(), SOFT ? 'software drawing,' : 'has the card,', `load ${load()}`);

const sites: Partial<Record<Page, Site>> = {}, sums: Record<Page, Sum> = { with: { late: [], near: [], seen: [], land: 0 }, without: { late: [], near: [], seen: [], land: 0 } };
let chrome: Chrome | null = null, bad = 0;
setTimeout(() => { console.log('OVER TIME: what is missing above was not measured'); say(); void chrome?.close(); setTimeout(() => process.exit(3), 1500); }, SOFT ? 1_500_000 : 288_000).unref();

/** Goes into every worker: when each hero's file was asked for and when it was here, and when land was told to wait and to go on. */
const EAR = `(() => { if (self.__heroes) return; self.__heroes = []; self.__body = []; const t = () => performance.timeOrigin + performance.now(), f = self.fetch;
  if (self.Worker) { const was = Worker.prototype.postMessage; Worker.prototype.postMessage = function(m, ...more) { if (m && typeof m === 'object' && typeof m.body === 'boolean') self.__body.push([t(), m.body]); return was.call(this, m, ...more); }; }
  self.fetch = function(u, h) { const name = String(u?.url ?? u); if (!/wshero/.test(name)) return f.call(this, u, h); const e = [name.split('/').pop().split('.')[0], t(), 0]; self.__heroes.push(e);
    return f.call(this, u, h).then((r) => { const a = r.arrayBuffer.bind(r); r.arrayBuffer = () => a().then((b) => { e[2] = t(); return b; }); return r; }); }; })()`;
/** Without this a page in software drawing takes slow frames for a card that sleeps, and loads itself again. */
const AWAKE = 'const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, ...rest) { if (m && m.awake === true && Object.keys(m).length === 1) return; return post.call(this, m, ...rest); };';
const LOOK = `(() => { const a = engine2.place(), b = engine2.results(true).stream.brain; return [performance.timeOrigin + performance.now(), a.cell[0] * ${CELL} + a.x, a.cell[1] * ${CELL} + a.z, a.y, [b.near_px].flat()[0], [b.seen_px].flat()[0], b.queued + b.in_flight, engine2.hero()]; })()`;
const STUCK = "window.engine2?.results?.(true)?.state === 'error'", WHY = '(document.body.textContent.match(/the pools need.{0,90}|graphics card was lost.{0,90}/) ?? [document.body.innerText.slice(0, 300)])[0]';

async function fly(page: Page, way: Way, k: number): Promise<void> {
  const site = sites[page] ??= await serve(folders[page], CELLS, join(OUT, `work-${page}`)), opened = Date.now(), at = [way.cell[0] * CELL - BEFORE * way.d[0], way.cell[1] * CELL - BEFORE * way.d[1]] as const;
  const c = chrome = await Chrome.start({ headed: false, width: 1280, height: 720, flags: ['--enable-unsafe-webgpu', '--force-color-profile=srgb', site.trust, ...SOFT ? ['--use-webgpu-adapter=swiftshader', '--use-angle=swiftshader'] : []] });
  const ev = <T>(e: string) => c.evaluate(e) as Promise<T>;
  const noted = async <T extends unknown[]>(name: string, time: number): Promise<T[]> => (await Promise.all(c.workers.map((s) => c.cdp.send('Runtime.evaluate', { expression: `JSON.stringify(self.${name} ?? [])`, returnByValue: true }, s)
    .then((r) => JSON.parse((r as { result: { value?: string } }).result.value ?? '[]') as T[]).catch(() => [])))).flat().sort((a, b) => Number(a[time]) - Number(b[time]));
  const key = (down: boolean) => ev(`void document.body.dispatchEvent(new KeyboardEvent('${down ? 'keydown' : 'keyup'}', { code: 'KeyW', bubbles: true, cancelable: true }))`);
  c.cdp.on('Target.attachedToTarget', (p) => { const t = p as { sessionId: string; targetInfo: { type: string } }; if (/worker/.test(t.targetInfo.type)) c.cdp.send('Runtime.evaluate', { expression: EAR }, t.sessionId).catch(() => {}); });
  if (SOFT) await c.send('Page.addScriptToEvaluateOnNewDocument', { source: AWAKE });

  // Heroes are fetched only once one is let in, so the start is taken before that: else the store has those from the middle of the world.
  const pose = `void engine2.pose(${JSON.stringify([0, ...way.cell, -BEFORE * way.d[0], 120, -BEFORE * way.d[1], way.yaw, 0])}); 1`;
  site.line(SOFT ? 10 : 200, 30); await c.goto(`${site.url}?world=world&menu=0&overlay=0${SOFT ? '&pools=tiny&aa=1&w=160&h=90&hiding=0&live=60&hide=3' : ''}`);
  if (!await c.waitFor(`!!window.engine2?.canFly?.() || ${STUCK}`, SOFT ? 300_000 : 40_000)) throw new Error('nobody can fly in time');
  if (await ev(STUCK)) throw new Error(`the page gave up: ${await ev(WHY)}`);
  site.line(SOFT ? 10 : 40, 30); await ev(pose); await sleep(300);
  if (!await c.waitFor('engine2.canFly() && (window.loadingScreen?.begin() ?? true)', SOFT ? 300_000 : 20_000)) throw new Error('nobody can fly at the start');
  await ev(pose); await sleep(800 + (SOFT ? 15_000 : 4000)); site.line(MBIT, 30); await sleep(200);

  const start = Date.now(), looks: Look[] = [], shots: string[] = [], gone = (x: Look) => (x[1] - at[0]) * way.d[0] + (x[2] - at[1]) * way.d[1], last = BEFORE + 1.5 * CELL + EDGE;
  await key(true); if (!SOFT) await ev("void document.querySelector('canvas').dispatchEvent(new WheelEvent('wheel', { deltaY: 260, bubbles: true, cancelable: true }))");
  for (let end = start + (SOFT ? 400_000 : 27_000), over = false; Date.now() < end; await sleep(60)) {
    const look = await ev<Look>(LOOK), m = gone(look); looks.push(look);
    if (shots.length < 2 && m >= SHOTS[shots.length]!) {
      writeFileSync(join(OUT, `way-${3 * PART + k}-${'ab'[shots.length]}-${page}.png`), await c.screenshot());
      shots.push(`at ${m.toFixed(0)} m, wrong near by ${look[4].toFixed(1)} px`);
    }
    if (looks.length > (SOFT ? 60 : 30) && m < 5) throw new Error(`it doesn't fly, ${m.toFixed(1)} m`);
    if (!over && m > last) { over = true; end = Date.now() + 5000; }
  }
  await key(false);

  const files = await noted<[string, number, number]>('__heroes', 1), told = await noted<[number, boolean]>('__body', 0), end = looks.at(-1)!, first = looks[0]!, o = sums[page], errors = await ev<number>('engine2.results(true).gpu_errors ?? 0');
  if (errors) { bad++; console.log(`errors of the card: ${errors}`); }
  const land = (from: number, to: number) => site.asked.filter((a) => a.name.endsWith('.wshard') && a.at >= from && a.at < to).reduce((s, a) => s + a.sent, 0) / 1e6, sent = land(start, end[0]);
  o.near.push(...looks.map((x) => x[4])); o.seen.push(...looks.map((x) => x[5])); o.land += sent;
  const waits: string[] = [], sec = (t: number) => ((t - first[0]) / 1000).toFixed(1);
  for (const [i, [t, on]] of told.entries()) if (on && t >= start - 100) waits.push(`${sec(t)} to ${told[i + 1] ? sec(told[i + 1]![0]) : 'the end'}`);
  console.log(`${now()} ${page.padEnd(7)} from ${world.name(way.cell)}: ${(gone(end) / (end[0] - first[0]) * 1000).toFixed(0)} m/s; land ${land(opened, start).toFixed(0)} MB before and ${sent.toFixed(1)} MB in flight; wrong near by ${mean(looks.map((x) => x[4])).toFixed(2)} px on average, ${Math.max(...looks.map((x) => x[4])).toFixed(1)} at most; load ${load()}`);
  console.log(`   land was asked to wait ${waits.length} times${waits.length ? `, seconds of the flight: ${waits.join(', ')}` : ''}; pictures ${shots.join(', ')}`);
  for (const [i, cell] of way.to.entries()) {
    const who = hero(cell), when = looks.find((x) => gone(x) > BEFORE + (i + .5) * CELL + EDGE)?.[0], mine = files.filter((f) => f[0] === who), file = mine.find((f) => f[2] - f[1] > 300) ?? mine.find((f) => f[1] >= start);
    if (!when) { console.log(`   ${world.name(cell)}: NOT REACHED`); bad++; continue; }
    if (mine.some((f) => f[1] < start)) { console.log(`   ${world.name(cell)}, ${who}: DOESN'T COUNT, asked for before the flight`); bad++; continue; }
    const s = (t: number) => ((t - when) / 1000).toFixed(1), here = file?.[2], late = here ? Math.max(0, (here + 80 - when) / 1000) : (end[0] - when) / 1000; o.late.push(late);
    console.log(`   ${world.name(cell)}, ${who}: ${late > 0 ? `LATE ${late.toFixed(1)} s${here ? '' : ' OR MORE, it never came'}` : 'in time'}${file ? `; asked for at ${s(file[1])} s from the change${here ? `, took ${((here - file[1]) / 1000).toFixed(1)} s` : ''}` : ''}`);
  }
  if (sent < LEAST_MB) throw new Error(`only ${sent.toFixed(1)} MB of land came in the flight, so nothing competed with the hero`);
  await c.close(); chrome = null;
}

function say(): void {
  for (const [page, o] of Object.entries(sums)) if (o.near.length) console.log(`SUM ${page} at ${MBIT} Mbit/s: ${o.late.length} edges, ${o.late.filter((x) => x > 1).length} later than 1 s, all ${o.late.map((x) => x.toFixed(1)).join(' ')}; wrong near by ${mean(o.near).toFixed(2)} px on average, more than ${WRONG_PX} px in ${share(o.near).toFixed(1)} % of looks near by and ${share(o.seen).toFixed(1)} % anywhere; land ${o.land.toFixed(1)} MB`);
}

try {
  const plan: [Page, number][] = SOFT ? [['with', 0]] : [['with', 0], ['without', 0], ['without', 1], ['with', 1], ['with', 2], ['without', 2]];
  for (const [page, k] of plan) {
    if (!SOFT && spent() > 245) { bad++; console.log(`NOT FLOWN, no time left: ${page}, way ${k}`); continue; }
    const way = ways[3 * PART + k]; if (!way) throw new Error('this world has too few such ways');
    await fly(page, way, k);
  }
} catch (e) { bad++; console.log(`broke off: ${String(e).slice(0, 300)}`); }
say(); console.log(`${now()} over after ${spent().toFixed(0)} s, load ${load()}`);
await (chrome as Chrome | null)?.close(); for (const s of Object.values(sites)) s.close();
process.exit(bad ? 1 : 0);
