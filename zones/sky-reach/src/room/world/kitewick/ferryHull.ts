import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { V, P, PI, SIDES, beam, brass, redwood, boards } from './craft.ts';
import { caption } from './lettering.ts';

const W = 4.2, L = 8.3;
const chine: Paint = { color: [0x184750, 0x2b7976], grain: 'z', ao: [0.72, 1] };
const jade: Paint = { color: [0x257875, 0x60bda1], grain: 'z' };
const jadeDark: Paint = { color: [0x175466, 0x3a998d], grain: 'z' };
const boot: Paint = { color: [P.oak, P.brick], grain: 'z' };
const cream: Paint = { color: [0xffc986, P.ivory], grain: true };
const dark: Paint = { color: [P.soot, 0x573540], grain: true, ao: [0.59, 0.8] };

// Depth, half-beam, end inset, paint below. A narrow return between
// overlapping strakes lets the strips throw their own fine shadows.
const strakes: [number, number, number, Paint][] = [
  [0.15, W + 0.035, 0.003, cream],
  [0.362, W + 0.09, 0.091, beam],
  [0.421, W, 0.127, jade],
  [0.764, 4.132, 0.334, chine],
  [0.793, 4.055, 0.369, jadeDark],
  [1.133, 3.926, 0.587, chine],
  [1.174, 3.833, 0.638, jade],
  [1.518, 3.651, 0.904, chine],
  [1.576, 3.537, 0.938, cream],
  [1.663, 3.496, 1.022, jadeDark],
  [1.923, 3.235, 1.265, chine],
  [2.016, 3.117, 1.311, boot],
  [2.38, 2.632, 1.68, dark],
  [2.477, 2.412, 1.749, redwood],
  [2.812, 1.592, 2.091, beam],
  [3.049, 0.619, 2.329, dark],
  [3.099, 0, 2.374, dark],
];

function at(s: number, t: number, index: number, offset = 0) {
  const [depth, width, inset] = strakes[index];
  const curve = Math.pow(Math.abs(t), 4.66);
  const x = width * (1 - curve * 0.399 * Math.min(1, depth * 0.87)) + offset;
  return V(s * x, -depth + curve * Math.min(0.841, depth * 0.309), (L - inset) * t);
}

function lapstrakes(b: MeshBuilder): void {
  for (const full of [true, false]) {
    const end = detail(b, full ? 'throughMid' : 'far');
    const frames = full ? [-1, -0.936, -0.841, -0.738, -0.543, -0.31, 0, 0.31, 0.543, 0.738, 0.841, 0.936, 1]
      : [-1, -0.78, -0.53, 0.53, 0.78, 1];
    const rows = full ? strakes.map((_, i) => i) : [0, 1, 2, 7, 10, 11, 12, 14, 16];
    for (const s of SIDES) {
      for (let i = 0; i < rows.length - 1; i++) {
        const a = rows[i], d = rows[i + 1];
        const paint = strakes[a][3];
        for (let j = 0; j < frames.length - 1; j++) {
          const u = s * frames[j], v = s * frames[j + 1];
          b.quad(at(s, u, a), at(s, v, a), at(s, v, d), at(s, u, d), paint);
        }
        if (strakes[d][1] === 0) b.tri(at(s, s, a), at(-s, s, a), at(s, s, d), paint);
        else b.quad(at(s, s, a), at(-s, s, a), at(-s, s, d), at(s, s, d), paint);
      }
    }
    end();
  }
}

function channels(b: MeshBuilder): void {
  // A rib around the aerial keel at each stay. Its exposed fittings
  // align with the turnbuckles at deck level.
  for (const t of [-0.841, -0.543, -0.31, 0, 0.31, 0.543, 0.841]) {
    const short = detail(b, Math.abs(t) === 0.31 ? 'near' : 'throughMid');
    for (const s of SIDES) {
      let end = at(s, t, 1, 0.064);
      for (const row of [3, 5, 7, 10, 12, 14, 15, 16]) {
        const foot = at(s, t, row, row < 16 ? 0.076 : 0);
        foot.y -= 0.128 * row / 16;
        b.beam(end, foot, row < 10 ? 0.155 : 0.188, row === 10 ? brass : beam);
        end = foot;
      }
    }
    short();
  }
  b.box(0.429, 0.397, 9.49, redwood, 0, -3.108, 0);
  for (const s of SIDES) {
    b.beam(V(0, -3.103, 4.59 * s), V(0, -2.23, 5.934 * s), 0.369, redwood);
    b.beam(V(0, -2.283, 5.899 * s), V(0, -0.628, 7.641 * s), 0.296, brass);
    b.beam(V(0, -0.718, 7.601 * s), V(0, -0.172, 8.15 * s), 0.278, beam);
  }
}

/** Two low bollards share a weathered brass channel. */
function mooring(b: MeshBuilder): void {
  b.box(0.473, 0.058, 0.207, beam, 0, 0.029, 0);
  const end = detail(b, 'near');
  for (const s of SIDES) {
    b.cyl(0.053, 0.059, 0.117, 7, brass, s * 0.106, 0.052, 0);
    b.cyl(0.074, 0.069, 0.021, 7, brass, s * 0.106, 0.166, 0);
  }
  b.box(0.552, 0.069, 0.096, brass, 0, 0.173, 0);
  end();
}

/** Flat from end to end above the original broad walk box. */
export function ferryHull(k: Kit): void {
  const b = k.b;
  lapstrakes(b);
  channels(b);
  b.box(W * 2, 0.211, L * 2, beam, 0, -0.211, 0);
  const close = detail(b, 'near');
  b.push().rotateY(PI / 2);
  boards(b, L * 2 - 0.57, W * 2 - 0.711, 963, true, 0.318);
  b.pop();
  close();
  const far = detail(b, 'beyondNear');
  b.box(W * 2 - 0.71, 0.159, L * 2 - 0.568, { color: 0xc89261, grain: 'z' }, 0, -0.081, 0);
  far();
  k.walk.box(W * 2, 1.6, L * 2, { color: 0 }, 0, -0.8, 0);
  for (const s of SIDES) {
    b.box(0.342, 0.243, L * 2, redwood, s * 4.017, -0.089, 0);
    b.box(2 * W - 0.63, 0.237, 0.292, redwood, 0, -0.093, s * 8.16);
    b.box(0.041, 0.027, L * 2 - 0.576, brass, s * 3.834, 0.011, 0);
    const trims = detail(b, 'near');
    for (let j = 0; j < 6; j++) {
      b.box(0.218, 0.045, 0.273, brass, (j - 2.5) * 1.369, 0.012, s * 8.156);
    }
    for (const t of SIDES) {
      b.push().translate(t * 3.476, 0, s * 7.671);
      mooring(b);
      b.pop();
    }
    // A hand-painted registry recessed between the middle frames.
    b.push().translate(s * 4.13, -0.98, 1.205).rotateY(s * PI * 0.5);
    b.box(2.066, 0.309, 0.24, beam, 0, 0, -0.164);
    b.box(2.219, 0.431, 0.149, brass);
    b.box(2.147, 0.362, 0.053, { color: 0x275059 }, 0, 0, 0.061);
    b.translate(0, 0, 0.091);
    caption(b, 'KITEWICK', 0.203, 1.859);
    b.pop();
    trims();
  }
}
