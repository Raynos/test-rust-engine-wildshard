import type { Group } from 'three';
import type { Zone } from '../zone.ts';
import type { MovingPlatform } from '../../../cuts/types.ts';
import { rigCanvas } from './canvas.ts';
import { returnVent } from './vent.ts';
import { shutter, pivot } from './louvers.ts';
import { SIDES, ease } from '../kitewick/craft.ts';
import { hinge, lowerYard, yardPitch } from './yard.ts';

function advance(fraction: number, open: boolean, duration: number, dt: number): number {
  if (!dt) return open ? 1 : 0;
  return Math.min(1, Math.max(0, fraction + (open ? dt : -dt) / duration));
}

/** Sync after the main hull. A whole-ship reveal or restore is a pose,
 * so it never imparts the hidden berth's velocity to a rider. */
export function installGullGear(z: Zone, ship: Group, platform: MovingPlatform) {
  const yard = z.mover('gull_lower_yard', lowerYard);
  yard.node.name = 'Lower yard • port gangway';
  ship.add(yard.node);
  yard.node.position.copy(hinge);
  const laths = SIDES.map(s => {
    const part = z.mover(s < 0 ? 'gull_port_hatch' : 'gull_starboard_hatch', (k) => shutter(k, s));
    part.node.name = s < 0 ? 'Hold • port louver' : 'Hold • starboard louver';
    ship.add(part.node);
    part.node.position.copy(pivot(s));
    return part;
  });
  const trim = rigCanvas(z, ship);
  const vent = returnVent(z, ship, platform);
  let bridge = 0, aperture = 0, hidden = false;
  return (dt: number) => {
    if (dt && hidden && !ship.visible) return;
    hidden = !ship.visible;
    const rpg = z.ctx?.rpg;
    bridge = advance(bridge, !!rpg?.flag('gull_yard'), 1.268, dt);
    const swing = ease(0, 1, bridge);
    yard.node.rotation.x = 1.031 + (yardPitch - 1.031) * swing;
    yard.plat.sync(dt || 1 / 60, !!dt);
    aperture = advance(aperture, !!rpg?.flag('gull_louvers'), 1.264, dt);
    for (let i = 0; i < 2; i++) {
      const panel = laths[i];
      panel.node.rotation.z = -SIDES[i] * ease(i * 0.173, 0.829 + 0.171 * i, aperture) * 1.631;
      panel.plat.sync(dt || 1 / 60, !!dt);
    }
    trim(dt, bridge);
    vent(ease(0, 1, aperture), dt);
  };
}
