// The rivers in the sea, which carry a swimmer: two rings between the islands, and the way down into the Trench and up again. The room's own, as its
// world/currentLines.ts has them at 933c8428. (The commit that this zone was made from had none yet.) Points are in order of flow.
import { TRENCH } from '../shaders/common.ts';

type P = readonly [number, number, number];
export interface Current { id: string; radius: number; speed: number; round?: true; points: readonly P[] }

/** A winding way down: `turns` round x, z, from the angle `from`, between two heights. */
function winding(x: number, z: number, r: number, from: number, turns: number, top: number, end: number): P[] {
  const n = Math.max(2, Math.ceil(Math.abs(turns) * 8));
  return Array.from({ length: n + 1 }, (_, i): P => { const a = from + (i / n) * turns * Math.PI * 2; return [x + Math.sin(a) * r, top + (end - top) * (i / n), z + Math.cos(a) * r]; });
}

/** Where the way down begins, on top of the sea. */
const MOUTH = { x: TRENCH.x + 2.5, z: TRENCH.z };

export const CURRENTS: readonly Current[] = [
  { id: 'trench down', radius: 4.5, speed: 11, points: [[MOUTH.x, -4.6, MOUTH.z], [MOUTH.x, -20, MOUTH.z], [158.5, -38, 165.5], ...winding(166, 166, 8, -Math.PI / 2, 1.55, -54, -196), [160, -209, 170], [149, -220, 165], [140, -231, 161], [132, -238, 159.5]] },
  { id: 'trench up', radius: 4, speed: 12, points: [[183, -237, 168], [184, -222, 169], [184, -140, 169], [184, -60, 169], [183, -30, 169], [180, -14, 168], [177, -5.4, 167]] },
  { id: 'west ring', radius: 5, speed: 8, round: true, points: [[-84, -9, 2], [-104, -9, -22], [-122, -9, -46], [-148, -10, -50], [-174, -10, -36], [-178, -10, -12], [-158, -10, 2], [-128, -10, 8], [-102, -9, 10]] },
  { id: 'halo ring', radius: 5, speed: 8, round: true, points: [[128, -8.5, 114], [142, -9.5, 124], [152, -11, 140], [150, -11, 156], [136, -11, 160], [124, -10, 148], [121, -8.5, 128]] },
];
