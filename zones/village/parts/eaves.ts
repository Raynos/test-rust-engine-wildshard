// Where the shade of an eave ends on the walls below it. The shader hangs the straws' own shade from there.
import { BufferAttribute, type BufferGeometry } from 'three';
import { ACROSS, SUN, UP } from '../shaders/sun.ts';

type P = readonly number[];
/** Along an eave from one end to the other: the edge of the straw above, the edge below it, and a place at the wall. */
export type Eave = P[][];
/** Said of a point with no eave between it and the sun. */
export const NONE = 9;
const dot = (a: P, b: P): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** Gives each point `eave`: metres below the end of the shade, as the sun sees them, less than 0 in it. It changes evenly over any flat face. */
export function eaveShade(geometry: BufferGeometry, eaves: readonly Eave[]): void {
  const pos = geometry.getAttribute('position'), nrm = geometry.getAttribute('normal'), out = new Float32Array(pos.count).fill(NONE);
  for (const eave of eaves) {
    const [first, last] = [eave[0], eave.at(-1)!], l = Math.hypot(last[0][0] - first[0][0], last[0][2] - first[0][2]);
    let o: P = [(last[0][2] - first[0][2]) / l, 0, -(last[0][0] - first[0][0]) / l]; const mid = eave[eave.length >> 1]; if (dot(o, mid[0]) < dot(o, mid[2])) o = o.map((v) => -v);
    if (dot(o, SUN) < 0.12) continue;
    const at = eave.map((p) => p.slice(0, 2).map((q) => [dot(q, ACROSS), dot(q, UP)])), edge = Math.max(...eave.map((p) => dot(p[0], o)));
    /** The lowest shade of both edges there. */
    const ends = (r: number): number => {
      let low = Infinity;
      for (const k of [0, 1]) for (let i = 1; i < at.length; i++) { const [a, u] = at[i - 1][k], [b, w] = at[i][k], t = (r - a) / (b - a); if (t >= 0 && t <= 1) low = Math.min(low, u + (w - u) * t); }
      return low;
    };
    for (let i = 0; i < pos.count; i++) {
      const p = [pos.getX(i), pos.getY(i), pos.getZ(i)], behind = edge - dot(p, o);
      if (behind < 0.12 || behind > 1.1 || dot([nrm.getX(i), nrm.getY(i), nrm.getZ(i)], o) < 0.5) continue;
      const low = ends(dot(p, ACROSS)); if (low < Infinity) out[i] = Math.min(out[i], low - dot(p, UP));
    }
  }
  geometry.setAttribute('eave', new BufferAttribute(out, 1));
}
