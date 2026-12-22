import type { Game } from '../../../cuts/types.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { gableRoof, pixelText } from '../props.ts';
import { dynMesh } from './kitA.ts';
import { ASHLAR, BRASS, CHALK, IRON, OAK, SLATE, VERDIGRIS, sheave } from './millwork.ts';

type Point = [number, number, number];
const wood = { color: OAK, layer: T.TIMBER, uvScale: .49 };
const iron = { color: IRON, layer: T.METAL, uvScale: .61 };
const brass = { color: BRASS, layer: T.BRASS, uvScale: .6 };
const masonry = { color: ASHLAR, layer: T.BRICK, uvScale: .82 };
const stone = { color: 0xbeb49d, layer: T.FREESTONE, uvScale: .52 };
const halfPi = Math.PI / 2;

/** A pair of splayed trestle bents carries the cable saddle. All four
 * shoes are seated on their own terrain sample and meet the landing sills. */
export function terminalTrestle(game: Game, station: { x: number; z: number; top: number; s: number }) {
  const g = game.chunks.solid(station.x, station.z), top = station.top, w = station.s;
  g.at(station.x, 0, station.z, 0, () => {
    const feet: Point[] = [];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const x = sx * 3.42, z = sz * 3.28, ground = game.terrain.h(station.x + x, station.z + z);
      const bed = ground + 1.18;
      g.box(1.42, .41, 1.44, { at: [x, ground + .12, z], ...masonry, bevel: .06, col: true });
      g.box(1.10, .82, 1.14, { at: [x, ground + .68, z], ...masonry, col: true });
      g.box(1.23, .18, 1.24, { at: [x, bed - .09, z], ...stone, bevel: .028, col: true });
      g.box(.72, .16, .73, { at: [x, bed + .08, z], ...iron });
      for (const bx of [-.27, .27]) for (const bz of [-.27, .27]) g.cyl(.048, .056, .09, 6, { at: [x + bx, bed + .17, z + bz], ...iron });
      feet.push([x, bed + .15, z]);
    }
    const point = (index: number, t: number): Point => {
      const [x, y, z] = feet[index];
      return [x + (Math.sign(x) * 2.14 - x) * t, y + (top - .48 - y) * t, z + (Math.sign(z) * 2.20 - z) * t];
    };
    for (let leg = 0; leg < 4; leg++) g.beam(point(leg, 0), point(leg, 1), .49, .53, { ...wood, col: true });
    const levels = [.02, .22, .46, .68, .875, .994];
    for (const [a, b] of [[0, 1], [2, 3], [0, 2], [1, 3]]) {
      for (let j = 0; j < levels.length - 1; j++) {
        const lower = levels[j], upper = levels[j + 1];
        g.beam(point(a, upper), point(b, upper), .29, .33, wood);
        const left = (a + j) % 2 === 0 ? a : b, right = left === a ? b : a;
        g.beam(point(left, lower), point(right, upper), .22, .25, wood);
        // The counterbrace is a flat tension strap, with its pins at the same nodes.
        g.beam(point(right, lower), point(left, upper), .067, .082, iron);
      }
    }
    for (let leg = 0; leg < 4; leg++) for (const t of levels) {
      const p = point(leg, t);
      g.box(.59, .195, .61, { at: p, ...iron });
      g.cyl(.081, .081, .67, 8, { at: p, rot: [0, 0, halfPi], ...brass });
    }
    // Deep bridging timbers bear on the heads; the deck is flush with the course trigger.
    for (const x of [-2.14, 2.14]) g.box(.57, .56, w + .17, { at: [x, top - .49, 0], ...wood });
    g.box(w + .12, .40, .44, { at: [0, top - .32, 2.40], ...wood });
    for (const z of [-2.2, -.72, .72, 2.2]) g.box(w + .12, .37, .31, { at: [0, top - .31, z], ...wood });
    const boards = 12, pitch = w / boards;
    for (let j = 0; j < boards; j++) g.box(pitch - .015, .18, w, { at: [(j + .5) * pitch - w / 2, top - .09, 0], color: j % 4 === 2 ? 0x88735c : OAK, layer: T.TIMBER, uvScale: .51 });
    g.colBox(w, .36, w, { at: [0, top - .18, 0] });
    for (const z of [-1.55, 1.43]) for (const x of [-2.22, -1.33, -.43, .47, 1.37, 2.27])
      g.cyl(.036, .037, .012, 7, { at: [x, top + .004, z], ...iron });
    g.at(0, top + .018, -.45, 0, () => {
      g.torus(.76, .025, 6, 34, { rot: [halfPi, 0, 0], ...brass });
      g.push().rotateX(-halfPi); pixelText(g, 'ZIP', .085, { color: CHALK, depth: .012 }); g.pop();
    });
  });
}

/** Crown machinery above the old ZIP_A point. The cable leaves the grooved
 * wheel on its upper tangent and the standing tail is secured to the winding drum. */
export function cableHouse(g: Geo, hs: number, cableYaw: number) {
  const x = .60, z = hs - .20;
  for (const s of [-1, 1]) {
    const px = x + s * 1.70;
    g.box(.57, .13, .65, { at: [px, .065, z - .10], ...iron });
    g.box(.31, 4.14, .36, { at: [px, 2.17, z - .10], ...wood, col: true });
    for (const y of [.31, 2.90, 4.00]) g.box(.36, .12, .42, { at: [px, y, z - .10], ...iron });
    // Backstays and roof knees land outside the swing-in and riding corridors.
    g.beam([px, 3.97, z - .10], [px, .14, z - 1.83], .18, .23, { ...wood, col: true });
    g.box(.48, .18, .55, { at: [px, .09, z - 1.83], ...iron });
    g.beam([px, 3.17, z - .10], [x + s * .99, 3.99, z - .10], .16, .20, wood);
    g.cyl(.092, .092, .40, 8, { at: [px, 3.98, z - .10], rot: [halfPi, 0, 0], ...brass });
  }
  for (const dz of [-.10, -1.06]) g.box(3.99, .29, .29, { at: [x, 4.12, z + dz], ...wood, col: true });
  for (const s of [-1, 1]) g.box(.23, .23, 1.42, { at: [x + s * 1.70, 4.18, z - .57], ...wood });
  for (const side of [-1, 1]) for (const dz of [-.10, -1.06]) {
    g.box(.25, .48, .26, { at: [x + side * 1.70, 4.43, z + dz], ...wood });
    g.box(.29, .11, .30, { at: [x + side * 1.70, 4.36, z + dz], ...iron });
  }
  g.at(x, 4.68, z - .57, halfPi, () => {
    gableRoof(g, 1.50, 4.08, .68, { color: SLATE, trim: OAK, ov: .16, ovG: .16, tiles: true });
    for (const s of [-1, 1]) {
      g.box(4.16, .17, .17, { at: [s * .52, -.019, 0], rot: [0, halfPi, 0], ...wood });
      g.colBox(1.23, .15, 4.39, { at: [s * .455, .196, 0], rot: [0, 0, -s * .736] });
    }
  });
  g.at(x, 0, z, cableYaw, () => {
    const rad = .45, tailRadius = rad + .029, hub = 3.50 - tailRadius;
    g.box(.55, .14, .78, { at: [0, 4.01, -.08], ...iron });
    for (const side of [-1, 1]) {
      const cheek = side * .16;
      g.beam([cheek, 4.08, -.24], [cheek, hub, .01], .095, .13, iron);
      g.beam([cheek, hub, .01], [cheek, 3.98, .19], .075, .10, iron);
    }
    g.at(0, hub, 0, halfPi, () => sheave(g, rad));
    g.colCyl(.44, .16, { at: [0, hub, 0], rot: [0, 0, halfPi] });
    g.cyl(.094, .094, .46, 12, { at: [0, hub, 0], rot: [0, 0, halfPi], ...brass });
    // Tension is taken above head height. The tail wraps the drum and ends
    // in its bolted clamp, leaving the incoming player the full landing width.
    const rope: Point[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI;
      rope.push([0, hub + tailRadius * Math.cos(a), -tailRadius * Math.sin(a)]);
    }
    rope.push([.36, 2.80, -.46], [.86, 3.00, -.85], [1.13, 3.10, -1.02]);
    g.tube(rope, .037, 7, { ...iron, div: 24, curve: false });
    for (const s of [-1, 1]) {
      g.box(.145, .98, .44, { at: [1.11 + s * .34, 3.60, -1.04], ...iron });
      g.cyl(.30, .30, .075, 15, { at: [1.11 + s * .27, 3.12, -1.04], rot: [0, 0, halfPi], ...iron });
    }
    g.cyl(.224, .224, .55, 16, { at: [1.11, 3.12, -1.04], rot: [0, 0, halfPi], ...wood });
    for (let i = 0; i < 6; i++) g.torus(.226, .031, 5, 16, { at: [.90 + i * .079, 3.12, -1.04], rot: [0, halfPi, 0], ...iron });
    g.cyl(.077, .077, .96, 8, { at: [1.13, 3.12, -1.04], rot: [0, 0, halfPi], ...brass });
  });
  // Both sign faces are fastened directly under the weather hood.
  for (const s of [-1, 1]) g.at(x, 4.15, z - .57 + s * 1.02, s < 0 ? Math.PI : 0, () => {
    for (const dx of [-1.60, 1.60]) g.box(.14, .48, .76, { at: [dx, .22, -.31], ...wood });
    g.box(3.55, .52, .12, { color: VERDIGRIS, layer: T.TIMBER, col: true });
    g.at(0, 0, .07, 0, () => pixelText(g, s > 0 ? 'BRASSWICK WIRE' : 'HOLD ON', s > 0 ? .057 : .077, { color: CHALK, emit: .19 }));
    for (const dx of [-1.60, 1.60]) g.cyl(.045, .045, .083, 7, { at: [dx, 0, .051], rot: [halfPi, 0, 0], ...brass });
  });
  // East parapet only. The west and north edges receive the fifth swing.
  for (const zz of [-hs + .10, 0, hs - .10]) {
    g.box(.14, 1.15, .16, { at: [hs - .09, .565, zz], ...wood });
    g.box(.17, .16, .19, { at: [hs - .09, .10, zz], ...iron });
  }
  for (const y of [.49, 1.07]) g.box(.13, .095, 2 * hs - .10, { at: [hs - .09, y, 0], ...wood });
  g.colBox(.14, 1.10, 2 * hs, { at: [hs - .08, .55, 0] });
}

/** Rotating wheels sit on the actual suspended cable. The fixed grip is
 * centred at the height and reach of the existing hanging pose. */
export function cableTrolley() {
  const frame = dynMesh(g => {
    for (const side of [-1, 1]) {
      g.box(.034, .095, .62, { at: [side * .101, .157, 0], ...iron });
      g.beam([side * .101, .177, -.215], [side * .101, -.12, .035], .039, .038, iron);
      g.beam([side * .101, .177, .215], [side * .101, -.12, .035], .039, .038, iron);
      g.box(.034, .15, .04, { at: [side * .115, -.18, .035], ...brass });
    }
    g.cyl(.036, .036, .36, 9, { at: [-.025, -.255, .035], rot: [0, 0, halfPi], color: 0x88745c, layer: T.TIMBER });
  });
  const wheel = dynMesh(g => {
    g.at(0, 0, 0, halfPi, () => sheave(g, .145));
    g.cyl(.035, .035, .225, 8, { rot: [0, 0, halfPi], ...brass });
  });
  const rear = wheel.clone(); frame.add(wheel, rear);
  wheel.position.set(0, .177, -.21); rear.position.set(0, .177, .21);
  return { frame, turn(distance: number) { wheel.rotation.x = rear.rotation.x = distance / .142; } };
}
