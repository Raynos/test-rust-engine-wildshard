// The room's own horse (src/chars/steed.ts at the pinned commit), saddled and at rest. Copied: the modelling, word for word.
// Left behind: her bones' motion, because the travel version's horses wait where they stand.
import { BufferAttribute, type BufferGeometry } from 'three';
import { MeshBuilder, mixCol, shade, type Col, type Skin } from './room/chars/build.ts';

interface BoneDef { name: string; parent: number; pos: [number, number, number] }
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export interface SteedTack {
  leather: Col;
  /** Saddle blanket: the field, two stripes and the border. */
  blanket: [Col, Col, Col, Col];
  /** The bedroll behind the cantle. */
  roll: Col;
}

export interface SteedSpec {
  col: Col;
  /** Along the spine. */
  back: Col;
  belly: Col;
  /** Below the knees and hocks (a bay's black points). */
  points: Col;
  mane: Col;
  muzzle: Col;
  hoof: Col;
  /** A white stripe down the face. */
  blaze?: boolean;
  /** White socks, a bit per leg: 1 near fore, 2 off fore, 4 near hind, 8 off hind. */
  socks?: number;
  /** Saddled and bridled (and so with a seat), or bare. */
  tack?: SteedTack;
}

const RED: [Col, Col, Col, Col] = [0x8e2a1e, 0xb0a07c, 0x2c7a78, 0x1c1614];
const BLUE: [Col, Col, Col, Col] = [0x2f4a6a, 0xb0a07c, 0xa8402a, 0x1c1614];
const OCHRE: [Col, Col, Col, Col] = [0xa06e26, 0x2a2420, 0xb0a07c, 0x6a2a1c];
const GREY: [Col, Col, Col, Col] = [0x5a5650, 0xa89c80, 0x8a2f22, 0x1c1614];

export const STEEDS: Record<string, SteedSpec> = {
  // Kessler's bay: red-brown with black points, a blaze and one white sock
  horse_bay: { col: 0x66391e, back: 0x522c16, belly: 0x744528, points: 0x1a1412, mane: 0x15100e, muzzle: 0x241a16, hoof: 0x1c1816, blaze: true, socks: 4, tack: { leather: 0x5a3a22, blanket: RED, roll: 0x56626e } },
  horse_palomino: { col: 0xae8848, back: 0x9c783c, belly: 0xbc9a5c, points: 0xa47e42, mane: 0xd6cab0, muzzle: 0x8a6a4a, hoof: 0x6a5a48, socks: 3, tack: { leather: 0x4a2a1a, blanket: BLUE, roll: 0x8a7a5a } },
  horse_black: { col: 0x231c1a, back: 0x191413, belly: 0x2c2422, points: 0x120e0d, mane: 0x0c0a09, muzzle: 0x161110, hoof: 0x100d0c, tack: { leather: 0x3a2618, blanket: OCHRE, roll: 0x6a5a48 } },
  horse_grey: { col: 0x8a857c, back: 0x76716a, belly: 0x9e9990, points: 0x4a4744, mane: 0x3a3836, muzzle: 0x3a3634, hoof: 0x2a2826, blaze: true, tack: { leather: 0x5a3a22, blanket: GREY, roll: 0x4a5a4a } },
  horse_wild: { col: 0x8a5a34, back: 0x74482a, belly: 0x9a6a42, points: 0x2a1c14, mane: 0x2a1c14, muzzle: 0x2e2018, hoof: 0x241c16, socks: 9 },
};

/** Where things are on her, in model space (x left, y up, z forward, metres). */
export const STEED = {
  /** Withers. */
  height: 1.52,
  /** Hooves on the ground at a stand: near fore, off fore, near hind, off hind, as [x, z]. */
  hooves: [
    [0.215, 0.53],
    [-0.215, 0.53],
    [0.215, -0.545],
    [-0.215, -0.545],
  ] as [number, number][],
  /** The seat: a rider's hips sit here. */
  seat: [0, 1.582, -0.06] as [number, number, number],
  /** The stirrup treads (the near one; the off one is mirrored in x). */
  stirrup: [0.37, 0.93, 0.1] as [number, number, number],
  /** A rider is placed by their feet: this far under the seat. */
  seatDrop: 0.92,
  /** Where the near stirrup holds a rider's ankle, in the rider's own space (HumanAnim.stirrup). */
  ankle: [0.36, 0.353, 0.09] as [number, number, number],
};

const S = {
  body: 0,
  chest: 1,
  neck1: 2,
  neck2: 3,
  head: 4,
  jaw: 5,
  earL: 6,
  earR: 7,
  mane1: 8,
  mane2: 9,
  tail1: 10,
  tail2: 11,
  tail3: 12,
  flu: 13,
  fll: 14,
  flp: 15,
  fru: 16,
  frl: 17,
  frp: 18,
  hlf: 19,
  hlg: 20,
  hlc: 21,
  hlp: 22,
  hrf: 23,
  hrg: 24,
  hrc: 25,
  hrp: 26,
  rein: 27,
};

type YZ = [number, number];
const BODY: YZ = [1.2, -0.1];
const CHEST: YZ = [1.2, 0.3];
const NECK1: YZ = [1.3, 0.58];
const NECK2: YZ = [1.6, 0.8];
const HEAD: YZ = [1.85, 0.96];
/** The head is modelled in its own frame: origin at the poll, z down the nose, y out of the forehead. */
const POLL: YZ = [1.9, 0.985];
const HEAD_TILT = 0.927;
const JAW: YZ = [1.724, 0.967];
const EAR: [number, number, number] = [0.058, 1.925, 0.985];
const DOCK: YZ = [1.42, -0.76];
const TAIL2: YZ = [1.22, -0.85];
const TAIL3: YZ = [0.88, -0.865];
const REIN: YZ = [1.6, 0.33];
// joints of the legs (the near side; x is mirrored for the off side)
const SHOULDER = [0.2, 1.22, 0.465] as const;
const KNEE = [0.215, 0.54, 0.485] as const;
const FFET = [0.215, 0.15, 0.485] as const;
const HIP = [0.19, 1.24, -0.42] as const;
const STIFLE = [0.21, 0.95, -0.3] as const;
const HOCK = [0.215, 0.58, -0.65] as const;
const HFET = [0.215, 0.15, -0.59] as const;
/** Stifle and hock fold together: per unit of flex the gaskin swings back this much, the cannon forward this much. */
const K_STIFLE = 1.0;
const K_HOCK = 1.5;

// ------------------------------------------------------------------ modelling

interface TRing {
  p: [number, number, number];
  /** Half width across x. */
  w: number;
  /** Reach along the ring's own up axis, and against it. */
  up: number;
  dn: number;
  /** The ring's up axis in the y-z plane (default straight up: a loft along z). */
  u?: YZ;
  /** Squareness of the upper and lower halves: under 1 is boxy, over 1 pinched to a ridge. */
  et?: number;
  eb?: number;
  col: Col;
  back?: Col;
  belly?: Col;
  skin: Skin;
  gloss?: number;
}

/** A skin through rings that may each face their own way (necks, heads, legs, tails). */
function tube(m: MeshBuilder, rings: TRing[], sides: number, phase = 0, cap0 = true, cap1 = true): void {
  const start = m.count;
  for (const r of rings) {
    const u = r.u ?? [1, 0];
    for (let i = 0; i < sides; i++) {
      const a = ((i + phase) / sides) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const e = s > 0 ? (r.et ?? 1) : (r.eb ?? 1);
      const x = Math.sign(c) * Math.pow(Math.abs(c), e) * r.w;
      const h = s > 0 ? s * r.up : s * r.dn;
      const col = s > 0.8 ? (r.back ?? r.col) : s < -0.8 ? (r.belly ?? r.col) : r.col;
      m.vert(r.p[0] + x, r.p[1] + h * u[0], r.p[2] + h * u[1], col, r.gloss ?? 0, r.skin);
    }
  }
  for (let k = 0; k < rings.length - 1; k++) {
    for (let i = 0; i < sides; i++) {
      const a = start + k * sides + i;
      const b = start + k * sides + ((i + 1) % sides);
      m.idx.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  const cap = (k: number) => {
    const r = rings[k]!;
    const u = r.u ?? [1, 0];
    const mid = (r.up - r.dn) / 2;
    const c = m.vert(r.p[0], r.p[1] + mid * u[0], r.p[2] + mid * u[1], r.col, r.gloss ?? 0, r.skin);
    for (let i = 0; i < sides; i++) m.idx.push(c, start + k * sides + i, start + k * sides + ((i + 1) % sides));
  };
  if (cap0) cap(0);
  if (cap1) cap(rings.length - 1);
}

/** A thin strand through points, each with its own skin (reins, ties). */
function strand(m: MeshBuilder, pts: { p: [number, number, number]; skin: Skin }[], r: number, col: Col): void {
  const start = m.count;
  for (const q of pts) {
    m.vert(q.p[0], q.p[1] + r, q.p[2], col, 0, q.skin);
    m.vert(q.p[0] - r * 0.87, q.p[1] - r * 0.5, q.p[2], col, 0, q.skin);
    m.vert(q.p[0] + r * 0.87, q.p[1] - r * 0.5, q.p[2], col, 0, q.skin);
  }
  for (let k = 0; k < pts.length - 1; k++) {
    for (let i = 0; i < 3; i++) {
      const a = start + k * 3 + i;
      const b = start + k * 3 + ((i + 1) % 3);
      m.idx.push(a, a + 3, b, b, a + 3, b + 3);
    }
  }
}

interface BRing {
  z: number;
  top: number;
  bot: number;
  /** Height of the widest point. */
  mid: number;
  w: number;
  et: number;
  eb: number;
}

// The barrel, tail to breast: a round croup, a tucked flank, the belly deepest behind the elbow, withers to a ridge.
const BARREL: BRing[] = [
  { z: -0.8, top: 1.31, bot: 1.1, mid: 1.22, w: 0.1, et: 1, eb: 1 },
  { z: -0.74, top: 1.405, bot: 0.97, mid: 1.22, w: 0.27, et: 0.8, eb: 0.9 },
  { z: -0.58, top: 1.495, bot: 0.92, mid: 1.22, w: 0.34, et: 0.7, eb: 0.9 },
  { z: -0.4, top: 1.515, bot: 0.95, mid: 1.22, w: 0.335, et: 0.7, eb: 1 },
  { z: -0.2, top: 1.48, bot: 0.985, mid: 1.22, w: 0.285, et: 0.9, eb: 1.1 },
  { z: 0.03, top: 1.46, bot: 0.86, mid: 1.16, w: 0.31, et: 1, eb: 0.8 },
  { z: 0.26, top: 1.475, bot: 0.82, mid: 1.14, w: 0.31, et: 1.2, eb: 0.85 },
  { z: 0.42, top: 1.535, bot: 0.825, mid: 1.14, w: 0.29, et: 1.5, eb: 0.9 },
  { z: 0.58, top: 1.53, bot: 0.89, mid: 1.16, w: 0.265, et: 1.4, eb: 0.95 },
  { z: 0.72, top: 1.43, bot: 0.97, mid: 1.2, w: 0.205, et: 1, eb: 0.9 },
  { z: 0.8, top: 1.33, bot: 1.07, mid: 1.2, w: 0.09, et: 1, eb: 1 },
];
/** The angles the barrel's ten facets turn at (tack laid on her follows the same ones). */
const FACET = [-18, 18, 54, 90, 126, 162, 198].map((d) => (d * Math.PI) / 180);

function ringAt(z: number): BRing {
  const n = BARREL.length;
  if (z <= BARREL[0]!.z) return BARREL[0]!;
  for (let i = 1; i < n; i++) {
    const a = BARREL[i - 1]!;
    const b = BARREL[i]!;
    if (z <= b.z) {
      const t = (z - a.z) / (b.z - a.z);
      return { z, top: lerp(a.top, b.top, t), bot: lerp(a.bot, b.bot, t), mid: lerp(a.mid, b.mid, t), w: lerp(a.w, b.w, t), et: lerp(a.et, b.et, t), eb: lerp(a.eb, b.eb, t) };
    }
  }
  return BARREL[n - 1]!;
}

/** A point on her hide at z, `a` radians round from her near side over her back, pushed `out` off the skin. */
function surf(z: number, a: number, out = 0): [number, number, number] {
  const r = ringAt(z);
  const c = Math.cos(a);
  const s = Math.sin(a);
  const e = s > 0 ? r.et : r.eb;
  const x = Math.sign(c) * Math.pow(Math.abs(c), e) * r.w;
  const y = r.mid + (s > 0 ? s * (r.top - r.mid) : s * (r.mid - r.bot));
  return [x + c * out, y + s * out, z];
}

/** The barrel bends between the hindquarters and the forehand; what lies on it bends the same. */
function skinAt(z: number): Skin {
  const w = smooth(-0.2, 0.42, z);
  return w <= 0 ? S.body : w >= 1 ? S.chest : [S.body, S.chest, w];
}

/** A band of leather or cloth laid on the barrel between two z, through the given angles. */
function band(m: MeshBuilder, z0: number, z1: number, angles: number[], out: number, col: Col | ((i: number) => Col), gloss = 0): void {
  for (let i = 0; i < angles.length - 1; i++) {
    const a = surf(z0, angles[i]!, out);
    const b = surf(z0, angles[i + 1]!, out);
    const c = surf(z1, angles[i + 1]!, out);
    const d = surf(z1, angles[i]!, out);
    const cc = typeof col === 'function' ? col(i) : col;
    const i0 = m.vert(a[0], a[1], a[2], cc, gloss, skinAt(z0));
    const i1 = m.vert(b[0], b[1], b[2], cc, gloss, skinAt(z0));
    const i2 = m.vert(c[0], c[1], c[2], cc, gloss, skinAt(z1));
    const i3 = m.vert(d[0], d[1], d[2], cc, gloss, skinAt(z1));
    m.quadI(i0, i1, i2, i3);
  }
}

interface Built {
  m: MeshBuilder;
  bones: BoneDef[];
}

function build(s: SteedSpec): Built {
  const m = new MeshBuilder();
  const col = s.col;

  // ---- barrel
  tube(
    m,
    BARREL.map((r) => ({ p: [0, r.mid, r.z], w: r.w, up: r.top - r.mid, dn: r.mid - r.bot, et: r.et, eb: r.eb, col, back: s.back, belly: s.belly, skin: skinAt(r.z) })),
    10,
    0.5,
  );

  // ---- neck: each ring runs from the crest to the throat
  const NECK: { c: YZ; t: YZ; w: number; skin: Skin }[] = [
    { c: [1.5, 0.3], t: [0.96, 0.7], w: 0.225, skin: S.chest },
    { c: [1.625, 0.47], t: [1.09, 0.87], w: 0.19, skin: [S.chest, S.neck1, 0.55] },
    { c: [1.775, 0.62], t: [1.31, 0.975], w: 0.148, skin: S.neck1 },
    { c: [1.88, 0.775], t: [1.53, 1.035], w: 0.118, skin: [S.neck1, S.neck2, 0.55] },
    { c: [1.94, 0.9], t: [1.69, 1.06], w: 0.096, skin: S.neck2 },
    { c: [1.93, 0.99], t: [1.765, 1.078], w: 0.078, skin: [S.neck2, S.head, 0.6] },
  ];
  tube(
    m,
    NECK.map((r) => {
      const dy = r.c[0] - r.t[0];
      const dz = r.c[1] - r.t[1];
      const d = Math.hypot(dy, dz);
      return { p: [0, (r.c[0] + r.t[0]) / 2, (r.c[1] + r.t[1]) / 2], w: r.w, up: d / 2, dn: d / 2, u: [dy / d, dz / d] as YZ, et: 1.25, eb: 0.9, col, back: s.back, skin: r.skin };
    }),
    8,
    0,
    false,
    false,
  );

  // ---- head, in its own frame
  m.push().translate(0, POLL[0], POLL[1]).rotate(HEAD_TILT, 0, 0);
  const HEADR: { s: number; f: number; j: number; w: number; col: Col; skin?: Skin }[] = [
    { s: -0.04, f: 0.02, j: 0.07, w: 0.06, col, skin: [S.neck2, S.head, 0.7] },
    { s: 0.07, f: 0.055, j: 0.15, w: 0.1, col },
    { s: 0.17, f: 0.06, j: 0.185, w: 0.106, col },
    { s: 0.3, f: 0.045, j: 0.125, w: 0.08, col },
    { s: 0.43, f: 0.036, j: 0.082, w: 0.062, col: mixCol(col, s.muzzle, 0.5) },
    { s: 0.53, f: 0.04, j: 0.08, w: 0.067, col: s.muzzle },
    { s: 0.6, f: 0.022, j: 0.064, w: 0.05, col: s.muzzle },
  ];
  tube(
    m,
    HEADR.map((r) => ({ p: [0, 0, r.s], w: r.w, up: r.f, dn: r.j, et: 0.9, eb: 1.15, col: r.col, skin: r.skin ?? S.head })),
    8,
    0,
    false,
    true,
  );
  if (s.blaze) {
    // a stripe of white from between the eyes to the nostrils, laid on the face
    const B = [
      [0.09, 0.062, 0.016],
      [0.18, 0.066, 0.03],
      [0.32, 0.05, 0.024],
      [0.45, 0.041, 0.02],
      [0.54, 0.045, 0.03],
    ];
    for (let i = 0; i < B.length - 1; i++) {
      const a = B[i]!;
      const b = B[i + 1]!;
      m.poly(
        [
          [-a[2]!, a[1]!, a[0]!],
          [a[2]!, a[1]!, a[0]!],
          [b[2]!, b[1]!, b[0]!],
          [-b[2]!, b[1]!, b[0]!],
        ],
        0xe4dccb,
        0,
        S.head,
      );
    }
  }
  for (const sx of [-1, 1]) {
    // eyes, set wide, with a brow over each
    m.box(sx * 0.101, 0.0, 0.165, 0.016, 0.034, 0.05, 0x0c0908, 0.3, S.head);
    m.taper(sx * 0.098, 0.03, 0.16, 0.03, 0.022, 0.085, 0.5, 0.7, s.back, 0, S.head);
    // nostrils
    m.box(sx * 0.04, -0.012, 0.588, 0.026, 0.026, 0.03, 0x0a0706, 0, S.head);
  }
  // the lower jaw: a bar under the muzzle that drops when she calls
  tube(
    m,
    [
      { p: [0, -0.15, 0.2], w: 0.04, up: 0.03, dn: 0.03, col, skin: S.jaw },
      { p: [0, -0.1, 0.42], w: 0.045, up: 0.02, dn: 0.025, col: mixCol(col, s.muzzle, 0.6), skin: S.jaw },
      { p: [0, -0.078, 0.575], w: 0.04, up: 0.014, dn: 0.022, col: s.muzzle, skin: S.jaw },
    ],
    5,
    0.25,
  );
  m.poly(
    [
      [-0.03, -0.07, 0.4],
      [0.03, -0.07, 0.4],
      [0.03, -0.058, 0.585],
      [-0.03, -0.058, 0.585],
    ],
    0x3a1612,
    0,
    S.head,
  );
  if (s.tack) {
    const lea = shade(s.tack.leather, 0.55);
    // headstall: crown behind the ears, a browband, cheek pieces to the bit, a noseband
    const hoop = (z: number, w: number, f: number, j: number, wide: number, from: number, to: number) => {
      const n = 8;
      for (let i = from; i < to; i++) {
        const a0 = (i / n) * Math.PI * 2;
        const a1 = ((i + 1) / n) * Math.PI * 2;
        const pt = (a: number, zz: number): [number, number, number] => {
          const c = Math.cos(a);
          const si = Math.sin(a);
          return [Math.sign(c) * Math.pow(Math.abs(c), si > 0 ? 0.9 : 1.15) * (w + 0.008), si > 0 ? si * (f + 0.008) : si * (j + 0.008), zz];
        };
        m.poly([pt(a0, z - wide / 2), pt(a1, z - wide / 2), pt(a1, z + wide / 2), pt(a0, z + wide / 2)], lea, 0, S.head);
      }
    };
    hoop(0.045, 0.092, 0.05, 0.14, 0.028, 0, 8); // crown and throatlatch
    hoop(0.115, 0.102, 0.058, 0.165, 0.024, 0, 4); // browband
    hoop(0.37, 0.072, 0.042, 0.105, 0.026, 0, 8); // noseband
    for (const sx of [-1, 1]) {
      const C: [number, number, number][] = [
        [0.105, -0.01, 0.05],
        [0.114, -0.03, 0.17],
        [0.09, -0.035, 0.3],
        [0.074, -0.04, 0.47],
      ];
      for (let i = 0; i < C.length - 1; i++) {
        const a = C[i]!;
        const b = C[i + 1]!;
        m.poly(
          [
            [sx * a[0], a[1] + 0.012, a[2]],
            [sx * a[0], a[1] - 0.012, a[2]],
            [sx * b[0], b[1] - 0.012, b[2]],
            [sx * b[0], b[1] + 0.012, b[2]],
          ],
          lea,
          0,
          S.head,
        );
      }
      // the bit: a brass ring and shank at the corner of the mouth
      m.box(sx * 0.076, -0.05, 0.475, 0.01, 0.034, 0.03, 0xb08a3a, 0.5, S.head);
    }
  }
  m.pop();

  // ---- ears
  for (const sx of [-1, 1]) {
    const b = sx > 0 ? S.earL : S.earR;
    m.push().translate(sx * EAR[0], EAR[1], EAR[2]).rotate(0, 0, sx * -0.12);
    m.taper(0, 0.075, 0, 0.062, 0.15, 0.04, 0.12, 0.3, s.back, 0, b, 0, 0.012);
    m.taper(0, 0.07, 0.017, 0.034, 0.11, 0.012, 0.1, 0.5, mixCol(col, 0x1a1210, 0.7), 0, b, 0, 0.008);
    m.pop();
  }

  // ---- mane: a ridge along the crest and locks falling to the off side; forelock between the ears
  const crest = NECK.map((r) => r.c);
  const along = (t: number): YZ => {
    const k = Math.min(crest.length - 1.001, Math.max(0, t * (crest.length - 1)));
    const i = Math.floor(k);
    const f = k - i;
    return [lerp(crest[i]![0], crest[i + 1]![0], f), lerp(crest[i]![1], crest[i + 1]![1], f)];
  };
  const neckBone = (t: number): number => (t < 0.5 ? S.neck1 : S.neck2);
  const LOCKS = 9;
  for (let i = 0; i < LOCKS; i++) {
    const t0 = 0.16 + (i / LOCKS) * 0.82;
    const t1 = t0 + 0.82 / LOCKS + 0.03;
    const tm = (t0 + t1) / 2;
    const a = along(t0);
    const b = along(t1);
    const nb = neckBone(tm);
    const mb = tm < 0.56 ? S.mane1 : S.mane2;
    const len = 0.2 + 0.1 * Math.sin(Math.min(1, tm * 1.15) * Math.PI) + (i % 2) * 0.03;
    const wide = lerp(0.17, 0.085, tm) + 0.015;
    // the lock lies down the off side of the neck: over the crest, out past the neck, to a point
    const ridge = 0.022;
    const i0 = m.vert(0.012, a[0] + ridge, a[1] - ridge * 0.6, s.mane, 0, nb);
    const i1 = m.vert(0.012, b[0] + ridge, b[1] - ridge * 0.6, s.mane, 0, nb);
    const i2 = m.vert(-wide * 0.78, b[0] - len * 0.42, b[1] + 0.035, shade(s.mane, 1.25), 0, [nb, mb, 0.5]);
    const i3 = m.vert(-wide * 0.78, a[0] - len * 0.42, a[1] + 0.035, shade(s.mane, 1.25), 0, [nb, mb, 0.5]);
    const i4 = m.vert(-wide * 0.92, (a[0] + b[0]) / 2 - len, (a[1] + b[1]) / 2 + 0.03 - (i % 3) * 0.02, s.mane, 0, [nb, mb, 0.92]);
    m.quadI(i0, i1, i2, i3);
    m.tri(i3, i2, i4);
    // and a short lick of it stands on the near side, so the crest reads from both
    const j2 = m.vert(0.035 + wide * 0.18, (a[0] + b[0]) / 2 - 0.035, (a[1] + b[1]) / 2 + 0.03, s.mane, 0, [nb, mb, 0.35]);
    m.tri(i0, j2, i1);
  }
  {
    const p = along(1);
    const f0 = m.vert(-0.03, p[0] + 0.02, p[1] - 0.03, s.mane, 0, S.head);
    const f1 = m.vert(0.03, p[0] + 0.02, p[1] - 0.03, s.mane, 0, S.head);
    const f2 = m.vert(0.045, p[0] - 0.05, p[1] + 0.085, shade(s.mane, 1.25), 0, [S.head, S.mane2, 0.35]);
    const f3 = m.vert(-0.04, p[0] - 0.05, p[1] + 0.085, shade(s.mane, 1.25), 0, [S.head, S.mane2, 0.35]);
    const f4 = m.vert(0.012, p[0] - 0.19, p[1] + 0.16, s.mane, 0, [S.head, S.mane2, 0.7]);
    m.quadI(f0, f1, f2, f3);
    m.tri(f3, f2, f4);
  }

  // ---- tail: a short dock, then a fall of hair to the hocks
  const TAIL: { y: number; z: number; w: number; d: number; skin: Skin; c?: Col }[] = [
    { y: 1.41, z: -0.74, w: 0.045, d: 0.045, skin: S.body, c: s.back },
    { y: 1.365, z: -0.815, w: 0.058, d: 0.05, skin: S.tail1 },
    { y: 1.22, z: -0.86, w: 0.085, d: 0.06, skin: [S.tail1, S.tail2, 0.6] },
    { y: 1.02, z: -0.87, w: 0.105, d: 0.068, skin: S.tail2 },
    { y: 0.82, z: -0.865, w: 0.1, d: 0.064, skin: [S.tail2, S.tail3, 0.6] },
    { y: 0.62, z: -0.85, w: 0.075, d: 0.05, skin: S.tail3 },
    { y: 0.44, z: -0.83, w: 0.035, d: 0.028, skin: S.tail3 },
  ];
  tube(
    m,
    TAIL.map((r, i) => ({ p: [0, r.y, r.z], w: r.w, up: r.d, dn: r.d, u: [0, 1] as YZ, col: r.c ?? (i % 2 ? shade(s.mane, 1.2) : s.mane), skin: r.skin })),
    5,
    0.25,
  );
  for (const [x, y0, y1, z] of [
    [-0.06, 0.72, 0.34, -0.84],
    [0.055, 0.66, 0.38, -0.855],
    [0.0, 0.6, 0.29, -0.83],
  ] as [number, number, number, number][]) {
    m.poly(
      [
        [x - 0.028, y0, z],
        [x + 0.028, y0, z - 0.012],
        [x * 1.5, y1, z + 0.02],
      ],
      s.mane,
      0,
      S.tail3,
    );
  }

  // ---- legs
  const white: Col = 0xddd6c8;
  const legs = (sx: number, fore: boolean, sock: boolean) => {
    const pts = sock ? white : s.points;
    const hoof = sock ? mixCol(s.hoof, 0xb8a888, 0.6) : s.hoof;
    const X = (x: number) => sx * x;
    const U: YZ = [0, 1];
    if (fore) {
      const u = sx > 0 ? S.flu : S.fru;
      const l = u + 1;
      const p = u + 2;
      const z = FFET[2];
      const half = mixCol(col, s.points, 0.6);
      tube(
        m,
        [
          { p: [X(0.165), 1.4, z - 0.03], w: 0.05, up: 0.1, dn: 0.12, u: U, col: s.back, skin: [S.chest, u, 0.25] },
          { p: [X(0.215), 1.2, z + 0.03], w: 0.078, up: 0.15, dn: 0.14, u: U, col, skin: [S.chest, u, 0.7] },
          { p: [X(0.22), 1.0, z + 0.005], w: 0.08, up: 0.1, dn: 0.14, u: U, col, skin: u },
          { p: [X(0.215), 0.85, z + 0.012], w: 0.066, up: 0.086, dn: 0.092, u: U, col, skin: u },
          { p: [X(0.215), 0.63, z + 0.012], w: 0.047, up: 0.054, dn: 0.054, u: U, col: half, skin: u },
          { p: [X(0.215), 0.545, z + 0.008], w: 0.052, up: 0.066, dn: 0.05, u: U, col: s.points, skin: [u, l, 0.5] },
          { p: [X(0.215), 0.46, z], w: 0.041, up: 0.044, dn: 0.046, u: U, col: s.points, skin: l },
          { p: [X(0.215), 0.23, z], w: 0.039, up: 0.042, dn: 0.046, u: U, col: pts, skin: l },
          { p: [X(0.215), 0.15, z], w: 0.047, up: 0.05, dn: 0.066, u: U, col: pts, skin: [l, p, 0.5] },
          { p: [X(0.215), 0.085, z + 0.028], w: 0.043, up: 0.045, dn: 0.05, u: U, col: pts, skin: p },
        ],
        6,
        0,
        false,
        false,
      );
      tube(
        m,
        [
          { p: [X(0.215), 0.082, z + 0.03], w: 0.052, up: 0.055, dn: 0.056, u: U, col: hoof, gloss: 0.25, skin: p },
          { p: [X(0.215), 0.0, z + 0.04], w: 0.065, up: 0.078, dn: 0.062, u: U, col: hoof, gloss: 0.25, skin: p },
        ],
        6,
        0,
        true,
        true,
      );
    } else {
      const f = sx > 0 ? S.hlf : S.hrf;
      const g = f + 1;
      const c = f + 2;
      const p = f + 3;
      const half = mixCol(col, s.points, 0.6);
      tube(
        m,
        [
          { p: [X(0.13), 1.42, -0.5], w: 0.07, up: 0.16, dn: 0.14, u: U, col: s.back, skin: [S.body, f, 0.2] },
          { p: [X(0.225), 1.2, -0.46], w: 0.135, up: 0.23, dn: 0.26, u: U, col, skin: [S.body, f, 0.6] },
          { p: [X(0.245), 1.0, -0.42], w: 0.115, up: 0.2, dn: 0.225, u: U, col, skin: f },
          { p: [X(0.225), 0.84, -0.46], w: 0.082, up: 0.13, dn: 0.145, u: U, col, skin: [f, g, 0.5] },
          { p: [X(0.215), 0.7, -0.555], w: 0.058, up: 0.085, dn: 0.09, u: U, col: half, skin: g },
          { p: [X(0.215), 0.615, -0.62], w: 0.047, up: 0.06, dn: 0.08, u: U, col: s.points, skin: [g, c, 0.35] },
          { p: [X(0.215), 0.56, -0.635], w: 0.05, up: 0.06, dn: 0.088, u: U, col: s.points, skin: [g, c, 0.7] },
          { p: [X(0.215), 0.48, -0.625], w: 0.041, up: 0.046, dn: 0.052, u: U, col: s.points, skin: c },
          { p: [X(0.215), 0.23, -0.596], w: 0.039, up: 0.044, dn: 0.046, u: U, col: pts, skin: c },
          { p: [X(0.215), 0.15, -0.59], w: 0.047, up: 0.05, dn: 0.066, u: U, col: pts, skin: [c, p, 0.5] },
          { p: [X(0.215), 0.085, -0.568], w: 0.043, up: 0.045, dn: 0.05, u: U, col: pts, skin: p },
        ],
        6,
        0,
        false,
        false,
      );
      tube(
        m,
        [
          { p: [X(0.215), 0.082, -0.565], w: 0.052, up: 0.055, dn: 0.056, u: U, col: hoof, gloss: 0.25, skin: p },
          { p: [X(0.215), 0.0, -0.555], w: 0.065, up: 0.078, dn: 0.062, u: U, col: hoof, gloss: 0.25, skin: p },
        ],
        6,
        0,
        true,
        true,
      );
    }
  };
  const socks = s.socks ?? 0;
  legs(1, true, !!(socks & 1));
  legs(-1, true, !!(socks & 2));
  legs(1, false, !!(socks & 4));
  legs(-1, false, !!(socks & 8));

  if (s.tack) tack(m, s.tack);

  const rel = (a: YZ, b: YZ, x = 0): [number, number, number] => [x, a[0] - b[0], a[1] - b[1]];
  const rel3 = (a: readonly [number, number, number], b: readonly [number, number, number], sx: number): [number, number, number] => [sx * (a[0] - b[0]), a[1] - b[1], a[2] - b[2]];
  const chest3: [number, number, number] = [0, CHEST[0], CHEST[1]];
  const body3: [number, number, number] = [0, BODY[0], BODY[1]];
  const bones: BoneDef[] = [
    { name: 'body', parent: -1, pos: [0, BODY[0], BODY[1]] },
    { name: 'chest', parent: S.body, pos: rel(CHEST, BODY) },
    { name: 'neck1', parent: S.chest, pos: rel(NECK1, CHEST) },
    { name: 'neck2', parent: S.neck1, pos: rel(NECK2, NECK1) },
    { name: 'head', parent: S.neck2, pos: rel(HEAD, NECK2) },
    { name: 'jaw', parent: S.head, pos: rel(JAW, HEAD) },
    { name: 'earL', parent: S.head, pos: [EAR[0], EAR[1] - HEAD[0], EAR[2] - HEAD[1]] },
    { name: 'earR', parent: S.head, pos: [-EAR[0], EAR[1] - HEAD[0], EAR[2] - HEAD[1]] },
    { name: 'mane1', parent: S.neck1, pos: [0, 0.42, 0] },
    { name: 'mane2', parent: S.neck2, pos: [0, 0.3, 0.04] },
    { name: 'tail1', parent: S.body, pos: rel(DOCK, BODY) },
    { name: 'tail2', parent: S.tail1, pos: rel(TAIL2, DOCK) },
    { name: 'tail3', parent: S.tail2, pos: rel(TAIL3, TAIL2) },
  ];
  for (const sx of [1, -1]) {
    const o = sx > 0 ? 'l' : 'r';
    const u = sx > 0 ? S.flu : S.fru;
    bones.push({ name: `f${o}u`, parent: S.chest, pos: rel3(SHOULDER, chest3, sx) });
    bones.push({ name: `f${o}l`, parent: u, pos: rel3(KNEE, SHOULDER, sx) });
    bones.push({ name: `f${o}p`, parent: u + 1, pos: rel3(FFET, KNEE, sx) });
  }
  for (const sx of [1, -1]) {
    const o = sx > 0 ? 'l' : 'r';
    const f = sx > 0 ? S.hlf : S.hrf;
    bones.push({ name: `h${o}f`, parent: S.body, pos: rel3(HIP, body3, sx) });
    bones.push({ name: `h${o}g`, parent: f, pos: rel3(STIFLE, HIP, sx) });
    bones.push({ name: `h${o}c`, parent: f + 1, pos: rel3(HOCK, STIFLE, sx) });
    bones.push({ name: `h${o}p`, parent: f + 2, pos: rel3(HFET, HOCK, sx) });
  }
  bones.push({ name: 'rein', parent: S.body, pos: rel(REIN, BODY) });
  return { m, bones };
}

/** The western rig. */
function tack(m: MeshBuilder, t: SteedTack): void {
  const lea = t.leather;
  const dark = shade(lea, 0.6);
  const lite = shade(lea, 1.35);
  const brass: Col = 0xc9973a;

  // ---- blanket: bands across her back, split wherever the barrel turns so it lies on the hide
  const [field, sa, sb, edge] = t.blanket;
  const bands: [number, number, Col][] = [
    [-0.39, -0.365, edge],
    [-0.365, -0.33, sa],
    [-0.33, -0.3, sb],
    [-0.3, -0.27, sa],
    [-0.27, -0.2, field],
    [-0.2, 0.03, field],
    [0.03, 0.2, field],
    [0.2, 0.26, field],
    [0.26, 0.29, sa],
    [0.29, 0.32, sb],
    [0.32, 0.355, sa],
    [0.355, 0.38, edge],
  ];
  for (const [z0, z1, c] of bands) band(m, z0, z1, FACET, 0.014, (i) => (i === 0 || i === FACET.length - 2 ? (c === field ? sa : edge) : c));
  // a row of diamonds along each side, where the blanket shows under the skirt
  for (const sx of [-1, 1]) {
    for (const z of [-0.14, 0.0, 0.14]) {
      const a = sx > 0 ? 0.12 : Math.PI - 0.12;
      const p = surf(z, a, 0.02);
      m.poly(
        [
          [p[0], p[1] + 0.045, p[2]],
          [p[0], p[1], p[2] + 0.04],
          [p[0] - sx * 0.01, p[1] - 0.045, p[2]],
          [p[0], p[1], p[2] - 0.04],
        ],
        sb,
        0,
        skinAt(z),
      );
    }
  }

  // ---- skirts: a plate of leather each side under the seat, rounded at the back
  const SK = [36, 54, 90, 126, 144].map((d) => (d * Math.PI) / 180);
  band(m, -0.31, -0.2, SK.slice(1, 4), 0.026, lea);
  band(m, -0.2, 0.03, SK, 0.026, lea);
  band(m, 0.03, 0.26, SK, 0.026, lea);
  band(m, 0.26, 0.3, SK.slice(1, 4), 0.026, lea);
  // a lighter border stitched round them
  for (const sx of [-1, 1]) {
    const a = sx > 0 ? SK[0]! : SK[4]!;
    for (const [z0, z1] of [
      [-0.2, 0.03],
      [0.03, 0.26],
    ] as [number, number][]) {
      const p0 = surf(z0, a, 0.03);
      const p1 = surf(z1, a, 0.03);
      m.poly(
        [
          [p0[0], p0[1] + 0.012, p0[2]],
          [p1[0], p1[1] + 0.012, p1[2]],
          [p1[0] + sx * 0.004, p1[1] - 0.012, p1[2]],
          [p0[0] + sx * 0.004, p0[1] - 0.012, p0[2]],
        ],
        lite,
        0,
        skinAt((z0 + z1) / 2),
      );
    }
  }

  // ---- the saddle: cantle, seat, swells and gullet in one skin
  tube(
    m,
    [
      { p: [0, 1.545, -0.315], w: 0.13, up: 0.02, dn: 0.045, col: dark, skin: skinAt(-0.3) },
      { p: [0, 1.6, -0.285], w: 0.175, up: 0.1, dn: 0.085, et: 0.75, col: lea, back: lite, skin: skinAt(-0.28) },
      { p: [0, 1.585, -0.23], w: 0.17, up: 0.06, dn: 0.075, et: 0.8, col: lea, skin: skinAt(-0.23) },
      { p: [0, 1.545, -0.08], w: 0.15, up: 0.026, dn: 0.05, et: 0.7, col: lite, skin: skinAt(-0.08) },
      { p: [0, 1.55, 0.07], w: 0.125, up: 0.034, dn: 0.05, et: 0.8, col: lea, skin: skinAt(0.07) },
      { p: [0, 1.575, 0.16], w: 0.135, up: 0.07, dn: 0.07, et: 0.7, col: lea, skin: skinAt(0.16) },
      { p: [0, 1.565, 0.225], w: 0.11, up: 0.055, dn: 0.07, col: lea, skin: skinAt(0.22) },
      { p: [0, 1.535, 0.275], w: 0.06, up: 0.02, dn: 0.04, col: dark, skin: skinAt(0.27) },
    ],
    8,
    0,
  );
  // horn: a neck and a rawhide cap
  const hs = skinAt(0.2);
  m.rod([0, 1.63, 0.185], [0, 1.725, 0.225], 0.024, 0.02, 5, dark, 0, hs);
  m.push().translate(0, 1.73, 0.228).rotate(0.4, 0, 0);
  m.cyl(0, 0, 0.02, 0, 0.036, 0.03, 6, 0xa89468, 0.1, hs);
  m.pop();

  // ---- fenders and stirrups
  for (const sx of [-1, 1]) {
    const F: [number, number, number, number][] = [
      // x, y, z, half width along z
      [0.215, 1.47, 0.03, 0.05],
      [0.305, 1.32, 0.05, 0.075],
      [0.345, 1.15, 0.08, 0.085],
      [0.36, 1.06, 0.095, 0.06],
    ];
    for (let i = 0; i < F.length - 1; i++) {
      const a = F[i]!;
      const b = F[i + 1]!;
      m.poly(
        [
          [sx * a[0], a[1], a[2] - a[3]],
          [sx * a[0], a[1], a[2] + a[3]],
          [sx * b[0], b[1], b[2] + b[3]],
          [sx * b[0], b[1], b[2] - b[3]],
        ],
        i === 1 ? lea : dark,
        0,
        skinAt(a[2]),
      );
    }
    // the stirrup: a bow of bent wood, a tread, a roller at the top
    const [stx, sty, stz] = STEED.stirrup;
    const sk = skinAt(stz);
    const wood: Col = 0x8a6a42;
    m.box(sx * stx, sty - 0.012, stz, 0.13, 0.024, 0.07, wood, 0.1, sk);
    m.box(sx * (stx - 0.062), sty + 0.06, stz, 0.016, 0.14, 0.055, wood, 0.1, sk);
    m.box(sx * (stx + 0.062), sty + 0.06, stz, 0.016, 0.14, 0.055, wood, 0.1, sk);
    m.box(sx * stx, sty + 0.135, stz, 0.14, 0.022, 0.04, dark, 0, sk);
  }

  // ---- cinches: the front one woven and pale, a flank strap behind, a brass ring where each ties off
  const UNDER = [162, 198, 234, 270, 306, 342, 378].map((d) => (d * Math.PI) / 180);
  band(m, 0.245, 0.31, UNDER, 0.012, 0x9c8f70);
  band(m, -0.13, -0.095, UNDER, 0.012, dark);
  for (const sx of [-1, 1]) {
    const p = surf(0.28, sx > 0 ? 0.15 : Math.PI - 0.15, 0.022);
    m.box(p[0], p[1], p[2], 0.014, 0.05, 0.05, brass, 0.8, skinAt(0.28));
    // latigo up to the rigging
    const q = surf(0.28, sx > 0 ? 0.62 : Math.PI - 0.62, 0.03);
    m.poly(
      [
        [p[0], p[1], p[2] - 0.016],
        [p[0], p[1], p[2] + 0.016],
        [q[0], q[1], q[2] + 0.016],
        [q[0], q[1], q[2] - 0.016],
      ],
      dark,
      0,
      skinAt(0.28),
    );
  }

  // ---- breast collar: from the swells round the front of her chest
  const BC: [number, number, number][] = [
    [0.265, 1.4, 0.3],
    [0.3, 1.33, 0.5],
    [0.24, 1.27, 0.7],
    [0.1, 1.235, 0.805],
    [0, 1.225, 0.825],
  ];
  for (const sx of [-1, 1]) {
    for (let i = 0; i < BC.length - 1; i++) {
      const a = BC[i]!;
      const b = BC[i + 1]!;
      m.poly(
        [
          [sx * a[0], a[1] + 0.022, a[2]],
          [sx * a[0], a[1] - 0.022, a[2]],
          [sx * b[0], b[1] - 0.022, b[2]],
          [sx * b[0], b[1] + 0.022, b[2]],
        ],
        i % 2 ? lea : dark,
        0,
        i === 0 ? [S.body, S.chest, 0.8] : S.chest,
      );
    }
  }
  m.box(0, 1.225, 0.832, 0.05, 0.05, 0.012, brass, 0.8, S.chest);

  // ---- saddlebags behind the cantle, a yoke between them
  band(m, -0.46, -0.36, [40, 54, 90, 126, 140].map((d) => (d * Math.PI) / 180), 0.02, dark);
  for (const sx of [-1, 1]) {
    m.push().translate(sx * 0.3, 1.33, -0.4).rotate(0, 0, sx * -0.2);
    const sk = S.body;
    m.taper(0, 0, 0, 0.1, 0.24, 0.2, 0.85, 0.92, lea, 0, sk);
    // the flap, its strap and buckle
    m.taper(sx * 0.056, 0.045, 0, 0.012, 0.16, 0.21, 1, 0.95, lite, 0, sk);
    m.box(sx * 0.066, 0.0, 0, 0.008, 0.2, 0.03, dark, 0, sk);
    m.box(sx * 0.072, -0.04, 0, 0.008, 0.035, 0.045, brass, 0.8, sk);
    m.pop();
  }

  // ---- bedroll across the back of the saddle, strapped down
  const RY = 1.6;
  const RZ = -0.385;
  m.push().translate(0, RY, RZ).rotate(0, 0, Math.PI / 2);
  const rc = t.roll;
  m.loft(
    [
      { p: [0, -0.27, 0], rx: 0.045, rz: 0.045, col: shade(rc, 0.6), skin: S.body },
      { p: [0, -0.26, 0], rx: 0.074, rz: 0.074, col: shade(rc, 0.8), skin: S.body },
      { p: [0, -0.2, 0], rx: 0.076, rz: 0.076, col: rc, skin: S.body },
      { p: [0, -0.2, 0], rx: 0.076, rz: 0.076, col: 0xa89c80, skin: S.body },
      { p: [0, -0.17, 0], rx: 0.076, rz: 0.076, col: 0xa89c80, skin: S.body },
      { p: [0, -0.17, 0], rx: 0.076, rz: 0.076, col: rc, skin: S.body },
      { p: [0, 0.17, 0], rx: 0.076, rz: 0.076, col: rc, skin: S.body },
      { p: [0, 0.17, 0], rx: 0.076, rz: 0.076, col: 0xa89c80, skin: S.body },
      { p: [0, 0.2, 0], rx: 0.076, rz: 0.076, col: 0xa89c80, skin: S.body },
      { p: [0, 0.2, 0], rx: 0.076, rz: 0.076, col: rc, skin: S.body },
      { p: [0, 0.26, 0], rx: 0.074, rz: 0.074, col: shade(rc, 0.8), skin: S.body },
      { p: [0, 0.27, 0], rx: 0.045, rz: 0.045, col: shade(rc, 0.6), skin: S.body },
    ],
    7,
    true,
    true,
    0.5,
  );
  for (const y of [-0.1, 0.1]) {
    m.loft(
      [
        { p: [0, y - 0.014, 0], rx: 0.083, rz: 0.083, col: dark, skin: S.body },
        { p: [0, y + 0.014, 0], rx: 0.083, rz: 0.083, col: dark, skin: S.body },
      ],
      7,
      false,
      false,
      0.5,
    );
  }
  m.pop();

  // ---- a coiled rope hung from the horn on the off side
  {
    const n = 9;
    const R = 0.08;
    const cx = -0.2;
    const cy = 1.47;
    const cz = 0.2;
    const ring = (rr: number, dx: number, c: Col) => {
      const rows = [];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const row = [];
        for (let j = 0; j < 3; j++) {
          const b = (j / 3) * Math.PI * 2;
          const rad = rr + Math.cos(b) * 0.014;
          // the coil leans against her shoulder
          const y = cy + Math.cos(a) * rad;
          row.push({ p: [cx + dx + Math.sin(b) * 0.014 - (cy + R - y) * 0.42, y, cz + Math.sin(a) * rad] as [number, number, number], col: c, skin: skinAt(0.2) });
        }
        rows.push(row);
      }
      m.grid(rows, true, false);
    };
    ring(R, 0, 0x7c6a44);
    ring(R * 0.82, -0.02, 0x64543a);
  }

  // ---- reins: from the bit, down each side of the neck, to wherever the rein bone is
  const toModel = (y: number, z: number): YZ => [POLL[0] - Math.sin(HEAD_TILT) * z + Math.cos(HEAD_TILT) * y, POLL[1] + Math.cos(HEAD_TILT) * z + Math.sin(HEAD_TILT) * y];
  const bit = toModel(-0.05, 0.475);
  for (const sx of [-1, 1]) {
    strand(
      m,
      [
        { p: [sx * 0.08, bit[0], bit[1]], skin: S.head },
        { p: [sx * 0.135, bit[0] - 0.02, bit[1] - 0.26], skin: [S.head, S.rein, 0.3] },
        { p: [sx * 0.15, 1.52, 0.72], skin: [S.head, S.rein, 0.62] },
        { p: [sx * 0.11, 1.57, 0.5], skin: [S.head, S.rein, 0.86] },
        { p: [sx * 0.025, REIN[0], REIN[1]], skin: S.rein },
      ],
      0.009,
      shade(lea, 0.5),
    );
  }
}

/** One horse, looking to -z, with a flat face for every triangle as the room's shader draws her. */
export function steed(coat: keyof typeof STEEDS): BufferGeometry {
  const g = build(STEEDS[coat]!).m.geometry().toNonIndexed();
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'color') g.deleteAttribute(name);
  g.rotateY(Math.PI); g.computeVertexNormals(); g.setIndex(new BufferAttribute(Uint32Array.from({ length: g.attributes.position!.count }, (_, i) => i), 1)); g.name = 'horse';
  return g;
}
