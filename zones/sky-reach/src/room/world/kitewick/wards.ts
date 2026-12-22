import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import type { Kit } from '../kit.ts';
import { detail } from '../artDistance.ts';
import { P, PI, SIDES, V, beam, redwood, hemp, stay, brass, laundry } from './craft.ts';

const iron: Paint = { color: P.iron, kind: KIND.metal };
const glass: Paint = { color: [0xc35a2f, 0xffce7c], kind: KIND.glow, emissive: 0.66, ao: [0.5, 1] };
const copper: Paint = { color: [P.plum, P.red], ao: [0.64, 1] };
const brick: Paint = { color: [0x994540, 0xec9969], ao: [0.85, 1] };

function chimney(b: MeshBuilder, x: number, y: number, z: number, scale = 1): void {
  b.push().translate(x, y, z).scale(scale);
  b.box(1.14, 3.57, 0.84, brick, 0, -1.785, 0);
  b.box(1.32, 0.27, 1.06, beam, 0, -0.126, 0);
  for (const s of SIDES) b.cyl(0.189, 0.24, 0.58 + 0.12 * s, 7, brick, s * 0.302, 0, 0);
  const end = detail(b, 'near');
  for (const s of SIDES) {
    b.cyl(0.26, 0.25, 0.14, 9, brick, s * 0.302, 0.51 + 0.12 * s, 0);
    b.cyl(0.191, 0.22, 0.05, 9, { color: P.soot }, s * 0.302, 0.601 + 0.12 * s, 0);
  }
  for (let i = 0; i < 8; i++) {
    const y = -0.42 - i * 0.225;
    b.box(1.17, 0.028, 0.86, redwood, 0, y, 0);
    b.box(0.028, 0.225, 0.85, redwood, i % 2 ? -0.17 : 0.17, y + 0.113, 0);
  }
  end();
  b.pop();
}

/** The inn's breakfast bay faces the orchard. Leaded panes turn the
 * corner under a hipped copper bonnet. A lower gallery can be jumped
 * from the loading lip without narrowing the road to the market. */
export function inn(k: Kit): void {
  const b = k.at(-18.21, 0, 8.42, -PI / 2).b;
  b.box(4.91, 0.32, 2.62, redwood, 0, -0.16, 1.16);
  k.solid(0, -0.16, 1.16, 2.455, 0.16, 1.31);
  b.box(3.49, 0.32, 2.14, beam, 0, 3.26, 0.88);
  k.solid(0, 4.53, 0.74, 1.74, 1.43, 0.88);
  for (const s of SIDES) {
    b.beam(V(s * 1.5, -0.55, -0.23), V(s * 1.5, -0.19, 2.55), 0.23, beam);
    b.boxOn(0.25, 3.33, 0.27, redwood, s * 1.51, 0, 1.73);
    b.beam(V(s * 1.51, 1.92, 1.73), V(s * 0.69, 3.21, 1.73), 0.14, beam);
  }
  b.box(3.86, 0.18, 2.24, redwood, 0, 5.9, 0.92);
  b.box(4.04, 0.32, 2.38, beam, 0, 6.1, 0.92);
  b.box(4.08, 0.072, 2.42, brass, 0, 6.24, 0.92);
  b.quad(V(-2, 6.23, 2.1), V(2, 6.23, 2.1), V(1.18, 7.48, -1.04), V(-1.18, 7.48, -1.04), copper, true);
  for (const s of SIDES) {
    b.tri(V(s * 2, 6.23, -1.04), V(s * 2, 6.23, 2.1), V(s * 1.18, 7.48, -1.04), copper, true);
    b.beam(V(s * 2, 6.26, 2.1), V(s * 1.18, 7.51, -1.04), 0.14, brass);
  }
  k.solids.push({ x: -18.8, y: 6.83, z: 8.42, hx: 1.84, hy: 0.11, hz: 1.67, yaw: -PI / 2, pitch: 0.38, surface: 'wood' });
  b.box(3.24, 2.45, 1.25, beam, 0, 4.55, 0.53);
  const light = (x: number, z: number, yaw: number, width: number, count: number) => {
    b.push().translate(x, 4.6, z).rotateY(yaw);
    b.box(width, 2.45, 0.15, redwood);
    b.box(width - 0.15, 1.8, 0.07, glass, 0, 0.16, 0.094);
    const lines = detail(b, 'throughMid');
    b.box(width, 0.16, 0.25, beam, 0, 0.534, 0.094);
    b.box(width, 0.11, 0.31, brass, 0, -0.767, 0.094);
    for (let j = 0; j <= count; j++) b.box(0.081, 2.41, 0.24, beam, width * (j / count - 0.5), 0, 0.08);
    lines();
    const leading = detail(b, 'near');
    for (let j = 0; j < count; j++) {
      const dx = width / count, x = -width / 2 + dx * (j + 0.5);
      b.box(0.03, 1.4, 0.085, redwood, x, -0.156, 0.116);
      for (const s of SIDES) b.beam(V(x, 0.994, 0.151), V(x + dx * s / 2, 0.62, 0.151), 0.034, iron);
    }
    leading();
    b.pop();
  };
  light(0, 1.85, 0, 2.05, 4);
  for (const s of SIDES) {
    light(1.306 * s, 1.52, 0.87 * s, 0.93, 2);
    light(1.67 * s, 0.524, PI / 2 * s, 1.36, 2);
  }
  const porch = detail(b, 'throughMid');
  b.box(4.94, 0.14, 0.13, beam, 0, 0.93, 2.34);
  for (const s of SIDES) {
    for (let i = 0; i <= 4; i++) b.boxOn(0.1, 0.94, 0.1, beam, (i + 0.5) * 0.52 * s, 0, 2.34);
    b.box(0.11, 0.12, 2.38, beam, s * 2.34, 0.93, 1.19);
    for (let i = 1; i < 4; i++) b.boxOn(0.1, 0.94, 0.1, redwood, s * 2.34, 0, i * 0.57);
    b.pole(V(s * 1.529, 3.16, 2.04), V(s * 1.529, 2.65, 2.04), 0.03, 5, hemp);
    b.box(0.31, 0.22, 0.31, brass, s * 1.51, 0.16, 1.73);
  }
  for (let j = -3; j <= 3; j++) b.beam(V(j * 0.51, 6.26, 2.11), V(j * 0.28, 7.52, -1.04), 0.052, brass);
  porch();
  const lamps = detail(b, 'near');
  for (const s of SIDES) k.lantern(s * 1.529, 2.45, 2.04, 1.64);
  lamps();
  k.at(-15, 0, 8.42, 0);
  chimney(b, -0.78, 10.92, 1.64, 1.1);
  k.solid(-0.78, 10.08, 1.64, 0.612, 1.31, 0.46);
}

/** The mail loft has eight shallow pigeonholes per cabinet,
 * round windows and a slender weather vane above the copper crown. */
export function postOffice(k: Kit): void {
  const b = k.at(16.54, 0, 6.14).b;
  b.push().rotateY(PI / 8);
  b.cyl(2.04, 2.12, 4.69, 8, { color: [0xa75545, P.sail], ao: [0.76, 1] });
  b.cyl(2.24, 2.27, 0.42, 8, beam);
  b.cyl(2.3, 2.27, 0.085, 8, brass, 0, 0.36, 0);
  b.cyl(2.28, 2.24, 0.19, 8, beam, 0, 2.83, 0);
  b.cyl(2.22, 2.41, 0.37, 8, redwood, 0, 4.38, 0);
  b.lathe([[0.001, 4.68], [2.61, 4.68], [2.69, 4.85], [1.67, 5.16], [1.27, 5.65], [1.05, 6.24], [0.05, 6.24]], 8, copper);
  b.cyl(0.98, 0.98, 1.23, 8, glass, 0, 6.21, 0);
  b.cyl(1.14, 1.17, 0.23, 8, beam, 0, 6.16, 0);
  b.lathe([[0.001, 7.36], [1.29, 7.36], [1.36, 7.51], [0.74, 7.86], [0.26, 8.44], [0.021, 8.44]], 8, copper);
  b.cyl(0.086, 0.14, 1.49, 8, brass, 0, 8.32, 0);
  b.pop();
  k.solid(0, 2.325, 0, 1.67, 2.325, 1.67);
  k.solid(0, 2.325, 0, 1.67, 2.325, 1.67, 'wood', PI / 4);
  k.solid(0, 4.82, 0, 1.92, 0.19, 1.92);
  k.solid(0, 5.43, 0, 1.21, 0.43, 1.21, 'wood', PI / 4);
  k.solid(0, 6.84, 0, 0.77, 1.04, 0.77);
  for (let i = 0; i < 8; i++) {
    b.push().rotateY(i * PI / 4);
    b.boxOn(0.147, 4.37, 0.17, redwood, 0.801, 0.02, 1.893);
    b.box(0.12, 1.23, 0.13, beam, 0.354, 6.89, 0.87);
    const trim = detail(b, 'throughMid');
    b.push().rotateY(PI / 8);
    b.beam(V(0, 4.82, 2.71), V(0, 5.21, 1.67), 0.094, brass);
    b.beam(V(0, 5.21, 1.67), V(0, 5.67, 1.27), 0.081, brass);
    b.beam(V(0, 5.67, 1.27), V(0, 6.27, 1.06), 0.067, brass);
    b.beam(V(0, 7.5, 1.4), V(0, 7.87, 0.74), 0.068, brass);
    b.beam(V(0, 7.87, 0.74), V(0, 8.43, 0.26), 0.061, brass);
    b.pop();
    b.push().translate(0, 3.729, 1.95).rotateX(PI / 2);
    b.cyl(0.411, 0.45, 0.15, 12, glass);
    b.pop();
    b.torus(0.402, 0.081, 5, 12, beam, 0, 3.729, 2.064);
    for (const s of SIDES) b.box(0.068, 0.78, 0.08, brass, 0.13 * s, 3.729, 2.13);
    trim();
    if (i === 7) {
      b.box(1.363, 2.46, 0.24, beam, 0, 1.493, 1.93);
      b.box(1.165, 2.24, 0.23, { color: P.brick, grain: 'y' }, 0, 1.493, 1.989);
      b.box(1.41, 0.211, 0.68, redwood, 0, 0.237, 2.131);
      b.box(1.5, 0.123, 0.92, beam, 0, 0.061, 2.24);
      b.box(0.812, 0.188, 0.104, brass, 0, 1.5, 2.127);
      b.box(0.724, 0.061, 0.114, beam, 0, 1.49, 2.142);
    } else {
      const mails = detail(b, 'near');
      b.box(1.37, 1.63, 0.12, beam, 0, 1.688, 1.961);
      b.box(1.534, 0.13, 0.43, redwood, 0, 0.865, 2.049);
      for (let j = 0; j < 4; j++) for (const s of SIDES) {
        const x = 0.321 * s, y = 1.12 + j * 0.381;
        const leaf = (i * 13 + j * 7 + s) % 5 === 0;
        b.box(0.61, 0.343, 0.14, { color: leaf ? P.cedar : P.brick, ao: [0.61, 1], grain: true }, x, y, 2.032);
        b.box(0.254, 0.092, 0.048, brass, x, y + 0.03, 2.11);
        if (leaf) {
          b.push().translate(x, y + 0.141, 2.11).rotateZ(s * 0.14).rotateX(0.24);
          b.box(0.41, 0.21, 0.016, { color: P.ivory });
          b.blob(0.051, 0.051, 0.014, 0, { color: P.red }, 0, 0, 0.01);
          b.pop();
        }
      }
      mails();
    }
    b.pop();
  }
  b.push().translate(0, 9.28, 0).rotateY(0.65);
  b.pole(V(-1.27, 0, 0), V(1.38, 0, 0), 0.04, 5, brass);
  b.tri(V(-1.67, 0, 0), V(-0.97, -0.3, 0), V(-0.97, 0.3, 0), brass, true);
  for (const s of SIDES) {
    b.quad(V(0.464, 0, 0), V(1.074, 0, 0), V(1.41, 0.36 * s, s * 0.071), V(0.941, 0.39 * s, s * 0.085), { color: P.red, finish: 16 }, true);
  }
  b.pop();
  b.blob(0.17, 0.22, 0.17, 1, brass, 0, 9.72, 0);
}

/** Full-height sliding delivery hatch and exterior hoist. The regular
 * workroom opens onto the street. Finished boards leave on the back. */
export function loadingWall(k: Kit): void {
  const b = k.at(-15, 0, -11.27, PI).b;
  b.box(3.37, 3.31, 0.15, beam, 0.51, 1.71, 0);
  b.box(3.77, 0.22, 0.36, redwood, 0.51, 3.57, 0.13);
  b.box(3.61, 0.09, 0.38, brass, 0.51, 3.4, 0.147);
  b.box(7.68, 0.31, 0.21, beam, 0, 0.21, 0);
  const hatch = detail(b, 'throughMid');
  for (const s of SIDES) {
    const x = 0.51 + s * 0.794;
    b.box(1.54, 2.94, 0.18, { color: P.brick, grain: 'y' }, x, 1.71, 0.103);
    b.box(0.152, 3.07, 0.19, redwood, x + s * 0.706, 1.71, 0.218);
    for (const d of SIDES) {
      b.box(1.52, 0.17, 0.174, redwood, x, 1.68 + d * 1.38, 0.21);
      b.beam(V(0.51, 1.71 + d * 1.17, 0.221), V(x + s * 0.49, 1.71, 0.221), 0.084, brass);
    }
    b.box(0.089, 2.86, 0.13, beam, x - 0.75 * s, 1.71, 0.212);
    b.torus(0.114, 0.028, 4, 9, brass, x - 0.59 * s, 1.41, 0.327);
    b.torus(0.11, 0.042, 4, 9, iron, x, 3.424, 0.32);
    b.box(0.115, 0.51, 0.099, iron, x, 3.17, 0.34);
  }
  for (const z of [-1.87, 2.97]) {
    b.boxOn(0.17, 4.16, 0.24, beam, z, 0, 0.091);
    b.beam(V(z, 2.38, 0.1), V(z, 4.27, 0.88), 0.146, redwood);
  }
  b.box(1.1, 1.39, 0.14, glass, -2.781, 2.28, 0);
  for (const s of SIDES) {
    b.box(1.44, 0.16, 0.31, redwood, -2.781, 2.28 + s * 0.71, 0.14);
    b.box(0.14, 1.42, 0.18, beam, -2.781 + s * 0.51, 2.28, 0.081);
    b.box(0.053, 1.42, 0.14, beam, -2.781 + s * 0.19, 2.28, 0.055);
  }
  hatch();
  b.box(2.72, 0.22, 0.27, beam, 2.56, 3.84, 0.81);
  b.box(0.22, 0.28, 2.87, redwood, 2.91, 3.93, 0.91);
  b.beam(V(2.91, 2.54, 0.1), V(2.91, 3.94, 2.1), 0.187, beam);
  const lifting = detail(b, 'throughMid');
  b.push().translate(2.91, 3.79, 2.13).rotateY(PI / 2);
  b.torus(0.246, 0.07, 5, 13, brass);
  b.pop();
  b.pole(V(2.91, 3.79, 2.39), V(2.91, 1.26, 2.39), 0.047, 6, hemp);
  b.torus(0.18, 0.054, 5, 12, brass, 2.91, 1.23, 2.39);
  for (const s of SIDES) b.pole(V(2.91, 1.13, 2.39), V(2.91 + 0.72 * s, 0.41, 2.39), 0.031, 5, hemp);
  b.box(2.37, 0.063, 0.68, { color: P.sail, grain: true }, 2.91, 0.4, 2.39);
  for (const s of SIDES) {
    b.box(0.084, 0.16, 0.72, brass, 2.91 + 0.72 * s, 0.412, 2.39);
    b.beam(V(2.91 + s * 1.15, 0.4, 2.39), V(2.91 + s * 1.46, 0.61, 2.39), 0.071, redwood, 0.62);
  }
  lifting();
}

/** Drying lines on the four deep balconies below the wings.
 * Each wall carries one outward-facing gallery, clear of the street. */
export function galleries(k: Kit): void {
  for (const [x, z, yaw, width, y, color] of [
    [-15, 11.4, 0, 5.65, 3.49, P.red],
    [6.47, 14.4, 0, 5.15, 3.11, P.brick],
    [-6.79, -14.5, PI, 4.82, 3.02, P.amber],
    [15, -11.93, PI, 6.25, 2.78, P.plum],
  ]) {
    const b = k.at(x, 0, z, yaw).b;
    b.box(width, 0.23, 1.81, redwood, 0, y - 0.116, 0.69);
    k.solid(0, y - 0.114, 0.69, width / 2, 0.114, 0.9);
    const mid = detail(b, 'throughMid');
    for (const s of SIDES) {
      const u = (width / 2 - 0.185) * s;
      b.beam(V(u, y - 1.82, -0.16), V(u, y - 0.154, 1.48), 0.22, beam);
      b.box(0.13, 1.19, 0.13, beam, u, y + 0.46, 1.48);
      b.box(0.094, 0.17, 1.67, beam, u, y + 0.95, 0.65);
      b.box(0.11, 0.085, 1.67, redwood, u, y + 0.51, 0.65);
    }
    b.box(width, 0.16, 0.164, beam, 0, y + 0.956, 1.48);
    b.box(width, 0.098, 0.104, redwood, 0, y + 0.51, 1.48);
    mid();
    const joinery = detail(b, 'near');
    for (let i = 1; i < 13; i++) {
      const u = (i / 13 - 0.5) * (width - 0.34);
      b.box(0.089, 0.92, 0.08, redwood, u, y + 0.46, 1.48);
      if (i % 3) b.box(0.108, 0.102, 0.12, brass, u, y + 0.742, 1.48);
    }
    for (const s of SIDES) {
      const u = (width / 2 - 0.28) * s;
      b.pole(V(u, y - 0.18, 0.88), V(u, y + 2.36, 0.88), 0.068, 6, redwood);
      b.beam(V(u, y + 1.97, -0.19), V(u, y + 2.284, 0.88), 0.057, brass);
    }
    const a = width / 2 - 0.28;
    stay(b, V(-a, y + 2.28, 0.88), V(a, y + 2.28, 0.88), 0.29, 0.023);
    for (let i = 0; i < 6; i++) {
      if (i === 1 && x < 0 || i === 4 && z < 0) continue;
      const u = i / 6 + 1 / 12;
      const center = a * (2 * u - 1), top = y + 2.28 - 1.16 * u * (1 - u);
      const long = 0.54 + 0.37 * (0.5 + 0.5 * Math.cos(i * 2.7 + x));
      const fabric = i % 4 === 1 ? color : i % 3 ? P.ivory : P.sail;
      const lift = long * .32;
      for (let j = 0; j < 4; j++) {
        const hem = (n: number, v: number) => V(center + (n - 2) * 0.141 + v * 0.024,
          top - long * v + (n % 2) * 0.031 * v, 0.88 + (n % 2) * 0.036 + 0.23 * v ** 2);
        laundry(b, hem(j, 0), hem(j, .94), hem(j + 1, .94), hem(j + 1, 0), fabric, 0, lift * .93);
        laundry(b, hem(j, .94), hem(j, 1), hem(j + 1, 1), hem(j + 1, .94), i % 4 === 1 ? P.sail : color, lift * .93, lift);
      }
      for (const t of SIDES) b.box(0.042, 0.19, 0.071, redwood, center + t * 0.21, top, 0.88);
    }
    joinery();
  }
}
