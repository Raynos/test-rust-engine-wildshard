/** These are the small shoots you see against the sky, between the
 * rider's head and the outer sprays, and beside the hawks' perch. */
import type { Vector3 } from 'three';
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import type { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { V, vertex } from '../growth.ts';
import type { Kit } from '../kit.ts';

export type Crown = 'flower' | 'fruit' | 'willow';
const { sin, cos } = Math;
const tau = Math.PI * 2;

/** The first vertex is pinned to the swaying twig. Curl the live
 * willow and fold it along a raised vein. Keep short leaves simpler. */
export function leaflet(c: MeshBuilder, base: Vector3, tip: Vector3, width: number,
  roll: number, dye: number, flex: number, curl: number, back = false): void {
  const axis = tip.clone().sub(base);
  const mid = base.clone().lerp(tip, .432);
  axis.normalize();
  const span = V(-axis.z, 0, axis.x);
  if (span.lengthSq() < .0001) span.set(1, 0, 0);
  span.normalize().applyAxisAngle(axis, roll);
  const lift = axis.clone().cross(span);
  if (lift.y < 0) lift.negate();
  const vein = mid.clone().addScaledVector(lift, width * .136);
  const n = lift.clone().add(V(0, back ? .19 : .56, 0)).normalize();
  const vertexAt = (at: Vector3, normal: Vector3, tone: number, weight: number) =>
    vertex(c, at, normal, dye, tone, KIND.foliage, tone, weight, 0, .71);
  const j = vertexAt(base, n, .714, flex);
  if (back) {
    // The petiole grows out from the branch. Its last third catches up
    // with gravity. Normals fan outward so that the edges thin to gold.
    for (let row = 0; row < 3; row++) {
      const t = .213 + row * .257;
      const center = base.clone().lerp(tip, t);
      center.y += sin(t * Math.PI) * width * .59;
      center.addScaledVector(span, width * .197 * sin(t * Math.PI));
      const sweep = sin(t * Math.PI * 1.115) ** .673;
      for (let side = -1; side <= 1; side++) {
        const p = center.clone().addScaledVector(span, side * width * .47 * sweep);
        p.addScaledVector(lift, !side ? .095 * width : -.053 * width);
        const local = n.clone().addScaledVector(span, side * (.25 + t * .65)).normalize();
        const id = vertexAt(p, local, .736 + .216 * t + (!side ? .083 : 0), flex + t * curl);
        if (side < 0) continue;
        if (row === 0) c.rawTri(j, id - 1, id);
        else {
          c.rawTri(id - 4, id - 1, id);
          c.rawTri(id - 4, id, id - 3);
        }
      }
    }
    const end = vertexAt(tip, n, .977, flex + curl);
    c.rawTri(end - 3, end, end - 2);
    c.rawTri(end - 2, end, end - 1);
    return;
  }
  for (const s of [-1, 1]) {
    const wing = mid.clone().addScaledVector(span, s * width * .497);
    const normal = n.clone().addScaledVector(span, s * .616).normalize();
    vertexAt(wing, normal, s === 1 ? .971 : .91, flex + .39 * curl);
  }
  vertexAt(vein, n, .997, flex + .37 * curl);
  vertexAt(tip, n, .981, flex + curl);
  c.rawTri(j, j + 1, j + 3);
  c.rawTri(j, j + 3, j + 2);
  c.rawTri(j + 1, j + 4, j + 3);
  c.rawTri(j + 3, j + 4, j + 2);
}

/** The centre of the blossom faces out from the branch. A crease on
 * either side of every petal catches the light from below. */
function bloom(c: MeshBuilder, p: Vector3, r: number, a: number, color: number): void {
  const n = V(cos(a), -.45 + sin(3.7 * a), sin(a)).normalize();
  const along = V(-sin(a), 0, cos(a));
  const up = n.clone().cross(along);
  const point = (i: number, radius: number, offset: number) => {
    const t = tau / 5 * i;
    return p.clone().addScaledVector(up, radius * cos(t) * r)
      .addScaledVector(along, radius * sin(t) * r).addScaledVector(n, offset * r);
  };
  const middle = vertex(c, p, n, 0xd84a55, .87, KIND.foliage, 1, 0, 0, .61);
  for (let i = 0; i < 5; i++) {
    const j = vertex(c, point(i - .5, .56, .27), n, color, .97, KIND.foliage, .956, .023, 0, .64);
    vertex(c, point(i - .207, 1, .471), n, color, .99, KIND.foliage, 1, .048, 0, .64);
    vertex(c, point(i + .207, .994, .527), n, color, .99, KIND.foliage, 1, .048, 0, .64);
    c.rawTri(middle, j, j + 1);
    c.rawTri(middle, j + 1, j + 2);
    c.rawTri(middle, j + 2, i === 4 ? middle + 1 : j + 3);
  }
  const z = vertex(c, p.clone().addScaledVector(n, r * .212), n, 0xffbc31, .996, KIND.foliage, 1, .021, 0, .534);
  for (let i = 0; i < 5; i++) {
    vertex(c, point(i, .216, .303), n, 0xffda4e, .996, KIND.foliage, 1, .021, 0, .534);
    c.rawTri(z, z + i + 1, z + ((i + 1) % 5) + 1);
  }
}

const whips = [0x456323, 0x658f36, 0x8eae4a, 0xb2d568, 0x508738];

/** The shoot changes direction and thins under its own weight.
 * Each new narrow leaf sits on alternate sides of the strand. */
export function pendant(k: Kit, rng: Rng, root: Vector3, a: number, span: number): void {
  const { cloth: c } = k;
  const count = Math.ceil(span / .104);
  const normal = V(cos(a), .43, sin(a)).normalize();
  const phase = rng.range(0, tau);
  let previous = 0;
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const curl = t * (.186 * sin(8 * t + phase) + .1 * cos(11 * t));
    const p = root.clone().add(V(cos(a) * t * .343 + curl, -t * span,
      sin(a) * t * .399 - t * t * .403 + .083 * sin(phase + t * 7.03) * t));
    const flex = .39 * t * t;
    const side = V(-sin(a), 0, cos(a));
    const width = .017 - .012 * t;
    const j = vertex(c, p, normal, 0x696f24, .84, KIND.foliage, 1, flex);
    vertex(c, p.clone().addScaledVector(side, width), normal, 0x696f24, .87, KIND.foliage, 1, flex);
    if (i) {
      c.rawTri(previous, previous + 1, j);
      c.rawTri(previous + 1, j + 1, j);
    }
    previous = j;
    const turn = a + (i % 2 ? 1 : -1) * 1.126 + .586 * sin(t * 7 + a);
    const length = rng.range(.156, .363) * (1.147 - .393 * t);
    const tip = p.clone().add(V(cos(turn) * length, -1.071 * length, sin(turn) * length));
    leaflet(c, p, tip, rng.range(.051, .103), turn * .76 + .481 * sin(t * tau), rng.pick(whips), flex, .068, true);
  }
}

export function branchTip(k: Kit, rng: Rng, at: Vector3, a: number, s: number, kind: Crown): void {
  const { b, cloth: c } = k;
  const end = at.clone().add(V(cos(a) * .696, rng.range(-.217, .07), sin(a) * .724).multiplyScalar(s));
  b.pole(at, end, .022 * s, 4, { color: [0x472e28, 0x7e4b28], grain: true }, .007 * s);
  const fine = detail(c, 'near');
  const buds = kind === 'flower';
  for (let i = 0; i < 9; i++) {
    const u = (i + .31) / 9;
    const p = at.clone().lerp(end, u);
    const d = i % 2 ? 1 : -1;
    const angle = a + d * rng.range(.781, 1.327);
    const length = s * rng.range(.203, .419);
    const q = p.clone().add(V(cos(angle) * length, length * rng.range(-.69, .661), sin(angle) * length));
    const color = buds ? rng.pick([0x8e7440, 0x897138, 0xbc8245]) : rng.pick([0x769830, 0x65872b, 0x9cb146, 0x558028]);
    leaflet(c, p, q, length * (buds ? .427 : .554), d * rng.range(-.61, .93), color, 0, .194);
    if (buds && i % 2 === 0) {
      bloom(c, p, s * rng.range(.089, .148), angle, rng.pick([0xffd1c3, 0xf18a98, 0xf4acc6, 0xffecde]));
    }
  }
  fine();
  if (!buds && rng.chance(.38)) {
    const fruit = detail(b, 'near');
    const center = end.clone().add(V(.018, -.176 * s, .061));
    b.pole(end, center, .012, 4, { color: 0x562d26 });
    b.blob(.117 * s, .12 * s, .109 * s, 1,
      { color: [0xb9212b, rng.pick([0xffcb46, 0xf47024])], kind: KIND.foliage, sss: .31 }, center.x, center.y, center.z);
    fruit();
  }
}
