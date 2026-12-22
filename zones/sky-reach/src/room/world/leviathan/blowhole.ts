import { DynamicDrawUsage, Mesh, Sphere } from 'three';
import type { BufferAttribute, Group, Vector3 } from 'three';
import { propMaterialDouble } from '../../render/materials.ts';
import { KIND, MeshBuilder } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { V, vertex } from '../growth.ts';
import type { Kit } from '../kit.ts';
import { brass, ease, PI, SIDES, TAU } from '../kitewick/craft.ts';
import type { World } from '../world.ts';

const patina: Paint = { color: [0x1f353b, 0x307581], kind: KIND.metal, ao: [.63, .94] };
const iron: Paint = { color: [0x251d27, 0x6d4741], kind: KIND.metal, ao: [.51, .89] };
const enamel: Paint = { color: [0xb85d34, 0xe59542], kind: KIND.metal };
const current: Paint = { color: [0x127896, 0x84ebf0], kind: KIND.glow, emissive: .861 };
const { cos, sin } = Math;
// Tangent to the back at the original way marker (x=0,z=17).
const pitch = Math.atan(5 * 19 / (32 * 32 * Math.sqrt(1 - (19 / 32) ** 2)));
const blades = 12;

export function throat(x: number, z: number): number {
  const r2 = x * x + (z - 17) ** 2;
  return 1.67 * (1 - ease(.91, 5.66, r2));
}

/** A bronze lip is shrunk around the wet nacre. Leave the stone low
 * toward the path. The tall ears stand clear of the boarding circle. */
function cradle(b: MeshBuilder): void {
  const r = new Rng(446921);
  const n = 22;
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n;
    const h = .129 + Math.abs(sin(a)) ** 2 * r.range(.134, .279);
    b.push().rotateY(a);
    const stone: Paint = {
      color: [0x46313c, r.pick([0x8d6e67, 0xc2a087, 0x77595a, 0x9b7c6b])],
      kind: KIND.rock, ao: [.513, .927], lump: [.128, 2.14],
    };
    const tie = detail(b, 'throughMid');
    b.push().translate(0, -.165, 1.978).rotateX(r.range(-.31, .14)).rotateZ(r.range(-.24, .33));
    b.blob(r.range(.368, .544), h + .127, r.range(.386, .547), 1, stone);
    const close = detail(b, 'near');
    b.blob(.212, .082 + h * .43, .251, 0, stone, .267, .054, .184);
    if (h > .174) {
      b.blob(.135, .124, .199, 0, { color: [0x413c23, 0x747e2b], kind: KIND.rock }, -.186, .064, .389);
      b.blob(.23, .12, .317, 1, stone, -.116, h * .945, .146);
    }
    close();
    b.pop();
    tie();
    b.pop();
  }
  b.lathe([[2.128, -.574], [2.085, -.103], [1.87, .037], [1.608, .077],
    [1.41, .084], [1.367, -.015], [1.274, -.466], [1.159, -.848], [.862, -1.201]], 33, patina);
  b.ring(1.408, .056, 5, 36, brass, 0, .051, 0);
  b.ring(1.834, .041, 5, 36, iron, 0, .036, 0);
  const mid = detail(b, 'throughMid');
  b.ring(1.548, .019, 4, 40, current, 0, .082, 0);
  b.ring(1.626, .016, 4, 40, enamel, 0, .074, 0);
  b.ring(1.303, .061, 4, 24, iron, 0, -.374, 0);
  b.ring(1.175, .044, 4, 24, current, 0, -.773, 0);
  for (let i = 0; i < blades; i++) {
    b.push().rotateY(i * TAU / blades);
    b.box(.143, .103, .514, iron, 0, .067, 1.651);
    b.box(.119, .046, .307, enamel, 0, .137, 1.651);
    const close = detail(b, 'near');
    b.cyl(.048, .067, .049, 6, brass, 0, .156, 1.691);
    b.cyl(.028, .024, .009, 5, iron, 0, .202, 1.691);
    b.box(.032, .022, .174, current, 0, .095, 1.448);
    for (let j = 1; j < 6; j++) {
      b.push().rotateY(j * TAU / (blades * 6));
      b.box(j === 3 ? .048 : .023, .033, j === 3 ? .123 : .083, brass, 0, .061, 1.724);
      b.pop();
    }
    close();
    b.pop();
  }
  mid();
}

/** Fluted horns flank the vent, their lips turned back from the wind. */
function ears(k: Kit): void {
  const { b, cloth: c } = k;
  for (const d of SIDES) {
    b.push().translate(2.243 * d, .034, 0);
    b.cyl(.178, .249, .547, 8, iron, 0, -.23, 0);
    b.cyl(.202, .185, .107, 9, brass, 0, .224, 0);
    b.blob(.225, .141, .217, 1, patina, 0, .323, 0);
    b.pop();
    for (let j = -2; j <= 2; j++) {
      const scale = 1 - .154 * Math.abs(j);
      const center = (u: number) => V(d * (2.167 + .472 * u ** 2 + .031 * j),
        .182 + u * .886 * scale, j * (.076 + u * .178) - .284 * u);
      const tip = center(1);
      for (let i = 0; i < 4; i++) {
        const t = i / 4;
        const segment = center(t), next = center(t + .25);
        const lip = center(t), lip2 = center(t + .25);
        lip.x += d * .173 * sin(t * PI);
        lip.y -= .112 * sin(t * PI);
        lip.z += .161 * sin(t * PI);
        lip2.x += d * .173 * sin((t + .25) * PI);
        lip2.y -= .112 * sin((t + .25) * PI);
        lip2.z += .161 * sin((t + .25) * PI);
        c.quad(segment, next, lip2, lip, j % 2 ? enamel : patina);
        b.pole(segment, next, .033 - t * .02, 5, brass, .028 - t * .02);
      }
      const close = detail(b, 'near');
      b.blob(.023, .056, .022, 0, current, tip.x, tip.y, tip.z);
      close();
    }
  }
}

/** The top bars are flush with the original foot support. The lungs
 * breathe under them, so waiting for the dock is safe at the centre. */
export function buildBlowhole(k: Kit): void {
  const { b, cloth: c } = k;
  b.push().rotateX(pitch);
  c.push().rotateX(pitch);
  cradle(b);
  ears(k);
  // A second, narrower aperture shows deep teal nacre through the
  // pinwheel when his breath lifts the Warden out of the meadow.
  b.lathe([[1.024, -1.116], [.787, -1.178], [.709, -1.352], [.494, -1.467], [.211, -1.522], [.001, -1.523]], 21,
    { color: [0x0c2241, 0x339492], kind: KIND.glow, emissive: .583 });
  b.ring(.763, .046, 4, 21, current, 0, -1.186, 0);
  b.ring(.582, .026, 4, 21, patina, 0, -1.381, 0);
  const band = detail(c, 'throughMid');
  for (let i = 0; i < blades; i++) {
    const edge = (q: number, shift: number) => {
      const a = (i + shift) * TAU / blades + .837 * q;
      const r = .168 + .606 * q;
      return V(sin(a) * r, -1.459 + q * .334, cos(a) * r);
    };
    for (let j = 0; j < 6; j++) {
      const t = j / 6, v = (j + 1) / 6;
      c.quad(edge(t, 0), edge(v, 0), edge(v, .093 + .374 * v), edge(t, .093 + .374 * t), current);
    }
  }
  band();
  b.ring(.312, .044, 5, 18, brass, 0, .037, 0);
  for (let i = 0; i < 6; i++) {
    b.push().rotateY((i + .49) * TAU / 6);
    b.pole(V(0, .049, 1.411), V(.51, .044, .629), .039, 5, iron);
    b.pole(V(.51, .044, .629), V(.191, .043, .244), .039, 5, iron);
    b.pop();
  }
  c.pop();
  b.pop();
}

/** Puff and launch are the mover's real cooldowns, counted downward.
 * Let go quickly. Take longer to draw the next breath. */
export function breath(dock: boolean, puff: number, launch: number): number {
  const gust = ease(1.974, 2.882, launch);
  const wave = dock ? .651 + .196 * ease(.049, .346, puff) :
    .064 + .844 * (ease(2.238, 3.14, puff) + .252 * (1 - ease(0, .414, puff)));
  return Math.max(wave, gust);
}

/** One tine for each hinge. The outer edges stay captive in the sill
 * while the inner blades swing down, revealing a second ring of air. */
export function breathe(node: Group, blow: Vector3, world: World) {
  const b = new MeshBuilder();
  const rows = 6;
  const cols = [0, .067, .186, .933, 1];
  const up = V(0, 1, 0), p = V();
  for (let i = 0; i < blades; i++) {
    for (let m = 0; m <= rows; m++) {
      for (let j = 0; j < cols.length; j++) {
        const gold = m === 0 || j === 0;
        const dye = gold ? 0xd98f45 : j === 1 ? 0x443237 : j === 2 ? 0x346977 : 0x214354;
        const n = vertex(b, p, up, dye, .57 + .42 * m / rows, KIND.metal);
        if (j === 0 || m === 0) continue;
        const a = n - cols.length;
        b.rawTri(a - 1, n - 1, n);
        b.rawTri(a - 1, n, a);
      }
    }
  }
  const geo = b.build();
  geo.boundingSphere = new Sphere(V(), 1.86);
  geo.boundingBox = null;
  const vents = new Mesh(geo, propMaterialDouble());
  vents.position.copy(blow);
  vents.rotation.x = pitch;
  vents.name = 'Mossback • breath beneath the grate';
  node.add(vents);
  world.onView.push((camera) => {
    vents.visible = node.localToWorld(p.copy(blow)).distanceToSquared(camera) < 153 * 153;
  });
  const position = (geo.getAttribute('position') as BufferAttribute).setUsage(DynamicDrawUsage);
  const normals = (geo.getAttribute('normal') as BufferAttribute).setUsage(DynamicDrawUsage);
  let last = -1;
  const pose = (dock: boolean, puff: number, launch: number) => {
    if (!vents.visible) return;
    const exhale = breath(dock, puff, launch);
    if (Math.abs(last - exhale) < .0014) return;
    last = exhale;
    let j = 0;
    for (let i = 0; i < blades; i++) {
      for (let m = 0; m <= rows; m++) {
        const q = 1 - m / rows;
        const r = 1.438 - q * (1.211 - .792 * exhale);
        const center = (i + .184) * TAU / blades + q * (.681 + .637 * exhale);
        const dip = (.071 + .495 * exhale) * q;
        for (const v of cols) {
          const a = center + (v - .5) * .498;
          const z = cos(a), x = sin(a);
          position.setXYZ(j, x * r, -.067 - dip + (v - .5) * .044, z * r);
          p.set(-x * dip - .11 * z, .741, -z * dip + .11 * x).normalize();
          normals.setXYZ(j, p.x, p.y, p.z);
          j++;
        }
      }
    }
    position.needsUpdate = normals.needsUpdate = true;
  };
  pose(false, 1, 0);
  return pose;
}
