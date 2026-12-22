// The travel version's lifts: what stands in either shaft, and how wide the step onto each floor is. node tools/lifts.ts
import { LIFT_R, LIFTS, travel } from '../src/travel.ts';
import { floorY, LEVEL_COUNT, WELLS, wellPierces } from '../src/room/core/constants.ts';
import { buildLevel } from '../src/room/world/level.ts';
import { buildShafts } from '../src/room/world/shaft.ts';
import { signAtlas } from '../src/room/world/signs.ts';
import type { BoxCol, TriCol } from '../src/room/world/ctx.ts';
import { Texture } from 'three';
travel.on = true;
const THROAT = WELLS[0];
const atlas = signAtlas(new Texture()), shaft = buildShafts(atlas);
for (const l of LIFTS) console.log(`lift ${l.name}: ${Math.hypot(l.x, l.z).toFixed(2)} m from the middle, disc edge at ${(Math.hypot(l.x, l.z) + LIFT_R).toFixed(2)}, rim at ${THROAT.r}`);
for (let level = 0; level <= LEVEL_COUNT; level++) {
  const built = level === 0 ? shaft : await buildLevel(level, atlas, async () => {}), boxes = built.colliders;
  if (level && !wellPierces(THROAT, level)) console.log(`level ${level}: the Throat does not go through this floor (y ${floorY(level) - floorY(5)})`);
  for (const l of LIFTS) for (const b of boxes) {
    // the lift's middle in the box's own directions
    const dx = l.x - b.x, dz = l.z - b.z, c = Math.cos(b.rotY), s = Math.sin(b.rotY), x = Math.abs(dx * c - dz * s), z = Math.abs(dx * s + dz * c);
    const gap = Math.hypot(Math.max(0, x - b.hx), Math.max(0, z - b.hz));
    if (gap < LIFT_R + 0.3 && b.y + b.hy > floorY(1) + 0.1) console.log(`${level ? `level ${level}` : 'shaft'} ${l.name}: box at ${[b.x, b.y - floorY(5), b.z].map((v) => v.toFixed(1))}, ${[b.hx, b.hy, b.hz].map((v) => (v * 2).toFixed(1))}, ${gap.toFixed(2)} m from the middle`);
  }  // the floor just past the disc's edge
  if (level) for (const l of LIFTS) {
    const a = Math.atan2(l.z, l.x), found = [40, 41, 42.5].map((r) => heights(built.tris, boxes, Math.cos(a) * r, Math.sin(a) * r).map((y) => +(y - floorY(level)).toFixed(2)).filter((y) => Math.abs(y) < 3));
    console.log(`level ${level} ${l.name}: floor at 40, 41 and 42.5 m from the middle, above the disc's stop: ${found.map((f) => f.join('/') || 'none').join(', ')}`);
  }
}
function heights(t: TriCol, boxes: readonly BoxCol[], x: number, z: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < t.idx.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => t.verts.slice(t.idx[i + k] * 3, t.idx[i + k] * 3 + 3)), d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]);
    if (Math.abs(d) < 1e-9) continue;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d;
    if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) out.push(a[1] * u + b[1] * v + c[1] * (1 - u - v));
  }
  for (const b of boxes) { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.rotY), s = Math.sin(b.rotY); if (Math.abs(dx * c - dz * s) <= b.hx && Math.abs(dx * s + dz * c) <= b.hz) out.push(b.y + b.hy); }
  return out;
}
