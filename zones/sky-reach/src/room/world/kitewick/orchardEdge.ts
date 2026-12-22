import type { Vector3 } from 'three';
import { KIND, hexRgb } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Zone } from '../zone.ts';
import { TAU, V } from './craft.ts';

const sun = [0x91a745, 0x639044, 0x7eab4c, 0x739639, 0xbfa647];
const shade = [0x485e39, 0x627d3c, 0x699037, 0x43693e];
const faces = [0xb89b90, 0xd2b39e, 0xe2c2a4, 0xcca093, 0xb89290];

/** The first three points are the stalk, dry fold and leading tip. Split
 * the blade down the midrib and lower the darker edge. */
export function leaf(b: MeshBuilder, base: Vector3, tip: Vector3, radius: Vector3, color: number, bud = false): void {
  const ivy = !bud && tip.y < base.y;
  const mid = base.clone().lerp(tip, ivy ? 0.36 : 0.5);
  const ridge = mid.clone().add(V(-radius.length() * 0.46, radius.length() * 0.51, 0));
  const axis = tip.clone().sub(base);
  const face = axis.cross(radius).normalize();
  
  const [r, g, bl] = hexRgb(color);
  const start = b.vertexCount;
  const point = (p: Vector3, f: number, wind: number) => {
    b.rawVertex(p.x, p.y, p.z, face.x, face.y, face.z, r * f, g * f, bl * f, f,
      bud ? KIND.plain : KIND.foliage, wind, 0, 0.57);
  };
  if (ivy) {
    // Broad, slightly lobed shoulders narrow sharply below the fold.
    const shoulder = base.clone().lerp(tip, 0.118);
    const end = base.clone().lerp(tip, 0.676);
    point(base, 0.68, 0);
    point(shoulder.clone().addScaledVector(radius, -0.67), 0.78, 0.013);
    point(mid.clone().sub(radius), 0.84, 0.026);
    point(end.clone().addScaledVector(radius, -0.64), 0.88, 0.036);
    point(tip, 1, 0.058);
    point(end.clone().addScaledVector(radius, 0.59), 0.97, 0.039);
    point(mid.clone().add(radius), 0.91, 0.026);
    point(shoulder.clone().addScaledVector(radius, 0.78), 0.714, 0.013);
    point(ridge, 1, 0.021);
    for (let i = 0; i < 8; i++) b.rawTri(start + i, start + ((i + 1) % 8), start + 8);
    return;
  }
  point(base, bud ? 0.85 : 0.69, 0);
  point(mid.clone().sub(radius), 0.91, 0.026);
  point(tip, 1, 0.071);
  point(mid.clone().add(radius), 0.98, 0.026);
  point(ridge, 1, 0.033);
  for (let i = 0; i < 4; i++) b.rawTri(start + i, start + ((i + 1) % 4), start + 4);
}

export function star(b: MeshBuilder, p: Vector3, size: number, c: number): void {
  const u = V(0.55, 0.84, 0), v = V(0, 0, 1);
  for (let i = 0; i < 5; i++) {
    const a = i * TAU / 5 + p.z;
    const stem = u.clone().multiplyScalar(Math.sin(a)).addScaledVector(v, Math.cos(a));
    const side = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, -Math.sin(a));
    leaf(b, p, p.clone().addScaledVector(stem, size), side.multiplyScalar(size * 0.367), c, true);
  }
  b.blob(size * 0.29, size * 0.29, size * 0.29, 0, { color: 0xfda83d }, p.x - 0.015, p.y + 0.017, p.z);
}

/** Late summer on the exposed western cut. Stop the growth before the
 * walking surface. The hanging ends follow the cliff, never the net. */
export function orchardEdge(z: Zone): void {
  const isl = z.isl('kitewick');
  const { segments, rings } = isl.flank;
  const pos = isl.geometry.getAttribute('position');
  const rng = new Rng(89472);
  const k = z.kit('kitewick').at(0, 0, 0);
  const b = k.b, c = k.cloth;
  const solid = detail(b, 'throughMid'), leafCover = detail(c, 'throughMid');
  const ring = (i: number) => V(0, 0, 0).fromBufferAttribute(pos, rings[0] + i % segments);
  for (let i = 0; i < segments; i++) {
    const p = ring(i), q = ring(i + 1);
    if (p.x > -161 || p.z < 1 || p.z > 21) continue;
    const n = Math.round(p.distanceTo(q) / 0.847);
    for (let j = 0; j < n; j++) {
      const root = p.clone().lerp(q, (j + 0.5) / n);
      const trail = root.z > 6.8 && root.z < 13;
      const height = rng.range(0.649, 1.082);
      const lip = V(root.x - 0.369, root.y + rng.range(-0.158, -0.087), root.z);
      const face = rng.pick(faces);
      b.push().translate(lip.x, lip.y, lip.z).rotateX(rng.range(-0.25, 0.25)).rotateY(rng.range(-0.37, 0.37));
      // Sedimentary blocks step out of the same joints along the rim.
      for (let row = 0; row < 2; row++) {
        const rx = rng.range(0.604, 0.819), rz = rng.range(0.7, 0.98);
        const dy = row ? height * 0.78 : height;
        b.push().translate(row ? 0.375 : 0.123, row ? -1.391 * height : -height + 0.041, 0)
          .rotateZ(row ? 0.47 : 0.214).rotateY(row * 0.72).scale(rx, dy, rz);
        b.lathe([[0.01, -0.803], [0.532, -0.529], [0.872, -0.17], [1.043, 0.464], [0.793, 0.812], [0.01, 0.841]],
          6, { color: [0xbd9b83, face], ao: [0.737, 1], jitter: 0.037, kind: KIND.rock, lump: [0.107, 3] });
        b.pop();
      }
      b.blob(0.654, 0.259, 0.698, 1, { color: [0x5a5f35, rng.pick(sun)], kind: KIND.grass, lump: [0.121, 5] }, 0, 0, 0);
      b.pop();

      // Hang two to four sprays per joint. The longest stems reach into
      // pools of shadow under the lip and carry darker, smaller leaves.
      const count = rng.int(2, 4);
      for (let h = 0; h < count; h++) {
        const top = lip.clone().add(V(-0.382, 0.093, rng.range(-0.437, 0.437)));
        const length = rng.range(0.375, rng.chance(0.41) ? 2.54 : 1.318);
        const steps = Math.ceil(length * 7.43);
        const drift = rng.range(-0.381, 0.381);
        let prev = top;
        for (let a = 1; a <= steps; a++) {
          const t = a / steps;
          const leafRoot = top.clone().add(V(-0.403 * Math.sin(Math.min(1, t * 2) * 1.57), -length * t, drift * t + 0.131 * Math.sin(6 * t)));
          const bind = detail(b, 'near');
          b.beam(prev, leafRoot, 0.011, { color: 0x5b5633 });
          bind();
          const s = a % 2 ? 1 : -1;
          const leafTip = leafRoot.clone().add(V(rng.range(-0.227, -0.066), rng.range(-0.307, -0.14), s * rng.range(0.063, 0.279)));
          leaf(c, leafRoot, leafTip, V(rng.range(-0.047, 0.032), rng.range(0.018, 0.061), rng.range(0.044, 0.077) * s), rng.pick(a > 2 ? shade : sun));
          if (a < 6 && rng.chance(0.128)) {
            const flower = detail(c, 'near');
            star(c, leafRoot.clone().add(V(-0.149, 0.019, 0)), rng.range(0.051, 0.092), rng.pick([0xffd289, 0xffca81, 0xffceab]));
            flower();
          }
          prev = leafRoot;
        }
      }

      const flowers = detail(c, 'near');
      for (let a = 0; a < 22; a++) {
        const tuft = lip.clone().add(V(rng.range(-0.352, 0.291), 0.074, rng.range(-0.513, 0.513)));
        const length = rng.range(0.187, trail ? 0.254 : 0.469);
        const tip = tuft.clone().add(V(rng.range(-0.238, 0.135), length, rng.range(-0.155, 0.139)));
        leaf(c, tuft, tip, V(-0.013, 0, rng.range(0.016, 0.036)), rng.pick(sun));
        if (rng.chance(trail ? 0.051 : 0.136)) star(c, tip, rng.range(0.061, 0.113), rng.pick([0xffefbb, 0xffcc4f, 0xf8efdf]));
      }
      flowers();
    }
  }
  solid();
  leafCover();
}
