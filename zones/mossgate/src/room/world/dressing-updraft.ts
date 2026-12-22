// Where the Updraft Hall's warm wind comes out (src/game/updraftride.ts): its mouth in the quarry pit's floor, and
// the place on the west rim, by Flint, where it sets a rider down. Nothing here has a collider: the mouth is in the
// pit's walked floor and the landing is on the quarry road.
import { mulberry32 } from '../core/math.ts';
import type { PropSet } from '../art/kit.ts';
import { UPDRAFT_FOOT, UPDRAFT_TOP } from '../game/updraftride.ts';
import { ventKerb, windColumn, windRibbons } from './dressing-props.ts';
import type { Heights } from './heights.ts';

export function buildUpdraft(ps: PropSet, H: Heights): void {
  // the mouth: a kerbed vent at the foot of the pit's east wall, the air over it drawn rising, ribbons either side
  {
    // (the ride comes up at the very foot of the wall, where the land is already climbing: the kerb is laid on the
    // first level floor west of that, a step or two out, and the drawn wind leans back to the wall above it)
    const { z } = UPDRAFT_FOOT;
    let x: number = UPDRAFT_FOOT.x;
    while (x > UPDRAFT_FOOT.x - 8 && Math.abs(H.h(x + 2.2, z) - H.h(x - 2.2, z)) > 0.5) x -= 0.5;
    ps.at(x, H.h(x, z), z, 0, 1, () => { ventKerb(ps, 1.9, 9, 5310); windColumn(ps, 13, 1.3, 5311); });
    for (const [dx, dz, s] of [[-3.1, 1.6, 5312], [-2.6, -2.4, 5313]] as const) ps.at(x + dx, H.h(x + dx, z + dz), z + dz, 0.4, 1, () => windRibbons(ps, s));
  }
  // the landing: worn stones laid in a turning line where riders come down, and a ribbon pole on the pit side of it
  {
    const { x, z } = UPDRAFT_TOP, y = H.h(x, z), q = mulberry32(5320);
    for (let i = 0; i < 16; i++) {
      const a = i * 0.72, rr = 0.35 + i * 0.105, px = x + Math.cos(a) * rr, pz = z + Math.sin(a) * rr, s = 0.17 + q() * 0.1;
      ps.leaf.ico(s, 1, [px, H.h(px, pz) - s * 0.05, pz, 0, q() * 6, 0, 1.2, 0.2, 0.9 + q() * 0.3], { color: 0x8a8478, colorTop: i % 3 ? 0xd9d2bc : 0xbdb7a6, lumpy: 0.08, flat: true, seed: 5321 + i });
    }
    // on whichever side of the road the rim stays level
    let best: [number, number] = [x + 3.8, z + 1.8], flat = 1e9;
    for (const [dx, dz] of [[3.8, 1.8], [-3.8, -1.8], [3.2, -3.0], [-3.2, 3.0]] as const) { const d = Math.abs(H.h(x + dx, z + dz) - y); if (d < flat) { flat = d; best = [x + dx, z + dz]; } }
    ps.at(best[0], H.h(best[0], best[1]), best[1], 1.1, 1, () => { windRibbons(ps, 5330); windColumn(ps, 3.2, 0.5, 5331); });
  }
}
