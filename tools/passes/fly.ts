// Is anything late when the world is drawn in two passes (`passes=2`)? Flies ways picture by picture, and draws each place three times from
// the same clock and the same loaded world: whole with nothing hidden, in two passes, and whole again. The first pass then knows only the names of the
// place before. What differs from both whole ones, where those agree, is a fault. While things still load the whole ones differ
// themselves: such a place isn't judged, only counted.
//
//   node tools/passes/fly.ts <built page> <world's files> <out folder> way,way
//
// A way is one of WAYS or the name of a file in tools/flight/scenarios, with `:from-to` in seconds if not all of it: by-hand:10-20.
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { encodePng, type Picture } from '../flight/src/picture.ts';
import { Page, poseAt } from '../flight/src/popfly.ts';
import { Steps, takeTurn } from '../flight/src/steps.ts';

const [page, world, out, ways] = process.argv.slice(2);
if (!page || !world || !out || !ways) { console.error('Usage: fly.ts <built page> <world\'s files> <out folder> way,way'); process.exit(2); }
const FPS = 30, LIMIT = Number(process.env.LIMIT ?? 290), SIZE = process.env.SIZE ?? '1920x1080', TURN = 2 * Math.PI;
type Way = { seconds: number; at: (t: number) => number[] };
const straight = (p: number[], seconds: number, metres: number): Way => ({ seconds, at: (t) => [0, p[0]!, p[1]!, p[2]! - Math.sin(p[5]!) * metres * t / seconds, p[3]!, p[4]! - Math.cos(p[5]!) * metres * t / seconds, p[5]!, p[6]!] });
const round = (p: number[], seconds: number): Way => ({ seconds, at: (t) => [0, ...p.slice(0, 5), p[5]! + TURN * t / seconds, p[6]!] });
const wood = [0, -1, 150, 50, 150, .785, -.15], street = [-1, 1, -21, 3.4, -196, 3.088, .011], crates = [-1, -1, -10, 3, 1.5, 1.541, .08];
const WAYS: Record<string, Way> = {
  'wood-fly': straight(wood, 3, 120), 'wood-turn': round(wood, 1.5), 'street-fly': straight(street, 3, 60), 'street-turn': round(street, 1.5), 'crates-turn': round(crates, 1.5),
};
const wayOf = (text: string): Way => {
  const [name, part] = text.split(':') as [string, string?], own = WAYS[name];
  if (own) return own;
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
const view = await Page.open(`${at}/?menu=0&world=world&passes=2`, SIZE, new Steps());
const WHOLE = '{ still: true, showHidden: true }', TWO = '{ still: true }';
let bad = 0;
try {
  const draw = async (pose: number[], mode: string, ms: number) => { await view.steps.deliver(() => view.chrome.evaluate(`void ${view.call(mode)}`)); await view.steps.pose(pose); return (await view.steps.step(ms, true)) as Picture; };
  for (const name of ways.split(',')) {
    const way = wayOf(name), frames = Math.round(way.seconds * FPS), first = way.at(0), file = name.replace(/[:.]/g, '_');
    view.scenario = { name, about: '', laps: 1, lapSeconds: 1, loop: false, poses: [first, [1, ...first.slice(1)]] as never };
    view.moving = true; await view.steps.release(); await view.mode(TWO); await view.settle(0);
    let faults = 0, restless = 0, unjudged = 0, worst = { n: -1, late: 0, block: 0, pictures: [] as Picture[] };
    const counts: number[][] = [];
    for (let n = 0; n <= frames; n++) {
      const pose = way.at(n / FPS), a = await draw(pose, WHOLE, n ? 1000 / FPS : 0), two = await draw(pose, TWO, 0), b = await draw(pose, WHOLE, 0);
      const { width: w, height: h } = a, blocks = new Uint16Array((w >> 4) * (h >> 4) + (w >> 4) + 1); let late = 0, noise = 0;
      const off = (p: Picture, q: Picture, i: number) => Math.max(Math.abs(p.rgba[i]! - q.rgba[i]!), Math.abs(p.rgba[i + 1]! - q.rgba[i + 1]!), Math.abs(p.rgba[i + 2]! - q.rgba[i + 2]!));
      for (let i = 0, k = 0; i < a.rgba.length; i += 4, k++) {
        if (off(a, b, i) > 8) { noise++; continue; }
        if (off(a, two, i) > 24) { late++; const x = (k % w) >> 4, y = (k / w | 0) >> 4; if (x < w >> 4 && y < h >> 4) blocks[y * (w >> 4) + x]!++; }
      }
      const block = blocks.reduce((m, v) => Math.max(m, v), 0);
      counts.push([late, noise, block]);
      if (noise > w * h / 100) { unjudged++; continue; }
      if (block >= 32) faults++;
      restless = Math.max(restless, noise);
      if (block > worst.block || worst.n < 0) worst = { n, late, block, pictures: [a, two, b] };
    }
    for (const [i, p] of worst.pictures.entries()) writeFileSync(join(out, `${file}-${['whole', 'two', 'whole-again'][i]}.png`), encodePng(p as never));
    writeFileSync(join(out, `${file}.json`), JSON.stringify(counts));
    // What each way of drawing gives the card, so that nobody compares one with itself.
    const last = way.at(way.seconds), drawn: string[] = [];
    for (const mode of [TWO, WHOLE]) { for (let n = 0; n < 12; n++) { await draw(last, mode, 1000 / FPS); await sleep(30); } const s = (await view.stream()) as any; drawn.push(`${s.clusters_seen} clusters, hiders ${s.hiders}`); }
    const said = await view.chrome.evaluate<string>("document.body.innerText.match(/A new version of the world|no longer gives|can't be read/)?.[0] ?? ''");
    if (said) throw new Error(`the page has no whole world: ${said}`);
    console.log(`WAY ${name}: ${frames + 1} places, ${faults} with a fault, ${unjudged} not judged; worst ${worst.n}: ${worst.late} pixels, ${worst.block} of 256 in one block; restless without us at most ${restless}; in two passes ${drawn[0]}; whole ${drawn[1]}; ${seconds()} s`);
    if (faults || unjudged > frames / 10) bad = 1;
  }
  const r = await view.chrome.evaluate<{ error: string; gpu_errors: number; device_losses: number }>('(({ error, gpu_errors, device_losses }) => ({ error, gpu_errors, device_losses }))(engine2.results(true))');
  if (r.error || r.gpu_errors || r.device_losses) { bad = 1; console.log('the page is not well:', JSON.stringify(r)); }
} catch (e) { bad = 1; console.log('BROKE OFF', String(e).slice(0, 600)); } finally { await view.close(); }
console.log(`${bad ? 'NOT RIGHT' : 'right'} after ${seconds()} s at the card`);
process.exit(bad);
