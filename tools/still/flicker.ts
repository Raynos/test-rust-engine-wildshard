// Does a smaller picture flicker? Walks and turns slowly from one place, the same path frame by frame at each size with the clock standing still,
// and says how much a dot changes from one frame to the next beyond what it changes in the picture of full size.
//
//   SIZES=1,0.7,0.55 FILM=0.7,0.55 node tools/still/flicker.ts <built page> <world's files> <out folder> "[0,x,y,z,...]"
//
// The first size is what the others are held against. FILM: two sizes side by side, dot for dot, as an mp4.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { plain } from '../pages/plain.ts';
import { Page } from '../flight/src/popfly.ts';
import { Steps } from '../flight/src/steps.ts';

const [page, world, out, text] = process.argv.slice(2);
if (!page || !world || !out || !text) { console.error('Usage: flicker.ts <built page> <world\'s files> <out folder> "[pose]"'); process.exit(2); }
const FPS = 30, SECONDS = Number(process.env.LASTS ?? 3), N = Math.round(FPS * SECONDS), LIMIT = Number(process.env.LIMIT ?? 285), start = JSON.parse(text) as number[], began = Date.now(), said = () => `${((Date.now() - began) / 1000).toFixed(0)} s`;
const sizes = (process.env.SIZES ?? '1,0.7,0.55').split(',').map(Number), film = (process.env.FILM ?? '').split(',').filter(Boolean).map(Number);
/** What is judged, and what the film shows: x, y, width and height in dots of the whole picture. */
const [X, Y, W, H] = (process.env.PART ?? '1400,60,2000,1100').split(',').map(Number) as [number, number, number, number], [FX, FY, FW, FH] = (process.env.SHOWS ?? '1650,180,1200,900').split(',').map(Number) as [number, number, number, number];
// A walk of 0.7 m a second straight on, and then a turn of 8 degrees a second from where it ends.
const [, , , x, y, z, yaw, pitch] = start as [number, number, number, number, number, number, number, number], far = 0.7 * SECONDS, on = (m: number, by: number) => [0, ...start.slice(1, 3), x - Math.sin(yaw) * m, y, z - Math.cos(yaw) * m, yaw + by, pitch];
const poses = [...Array.from({ length: N }, (_, i) => on((far * i) / N, 0)), ...Array.from({ length: N }, (_, i) => on(far, -((8 * Math.PI) / 180) * (i / FPS)))];

setTimeout(() => { console.log('OVER TIME'); process.exit(1); }, LIMIT * 1000).unref(); mkdirSync(out, { recursive: true });
const own = await plain(page, world);
const view = await Page.open(`${own.url}?menu=0&world=world&ms=0`, process.env.SIZE ?? '3456x2234', new Steps(() => {}));
try {
  const kept: Uint8Array[] = [], told: Record<string, object> = {};
  view.scenario = { name: 'flicker', about: '', laps: 1, lapSeconds: 1, loop: false, poses: [poses[0]!, [1, ...poses[0]!.slice(1)]] as never }; view.moving = true;
  // First to the end of the way, so that every size finds the same things loaded.
  const there = view.scenario, last = poses.at(-1)!; view.scenario = { ...there, poses: [last, [1, ...last.slice(1)]] as never }; await view.settle(0); view.scenario = there;
  for (const [k, size] of sizes.entries()) {
    await view.steps.release(); await view.mode(`{ still: true, size: ${size} }`); await view.settle(0); console.log(said(), `size ${size} at rest`);
    let sum = 0, loud = 0, dots = 0, before: Uint8Array | undefined; const each: number[] = [], parts = [[0, 0], [0, 0]] as [number, number][];
    for (const [n, pose] of poses.entries()) {
      const shot = (ms: number) => view.steps.cut(ms, [X, Y, W, H], film.includes(size) ? [FX, FY, FW, FH] : null); await view.steps.pose(pose); let p = await shot(n ? 1000 / FPS : 0);
      // (a step in which the engine draws nothing leaves the canvas empty for whoever copies it. On a screen the picture before would stay)
      for (let again = 1; again < 5 && p.grey.every((v) => !v); again++) { console.log(said(), `size ${size}, picture ${n}: nothing drawn, step ${again} again`); p = await shot(1); }
      const grey = p.grey;
      if (!n && !k) console.log(said(), `pictures of ${p.width} x ${p.height}`); if (p.width < X + W || p.height < Y + H) throw new Error(`the picture is only ${p.width} x ${p.height}`);
      if (film.includes(size)) writeFileSync(join(out, `${size}-${String(n).padStart(3, '0')}.jpg`), p.film);
      if (!k) kept.push(grey);
      else if (before && n !== N) { const r = kept[n]!, q = kept[n - 1]!; let s = 0, l = 0; for (let o = 0; o < grey.length; o++) { const d = Math.abs(grey[o]! - before[o]! - r[o]! + q[o]!); s += d; if (d > 16) l++; } sum += s; loud += l; dots += grey.length; each.push(+((100 * l) / grey.length).toFixed(2)); const w = parts[n < N ? 0 : 1]!; w[0] += l; w[1] += grey.length; }
      before = grey;
    }
    if (k) { told[size] = { mean: sum / dots, loud: (100 * loud) / dots, each }; console.log(said(), `size ${size}: a dot changes ${(sum / dots).toFixed(2)} of 255 more or less than at full size from frame to frame; ${((100 * loud) / dots).toFixed(2)} % of the dots by more than 16 (walk ${((100 * parts[0]![0]) / parts[0]![1]).toFixed(2)} %, turn ${((100 * parts[1]![0]) / parts[1]![1]).toFixed(2)} %)`); }
    writeFileSync(join(out, 'flicker.json'), JSON.stringify(told));
  }
  if (film.length === 2) {
    const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...film.flatMap((s) => ['-framerate', String(FPS), '-i', join(out, `${s}-%03d.jpg`)]), '-filter_complex', '[0][1]hstack', '-c:v', 'libx264', '-crf', '14', '-pix_fmt', 'yuv420p', join(out, 'film.mp4')], { stdio: 'inherit' }); await new Promise((r) => f.on('close', r)); console.log(said(), 'film written');
  }
} catch (e) { console.log('BROKE OFF', String(e).slice(0, 500)); process.exitCode = 1; } finally { await view.close(); }
process.exit();
