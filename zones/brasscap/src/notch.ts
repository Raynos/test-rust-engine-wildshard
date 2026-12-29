// The notch in the cliff on the zone's east line. The cook holds the points on the line at every step, but not the rock behind them: three steps
// down that has moved back, and a look from outside slipped under the nose into the sky, half a metre wide and high.
import { BufferAttribute, BufferGeometry, type Mesh } from 'three';

type P3 = readonly [number, number, number];
/** The outline of the notch from the ledge round to the tip of the nose above it, all of them points the land has on the line. */
export const NOTCH: readonly P3[] = [[250, 61.1729, -189.9203], [250, 61.1604, -189.5813], [250, 61.8949, -189.4909], [250, 63.0035, -189.5457], [250, 63.8131, -189.6518]];

/** Closes the notch with a flat patch between the land's own points, seen from both sides, in the light and tone they have. Fails if the land no longer has them. */
export function patch(land: readonly Mesh[], outline: readonly P3[] = NOTCH, off = .02): BufferGeometry {
  const found = outline.map((want) => {
    let best: { g: BufferGeometry; i: number } | null = null, least = off;
    for (const { geometry: g } of land) { const p = g.attributes.position!; for (let i = 0; i < p.count; i++) if (p.getX(i) === want[0]) { const d = Math.hypot(p.getY(i) - want[1], p.getZ(i) - want[2]); if (d < least) { least = d; best = { g, i }; } } }
    if (!best) throw new Error(`The land has no point at ${want.join(', ')}: look at the zone's east edge again, the notch there has changed`);
    return best;
  });
  const n = outline.length, g = new BufferGeometry(), both = [...found, ...found];
  for (const [name, a] of Object.entries(found[0]!.g.attributes)) {
    const size = a.itemSize; g.setAttribute(name, new BufferAttribute(Float32Array.from(both.flatMap(({ g, i }, k) => name === 'normal' ? [k < n ? 1 : -1, 0, 0] : Array.from({ length: size }, (_, c) => g.attributes[name]!.getComponent(i, c)))), size));
  }
  // Two fans from two different corners, so that no triangle is another one's back.
  const fan = (from: number, first: number): number[] => Array.from({ length: n - 2 }, (_, k) => [from, (from + k + 1) % n, (from + k + 2) % n].map((i) => i + first)).flat();
  const p = g.attributes.position!, ahead = (t: number[]): boolean => (p.getY(t[1]!) - p.getY(t[0]!)) * (p.getZ(t[2]!) - p.getZ(t[0]!)) - (p.getZ(t[1]!) - p.getZ(t[0]!)) * (p.getY(t[2]!) - p.getY(t[0]!)) > 0;
  const turn = (list: number[], out: boolean): number[] => Array.from({ length: list.length / 3 }, (_, k) => { const t = list.slice(k * 3, k * 3 + 3); return ahead(t) === out ? t : [t[0]!, t[2]!, t[1]!]; }).flat();
  return g.setIndex([...turn(fan(0, 0), true), ...turn(fan(1, n), false)]);
}
