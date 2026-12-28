#!/usr/bin/env node
// Flies the honest world headless and writes down how full everything in the page gets. See README.md.
//   node fly.ts <address> --out <folder> [--size 9] [--heavy 2,2] [--only straight-50,dive] [--picture 2992x1504] [--query ms=0]
import { mkdirSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { Chrome, SHARP, sleep } from '../flight/src/chrome.ts';
import { takeTurn } from '../flight/src/steps.ts';
import { MemoryMeter } from '../flight/src/memory.ts';
import { CELL, problems, type Pose, type Scenario } from '../flight/src/scenario.ts';

const STEP = 0.1;
const poseAt = (t: number, x: number, y: number, z: number, yaw: number, pitch: number): Pose => { const cx = Math.round(x / CELL), cz = Math.round(z / CELL), r = (n: number, d = 3): number => +n.toFixed(d); return [r(t), cx, cz, r(x - cx * CELL), r(y), r(z - cz * CELL), r(yaw, 5), r(pitch, 5)]; };
/** Along straight lines from point to point, looking ahead; a turn takes a second and a half on the spot. */
export function through(name: string, about: string, points: readonly (readonly [number, number, number])[], speed: (height: number) => number, look?: number): Scenario {
  const poses: Pose[] = []; let t = 0, [x, y, z] = points[0], yaw = 0, pitch = 0, first = true;
  for (const [a, b, c] of points.slice(1)) {
    const dx = a - x, dy = b - y, dz = c - z, flat = Math.hypot(dx, dz), wantYaw = flat > 1 ? Math.atan2(-dx, -dz) : yaw, wantPitch = look ?? Math.max(-1.45, Math.min(0.6, Math.atan2(dy, flat)));
    if (first) { yaw = wantYaw; pitch = wantPitch; first = false; poses.push(poseAt(t, x, y, z, yaw, pitch)); }
    else { const by = Math.atan2(Math.sin(wantYaw - yaw), Math.cos(wantYaw - yaw)), from = yaw, up = pitch; for (let i = 1; i <= 15; i++) { yaw = from + (by * i) / 15; pitch = up + ((wantPitch - up) * i) / 15; t += STEP; poses.push(poseAt(t, x, y, z, yaw, pitch)); } }
    for (;;) { const ex = a - x, ey = b - y, ez = c - z, left = Math.hypot(ex, ey, ez); if (left < 1e-6) break; const go = Math.min(left, speed(y) * STEP); x += (ex / left) * go; y += (ey / left) * go; z += (ez / left) * go; t += STEP; poses.push(poseAt(t, x, y, z, yaw, pitch)); }
  }
  for (let i = 0; i < 40; i++) { t += STEP; poses.push(poseAt(t, x, y, z, yaw, pitch)); } // four seconds at rest, to see what is still missing
  const s: Scenario = { name, about, laps: 1, lapSeconds: poses.at(-1)![0], loop: false, poses }, bad = problems(s); if (bad.length) throw new Error(`${name}: ${bad.join('; ')}`); return s;
}

/** The flights over a world of `size` cells each way, with the heaviest zones round cell `heavy`. */
export function flights(size: number, heavy: readonly [number, number] | null): Scenario[] {
  const edge = Math.min(4, (size - 1) / 2) * CELL, far = Math.min(13, (size - 1) / 2) * CELL, out: Scenario[] = [];
  out.push(through('straight-50', 'Along a row of zones, 60 m up, at 50 m/s.', [[-edge / 2, 60, 40], [edge / 2, 60, 40]], () => 50));
  out.push(through('straight-200', 'Along a row of zones, 60 m up, at 200 m/s.', [[-far, 60, 40], [far, 60, 40]], () => 200));
  out.push(through('straight-500', 'Along a row of zones, 60 m up, at 500 m/s.', [[-far, 60, 40], [far, 60, 40]], () => 500));
  out.push(through('turns-500', 'Along a row and back over the next at 500 m/s, with two sharp turns on the spot.', [[-far, 60, 40], [far, 60, 40], [far, 60, -CELL + 40], [-far, 60, -CELL + 40]], () => 500));
  out.push(through('dive-8km', 'From 8 km straight down to where four zones meet, then along the road.', [[CELL / 2, 8000, CELL / 2], [CELL / 2 + 5, 4, CELL / 2 + 5], [CELL / 2 + 5, 4, -CELL * 1.4]], (h) => Math.max(100, Math.min(2000, 0.3 * h))));
  if (heavy) { const [x, z] = heavy.map((v) => v * CELL), h = CELL / 2; out.push(through('nine-heavy', 'Low through the block of the nine heaviest zones: the four crossings in it, then its middle.', [[x - h * 2.4, 40, z - h], [x - h, 25, z - h], [x + h, 25, z - h], [x + h, 25, z + h], [x - h, 25, z + h], [x, 60, z]], () => 80)); }
  return out;
}

const HOW = `(() => { const rows = window.__fly = []; let on = true, last = -1e9; window.__flyStop = () => { on = false; }; const look = () => { if (!on) return; const t = performance.now(); if (t - last >= 90) { last = t; const r = engine2.results(true); rows.push({ t, stream: r.stream, compile: { queued: r.compile.queued, compiling: r.compile.compiling, ready: r.compile.ready, late: r.compile.late_ever, evicted: r.compile.evicted_ever, refused: r.compile.refused_ever, failed: r.compile.failed_ever, started: r.compile.started_ever }, wasm: r.memory.wasm_bytes }); } requestAnimationFrame(look); }; look(); })()`;
type Row = { t: number; stream: Record<string, unknown>; compile: Record<string, number>; wasm: number };
/** Every number in a row under a name of its own: stream.full.pages. */
function flat(o: Record<string, unknown>, before = ''): Record<string, number> { const out: Record<string, number> = {}; for (const [k, v] of Object.entries(o)) { if (typeof v === 'number') out[before + k] = v; else if (v && typeof v === 'object') Object.assign(out, flat(v as Record<string, unknown>, `${before}${k}.`)); } return out; }

const { values: v, positionals: [address] } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' }, size: { type: 'string' }, heavy: { type: 'string' }, only: { type: 'string' }, picture: { type: 'string' }, query: { type: 'string' }, wait: { type: 'string' }, shots: { type: 'boolean' } } });

async function main(): Promise<void> {
  if (!address || !v.out) { console.log('node fly.ts <address> --out <folder> [--size 9] [--heavy 2,2] [--only a,b] [--picture 2992x1504] [--query ms=0] [--shots] [--wait s]'); process.exitCode = 1; return; }
  const out = resolve(v.out), [width, height] = (v.picture ?? '2992x1504').split('x').map(Number), heavy = v.heavy?.split(',').map(Number) as [number, number] | undefined; mkdirSync(out, { recursive: true });
  const list = flights(Number(v.size ?? 9), heavy ?? null).filter((s) => !v.only || v.only.split(',').includes(s.name)), url = `${address}&overlay=0${v.query ? `&${v.query}` : ''}`, wait = Number(v.wait ?? 600) * 1000;
  // One browser at a time on the card: the same place that tools/flight takes.
  const turn = resolve(import.meta.dirname, '../../out/flight/running'), until = Date.now() + 60_000; let other = takeTurn(turn, undefined, 'timing');
  while (other && Date.now() < until) { await sleep(500); other = takeTurn(turn, undefined, 'timing'); }
  if (other) { console.log(`the card is taken: ${other.other}`); process.exitCode = 75; return; }
  const chrome = await Chrome.start({ headed: false, width: width / 2, height: height / 2, flags: ['--force-color-profile=srgb', SHARP] });
  // What macOS charges each process for, graphics memory included, in MB.
  const meter = new MemoryMeter(chrome), memory = async (): Promise<Record<string, number | null>> => { try { if (!meter.gpuPid) await meter.attach(); const m = await meter.sample(0, 0, null), mb = (n: number | null): number | null => (n === null ? null : n / 1e6); return { gpu: mb(m.gpu), page: mb(m.renderer), jsHeap: mb(m.jsHeap) }; } catch (e) { console.log(`  memory wasn't read: ${(e as Error).message}`); return {}; } };
  try {
    await chrome.exactSize(width, height); const t0 = Date.now(); await chrome.goto(url); if (!await chrome.waitFor('!!window.engine2', 30_000)) throw new Error('the page has no window.engine2');
    const ready = await chrome.evaluate<string>(`Promise.race([engine2.ready.then(() => "ready", (e) => "refused: " + (e?.message ?? e)), new Promise((r) => setTimeout(r, ${wait}, "never ready"))])`, wait + 10_000), opened = (Date.now() - t0) / 1000;
    const page = await chrome.evaluate<{ warnings: string[]; card: string; error: string; compile: Record<string, number>; memory: Record<string, number> }>('(() => { const r = engine2.results(true); return { warnings: r.warnings, card: r.card, error: r.error, compile: r.compile, memory: r.memory }; })()');
    console.log(`${ready} after ${opened.toFixed(0)} s, load ${loadavg()[0].toFixed(0)}`); for (const w of page.warnings) console.log(`  warning: ${w}`); if (page.error) console.log(`  error: ${page.error}`);
    writeFileSync(join(out, 'page.json'), JSON.stringify({ url, ready, opened, page, console: chrome.console, processes: await memory(), load: loadavg() }, null, 1));
    // A page that never calls itself ready still flies: what it does then is worth knowing.
    if (ready !== 'ready' && ready !== 'never ready') { console.log(chrome.console.slice(0, 10).map((c) => `  ${c.level}: ${c.text}`).join('\n')); process.exitCode = 1; return; }
    for (const s of list) {
      await chrome.evaluate(`engine2.pose(${JSON.stringify([0, ...s.poses[0].slice(1)])})`, wait).catch((e) => console.log(`  going to the start: ${e.message}`)); await sleep(3000);
      await chrome.evaluate('engine2.reset()'); await sleep(2500); const load = loadavg()[0]; await chrome.evaluate(HOW);
      const end = await chrome.evaluate<string>(`engine2.play(${JSON.stringify(s)}).then((r) => JSON.stringify(r), (e) => "broke off: " + (e?.message ?? e))`, (s.lapSeconds + 120) * 1000).catch((e) => `broke off: ${e.message}`);
      if (chrome.crashed) throw new Error(`Chrome's process died: ${chrome.crashed}`);
      const got = await chrome.evaluate<{ rows: Row[]; frames: Record<string, unknown>; compile: Record<string, unknown>; memory: Record<string, number>; errors: number; lost: number; error: string }>('(() => { __flyStop(); const r = engine2.results(true); return { rows: __fly, frames: r.frames, compile: r.compile, memory: r.memory, errors: r.gpu_errors, lost: r.device_losses, error: r.error }; })()', 60_000), rows = got.rows.map((r) => ({ t: (r.t - got.rows[0].t) / 1000, ...flat(r.stream), ...flat(r.compile, 'compile.'), wasm: r.wasm })) as Record<string, number>[];
      const names = [...new Set(rows.flatMap((r) => Object.keys(r)))], peak = Object.fromEntries(names.map((n) => { const list = rows.map((r) => r[n]).filter((x) => x !== undefined); return [n, { low: list.reduce((a, b) => Math.min(a, b), Infinity), high: list.reduce((a, b) => Math.max(a, b), -Infinity), first: list[0], last: list.at(-1)! }]; }));
      writeFileSync(join(out, `${s.name}.json`), JSON.stringify({ url, scenario: s.name, about: s.about, seconds: s.lapSeconds, load: [load, loadavg()[0]], end: end.startsWith('{') ? JSON.parse(end) : end, peak, ...got, rows, processes: await memory(), console: chrome.console }));
      if (v.shots) writeFileSync(join(out, `${s.name}.png`), Buffer.from((await chrome.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
      console.log(`${s.name}: ${s.lapSeconds.toFixed(0)} s flown, load ${load.toFixed(0)}${got.error ? `, ERROR ${got.error}` : ''}${end.startsWith('{') ? '' : `, ${end}`}`);
    }
  } finally { await chrome.close(); }
}
if (import.meta.main) await main();
