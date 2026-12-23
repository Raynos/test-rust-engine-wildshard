// How a spirit looks, worked out on the processor for hero-picture.ts. crates/gpu/src/wgsl/spirit.wgsl does the same
// on the card, so whoever changes one changes both. (Only the card has a tone step after it, which it makes up for.) The colours and the way that they mix are the trailer's.
import type { SpiritPart } from './hero.ts';

type Rgb = readonly [number, number, number];
const DEEP: Rgb = [0.014, 0.052, 0.19], BODY: Rgb = [0.09, 0.33, 0.86], PALE: Rgb = [0.52, 0.8, 1], ROSE: Rgb = [1, 0.4, 0.34], WARM: Rgb = [1, 0.5, 0.16], GOLD: Rgb = [1, 0.76, 0.4];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const plus = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const times = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t, clamp = (v: number): number => Math.max(0, Math.min(1, v));
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export interface SpiritPoint {
  part: SpiritPart;
  /** What the corners hold (docs/hero-format.md). */ finish: Rgb; uv: readonly [number, number];
  /** The picture there: how bright, and how much is covered. */ bright: number; cover: number;
  /** Which way it faces, as the viewer sees it: to the right, up, towards them. On the viewer's side. */ facing: Rgb;
  /** The outer side of cloth. */ front: boolean;
  /** How far the line of sight passes by the heart and by the face, in metres over the height of the body. */ heart: number; face: number;
  /** Threads of light, 0 to 1. */ thread: number;
}

/** Light and how much it hides of what is behind it: light + (1 - hides) x behind. */
function glow(nv: number, form: number, mark: number, heart: number, face: number, thin: number, thread: number): { light: Rgb; hides: number } {
  const edge = (1 - nv) ** 3, band = smooth(0.25, 0.75, 1 - nv) * (1 - edge), heat = Math.max(Math.exp(-((heart / 0.122) ** 1.15)), 0.42 * Math.exp(-(face * face) / 0.0049)), fire = Math.exp(-(heart * heart) / 0.001156);
  const l = Math.min(2.2, form * 2 ** (mark * 1.9)), high = smooth(0.12, 0.95, l);
  let c = mix(mix(DEEP, BODY, high), PALE, smooth(0.7, 1.5, l) * 0.8);
  // Blue, then rose, then amber, then gold, as you come to the heart.
  const warm = times(mix(mix(ROSE, WARM, smooth(0.22, 0.55, heat)), GOLD, smooth(0.55, 1, heat)), 0.25 + 1.1 * high);
  c = times(mix(c, warm, smooth(0.06, 0.5, heat) * 0.9), 0.9 * (1 - 0.42 * band));
  c = plus(c, mix(PALE, GOLD, smooth(0.05, 0.3, heat)), thread * 0.3 * (0.25 + l));
  c = plus(c, GOLD, fire * 1.9 * (0.6 + 0.4 * l));
  const lit = (0.22 + 0.78 * smooth(0.25, 0.85, form)) * (1 - 0.85 * Math.exp(-(face * face) / 0.002025));
  c = plus(c, mix(PALE, GOLD, smooth(0.04, 0.35, heat) * 0.8), edge * 2.6 * lit);
  c = times(c, 1 + 0.35 * Math.exp(-(face * face) / 0.005625));
  // A veil of pale light over all of it, which the film gets from its lens.
  c = mix(c, times(mix(mix([0.36, 0.8, 1], [1, 0.72, 0.8], smooth(0.02, 0.2, heat)), [1, 0.86, 0.46], smooth(0.2, 0.5, heat)), 0.55 + 0.45 * form), VEIL);
  const hides = lerp(lerp(0.74, 0.6, thin), 0.95, clamp(fire + 1.2 * heat)), rim = smooth(0, 0.34, nv);
  // It ends in light and not in a line: the last of it lets through what is behind.
  return { light: times(c, hides * (0.35 + 0.65 * rim)), hides: hides * rim };
}

/** How much of the veil there is. */
const VEIL = 0.34;
const KEY: Rgb = [0.42, 0.66, 0.62].map((v) => v / Math.hypot(0.42, 0.66, 0.62)) as unknown as Rgb;

/** Nothing where nothing is drawn. */
export function spirit(p: SpiritPoint): { light: Rgb; hides: number } | undefined {
  const to = p.facing[0] * KEY[0] + p.facing[1] * KEY[1] + p.facing[2] * KEY[2], nv = clamp(Math.abs(p.facing[2]));
  const round = 0.5 + 0.5 * to, form = 0.1 + 0.9 * round * (round * 0.35 + 0.65);
  if (p.part === 'hair') return p.cover < 0.45 ? undefined : hair(p.finish[1], p.bright, form, nv);
  if (p.part === 'brow') return p.cover < 0.3 ? undefined : { light: [0.5, 0.36, 0.5], hides: 0.95 };
  if (p.part === 'eye') return eye(p.uv[0] * 2 - 1, p.uv[1] * 2 - 1);
  if (p.part === 'cloth') {
    const g = glow(nv, Math.max(form, p.front ? 0.45 : 0.5), Math.max(-0.22, (p.finish[0] - 0.5) * 1.2), p.heart, 9, 0.25, p.thread * 0.25), d = p.finish[1] * 0.25;
    // A woven edge: two pale lines along the hem.
    const hem = smooth(0.016, 0.019, d) * (1 - smooth(0.026, 0.029, d)) + 0.6 * smooth(0.033, 0.035, d) * (1 - smooth(0.037, 0.039, d)) + 0.5 * (1 - smooth(0.002, 0.008, d));
    return { light: plus(g.light, mix(PALE, GOLD, 0.35), hem * 0.42 * (0.4 + form)), hides: g.hides };
  }
  const skull = p.finish[2], scalp = p.uv[1], thin = 1 - smooth(0.06, 0.5, p.finish[1]), mark = (p.finish[0] - 0.5) * lerp(2, 1.5, skull), soft = lerp(nv, Math.max(nv, 0.55), skull * Math.max(smooth(0.1, -0.45, p.facing[1]), Math.exp(-(p.face * p.face) / 0.0012)));     // No edges in the middle of a face or under a jaw.
  const g = glow(soft, form, mark, p.heart, lerp(9, p.face, smooth(0.2, 0.6, skull)), thin * (1 - skull), p.thread * (1 - 0.8 * skull)), solid = lerp(1, 1.25, skull), h = hair(0.1, 0.55, form, nv);
  return { light: mix(times(g.light, solid), h.light, scalp), hides: lerp(g.hides * solid, h.hides, scalp) };
}
/** Paler to the tips, with a sheen where it bends. */
function hair(along: number, bright: number, form: number, nv: number): { light: Rgb; hides: number } {
  const sheen = nv ** 3 * bright;
  let c = mix(times(DEEP, 2.4), times(BODY, 1.05), 0.2 + 0.6 * bright);
  c = mix(c, PALE, clamp(0.3 + 0.5 * sheen + 0.45 * along));
  c = plus(c, mix(PALE, GOLD, 0.3), 0.35 * sheen + 0.5 * along ** 2.5);
  return { light: times(c, 0.45 + 0.75 * form), hides: lerp(0.95, 0.75, along) };
}
/** A wide dark iris that is lit from below, a deep pupil and one spark. */
function eye(x: number, y: number): { light: Rgb; hides: number } {
  const k = Math.asin(Math.min(1, Math.hypot(x, y))) / 0.68, low = 0.5 - (0.5 * y) / Math.max(1e-3, Math.hypot(x, y));
  const iris = mix(mix([0.014, 0.085, 0.3], mix([0.06, 0.31, 0.8], times(GOLD, 0.7), smooth(0.78, 0.46, k) * 0.7), low), times(DEEP, 0.25), smooth(0.74, 1, k)), white: Rgb = [0.62, 0.6, 0.76];
  const c = mix(times(DEEP, 0.08), mix(iris, white, smooth(0.95, 1.12, k)), smooth(0.33, 0.43, k)), spark = smooth(0.17, 0.1, Math.hypot(x - 0.17, y - 0.22));
  // As faint as the rest of the face: it is drawn with light, not with ink.
  return { light: plus(mix(times(c, lerp(1, 0.55, smooth(0.16, 0.5, y))), [0.5, 0.52, 0.8], 0.42), [1, 0.95, 0.84], 1.2 * spark), hides: 1 };
}

/** The threads run from the heart out. `q` is a place on the resting body, `far` its metres from the heart. */
export function thread(q: Rgb, far: number, time: number): number {
  const hash = (x: number, y: number, z: number): number => { const v = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return v - Math.floor(v); };
  const noise = (x: number, y: number, z: number): number => { const i = [x, y, z].map(Math.floor) as [number, number, number], f = [x - i[0], y - i[1], z - i[2]].map((v) => v * v * (3 - 2 * v)); let s = 0; for (let k = 0; k < 8; k++) s += hash(i[0] + (k & 1), i[1] + ((k >> 1) & 1), i[2] + (k >> 2)) * (k & 1 ? f[0]! : 1 - f[0]!) * (k & 2 ? f[1]! : 1 - f[1]!) * (k & 4 ? f[2]! : 1 - f[2]!); return s; };
  const a = [q[0] * 56, far * 0.4 - time * 0.2, q[2] * 56] as const, n = noise(...a) * 0.65 + noise(a[0] * 2.3 + 7, a[1] * 1.7 + 7, a[2] * 2.3 + 7) * 0.35;
  return (1 - Math.abs(n * 2 - 1)) ** 15 * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(far * 5.2 - time * 3.1)) ** 3);
}
