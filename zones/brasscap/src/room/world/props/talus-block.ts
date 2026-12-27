// One block of the broken rock on the slopes and at the feet of the buttes:
// laid out by world/places/talus.ts, and thrown up out of the meadow by Old
// Thunder (game/thunder.ts). In the props' own material (`makeLit({ rim: 0.25,
// grain: true })`), whose cracks are fixed to the mesh: it can move.
import { MeshBuilder, mixCol, shade } from '../../chars/build.ts';
import type { Col } from '../../chars/build.ts';
import { Rng } from '../../core/noise.ts';
import { fracture } from './fracture.ts';
import { bedColour, rock } from './nature.ts';

export type Style = 'block' | 'boulder' | 'slab';

/** The rock of a slope whose rim stands at `y`. */
export const slopeColour = (y: number): Col => mixCol(bedColour(y), 0xb07d5c, 0.41);

export function weather(col: Col, rng: Rng, main: boolean): Col {
  const dust = mixCol(col, 0xc08e62, main ? 0.06 : rng.range(0.29, 0.61));
  const tone = shade(dust, rng.range(0.86, 1.15));
  return [tone[0] * 0.72, tone[1] * 0.59, tone[2] * 0.68];
}

/** The block, where `m` is; a large one has its corners clipped and a seam through it. `pin`: a last word on its corners. */
export function talusBlock(m: MeshBuilder, piece: number, style: Style, r: number, high: number, depth: number, colour: Col, main: boolean, pin?: (pos: number[], from: number) => void): void {
  const target = main && r > 0.91 ? new MeshBuilder().setMatrix(m.matrix()) : m;
  const from = target === m ? m.pos.length : 0;
  rock(target, new Rng(piece), r, high, depth, colour, { style, cheap: r < 0.24, sink: 0.55 });
  pin?.(target.pos, from);
  if (target !== m) m.push().reset().merge(fracture(target, piece + 712, r, colour)).pop();
}
