import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { PI, SIDES, TAU, V, brass, redwood } from './craft.ts';

/** West side of Tam's workshop. Painted in metres, left to right as seen
 * from the slip. The sloping stair cuts the picture diagonally from above. */
export function sunrise(b: MeshBuilder): void {
  const mid = detail(b, 'throughMid');
  b.push()
    .translate(-18.988, 0.135, -11.005)
    .rotateY(-PI / 2);
  const w = 6.656,
    h = 3.879;
  b.box(w, h, 0.036, { color: [0x149c9a, 0x21416b], grain: 'x' }, w / 2, h / 2, -0.02);
  for (const s of SIDES) {
    b.box(w + 0.136, 0.137, 0.121, redwood, w / 2, h / 2 + (s * h) / 2, 0.013);
    b.box(0.158, h + 0.148, 0.141, redwood, w / 2 + (s * w) / 2, h / 2, 0.013);
    b.box(0.039, h, 0.049, brass, w / 2 + s * (w / 2 - 0.141), h / 2, 0.016);
  }

  const cream: Paint = { color: 0xffecb2, emissive: 0.32 };
  const honey: Paint = { color: 0xffad3c, emissive: 0.255 };
  const gull: Paint = { color: 0xfff5d1, emissive: 0.47 };
  const faded: Paint = { color: 0x78cfb0, emissive: 0.154 };
  const blue: Paint = { color: 0x184a6c };
  const red: Paint = { color: 0xe23625, emissive: 0.228 };
  const cx = 2.46,
    cy = 1.87;
  const sun = (angle: number, r: number, z: number) => V(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r, z);
  for (let i = 0; i < 28; i++) {
    const a = (TAU * i) / 28,
      c = (TAU * (i + 1)) / 28;
    const r = i % 2 === 0 ? 1.727 : 1.439;
    b.tri(sun(a, 1.048, 0), sun((a + c) / 2, r, 0.003), sun(c, 1.048, 0), i % 2 === 0 ? honey : cream);
    b.quad(sun(a, 0.991, 0.006), sun(a, 1.137, 0.006), sun(c, 1.137, 0.006), sun(c, 0.991, 0.006), cream);
    b.tri(V(cx, cy, 0.009), sun(a, 0.997, 0.009), sun(c, 0.997, 0.009), { color: [0xef562d, 0xffcb3a], emissive: 0.53 });
  }
  // Horizontal, narrowing bands painted across the sun's face.
  const cloud = (x: number, y: number, r: number, z: number, paint: Paint) => {
    b.quad(V(x - r, y, z), V(x + 0.18 * r, y - 0.047, z), V(x + r, y + 0.013, z), V(x + 0.36 * r, y + 0.051, z), paint);
  };
  cloud(1.63, 1.533, 1.219, 0.011, cream);
  cloud(2.771, 1.365, 1.138, 0.011, cream);
  cloud(3.547, 2.44, 0.526, 0.011, faded);
  cloud(1.162, 2.629, 0.73, 0.011, faded);
  cloud(1.37, 2.499, 0.489, 0.011, cream);

  const wave = (x: number, layer: number) =>
    0.52 + layer * 0.122 + 0.127 * Math.cos(x * 2.77 + layer * 0.311) + 0.1 * Math.sin(x * 5.45 - layer * 0.131);
  for (let i = 0; i < 38; i++) {
    const a = 0.114 + (i * (w - 0.228)) / 38,
      c = 0.114 + ((i + 1) * (w - 0.228)) / 38;
    const at = (x: number, j: number) => V(x, j === 0 ? 0.067 : wave(x, j), 0.016);
    for (let j = 0; j < 4; j++) b.quad(at(a, j), at(c, j), at(c, j + 1), at(a, j + 1), [blue, faded, blue, cream][j]);
  }

  // Two tails rise from the foam into the red and white sail.
  for (const s of SIDES) {
    const p = (t: number, q: number) =>
      V(
        0.733 + 3.521 * t - 0.264 * s * (1 - t),
        1.174 + 0.21 * Math.cos(t * TAU * 1.36) + 0.471 * t * t + 0.091 * s * (1 - t) + q * (0.013 + 0.04 * t),
        0.021 + s * 0.004,
      );
    for (let i = 0; i < 18; i++) {
      const a = i / 18,
        c = (i + 1) / 18;
      b.quad(p(a, -1), p(c, -1), p(c, 1), p(a, 1), s > 0 ? red : cream);
    }
  }
  b.push().translate(4.159, 1.556, 0.031).rotateZ(-0.195);
  for (const s of SIDES) {
    const at = (x: number, y: number) => V(s * x, y, 0);
    const lo = at(0, 0),
      hi = at(0, 1.63),
      tip = at(0.746, 1.21),
      joint = at(0, 0.982);
    const p = s > 0 ? lo : hi,
      q = s > 0 ? hi : lo;
    b.tri(p, tip, joint, s > 0 ? red : honey);
    b.tri(joint, tip, q, s > 0 ? cream : { color: 0xb82643, emissive: 0.25 });
    b.beam(p, tip, 0.047, gull, 0.021);
    b.beam(tip, q, 0.047, gull, 0.021);
  }
  b.box(0.041, 1.666, 0.023, honey, 0, 0.815, 0.005);
  b.pop();

  const fine = detail(b, 'near');
  for (const [x, y, size] of [
    [0.856, 3.126, 0.344],
    [1.339, 3.369, 0.241],
    [3.58, 3.292, 0.27],
    [4.967, 2.393, 0.223],
    [5.508, 2.556, 0.402],
  ]) {
    for (const s of SIDES) {
      const a = V(x, y, 0.035),
        c = V(x + s * size * 0.521, y + size * 0.523, 0.035);
      b.tri(s > 0 ? a : c, s > 0 ? c : a, V(x + s * 0.23 * size, y + 0.404 * size, 0.035), gull);
      b.tri(
        s > 0 ? c : V(x + s * size, y + 0.488 * size, 0.035),
        s > 0 ? V(x + s * size, y + 0.488 * size, 0.035) : c,
        V(x + s * 0.409 * size, y + 0.653 * size, 0.035),
        gull,
      );
    }
  }
  for (let i = 0; i < 11; i++) {
    const x = 0.791 + 0.474 * i;
    cloud(x, 0.344 + 0.149 * Math.sin(i * 2.25), 0.25 + (i % 4) * 0.058, 0.028, i % 3 === 0 ? honey : cream);
  }
  fine();
  b.pop();
  mid();
}
