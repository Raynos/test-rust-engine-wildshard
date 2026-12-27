import type { MeshBuilder } from '../../chars/build.ts';
import { levelOf } from '../props/packs.ts';
import { made } from '../props/town.ts';

// The other packs may have arrived without this one. In that case the
// church still needs its top, and the plots their old markers and rails.
export const gravePiece: typeof made = (m, name, ...args) => !!levelOf(name, 2) && made(m, name, ...args);

export function familyRail(m: MeshBuilder, len: number, h: number, gap0: number, gap1: number): boolean {
  if (len < 2 || !m.field?.ready || !levelOf('grave_rail', 2)) return false;
  // Each bay ends at a corner post or gate hinge. The short leaf stands
  // ajar and has its own ironwork in boothill.ts.
  const span = (a: number, b: number): void => {
    const n = Math.max(1, Math.round((b - a) / 2.16));
    const w = (b - a) / n;
    for (let i = 0; i < n; i++) made(m, 'grave_rail', a + (i + 0.5) * w, 0, 0, 0, [w / 2.16, h / 1.1, 1]);
  };
  if (gap0 < 0) span(0, len);
  else {
    span(0, gap0);
    span(gap1, len);
  }
  return true;
}
