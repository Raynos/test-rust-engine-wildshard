import { Mesh } from 'three';
import type { Object3D, Vector3 } from 'three';
import { propMaterial } from '../../render/materials.ts';
import { KIND, MeshBuilder } from '../../util/meshBuilder.ts';
import type { Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import type { Zone } from '../zone.ts';
import { P, PI, SIDES, TAU, V, brass, ease, panel } from './craft.ts';
import { foundation, limestone, wash } from './masonry.ts';

const { sin, cos } = Math;
const stone: Paint = { color: [0x986d77, 0xe9be97], kind: KIND.rock, ao: [0.73, 1] };
const oldBrass: Paint = { color: [0x7a4134, 0xc8783c], kind: KIND.metal };
const inlay: Paint = { color: [0x286274, 0x6bc5b2], kind: KIND.metal };
const sky: Paint = { color: [0x46b8d3, 0xa9f4eb], kind: KIND.glow, emissive: 1.54 };
const white: Paint = { color: [0xbbfcf5, 0xffe9be], kind: KIND.glow, emissive: 2.34 };

/** Wedge-shaped treads, crowned in the center to catch a grazing sun. */
function ringSteps(b: MeshBuilder, r0: number, r1: number, y: number, n: number): void {
  b.cyl(r1 - 0.052, r1 - 0.012, 0.292, n, wash, 0, y - 0.339, 0);
  const cap = detail(b, 'throughMid');
  const corner = (r: number, a: number, h: number) => V(r * Math.cos(a), y + h, r * Math.sin(a));
  for (let i = 0; i < n; i++) {
    const a = i * TAU / n + 0.006, c = (i + 1) * TAU / n - 0.006;
    const height = (i % 3) * 0.003;
    const paint = i % 4 ? stone : limestone;
    const back = r1 - 0.056;
    const start = corner(r0, a, height), stop = corner(r0, c, height);
    const A = corner(back, a, height), C = corner(back, c, height);
    const edge = corner(r1, a, height - 0.047), end = corner(r1, c, height - 0.047);
    const toe = corner(r1, a, -0.307), heel = corner(r1, c, -0.307);
    b.quad(start, stop, C, A, paint);
    b.quad(A, C, end, edge, paint);
    b.quad(edge, end, heel, toe, paint);
    b.tri(start, A, edge, foundation);
    b.tri(C, stop, end, foundation);
  }
  cap();
}

function rose(b: MeshBuilder): void {
  b.cyl(2.512, 2.62, 0.628, 16, foundation, 0, -0.521, 0);
  ringSteps(b, 1.594, 2.512, 0.203, 18);
  ringSteps(b, 1.039, 1.763, 0.53, 15);
  b.cyl(1.208, 1.316, 0.176, 20, inlay, 0, 0.383, 0);
  b.ring(1.281, 0.06, 6, 21, brass, 0, 0.551, 0);
  b.ring(1.18, 0.025, 4, 27, sky, 0, 0.571, 0);
  b.cyl(0.511, 0.69, 0.173, 10, oldBrass, 0, 0.554, 0);
  b.cyl(0.418, 0.47, 0.085, 10, sky, 0, 0.711, 0);
  const trim = detail(b, 'near');
  b.ring(0.517, 0.056, 5, 15, brass, 0, 0.753, 0);
  for (let i = 0; i < 12; i++) {
    b.push().rotateY(TAU * i / 12);
    b.tri(V(0, 0.576, 1.081), V(0.119, 0.574, 0.577), V(-0.119, 0.574, 0.577), i % 3 ? brass : sky);
    b.tri(V(-0.064, 0.21, 1.82), V(0, 0.213, 2.368), V(0.064, 0.21, 1.82), oldBrass);
    b.box(0.037, 0.027, 0.221, brass, 0, 0.541, 1.508);
    b.pop();
  }
  trim();
}

function vane(b: MeshBuilder, cloth: MeshBuilder, angle: number, h: number, color: number): void {
  for (const m of [b, cloth]) m.push().rotateY(angle).translate(0, 0.184, 2.031);
  b.cyl(0.39, 0.48, 0.296, 8, foundation);
  b.cyl(0.368, 0.411, 0.165, 8, brass, 0, 0.279, 0);
  b.cyl(0.323, 0.369, 0.342, 8, limestone, 0, 0.441, 0);
  b.cyl(0.352, 0.317, 0.136, 8, oldBrass, 0, 0.771, 0);
  // The paired jaws are cut from one profile, then spread apart.
  // Seen across the crystal the narrow side shows a hooked stone.
  const levels = [
    [0.87, 0.13, 0.126, 0, 0.243], [1.254, 0.06, 0.137, -0.008, 0.214],
    [h * 0.629, 0.222, 0.098, -0.148, 0.198], [h * 0.761, 0.217, 0.087, -0.258, 0.188],
    [h * 0.917, 0.099, 0.078, -0.226, 0.132], [h, 0.059, 0.061, -0.147, 0.091],
  ];
  const rim = (s: number, i: number, x: number, z: number) => {
    const [y, off, w, depth, r] = levels[i];
    return V(off * s + w * x, y, depth + r * z);
  };
  for (const s of SIDES) {
    for (let i = 0; i < levels.length - 1; i++) {
      const p = i === 3 ? brass : stone;
      for (const t of SIDES) {
        b.quad(rim(s, i, -t, t), rim(s, i, t, t), rim(s, i + 1, t, t), rim(s, i + 1, -t, t), p);
        b.quad(rim(s, i, t, t), rim(s, i, t, -t), rim(s, i + 1, t, -t), rim(s, i + 1, t, t), p);
      }
      const end = detail(b, 'near');
      b.beam(rim(s, i, 0, 1), rim(s, i + 1, 0, 1), 0.042, oldBrass);
      b.beam(rim(s, i, 0, -1), rim(s, i + 1, 0, -1), 0.047, inlay);
      end();
    }
    b.box(0.137, 0.095, 0.149, brass, s * 0.068, h + 0.005, -0.132);
  }
  b.push().translate(0, h * 0.696, -0.179);
  b.torus(0.177, 0.052, 5, 9, oldBrass);
  b.push().rotateX(PI / 2);
  b.cyl(0.133, 0.133, 0.128, 7, sky, 0, -0.064, 0);
  b.pop();
  b.pop();
  b.pole(V(-0.641, h - 0.16, -0.183), V(0.641, h - 0.16, -0.183), 0.043, 6, oldBrass);
  b.blob(0.124, 0.209, 0.121, 0, inlay, 0, h + 0.188, -0.132);
  const close = detail(b, 'near');
  for (const s of SIDES) {
    b.blob(0.088, 0.081, 0.089, 0, brass, s * 0.641, h - 0.16, -0.183);
    b.box(0.08, 0.155, 0.095, brass, s * 0.501, h - 0.199, -0.177);
    b.push().translate(0, 1.321, s * 0.19).rotateZ(PI / 4);
    b.box(0.196, 0.196, 0.146, brass);
    b.box(0.124, 0.124, 0.157, inlay);
    b.box(0.062, 0.062, 0.177, sky);
    b.pop();
  }
  close();
  for (const s of SIDES) {
    const n = 9;
    const point = (u: number, j: number) => {
      const t = j / n, phi = t * 9.8;
      const width = (0.457 + 0.203 * u + 0.147 * t * t) * s;
      return V(width, h - 0.168 - t * (1.621 + s * 0.242) - (j === n && u === 0.5 ? 0.111 : 0),
        -0.185 + 0.103 * sin(phi) * t - t * 0.148);
    };
    for (let j = 0; j < n; j++) for (const u of [0, 0.5]) {
      const dye = j === 0 || j === n - 3 ? P.amber : j === n - 1 ? P.ivory : s < 0 ? color : 0x439ca1;
      panel(cloth, point(u, j), point(u, j + 1), point(u + 0.5, j + 1), point(u + 0.5, j),
        dye, 0.593 * j / n, 0.593 * (j + 1) / n);
    }
  }
  votive(b, cloth, color, h);
  b.pop();
  cloth.pop();
}

function windglass(b: MeshBuilder): void {
  const upper = V(0, 2.894, 0), lower = V(0, 1.202, 0);
  for (let j = 0; j < 8; j++) {
    const a = j * PI / 4, c = a + PI / 4;
    const point = (t: number, y: number, r: number) => V(cos(t) * r, y, sin(t) * r);
    const A = point(a, 2.141, 0.429), C = point(c, 2.141, 0.429);
    const D = point(a, 1.961, 0.445), E = point(c, 1.961, 0.445);
    const tone: Paint = { color: [0x2482a4, 0x7bddeb], kind: KIND.glow, emissive: 0.823 };
    b.tri(A, upper, C, j % 3 === 1 ? white : j % 3 ? sky : tone);
    b.quad(A, C, E, D, j % 2 ? brass : inlay);
    b.tri(E, lower, D, j % 2 ? tone : sky);
  }
  b.ring(0.429, 0.028, 4, 16, brass, 0, 2.133, 0);
  b.ring(0.439, 0.019, 4, 16, brass, 0, 1.965, 0);
}

/** The belfry itself carries the weight of this small travelling
 * shrine. Fold the two vanes into the copper cheeks of the bell. */
export function bellShrine(b: MeshBuilder): void {
  b.push().translate(0, 0, 2.46);
  b.torus(1.313, .074, 7, 32, oldBrass, 0, 2.16, -.351);
  b.torus(1.196, .033, 5, 32, brass, 0, 2.16, -.332);
  b.ring(1.04,.037,5,28,oldBrass,0,.026,0);
  b.ring(.733,.015,4,28,inlay,0,.035,0);
  windglass(b);
  b.lathe([[.48,.021],[.48,.137],[.28,.241],[.121,.667],[.355,.972],[.358,1.025],[.02,1.086]],
    14, oldBrass);
  b.ring(.304,.041,5,16,brass,0,.931,0);
  for(const s of SIDES){
    const a=V(.405*s,3.42,-.391);
    b.pole(V(0,3.87,-.56),a,.066,6,brass);
    for(let i=0;i<5;i++){
      const p=V((.811+i*.208)*s,3.54-i*.115,-.446);
      const q=V((1.022+i*.204)*s,3.9-i*.164,-.459);
      b.tri(a,p,q,i%2?brass:inlay,true);
      b.pole(a,q,.021,4,brass,.036);
      b.blob(.067,.076,.051,1,i===0?white:brass,q.x,q.y,q.z);
    }
    b.pole(V(.79*s,1.097,-.378),V(.36*s,.281,-.06),.08,6,brass);
  }
  b.pop();
}

export function windShrine(k: Kit, yaw = 0): void {
  k.b.push().rotateY(yaw);
  k.cloth.push().rotateY(yaw);
  rose(k.b);
  for (const s of SIDES) vane(k.b, k.cloth, s * 1.286, 3.514, 0xb64539);
  vane(k.b, k.cloth, PI, 4.353, P.plum);
  windglass(k.b);
  k.b.pop();
  k.cloth.pop();
  k.light(0, 2, 0, 2.1, 0x74e7f8);
  k.solid(0, 0.2, 0, 1.5, 0.35, 1.5, 'stone');
}

/** A live attunement has a short catch and a two-second answering ring.
 * A continued voyage starts in its saved position without replaying it. */
export function shrineOrbit(seconds: number, time: number, lit: boolean): readonly [number, number, number] {
  if (!lit) return [0.808, 0, 0];
  const catchUp = ease(0, 0.411, seconds);
  const swing = Math.exp(-1.916 * seconds) * sin(11.23 * seconds);
  const radius = 1 + 0.061 * sin(time * 1.319);
  const y = 0.808 + 1.31 * catchUp + 0.348 * swing + 0.068 * sin(2.09 * time) * catchUp;
  const tilt = catchUp * (0.379 + 0.069 * sin(1.27 * time)) + 0.339 * swing;
  const initial = (time - seconds) * 0.547;
  const nearest = Math.atan2(sin(initial), cos(initial));
  const spin = catchUp * (TAU + 0.229 * radius) + time * 0.547 - (1 - catchUp) * nearest;
  return [y, tilt, spin];
}

/** The pivot is in the same local space as the shrine. It also rides
 * a moving surface without using a separate scene-space origin. */
export function shrineCrown(zone: Zone, parent: Object3D, center: Vector3, siteId: string): void {
  const b = new MeshBuilder();
  b.ring(0.771, 0.053, 5, 25, brass);
  b.ring(0.706, 0.019, 4, 25, sky);
  for (let i = 0; i < 5; i++) {
    b.push().rotateY(i * TAU / 5);
    b.box(0.149, 0.153, 0.143, oldBrass, 0, 0, 0.77);
    b.push().translate(0, 0, 0.876).rotateY(PI / 4);
    b.box(0.193, 0.092, 0.193, inlay);
    b.box(0.123, 0.119, 0.123, white);
    b.pop();
    b.pop();
  }
  const mesh = new Mesh(b.build(), propMaterial());
  mesh.name = 'Wind shrine • ' + siteId;
  mesh.position.copy(center);
  mesh.position.y += 0.808;
  parent.add(mesh);
  let lit = false, seen: readonly string[] | undefined, time = -10;
  const point = V(0, 0, 0);
  zone.h.world.onView.push((eye) => {
    const shrines = zone.ctx?.rpg.shrines;
    const now = shrines?.includes(siteId) ?? false;
    if (seen !== shrines) time = -10;
    else if (now && !lit) time = zone.time;
    seen = shrines;
    lit = now;
    const focus = parent === zone.h.scene ? center : point.copy(center).applyMatrix4(parent.matrixWorld);
    mesh.visible = eye.distanceToSquared(focus) < 84 * 84;
    if (!mesh.visible) return;
    const [y, tilt, spin] = shrineOrbit(zone.time - time, zone.time, lit);
    mesh.position.y = center.y + y;
    mesh.rotation.set(tilt, spin, 0, 'YXZ');
  });
}

export function buildWindShrine(zone: Zone, k: Kit, siteId: string, yaw: number): void {
  // Turn the vanes to leave the crystal visible between them from the gate.
  windShrine(k, siteId === 'westgate' ? yaw - .63 : yaw);
  shrineCrown(zone, zone.h.scene, k.world(0, 0, 0), siteId);
}

/** Thin collars bind the brass chime to the stone. A short tassel is
 * knotted by hand onto one side only, opposing each long ribbon. */
function votive(b: MeshBuilder, cloth: MeshBuilder, color: number, h: number): void {
  const end = detail(b, 'near');
  b.cyl(0.339, 0.373, 0.092, 8, oldBrass, 0, 0.481, 0);
  for (let i = 0; i < 8; i++) {
    b.push().rotateY(i * PI / 4);
    b.box(0.078, 0.161, 0.045, brass, 0, 0.682, 0.329);
    b.box(0.084, 0.057, 0.056, inlay, 0, 0.631, 0.339);
    b.pop();
  }
  for (const [y, size] of [[1.075, 0.242], [1.481, 0.244]]) {
    b.box(size * 2.149, 0.125, size * 2 + 0.029, { color, finish: 16 }, 0, y, -0.035);
    b.box(size * 2.211, 0.04, size * 2 + 0.038, brass, 0, y - 0.044, -0.035);
  }
  b.push().translate(0, h * 0.696, -0.174);
  for (const s of SIDES) {
    b.torus(0.154, 0.033, 4, 11, brass, 0, 0, s * 0.131);
    b.torus(0.121, 0.014, 3, 11, sky, 0, 0, s * 0.105);
    b.push().translate(0, 0, s * 0.133).rotateZ(PI / 4);
    b.box(0.093, 0.093, 0.093, brass);
    b.pop();
  }
  b.pop();
  for (const s of SIDES) {
    b.pole(V(s * 0.396, h - 0.162, -0.18), V(s * 0.628, h - 0.162, -0.18), 0.053, 6, brass);
    for (let j = 0; j < 2; j++) {
      b.push().translate(s * (0.473 + j * 0.139), h - 0.154, -0.181).rotateY(PI / 2);
      b.torus(0.061, 0.015, 3, 7, { color, finish: 16 });
      b.pop();
    }
  }
  b.pole(V(-0.269, 0.518, 0.382), V(-0.246, 1.097, 0.164), 0.022, 6, brass);
  b.blob(0.078, 0.084, 0.071, 0, inlay, -0.262, 0.776, 0.29);
  for (let i = 0; i < 4; i++) {
    const x = -0.287 + i * 0.018;
    panel(cloth, V(x, 0.528, 0.384), V(x - 0.22 + i * 0.052, 0.14 + i * 0.021, 0.592),
      V(x - 0.148 + i * 0.052, 0.17 + i * 0.019, 0.596), V(x + 0.017, 0.528, 0.384),
      i % 2 ? P.amber : color, 0, 0.269);
  }
  end();
}
