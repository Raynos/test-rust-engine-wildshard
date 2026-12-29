// What a world needs of a zone, whatever the zone is like: that it stays in its own cell, and that whoever arrives stands on something.
// How a zone is made is its author's affair: nothing here asks for roads, gates or slopes.
import type { Instances } from './pack.ts';
import type { OpenPack } from './read.ts';

/** Half of a zone's own square, and half of its cell, which no zone may leave. Between the two lie the roads of the world. */
export const SQUARE = 250, CELL = 281.25;
/** Metres that two ways of adding up the same places may differ by. The cook has the same number in room.rs, and the same sentence. */
const OFF = .01;
/** Chosen, not given by the engine: how tall somebody is who arrives, how far a spawn may lie over the ground and how far in it, and from which height on something is a step
 *  and no longer part of the ground. Tried on nine real zones. */
const TALL = 1.8, OVER = 1.5, UNDER = .5, STEP = .3;
/** The lowest and the highest that anybody can be: what the players tell each other knows no place beyond. `SKY` in crates/physics/src/wind.rs. */
export const HEIGHTS: readonly [number, number] = [-295, 580];

/** Drawn whole, and nobody goes through it. */
const isWhole = ({ pack: p }: OpenPack, g: Instances): boolean => { const m = p.materials[g.material]!; return g.kind !== 'plant' && g.solid !== false && m.alpha === 'opaque' && !m.screen; };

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
    if (g.mover === undefined && (solid.has(i) || isWhole(open, g))) look(g.mesh, open.f32(g.xf, 12));
  });
  for (const c of p.colliders) if (c.mover === undefined && c.instances === undefined) look(c.mesh, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  return out;
}

const SIDES = [['west', 0, -1], ['north', 2, -1], ['east', 0, 1], ['south', 2, 1]] as const;
/** How far each piece that stands still reaches out along each of these ways, by name. As the cook reckons it: by the box round its points. `holds`: only of what people can stand on. */
function reaching(open: OpenPack, ways: readonly (readonly [string, number, number])[], holds = false): Map<string, number>[] {
  const { pack: p } = open, far = ways.map(() => new Map<string, number>()), boxes = p.meshes.map((m) => {
    const pos = open.f32(m.pos, 3), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3]!, pos[i]!); hi[i % 3] = Math.max(hi[i % 3]!, pos[i]!); }
    return [lo, hi] as const;
  });
  const look = (mesh: number, xf: ArrayLike<number>): void => {
    const [lo, hi] = boxes[mesh]!, { name } = p.meshes[mesh]!;
    for (let k = 0; k < xf.length; k += 12) ways.forEach(([, axis, sign], i) => {
      let at = sign * xf[k + axis * 4 + 3]!;
      for (let c = 0; c < 3; c++) { const v = sign * xf[k + axis * 4 + c]!; at += Math.max(v * lo[c]!, v * hi[c]!); }
      if (at > (far[i]!.get(name) ?? -Infinity)) far[i]!.set(name, at);
    });
  };
  for (const g of p.instances) if (g.mover === undefined && (!holds || isWhole(open, g))) look(g.mesh, open.f32(g.xf, 12));
  // A solid shape that isn't drawn: nothing shows it, and a neighbour's people would run into it.
  for (const c of p.colliders) if (c.mover === undefined && c.instances === undefined) look(c.mesh, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  return far;
}

/** `faults`: with these it can't stand in a world. `notes`: what its author should know. */
export function fitsWorld(open: OpenPack): { faults: string[]; notes: string[] } {
  const { pack: p } = open, faults: string[] = [], notes: string[] = [], b = p.zone.bounds;
  const far = reaching(open, SIDES);
  for (const [i, [side, axis, sign]] of SIDES.entries()) {
    // What the pack says of itself has what moves in it too. But it only says so, and what stands is looked at.
    const said = sign * b[axis + (sign > 0 ? 3 : 0)]!, at = [...far[i]!.values()].reduce((a, v) => Math.max(a, v), said);
    if (at <= SQUARE + 1) continue;
    const isOver = at > CELL + OFF, past = isOver ? CELL : SQUARE + 1, all = [...far[i]!].filter(([, v]) => v > past).sort((a, b) => b[1] - a[1]).map(([name, v]) => `${name || 'something without a name'} (${v.toFixed(1)} m)`), who = all.length ? `${all.slice(0, 5).join(', ')}${all.length > 5 ? ` and ${all.length - 5} more` : ''}` : 'something that moves';
    if (isOver) faults.push(`in the ${side} it reaches ${at.toFixed(1)} m from its middle, ${(at - CELL).toFixed(1)} m too far: past ${CELL} m its neighbour begins. What reaches out there: ${who}. Keep it within ${CELL} m`);
    else notes.push(`in the ${side} it reaches ${at.toFixed(1)} m from its middle. Up to ${CELL} m that may be, but past its own ${SQUARE} m the world's roads run. What reaches out there: ${who}`);
  }
  for (const [way, sign, end] of [['up', 1, HEIGHTS[1]], ['down', -1, HEIGHTS[0]]] as const) {
    const all = [...reaching(open, [[way, 1, sign]], true)[0]!].filter(([, v]) => v > sign * end).sort((a, b) => b[1] - a[1]).map(([name, v]) => `${name || 'something without a name'} (${v.toFixed(1)} m)`);
    if (all.length) faults.push(`people can stand on what reaches further ${way} than ${end} m: ${all.slice(0, 5).join(', ')}. Players hear of no place beyond that, so whoever is there would stand still for all others. Keep it within, or say solid(object, false) if nobody gets there`);
  }
  if (!p.spawns.length) faults.push("nobody can arrive: say zone.spawn([x, y, z]) where one begins");
  // The engine puts people at the first one. The others are there for somebody to use later, so they stop nobody.
  p.spawns.forEach(({ pos: [x, y, z] }, i) => {
    const say = i ? notes : faults, who = `spawn ${i + 1} at ${[x, y, z].map((v) => v.toFixed(1)).join(', ')}`;
    if (Math.max(Math.abs(x), Math.abs(z)) > SQUARE) { say.push(`${who} is outside the zone's ${2 * SQUARE} m square`); return; }
    const all = heightsAt(open, x, z), ground = Math.max(...all.filter((h) => h <= y + UNDER));
    if (ground < y - OVER) { say.push(`${who} hangs in the air: ${Number.isFinite(ground) ? `the ground is ${(y - ground).toFixed(1)} m lower` : 'nothing is under it'}. zone.heightAt(x, z) gives the height of the ground`); return; }
    const over = Math.min(...all.filter((h) => h > ground + STEP));
    if (over < ground + TALL) say.push(`${who} is no place to stand: something is ${(over - ground).toFixed(1)} m over the ground there, and somebody is ${TALL} m tall`);
  });
  return { faults, notes };
}
