// Films a wood from the side, where trees change to pictures and one picture to the next, and takes views from above.
//
//   node tools/treefilm/film.ts <built page> <world's files> <out folder> [more of the address]
//
// Once as it is and once with '&trees=0', each into a folder of its own; then jumps.py compares the two.
//   film/       200 m to the right at 20 m/s, 30 pictures a second, in the engine's own steps, so the Mac's load doesn't show
//   fast/film/  the same way at 100 m/s
//   above/      15, 30, 60 and 90 degrees down
// AT names another place than Pine Hollow's wood: "cell x,cell z,x,y,z,yaw,pitch". Waits for its turn at the graphics card.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { encodePng } from '../flight/src/picture.ts';
import { Page } from '../flight/src/popfly.ts';
import { Steps, takeTurn } from '../flight/src/steps.ts';

const [page, world, out, more = ''] = process.argv.slice(2);
if (!page || !world || !out) { console.error('Usage: film.ts <built page> <world\'s files> <out folder> [more of the address]'); process.exit(2); }
const W = 1920, H = 1080, FPS = 30, WAY = 200;
const [i, k, x, y, z, yaw, pitch] = (process.env.AT ?? '0,-1,150,50,150,0.785,-0.15').split(',').map(Number) as [number, number, number, number, number, number, number];
/** `d` metres to the right of the place. */
const beside = (d: number) => [0, i, k, x + Math.cos(yaw) * d, y, z - Math.sin(yaw) * d, yaw, pitch];
const ABOVE: [string, number[]][] = [['15', [0, i, k, 150, 110, 150, 0.785, -0.262]], ['30', [0, i, k, 150, 170, 150, 0.785, -0.524]], ['60', [0, i, k, 100, 300, 100, 0.785, -1.047]], ['90', [0, i, k, 0, 330, 0, 0.785, -1.55]]];

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.webp': 'image/webp' };
const server = createServer((ask, answer) => {
  const path = normalize(decodeURIComponent(new URL(ask.url!, 'http://x').pathname)), file = path.startsWith('/data/') ? join(world, path.slice(6)) : join(page, path === '/' ? 'index.html' : path);
  const head = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp', 'Accept-Ranges': 'bytes', 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' };
  if (!existsSync(file) || statSync(file).isDirectory()) return void answer.writeHead(404, head).end();
  const all = readFileSync(file), part = /^bytes=(\d+)-(\d*)$/.exec(ask.headers.range ?? '');
  if (!part) return void answer.writeHead(200, { ...head, 'Content-Length': all.length }).end(all);
  const from = Number(part[1]), to = Math.min(part[2] ? Number(part[2]) : all.length - 1, all.length - 1);
  if (from >= all.length) return void answer.writeHead(416, { ...head, 'Content-Range': `bytes */${all.length}` }).end();
  answer.writeHead(206, { ...head, 'Content-Length': to - from + 1, 'Content-Range': `bytes ${from}-${to}/${all.length}` }).end(all.subarray(from, to + 1));
});
await new Promise<void>((up) => server.listen(0, '127.0.0.1', up));

for (let said = ''; ;) {
  const before = takeTurn(join(import.meta.dirname, '../../out/flight/running'));
  if (!before) break;
  if (before.other !== said) console.log(`waiting for the graphics card: ${(said = before.other).slice(0, 100)}`);
  await sleep(1000);
}
const began = Date.now(), seconds = () => ((Date.now() - began) / 1000).toFixed(0);
setTimeout(() => { console.log('over eight minutes: it stops'); process.exit(1); }, 480_000).unref();
const view = await Page.open(`http://127.0.0.1:${(server.address() as AddressInfo).port}/?menu=0&world=world&hero=spirit${more}`, `${W}x${H}`, new Steps());
let bad = 0;
try {
  const go = async (to: number[]) => {
    view.scenario = { name: 'treefilm', about: '', laps: 1, lapSeconds: 1, loop: false, poses: [to, [1, ...to.slice(1)]] as never };
    view.moving = true; await view.steps.release(); await view.mode('{}'); await view.settle(0);
    // The pictures of trees come after the first view and take two seconds to fade in.
    for (let n = 0; n < 140; n++) { await view.steps.pose(to as never); await view.steps.step(1000 / FPS); if (n === 20) await sleep(4000); }
  };
  for (const [folder, speed] of [['film', 20], [join('fast', 'film'), 100]] as const) {
    mkdirSync(join(out, folder), { recursive: true });
    await go(beside(-WAY / 2));
    const last = Math.round(WAY / speed * FPS);
    for (let n = 0; n <= last; n++) {
      await view.steps.pose(beside(WAY * (n / last - 0.5)) as never);
      writeFileSync(join(out, folder, `${String(n).padStart(4, '0')}.png`), encodePng((await view.steps.step(1000 / FPS, true)) as never));
    }
    console.log(`${folder}: ${last + 1} pictures, ${seconds()} s`);
  }
  mkdirSync(join(out, 'above'), { recursive: true });
  for (const [name, at] of ABOVE) {
    await go(at);
    writeFileSync(join(out, 'above', `${name}.png`), encodePng((await view.steps.step(1000 / FPS, true)) as never));
  }
  const r = await view.chrome.evaluate<{ error: string; gpu_errors: number; device_losses: number }>('(({ error, gpu_errors, device_losses }) => ({ error, gpu_errors, device_losses }))(engine2.results(true))');
  if (r.error || r.gpu_errors || r.device_losses) { bad = 1; console.log('the page is not well:', JSON.stringify(r)); }
} catch (e) { bad = 1; console.log(String(e).slice(0, 600)); } finally { await view.close(); server.close(); }
console.log(`${bad ? 'BROKE OFF' : 'done'} after ${seconds()} s at the card`);
process.exit(bad);
