// The river's bars and the lake's shore, as a piece of the land of their own.
import { BufferAttribute, BufferGeometry } from 'three';

/**
 * Splits every second square of the land the other way, as the room does (world/terrain.ts `buildTerrain`: "so ridgelines do not show a grain"). The points stay where they are, so the
 * zone's edge does too. On a steep bank the middle of a square lies elsewhere with each split, by half a metre at the lake: there our bank hid the outlet and a stone that the room shows.
 * `land` is a square grid as zone.ground() makes it, rows of z.
 */
export function turnSplits(land: BufferGeometry): void {
  const all = land.index!.array, row = Math.sqrt(land.getAttribute('position').count), out: number[] = []; if (all.length !== (row - 1) ** 2 * 6) throw new Error('nalati: the land is not a whole square grid');
  for (let j = 0; j < row - 1; j++) for (let i = 0; i < row - 1; i++) { const a = j * row + i, b = a + 1, c = a + row, d = c + 1; out.push(...((i + j) & 1 ? [a, c, b, b, c, d] : [a, c, d, a, d, b])); }
  land.setIndex(out);
}

/** The last metres before the zone's edge stay with the land, whose line there the neighbours' road is fitted to. */
const EDGE = 244;
/** From how much of the ground's stones on (`gravel` in maps.ts) a triangle belongs to a bar: they lie from .45 on, and their edge wanders. */
const FROM = .36;

/**
 * Takes the triangles with river stones on them out of `land` and gives them back as a shape of their own, with the same points. Low graphics paint the land from one averaged
 * picture, half a metre a texel, where stones a hand wide are plain brown. This piece keeps the ground's shader there. `deep`: metres of water; what lies deeper stays, nobody sees it.
 */
export function bars(land: BufferGeometry, gravel: (x: number, z: number) => number, deep: (x: number, z: number) => number): BufferGeometry {
  const p = land.getAttribute('position'), all = land.index!.array, rest: number[] = [], own: number[] = [], stony = (x: number, z: number): boolean => gravel(x, z) > FROM && deep(x, z) < .3;
  for (let t = 0; t < all.length; t += 3) {
    const at = [all[t]!, all[t + 1]!, all[t + 2]!] as const, x = at.map((i) => p.getX(i)), z = at.map((i) => p.getZ(i)), mx = (x[0]! + x[1]! + x[2]!) / 3, mz = (z[0]! + z[1]! + z[2]!) / 3;
    (Math.max(Math.abs(mx), Math.abs(mz)) < EDGE && (stony(mx, mz) || at.some((_, k) => stony(x[k]!, z[k]!))) ? own : rest).push(...at);
  }
  land.setIndex(rest);
  const used = new Map<number, number>(), index = own.map((i) => { let k = used.get(i); if (k === undefined) used.set(i, (k = used.size)); return k; }), out = new BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) { const a = land.getAttribute(name) as BufferAttribute, d = new Float32Array(used.size * a.itemSize); for (const [from, to] of used) for (let k = 0; k < a.itemSize; k++) d[to * a.itemSize + k] = a.getComponent(from, k); out.setAttribute(name, new BufferAttribute(d, a.itemSize)); }
  out.setIndex(index); return out;
}
