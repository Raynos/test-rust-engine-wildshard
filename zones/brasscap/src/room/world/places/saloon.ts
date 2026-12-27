// The fitted furniture and what people left on the tables, in the frame
// of the room. The walkable shell, work spots and lights belong to rooms.ts.
import { levelOf } from '../props/packs.ts';
import { hash1 } from '../../core/noise.ts';
import { mixCol } from '../../chars/build.ts';
import { pane, quad } from '../props/joinery.ts';
import { books, oilLamp } from './furniture.ts';
import type { RoomCtx } from './rooms.ts';

type Tint = number | readonly [number, number, number];

export function saloonKit({ m, d }: RoomCtx) {
  // A room has a mesh of its own without the outdoor pack field. Use its
  // current matrix, including any table turn, and no shade on the dirt below.
  // In the absence of this download, leave the original built-ins in place.
  const ready = d.packs.ready && !!levelOf('mirror_bar', 2);
  const fit = (name: string, x = 0, y = 0, z = 0, yaw = 0, tint: Tint = 1, height = 1): boolean => {
    if (!ready) return false;
    m.push().translate(x, y, z).rotate(0, yaw, 0).scale(1, height, 1);
    d.packs.add(name, m.matrix(), { tint, bare: true });
    m.pop();
    return true;
  };

  function cabinet(): boolean {
    if (!fit('mirror_bar')) return false;
    const rows: Tint[] = [[0.76, 0.93, 1.03], [1.16, 0.93, 0.72], [0.81, 1.09, 0.95]];
    for (const s of [-1, 1]) {
      rows.forEach((colour, i) => fit('bottle_shelf', 1.939 * s, 1.135 + 0.517 * i, 0.209, 0, colour));
      fit('preserves', 1.14 * s, 1.008, 0.392, 0.31 * s, s < 0 ? [1, 0.26, 0.17] : [1, 0.82, 0.21]);
    }
    return true;
  }

  function counter(): boolean {
    if (!fit('long_bar')) return false;
    // The two lamps are 3.4 m apart. A brush of light runs across each
    // board, broken at the joints and drawn out on its worn front lip.
    m.grainPush(1, 1, 0, 0);
    for (let i = 0; i < 5; i++) {
      const z = 0.171 - i * 0.16;
      const y = 1.092;
      const walnut = [0x623723, 0x573020, 0x653421, 0x532a1b, 0x623624][i]!;
      const at = (x: number) => {
        const d = Math.min(Math.abs(x - 1.6), Math.abs(x + 1.8));
        return mixCol(walnut, 0xfab65c, Math.exp(-d * d * 11) * (0.18 + 0.21 * hash1(i + 73)));
      };
      const xs = [-3.67, -2.54, -2.04, -1.8, -1.56, -1, 0.89, 1.36, 1.6, 1.84, 2.34, 3.67];
      for (let j = 1; j < xs.length; j++) {
        const a = xs[j - 1]!, b = xs[j]!;
        quad(m, [a, y, z], [b, y, z], [b, y, z - 0.155], [a, y, z - 0.155], at(a), at(b), at(b), at(a), 0.14);
        const t = z - 0.031 - 0.085 * hash1(j * 31 + i);
        quad(m, [a, y + 0.002, t], [b, y + 0.002, t + 0.004], [b, y + 0.002, t - 0.005], [a, y + 0.002, t - 0.009],
          at(a), mixCol(at(b), 0x240f0b, 0.48), at(b), at(a));
      }
    }
    pane(m, -3.675, 3.675, 1.061, 1.083, 0.192, 0x764126, 0xd9954c);
    m.grainPop();
    return true;
  }

  function upright(): boolean {
    if (!fit('shot_piano')) return false;
    m.grainPush(1, 1, 0, 0);
    pane(m, -0.775, 0.775, 1.324, 1.338, 0.433, 0x834724, 0xc98546);
    pane(m, -0.74, 0.74, 0.676, 0.689, 0.615, 0x75411f, 0xc68542);
    for (let i = 0; i < 20; i++) {
      const x = (i % 2 ? 0.11 : -0.54) + hash1(i + 7) * 0.17;
      const y = 0.938 + 0.218 * hash1(i + 4);
      pane(m, x, x + 0.151 + hash1(i) * 0.087, y, y + 0.004, 0.397, 0x3d1b13, 0x744528);
    }
    m.grainPop();
    oilLamp(m, 0.55, 1.345, 0.2, 0.9);
    books(m, -0.5, 1.345, 0.2, 2, 6);
    return true;
  }

  function table(cards: boolean): boolean {
    if (!fit('pedestal_table')) return false;
    // A ring of polished timber left around the green baize.
    if (cards) m.cyl(0, 0.768, 0.771, 0, 0.472, 0.472, 16, 0x22543e);
    return true;
  }

  return { fit, cabinet, counter, upright, table };
}
