// Is anything late when the world is drawn in two passes (`passes=2`)? Flies ways picture by picture, and draws each place three times from
// the same clock and the same loaded world: whole with nothing hidden, in two passes, and whole again. The first pass then knows only the names of the
// place before. What differs from both whole ones, where those agree, is a fault. While things still load the whole ones differ
// themselves: such a place isn't judged, only counted.
//
//   node tools/passes/fly.ts <built page> <world's files> <out folder> way,way
//
// SPOTS=file.json: { "a-zone": [[x, y, z, turn, tilt], ...] }, places with people, water and lamps in view. Then `spots-a-zone` is a way that stands at
// each of them, says how many people are there, keeps a small picture of each, and calls 12 dots in a block a fault.
//
// Q='&crowd=150&riders=30': with other players, made up, round the place where a page begins.
//
// A way is one of WAYS or the name of a file in tools/flight/scenarios, with `:from-to` in seconds if not all of it: by-hand:10-20.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { encodePng, type Picture } from '../flight/src/picture.ts';
import { Page, poseAt } from '../flight/src/popfly.ts';
import { Steps, takeTurn } from '../flight/src/steps.ts';
import { lying } from '../pages/names.ts';
import { cellOf, poseOf } from '../world/src/stands.ts';

const [page, world, out, ways] = process.argv.slice(2);
if (!page || !world || !out || !ways) { console.error('Usage: fly.ts <built page> <world\'s files> <out folder> way,way'); process.exit(2); }
const FPS = 30, LIMIT = Number(process.env.LIMIT ?? 290), SIZE = process.env.SIZE ?? '1920x1080', TURN = 2 * Math.PI;
/** `settles`: every place is far from the one before, and waits until all of it is loaded. `free`: nobody moves the camera, it stands behind one's own hero. */
type Way = { seconds: number; at: (t: number) => number[]; settles?: boolean; free?: boolean };
const straight = (p: number[], seconds: number, metres: number): Way => ({ seconds, at: (t) => [0, p[0]!, p[1]!, p[2]! - Math.sin(p[5]!) * metres * t / seconds, p[3]!, p[4]! - Math.cos(p[5]!) * metres * t / seconds, p[5]!, p[6]!] });
const round = (p: number[], seconds: number): Way => ({ seconds, at: (t) => [0, ...p.slice(0, 5), p[5]! + TURN * t / seconds, p[6]!] });
// Where a zone's own stands.json says, in the world that is loaded.
const file = readFileSync(lying(world, 'world.wsworld')), of = (name: string) => poseOf(name, file).slice(1);
// From zone to zone, there and back: the first pass has nothing but the names of a zone that is out of sight.
const jumps = (names: string[]): Way => { const all = names.map((n) => [0, ...of(n)]); return { seconds: (all.length - 1) / FPS, at: (t) => all[Math.min(Math.round(t * FPS), all.length - 1)]!, settles: true }; };
const WAYS: Record<string, () => Way> = {
  // With Q='&walk=1', three times some seconds apart.
  'on-foot': () => ({ seconds: 2 / FPS, at: () => [0, 0, 0, 0, 0, 0, 0, 0], settles: true, free: true }),
  // One's own hero swims, with Q='&hero=rook': FOOT is a zone, and the five numbers of a view in it, over water.
  'in-water': () => { const [slug, ...v] = process.env.FOOT!.split(','); return { seconds: 2 / FPS, at: () => [0, ...cellOf(file, slug!), ...v.map(Number)], settles: true, free: true }; },
  'jump': () => jumps(['brasscap-far', 'pine-hollow-wood', 'nine-dragon-v2-market']),
  'jumps': () => jumps(['brasscap-far', 'pine-hollow-wood', 'nine-dragon-v2-market', 'pine-hollow-wood', 'cratefall-far', 'driftwood-far', 'nine-dragon-v2-market', 'brasscap-far', 'pine-hollow-wood']),
  'wood-fly': () => straight(of('pine-hollow-wood'), 3, 120), 'wood-turn': () => round(of('pine-hollow-wood'), 1.5), 'street-fly': () => straight(of('brasscap-far'), 3, 60), 'street-turn': () => round(of('brasscap-far'), 1.5),
  'crates-turn': () => round(of('cratefall-far'), 1.5), 'market-fly': () => straight(of('nine-dragon-v2-market'), 3, 40), 'market-turn': () => round(of('nine-dragon-v2-market'), 1.5),
};
const SPOTS = JSON.parse(process.env.SPOTS ? readFileSync(process.env.SPOTS, 'utf8') : '{}') as Record<string, number[][]>;
const wayOf = (text: string): Way => {
  if (text.startsWith('spots-')) {
    const slug = text.slice(6), cell = cellOf(file, slug), all = SPOTS[slug]!.map((v) => [0, ...cell, ...v]);
    return { seconds: (all.length - 1) / FPS, at: (t) => all[Math.min(Math.round(t * FPS), all.length - 1)]!, settles: true };
  }
  const [name, part] = text.split(':') as [string, string?], own = WAYS[name];
  if (own) { const w = own(), [a, b] = (part ?? `0-${w.seconds}`).split('-').map(Number) as [number, number]; return { ...w, seconds: b - a, at: (t) => w.at(a + t) }; }
  const s = JSON.parse(readFileSync(join(import.meta.dirname, '../flight/scenarios', `${name}.json`), 'utf8')), [from, to] = (part ?? `0-${s.lapSeconds}`).split('-').map(Number) as [number, number];
  return { seconds: to - from, at: (t) => poseAt(s, from + t) as number[] };
};

for (let said = ''; ;) {
  const before = takeTurn(process.env.RUNNING ?? join(import.meta.dirname, '../../out/flight/running'), undefined, 'picture');
  if (!before) break;
  if (before.other !== said) console.log(`waiting for the graphics card: ${(said = before.other).slice(0, 100)}`);
  await sleep(1000);
}
const began = Date.now(), seconds = () => ((Date.now() - began) / 1000).toFixed(0);
setTimeout(() => { console.log('OVER TIME'); process.exit(1); }, LIMIT * 1000).unref();
mkdirSync(out, { recursive: true });
const server = spawn(process.env.SERVER!, ['--port', '0', '--dir', page, '--data', world], { stdio: ['ignore', 'pipe', 'inherit'] });
process.on('exit', () => server.kill('SIGKILL'));
const at = (await new Promise<string>((up) => server.stdout.once('data', (d) => up(String(d).split('\n')[0]!.trim())))).replace(/\/$/, '');
const view = await Page.open(`${at}/?menu=0&world=world&passes=${process.env.PASSES ?? 2}${process.env.Q ?? ''}`, SIZE, new Steps());
const WHOLE = '{ still: true, showHidden: true }', TWO = '{ still: true }', TODAY = '{ still: true, passes: 0 }';
let bad = 0, free = false;
/** All is loaded, and the clock is held. A free way with a place begins on foot there. */
let landed = false;
const settle = async (to: number[]) => {
  if (!free) return view.settle(0);
  await view.steps.release();
  if (!landed && to.some((v) => v)) {
    await view.chrome.evaluate(`void engine2.pose(${JSON.stringify(to)})`); await sleep(20_000);
    for (let i = 0; i < 10 && (await view.chrome.evaluate('engine2.progress().way')) !== 2; i++) {
      for (const type of ['keydown', 'keyup']) await view.chrome.evaluate(`void document.body.dispatchEvent(new KeyboardEvent('${type}', { code: 'KeyF', bubbles: true, cancelable: true }))`);
      await sleep(500);
    }
    landed = true;
  }
  await sleep(20_000); console.log(`  on foot: ${(await view.chrome.evaluate('engine2.progress().way')) === 2}`); await view.steps.hold();
};
try {
  const draw = async (pose: number[], mode: string, ms: number) => { await view.steps.deliver(() => view.chrome.evaluate(`void ${view.call(mode)}`)); if (!free) await view.steps.pose(pose); return (await view.steps.step(ms, true)) as Picture; };
  for (const name of ways.split(',')) {
    const way = wayOf(name); free = !!way.free;
    const frames = Math.round(way.seconds * FPS), first = way.at(0), file = name.replace(/[:.]/g, '_');
    view.scenario = { name, about: '', laps: 1, lapSeconds: 1, loop: false, poses: [first, [1, ...first.slice(1)]] as never };
    view.moving = true; await view.steps.release(); await view.mode(TWO); await settle(first);
    let short = 0, faults = 0, restless = 0, unjudged = 0, worst = { n: -1, late: 0, block: 0, pictures: [] as Picture[] };
    const counts: number[][] = [];
    for (let n = 0; n <= frames; n++) {
      if (way.settles && n) {
        // Whole, or the names of the new place would be known before it is drawn in two passes.
        view.scenario = { ...view.scenario, poses: [way.at(n / FPS), [1, ...way.at(n / FPS).slice(1)]] as never };
        await view.steps.release(); await view.mode(WHOLE); await settle(way.at(n / FPS));
      }
      const pose = way.at(n / FPS), empty = (p: Picture) => { for (let i = 0; i < p.rgba.length; i += 4004) if (p.rgba[i]! + p.rgba[i + 1]! + p.rgba[i + 2]! > 0) return false; return true; };
      let a = await draw(pose, WHOLE, n ? 1000 / FPS : 0), two = await draw(pose, TWO, 0), b = await draw(pose, WHOLE, 0);
      // In a step in which the engine draws nothing the canvas is empty for whoever copies it. On a screen the picture before would stay.
      for (let k = 0; k < 3 && [a, two, b].some(empty); k++) { console.log(`  place ${n}: empty: ${[a, two, b].map(empty)}`); a = await draw(pose, WHOLE, 0); two = await draw(pose, TWO, 0); b = await draw(pose, WHOLE, 0); }
      const { width: w, height: h } = a, blocks = new Uint16Array((w >> 4) * (h >> 4) + (w >> 4) + 1); let late = 0, noise = 0;
      const off = (p: Picture, q: Picture, i: number) => Math.max(Math.abs(p.rgba[i]! - q.rgba[i]!), Math.abs(p.rgba[i + 1]! - q.rgba[i + 1]!), Math.abs(p.rgba[i + 2]! - q.rgba[i + 2]!));
      for (let i = 0, k = 0; i < a.rgba.length; i += 4, k++) {
        if (off(a, b, i) > 8) { noise++; continue; }
        if (off(a, two, i) > 24) { late++; const x = (k % w) >> 4, y = (k / w | 0) >> 4; if (x < w >> 4 && y < h >> 4) blocks[y * (w >> 4) + x]!++; }
      }
      const block = blocks.reduce((m, v) => Math.max(m, v), 0);
      counts.push([late, noise, block]);
      const least = name.startsWith('spots-') || free ? 12 : 32;
      if (least < 32) {
        const [sw, sh] = [w >> 1, h >> 1], small = new Uint8Array(sw * sh * 4);
        for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const i = (y * 2 * w + x * 2) * 4; small.set(two.rgba.subarray(i, i + 4), (y * sw + x) * 4); }
        writeFileSync(join(out, `${file}-at-${n}.png`), encodePng({ width: sw, height: sh, rgba: small } as never));
        const s = (await view.stream()) as any;
        console.log(`  ${name} ${n}: ${late} pixels off, ${block} in a block, ${noise} restless, ${s.bodies} people drawn`);
      }
      if (noise > w * h / 100) { unjudged++; continue; }
      if (block >= least) {
        // A picture that finds no room for all leaves out the farthest, and then it is no measure. So does today's hiding, only seldom. What the two passes share with that one is no fault of theirs.
        const crowded = async () => ((await view.stream()) as any).crowded as number, full: number[] = [], pictures: Picture[] = [];
        for (const mode of [WHOLE, TODAY, TWO]) {
          for (let k = 0; k < 8; k++) await draw(pose, mode, 0);
          const before = await crowded();
          for (let k = 0; k < 8; k++) pictures[full.length] = await draw(pose, mode, 0);
          full.push((await crowded()) - before);
        }
        const [, today, again] = pictures as [Picture, Picture, Picture], many = new Uint16Array(blocks.length); let differ = 0;
        for (let i = 0, k = 0; i < again.rgba.length; i += 4, k++) if (off(today, again, i) > 24) { differ++; const x = (k % w) >> 4, y = (k / w | 0) >> 4; if (x < w >> 4 && y < h >> 4) many[y * (w >> 4) + x]!++; }
        const most = many.reduce((m, v) => Math.max(m, v), 0);
        console.log(`  place ${n}: ${late} pixels, ${block} in a block against whole; no room for all: whole ${full[0]}, today's ${full[1]}, two passes ${full[2]} of 8; against today's hiding ${differ} pixels, ${most} in a block`);
        if (most < least) short++; else faults++;
      }
      restless = Math.max(restless, noise);
      if (block > worst.block || worst.n < 0) worst = { n, late, block, pictures: [a, two, b] };
    }
    for (const [i, p] of worst.pictures.entries()) writeFileSync(join(out, `${file}-${['whole', 'two', 'whole-again'][i]}.png`), encodePng(p as never));
    writeFileSync(join(out, `${file}.json`), JSON.stringify(counts));
    // What each way of drawing gives the card, so that nobody compares one with itself.
    // Where the worst was. If the whole picture doesn't find room for all there, it is the coarser one of the two, and no fault is one.
    const last = way.at(Math.max(worst.n, 0) / FPS), drawn: string[] = [];
    for (const mode of [TWO, WHOLE]) {
      let short = 0;
      for (let n = 0; n < 24; n++) { await draw(last, mode, 1000 / FPS); await sleep(30); if (n === 11) short = ((await view.stream()) as any).crowded; }
      const s = (await view.stream()) as any;
      drawn.push(`${s.clusters_seen} clusters, hiders ${s.hiders}, no room for all in ${s.crowded - short} of 12 (from rank ${s.crowded_from})`);
    }
    const said = await view.chrome.evaluate<string>("document.body.innerText.match(/A new version of the world|no longer gives|can't be read/)?.[0] ?? ''");
    if (said) throw new Error(`the page has no whole world: ${said}`);
    console.log(`WAY ${name}: ${frames + 1} places, ${faults} with a fault, ${short} where today's hiding differs from the whole one just so, ${unjudged} not judged; worst ${worst.n}: ${worst.late} pixels, ${worst.block} of 256 in one block; restless without us at most ${restless}; in two passes ${drawn[0]}; whole ${drawn[1]}; ${seconds()} s`);
    if (faults || unjudged > frames / 10) bad = 1;
  }
  const r = await view.chrome.evaluate<{ error: string; gpu_errors: number; device_losses: number }>('(({ error, gpu_errors, device_losses }) => ({ error, gpu_errors, device_losses }))(engine2.results(true))');
  if (r.error || r.gpu_errors || r.device_losses) { bad = 1; console.log('the page is not well:', JSON.stringify(r)); }
} catch (e) { bad = 1; console.log('BROKE OFF', String(e).slice(0, 600)); } finally { await view.close(); }
console.log(`${bad ? 'NOT RIGHT' : 'right'} after ${seconds()} s at the card`);
process.exit(bad);
