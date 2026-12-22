import { DynamicDrawUsage, Mesh, Object3D, Sphere } from 'three';
import type { BufferAttribute, Group, Vector3 } from 'three';
import { propMaterialDouble } from '../../render/materials.ts';
import { KIND, MeshBuilder } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { detail, packDetails } from '../artDistance.ts';
import type { TierSwitch } from '../artDistance.ts';
import { catwalks } from './catwalks.ts';
import { KITEWICK_HOME } from '../kitewickRoutes.ts';
import { P, PI, SIDES, TAU, V, beam, brass, ease, panel, redwood } from './craft.ts';

const patina: Paint = { color: [0x234c57, 0x73b8a5], kind: KIND.metal };
const light: Paint = { color: [0x65dfef, 0xfaffdf], kind: KIND.glow, emissive: 2.05 };
const copper: Paint = { color: [0x813047, 0xd55436], kind: KIND.metal };
const pivotY = -2.18;
const pivotZ = 5.62;

/** The red lengths are laced beneath a spar, with four lighter gores
 * and a gold hem. The fabric between battens bows out on the lee side. */
function fin(b: MeshBuilder, s: number, d: number, pleat: number[], slope: number[]): void {
  const at = (u: number, v: number) => {
    const rise = Math.sin(PI * u);
    const lobe = Math.sin(PI * 4 * u) ** 2;
    const reach = .72 + (1 - u) * .75 + 2.58 * rise - lobe * .34;
    return V(
      s * (2.36 + 14.35 * u + (.71 + u * .63) * v),
      -.09 * v - Math.sin(PI * v) * (.07 + .24 * rise + .13 * lobe),
      d * reach * v,
    );
  };
  const cut = (u: number) => {
    const ray = Math.cos(4 * PI * u) ** 6;
    return [0, .15, .19, .25, .28 + .14 * ray, .34 + .14 * ray, .5, .75, .79, .943, 1];
  };
  const dyes = [P.plum, P.sail, P.brick, P.brick, P.red, 0xe85a2c, 0xe85a2c, P.ivory, P.brick, P.amber];
  // Three creases, four leaves. Opposing hinges on either side of a seam
  // share the same height at all times, even on the scalloped trailing edge.
  const lift = (u: number, v: number) => Math.abs(at(u, 1).z) * Math.abs(v - .5 * Math.round(v * 2));
  const tilt = (v: number) => (Math.floor(4 * v) % 2 === 0 ? d : -d);
  const build = (n: number, rows: number[]) => {
    for (let j = 0; j < n; j++) {
      const x = j / n, y = (j + 1) / n;
      const a = cut(x), c = cut(y);
      for (let i = 1; i < rows.length; i++) {
        const lo = rows[i - 1], hi = rows[i];
        const color = lo === 5 && (j === n / 2 || j === n / 2 - 1) ? P.sail : dyes[lo];
        const first = b.vertexCount;
        const face = tilt((a[lo] + a[hi]) * .5);
        pleat[first] = lift(x, a[lo]);
        pleat[first + 1] = lift(y, c[lo]);
        pleat[first + 2] = lift(y, c[hi]);
        pleat[first + 3] = lift(x, a[hi]);
        for (let vertex = first; vertex < first + 4; vertex++) slope[vertex] = face;
        panel(b, at(x, a[lo]), at(y, c[lo]), at(y, c[hi]), at(x, a[hi]), color, 0, 0, .76);
      }
    }
  };
  const close = detail(b, 'near');
  build(20, [0,1,2,3,4,5,6,7,8,9,10]);
  for (let q = 0; q <= 4; q++) {
    const u = q / 4;
    for (let j = 0; j < 4; j++) {
      const start = b.vertexCount;
      b.beam(at(u, j / 4), at(u, (j + 1) / 4), .091 - j * .006, j < 2 ? redwood : brass);
      // A box has two rings of vertices at its ends. Interpolate their
      // lift along the batten once, after baking the rest coordinates.
      const face = tilt((j + .5) / 4), intercept = lift(u, j / 4) - face * at(u, j / 4).z;
      for (let i = start; i < b.vertexCount; i++) {
        pleat[i] = intercept;
        slope[i] = face * 2;
      }
    }
    const p = at(u, 1);
    b.blob(.11, .11, .14, 0, brass, p.x, p.y, p.z);
  }
  close();
  const simple = detail(b, 'beyondNear');
  build(12, [0,3,6,7,10]);
  simple();
}

/** Each jaw is through-bolted to two stringers. The square heel holds
 * the axle while the cheeks of the drum rotate with the cloth. */
function pivots(b: MeshBuilder): void {
  for (const d of SIDES) for (const s of SIDES) {
    b.push().translate(0, pivotY, d * pivotZ);
    b.pole(V(s * 2.06, 0, 0), V(s * 17.01, 0, 0), .17, 7, redwood);
    for (const x of [2.34, 9.54, 16.68]) {
      b.push().translate(s * x, 0, 0);
      b.beam(V(0, 0, 0), V(-1.28, 1.68, -.62 * d), .237, beam);
      b.beam(V(0, 0, 0), V(1.28, 1.68, -.62 * d), .237, beam);
      const drum = detail(b, 'throughMid');
      b.pole(V(-.33, 0, 0), V(.33, 0, 0), .312, 9, patina);
      for (const t of SIDES) b.pole(V(.237 * t, 0, 0), V(.321 * t, 0, 0), .355, 9, brass);
      drum();
      const fine = detail(b, 'near');
      b.box(.28, 1.18, .29, copper, 0, .43, 0);
      b.beam(V(0, .92, 0), V(.2 * s, 1.71, -1.11 * d), .15, brass);
      for (let j = 0; j < 4; j++) b.box(.171, .149, .095, brass, 0, .09 + j * .23, .18 * d);
      fine();
      b.pop();
    }
    b.pop();
  }
}

/** The chime under the fountain follows gravity on nested hoops. */
function eye(b: MeshBuilder): void {
  b.ring(1.75, .146, 6, 24, brass);
  const slots = detail(b, 'throughMid');
  b.ring(1.51, .093, 5, 24, copper);
  for (let i = 0; i < 12; i++) {
    b.push().rotateY(TAU * i / 12);
    b.box(.23, .25, .47, patina, 0, 0, 1.65);
    b.box(.12, .16, .22, light, 0, -.08, 1.62);
    b.pop();
  }
  slots();
  for (const s of SIDES) b.pole(V(1.81 * s, 0, 0), V(1.03 * s, 0, 0), .135, 7, brass);
}

function chime(b: MeshBuilder): void {
  b.lathe([[.035,.64],[.46,.46],[.66,-.31],[.92,-.53],[1.01,-.52],[1,-.38],
    [.81,-.26],[.67,.19],[.49,.58],[.21,.74],[.039,.77]], 16, brass);
  b.cyl(.085,.095,1.02,7,redwood,0,-.67,0);
  b.blob(.29, .32, .29, 1, light, 0, -.65, 0);
  const carving = detail(b, 'throughMid');
  b.ring(1.22, .114, 5, 24, patina);
  b.ring(.855,.05,5,20,light,0,-.52,0);
  b.ring(.696,.05,5,20,copper,0,.144,0);
  for (let j = 0; j < 8; j++) {
    b.push().rotateY(TAU * j / 8);
    b.beam(V(0, 0, 1.24), V(0, .44, .5), .107, brass);
    b.box(.147, .27, .108, patina, 0, -.078, .749);
    b.pop();
  }
  carving();
}

/** Lift yard and brake before rolling the four drums out of their shoes.
 * Position drives the whole action, including a reversed trip or reload. */
function keelExtension(at: Vector3): number {
  return ease(2.2, 12, at.distanceTo(KITEWICK_HOME));
}

type Motion = (frame: Object3D, time: number, open: number, wind: number) => void;
export function keel(deck: Group, levels: TierSwitch[]) {
  const b = new MeshBuilder();
  const pleat: number[] = [], slope: number[] = [];
  const groups: {from: number; to: number; motion: Motion}[] = [];
  const span = (make: () => void, motion: Motion) => {
    const from = b.vertexCount;
    make();
    groups.push({from, to: b.vertexCount, motion});
  };
  for (const d of SIDES) for (const s of SIDES) {
    span(() => fin(b, s, d, pleat, slope), (p, time, open, wind) => {
      // The blade on the lower side pays out less line in a bank.
      const side = s * deck.rotation.z - d * deck.rotation.x;
      const ripple = .079 * wind * Math.sin(time * 1.85 + .96 * d + .51 * s);
      const draw = ease(0, .86 + .07 * (d + 1), open);
      p.position.set(0, pivotY, pivotZ * d);
      p.rotation.x = d * (1.15 + .57 * side + ripple) * draw;
    });
  }
  const clothEnd = b.vertexCount;
  const height = (open: number) => -1.837 - 2.83 * open;
  span(() => {
    b.cyl(.196, .25, 2.74, 8, patina);
    for (let i = 0; i < 4; i++) b.cyl(.254, .26, .118, 9, brass, 0, .88 + i * .48, 0);
    for (const s of SIDES) {
      b.beam(V(0, .93, 0), V(0, 0, 1.76 * s), .169, redwood);
      b.pole(V(0, 0, s * 1.55), V(0, 0, s * 1.994), .129, 7, brass);
    }
  }, (p, _, open) => { p.position.y = height(open); });
  const lean = (t: number, open: number) => open * (.174 * Math.sin(1.96 * t) - deck.rotation.z);
  span(() => eye(b), (p, t, open) => {
    p.position.y = height(open);
    p.rotation.z = lean(t, open);
  });
  span(() => chime(b), (p, t, open) => {
    p.position.y = height(open);
    p.rotation.set(open * (.235 * Math.sin(2.37 * t) - deck.rotation.x), 0, lean(t, open), 'ZXY');
  });
  const animated = b.vertexCount;
  pivots(b);
  catwalks(b);

  const g = b.build();
  levels.push(packDetails(b, g));
  g.boundingBox = null;
  g.boundingSphere = new Sphere(V(0,-3,0), 25);
  const mesh = new Mesh(g, propMaterialDouble());
  mesh.name = 'Kitewick • sounding bell and four leeboards';
  deck.add(mesh);
  const pos = g.getAttribute('position') as BufferAttribute;
  const norm = g.getAttribute('normal') as BufferAttribute;
  pos.setUsage(DynamicDrawUsage);
  norm.setUsage(DynamicDrawUsage);
  const out = pos.array as Float32Array, n = norm.array as Int8Array;
  const rest = out.slice(0, animated * 3), normal = n.slice(0, animated * 4);
  const lifts = new Float32Array(clothEnd), faces = new Int8Array(clothEnd);
  for (let i = 0; i < clothEnd; i++) {
    const face = slope[i] ?? 0;
    faces[i] = Math.sign(face);
    lifts[i] = (pleat[i] ?? 0) + (Math.abs(face) === 2 ? faces[i] * rest[3 * i + 2] : 0);
  }
  const frame = new Object3D();
  let resting = false;
  function turn(time: number, wind: number) {
    const open = keelExtension(deck.position);
    if (resting && open === 0) return;
    resting = open === 0;
    const fold = 1.455 * (1 - ease(.012, .641, open));
    const sin = Math.sin(fold), cos = Math.cos(fold);
    for (const {from, to, motion} of groups) {
      frame.position.set(0,0,0);
      frame.rotation.set(0,0,0);
      motion(frame, time, open, wind);
      frame.updateMatrix();
      const m = frame.matrix.elements;
      for (let i = from; i < to; i++) {
        const j = 3 * i, k = 4 * i;
        const x = rest[j], a = normal[k];
        let y = rest[j + 1], z = rest[j + 2], c = normal[k + 1], d = normal[k + 2];
        if (i < clothEnd && fold > 0) {
          y += sin * lifts[i];
          z *= cos;
          if (faces[i]) {
            c = normal[k + 1] * cos + faces[i] * normal[k + 2] * sin;
            d = normal[k + 2] * cos - faces[i] * normal[k + 1] * sin;
          }
        }
        for (let h = 0; h < 3; h++) {
          out[j + h] = m[h] * x + m[h + 4] * y + m[h + 8] * z + m[h + 12];
          n[k + h] = Math.round(m[h] * a + m[h + 4] * c + m[h + 8] * d);
        }
      }
    }
    // Keep stationary planking, cable drums and gudgeons off the bus.
    pos.clearUpdateRanges();
    pos.addUpdateRange(0, animated * 3);
    norm.clearUpdateRanges();
    norm.addUpdateRange(0, animated * 4);
    pos.needsUpdate = norm.needsUpdate = true;
  }
  let time = 0, wind = 0;
  return {
    animate(t: number, strength: number) {
      time = t;
      wind = strength;
      if (mesh.visible) turn(time, wind);
    },
    view(eye: Vector3) {
      // The street completely occludes the mechanism from its interior.
      // Avoid both the draw and the CPU skinning on deck.
      const was = mesh.visible;
      mesh.visible = eye.y < 0 || Math.abs(eye.x) > 18.6 || Math.abs(eye.z) > 11.67;
      if (!was && mesh.visible) turn(time, wind);
    },
  };
}
