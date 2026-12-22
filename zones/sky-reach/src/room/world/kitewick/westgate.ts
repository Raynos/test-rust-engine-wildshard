import { travel } from '../../../travel.ts';
import { dressApproach } from './approach.ts';
import { westernPorch } from './westOffice.ts';
import { gatePlum } from './gatePlum.ts';
import { installOdaKite } from './odaKite.ts';
import { C, ROOFS } from '../kit.ts';
import type { Zone } from '../zone.ts';

export function buildWestgate(z: Zone): void {
  const id = 'westgate';
  const rng = z.rng;
  // the west road comes in through the great arch
  if (!travel.on) z.put(id, -18.5, 0, Math.PI / 2, 6).gateArch(0x287882);
  z.roadOut(id, z.rim(id, -400, z.isl(id).def.z, 0.9), -1, 0);

  z.shrine(id, -8.5, 5.5, 'westgate', 26, 1.2, 'Westgate Shrine');
  // the warden's post: a little guardhouse, a fire, crates off the last cart
  z.put(id, -6, -8.5, 0, 5).cottage(rng, { w: 5.2, d: 4.4, floors: 1, roof: ROOFS[0], sign: C.teal, office: true });
  westernPorch(z.put(id, -6, -8.5));
  z.put(id, 1.5, -6.5, -0.29, 2.28).cart();
  z.put(id, 0.5, 5.5, 0, 2.15).campfire();
  const c = z.put(id, 3.58, -3.92, 0, 1.91);
  c.crate(0.8).crate(0.6, 0.85, 0, 0.1, 0.5).barrel(-0.9, 0, 0.3);
  gatePlum(z);
  if (!travel.on) dressApproach(z);     // its cart track lies under the sky road
  installOdaKite(z);
  z.put(id, 9.1, 5.3, 0, 0.8).signpost([
    ['ORCHARD', 29.9, -2.3, 0xaa4030],
    ['SHRINE', -17.6, 0.2, 0x34666e],
    ['OFFICE', -15.1, -13.8, 0x774047],
  ]);
  z.put(id, -13, 5.1, 0).lampPost();
  z.put(id, -13, -5.1, Math.PI).lampPost();
  z.put(id, 13, 5.5, 0).lampPost();
  z.h.world.addClearing(id, z.isl(id).def.x - 2.5, z.isl(id).def.z - 1.45, 1.89);
  z.npc('oda', id, -2.5, -1.45, 0.5);
  // Face the near end of the first rope. Due east missed its centre
  // by almost two metres, so a steady forward press went over the lip.
  z.start.copy(z.pt(id, -14.5, 0, 0.05));
  const landing = z.pt(id, 20, 1.8);
  z.startYaw = Math.atan2(landing.x - z.start.x, landing.z - z.start.z);
}
