/** The Orchard wheel lifts irrigation water in twenty turning buckets.
 * Work in the axle plane so an older parcel keeps its tangential speed
 * when the spout turns away from it. All water shares a single draw. */
import { DynamicDrawUsage, Mesh, Sphere } from 'three';
import type { BufferAttribute, Group } from 'three';
import { propMaterialDouble } from '../../render/materials.ts';
import { hexRgb, KIND, MeshBuilder } from '../../util/meshBuilder.ts';
import type { Zone } from '../zone.ts';
import { P, V, SIDES, TAU, beam, brass, ease, redwood } from './craft.ts';

const { sin, cos } = Math;
const poolY = -5.139;
const water = 0x75c8c0, foam = 0xfff0cc;
const speed = 0.55;
const gutterZ = 1.36;
const gutterY = (x: number) => 1.51 + x * 0.054;

/** Exposed bucket mouth and the outboard drain through the lower lip.
 * The wheel side with the brass outlet faces the incoming board. */
export function scoop(b: MeshBuilder): void {
  b.box(0.379, 0.113, 1.613, redwood, -0.122, 0.417, 0);
  for (const s of SIDES) {
    b.box(0.372, 0.877, 0.078, beam, -0.125, -0.018, s * 0.73);
    b.box(0.054, 0.855, 0.086, { color: P.sail }, -0.316, -0.024, s * 0.73);
  }
  b.box(0.246, 0.076, 0.686, brass, -0.269, -0.463, 1.008);
  for (const s of SIDES) b.box(0.042, 0.123, 0.675, redwood, -0.265 + s * 0.119, -0.424, 1.008);
}

/** Receiving gutter and two end cheeks. Closed only at the high end. */
export function aqueduct(b: MeshBuilder): void {
  const a = V(-1.947, gutterY(-1.947), gutterZ), c = V(3.824, gutterY(3.824), gutterZ);
  b.beam(a, c, 0.163, beam, 0.604);
  const offset = (s: number) => V(0, 0.092, s * 0.272);
  for (const s of SIDES) b.beam(a.clone().add(offset(s)), c.clone().add(offset(s)), 0.275, redwood, 0.091);
  b.beam(a.clone().add(V(0, 0.112, 0)), c.clone().add(V(0, 0.112, 0)), 0.062, { color: water, kind: KIND.water }, 0.458);
  for (const x of [-1.781, 0.064, 1.799, 3.621]) {
    const h = gutterY(x);
    b.box(0.096, 0.348, 0.698, brass, x, h + 0.071, gutterZ);
    b.box(0.133, 0.078, 0.739, beam, x, h - 0.107, gutterZ);
    b.beam(V(x, h - 0.087, 1.65), V(x * 0.807, h - 0.124, 1.936), 0.151, redwood);
  }
  b.box(0.117, 0.276, 0.614, beam, 3.801, gutterY(3.801) + 0.088, gutterZ);
  b.beam(V(-1.84, gutterY(-1.84) - 0.154, 1.961), V(3.58, gutterY(3.58) - 0.16, 1.961), 0.152, beam);
  for (const s of SIDES) {
    b.beam(V(s * 1.563, gutterY(s * 1.563) - 0.172, 1.946), V(0, 0.338, 1.953), 0.135, redwood);
  }
  b.beam(V(3.547, 1.517, 1.949), V(0, -0.092, 1.944), 0.139, redwood);
}

/** Each narrow strip has independent edges, so breaking water can taper
 * at either end. Inactive parcels collapse inside their own time slice. */
export function millRace(z: Zone, wheel: Group): void {
  const b = new MeshBuilder();
  const band = (n: number, color: number, side: boolean) => {
    const [r, g, l] = hexRgb(color);
    let index = b.vertexCount;
    for (let i = 0; i <= n; i++) {
      for (const s of SIDES) {
        b.rawVertex(0, 0, 0, side ? 0.92 : 0, 0.392, side ? 0 : 0.92,
          r, g, l, s < 0 ? 0.861 : 1, KIND.water, 0, 0.22, 0.46);
      }
      if (i) {
        b.rawTri(index, index + 2, index + 3);
        b.rawTri(index, index + 3, index + 1);
        index += 2;
      }
    }
  };
  const n = 14, gutterN = 13, spillN = 11;
  for (let i = 0; i < 20; i++) {
    band(n, water, false);
    band(n, foam, false);
  }
  for (let i = 0; i < 5; i++) band(gutterN, i % 2 ? water : foam, true);
  for (let i = 0; i < 14; i++) band(spillN, i % 3 ? water : foam, true);
  const splashes = 20, flecks = 9;
  for (let i = 0; i < splashes * flecks; i++) band(2, i % 3 ? foam : water, false);
  const wet = new Float32Array(splashes), hit = new Float32Array(splashes);
  const geo = b.build();
  geo.boundingSphere = new Sphere(V(0, -3.46, 0), 11.91);
  geo.boundingBox = null;
  const position = geo.getAttribute('position') as BufferAttribute;
  position.setUsage(DynamicDrawUsage);
  const mesh = new Mesh(geo, propMaterialDouble());
  mesh.name = 'Orchard • the watercourse';
  mesh.position.copy(wheel.position);
  mesh.rotation.y = wheel.rotation.y;
  z.h.scene.add(mesh);
  const points = position.array;
  let index = 0;
  const strip = (x: number, y: number, depth: number, width: number, side: boolean) => {
    points[index++] = x - (side ? 0 : width);
    points[index++] = y;
    points[index++] = depth - (side ? width : 0);
    points[index++] = x + (side ? 0 : width);
    points[index++] = y;
    points[index++] = depth + (side ? width : 0);
  };
  const update = () => {
    index = 0;
    const t = z.time;
    wet.fill(0);
    for (let j = 0; j < 20; j++) {
      const theta = TAU * j / 20 + wheel.rotation.z;
      const phase = Math.atan2(sin(theta), cos(theta));
      if (phase < -1.08 || phase > 0.313) {
        points.fill(0, index, index + 12 * (n + 1));
        index += 12 * (n + 1);
        continue;
      }
      for (let edge = 0; edge < 2; edge++) for (let i = 0; i <= n; i++) {
        const age = i * 0.075;
        const a = phase - speed * age;
        const tilt = a - 0.38;
        // Spout coordinates from scoop() after the blade's fixed pitch.
        const x = -4.82 * sin(a) - 0.269 * cos(tilt) + 0.422 * sin(tilt);
        const y = 4.82 * cos(a) - 0.269 * sin(tilt) - 0.422 * cos(tilt);
        const px = x - age * speed * y;
        const floor = gutterY(px) + 0.136;
        const py = y + (x * speed - 0.42) * age - 4.905 * age * age;
        const weight = ease(-1.08, -0.942, a) * (1 - ease(-0.489, -0.328, a));
        if (py < floor && wet[j] === 0 && weight > 0) {
          hit[j] = px;
          wet[j] = weight;
        }
        const ripple = sin(20.743 * t + j * 4.193 - 23.51 * age);
        const width = weight * (0.082 - age * 0.048 + ripple * 0.018) * ease(-0.149, 0.198, py - floor);
        strip(px + edge * width * 0.85 + age * 0.082 * ripple, Math.max(floor, py),
          gutterZ + 0.114 * age + edge * 0.018 + ripple * age * 0.022, edge ? width * 0.235 : width, false);
      }
    }
    for (let j = 0; j < 5; j++) for (let i = 0; i <= gutterN; i++) {
      const age = i * 0.089;
      const ripple = sin(j * 13.51 + 12.7 * age - 9.62 * t);
      const x = -1.907 - age * (0.995 + 0.042 * j + ripple * 0.093);
      const y = 1.533 - 4.905 * age * age;
      strip(x, Math.max(poolY, y), 1.099 + j * 0.08 + ripple * age * 0.048,
        (j % 2 ? 0.101 : 0.038) * (1 + 0.31 * ripple), true);
    }
    for (let j = 0; j < 14; j++) for (let i = 0; i <= spillN; i++) {
      const age = i * (0.063 + 0.006 * (j % 7));
      const ripple = sin(3.571 * j + 6.71 * t - 8.2 * age);
      const width = (0.15 + 0.033 * ripple) * (1 - i / spillN);
      strip(3.834 + age * (0.94 + 0.44 * cos(j * 49) + 0.065 * ripple),
        poolY - 4.905 * age * age, (j - 6.5) * 0.215 + age * 0.126 * ripple, width, true);
    }
    for (let j = 0; j < splashes; j++) {
      if (!wet[j]) {
        points.fill(0, index, index + 18 * flecks);
        index += 18 * flecks;
        continue;
      }
      const top = gutterY(hit[j]) + 0.17;
      for (let i = 0; i < flecks; i++) {
        const age = (t * 2.32 + 0.211 * i + j * 0.279) % 1;
        const h = (0.231 + sin(i * 43) * 0.117) * wet[j];
        const y = top + age * (1 - age) * 4 * h;
        const x = hit[j] + age * (cos(i * 53.149) * 0.317 - 0.148);
        const width = 0.043 * wet[j] * (1 - age);
        const d = gutterZ + 0.091 + age * sin(16.7 * i) * 0.181;
        strip(x, y + width * 1.22, d, 0, false);
        strip(x, y, d, width, false);
        strip(x, y - width * 1.41, d, 0, false);
      }
    }
    position.needsUpdate = true;
  };
  update();
  z.h.world.onView.push((eye) => {
    mesh.visible = eye.distanceToSquared(mesh.position) < 112 ** 2;
    if (mesh.visible) update();
  });
}
