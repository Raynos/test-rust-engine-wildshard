// The painted band on the barrow's walls: a panel a metre, light red and dark red in turns, and on some the paint has worn off.
//
// The cook lets a colour be a little off where a shape gets simpler, and takes the mean over all of it. Seen from eight metres
// it had made one long panel of three, with slanted wedges where a corner had its neighbour's red. An edge between two
// materials does stay. So the panels get materials that look the same, and no two that touch have the same one.
import { BufferAttribute, type BufferGeometry } from 'three';

/** The band is this high (world/barrow.ts: from 2.7 to 3.15 m over the floor). Nothing else on the walls is. */
const HIGH = .45;
/** How many materials the panels take turns with. */
export const TURNS = 3;

/**
 * Sorts the triangles of the barrow's walls into groups: 0 for all that isn't painted, 1 to `TURNS` for the panels of the band.
 * No point moves, no triangle goes. Gives back how many panels there are.
 */
export function frieze(g: BufferGeometry): number {
  const p = g.getAttribute('position'), idx = g.index!.array, turns: number[][] = Array.from({ length: TURNS + 1 }, () => []), taken = new Map<string, Set<number>>(); let panels = 0;
  for (let t = 0; t < idx.length; t += 6) {
    const all = Array.from(idx.slice(t, t + 6)), four = [...new Set(all)], y = four.map((i) => p.getY(i)), low = Math.min(...y), high = Math.max(...y);
    // Two triangles with four corners, two of them right above the others.
    const upright = four.length === 4 && four.every((i) => four.some((j) => i !== j && Math.hypot(p.getX(i) - p.getX(j), p.getZ(i) - p.getZ(j)) < .001)) && y.every((v) => v - low < .001 || high - v < .001);
    if (!upright || Math.abs(high - low - HIGH) > .005) { turns[0]!.push(...all); continue; }
    const corners = four.map((i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 100)).join(' ')), beside = new Set(corners.flatMap((c) => [...(taken.get(c) ?? [])]));
    let turn = 1; while (turn < TURNS && beside.has(turn)) turn++;
    for (const c of corners) { const s = taken.get(c); if (s) s.add(turn); else taken.set(c, new Set([turn])); }
    turns[turn]!.push(...all); panels++;
  }
  g.setIndex(new BufferAttribute(Uint32Array.from(turns.flat()), 1)); g.clearGroups();
  let at = 0; turns.forEach((l, i) => { if (l.length) g.addGroup(at, l.length, i); at += l.length; });
  return panels;
}
