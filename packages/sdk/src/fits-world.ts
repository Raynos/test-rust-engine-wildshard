// What a world needs of a zone, whatever the zone is like: that it stays in its own cell, and that whoever arrives stands on something.
// How a zone is made is its author's affair: nothing here asks for roads, gates or slopes.
import type { OpenPack } from './read.ts';

/** Half of a zone's own square, and half of its cell. Between the two lie the roads of the world. */
export const SQUARE = 250, CELL = 281.25;
/** As tall as somebody is who arrives, and how far their feet may be off the ground: they are set down on it. */
const TALL = 1.8, OVER = 1.5, UNDER = .5;

/** Heights of all that is drawn whole or marked solid, on the vertical line through a place. Not of what moves, plants, nor what one goes or sees through. */
function heightsAt(open: OpenPack, x: number, z: number): number[] {
  const { pack: p } = open, out: number[] = [], solid = new Set(p.colliders.flatMap((c) => (c.instances === undefined ? [] : [c.instances])));
  const look = (mesh: number, xf: ArrayLike<number>): void => {
    const m = p.meshes[mesh]!, pos = open.f32(m.pos, 3), idx = open.u32(m.idx), w = new Float64Array(9);
    for (let k = 0; k < xf.length; k += 12) for (let t = 0; t < idx.length; t += 3) {
      for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) { const i = idx[t + c]! * 3; w[c * 3 + r] = xf[k + r * 4]! * pos[i]! + xf[k + r * 4 + 1]! * pos[i + 1]! + xf[k + r * 4 + 2]! * pos[i + 2]! + xf[k + r * 4 + 3]!; }
      const bx = w[3]! - w[0]!, bz = w[5]! - w[2]!, cx = w[6]! - w[0]!, cz = w[8]! - w[2]!, d = bx * cz - cx * bz;
      if (Math.abs(d) < 1e-9) continue;
      const u = ((x - w[0]!) * cz - (z - w[2]!) * cx) / d, v = ((z - w[2]!) * bx - (x - w[0]!) * bz) / d;
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) out.push(w[1]! + u * (w[4]! - w[1]!) + v * (w[7]! - w[1]!));
    }
  };
  p.instances.forEach((g, i) => {
    const m = p.materials[g.material]!;
    if (g.mover === undefined && (solid.has(i) || (g.kind !== 'plant' && g.solid !== false && m.alpha === 'opaque' && !m.surface?.screen))) look(g.mesh, open.f32(g.xf, 12));
  });
  for (const c of p.colliders) if (c.mover === undefined && c.instances === undefined) look(c.mesh, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  return out;
}

/** `faults`: with these it can't stand in a world. `notes`: what its author should know. */
export function fitsWorld(open: OpenPack): { faults: string[]; notes: string[] } {
  const { pack: p } = open, faults: string[] = [], notes: string[] = [], b = p.zone.bounds, far = Math.max(-b[0], -b[2], b[3], b[5]);
  const box = `x ${b[0].toFixed(1)} to ${b[3].toFixed(1)}, z ${b[2].toFixed(1)} to ${b[5].toFixed(1)}`;
  if (far > CELL) faults.push(`it reaches ${far.toFixed(1)} m from its middle (${box}), and past ${CELL} m its neighbours begin: keep everything within that, and best within ${SQUARE} m`);
  else if (far > SQUARE + 1) notes.push(`it reaches past its own ${SQUARE} m (${box}): that may be, up to ${CELL} m, but the world's roads run there`);
  if (!p.spawns.length) faults.push("nobody can arrive: say zone.spawn([x, y, z]) where one begins");
  p.spawns.forEach(({ pos: [x, y, z] }, i) => {
    const who = `spawn ${i + 1} at ${[x, y, z].map((v) => v.toFixed(1)).join(', ')}`;
    if (Math.max(Math.abs(x), Math.abs(z)) > SQUARE) { faults.push(`${who} is outside the zone's ${2 * SQUARE} m square`); return; }
    const all = heightsAt(open, x, z), ground = Math.max(...all.filter((h) => h <= y + UNDER));
    if (ground < y - OVER) { faults.push(`${who} hangs in the air: ${Number.isFinite(ground) ? `the ground is ${(y - ground).toFixed(1)} m lower` : 'nothing is under it'}. zone.heightAt(x, z) gives the height of the ground`); return; }
    const over = Math.min(...all.filter((h) => h > ground + .3));
    if (over < ground + TALL) faults.push(`${who} is no place to stand: something is ${(over - ground).toFixed(1)} m over the ground there, and somebody is ${TALL} m tall`);
  });
  return { faults, notes };
}
