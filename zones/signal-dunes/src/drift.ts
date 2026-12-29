// Sand blown against the foot of the road's bank. The bank comes down to 12 m under the roads, the salt lies 3 m lower, and between the two stood
// an upright step as straight as a ruler. The drift goes on from the bank's lower end and runs out flat over the salt, further in some places than in others.
import { BufferAttribute, BufferGeometry } from 'three';
import { BANK, ROCK_EDGE } from './edge.ts';

/** The bank comes in nearly level, so the sand goes on level for a metre and falls only beyond. */
const SHELF = 1.1, SINK = .04;
const STEP = 1.25, ROWS = [-1, 0, .08, .17, .26, .35, .45, .55, .65, .74, .83, .92, 1];
/** How far it reaches into the salt here. Never less than 9 m, so it is nowhere steeper than people can walk. */
const reach = (s: number): number => Math.max(9, 10.2 + 1.5 * Math.sin(s * .11 + .7) + 1.1 * Math.sin(s * .27 + 2) + .6 * Math.sin(s * .63 + 4) + 3 * Math.max(0, Math.sin(s * .087 + 1.9)) ** 6);

/** Along the east or the south side, from `from` to the corner. `height` is the land's. */
export function drift(side: 'east' | 'south', from: number, height: (x: number, z: number) => number): BufferGeometry {
  const P: number[] = [], I: number[] = [], n = Math.ceil((ROCK_EDGE - from) / STEP), wide = ROWS.length;
  for (let i = 0; i <= n; i++) {
    const s = from + (ROCK_EDGE - from) * (i / n), w = reach(side === 'east' ? s : s + 311);
    for (const u of ROWS) {
      const d = ROCK_EDGE - (u < 0 ? 0 : SHELF + u * (w - SHELF)), [x, z] = side === 'east' ? [d, s] : [s, d], land = height(x, z);
      // Level with the bank above, steepest in the middle, level again on the salt, and there a little under it, so that it ends where the ground will have it.
      const f = u < 0 ? 1 : 1 - u * u * (3 - 2 * u), top = -BANK - (u < 0 ? 0 : SINK);
      P.push(x, land + (top - land) * f - .12 * Math.max(0, u) ** 3, z);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k + 1 < wide; k++) {
    const a = i * wide + k, b = a + wide, face = (p: number, q: number, r: number): void => { I.push(...(side === 'east' ? [p, r, q] : [p, q, r])); };
    face(a, b, a + 1); face(b, b + 1, a + 1);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(P), 3)); g.setIndex(I); g.computeVertexNormals();
  return g;
}
