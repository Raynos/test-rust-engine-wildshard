/** The steep edge of a stepping stone can hold trailing plants, even when
 * all its dry ground is needed for a landing. The lee side is warmer and
 * carries the flowers. Exposed flanks have bare quartz or threads of rust. */
import { DynamicDrawUsage, Mesh, Vector3 } from 'three';
import { canopy } from '../render/canopy.ts';
import { SPRIG } from '../render/leafAtlas.ts';
import { LAYER_SHADOW } from '../../cuts/engine.ts';
import { propMaterial } from '../render/materials.ts';
import { KIND } from '../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../util/meshBuilder.ts';
import { noise2 } from '../util/noise.ts';
import { Rng } from '../util/rng.ts';
import type { Island, Tier } from './island.ts';
import { cliffPoint } from './scarps.ts';
import type { World } from './world.ts';

type P = Vector3;
type Colour = [number, number];
type Habitat = { bark: number; blade: Colour; tip: Colour; quartz: Colour };
const growth: Record<Tier, Habitat> = {
  low: { bark: 0x522d36, blade: [0x13423a, 0x67ad79], tip: [0xdb583e, 0xffbd74], quartz: [0x75596b, 0xf4a168] },
  road: { bark: 0x593830, blade: [0x245335, 0x96bd45], tip: [0xac4647, 0xf78a67], quartz: [0x73504c, 0xdd9871] },
  high: { bark: 0x563333, blade: [0x535128, 0xdf9e2c], tip: [0xaf3831, 0xf46d3e], quartz: [0x826462, 0xecc377] },
  crown: { bark: 0x373044, blade: [0x395152, 0xc2b37b], tip: [0x70618a, 0xecbdaf], quartz: [0x4d5170, 0xa6d4d0] },
};

function lean(p: P, angle: number, w: number, h: number) {
  return new Vector3(p.x + Math.cos(angle) * w, p.y + h, p.z + Math.sin(angle) * w);
}

function frond(b: MeshBuilder, p: P, a: number, len: number, rise: number, width: number, color: Colour) {
  const tip = lean(p, a, len, rise);
  const mid = lean(p, a, len * 0.424, rise * 0.517 + len * 0.236);
  const star: Paint = { color, kind: KIND.foliage, sway: 0.117, sss: 0.69 };
  const left = lean(mid, a + Math.PI / 2, width, 0);
  const right = lean(mid, a - Math.PI / 2, 0.884 * width, width * 0.47);
  const centre = lean(mid, a, len * 0.032, width * 0.591);
  b.quad(left, tip, centre, p, star, true);
  b.quad(right, p, centre, tip, star, true);
}

function leaves(b: MeshBuilder, r: Rng, p: P, a: number, size: number, leaf: Colour, n: number) {
  for (let i = 0; i < n; i++) {
    frond(
      b,
      p,
      a + (r.next() - 0.5) * 3.518,
      r.range(0.39, 0.89) * size,
      r.range(-0.78, 0.41) * size,
      r.range(0.094, 0.221) * size,
      leaf,
    );
  }
}

/** Three to six facets of milky quartz caught between two strata.
 * Their broad end is buried in a measured face of the wall. */
function crystal(b: MeshBuilder, r: Rng, p: P, angle: number, len: number, w: number, color: Colour) {
  const base = p;
  const root = lean(p, angle, len * r.range(0.041, 0.26), -len * 0.659);
  const tip = lean(root, angle + r.range(-0.48, 0.48), w * 0.192, -len * 0.341);
  const n = r.int(4, 6);
  const sides: Paint = { color, kind: KIND.rock, ao: [0.81, 0.59] };
  const edge: Paint = { color: color[1], ao: 0.81 };
  for (let j = 0; j < n; j++) {
    const x = angle + (Math.PI * 2 * j) / n,
      y = angle + (Math.PI * 2 * (j + 1)) / n;
    const v = lean(root, x, w * 0.68, w * 0.24 * Math.sin(x - angle));
    const u = lean(root, y, w * 0.68, w * 0.24 * Math.sin(y - angle));
    const lip = lean(base, x, w, -w * 0.26);
    const next = lean(base, y, w, -w * 0.26);
    b.quad(lip, next, u, v, sides);
    b.tri(lip, base, next, sides);
    b.tri(v, u, tip, edge);
  }
}

/** Bracket fungi in the shade of the lower decks. */
function shelf(b: MeshBuilder, r: Rng, p: P, angle: number, size: number, pal: Habitat) {
  const centre = lean(p, angle, size * 0.31, 0.027);
  const crown = lean(centre, angle, -size * 0.083, size * 0.373);
  const glaze: Paint = { color: pal.tip, kind: KIND.foliage, sss: 0.52 };
  const gill: Paint = { color: [0xa94c3b, 0xffe2af], sss: 0.74 };
  const offset = r.range(-0.18, 0.24);
  let prev = lean(centre, angle + offset, (1 + 0.13 * Math.cos(7 * 2.2)) * size, 0.017);
  for (let i = 1; i <= 7; i++) {
    const next = lean(centre, angle + offset + (i * Math.PI * 2) / 7, (1 + 0.13 * Math.cos(i * 2.2)) * size, 0.017);
    b.tri(prev, crown, next, glaze);
    b.tri(next, lean(centre, angle, -size * 0.18, -size * 0.234), prev, gill);
    prev = next;
  }
}

interface Sample {
  x: number;
  y: number;
  z: number;
  start: number;
  far: number;
  mid: number;
  near: number;
  to: number;
}
export interface Colony {
  b: MeshBuilder;
  samples: Sample[];
}

export function colonise(land: Colony, isl: Island, leavesBatch: MeshBuilder) {
  const { b } = land;
  const d = isl.def;
  const r = new Rng(d.seed * 5839 + 15);
  const pal = growth[d.tier];
  const face = { ...isl.flank, pos: isl.colliderVerts };
  const size = Math.min(1.73, d.r * r.range(0.319, 0.76));
  const x = r.range(0, face.segments);
  const shoot = cliffPoint(face, x, 0.32);
  const side = Math.atan2(shoot.z - d.z, shoot.x - d.x);
  const wet = noise2(d.x * 0.061, d.z * 0.039, (d.seed % 3) + 1247) + r.range(-0.46, 0.4);
  const forest = wet > (d.tier === 'road' ? -0.29 : d.tier === 'low' ? -0.14 : 0.17);
  const low = d.tier === 'low';
  const bed = x + face.segments * r.range(0.23, 0.718);
  const origin = cliffPoint(face, bed, 1.869);
  const a = Math.atan2(origin.z - d.z, origin.x - d.x);
  const mineral = !forest || r.chance(0.397);
  const pendants = r.range(0.832, 1.804) * size;
  const leavesAt = lean(shoot, side, 0.263 * size, -0.25 * size);
  const fork = lean(leavesAt, side - 0.746, 0.427 * size, -1.25 * size);
  const vine = lean(fork, side + 0.681, 0.263 * size, -size * r.range(0.927, 1.772));
  const start = b.triangleCount * 3;
  const bark: Paint = { color: pal.bark, grain: true };
  const plume = canopy(leavesBatch);
  const layer = new Rng(d.seed * 119);
  const normal = lean(new Vector3(), side, 1, 0.1);
  const billow = low ? 0x8ed385 : d.tier === 'high' ? 0xf1af3a : 0xadce56;
  for (let k = 0; k < (forest ? 8 : 3); k++) {
    const root = cliffPoint(face, x + layer.range(-0.88, 1.29), layer.range(0.06, 0.29));
    const l = layer.range(0.44, 1.18) * size;
    const to = lean(root, side + layer.range(-1.39, 1.59), l * 0.58, l * layer.range(-1.29, 0.47));
    plume.spray(
      root,
      to,
      l * 0.93,
      k % 2 ? 1.07 : -0.446,
      normal,
      billow,
      0.89,
      k % 3 ? SPRIG.ivy : SPRIG.willow,
      0.25,
      0,
      0.25,
    );
  }
  if (forest) {
    b.pole(shoot, leavesAt, size * 0.136, 3, bark, size * 0.081);
    b.pole(leavesAt, fork, size * 0.082, 3, bark, size * 0.033);
    b.pole(fork, vine, size * 0.033, 3, bark, size * 0.006);
    for (let k = 0; k < 6; k++) {
      const node = k === 0 ? shoot : leavesAt.clone().lerp(fork, layer.range(0, 0.86));
      const n = lean(
        node,
        side + layer.range(-1.76, 1.811),
        size * layer.range(0.27, 0.72),
        size * layer.range(-1.26, 0.18),
      );
      plume.spray(
        node,
        n,
        size * 0.87,
        layer.range(-1.2, 1.2),
        normal,
        k % 2 ? billow : pal.blade[1],
        0.827,
        k % 3 ? SPRIG.ivy : SPRIG.willow,
        0.34,
        0,
        0.18,
      );
    }
  }
  if (mineral) crystal(b, r, origin, a, pendants, 0.247 * size, pal.quartz);
  if (low) shelf(b, r, shoot, side, 0.54 * size, pal);
  const far = b.triangleCount * 3;
  if (mineral) {
    // The vein enters the wall as a comb of smaller grains on either
    // side of the main fracture. Keep their broad ends on the surface.
    for (let k = 0; k < 4; k++) {
      const pt = cliffPoint(face, bed + 0.267 * (k - 1.39), 1.82 + r.range(-0.15, 0.41));
      crystal(b, r, pt, a - 0.59 + k * 0.441, r.range(0.23, 0.78) * pendants, r.range(0.08, 0.211) * size, pal.quartz);
    }
  }
  if (low) {
    for (let k = 0; k < 3; k++)
      shelf(b, r, cliffPoint(face, x + r.range(-0.55, 0.81), r.range(0.7, 2.11)), side, r.range(0.217, 0.467) * size, pal);
  }
  if (forest) {
    leaves(b, r, vine, side + 0.21, size * 0.227, pal.tip, 3);
    const farSide = cliffPoint(face, x + 1.178, 0.59);
    const fall = lean(farSide, side + 0.4, size * 0.331, -size);
    b.pole(farSide, fall, size * 0.051, 3, bark, size * 0.016);
    leaves(b, r, fall, side - 0.174, size * 0.442, pal.blade, 3);
  }
  leaves(b, r, shoot, side, size * 0.458, pal.blade, 3);
  const mid = b.triangleCount * 3;
  for (let k = 0; k < 3; k++) {
    const p = cliffPoint(face, x + r.range(-0.96, 1.7), r.range(0.13, 0.582));
    leaves(b, r, p, side, size * 0.34, k % 3 === 0 ? pal.tip : pal.blade, 3);
  }
  if (mineral)
    for (let k = 0; k < 5; k++) {
      const vein = cliffPoint(face, bed + r.range(-0.97, 0.91), r.range(1.19, 2.478));
      crystal(b, r, vein, a + layer.range(-1.1, 1.15), size * r.range(0.125, 0.37), size * 0.059, pal.quartz);
    }
  if (forest)
    for (let k = 0; k < 5; k++) {
      const v = (k + 0.25) / 5;
      const spot = v < 0.5 ? leavesAt.clone().lerp(fork, v * 2) : fork.clone().lerp(vine, v * 2 - 1);
      leaves(b, r, spot, side + 2.12 * k, size * 0.275, k % 4 === 1 ? pal.tip : pal.blade, 3);
    }
  land.samples.push({ x: d.x, y: d.y - d.r, z: d.z, start, far, mid, near: b.triangleCount * 3, to: -1 });
}

/** Keep all ornaments in a single mesh. Change the index range only
 * after a stone has crossed one of the three detail boundaries. */
export function gardensOfTheAir({ b, samples }: Colony, world: World) {
  if (!samples.length) return;
  const geo = b.build();
  const index = geo.index!.setUsage(DynamicDrawUsage);
  const mesh = new Mesh(geo, propMaterial());
  mesh.name = 'Reach • quartz seams and hanging gardens';
  mesh.matrixAutoUpdate = false;
  mesh.layers.enable(LAYER_SHADOW);
  world.group.add(mesh);
  const out = index.array as Uint16Array | Uint32Array;
  const stored = out.slice();
  const last = new Vector3(Infinity, Infinity, Infinity);
  world.onView.push((eye) => {
    if (last.distanceToSquared(eye) < 4) return;
    last.copy(eye);
    let dirty = false;
    for (const s of samples) {
      const x = eye.x - s.x,
        y = eye.y - s.y,
        z = eye.z - s.z;
      const d = x * x + y * y + z * z;
      const to = d < 36 * 36 ? s.near : d < 88 * 88 ? s.mid : d < 186 * 186 ? s.far : s.start;
      if (s.to !== to) {
        s.to = to;
        dirty = true;
      }
    }
    if (!dirty) return;
    let used = 0;
    for (const s of samples) {
      for (let i = s.start; i < s.to; i++) out[used++] = stored[i];
    }
    geo.setDrawRange(0, used);
    if (used > 0) {
      index.clearUpdateRanges();
      index.addUpdateRange(0, used);
      index.needsUpdate = true;
    }
    mesh.visible = used > 0;
  });
}
