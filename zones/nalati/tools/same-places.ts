// Is everything where the clean room has it? Reads the placement lists of the running room and of this zone's build, and compares them.
//   node tools/same-places.ts <built room folder>
import { HOUR } from '../shaders/common.ts';
import { Chrome } from '../../../tools/flight/src/chrome.ts';
import { serveRoom } from './serve-room.ts';

/** Runs in both places: every list as rows of numbers, rounded to a centimetre and sorted. */
const LISTS = `((w, barrow) => {
  const r = (v) => Math.round(v * 100) / 100, out = {}, rows = (l) => l.map((q) => q.map(r).join(' ')).sort();
  out.trunks = rows(w.flora.placed.map((p) => [p.x, p.y, p.z, p.r]));
  w.flora.scatters.forEach((s, i) => { out['scatter ' + i] = rows(s.chunks.flatMap((c) => { const m = c.lo[0] ?? c.hi[0], a = m.instanceMatrix.array, l = []; for (let k = 0; k < (m.userData.full ?? a.length / 16); k++) l.push([a[k * 16 + 12], a[k * 16 + 13], a[k * 16 + 14], a[k * 16], a[k * 16 + 5]]); return l; })); });
  const at = (m) => [m.elements[12], m.elements[13], m.elements[14], m.elements[0], m.elements[5]];
  w.cliffs.sets.forEach((s, i) => { out['cliffs ' + i] = rows(s.places.map((p) => at(p.m))); });
  out['fallen blocks'] = rows(w.cliffs.talusAt.map((t) => at(t.m))); out['ledge grass'] = rows(w.cliffs.tuftAt.map((t) => at(t.m)));
  const by = {}; for (const c of w.bushes.chunks.values()) for (const [k, l] of c) (by[k] ??= []).push(...l);
  for (const k in by) out[k] = rows(by[k].map((b) => [b.x, b.y, b.z, b.size]));
  out.colliders = rows(w.props.colliders.map((c) => [c.x, c.y, c.z, c.hx, c.hy, c.hz, c.r])); out.fires = rows(w.props.fires.map((f) => [f.x, f.y, f.z, f.size])); out.smoke = rows(w.props.smokes.map((f) => [f.x, f.y, f.z]));
  out['barrow lamps'] = rows(barrow.lamps.map((l) => [l.x, l.y, l.z, l.p]));
  const land = []; for (let z = -250; z <= 250; z += 5) for (let x = -250; x <= 250; x += 5) land.push([x, z, w.zone.heightAt(x, z)]); out.land = rows(land);
  return out;
})`;
const { buildRoom } = await import('../src/build-room.ts'), room = await buildRoom();
const ours: Record<string, string[]> = (0, eval)(LISTS)(room.world, room.barrow);
const { port, close } = await serveRoom(process.argv[2]), chrome = await Chrome.start({ headed: false, width: 640, height: 360, flags: ['--use-angle=metal'] });
let wrong = 0;
try {
  await chrome.goto(`http://127.0.0.1:${port}/?q=high&shots&nohud&nosave&hour=${HOUR}&freeze`);
  if (!await chrome.waitFor('!!(window.__game && __game.world.cliffs && __game.barrow && __game.world.bushes)', 180_000)) throw new Error('the room did not start');
  const theirs = JSON.parse(await chrome.evaluate(`JSON.stringify(${LISTS}(__game.world, __game.barrow))`)) as Record<string, string[]>;
  for (const k of new Set([...Object.keys(theirs), ...Object.keys(ours)])) {
    const a = theirs[k] ?? [], have = new Map<string, number>(); for (const q of ours[k] ?? []) have.set(q, (have.get(q) ?? 0) + 1);
    let missing = 0; for (const q of a) { const n = have.get(q) ?? 0; if (n) have.set(q, n - 1); else missing++; }
    if (missing || a.length !== (ours[k]?.length ?? 0)) wrong++;
    console.log(`${k.padEnd(16)} room ${String(a.length).padStart(6)}  zone ${String(ours[k]?.length ?? 0).padStart(6)}  ${missing ? `${missing} not in the same place` : 'all in the same place'}`);
  }
} finally { await chrome.close(); close(); }
process.exit(wrong ? 1 : 0);
