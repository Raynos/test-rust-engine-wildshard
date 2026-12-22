/** Kitewick is built directly in metres, +Z toward the front of a shop.
 * The deck carries all the axes used for drawing, collision and the crew. */
import { Group, Mesh, Vector3 } from 'three';
import { LAYER_SHADOW } from '../../../cuts/engine.ts';
import { propMaterial, propMaterialDouble } from '../../render/materials.ts';
import { hexRgb, KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import type { Kit } from '../kit.ts';
import { packDetails } from '../artDistance.ts';
import type { TierSwitch } from '../artDistance.ts';

export const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const PI = Math.PI;
export const TAU = PI * 2;
export const SIDES = [-1, 1] as const;
export const P = {
  soot: 0x472738, oak: 0x754338, cedar: 0xab5940, amber: 0xe99b47,
  red: 0xcf4032, brick: 0x9e3841, plum: 0x713251, ivory: 0xffe7b0,
  sail: 0xf2bd73, petal: 0xef8671, chalk: 0xf9d8ad, green: 0x749045,
  oil: 0x593540, iron: 0x665060, gold: 0xf8bc50, gleam: 0xffde80,
};
export const brass: Paint = { color: [0xb36432, P.gleam], kind: KIND.metal, ao: [0.8, 1] };
export const beam: Paint = { color: [P.soot, P.oak], grain: true, ao: [0.75, 1] };
export const redwood: Paint = { color: [P.oak, P.cedar], grain: true, ao: [0.76, 1] };
export const hemp: Paint = { color: [0xb77a4c, 0xf2bc80] };
export const ease = (lo: number, hi: number, x: number) => {
  const f = Math.min(1, Math.max(0, (x - lo) / (hi - lo)));
  return f * f * (3 - 2 * f);
};
/** Drop is the length of topmast drawn back into the belfry in metres. */
export type RigPose = (time: number, unfurl: number, wind: number, drop?: number) => void;
export type Pose = (time: number, unfurl: number, wind: number) => void;

/** Cloth in horizontal rows, A to B dropping from the pinned edge.
 * Both adjacent courses use the same wind weight at the seam. */
export function panel(b: MeshBuilder, a: Vector3, c: Vector3, d: Vector3, e: Vector3,
  color: number, startWeight: number, endWeight: number, transmission = 0.54): void {
  const n = c.clone().sub(a).cross(d.clone().sub(a)).transformDirection(b.m);
  const [r, g, bl] = hexRgb(color);
  const start = b.vertexCount;
  for (const p of [a, c, d, e]) {
    const q = p.clone().applyMatrix4(b.m);
    const w = p === a || p === e ? startWeight : endWeight;
    b.rawVertex(q.x, q.y, q.z, n.x, n.y, n.z, r, g, bl, p === a || p === e ? 0.91 : 1,
      KIND.plain, w, 0, transmission, undefined, 16);
  }
  b.rawTri(start, start + 1, start + 2);
  b.rawTri(start, start + 2, start + 3);
}

/** Give a vertical length of linen the same wind weight on each face.
 * It can stay in the single-sided street batch even with a free hem. */
export function laundry(b: MeshBuilder, a: Vector3, c: Vector3, d: Vector3, e: Vector3,
  color: number, pinned: number, loose: number): void {
  panel(b, a, c, d, e, color, pinned, loose, .64);
  panel(b, e, d, c, a, color, pinned, loose, .64);
}

/** Bake the two material buckets once. All local occlusion travels with its prop. */
export function bake(parent: Group, k: Kit, name: string, shadow = true, levels?: TierSwitch[]): Group {
  const g = new Group();
  g.name = name;
  parent.add(g);
  for (const b of [k.b, k.cloth]) {
    if (b.isEmpty()) continue;
    const m = new Mesh(b.build(), b === k.b ? propMaterial() : propMaterialDouble());
    if (levels) levels.push(packDetails(b, m.geometry));
    m.name = name + (b === k.b ? ' • wood' : ' • linen');
    if (shadow) m.layers.enable(LAYER_SHADOW);
    g.add(m);
  }
  return g;
}

const worn = [0xbf7954, 0xb9724c, 0xcc885c, 0xbd784e, 0xc98960, 0xd58c59];
const inlay = [0xc59166, 0xd09c76, 0xdda57a, 0xd29764, 0xdba16b, 0xdb9e72];
/** A single shelf of floorboards. The length is along X, top face at Y=0.
 * True gaps let a sliver of the island show through on lift. The long edges
 * roll through a small chamfer, catching the sun across the grain. */
export function boards(b: MeshBuilder, width: number, depth: number, seed: number, bright = false, row = 0.39): void {
  const rng = new Rng(seed);
  const rows = Math.round(depth / row), h = depth / rows;
  const palette = bright ? inlay : worn;
  const grain = Math.abs(b.m.elements[0]) >= Math.abs(b.m.elements[2]) ? 'x' : 'z';
  for (let i = 0; i < rows; i++) {
    const z = -depth / 2 + i * h;
    let x = -width / 2;
    while (x < width / 2 - 0.001) {
      const length = x + 6 >= width / 2 ? width / 2 - x : rng.range(x === -width / 2 ? 1.3 : 3.1, 5.2);
      const tone = rng.chance(0.06) ? 0xe7b580 : rng.pick(palette);
      const [r, g, bl] = hexRgb(tone);
      // Straight sides and shared end caps. Avoid triangulating flat boards
      // as a fan, which shimmers along the grazing sun direction.
      const bot = -0.16, bevel = 0.021;
      const profile = [
        [0.006, bot, -1, 0, 0.56], [0.006, -bevel, -0.82, 0.57, 0.94],
        [0.006 + bevel, 0, 0, 1, 1.04], [h - 0.012, 0, 0, 1, 1],
        [h - 0.012, 0, 1, 0, 0.82], [h - 0.012, bot, 1, 0, 0.55],
        [h - 0.012, bot, 0, -1, 0.72], [0.006, bot, 0, -1, 0.72],
      ];
      const start = b.vertexCount;
      for (const [u, y, nz, ny, value] of profile) {
        const n = V(0, ny, nz).transformDirection(b.m);
        for (const tx of [x + 0.006, x + length - 0.006]) {
          const p = V(tx, y, z + u).applyMatrix4(b.m);
          b.rawVertex(p.x, p.y, p.z, n.x, n.y, n.z, r * value, g * value, bl * value, 1, KIND.plain, 0, 0, 0, grain);
        }
      }
      for (const j of [0, 1, 2, 4, 6]) {
        const a = start + j * 2;
        b.rawTri(a, a + 2, a + 1);
        b.rawTri(a + 2, a + 3, a + 1);
      }
      b.rawTri(start, start + 10, start + 6);
      b.rawTri(start, start + 6, start + 4);
      b.rawTri(start + 1, start + 7, start + 11);
      b.rawTri(start + 1, start + 5, start + 7);
      x += length;
    }
  }
}

/** Curved rigging with a single coloured beating at each eye. */
export function stay(b: MeshBuilder, a: Vector3, c: Vector3, sag: number, r = 0.04, paint = hemp, n = 8): void {
  let prev = a;
  for (let j = 1; j <= n; j++) {
    const t = j / n;
    const p = a.clone().lerp(c, t);
    p.y -= 4 * sag * t * (1 - t);
    b.pole(prev, p, r, 5, paint);
    prev = p;
  }
}

/** An open-bell section. The doubled lip and internal shadow are visible from street level. */
export function bell(b: MeshBuilder, x: number, y: number, z: number, scale: number): void {
  b.push().translate(x, y, z).scale(scale);
  b.lathe([[0.03, 0.71], [0.27, 0.54], [0.33, 0.26], [0.5, 0], [0.53, 0],
    [0.54, 0.06], [0.43, 0.18], [0.34, 0.53], [0.25, 0.67], [0.09, 0.73], [0.09, 0.8], [0.001, 0.8]],
    scale > 1 ? 16 : 9, brass);
  b.cyl(.417,.429,.031,scale > 1 ? 16 : 9,{color:P.brick},0,.283,0,true);
  b.cyl(0.03, 0.04, 0.61, 5, beam, 0, -0.05, 0);
  b.blob(0.09, 0.11, 0.09, 0, { color: P.iron }, 0, -0.06, 0);
  b.pop();
}
