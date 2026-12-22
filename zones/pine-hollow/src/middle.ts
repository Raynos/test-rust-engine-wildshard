// What stands for a tree or a cliff from about 200 m on, when the full one leaves.
import { BufferAttribute, BufferGeometry } from 'three';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';

/** Sprays round a spruce, from its foot to its tip. */
const TIERS = [7, 7, 7, 7, 7, 7, 7, 7, 6, 6, 6, 5, 5, 4, 3, 3];
const TURN = 0.381966, WIDE = 0.5, DROP = 0.079;

/**
 * A spruce in 94 wide sprays of two triangles, fitted to a full crown: each points out from the trunk, hangs a little, and
 * has the colour of the boughs it stands for. The shape is the one the cook gives smaller conifers by itself
 * (docs/research/codex-nalati-trees.md); on trees as tall as these it would take that only from 1 km on. Fewer, wider sprays
 * cost more, not less: the cook simplifies wide ones later.
 * `cell` is where one spray lies in the picture: left, foot, width, height.
 */
export function wideSprays(near: BufferGeometry, cell: readonly number[]): BufferGeometry {
  const p = near.getAttribute('position'), c = near.getAttribute('color'), n = p.count;
  near.computeBoundingBox();
  const { min, max } = near.boundingBox!, mid = [(min.x + max.x) / 2, (min.z + max.z) / 2], half = [(max.x - min.x) / 2, (max.z - min.z) / 2], tall = max.y - min.y;
  const high = Float64Array.from({ length: n }, (_, i) => (p.getY(i) - min.y) / tall), out = Float64Array.from({ length: n }, (_, i) => Math.hypot((p.getX(i) - mid[0]) / half[0], (p.getZ(i) - mid[1]) / half[1]));
  /** How far the crown reaches at a height: past nine tenths of its points. */
  const radius = (h: number): number => { const r = [...out].filter((_, i) => Math.abs(high[i] - h) < 0.06).sort((a, b) => a - b); return Math.min(1.1, Math.max(0.08, r[Math.floor(r.length * 0.9)] ?? 0.5)); };
  /** The mean colour of the outer boughs round a place. */
  const colour = (x: number, y: number, z: number): number[] => {
    const close = Array.from({ length: n }, (_, i) => ({ i, d: ((p.getX(i) - x) ** 2 + (p.getZ(i) - z) ** 2) / half[0] ** 2 + (4 * (p.getY(i) - y) / tall) ** 2 })).sort((a, b) => a.d - b.d || a.i - b.i).slice(0, 48);
    return [0, 1, 2].map((k) => close.reduce((s, { i }) => s + c.getComponent(i, k), 0) / close.length);
  };
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], wind: number[] = [], index: number[] = [];
  TIERS.forEach((count, j) => {
    const h = (j + 0.19) / TIERS.length, reach = radius(h);
    for (let k = 0; k < count; k++) {
      const angle = Math.PI * 2 * (k / count + TURN * j + 0.023 * Math.sin(j * 5.7)), dir = [Math.cos(angle), Math.sin(angle)], side = [-dir[1], dir[0]];
      const roll = Math.sin(k * 8.336 + j * 12.78 + dir[1] * 3), size = Math.min(reach * 1.08, 1.22 * (1 - h) ** 0.7), y = Math.min(0.952, Math.max(0.016, h + 0.01 * roll));
      const lift = j === TIERS.length - 1 ? 1 - y : Math.min(DROP * (1 + 0.16 * dir[0]), 0.99 - y);
      const at = (along: number, across: number, rise: number, u: number, v: number, sway: number): void => {
        const x = mid[0] + half[0] * (dir[0] * along + side[0] * across) * size, z = mid[1] + half[1] * (dir[1] * along + side[1] * across) * size, up = min.y + tall * (y + rise);
        const normal = [dir[0] * 0.6 + side[0] * across * 0.5, 0.8, dir[1] * 0.6 + side[1] * across * 0.5], l = Math.hypot(...normal);
        pos.push(x, up, z); nor.push(...normal.map((q) => q / l)); uv.push(cell[0] + cell[2] * u, cell[1] + cell[3] * v); col.push(...colour(x, up, z)); wind.push(sway);
      };
      const a = pos.length / 3;
      at(0.01, 0, lift, 0.5, 0.02, 0.2); at(0.53, -WIDE, 0.022 + 0.029 * roll, 0.02, 0.55, 0.8); at(1.02 + 0.06 * roll, 0, 0.009, 0.5, 0.98, 1.2); at(0.57, WIDE, 0.018 - 0.028 * roll, 0.98, 0.57, 0.8);
      index.push(a, a + 1, a + 2, a, a + 2, a + 3);
    }
  });
  const g = new BufferGeometry(), set = (name: string, list: number[], size: number): void => { g.setAttribute(name, new BufferAttribute(new Float32Array(list), size)); };
  set('position', pos, 3); set('normal', nor, 3); set('uv', uv, 2); set('color', col, 3); set('aWind', wind, 1); set('outline', pos, 3); g.setIndex(index);
  return g;
}

/**
 * A rock in about `points` points, a little inside the full one, which hides it close by. The cook stops at 60,000 triangles
 * for all copies of a model, and leaves each cliff 1,000 of them out to 2 km.
 */
export async function plainRock(full: BufferGeometry, points: number): Promise<BufferGeometry> {
  const g = await new SimplifyModifier().modify(full, full.getAttribute('position').count - points), p = g.getAttribute('position'), n = g.getAttribute('normal');
  g.computeBoundingSphere(); const inside = g.boundingSphere!.radius * 0.03;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) - n.getX(i) * inside, p.getY(i) - n.getY(i) * inside, p.getZ(i) - n.getZ(i) * inside);
  return g;
}
