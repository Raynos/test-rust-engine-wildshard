import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import { SIDES, TAU, V } from '../kitewick/craft.ts';
import { brass, cool, gold, jade, steel, warm } from './palette.ts';

// Clockwise azimuth from the +Z centreline. The front of each block
// follows two chords. Its top sits at or below the actual playable plane.
const point = (r: number, a: number, y: number) => V(Math.sin(a) * r, y, Math.cos(a) * r);

export function band(b: MeshBuilder, radius: number, width: number, y: number, n: number, paint: Paint,
  step = TAU / n, start = 0): void {
  const i = radius - width / 2, o = radius + width / 2;
  for (let j = 0; j < n; j++) {
    const a = start + j * step;
    b.quad(point(i, a, y), point(o, a, y), point(o, a + step, y), point(i, a + step, y), paint);
  }
}

function tessera(b: MeshBuilder, i: number, o: number, a: number, d: number, top: Paint, edge: Paint, inset: number): void {
  const inner = (radius: number, s: number) => point(radius + inset * s, a + inset / radius, 0);
  const outer = (radius: number, s: number) => point(radius + inset * s, d - inset / radius, 0);
  const high = [inner(i, 1), inner(o, -1), outer(o, -1), outer(i, 1)];
  const low = [point(i, a, -0.046), point(o, a, -0.046), point(o, d, -0.046), point(i, d, -0.046)];
  b.quad(high[0], high[1], high[2], high[3], top);
  for (let j = 0; j < 4; j++) {
    const k = (j + 1) % 4;
    b.quad(low[j], low[k], high[k], high[j], edge);
  }
}

const slate = [
  [0x67858a, 0x69898e, 0x7f9397, 0x939894, 0xa6a392, 0x839fa4],
  [0xaa7f72, 0xae8b74, 0xb9957f, 0xc9a88e, 0xb89a8b, 0x955d53],
  [0x804855, 0x87616f, 0x935962, 0x88657a, 0xb36551, 0x85677c],
  [0xaa8370, 0xcdad93, 0xbb9781, 0x94888f, 0xd3b295, 0xc4977e],
] as const;
const patina = [0x24495b, 0x833e28, 0x263b4d, 0x774951];
const tarnish = { color: 0x463042, kind: KIND.metal };
const gilt = { color: 0xe9b36d, kind: KIND.metal };

function pavement(b: MeshBuilder, r: number, stage: number): void {
  const rng = new Rng(1883 + stage);
  const tiles = slate[stage].map(color => ({ color, kind: KIND.rock, jitter: 0.053, ao: 0.946 }));
  const seam = { color: [0x352643, slate[stage][0]], kind: KIND.rock, ao: [0.61, 0.95] } satisfies Paint;
  const dark = { color: patina[stage], kind: KIND.metal };
  const rings = stage === 3 ? 9 : 7;
  const start = 1.343, spacing = (r - start - 0.136) / rings;
  for (let j = 0; j < rings; j++) {
    const i = start + j * spacing;
    const n = 12 + 6 * j;
    const span = TAU / n;
    const shift = span * (j % 2 === 0 ? 0.517 : -0.061);
    for (let m = 0; m < n; m++) {
      const mark = (j === 0 || j === rings - 1) && m % 2 === 1;
      const top = mark ? dark : rng.pick(tiles);
      const gap = 0.014 / i;
      tessera(b, i, i + spacing - 0.022, m * span + shift + gap, (m + 1) * span + shift - gap, top, seam, rng.range(0.027, 0.058));
    }
  }
  b.cyl(1.386, 1.39, 0.09, 28, dark, 0, -0.088, 0);
}

/** The hub is a flower, a sunburst, a geared intake or an eight-rayed
 * chime. Its marks repeat on the control and exit of the matching floor. */
export function crest(b: MeshBuilder, stage: number): void {
  const lamp = stage === 1 ? warm : cool;
  const n = [5, 12, 8, 8][stage];
  b.cyl(0.23, 0.273, 0.045, 12, brass, 0, -0.02, 0);
  b.cyl(0.117, 0.119, 0.026, 8, lamp, 0, 0.009, 0);
  for (let j = 0; j < n; j++) {
    b.push().rotateY(j * TAU / n);
    const length = j % 2 === 0 ? 1.166 : stage === 1 || stage === 3 ? 0.873 : 1.166;
    const w = 1.416 / n;
    const foot = V(0, 0.021, 0.226), left = V(-w, 0.018, 0.739);
    const tip = V(stage === 0 ? 0.311 : 0, 0.021, length), right = V(w, 0.018, 0.739);
    b.tri(foot, left, tip, gilt);
    b.tri(foot, tip, right, gold);
    if (stage === 2) b.quad(V(-w, 0.016, 0.991), V(-w, 0.016, 1.162),
      V(w, 0.016, 1.162), V(w, 0.016, 0.991), brass);
    b.pop();
  }
  band(b, 1.237, 0.059, 0.016, 32, lamp);
  band(b, 1.309, 0.051, 0.015, 32, gilt);
}

function inlay(b: MeshBuilder, r: number, stage: number): void {
  const lamp = stage === 1 ? warm : cool;
  const n = [5, 12, 8, 8][stage];
  const count = stage === 0 ? 60 : 72;
  const mid = r * 0.562, rim = r - 1.23;
  crest(b, stage);
  for (const radius of [mid, rim]) {
    band(b, radius, 0.389, 0.012, count, tarnish);
    band(b, radius, 0.103, 0.018, count, lamp);
    for (const s of SIDES) {
      band(b, radius + s * 0.144, 0.046, 0.018, count, gilt);
    }
  }
  for (let j = 0; j < n; j++) {
    b.push().rotateY(j * TAU / n);
    const l = stage === 1 && j % 2 === 0 ? mid * 0.68 : mid - 0.352;
    const curl = stage === 0 ? 0.197 : 0;
    const w = 4 / n;
    b.quad(V(0, 0.01, 1.397), V(-w, 0.01, l * 0.62), V(l * curl, 0.01, l), V(w, 0.01, l * 0.62), jade);
    b.quad(V(0, 0.016, 1.638), V(-w * 0.681, 0.016, l * 0.62),
      V(l * curl * 0.95, 0.016, l - 0.198), V(w * 0.681, 0.016, l * 0.62), gilt);
    b.quad(V(0, 0.025, 1.993), V(-w * 0.284, 0.025, l * 0.62),
      V(l * curl * 0.844, 0.025, l - 0.377), V(w * 0.284, 0.025, l * 0.62), steel);
    b.pop();
  }
}

function keys(b: MeshBuilder, r: number, stage: number): void {
  const lamp = stage === 1 ? warm : cool;
  const n = stage === 0 ? 60 : 72;
  for (let j = 0; j < n; j++) {
    b.push().rotateY(TAU * j / n);
    const z = r - 0.79;
    const long = j % 3 === 0;
    const edge = long ? 0.477 : 0.269;
    b.quad(V(0, 0.017, z - 0.16), V(-0.117, 0.017, z),
      V(0, 0.017, z + edge), V(0.117, 0.017, z), long ? gilt : jade);
    if (long) {
      b.quad(V(0, 0.017, z - 1.643), V(-0.238, 0.017, z - 0.889),
        V(0, 0.017, z - 0.656), V(0.238, 0.017, z - 0.889), tarnish);
      b.quad(V(0, 0.021, z - 1.221), V(-0.104, 0.021, z - 0.911),
        V(0, 0.021, z - 0.759), V(0.104, 0.021, z - 0.911), lamp);
    }
    b.pop();
  }
}

export function mosaic(b: MeshBuilder, r: number, stage: number): void {
  const h = stage === 3 ? 2.4 : 1.6;
  const lamp = stage === 1 ? warm : cool;
  b.cyl(r, r - 0.779, h - 0.041, 48, { color: [0x201c35, 0x564055], kind: KIND.rock }, 0, -h, 0);
  const mid = detail(b, 'throughMid');
  pavement(b, r, stage);
  inlay(b, r, stage);
  b.lathe([[r - 0.842, -h - 0.13], [r - 0.418, -h + 0.033], [r - 0.385, -h + 0.186],
    [r - 0.578, -h + 0.216], [r - 0.329, -0.571], [r - 0.03, -0.298], [r + 0.04, -0.094], [r - 0.053, 0], [r - 0.174, 0]], 48, jade);
  b.ring(r - 0.063, 0.058, 5, 48, brass, 0, -0.032, 0);
  b.ring(r - 0.42, 0.077, 5, 48, gold, 0, -h + 0.124, 0);
  mid();
  const close = detail(b, 'near');
  keys(b, r, stage);
  b.ring(r - 0.11, 0.062, 4, 48, lamp, 0, -0.449, 0);
  close();
  const far = detail(b, 'far');
  b.cyl(r, r, 0.057, 36, { color: slate[stage][2], kind: KIND.rock }, 0, -0.057, 0);
  band(b, r - 1.23, 0.164, 0.014, 32, lamp);
  band(b, r * 0.562, 0.145, 0.014, 28, gilt);
  far();
}
