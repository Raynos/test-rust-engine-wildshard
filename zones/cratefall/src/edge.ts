// The zone ends at its square. The land is a sheet, so where it ends it would be hollow: a wall of the same rock closes it,
// from the land's last row of points down past the banks of the roads round the zone.
import { BufferAttribute, BufferGeometry, type Mesh } from 'three';

export const EDGE = 250;
/** The lowest a bank of the road round the zone goes is 12 m (zones/roads/bend.ts). */
const FOOT = -13, STEP = 2, ROWS = 7, OUT = 1.1;
/** The top row lies on the land's own points on the line, so that both are one edge and can't part when detail changes. All rows below keep
 *  this far off the line, since the cook holds everything on it in place, however far away. */
const TUCK = .02;
const wave = (s: number, y: number): number => .5 + .25 * Math.sin(s * .41 + y * .17 + 1.3) + .15 * Math.sin(s * .13 - y * .31) + .1 * Math.sin(s * 1.1 + y * .73);

/** The land's height at a place on the line, from its own points there: the room's formula differs by up to a millimetre, and then the cook takes them for two. */
export function rim(land: readonly Mesh[]): (x: number, z: number) => number {
  const known = new Map<string, number>();
  for (const { geometry: { attributes: { position: p } } } of land) for (let i = 0; i < p.count; i++) if (Math.max(Math.abs(p.getX(i)), Math.abs(p.getZ(i))) === EDGE) known.set(`${p.getX(i)} ${p.getZ(i)}`, p.getY(i));
  return (x, z) => { const y = known.get(`${x} ${z}`); if (y === undefined) throw new Error(`cratefall: the land has no point on the line at ${x}, ${z}`); return y; };
}

/** One wall for each side. It starts just under the land's edge and swells a little below, so it stands before the plain bank of the road. */
export function walls(height: (x: number, z: number) => number): BufferGeometry[] {
  return ([[0, -1], [0, 1], [2, -1], [2, 1]] as const).map(([axis, sign]) => {
    const n = (2 * EDGE) / STEP, points: number[] = [], index: number[] = [], flip = (sign > 0) === (axis === 0);
    for (let i = 0; i <= n; i++) {
      const s = i * STEP - EDGE, top = axis === 0 ? height(sign * EDGE, s) : height(s, sign * EDGE), corner = Math.min(1, (EDGE - Math.abs(s)) / 6);
      for (let j = 0; j <= ROWS; j++) { const y = top + (FOOT - top) * (j / ROWS) ** 1.15, d = sign * (j ? EDGE - TUCK + corner * Math.min(1, (top - y) / 2.5) * (.25 + OUT * wave(s, y)) : EDGE), a = j ? Math.max(TUCK - EDGE, Math.min(EDGE - TUCK, s)) : s; points.push(...(axis === 0 ? [d, y, a] : [a, y, d])); }
    }
    const row = ROWS + 1;
    for (let i = 0; i < n; i++) for (let j = 0; j < ROWS; j++) { const a = i * row + j, b = a + 1, c = a + row, d = c + 1; for (const [p, q, r] of [[a, b, c], [c, b, d]]) index.push(...(flip ? [p, r, q] : [p, q, r])); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(points), 3)); g.setIndex(index); g.computeVertexNormals(); return g;
  });
}
