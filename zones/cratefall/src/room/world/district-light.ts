import { Color } from 'three';
import { damp, smooth } from '../core/util.ts';
import { BAND_GATES, bandAt, inTown } from './layout.ts';

function palette(key: number, fill: number, air: number, depth: number) {
  return { key: new Color(key), fill: new Color(fill), air: new Color(air), depth };
}

// The same sun crosses the yard. The bounce and suspended material vary
// with the ground, from sea spray at the docks to iron dust at the furnace.
const districts = [
  palette(0xffe7c7, 0x8fb8e2, 0x9ac4df, 1.06), // Brasswick, blue slate
  palette(0xffeac0, 0x98c6d6, 0xb7d9d9, 0.91), // sunlit hay
  palette(0xfff2dc, 0x72becb, 0x83cbcf, 1.32), // salt air
  palette(0xffddae, 0x9eabea, 0xa6afdf, 0.78), // dry high terraces
  palette(0xffb481, 0xb19c9e, 0xe3986d, 1.58), // furnace dust
  palette(0xffd5b4, 0x94a7bb, 0xb69c96, 1.18), // iron filings
  palette(0xe6eeff, 0x91a0eb, 0x879ccc, 1.38), // charged haze
  palette(0xffe7b6, 0x8cbfcb, 0x8dc4c7, 1.08), // western lake
];

export class DistrictLight {
  private current = palette(0, 0, 0, 1);
  private crossing = palette(0, 0, 0, 1);
  private fresh = true;

  // Blend across the nine metres either side of a gate before damping.
  // A step back and forth on the threshold used to change the target for
  // the whole valley. Taper into the banks outside the road opening.
  private target(x: number, z: number) {
    const id = bandAt(x, z)?.id;
    if (id === undefined) return districts[inTown(x, z, 6) ? 0 : 7];
    const here = districts[id];
    for (const gate of BAND_GATES) {
      if (gate.from !== id && gate.to !== id) continue;
      const dx = Math.abs(x - gate.x), dz = Math.abs(z - gate.z);
      const along = gate.axis === 'x' ? dx : dz;
      const across = gate.axis === 'x' ? dz : dx;
      if (along >= 9 || across >= gate.half + 5) continue;
      const other = districts[id === gate.from ? gate.to : gate.from];
      const t = smooth(9, -9, along) * smooth(gate.half + 5, gate.half, across);
      const c = this.crossing;
      c.key.lerpColors(here.key, other.key, t);
      c.fill.lerpColors(here.fill, other.fill, t);
      c.air.lerpColors(here.air, other.air, t);
      c.depth = here.depth + (other.depth - here.depth) * t;
      return c;
    }
    return here;
  }

  sample(x: number, z: number, dt: number) {
    const target = this.target(x, z);
    const t = this.fresh ? 1 : damp(0, 1, 0.64, dt);
    this.fresh = false;
    const c = this.current;
    c.key.lerp(target.key, t);
    c.fill.lerp(target.fill, t);
    c.air.lerp(target.air, t);
    c.depth += (target.depth - c.depth) * t;
    return c;
  }
}
