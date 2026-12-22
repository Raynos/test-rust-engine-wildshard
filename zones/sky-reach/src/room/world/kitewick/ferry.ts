import { C } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { V } from './craft.ts';
import { ferryRails } from './ferryRails.ts';
import { ferryHull } from './ferryHull.ts';
import { airFrame } from './ferryRig.ts';
import { ferryShipment, signalMast } from './shipment.ts';
import { bellShelter, hangClapper } from './ferryBell.ts';
export { ringFerryBell } from './ferryBell.ts';

/** Local +Z and −Z are both boarding ends. Keep the original walk deck
 * 8.4 × 16.6 m and both rails aligned with the route docking point. */
export function makeEastFerry(z: Zone) {
  const L = 8.3; // half length
  const W = 4.2; // half beam
  const { node, plat } = z.mover('ferry', (k) => {
    const b = k.b;
    bellShelter(k);
    ferryHull(k);
    ferryRails(k);
    for (const s of [-1, 1]) {
      // lift fans
      b.push().translate(s * (W + 1.3), -0.6, -L + 2.5);
      b.cyl(1.0, 1.0, 0.3, 12, { color: [0xd8a23a, 0xffe090], kind: 7 });
      b.cyl(0.8, 0.8, 0.34, 12, { color: [0x7ae8ff, 0xd0fbff], kind: 4, emissive: 1.6 });
      b.pop();
      b.beam(V(s * W, -0.6, -L + 2.5), V(s * (W + 0.6), -0.6, -L + 2.5), 0.3, { color: C.timber });
    }
    k.at(-2.28, 0, -4.8, 0.3).crate(0.9).crate(0.7, 1.0, 0, 0.2, 0.3).barrel(0.2, 0, 1.2);
    k.at(0, 0, 0, 0);
    airFrame(k);
    signalMast(k);
  }, 'wood');
  hangClapper(z, node);
  ferryShipment(z, node);
  return { node, plat };
}
