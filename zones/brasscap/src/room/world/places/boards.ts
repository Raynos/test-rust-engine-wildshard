// A painted board that stands or hangs free. The page all lettering is on
// (props/prints.ts) has no wood in it and shows from both its sides: a board
// hung without a back is mirror writing to whoever comes from behind it.
import { shade } from '../../chars/build.ts';
import type { MeshBuilder } from '../../chars/build.ts';
import type { Dresser, SignStyle } from '../dress.ts';
import { tbox } from '../props/joinery.ts';
import { WOOD } from '../props/town.ts';

/**
 * A board `w` by `h`, its face in the plane `z` and looking along +z, on a
 * plank of its own; `both` letters its back too, and otherwise two battens
 * show there. signs.world.test.ts looks behind every board in the zone.
 */
export function nameBoard(d: Dresser, m: MeshBuilder, text: string, x: number, y: number, z: number, w: number, h: number, style: SignStyle = {}, both = false): void {
  const T = 0.05;
  tbox(m, x, y, z - 0.006 - T / 2, w + 0.1, h + 0.1, T, shade(WOOD.dark, 0.8));
  d.sign(m, text, x, y, z, w, h, style);
  if (both) {
    m.push().translate(x, 0, z - 0.012 - T).rotate(0, Math.PI, 0);
    d.sign(m, text, 0, y, 0, w, h, style);
    m.pop();
  } else for (const s of [-1, 1]) tbox(m, x + s * w * 0.33, y, z - 0.026 - T, 0.09, h * 0.92, 0.04, shade(WOOD.dark, 0.95));
}
