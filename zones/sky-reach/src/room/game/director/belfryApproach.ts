import { Vector3 } from 'three';
import { catchNet } from '../../world/kitewick/orchard.ts';
import type { Zone } from '../../world/zone.ts';

/** A late rider can drop below the main wind and still find a landing and a way up. */
export function installBelfryRecovery(zone: Zone): void {
  const id = 'belfry_west_net';
  const net = new Vector3(58, 79, 103);
  const vent = net.clone().add(new Vector3(-2.4, 0.05, 0));
  const ledge = zone.pt('sunken_belfry', -19, -1, 0.45);
  zone.h.sites.set(id, net);
  zone.h.sites.set('belfry_west_net_vent', vent);
  zone.h.sites.set('belfry_west_net_exit', ledge);
  zone.ways.addFloor(id, 'the Belfry’s lower net', net, 3.2, { airLanding: true });
  zone.h.physics.addBox(net.x, net.y - 0.14, net.z, 4.55, 0.14, 3.05, 0, { surface: 'wood' });
  zone.h.world.addClearing('sunken_belfry', ledge.x, ledge.z, 3.5);
  zone.h.world.clearFlyingRocks([net, vent.clone().lerp(ledge, 0.45).add(new Vector3(0, 22, 0)), ledge], 6);
  zone.piece((kit) => {
    catchNet(kit, net);
    zone.ventAt(kit.at(vent.x, vent.y, vent.z), vent, ledge, 22, 2.4, {
      id: 'vent:belfry_west_net-belfry', from: id, to: 'sunken_belfry', noun: 'Recovery vent',
    });
  }, false);
}
