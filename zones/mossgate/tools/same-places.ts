// Is everything where the clean room has it? Reads the placement lists of the running room and of this zone's build, and compares them.
//   node tools/same-places.ts <built room folder>
// The full version only: the travel version moves things on purpose.
import { Chrome } from '../../../tools/flight/src/chrome.ts';
import { serveRoom } from './serve-room.ts';

/** Runs in both places: every list as rows of numbers, rounded to a centimetre and sorted. */
const LISTS = `((w) => {
  const r = (v) => Math.round(v * 100) / 100, out = {}, rows = (l) => l.map((q) => q.map(r).join(' ')).sort();
  for (const c of w.flora.field.cells) { const k = 'plants ' + c.near.name.replace(/[ :]?-?[0-9.-]+$/, ''), m = c.near.instanceMatrix.array; out[k] ??= []; for (let i = 0; i < c.near.count; i++) out[k].push([12, 13, 14, 0, 5, 8].map((j) => r(m[i * 16 + j])).join(' ')); }
  for (const k in out) out[k].sort();
  out.trunks = rows(w.trunks.map((t) => [t.x, t.y, t.z, t.r, t.h]));
  out.solids = rows(w.colliders.map((c) => c.type === 'ramp' ? [c.ax, c.ay, c.az, c.bx, c.by, c.bz, c.hw] : c.type === 'cyl' ? [c.x, c.y, c.z, c.r, c.hh] : [c.x, c.y, c.z, c.hx, c.hy, c.hz, c.ry]));
  out.spots = rows([...w.spots.values()].map((s) => [s.x, s.y, s.z]));
  out.flames = rows(w.flames.list.map((f) => [f.x, f.y, f.z, f.size]));
  out.smoke = rows(w.smokeSpots.map((s) => [s.x, s.y, s.z]));
  const land = []; for (let z = -250; z <= 250; z += 5) for (let x = -250; x <= 250; x += 5) land.push([x, z, w.H.h(x, z)]); out.land = rows(land);
  return out;
})`;
const { buildRoom } = await import('../src/build-room.ts'), room = buildRoom();
const ours: Record<string, string[]> = (0, eval)(LISTS)(room.world);
const { port, close } = await serveRoom(process.argv[2]), chrome = await Chrome.start({ headed: false, width: 640, height: 360, flags: ['--use-angle=metal'] });
let wrong = 0;
try {
  await chrome.goto(`http://127.0.0.1:${port}/?hud=off`);
  if (!await chrome.waitFor('!!(window.__mg && __mg.world.flora)', 240_000)) throw new Error('the room did not start');
  const theirs = JSON.parse(await chrome.evaluate(`JSON.stringify(${LISTS}(__mg.world))`)) as Record<string, string[]>;
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(ours)])) {
    const a = theirs[k] ?? [], have = new Map<string, number>(); for (const q of ours[k] ?? []) have.set(q, (have.get(q) ?? 0) + 1);
    const lost: string[] = []; for (const q of a) { const n = have.get(q) ?? 0; if (n) have.set(q, n - 1); else lost.push(q); }
    if (lost.length || a.length !== (ours[k]?.length ?? 0)) wrong++;
    console.log(`${k.padEnd(28)} room ${String(a.length).padStart(6)}  zone ${String(ours[k]?.length ?? 0).padStart(6)}  ${lost.length ? `${lost.length} not in the same place, such as ${lost.slice(0, 2).join(' | ')}` : 'all in the same place'}`);
  }
} finally { await chrome.close(); close(); }
process.exit(wrong ? 1 : 0);
