import * as T from 'three';
import { shade } from './build.ts';
import type { MeshBuilder, Skin, Col } from './build.ts';
import type { Base } from './creature.ts';

export type Level = 0 | 1 | 2;
export type Point = [number, number, number];
export const sides = [-1, 1] as const;
export const tau = 2 * Math.PI;

// All levels share the same moving joints, colour and flash handles.
export function distances(body: Base, build: (level: Level) => MeshBuilder, range = 1) {
  const lod = new T.LOD();
  lod.addLevel(body.mesh, 0);
  for (const level of [1, 2] as const) {
    const m = new T.SkinnedMesh(build(level).geometry({ skinned: true }), body.material);
    m.bind(body.rig.skeleton, body.mesh.bindMatrix);
    m.frustumCulled = false;
    m.visible = false;
    lod.addLevel(m, (level === 1 ? 8 : 20) * range, 0.09);
  }
  body.root.add(lod);
}

// A folded point, broad at the root and sharp along its centre ridge.
export function point(m: MeshBuilder, a: Point, b: Point, c: Point, tip: Point, col: Col, skin: Skin, gloss = 0.06) {
  const i = m.vert(...a, shade(col, 0.66), gloss, skin);
  m.vert(...b, shade(col, 1.18), gloss, skin);
  m.vert(...c, col, gloss, skin);
  m.vert(...tip, shade(col, 0.86), gloss, skin);
  m.tri(i, i + 1, i + 3)
    .tri(i + 1, i + 2, i + 3)
    .tri(i + 2, i, i + 3)
    .tri(i, i + 2, i + 1);
}

// A cut across a limb, tail or breast, perpendicular to the path.
export type Slice = [Point, number, number, Col, Skin];
export function sections(m: MeshBuilder, rows: Slice[], n: number, gloss = 0.05) {
  const axis = new T.Vector3(),
    across = new T.Vector3(),
    up = new T.Vector3(),
    q = new T.Vector3();
  const first = m.count;
  for (let j = 0; j < rows.length; j++) {
    const [p, w, h, col, b] = rows[j];
    axis
      .fromArray(rows[Math.min(rows.length - 1, j + 1)][0])
      .sub(q.fromArray(rows[Math.max(0, j - 1)][0]))
      .normalize();
    across.set(1, 0, 0).addScaledVector(axis, -axis.x).normalize();
    if (across.lengthSq() < 0.001) across.set(0, 1, 0);
    up.crossVectors(axis, across);
    for (let k = 0; k < n; k++) {
      const t = (k * tau) / n;
      q.fromArray(p)
        .addScaledVector(across, w * Math.cos(t))
        .addScaledVector(up, h * Math.sin(t));
      m.vert(q.x, q.y, q.z, shade(col, 0.94 + 0.14 * Math.sin(t) + 0.04 * Math.sin(3 * t)), gloss, b);
      const l = first + j * n + k,
        r = first + j * n + ((k + 1) % n);
      if (j) m.quadI(l - n, r - n, r, l);
      if ((!j || j === rows.length - 1) && k > 0 && k < n - 1) m.tri(first + j * n, l, r);
    }
  }
}
