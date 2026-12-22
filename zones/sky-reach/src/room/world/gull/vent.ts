import type { Group } from 'three';
import type { MovingPlatform } from '../../../cuts/types.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { PI, TAU, SIDES, V, brass } from '../kitewick/craft.ts';
import { caption } from '../kitewick/lettering.ts';
import { ash, copper, ice, iron, sun, tar, teal } from './naval.ts';

const seat = V(0, -10.96, -46);
const cleat = V(4.5, -10.95, -47.5);
const landing = V(-8.32, 0.086, -28.7);
const air = [0.41, 1.71, 2.31] as [number, number, number];

/** The catch point is flush with the floor. The actual game uses the
 * same location and the radius marked by the wide bronze band. */
export function louverRing(k: Kit): void {
  const b = k.b;
  b.push().translate(cleat.x, cleat.y, cleat.z);
  b.cyl(0.893, 0.986, 0.087, 24, iron, 0, -0.061, 0);
  b.cyl(0.669, 0.684, 0.022, 24, teal, 0, 0.017, 0);
  b.ring(0.713, 0.061, 6, 24, brass, 0, 0.069, 0);
  b.ring(0.514, 0.036, 5, 24, sun, 0, 0.064, 0);
  b.box(1.109, 0.153, 0.161, copper, 0, 0.122, -0.116);
  for (const s of SIDES) {
    b.box(0.18, 0.174, 0.39, iron, 0.443 * s, 0.138, -0.122);
    b.pole(V(s * 0.501, 0.183, -0.107), V(s * 0.578, 0.183, -0.107), 0.086, 7, brass);
  }
  const near = detail(b, 'near');
  for (let j = 0; j < 16; j++) {
    b.push().rotateY(j * TAU / 16);
    b.cyl(0.029, 0.042, 0.034, 6, brass, 0, 0.026, 0.836);
    b.box(0.036, 0.062, 0.13, copper, 0, 0.032, 0.604);
    b.pop();
  }
  b.push().translate(0, -0.021, 1.241).rotateX(-PI / 2);
  caption(b, 'HAUL', 0.239, 1.303, ash);
  b.pop();
  near();
  b.pop();

  b.push().translate(seat.x, seat.y, seat.z);
  b.cyl(1.977, 2.043, 0.097, 36, iron, 0, -0.104, 0);
  b.ring(1.949, 0.062, 5, 36, copper, 0, 0.004, 0);
  b.cyl(1.674, 1.729, 0.071, 32, tar, 0, -0.061, 0);
  b.ring(1.574, 0.038, 5, 32, brass, 0, 0.023, 0);
  for (let i = 0; i < 16; i++) {
    b.push().rotateY(i * TAU / 16);
    b.box(0.077, 0.036, 0.228, copper, 0, 0.012, 1.781);
    b.tri(V(-0.008, 0.017, 1.514), V(0.542, 0.017, 1.398), V(0.023, 0.017, 0.473), i % 2 ? teal : copper, true);
    b.pop();
  }
  b.cyl(0.552, 0.633, 0.066, 16, copper, 0, 0.018, 0);
  b.ring(0.507, 0.023, 5, 16, brass, 0, 0.081, 0);
  b.pop();
}

/** Visible once the cargo hatch has opened. The turning ship carries the
 * entire gust, landing on the wide forward shoulder of the catwalk. */
export function returnVent(z: Zone, ship: Group, platform: MovingPlatform) {
  const ring = z.piece(({ b }) => {
    b.torus(0.319, 0.084, 8, 22, brass, 0, 0.281, 0);
    b.torus(0.332, 0.021, 5, 22, copper, 0, 0.28, 0.074);
    b.box(0.369, 0.098, 0.197, iron, 0, 0.032, 0);
  });
  ring.name = 'Hold • hauling ring';
  ring.position.copy(cleat).add(V(0, 0.174, -0.117));
  const open = z.piece(({ b }) => {
    b.ring(1.702, 0.047, 5, 32, ice, 0, 0.061, 0);
    for (let i = 0; i < 6; i++) {
      b.push().rotateY(i * TAU / 6);
      b.beam(V(0, 0.06, 1.438), V(-0.221, 0.06, 1.167), 0.071, ice);
      b.beam(V(0, 0.06, 1.438), V(0.221, 0.06, 1.167), 0.071, ice);
      b.pop();
    }
    b.cyl(0.411, 0.422, 0.026, 12, ice, 0, 0.078, 0);
  }, false);
  open.name = 'Hold • open vent';
  open.position.copy(seat);
  open.visible = false;
  ship.add(ring, open);
  const id = 'gull_vent';
  const sites = z.h.sites;
  const source = sites.set(id, seat, { anchor: ship, platform });
  const exit = sites.set('gull_vent_gallery', landing, { anchor: ship, platform });
  const canUse = () => open.visible && ship.visible && !!z.ctx && z.ctx.player.mode === 'foot' && !z.ctx.player.launched;
  sites.addInteractable({
    id, name: 'Gallery Vent', verb: 'Ride', kind: 'object', radius: 1.61, markerY: 0.91, pos: seat, anchor: ship, canUse,
    onUse: () => {
      if (!canUse()) return;
      const { player, fx } = z.ctx!;
      fx.ring(source.pos, 0.44, 2.71, 0.431, air, 0.58);
      player.rideGust(exit.pos, 15.8, 1.84, false, platform);
    },
  });
  let cue = 0, raised = 0;
  return (lift: number, dt: number) => {
    const grask = lift > 0 && lift < 1 || (z.ctx?.rpg.flag('grask_anchor_caught') && !z.ctx?.rpg.flag('boss_defeated:grask'))
      ? z.ctx?.combat.enemies.find((e: any)=>e.kind==='grask'&&e.alive&&e.fx.anchorCaught) : undefined;
    raised = Math.max(0, Math.min(1, raised + (grask?dt*15:-dt*3.1)));
    const jolt=grask ? Math.sin(grask.stateTime*23.8)*Math.exp(-grask.stateTime*4.6) : 0;
    ring.rotation.x = -lift * (1.514-1.17*raised) + .474*jolt;
    open.visible = lift > 0.989 && !!z.ctx?.rpg.flag('boss_defeated:grask');
    if (!open.visible || !ship.visible || !z.ctx || source.pos.distanceToSquared(z.ctx.player.pos) > 46 ** 2) return;
    cue -= dt;
    if (cue <= 0) {
      cue = 1.13;
      z.ctx.fx.pillar(source.pos, air, 6.27, 13);
    }
  };
}
