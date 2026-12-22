import type { Zone } from '../zone.ts';
import { P, SIDES, V, beam, boards, hemp, redwood } from './craft.ts';
import { envelope } from './envelope.ts';

/** Bartleby's travelling workshop. The two wing rails and rear wall move
 * with the deck. Leave a broad step onto the +Z lip and two side aisles. */
export function makeMerchantBalloon(z: Zone) {
  const id = 'kitewick';
  const base = z.pt(id, 26, 31);
  z.h.world.addClearing(id, base.x, base.z, 6);
  const rig = z.mover('merchant_balloon', (k) => {
    const b = k.b;
    boards(b, 6.4, 6.8, 7341);
    b.box(6.48, 0.32, 6.86, beam, 0, -0.31, 0);
    b.box(5.76, 0.71, 6.169, redwood, 0, -0.807, 0);
    b.box(6.27, 1.023, 0.196, redwood, 0, 0.504, -3.241);
    k.walk.box(6.4, 0.38, 6.8, { color: 0 }, 0, -0.19, 0);
    k.solid(0, 0.509, -3.246, 3.103, 0.523, 0.104);
    for (const s of SIDES) {
      b.box(0.181, 1.023, 6.559, redwood, s * 3.061, 0.504, 0);
      b.box(1.589, 1.023, 0.176, redwood, s * 2.288, 0.504, 3.194);
      k.solid(s * 3.063, 0.509, 0, 0.101, 0.523, 3.291);
      k.solid(s * 2.288, 0.509, 3.194, 0.803, 0.523, 0.096);
      for (const t of SIDES) {
        b.beam(V(s * 3.16, 1.01, t * 3.13), V(s * 2.23, 7.819, t * 2.34), 0.061, hemp);
      }
      k.lantern(s * 1.579, 1.331, 3.206, 1.16);
    }
    b.box(2.593, 0.811, 0.719, redwood, 0, 0.401, -0.131);
    b.box(2.683, 0.118, 0.799, beam, 0, 0.871, -0.13);
    k.solid(0, 0.46, -0.13, 1.315, 0.46, 0.38);
    envelope(k, 10.5, 4.2, 5, 4.2, P.red, P.ivory, 'pear');
  }, 'wood');
  rig.node.name = 'Bartleby • travelling workshop';
  rig.node.position.copy(base);
  rig.node.rotation.y = 0.5;
  rig.plat.sync(1 / 60, false);
  return { ...rig, base };
}
