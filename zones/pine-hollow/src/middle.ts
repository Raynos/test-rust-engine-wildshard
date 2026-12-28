// What stands for a tree or a cliff from about 200 m on, when the full one leaves.
import { BufferAttribute, BufferGeometry, Vector3, type Matrix4 } from 'three';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';

/** Sprays round a spruce, from its foot up, and how many such rings would reach its top: the last place is the closed tip's. */
const TIERS = [7, 7, 7, 7, 7, 7, 7, 7, 6, 6, 6, 5, 5, 4, 3], LEVELS = 16;
const TURN = 0.381966, WIDE = 0.5, DROP = 0.079;
/** How big these sprays are against the outline of the full crown, from the foot to the tip. They cover as much then as its many small ones do at that height, for this crown takes over from it in one go. */
const FIT = [0.9, 1.08, 1.2, 1.14, 0.96, 0.7, 0.62, 0.56, 0.6];

/** A crown from its lists. */
function built(pos: number[], nor: number[], uv: number[], col: number[], wind: number[], index: number[]): BufferGeometry {
  const g = new BufferGeometry(), set = (name: string, list: number[], size: number): void => { g.setAttribute(name, new BufferAttribute(new Float32Array(list), size)); };
  set('position', pos, 3); set('normal', nor, 3); set('uv', uv, 2); set('color', col, 3); set('aWind', wind, 1); set('outline', pos, 3); g.setIndex(index);
  return g;
}

/** What a stand-in is fitted to: a full crown's middle, size, outline and colours. */
function crownOf(near: BufferGeometry) {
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
  return { min, mid, half, tall, radius, colour };
}

/**
 * A spruce in 91 wide sprays of two triangles and the full crown's own tip, fitted to that crown: each points out from the trunk, hangs a little, and
 * has the colour of the boughs it stands for. The shape is the one the cook gives smaller conifers by itself
 * (docs/research/codex-nalati-trees.md); on trees as tall as these it would take that only from 1 km on. Fewer, wider sprays
 * cost more, not less: the cook simplifies wide ones later.
 * `cell` is where one spray lies in the picture: left, foot, width, height.
 */
export function wideSprays(near: BufferGeometry, cell: readonly number[]): BufferGeometry {
  const { min, half, tall, radius, colour } = crownOf(near), high = near.getAttribute('position'), from = near.index!;
  // The closed tip is the full crown's own: the sprays that reach its top. The rings stand round the trunk, which leads from the foot to that tip.
  const tip = Array.from({ length: from.count / 3 }, (_, t) => [0, 1, 2].map((k) => from.getX(t * 3 + k))).filter((t) => Math.max(...t.map((i) => high.getY(i))) > min.y + 0.97 * tall), used = [...new Set(tip.flat())];
  const top = [high.getX.bind(high), high.getZ.bind(high)].map((v) => used.reduce((sum, i) => sum + v(i), 0) / used.length);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], wind: number[] = [], index: number[] = [];
  TIERS.forEach((count, j) => {
    const h = (j + 0.19) / LEVELS, axis = top.map((v) => v * h), reach = radius(h), f = h * (FIT.length - 1), fit = FIT[Math.floor(f)] + (FIT[Math.floor(f) + 1] - FIT[Math.floor(f)]) * (f % 1);
    for (let k = 0; k < count; k++) {
      const angle = Math.PI * 2 * (k / count + TURN * j + 0.023 * Math.sin(j * 5.7)), dir = [Math.cos(angle), Math.sin(angle)], side = [-dir[1], dir[0]];
      const roll = Math.sin(k * 8.336 + j * 12.78 + dir[1] * 3), size = Math.min(reach * 1.08, 1.22 * (1 - h) ** 0.7) * fit, y = Math.min(0.952, Math.max(0.016, h + 0.01 * roll));
      const lift = Math.min(DROP * (1 + 0.16 * dir[0]), 0.99 - y);
      const at = (along: number, across: number, rise: number, u: number, v: number, sway: number): void => {
        const x = axis[0] + half[0] * (dir[0] * along + side[0] * across) * size, z = axis[1] + half[1] * (dir[1] * along + side[1] * across) * size, up = min.y + tall * (y + rise);
        const normal = [dir[0] * 0.6 + side[0] * across * 0.5, 0.8, dir[1] * 0.6 + side[1] * across * 0.5], l = Math.hypot(...normal);
        pos.push(x, up, z); nor.push(...normal.map((q) => q / l)); uv.push(cell[0] + cell[2] * u, cell[1] + cell[3] * v); col.push(...colour(x, up, z)); wind.push(sway);
      };
      const a = pos.length / 3;
      at(0.01, 0, lift, 0.5, 0.02, 0.2); at(0.53, -WIDE, 0.022 + 0.029 * roll, 0.02, 0.55, 0.8); at(1.02 + 0.06 * roll, 0, 0.009, 0.5, 0.98, 1.2); at(0.57, WIDE, 0.018 - 0.028 * roll, 0.98, 0.57, 0.8);
      index.push(a, a + 1, a + 2, a, a + 2, a + 3);
    }
  });
  const made = built(pos, nor, uv, col, wind, index), first = pos.length / 3;
  for (const [name, a] of Object.entries(made.attributes)) made.setAttribute(name, new BufferAttribute(Float32Array.from([...a.array, ...used.flatMap((i) => Array.from({ length: a.itemSize }, (_, k) => near.getAttribute(name).getComponent(i, k)))]), a.itemSize));
  made.setIndex([...index, ...tip.flat().map((i) => first + used.indexOf(i))]);
  return made;
}

/** Rings of boughs in a far tree and sprays round each, and how blunt its tip is: 0.7 for a spruce, less for a round crown. */
export interface Rings { rings: number; round: number; blunt: number; /** Its share of the full crown's width. */ wide?: number }
/**
 * A tree for 500 m and more: rings of boughs, one above the other. Eight rings of six are 56 points and 55
 * triangles, so the whole crown fits one cluster, which holds 64 points; separate sprays take seven. The rings have to hang
 * together: the cook puts loose pieces in one cluster only within 10 m of each other.
 */
export function boughRings(near: BufferGeometry, cell: readonly number[], { rings, round, blunt, wide = 1 }: Rings): BufferGeometry {
  const { min, mid, half, tall, radius, colour } = crownOf(near), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], wind: number[] = [], index: number[] = [];
  for (let j = 0; j < rings; j++) {
    const h = (j + 0.1) / rings, reach = Math.min(radius(h + 0.02), 1.15 * (1 - h) ** blunt) * wide, top = Math.min(1, h + 1.45 / rings), first = pos.length / 3;
    const at = (dx: number, dz: number, size: number, y: number, u: number, v: number, sway: number): void => {
      const x = mid[0] + half[0] * dx * size, z = mid[1] + half[1] * dz * size, up = min.y + tall * y, l = Math.hypot(0.6 * Math.hypot(dx, dz), 0.8);
      pos.push(x, up, z); nor.push(dx * 0.6 / l, 0.8 / l, dz * 0.6 / l); uv.push(cell[0] + cell[2] * u, cell[1] + cell[3] * v); col.push(...colour(x, up, z)); wind.push(sway);
    };
    at(0, 0, 0, top, 0.5, 0.02, 0.2);
    // Every other point lies further out and lower, or the rim would be a plain hexagon.
    for (let k = 0; k < round; k++) { const a = Math.PI * 2 * (k / round + TURN * j), out = k % 2 === 0; at(Math.cos(a), Math.sin(a), reach * (out ? 1.08 : 0.84), h + (out ? 0 : 0.03), out ? 0.02 : 0.98, 0.94, 1); }
    for (let k = 0; k < round; k++) index.push(first, first + 1 + (k + 1) % round, first + 1 + k);
    // A fin from this ring's middle to the one below, out of sight.
    if (j) index.push(first, first - round - 1, first + 1);
  }
  return built(pos, nor, uv, col, wind, index);
}

/** The mean colour of a species' needles in the picture, by its cover, in linear light: pine, spruce, birch. */
const NEEDLES = [[0.1167, 0.1713, 0.0565], [0.059, 0.0826, 0.0207], [0.0978, 0.1546, 0.0385]];
/** Metres between the points of the distant forest. The trees stand about 8 m apart. */
const GRID = 5.5;
export interface Stand { crown: BufferGeometry; sp: number; at: Matrix4[] }
/** The sheet lies inside the crowns, lower and narrower: from 240 m on the engine draws baked points, and no shader can hide it there. */
const LOWER = 0.06, NARROW = 0.82;
/**
 * All trees from about 1.5 km on, in one sheet over the crowns: a point on every tree's tip that it can hold, the crowns' flanks
 * between them, down to the ground where nothing grows. Loose trees can't be made simpler together, a sheet can: 34,000
 * triangles in cones stayed 950 clusters out to 4 km.
 */
export function distantForest(stands: Stand[], ground: (x: number, z: number) => number, half: number): BufferGeometry {
  const n = Math.round(half * 2 / GRID), step = half * 2 / n, row = n + 1, xs = new Float64Array(row * row), zs = new Float64Array(row * row), tip = new Map<number, number>();
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { xs[j * row + i] = i * step - half; zs[j * row + i] = j * step - half; }
  const trees: { x: number; y: number; z: number; top: number; foot: number; wide: number; reach: (h: number) => number; colour: number[] }[] = [];
  for (const { crown, sp, at } of stands) {
    const { min, mid, half: across, tall, radius, colour } = crownOf(crown), t = NEEDLES[sp], lum = 0.3 * t[0] + 0.59 * t[1] + 0.11 * t[2], bright = Math.min(0.62 + 11 * lum, 1.5) / 1.5;     // (as the shader does with the picture; its own factor is 1.5 here)
    const sides = [0, 1, 2, 3].map((k) => colour(mid[0] + across[0] * 0.6 * Math.cos(k * 1.571), min.y + tall * 0.45, mid[1] + across[1] * 0.6 * Math.sin(k * 1.571))), dye = t.map((v, k) => v * bright * sides.reduce((q, c) => q + c[k], 0) / 4);
    const table = Array.from({ length: 21 }, (_, i) => Math.min(1.1, radius(i / 20)));
    for (const m of at) {
      const p = new Vector3(mid[0], min.y, mid[1]).applyMatrix4(m), q = new Vector3(mid[0], min.y + tall, mid[1]).applyMatrix4(m), size = m.getMaxScaleOnAxis();
      trees.push({ x: q.x, y: p.y, z: q.z, top: q.y - LOWER * (q.y - p.y), foot: p.y, wide: (across[0] + across[1]) / 2 * size * NARROW, reach: (h) => table[Math.round(Math.min(1, Math.max(0, h)) * 20)] * (1 - h * h * h), colour: dye });
    }
  }
  // The highest trees choose first which point they pull to their tip.
  trees.sort((a, b) => b.top - a.top || a.x - b.x);
  trees.forEach((t, k) => {
    const i = Math.round((t.x + half) / step), j = Math.round((t.z + half) / step), at = j * row + i;
    if (i > 0 && j > 0 && i < n && j < n && !tip.has(at)) { tip.set(at, k); xs[at] = t.x; zs[at] = t.z; }
  });
  const cells = new Map<number, number[]>(), CELLS = 12, cell = (x: number, z: number): number => Math.floor((x + 400) / CELLS) * 1000 + Math.floor((z + 400) / CELLS);
  trees.forEach((t, k) => { const w = t.wide * 1.1; for (let a = Math.floor((t.x - w + 400) / CELLS); a <= Math.floor((t.x + w + 400) / CELLS); a++) for (let b = Math.floor((t.z - w + 400) / CELLS); b <= Math.floor((t.z + w + 400) / CELLS); b++) { const id = a * 1000 + b; if (!cells.has(id)) cells.set(id, []); cells.get(id)!.push(k); } });
  const pos = new Float32Array(row * row * 3), col = new Float32Array(row * row * 3), bare = new Uint8Array(row * row);
  for (let at = 0; at < row * row; at++) {
    const x = xs[at], z = zs[at], low = ground(Math.min(half, Math.max(-half, x)), Math.min(half, Math.max(-half, z))) - 1.5; let y = -Infinity, best: number[] | null = null;
    for (const k of cells.get(cell(x, z)) ?? []) {
      const t = trees[k], off = Math.hypot(x - t.x, z - t.z) / t.wide;
      // The highest part of this crown that reaches out so far.
      for (let h = 1; h >= 0; h -= 0.1) if (off <= t.reach(h) + 1e-6) { const up = t.foot + (t.top - t.foot) * h; if (up > y) { y = up; best = t.colour; } break; }
    }
    if (tip.has(at) && trees[tip.get(at)!].top > y) { y = trees[tip.get(at)!].top; best = trees[tip.get(at)!].colour; }
    // The sheet ends on the ground, inside the zone: a cut edge on the border would stand open.
    const i = at % row, j = (at - i) / row; if (y < low || i === 0 || j === 0 || i === n || j === n) { y = low; best = null; }
    if (!best) bare[at] = 1;
    pos.set([x, y, z], at * 3); col.set(best ?? [0, 0, 0], at * 3);
  }
  // Points on the ground take their colour from the crowns beside them.
  for (let at = 0; at < row * row; at++) if (bare[at]) { const i = at % row, j = (at - i) / row; let c = 0; const sum = [0, 0, 0]; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const o = (j + b) * row + i + a; if (i + a < 0 || i + a > n || j + b < 0 || j + b > n || bare[o]) continue; c++; for (let k = 0; k < 3; k++) sum[k] += col[o * 3 + k]; } if (c) col.set(sum.map((v) => v / c), at * 3); }
  const index: number[] = [], used = new Map<number, number>(), id = (at: number): number => { let k = used.get(at); if (k === undefined) used.set(at, (k = used.size)); return k; };
  const face = (a: number, b: number, c: number): void => { if (!(bare[a] && bare[b] && bare[c])) index.push(id(a), id(b), id(c)); };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * row + i, b = a + 1, c = a + row, d = c + 1, up = (k: number): number => pos[k * 3 + 1]; if (up(a) + up(d) > up(b) + up(c)) { face(a, c, d); face(a, d, b); } else { face(a, c, b); face(b, c, d); } }
  const g = new BufferGeometry(), count = used.size, P = new Float32Array(count * 3), C = new Float32Array(count * 3); g.name = 'distant forest';
  for (const [at, k] of used) { P.set(pos.subarray(at * 3, at * 3 + 3), k * 3); C.set(col.subarray(at * 3, at * 3 + 3), k * 3); }
  g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('color', new BufferAttribute(C, 3)); g.setIndex(index); g.computeVertexNormals();
  // Boughs look up more than the sheet does.
  const N = g.getAttribute('normal'), v = new Vector3(); for (let k = 0; k < count; k++) { v.fromBufferAttribute(N, k); v.set(v.x * 0.6, Math.max(0.2, v.y) + 0.6, v.z * 0.6).normalize(); N.setXYZ(k, v.x, v.y, v.z); }
  g.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2), 2)); g.setAttribute('aWind', new BufferAttribute(new Float32Array(count * 4), 4));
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
