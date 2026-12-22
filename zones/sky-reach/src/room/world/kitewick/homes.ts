import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { detail } from '../artDistance.ts';
import { P, PI, SIDES, V, beam, brass, laundry, redwood } from './craft.ts';

export type Trade = 'fans' | 'inn' | 'herbs' | 'loom' | 'orchard' | 'post';

const paints = {
  fans: [0xb96c5d, 0xffcb98, 0x842858],
  inn: [0xc16945, 0xffe5af, 0x993736],
  herbs: [0xb98c63, 0xffe9aa, 0x60805a],
  loom: [0xa9583e, 0xfabc87, 0xb84834],
  orchard: [0xc97565, 0xffe3b3, 0x709049],
  post: [0xb78469, 0xf7e2bb, 0x4a6171],
} as const;

const glow: Paint = { color: [0xe87b38, 0xffd483], kind: KIND.glow, emissive: 0.82 };
const jade: Paint = { color: [0x244741, 0x6e9580], kind: KIND.metal };
const grout: Paint = { color: [0xa96341, 0xf2be7b], grain: true };

export function plaster(trade: Trade): Paint {
  const [base, lime] = paints[trade];
  return { color: [base, lime], ao: [0.76, 1] };
}

export function trim(trade: Trade): number {
  return paints[trade][2];
}

/** Leaded panels carry a lozenge in the trade colour. */
export function threshold(b: MeshBuilder, trade: Trade): void {
  const near = detail(b, 'near');
  b.box(1.59, 0.16, 0.33, redwood, 0, 2.363, 0.048);
  b.box(1.62, 0.065, 0.375, brass, 0, 2.426, 0.055);
  b.box(1.586, 0.126, 0.367, beam, 0, 0.063, 0.067);
  b.box(0.834, 0.579, 0.038, beam, 0, 1.832, 0.202);
  b.box(0.774, 0.513, 0.039, glow, 0, 1.832, 0.219);
  for (const s of SIDES) {
    b.box(0.043, 0.546, 0.063, redwood, s * 0.204, 1.832, 0.239);
    b.beam(V(0, 2.092, 0.237), V(0.387 * s, 1.837, 0.237), 0.033, beam);
    b.beam(V(0, 1.573, 0.237), V(0.387 * s, 1.837, 0.237), 0.033, beam);
    b.box(1.132, 0.061, 0.05, redwood, 0, 0.874 + s * 0.41, 0.189);
    b.box(0.103, 0.057, 0.067, brass, -0.561, 0.859 + s * 0.592, 0.193);
  }
  b.box(0.134, 0.263, 0.048, beam, 0.43, 1.075, 0.197);
  b.push()
    .translate(0, 1.833, 0.258)
    .rotateZ(PI / 4);
  b.box(0.157, 0.157, 0.024, brass);
  b.box(0.091, 0.091, 0.031, { color: trim(trade) });
  b.pop();
  near();
}

/** Thin curtains go behind the actual mullions. At the sill the two
 * overlapping lengths fold back to a brass button on the jamb. */
export function drapes(b: MeshBuilder, w: number, h: number, trade: Trade, draw: number): void {
  const end = detail(b, 'near');
  const a = w / 2 - 0.059,
    top = h / 2 - 0.061;
  for (const s of SIDES) {
    const edge = (j: number, k: number) => {
      const tuck = draw * (k ? 0.63 : 0.86);
      const fall = [top, 0.126, -0.17, -top][j];
      const inner = [0.14 + tuck * 0.43, 0.57 + tuck * 0.38, 0.84, 0.43 + tuck * 0.42][j];
      return V(s * a * (k === 0 ? 1 : inner + (k === 1 ? 0.086 : 0)), fall, 0.112 + (k === 1 ? 0.007 : 0));
    };
    for (let i = 0; i < 3; i++)
      for (let k = 0; k < 2; k++) {
        const c = edge(i, k),
          d = edge(i + 1, k),
          e = edge(i + 1, k + 1),
          f = edge(i, k + 1);
        const paint: Paint = { color: k ? P.sail : trim(trade), finish: 16, ao: [0.48, 0.86], sss: 0.59 };
        if (s === 1) b.quad(c, f, e, d, paint);
        else b.quad(c, d, e, f, paint);
      }
  }
  end();
}

/** A fanlight with leaded panes and a brass hub. */
function fanlight(b: MeshBuilder, r: number): void {
  const p = (i: number, scale: number) =>
    V(Math.cos((i * PI) / 12) * r * scale, Math.sin((i * PI) / 12) * r * scale * 0.736, 0.243);
  for (let i = 0; i < 12; i++) {
    const a = p(i, 1),
      c = p(i + 1, 1);
    b.tri(p(0, 0), a, c, glow);
    b.beam(a, c, 0.088, redwood);
    if (i % 2 === 0) b.beam(p(i, 0.12), p(i, 0.996), 0.064, beam);
  }
  b.box(r * 2 + 0.191, 0.114, 0.21, beam, 0, 0, 0.21);
  b.blob(0.181, 0.123, 0.09, 0, brass, 0, 0.056, 0.254);
}

function latticeShade(b: MeshBuilder, x: number, y: number, w: number, trade: Trade): void {
  const total = Math.ceil(w / 0.356),
    stripe = w / total;
  const sun: Paint = { color: trim(trade), finish: 16, sss: 0.66 };
  const pale: Paint = { color: P.chalk, finish: 16, sss: 0.72 };
  b.push().translate(x, y, 0);
  for (let i = 0; i < total; i++) {
    const paint = i % 2 ? sun : pale;
    const left = -w / 2 + i * stripe,
      right = left + stripe;
    const a = V(left, -0.314, 0.612),
      c = V(right, -0.314, 0.612);
    b.quad(a, c, V(right, 0, 0.061), V(left, 0, 0.061), paint, true);
    const d = V(left, -0.458, 0.614),
      e = V(right, -0.458, 0.614);
    b.quad(d, e, c, a, paint, true);
    b.tri(d, V(left + stripe * 0.5, -0.526, 0.625), e, paint, true);
  }
  b.box(w + 0.166, 0.109, 0.141, redwood, 0, 0.024, 0.066);
  for (const s of SIDES) {
    b.beam(V(s * w * 0.46, -0.734, 0), V(s * w * 0.46, -0.362, 0.577), 0.059, redwood);
    b.box(0.08, 0.149, 0.167, brass, s * w * 0.46, -0.616, 0.091);
  }
  b.pop();
}

/** Three shallow glazed hoods over the letter slots. The landing
 * strip and its guards stay clear of the physical loft roof. */
function pigeonLoft(b: MeshBuilder, w: number, h: number, rise: number): void {
  b.push()
    .translate(-w * 0.257, h + 0.07, 0.041)
    .scale(0.94, Math.min(1, rise / 2.35), 1);
  b.box(2.151, 0.659, 0.354, redwood, 0, 0.315, 0.157);
  b.box(2.304, 0.089, 0.623, beam, 0, -0.019, 0.313);
  b.push().translate(0, 0.736, 0.224).rotateX(0.238);
  b.box(2.443, 0.121, 0.747, jade);
  b.box(2.497, 0.039, 0.14, brass, 0, 0, 0.351);
  b.pop();
  const end = detail(b, 'near');
  for (let j = 0; j < 3; j++) {
    b.push().translate((j - 1) * 0.678, 0.246, 0.339);
    b.box(0.243, 0.29, 0.064, beam, 0, -0.064, 0.023);
    b.push().rotateX(PI / 2);
    b.cyl(0.134, 0.134, 0.094, 9, beam);
    b.pop();
    b.torus(0.148, 0.035, 4, 9, brass, 0, 0, 0.067, PI);
    for (const s of SIDES) b.box(0.036, 0.29, 0.042, brass, s * 0.145, -0.121, 0.058);
    b.box(0.237, 0.111, 0.093, { color: [P.red, P.gold, P.green][j] }, 0, -0.278, 0.281);
    b.pop();
  }
  end();
  b.pop();
}

function herbs(b: MeshBuilder, w: number, h: number): void {
  b.box(w, 0.084, 0.093, redwood, 0, h - 0.428, 0.265);
  for (let i = 0; i < 6; i++) {
    b.push()
      .translate(((i - 2.5) * w) / 6, h - 0.424, 0.244)
      .rotateZ(0.133 * Math.sin(5.84 * i));
    const hang = 0.229 + 0.128 * Math.sin(i * 2.93);
    b.box(0.027, hang, 0.027, beam, 0, -hang / 2, 0);
    b.cyl(0.049, 0.057, 0.111, 5, grout, 0, -hang - 0.094, 0);
    for (let j = -1; j <= 1; j++) {
      b.push()
        .translate(0, -hang - 0.044, 0.041)
        .rotateZ(0.327 * j);
      b.blob(0.088, 0.234, 0.091, 0, { color: j === 0 ? 0x68924a : 0x96a447, sss: 0.54 }, 0, -0.182, 0);
      b.blob(0.074, 0.099, 0.072, 0, { color: i % 2 ? P.petal : 0xe8ad39 }, 0, -0.386, 0.013);
      b.pop();
    }
    b.pop();
  }
}

function warp(b: MeshBuilder, x: number, y: number): void {
  b.push().translate(x, y, 0.562);
  b.box(1.901, 0.078, 0.091, redwood);
  for (const s of SIDES) b.box(0.089, 0.097, 0.694, beam, 0.803 * s, 0, -0.279);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.412;
    const len = 1.441 + 0.263 * Math.cos(i * 1.43);
    const color = [P.plum, P.red, P.amber, P.petal][i];
    for (let j = 0; j < 4; j++) {
      const pin = (a: number, v: number) =>
        V(x + (a - 2) * 0.093, -len * v, 0.03 * Math.cos(a * PI) + 0.126 * Math.pow(v, 3));
      const marks = [0, 0.455, 0.721, 0.756, 0.932, 0.953, 1];
      for (let k = 1; k < marks.length; k++) {
        const low = marks[k],
          high = marks[k - 1];
        laundry(
          b,
          pin(j, high),
          pin(j, low),
          pin(j + 1, low),
          pin(j + 1, high),
          k === 3 || k === 5 ? P.ivory : color,
          0.25 * high * high,
          0.25 * low * low,
        );
      }
    }
    b.box(0.092, 0.182, 0.089, grout, x + 0.113, -0.038, 0.044);
  }
  b.pop();
}

export function frontage(b: MeshBuilder, trade: Trade, w: number, h: number, rise: number): void {
  const mid = detail(b, 'throughMid');
  if (trade === 'post') pigeonLoft(b, w, h, rise);
  if (trade === 'fans') {
    b.push().translate(0, h * 0.613, 0.018);
    fanlight(b, 1.937);
    b.pop();
  }
  if (trade === 'inn') latticeShade(b, -w * 0.22, 3.107, 2.347, trade);
  if (trade === 'orchard') latticeShade(b, w * 0.216, 2.711, 2.046, trade);
  if (trade === 'loom') warp(b, w * 0.216, h * 0.923);
  mid();
  if (trade === 'herbs') {
    const end = detail(b, 'near');
    herbs(b, w * 0.788, h);
    end();
  }
}

/** A shallow planting trough, recessed into the window sill. Use a
 * single folded blade for each pair of leaves and let the last vines
 * hang well past the boards on the open side of the island. */
function windowGarden(b: MeshBuilder, x: number, y: number, hue: number): void {
  b.push().translate(x, y, 0.362);
  b.box(1.573, 0.226, 0.372, grout);
  b.box(1.627, 0.059, 0.41, redwood, 0, 0.103, 0);
  b.box(1.477, 0.021, 0.309, beam, 0, 0.128, 0);
  for (const s of SIDES) {
    b.box(0.088, 0.263, 0.413, beam, s * 0.578, -0.021, 0);
    b.beam(V(s * 0.578, -0.488, -0.354), V(s * 0.578, -0.109, 0.091), 0.079, redwood);
  }
  const near = detail(b, 'near');
  for (let i = 0; i < 8; i++) {
    const u = (i - 3.5) * 0.184 + 0.027 * Math.sin(x + i * 2.17);
    const h = 0.171 + 0.14 * Math.sin(x + i * 4.3);
    b.push().translate(u, 0.147, 0.066 * Math.cos(i * 3.1));
    for (let j = 0; j < 4; j++) {
      b.push().rotateY(0.79 * i + 2.49 * j);
      const a = V(0, 0, 0),
        d = V(0.204, 0.127 + h * 0.3, 0),
        c = V(0.08, 0.088, 0.086),
        e = V(0.091, 0.063, -0.062);
      b.tri(a, c, d, { color: 0x719640, sss: 0.52 }, true);
      b.tri(a, d, e, { color: 0x587537, sss: 0.56 }, true);
      b.pop();
    }
    b.box(0.017, h, 0.021, { color: 0x5f7541 }, 0, h / 2, 0);
    b.blob(0.094, 0.081, 0.078, 0, { color: [hue, i % 2 ? P.sail : P.ivory], sss: 0.49 }, 0, h + 0.032, 0);
    b.pop();
  }
  for (let j = 0; j < 4; j++) {
    const len = 5 + Math.floor(0.5 * (1 + Math.sin(0.641 + x * 2.4 + j * 3.93)) * 5);
    for (let i = 0; i < len; i++) {
      const t = i / len,
        p = V(
          (j - 1.5) * 0.373 + 0.113 * Math.sin(0.84 * i + j * 2.93 + x),
          0.169 - 0.137 * i,
          0.194 + 0.097 * Math.cos(t * 2.17),
        );
      const green: Paint = { color: j % 2 ? 0x6b8737 : 0x5f7831, sss: 0.41, sway: 0.107 * t };
      const q = V(
        (j - 1.5) * 0.373 + 0.113 * Math.sin(0.84 * (i + 1) + j * 2.93 + x),
        p.y - 0.137,
        0.194 + 0.097 * Math.cos(((i + 1) * 2.17) / len),
      );
      b.beam(p, q, 0.019, green);
      b.push()
        .translate(p.x, p.y, p.z)
        .rotateZ(0.433 * Math.cos(i + x + j));
      for (const s of SIDES) {
        const tip = V(0.137 * s, -0.143, 0.046);
        b.tri(V(0, 0, 0), V(0.026 * s, -0.136, 0.052), tip, green, true);
        b.tri(V(0, 0, 0), tip, V(0.123 * s, -0.034, 0.083), { ...green, color: 0x88a352 }, true);
      }
      b.pop();
    }
  }
  near();
  b.pop();
}

/** Beneath a folding service hatch the pigeon keeper hangs three
 * canvas mail sacks. Each has its own drawstring and painted tab. */
function airPost(b: MeshBuilder, w: number, h: number, rise: number): void {
  // The roof slopes the other way from this side. Fit the copper hood
  // below the low end of the rafter, including its projecting trim.
  b.push()
    .translate(0.242 * w, h, 0)
    .scale(0.57, rise * 0.283, 0.809);
  b.box(3.73, 0.12, 0.24, beam, 0, 0.105, 0.164);
  for (const s of SIDES) {
    b.box(0.132, 0.92, 0.146, redwood, s * 1.768, 0.415, 0.12);
    b.beam(V(1.75 * s, 0.351, 0.09), V(1.75 * s, 0.925, 0.892), 0.087, brass);
  }
  b.push().translate(0, 1.097, 0.489).rotateX(0.319);
  b.box(4.035, 0.133, 1.222, jade);
  b.box(4.151, 0.154, 0.09, brass, 0, 0, 0.611);
  b.pop();
  const near = detail(b, 'near');
  for (let j = -1; j <= 1; j++) {
    b.push().translate(j * 0.573, 0.172, 0.339);
    const tint = [P.red, P.plum, 0x637175][j + 1];
    b.lathe(
      [
        [0.049, 0],
        [0.198, 0.056],
        [0.243, 0.271],
        [0.112, 0.532],
        [0.061, 0.537],
        [0.093, 0.665],
      ],
      8,
      { color: [0xa06a3c, 0xffd287], finish: 16 },
    );
    b.box(0.173, 0.149, 0.039, { color: tint, finish: 16 }, 0, 0.301, 0.221);
    b.cyl(0.112, 0.118, 0.063, 7, redwood, 0, 0.518, 0);
    b.pop();
  }
  near();
  b.pop();
}

export function rear(b: MeshBuilder, trade: Trade, w: number, h: number, rise: number): void {
  const mid = detail(b, 'throughMid');
  if (trade === 'herbs') {
    for (const s of SIDES) windowGarden(b, w * 0.216 * s, h * 0.52 - 0.673, s === 1 ? P.red : 0xfca834);
    b.push().translate(w * 0.224, h + 0.152, 0.01);
    fanlight(b, 1.033);
    b.pop();
  } else if (trade === 'post') airPost(b, w, h, rise);
  else if (trade === 'orchard' || trade === 'inn') {
    windowGarden(b, -w * 0.216, h * 0.26 - 0.674, trade === 'inn' ? P.red : P.amber);
  } else if (trade === 'loom') {
    latticeShade(b, -w * 0.216, 2.572, 2.061, trade);
  }
  mid();
}
