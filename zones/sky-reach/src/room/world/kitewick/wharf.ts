import { C, ROOFS } from '../kit.ts';
import { dispatchBoard } from './dispatch.ts';
import { piling, semaphore, treads } from './shipyard.ts';
import type { Zone } from '../zone.ts';
import { cradle } from './mooring.ts';
import { PI, P, SIDES, V } from './craft.ts';

export const KITEWICK_RAMP_HALF_WIDTH = 2.64;

/** Slipway stays on stone. Walkable surface is a single continuous slope,
 * with the top course ending flush against the timber town at X=±25. */
function approach(z: Zone, side: number): void {
  const start = z.pt('kitewick', side * 39, 0, -0.32);
  const k = z.kit('kitewick').at(start.x, start.y, start.z, -side * PI / 2);
  const bank = z.isl('kitewick');
  const b = k.b, rise = 258 - start.y;
  const run = 14.08, w = KITEWICK_RAMP_HALF_WIDTH;
  const length = Math.hypot(rise, run);
  // Match the planks' depth so a side approach meets a face and the wharf keeps its tall underpass.
  const timber = { color: P.oak };
  k.walk.push().rotateX(-Math.atan2(rise, run)).box(2 * w, 0.16, length, timber, 0, -0.08, length / 2);
  k.walk.pop();
  // The stone climbs further under the west ramp. Close the taper up to
  // the first cross-section with full standing clearance.
  const open = side < 0 ? 8.5 : 5.5;
  const bottom = -2;
  const underside = rise * open / run - 0.12;
  k.walk.quad(V(-w, bottom, 0), V(-w, bottom, open), V(-w, underside, open), V(-w, -0.12, 0), timber);
  k.walk.quad(V(w, -0.12, 0), V(w, underside, open), V(w, bottom, open), V(w, bottom, 0), timber);
  k.walk.quad(V(w, underside, open), V(-w, underside, open), V(-w, bottom, open), V(w, bottom, open), timber);
  treads(b, rise, run, w);
  for (const s of SIDES) {
    const x = s * (w - 0.12);
    for (let j = 1; j <= 4; j++) {
      const y = j * rise / 4, depth = j * run / 4 - 0.23;
      const foot = k.world(x, 0, depth);
      const ground = bank.topY(foot.x, foot.z) ?? bank.def.y;
      piling(b, x, y, depth, j, rise, run, ground - start.y);
      if (s > 0 && j === 1) semaphore(z, k, side, x, y, depth);
      if (j === 4) k.lantern(x, y + 1.35, depth, 1.88);
    }
  }
}

export function oldWharf(z: Zone): void {
  const id = 'kitewick';
  const kw = z.isl(id).def;
  z.h.world.addClearing(id, kw.x, kw.z, 29);
  for (const s of SIDES) {
    z.h.world.addClearing(id, kw.x + s * 33, kw.z, 9);
    approach(z, s);
  }
  // The crystal points under the keel. Turn arrivals towards the west
  // stairs, with the road in front of them and the market up on the right.
  z.shrine(id, -9.5, 22.5, id, 60, 2.2, 'Kitewick Shrine', -2.1);
  z.site('kitewick_return', z.pt(id, 39, 0), 0, -PI / 2);
  cradle(z);

  // Spyglass on its old hill above the Goatfell vent.
  const look = z.put(id, -6, -33, 0, 3.4);
  look.lookoutTower(7.2, 2.1);
  look.kite(0, 14.13, 0, 8.5, 16.2, 5, P.red, P.ivory, 1.43);
  look.kite(0, 14.13, 0, 4.1, 13.4, 8.3, P.amber, P.plum, 1.06);

  // The old Eastgate ferry berth stays put even on the long voyages.
  const dock = z.rim(id, 400, kw.z + 3, 0.9);
  z.h.world.addClearing(id, dock.x - 4, dock.z, 7);
  z.kit(id).at(dock.x - 1.5, dock.y + 0.25, dock.z, PI / 2).pier(19, 5);
  z.kit(id).at(dock.x + 17.5, dock.y + 0.25, dock.z - 6).pier(12, 4.2, false);
  z.put(id, 43.5, -5.5, z.face(43.5, -5.5, 46, 3), 4).cottage(z.rng, { w: 4.4, d: 3.8, floors: 1, roof: ROOFS[0], sign: C.sky, chimney: false });
  const cargo = z.put(id, 47, 8.5, 0.3, 2.4);
  cargo.crate(0.9).crate(0.7, 1, 0, 0.3, 0.4).crate(0.6, 0.15, 0.9, 0.1, 0.2).barrel(-1.1, 0, 0.5).barrel(-1.5, 0, -0.4, 0.85).sack(0.6, 0, -0.9);
  z.put(id, 41, 6.5, 2.4).lampPost(3.6);
  z.put(id, 48.5, -1.2, 0).signpost([
    ['FERRY', 24, 4.2, 0x96502f], ['KITEWICK', -48.5, 1.2, 0x923b35],
  ]);
  z.site('kitewick_dock', V(dock.x - 3, dock.y + 0.3, dock.z), 13, PI / 2, 10);
  z.site('kitewick_ferry', V(dock.x + 17.5, dock.y + 0.25, dock.z), 0);
  dispatchBoard(z, dock.x + 17.5, dock.y + 0.25, dock.z);
  z.npc('corwin', id, 45.2, 1.2, z.face(45.2, 1.2, 30, 2));
  const fl = z.kit(id).at(dock.x - 1.5, dock.y + 0.25, dock.z, PI / 2);
  for (let i = 0; i < 4; i++) {
    fl.banner(2.4, 2.6, 3 + i * 4.6, 0.5, 1.1, [C.red, C.mustard, C.teal, C.rose][i], 0xfff0d8, PI / 2);
    fl.b.cyl(0.03, 0.03, 1.5, 4, { color: C.timber }, 2.4, 1.2, 3 + i * 4.6);
  }
}
