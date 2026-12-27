import * as T from 'three';
import { MeshBuilder, shade } from './build.ts';
import type { Skin } from './build.ts';
import { hide, smooth } from './creature.ts';
import { point, sections, sides } from './creaturesLod.ts';
import type { Slice } from './creaturesLod.ts';
import { makeLit } from '../render/lit.ts';
import { castsDynamic } from '../render/shadows.ts';
import { atmo } from '../render/atmosphere.ts';
import type { Dresser } from '../world/dress.ts';

export type Stock = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  pose: 'graze' | 'stand' | 'lie';
  old: boolean;
  hide: number;
  /** Solid, belted, pied or smoky. Unspecified cattle vary by herd index. */
  pattern?: 0 | 1 | 2 | 3;
};

/** For a herd that runs (game/extras/steer.ts): told which vertices each leg is, first and past the last; and a horn may be off (-1 his right, 1 his left). */
export type SteerParts = { legs: [number, number][]; hornless?: number };

export function steer(m: MeshBuilder, s: Stock, b: number, far: boolean, parts?: SteerParts) {
  const lie = s.pose === 'lie',
    old = s.old;
  const coat = old ? 0xd9bda1 : s.hide,
    flank = shade(coat, 0.78),
    cream = old ? 0xfce6c8 : 0xe5b991,
    white = 0xfff0d8;
  const dark = 0x362024,
    hoof = 0x49332c;
  const body = b + 1,
    neck = b + 2,
    head = b + 3,
    tail = b + 4;
  const tube = (rows: Slice[], n = 5) => sections(m, rows, far ? 3 : n);
  // Keep the belly high at the flank and drop it sharply to the brisket.
  const barrel = [
    [-0.849, 1, 0.061, 0.094],
    [-0.748, 0.958, 0.28, 0.276],
    [-0.555, 0.959, 0.343, 0.365],
    [-0.348, 0.961, 0.307, 0.299],
    [-0.081, 0.901, 0.349, 0.347],
    [0.24, 0.899, 0.354, 0.362],
    [0.487, 0.918, 0.363, 0.413],
    [0.661, 0.885, 0.301, 0.339],
    [0.762, 0.934, 0.167, 0.195],
  ];
  const first = m.count;
  hide(
    m,
    barrel
      .filter((_, i) => !far || i % 2 === 0)
      .map(([z, y, w, h]) => ({ z, y, w, h, col: coat, back: shade(coat, 0.89), belly: cream, skin: body })),
    far ? 5 : 8,
  );
  // Solid bay, a pale belt, pied haunches or a smoky saddle. Use the
  // same coordinates at both distances. No extra layer over the hide.
  const pattern = old ? 0 : (s.pattern ?? (b / 5 + 1) % 4);
  for (let i = first; pattern && i < m.count; i++) {
    const x = m.pos[i * 3],
      y = m.pos[i * 3 + 1],
      z = m.pos[i * 3 + 2];
    const marked =
      pattern === 1
        ? Math.abs(z + 0.16 + x * 0.23) < 0.23
        : pattern === 2
          ? (z < -0.32 && y > 0.78 + 0.2 * x) || (z > 0.19 && z < 0.63 && y < 0.9)
          : y > 1.06 + 0.19 * x && z < 0.45;
    if (marked) {
      const color = shade(pattern === 3 ? flank : white, pattern === 3 ? 0.49 : 0.82);
      for (let j = 0; j < 3; j++) m.col[i * 4 + j] = color[j];
    }
  }
  tube(
    [
      [[0, 0.91, 0.36], 0.302, 0.298, flank, body],
      [[0, 0.986, 0.605], 0.285, 0.318, coat, [body, neck, 0.44]],
      [[0, 1.075, 0.776], 0.234, 0.256, coat, neck],
      [[0, 1.19, 0.961], 0.15, 0.18, flank, neck],
      [[0, 1.23, 1.092], 0.139, 0.112, cream, [neck, head, 0.6]],
    ],
    far ? 4 : 8,
  );
  // Loose pleat of hide below the neck.
  point(m, [-0.107, 0.83, 0.638], [0, 0.993, 1.119], [0.107, 0.83, 0.638], [0, old ? 0.43 : 0.585, 0.767], cream, [body, neck, 0.58]);
  if (!far) point(m, [-0.082, 1.1, 0.986], [0.087, 1.14, 0.979], [0, 1.103, 1.222], [0, old ? 0.651 : 0.795, 0.899], shade(cream, 0.8), neck);
  tube(
    [
      [[0, 1.203, 0.937], 0.108, 0.125, flank, head],
      [[0, 1.209, 1.072], 0.189, 0.199, coat, head],
      [[0, 1.191, 1.197], 0.153, 0.173, coat, head],
      [[0, 1.133, 1.299], 0.117, 0.128, coat, head],
      [[0, 1.065, 1.404], 0.097, 0.087, cream, head],
      [[0, 1.06, 1.467], 0.097, 0.069, hoof, head],
      [[0, 1.068, 1.49], 0.077, 0.048, dark, head],
    ],
    8,
  );
  if (!far) {
    const blaze = [
      [1.418, 1.066, 0.096],
      [1.395, 1.179, 0.118],
      [1.346, 1.278, 0.067],
      [1.258, 1.369, 0.052],
      [1.15, 1.453, 0.063],
    ];
    m.grid(
      blaze.map(([y, z, w]) =>
        [-1, 0, 1].map((d) => ({ p: [d * w, y + 0.006 - Math.abs(d) * w * 0.27, z] as [number, number, number], skin: head, col: white })),
      ),
      false,
      false,
    );
  }
  for (const d of sides) {
    m.push()
      .translate(d * 0.109, 1.35, 1.074)
      .rotate(0, (d * Math.PI) / 2, 0)
      .scale(old ? 1.14 : 1);
    // A long horn sweeps down outside the ear, then hooks back up to a dark point.
    if (d !== parts?.hornless) tube(
      [
        [[0, 0, 0], 0.086, 0.094, 0xa07a55, head],
        [[0, 0.023, 0.164], 0.08, 0.081, 0xf6d9a1, head],
        [[-0.011, -0.032, 0.419], 0.061, 0.058, white, head],
        [[-0.067, -0.029, 0.607], 0.046, 0.044, 0xe6c698, head],
        [[-0.126, 0.046, 0.726], 0.038, 0.034, 0x71554a, head],
        [[-0.146, 0.172, 0.792], 0.021, 0.019, dark, head],
        [[-0.211, 0.258, 0.887], 0.002, 0.002, dark, head],
      ],
      5,
    );
    m.pop();
    point(m, [d * 0.095, 1.283, 1.104], [d * 0.198, 1.306, 1.056], [d * 0.168, 1.205, 1.022], [d * 0.377, 1.187, 1.007], flank, head);
    if (!far) {
      m.blob(d * 0.149, 1.258, 1.226, 0.034, 0.03, 0.04, 5, 2, dark, 0.18, head);
      point(m, [d * 0.13, 1.284, 1.239], [d * 0.187, 1.277, 1.17], [d * 0.15, 1.313, 1.173], [d * 0.18, 1.292, 1.11], flank, head);
      m.blob(d * 0.062, 1.092, 1.469, 0.021, 0.014, 0.019, 4, 2, 0x180f12, 0, head);
    }
    for (const fore of [true, false]) {
      const x = d * (fore ? 0.206 : 0.216),
        z = fore ? 0.492 : -0.582,
        step = d * 0.084 + (fore ? 0.033 : -0.079);
      if (lie) {
        tube(
          [
            [[d * 0.25, 0.94, z], 0.145, 0.189, coat, body],
            [[d * 0.317, 0.627, z], 0.13, 0.133, flank, body],
            [[d * 0.345, 0.601, z + (fore ? -0.387 : 0.38)], 0.071, 0.086, hoof, body],
          ],
          5,
        );
      } else {
        const knee: Skin = [b, body, 0.32];
        // The shoulder starts inside the barrel. Follow the blade down
        // and forward, folding back at the elbow. Carry the pied patch
        // down to the brisket without a seam.
        const bib = fore && pattern === 2;
        const shin: Slice[] = [
          [[fore ? d * 0.125 : x, fore ? 1.049 : 0.989, fore ? 0.362 : z], fore ? 0.135 : 0.155, 0.181, coat, body],
          [
            [fore ? d * 0.216 : x, fore ? 0.816 : 0.739, z + (fore ? 0.04 : 0.071)],
            fore ? 0.15 : 0.141,
            fore ? 0.174 : 0.163,
            bib ? shade(white, 0.82) : coat,
            body,
          ],
          [[x, 0.553, z + (fore ? -0.02 : 0.113)], 0.097, 0.094, bib ? cream : flank, knee],
          [[x, 0.377, z + step * 0.68 + (fore ? 0.038 : -0.087)], 0.073, 0.075, coat, knee],
          [[x, 0.163, z + step - 0.023], 0.051, 0.052, flank, b],
          [[x, 0.092, z + step], 0.067, 0.068, flank, b],
          [[x, 0.081, z + step + 0.009], 0.071, 0.072, hoof, b],
          [[x, 0, z + step + 0.035], 0.083, 0.102, dark, b],
        ];
        if (fore && !far) shin.splice(2, 0, [[d * 0.212, 0.675, 0.481], 0.133, 0.132, bib ? shade(white, 0.72) : coat, body]);
        const top = m.count;
        tube(far ? shin.filter((_, i) => i === 0 || i === 3 || i === 6 || i === 7) : shin, 4);
        for (let i = m.count - (far ? 3 : 4); i < m.count; i++) m.pos[3 * i + 1] = 0;
        parts?.legs.push([top, m.count]);
      }
    }
  }
  tube(
    [
      [[0, 1.184, -0.63], 0.053, 0.055, coat, body],
      [[0, 1.081, -0.849], 0.043, 0.044, flank, tail],
      [[0.022, 0.619, -0.955], 0.023, 0.021, flank, tail],
      [[0.018, 0.49, -0.982], 0.059, 0.054, hoof, tail],
      [[-0.03, 0.237, -1.105], 0.021, 0.011, dark, tail],
      [[-0.045, 0.158, -1.166], 0.003, 0.003, dark, tail],
    ],
    4,
  );
  if (!far) point(m, [-0.03, 0.5, -0.955], [0.047, 0.457, -0.93], [-0.013, 0.344, -1.084], [0.082, 0.176, -1.026], dark, tail);
}

// A single skin shared by the pens and open range. Each steer has its own
// planted feet, barrel, neck, skull and switch. Only the element list
// changes on a 60 m crossing. No per-animal material or shadow draw.
export class LonghornHerd extends T.LOD {
  readonly mesh: T.SkinnedMesh;
  private readonly cattle: ReturnType<typeof joints>[] = [];
  constructor(stock: Stock[], ground?: Dresser['ground']) {
    super();
    const m = new MeshBuilder(),
      bones: T.Bone[] = [];
    for (const s of stock) {
      const b = bones.length;
      const part = joints(s);
      bones.push(part.feet, part.barrel, part.neck, part.head, part.tail);
      this.cattle.push(part);
      for (const far of [false, true]) {
        steer(m, s, b, far);
        part.indices.push(Uint16Array.from(m.idx));
        m.idx.length = 0;
      }
    }
    const geom = m.geometry({ skinned: true });
    const slots = this.cattle.reduce((n, c) => n + c.indices[0].length, 0);
    geom.setIndex(new T.BufferAttribute(new Uint16Array(slots), 1).setUsage(T.DynamicDrawUsage));
    const skin = (this.mesh = new T.SkinnedMesh(geom, makeLit({ wrap: 0.19, rim: 0.21, side: T.DoubleSide })));
    skin.name = 'Lazy K longhorns';
    for (const c of this.cattle) skin.add(c.feet);
    skin.updateMatrixWorld(true);
    skin.bind(new T.Skeleton(bones));
    const bounds = new T.Box3();
    for (const { s, feet } of this.cattle) {
      feet.position.set(s.x, s.y, s.z);
      const dx = Math.sin(s.yaw),
        dz = Math.cos(s.yaw);
      const slope = (a: number, b: number) =>
        ground ? Math.atan((ground.heightAt(s.x + 0.6 * a, s.z + 0.6 * b) - ground.heightAt(s.x - 0.6 * a, s.z - 0.6 * b)) / 1.2) : 0;
      feet.rotation.set(-slope(dx, dz), s.yaw, slope(dz, -dx), 'YXZ');
      feet.scale.setScalar(s.scale);
      bounds.expandByPoint(feet.position);
    }
    skin.boundingSphere = bounds.getBoundingSphere(new T.Sphere());
    skin.boundingSphere.radius += 3;
    this.addLevel(skin, 0);
    castsDynamic(this);
    this.pose(new T.Vector3(Infinity, 0, 0), 0);
  }
  override update(camera: T.Camera) {
    this.pose(camera.position, atmo.uTime.value);
  }
  pose(eye: T.Vector3, time: number) {
    let changed = false;
    for (const c of this.cattle) {
      const { s, feet, barrel, neck, head, tail } = c;
      const distance = feet.position.distanceTo(eye);
      const level = distance >= 60 ? 1 : 0;
      if (level === 1 && c.level === 1) continue;
      if (level !== c.level) changed = true;
      c.level = level;
      const live = 1 - smooth(50, 60, distance);
      const lie = s.pose === 'lie';
      const t = time + c.phase;
      const low = s.pose === 'graze' ? 1 : 0;
      const nod = Math.sin(t * 0.501 + c.phase);
      const graze = lie ? 0 : low + (1 - 2 * low) * smooth(0.36, 0.89, nod) * live;
      const shift = live * Math.sin(t * 1.04);
      barrel.position.x = 0.028 * shift;
      barrel.position.y = 0.92 - (lie ? 0.505 : 0) + 0.007 * live * Math.sin(t * 1.8);
      barrel.rotation.z = 0.027 * shift;
      neck.rotation.x = 1.17 * graze + 0.027 * live * Math.sin(t * 3.1);
      neck.rotation.y = 0.13 * Math.sin(t * 0.92) * live;
      head.rotation.x = -0.16 * graze + 0.048 * Math.sin(t * 2.23) * live;
      head.rotation.y = 0.14 * Math.sin(t * 0.58) * live;
      tail.rotation.x = lie ? 0.606 : 0;
      tail.rotation.z = live * (0.105 * Math.sin(t * 1.17) + 0.76 * Math.sin(t * 6) * smooth(0.55, 0.92, Math.sin(t * 0.877)));
      feet.updateMatrixWorld(true);
    }
    if (changed) {
      const geo = this.mesh.geometry,
        index = geo.index!;
      let offset = 0;
      for (const c of this.cattle) {
        const part = c.indices[c.level];
        index.array.set(part, offset);
        offset += part.length;
      }
      geo.setDrawRange(0, offset);
      index.needsUpdate = true;
    }
  }
}

function joints(s: Stock) {
  const bone = (parent: T.Bone | null, y = 0, z = 0) => {
    const joint = new T.Bone();
    parent?.add(joint);
    joint.position.set(0, y, z);
    return joint;
  };
  const feet = bone(null),
    barrel = bone(feet, 0.92),
    neck = bone(barrel, 0.115, 0.43);
  const head = bone(neck, 0.175, 0.595),
    tail = bone(barrel, 0.24, -0.737);
  return { s, feet, barrel, neck, head, tail, level: -1, indices: [] as Uint16Array[], phase: s.x * 0.916 + s.z * 1.21 };
}

export function dressHerd(d: Dresser, stock: Stock[]) {
  d.stock.push(...stock);
  for (const { x, y, z, yaw, scale, pose } of stock) {
    const lie = pose === 'lie';
    const h = lie ? 0.395 : 0.675;
    d.solid(x, z, yaw, y, 0, h * scale, 0, (lie ? 0.438 : 0.35) * scale, h * scale, 0.806 * scale);
    d.solid(x, z, yaw, y, 0, (lie ? 0.5 : 0.78) * scale, 0.997 * scale, 0.198 * scale, (lie ? 0.32 : 0.54) * scale, 0.253 * scale);
  }
}
