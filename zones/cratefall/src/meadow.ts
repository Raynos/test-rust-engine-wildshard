// The meadow: the room draws 134,000 cards in two rings round the eye (world/grass.ts). Here it is a field that the engine grows from the room's own map.
import { BufferAttribute, BufferGeometry, Mesh, type Material, type Texture } from 'three';
import type { Zone } from '@engine2/sdk';
import { raw } from './maps.ts';
import { rng } from './chance.ts';
import { mouth } from './ways.ts';
import type { buildRoom } from './build-room.ts';

/** Which painted plant stands on each card of the four tufts: 0 and 2 leafy, 1 in seed, 3 in flower. */
const TUFTS = [[0, 0, 2], [0, 2, 1], [2, 0, 0], [0, 1, 3]];
const LOW = .22, HIGH = 1.05;
export function meadow(zone: Zone, room: Awaited<ReturnType<typeof buildRoom>>, noise: Texture, m: Material): void {
  const r = rng('meadow'), terrain = room.terrain as any, ground = raw(terrain.colorMap), n = raw(noise), smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const clump = (x: number, z: number): number => { const i = Math.floor((x * .045 - Math.floor(x * .045)) * n.width), j = Math.floor((z * .045 - Math.floor(z * .045)) * n.height); return n.data[(j * n.width + i) * 4 + 1] / 255; };
  const shapes = TUFTS.map((cells, k) => {
    const P: number[] = [], N: number[] = [], U: number[] = [], Y: number[] = [], S: number[] = [], I: number[] = [];
    cells.forEach((cell, i) => {
      const a = (i + r() * .6) / cells.length * Math.PI, c = Math.cos(a), s = Math.sin(a), ox = (r() - .5) * .5, oz = (r() - .5) * .5, tall = (cell === 1 ? 1.12 : cell === 2 ? .81 : 1) * (.8 + .35 * r()), wide = 1.1 + .4 * r(), profile = r() < .5 ? 0 : 1, flip = r() < .5 ? 1 : -1, lean = .1 + .18 * r(), base = P.length / 3;
      for (let v = 0; v < 6; v++) {
        const x = v % 2 ? .5 : -.5, y = Math.floor(v / 2) / 2, face = a + x * .82 + y * .3, l = 1 / Math.hypot(1, .68 + .48 * y);
        P.push(ox + c * x * wide - s * y * y * lean, y * tall - .03, oz + s * x * wide + c * y * y * lean); N.push(Math.cos(face) * l, (.68 + .48 * y) * l, Math.sin(face) * l);
        U.push((cell + .5 + x * flip * .96) / 4, (profile + .003 + .994 * y) * .5); Y.push(y); S.push(cell);
      }
      for (let v = 0; v < 4; v += 2) I.push(base + v, base + v + 1, base + v + 3, base + v, base + v + 3, base + v + 2);
    });
    const g = new BufferGeometry(), put = (name: string, a: number[], size: number): void => void g.setAttribute(name, new BufferAttribute(Float32Array.from(a), size));
    put('position', P, 3); put('normal', N, 3); put('uv', U, 2); put('aUp', Y, 1); put('aSeed', S, 1); put('color', Array(P.length).fill(1), 3); g.setIndex(I);
    const mesh = new Mesh(g, m); mesh.name = `tuft ${k}`; return mesh;
  });
  zone.field('meadow', shapes, {
    casts: false, perM2: 7, reach: 130, size: [LOW, HIGH], step: 1, upright: .9, height: (x, z) => terrain.h(x, z), density: (x, z) => (Math.max(Math.abs(x), Math.abs(z)) > 249 || mouth(x, z, 1) ? 0 : terrain.grassAt(x, z)),
    tall: (x, z) => { const a = terrain.grassAt(x, z), c = clump(x, z); return Math.min(1, Math.max(0, (.68 * (.85 + .6 * c) * (.7 + .5 * a) * (.42 + .48 * smooth(.19, .75, a)) * (.82 + .27 * c) - LOW) / (HIGH - LOW))); },
    tint: (x, z) => { const i = Math.min(ground.width - 1, Math.max(0, Math.floor((x + 250) / 500 * ground.width))), j = Math.min(ground.height - 1, Math.max(0, Math.floor((z + 250) / 500 * ground.height))), o = (j * ground.width + i) * 4; return [0, 1, 2].map((k) => (ground.data[o + k] / 255) ** 2.2) as [number, number, number]; },
  });
}
