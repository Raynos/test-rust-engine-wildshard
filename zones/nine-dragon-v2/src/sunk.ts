// The room lays its paving and its floors on level land at the very height of that land. Here whichever is nearer wins, so the land came through 6,000 m² of paving.
import type { BufferGeometry } from 'three';

/** m: how far level land goes down, and how far from the border none does, for there the ring's road joins it */
export const SUNK = .02, KEPT = 3;
/** Every corner of a level face goes down once, whatever else ends in it. */
export function sunk(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute('position'), ix = g.index!, down = new Set<number>();
  for (let i = 0; i < ix.count; i += 3) {
    const k = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)], y = k.map((v) => p.getY(v));
    if (Math.max(...y) - Math.min(...y) < .005) for (const v of k) if (Math.max(Math.abs(p.getX(v)), Math.abs(p.getZ(v))) < 250 - KEPT) down.add(v);
  }
  for (const v of down) p.setY(v, p.getY(v) - SUNK);
  p.needsUpdate = true; return g;
}
