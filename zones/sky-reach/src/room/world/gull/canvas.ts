import type { Group, Mesh } from 'three';
import { SIDES, V, brass, ease, hemp, stay } from '../kitewick/craft.ts';
import { detail } from '../artDistance.ts';
import type { Zone } from '../zone.ts';
import { chestnut, copper, iron, tar } from './naval.ts';
import { sail } from './vela.ts';
import type { Cut } from './vela.ts';

interface Rig extends Cut {
  top: number;
  z: number;
  side: number;
}

export const sails: Rig[] = [
  { shape: 'main', top: 35.887, z: 6.736, half: 15.227, drop: 18.142, port: -0.017, starboard: 0.093, side: 1 },
  { shape: 'aft', top: 27.386, z: -21.809, half: 12.565, drop: 15.739, port: 0.091, starboard: -0.027, side: -1 },
  { shape: 'fore', top: 24.953, z: 32.867, half: 9.679, drop: 7.561, port: -0.019, starboard: 0.03, side: -1 },
];

function yard(z: Zone, ship: Group, rig: Rig) {
  const { half, shape } = rig;
  let release = 0;
  const node = z.piece((k) => {
    const b = k.b;
    release = sail(k.cloth, rig);
    for (const s of SIDES) {
      b.pole(V(0, 0, 0), V((half + 1.17) * s, 0, 0), 0.302, 8, chestnut, 0.144);
      const mid = detail(b, 'throughMid');
      for (const x of [0.71, half * 0.514, half - 0.632, half + 0.914]) {
        const r = 0.363 - x / half * 0.15;
        b.pole(V(s * (x - 0.14), 0, 0), V(s * (x + 0.14), 0, 0), r, 7, x > half ? brass : iron);
      }
      stay(b, V(0, 1.892, -0.42), V(s * (half + 0.741), 0.102, 0), 0.251, 0.061, hemp, 7);
      const close = detail(b, 'near');
      for (let j = 0; j < 9; j++) {
        const x = half * (0.089 + j * 0.111);
        const r = 0.319 - x / half * 0.131;
        b.pole(V(s * (x - 0.051), 0, 0), V(s * (x + 0.051), 0, 0), r, 7, j % 2 ? hemp : copper);
      }
      close();
      mid();
    }
    b.box(1.019, 0.814, 1.193, tar, 0, 0, -0.324);
    b.box(0.537, 0.943, 1.249, copper, 0, 0, -0.316);
  });
  node.name = 'Gull • ' + shape + ' sail';
  ship.add(node);
  node.position.set(0, rig.top, rig.z);
  const cloth = (node.children.at(-1) as Mesh).geometry;
  const full = cloth.index!.count;
  return { node, tear: (open: boolean) => cloth.setDrawRange(0, full - (open ? release : 0)) };
}

/** Spill each sail on a different tack as the crew abandons that
 * deck. The lower edge never crosses the player’s takeoff corridor. */
export function canvasPose(rig: Rig, node: Group, time: number, trim: number, struck: number): void {
  const { shape, top, side } = rig;
  const sway = Math.sin(time * 0.716 + top) * 0.61 + Math.cos(time * 1.614 + top) * 0.39;
  if (shape === 'fore') {
    node.rotation.z = 0.012 * sway;
    node.scale.y = 1 - trim * 0.273 - struck * 0.151;
    return;
  }
  node.rotation.z = side * (0.057 + sway * (0.02 + struck * 0.037) + 0.197 * trim);
  node.rotation.y = side * (0.268 + 0.117 * sway + trim * 0.093);
  node.rotation.x = -0.021 * sway - trim * 0.154;
  node.position.y = top - trim * 2.401 - struck * 3.831;
  node.scale.y = 1 - trim * 0.161 - struck * 0.272;
}

export function rigCanvas(z: Zone, ship: Group) {
  const gear = sails.map(rig => ({ rig, ...yard(z, ship, rig), trim: 0 }));
  let struck = 0;
  return (dt: number, bridge: number) => {
    const rpg = z.ctx?.rpg;
    const advance = (value: number, open: boolean, length: number) =>
      dt ? Math.max(0, Math.min(1, value + (open ? dt : -dt) / length)) : Number(open);
    struck = advance(struck, !!rpg?.flag('boss_defeated:grask'), 3.75);
    for (const g of gear) {
      const shape = g.rig.shape;
      g.trim = shape === 'fore' ? bridge
        : advance(g.trim, !!rpg?.flag(shape === 'main' ? 'gull_deck' : 'gull_gundeck'), 2.39);
      g.tear(shape === 'main' ? g.trim > 0.671 : shape === 'aft' && struck > 0.377);
      canvasPose(g.rig, g.node, z.time, ease(0, 1, g.trim), ease(0, 1, struck));
    }
  };
}
