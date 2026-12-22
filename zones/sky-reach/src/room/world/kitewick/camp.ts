/** Facing +Z in each local frame. The keepers can step inside their
 * pavilion. At the smaller pitches the cot or counter fills the door. */
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { keeper } from '../camp/keeper.ts';
import { sleeper } from '../camp/sleeper.ts';
import { watch } from '../camp/watch.ts';
import { bone, honey, ink, oak, plain, wine } from '../camp/thread.ts';
import { PI, SIDES, TAU, V } from './craft.ts';

export type Tent = 'keeper' | 'porter' | 'smuggler' | 'trader' | 'lookout';

export function pavilion(k: Kit, tent: Tent, color: number, s: number): void {
  k.b.push().scale(s);
  k.cloth.push().scale(s);
  const fittings = detail(k.b, 'throughMid');
  const silk = detail(k.cloth, 'throughMid');
  switch (tent) {
    case 'keeper': keeper(k, color, s); break;
    case 'smuggler':
    case 'porter': sleeper(k, color, s, tent === 'porter'); break;
    case 'lookout':
    case 'trader': watch(k, color, s, tent === 'trader'); break;
  }
  silk();
  fittings();
  silhouette(k, tent, color);
  k.b.pop();
  k.cloth.pop();
}

/** Keep roofs, wall pattern and the dark of the door from the next
 * island. This shares both draw calls with the close work. */
function silhouette(k: Kit, tent: Tent, color: number): void {
  const { b, cloth: c } = k;
  const opaque = detail(b, 'far'), cloth = detail(c, 'far');
  const dye = plain(color, 0);
  switch (tent) {
    case 'keeper': {
      b.cyl(1.88, 1.93, 2.48, 10, plain(bone), 0, -.35, 0);
      b.cyl(1.943, 1.948, .561, 10, plain(0x266168), 0, -.216, 0);
      b.cyl(2.14, 2.225, .307, 10, plain(wine), 0, 1.942, 0);
      for (let i = 0; i < 10; i++) {
        const a = i * TAU / 10, t = a + TAU / 10;
        c.tri(V(0, 3.69, 0), V(Math.sin(a) * 2.225, 2.25, Math.cos(a) * 2.225),
          V(Math.sin(t) * 2.225, 2.25, Math.cos(t) * 2.225), i % 2 ? dye : plain(0xcd4560));
      }
      b.cyl(.061, .271, .679, 6, plain(honey), 0, 3.378, 0);
      c.tri(V(0, 4.066, 0), V(0, 3.71, 0), V(1.122, 3.74, 0), dye);
      break;
    }
    case 'smuggler':
    case 'porter': {
      const edge = (i: number, t: number) => {
        const a = PI * 1.08 * (i / 10 - .5);
        return V(1.681 * Math.sin(a), 2.313 * Math.cos(a), t);
      };
      for (let i = 0; i < 10; i++) {
        for (const t of [-1.58, 1.529]) c.tri(V(0, -.343, t), edge(i, t), edge(i + 1, t), dye);
        const cuts = [-1.768, -1.437, -.914, 1.059, 1.575, 1.974];
        for (let j = 0; j < cuts.length - 1; j++) {
          c.quad(edge(i, cuts[j]), edge(i + 1, cuts[j]), edge(i + 1, cuts[j + 1]), edge(i, cuts[j + 1]),
            j % 2 ? plain(tent === 'porter' ? bone : honey) : dye);
        }
      }
      break;
    }
    case 'lookout':
    case 'trader': {
      const trader = tent === 'trader';
      const peak = trader ? 2.45 : 2.71;
      const eave = trader ? 2.397 : 2.016;
      b.box(3.051, 2.126, 3.15, dye, 0, .689, 0);
      for (const d of SIDES) {
        c.quad(V(0, peak, -1.794), V(0, peak, eave), V(1.889 * d, 1.58, eave), V(1.889 * d, 1.58, -1.794), dye);
        c.tri(V(0, peak, d * 1.583), V(-1.735, 1.651, d * 1.583), V(1.735, 1.651, d * 1.583), plain(trader ? bone : wine));
      }
      if (!trader) {
        b.cyl(.056, .069, 1.55, 5, oak, 0, 2.458, -.97);
        c.tri(V(0, 4.04, -.97), V(0, 3.52, -.97), V(.14, 4.027, -2.862), dye);
      }
      break;
    }
  }
  c.quad(V(-.434, 1.719, 1.882), V(.434, 1.719, 1.882), V(.81, .018, 1.921), V(-.81, .018, 1.921), plain(ink));
  cloth();
  opaque();
}
