// Four-legged beasts built from anatomy, not from one tube: a trunk lofted through measured stations,
// a shaped skull and jaw, legs with real joints and paws or hooves, and a coat of lying tufts that
// breaks the outline. Modelled facing +Z, metres, feet on y = 0. Poses come from the same Pose the
// simulation gives every rig.
import type * as THREE from 'three';
import { envMap } from '../../cuts/gfx.ts';
import { furShadowLod } from './lod.ts';
import { RigBuilder, V, skinMaterial } from './rigs.ts';
import type { Bind, Pose, RGB, Ring, SkinRig } from './rigs.ts';

/** One cross-section: z along the body, the centre's height, half the width, half the height. */
type St = [z: number, cy: number, hw: number, hh: number];
/** A joint in the side view: height, z. */
type J = [y: number, z: number];
interface Leg { x: number; top: J; mid: J; low: J; foot: J; r: [number, number, number, number]; /** how much deeper than wide the top is */ deep: number }
export interface BeastSpec {
  trunk: St[]; neck: St[]; skull: St[]; jaw: St[];
  bones: { hips: J; spine: J; chest: J; neck: J; head: J; jaw: J };
  front: Leg; rear: Leg;
  /** paw or hoof: half width, length, height */
  foot: [number, number, number]; hoof?: boolean;
  tail: { at: J; len: number; r: number; droop: number; tuft?: number };
  ears: { at: [number, number, number]; h: number; w: number; out: number; /** a round, furred ear, not a pointed one */ round?: boolean };
  eye: [number, number, number]; eyeR: number;
  /** tuft length, metres: on the body, round the neck, along the spine, on the tail */
  fur: { body: number; ruff: number; ridge: number; tail: number; /** how much longer the coat hangs under the belly: 0.6 is 60% longer */ belly?: number; /** how wide a lock is for its length (default 0.11: narrow, a sleek coat; 0.24 is a shaggy one) */ lock?: number; /** the coat below the knee and hock, as a share of the body's (default 0.42) */ shank?: number };
  /** the coat: how dark the back runs, the pale underside, how far it reaches, how pale the legs are */
  coat: { back: number; pale: RGB; under: number; legs: number; mask: number };
  fangs?: boolean; wolf?: boolean; closeCoat?: boolean; tusks?: number;
  /** long claws across the front of each paw: their length, metres */
  claws?: number;
  /** antler span, metres */
  antlers?: number;
  /** a ram's curled horns: the radius of the curl, metres */
  horns?: number;
  /** antlers of lit amber, not horn: how strongly they glow */
  amberAntlers?: number;
  /** a lit heart behind ribs at the front of the chest: height, how far forward, radius */
  heart?: [number, number, number];
  /** the skin shader; fur if not given */
  skin?: 'fur' | 'pale' | 'bark';
  /** a mane down the crest of the neck and a forelock: strand length, metres */
  mane?: number;
  /** long hair hanging from the dock of the tail: strand length, metres */
  tailHair?: number;
  /** no coat but hanging lichen of this colour: a beard under the neck and a thin line down the spine */
  lichen?: RGB;
  /** a riding animal: no bark, no amber, a dark eye; saddled and bridled */
  tame?: boolean;
  /** Wild animal after the Heartpine recovers, without bark, amber or tack. */
  healthy?: boolean;
  /** Optional replacement for the pointed ear plus nearby details in the same skin. */
  earDetail?: (rig:RigBuilder, side:number, ear:string) => void;
  /** Replace a leg while retaining its skeleton and hoof. */
  foreleg?: (rig:RigBuilder, side:number, name:string, rings:Ring[], colors:RGB[]) => void;
  hindleg?: BeastSpec['foreleg'];
  /** how high the tail lifts at a run, and how far the head hangs at rest */
  tailUp: number; headLow: number;
}

/** A grey wolf: 0.8 m at the shoulder, deep chest, tucked waist, long legs, a brush of a tail. */
export const WOLF: BeastSpec = {
  trunk: [[-0.57, 0.66, 0.04, 0.055], [-0.51, 0.652, 0.1, 0.112], [-0.4, 0.636, 0.132, 0.15], [-0.25, 0.63, 0.13, 0.146], [-0.1, 0.624, 0.126, 0.144], [0.08, 0.61, 0.142, 0.17], [0.25, 0.59, 0.152, 0.2], [0.38, 0.592, 0.143, 0.196], [0.47, 0.61, 0.112, 0.16], [0.53, 0.628, 0.066, 0.104]],
  neck: [[0.4, 0.655, 0.118, 0.166], [0.5, 0.705, 0.11, 0.148], [0.6, 0.76, 0.096, 0.122], [0.69, 0.806, 0.082, 0.098]],
  skull: [[0.66, 0.8, 0.05, 0.06], [0.71, 0.822, 0.074, 0.074], [0.775, 0.832, 0.077, 0.07], [0.835, 0.824, 0.064, 0.056], [0.875, 0.802, 0.042, 0.04], [0.95, 0.792, 0.035, 0.034], [1.015, 0.786, 0.029, 0.029], [1.04, 0.782, 0.014, 0.016]],
  jaw: [[0.76, 0.782, 0.05, 0.03], [0.86, 0.766, 0.034, 0.019], [0.96, 0.758, 0.026, 0.014], [1.012, 0.757, 0.016, 0.01]],
  bones: { hips: [0.66, -0.4], spine: [0.64, -0.08], chest: [0.62, 0.3], neck: [0.67, 0.44], head: [0.81, 0.7], jaw: [0.778, 0.79] },
  front: { x: 0.098, top: [0.64, 0.37], mid: [0.43, 0.3], low: [0.19, 0.325], foot: [0.045, 0.335], r: [0.086, 0.058, 0.043, 0.032], deep: 1.5 },
  rear: { x: 0.1, top: [0.66, -0.42], mid: [0.42, -0.3], low: [0.24, -0.5], foot: [0.045, -0.47], r: [0.113, 0.071, 0.044, 0.031], deep: 1.7 },
  foot: [0.055, 0.123, 0.056],
  tail: { at: [0.69, -0.55], len: 0.5, r: 0.074, droop: 1.05 },
  ears: { at: [0.052, 0.885, 0.745], h: 0.105, w: 0.07, out: 0.25 },
  eye: [0.049, 0.842, 0.837], eyeR: 0.0105,
  fur: { body: 0.084, ruff: 0.107, ridge: 0.094, tail: 0.18, belly: 0.38, lock: 0.10, shank: 0.62 },
  coat: { back: 0.34, pale: [0.52, 0.51, 0.48], under: 0.62, legs: 0.5, mask: 0.6 },   // (a grey wolf: pale legs, belly and muzzle under a darker back)
  wolf: true, fangs: true, tailUp: 0.9, headLow: 0.1,
};

/** A wild boar: a wedge of a head carried low, a bristled hump over the shoulders, short legs on hooves. */
export const BOAR: BeastSpec = {
  trunk: [[-0.57, 0.5, 0.04, 0.06], [-0.5, 0.5, 0.12, 0.15], [-0.38, 0.5, 0.168, 0.2], [-0.2, 0.502, 0.18, 0.216], [0, 0.512, 0.186, 0.236], [0.18, 0.53, 0.184, 0.262], [0.32, 0.53, 0.17, 0.254], [0.42, 0.52, 0.14, 0.21], [0.48, 0.51, 0.09, 0.14]],
  neck: [[0.38, 0.52, 0.152, 0.225], [0.48, 0.505, 0.136, 0.192], [0.57, 0.485, 0.12, 0.16]],
  skull: [[0.54, 0.48, 0.08, 0.1], [0.6, 0.48, 0.116, 0.148], [0.68, 0.468, 0.104, 0.13], [0.78, 0.438, 0.078, 0.096], [0.89, 0.4, 0.054, 0.066], [0.985, 0.376, 0.045, 0.051], [1.022, 0.37, 0.046, 0.05], [1.03, 0.37, 0.03, 0.034]],
  jaw: [[0.64, 0.375, 0.078, 0.048], [0.8, 0.347, 0.054, 0.034], [0.97, 0.33, 0.036, 0.021]],
  bones: { hips: [0.52, -0.38], spine: [0.52, -0.05], chest: [0.52, 0.22], neck: [0.5, 0.42], head: [0.48, 0.58], jaw: [0.4, 0.66] },
  front: { x: 0.128, top: [0.46, 0.25], mid: [0.3, 0.215], low: [0.15, 0.24], foot: [0.045, 0.245], r: [0.098, 0.064, 0.044, 0.038], deep: 1.45 },
  rear: { x: 0.138, top: [0.5, -0.4], mid: [0.32, -0.3], low: [0.17, -0.46], foot: [0.045, -0.435], r: [0.132, 0.074, 0.044, 0.038], deep: 1.6 },
  foot: [0.034, 0.07, 0.05], hoof: true,
  tail: { at: [0.63, -0.55], len: 0.24, r: 0.016, droop: 1.25, tuft: 0.07 },
  ears: { at: [0.086, 0.615, 0.62], h: 0.095, w: 0.075, out: 0.5 },
  eye: [0.088, 0.508, 0.715], eyeR: 0.0105,
  fur: { body: 0.075, ruff: 0.1, ridge: 0.16, tail: 0, belly: 0.35, lock: 0.24, shank: 0.75 },
  coat: { back: 0.5, pale: [0.3, 0.25, 0.2], under: 0.35, legs: -0.55, mask: 0.2 },
  tusks: 0.085, tailUp: 1.6, headLow: 0.12,
};

/** A red deer stag: 1.25 m at the shoulder, a long neck carried high, antlers, legs like canes on small hooves. */
export const STAG: BeastSpec = {
  trunk: [[-0.68, 1.1, 0.04, 0.06], [-0.62, 1.08, 0.13, 0.16], [-0.48, 1.04, 0.188, 0.238], [-0.28, 1.015, 0.19, 0.236], [-0.05, 0.995, 0.195, 0.246], [0.15, 0.98, 0.206, 0.278], [0.32, 0.972, 0.204, 0.3], [0.45, 0.99, 0.176, 0.272], [0.55, 1.015, 0.124, 0.195], [0.61, 1.035, 0.06, 0.11]],
  neck: [[0.45, 1.075, 0.152, 0.255], [0.56, 1.19, 0.138, 0.212], [0.66, 1.33, 0.115, 0.164], [0.76, 1.465, 0.094, 0.124], [0.84, 1.565, 0.076, 0.094]],
  skull: [[0.8, 1.565, 0.046, 0.056], [0.86, 1.604, 0.08, 0.082], [0.93, 1.604, 0.08, 0.078], [1.0, 1.582, 0.066, 0.066], [1.08, 1.548, 0.05, 0.054], [1.16, 1.518, 0.041, 0.045], [1.225, 1.498, 0.038, 0.04], [1.246, 1.491, 0.018, 0.02]],
  jaw: [[0.92, 1.532, 0.052, 0.034], [1.05, 1.498, 0.036, 0.023], [1.205, 1.466, 0.027, 0.014]],
  bones: { hips: [1.06, -0.5], spine: [1.02, -0.1], chest: [0.99, 0.36], neck: [1.08, 0.52], head: [1.56, 0.85], jaw: [1.52, 0.94] },
  front: { x: 0.125, top: [1.0, 0.42], mid: [0.72, 0.36], low: [0.38, 0.385], foot: [0.05, 0.39], r: [0.108, 0.06, 0.033, 0.029], deep: 1.55 },
  rear: { x: 0.13, top: [1.06, -0.5], mid: [0.74, -0.36], low: [0.46, -0.6], foot: [0.05, -0.56], r: [0.155, 0.076, 0.034, 0.028], deep: 1.75 },
  foot: [0.04, 0.078, 0.055], hoof: true,
  tail: { at: [1.16, -0.68], len: 0.16, r: 0.03, droop: 1.2 },
  ears: { at: [0.07, 1.652, 0.85], h: 0.15, w: 0.082, out: 0.9 },
  eye: [0.075, 1.618, 0.955], eyeR: 0.016,
  fur: { body: 0.05, ruff: 0.17, ridge: 0.07, tail: 0.06 },   // (a stag in the rut: a shaggy mane round a thick neck)
  coat: { back: 0.62, pale: [0.56, 0.47, 0.34], under: 0.55, legs: -0.4, mask: 0.4 },
  antlers: 0.8, tailUp: 1.4, headLow: 0.05,
};

/** The Hollow King: a great stag of pale heartwood, antlers of lit amber, a heart of amber behind his ribs. Scaled up by the game. */
export const KING: BeastSpec = {
  trunk: [[-0.7, 1.12, 0.05, 0.07], [-0.63, 1.1, 0.15, 0.18], [-0.48, 1.06, 0.2, 0.25], [-0.28, 1.03, 0.2, 0.24], [-0.05, 1.01, 0.195, 0.24], [0.15, 0.99, 0.215, 0.28], [0.32, 0.975, 0.215, 0.31], [0.45, 0.985, 0.19, 0.285], [0.56, 1.01, 0.14, 0.21], [0.63, 1.04, 0.07, 0.12]],
  neck: [[0.46, 1.08, 0.16, 0.25], [0.57, 1.2, 0.14, 0.2], [0.67, 1.34, 0.115, 0.155], [0.76, 1.47, 0.095, 0.12], [0.83, 1.57, 0.075, 0.092]],
  skull: [[0.79, 1.57, 0.045, 0.055], [0.85, 1.61, 0.078, 0.08], [0.93, 1.61, 0.076, 0.074], [1.0, 1.585, 0.06, 0.06], [1.08, 1.555, 0.044, 0.048], [1.16, 1.53, 0.036, 0.04], [1.21, 1.515, 0.033, 0.035], [1.225, 1.51, 0.016, 0.018]],
  jaw: [[0.92, 1.545, 0.05, 0.032], [1.05, 1.513, 0.034, 0.022], [1.19, 1.486, 0.024, 0.013]],
  bones: { hips: [1.07, -0.5], spine: [1.03, -0.1], chest: [1.0, 0.36], neck: [1.1, 0.52], head: [1.58, 0.85], jaw: [1.54, 0.94] },
  front: { x: 0.14, top: [1.0, 0.42], mid: [0.72, 0.36], low: [0.38, 0.385], foot: [0.05, 0.39], r: [0.115, 0.066, 0.044, 0.04], deep: 1.5 },
  rear: { x: 0.145, top: [1.07, -0.5], mid: [0.74, -0.36], low: [0.46, -0.6], foot: [0.05, -0.56], r: [0.165, 0.084, 0.044, 0.037], deep: 1.7 },
  foot: [0.046, 0.08, 0.06], hoof: true,
  tail: { at: [1.17, -0.69], len: 0.18, r: 0.034, droop: 1.2 },
  ears: { at: [0.07, 1.66, 0.85], h: 0.13, w: 0.07, out: 0.9 },
  eye: [0.072, 1.625, 0.955], eyeR: 0.016,
  fur: { body: 0, ruff: 0.26, ridge: 0.07, tail: 0.07 },   // (a coat of pale tufts all over read as a straw doll: he is bare wood, bearded with lichen)
  coat: { back: 0.62, pale: [0.8, 0.78, 0.7], under: 0.35, legs: -0.3, mask: 0.3 },
  lichen: [0.2, 0.36, 0.14],
  antlers: 1.5, amberAntlers: 0.55, heart: [0.98, 0.58, 0.085], skin: 'pale', tailUp: 1.4, headLow: 0.02,
};

/** A brown bear: a metre at the shoulder, a hump, a broad skull with a short muzzle, flat feet. */
export const BEAR: BeastSpec = {
  trunk: [[-0.8, 0.8, 0.06, 0.08], [-0.72, 0.78, 0.22, 0.24], [-0.54, 0.75, 0.31, 0.34], [-0.3, 0.74, 0.335, 0.36], [-0.05, 0.75, 0.335, 0.375], [0.18, 0.79, 0.335, 0.42], [0.36, 0.82, 0.32, 0.43], [0.52, 0.82, 0.27, 0.36], [0.64, 0.82, 0.17, 0.23]],
  neck: [[0.5, 0.84, 0.275, 0.35], [0.66, 0.87, 0.24, 0.285], [0.8, 0.89, 0.2, 0.225]],
  skull: [[0.74, 0.885, 0.11, 0.13], [0.83, 0.91, 0.2, 0.19], [0.94, 0.905, 0.2, 0.182], [1.04, 0.868, 0.152, 0.136], [1.11, 0.826, 0.102, 0.098], [1.19, 0.808, 0.09, 0.084], [1.25, 0.8, 0.08, 0.074], [1.276, 0.795, 0.042, 0.042]],
  jaw: [[0.98, 0.775, 0.12, 0.06], [1.1, 0.746, 0.076, 0.038], [1.225, 0.736, 0.054, 0.024]],
  bones: { hips: [0.8, -0.55], spine: [0.78, -0.1], chest: [0.8, 0.38], neck: [0.84, 0.6], head: [0.87, 0.82], jaw: [0.76, 0.98] },
  front: { x: 0.235, top: [0.72, 0.42], mid: [0.46, 0.38], low: [0.2, 0.4], foot: [0.06, 0.41], r: [0.2, 0.165, 0.138, 0.124], deep: 1.3 },
  rear: { x: 0.235, top: [0.78, -0.55], mid: [0.48, -0.42], low: [0.22, -0.58], foot: [0.06, -0.55], r: [0.24, 0.178, 0.14, 0.124], deep: 1.45 },
  foot: [0.115, 0.27, 0.085], claws: 0.055,
  tail: { at: [0.9, -0.78], len: 0.1, r: 0.035, droop: 1.3 },
  ears: { at: [0.15, 1.06, 0.86], h: 0.1, w: 0.12, out: 0.45, round: true },
  eye: [0.116, 0.935, 1.02], eyeR: 0.014,
  fur: { body: 0.13, ruff: 0.18, ridge: 0.2, tail: 0.05, belly: 0.5, lock: 0.26, shank: 0.8 },   // (a hump of long hair over the shoulders, a coat that hangs under the belly)
  coat: { back: 0.72, pale: [0.5, 0.4, 0.27], under: 0.25, legs: -0.3, mask: 0.75 },
  fangs: true, tailUp: 0.3, headLow: 0.18,
};

/** A lodge horse: a bay, 1.5 m at the withers, saddled. The first mount. */
export const HORSE: BeastSpec = {
  trunk: [[-0.78, 1.28, 0.05, 0.07], [-0.72, 1.26, 0.17, 0.2], [-0.55, 1.22, 0.25, 0.29], [-0.3, 1.18, 0.265, 0.3], [-0.05, 1.15, 0.27, 0.3], [0.2, 1.15, 0.265, 0.32], [0.4, 1.17, 0.26, 0.35], [0.55, 1.2, 0.245, 0.33], [0.66, 1.24, 0.19, 0.25], [0.72, 1.27, 0.1, 0.14]],   // (a broad breast: the shoulders lie in it, where they stood out of a narrow one as lit lumps)
  neck: [[0.46, 1.3, 0.2, 0.36], [0.6, 1.5, 0.165, 0.29], [0.73, 1.685, 0.126, 0.224], [0.845, 1.835, 0.102, 0.172], [0.93, 1.93, 0.086, 0.13]],
  skull: [[0.88, 1.93, 0.06, 0.07], [0.95, 1.96, 0.098, 0.115], [1.04, 1.93, 0.108, 0.142], [1.14, 1.85, 0.092, 0.15], [1.25, 1.74, 0.068, 0.12], [1.36, 1.63, 0.056, 0.092], [1.45, 1.545, 0.057, 0.076], [1.49, 1.508, 0.03, 0.034]],   // broad between the eyes, deep at the cheek, a lean face, a small square muzzle
  jaw: [[1.02, 1.78, 0.075, 0.07], [1.23, 1.615, 0.046, 0.034], [1.42, 1.47, 0.036, 0.02]],
  bones: { hips: [1.3, -0.55], spine: [1.2, -0.05], chest: [1.2, 0.42], neck: [1.35, 0.55], head: [1.93, 0.92], jaw: [1.85, 1.0] },
  front: { x: 0.17, top: [1.12, 0.46], mid: [0.82, 0.42], low: [0.42, 0.44], foot: [0.06, 0.45], r: [0.165, 0.098, 0.058, 0.05], deep: 1.28 },
  rear: { x: 0.175, top: [1.28, -0.55], mid: [0.9, -0.4], low: [0.52, -0.66], foot: [0.06, -0.62], r: [0.225, 0.122, 0.06, 0.05], deep: 1.42 },
  foot: [0.064, 0.1, 0.08], hoof: true,
  tail: { at: [1.42, -0.76], len: 0.3, r: 0.04, droop: 1.35 },
  ears: { at: [0.06, 2.05, 0.93], h: 0.13, w: 0.06, out: 0.25 },
  eye: [0.1, 1.925, 1.06], eyeR: 0.017,
  fur: { body: 0, ruff: 0, ridge: 0, tail: 0 },
  coat: { back: 0.82, pale: [0.42, 0.3, 0.2], under: 0.2, legs: -0.7, mask: 0.1 },
  mane: 0.36, tailHair: 0.85, tame: true, tailUp: 0.5, headLow: -0.14,
};

/** A spec at another size: every length by `k`, the trunk, neck and legs also by `girth`. */
function scaled(s: BeastSpec, k: number, girth = 1): BeastSpec {
  const st = (a: St[], g: number): St[] => a.map(([z, y, w, h]) => [z * k, y * k, w * k * g, h * k * g] as St);
  const j = (a: J): J => [a[0] * k, a[1] * k];
  const leg = (l: Leg): Leg => ({ x: l.x * k * girth, top: j(l.top), mid: j(l.mid), low: j(l.low), foot: j(l.foot), r: l.r.map((v) => v * k * girth) as Leg['r'], deep: l.deep });
  return {
    ...s, trunk: st(s.trunk, girth), neck: st(s.neck, girth), skull: st(s.skull, 1), jaw: st(s.jaw, 1),
    bones: { hips: j(s.bones.hips), spine: j(s.bones.spine), chest: j(s.bones.chest), neck: j(s.bones.neck), head: j(s.bones.head), jaw: j(s.bones.jaw) },
    front: leg(s.front), rear: leg(s.rear), foot: [s.foot[0] * k * girth, s.foot[1] * k, s.foot[2] * k],
    tail: { ...s.tail, at: j(s.tail.at), len: s.tail.len * k, r: s.tail.r * k },
    ears: { at: [s.ears.at[0] * k, s.ears.at[1] * k, s.ears.at[2] * k], h: s.ears.h * k, w: s.ears.w * k, out: s.ears.out },
    eye: [s.eye[0] * k, s.eye[1] * k, s.eye[2] * k], eyeR: s.eyeR * k,
  };
}

/** The canopy elk: the stag's build at a horse's size, heavier through the neck and barrel, a wide rack. Saddled. */
export const ELK: BeastSpec = {
  ...scaled(STAG, 1.17, 1.16),
  fur: { body: 0, ruff: 0, ridge: 0, tail: 0 },
  coat: { back: 0.62, pale: [0.5, 0.42, 0.3], under: 0.5, legs: -0.6, mask: 0.3 },
  antlers: 1.1, tame: true, tailUp: 0.7, headLow: -0.04,
};

/** The mine ram: deep in the barrel on short strong legs, a short thick neck, a roman nose, one full curl of horn. 1.2 m at the shoulder. Saddled. */
export const RAM: BeastSpec = {
  trunk: [[-0.62, 1.12, 0.05, 0.07], [-0.56, 1.1, 0.17, 0.2], [-0.42, 1.06, 0.25, 0.28], [-0.22, 1.03, 0.27, 0.3], [0.0, 1.02, 0.275, 0.31], [0.18, 1.02, 0.27, 0.32], [0.33, 1.03, 0.25, 0.33], [0.45, 1.06, 0.21, 0.3], [0.54, 1.1, 0.15, 0.23], [0.6, 1.13, 0.08, 0.13]],
  neck: [[0.42, 1.16, 0.17, 0.27], [0.52, 1.27, 0.15, 0.22], [0.61, 1.37, 0.125, 0.17], [0.69, 1.45, 0.105, 0.135], [0.75, 1.5, 0.09, 0.11]],
  skull: [[0.71, 1.5, 0.055, 0.065], [0.78, 1.54, 0.095, 0.1], [0.86, 1.53, 0.095, 0.1], [0.94, 1.49, 0.078, 0.088], [1.02, 1.43, 0.06, 0.07], [1.09, 1.37, 0.05, 0.055], [1.14, 1.33, 0.046, 0.045], [1.16, 1.315, 0.022, 0.022]],
  jaw: [[0.86, 1.44, 0.06, 0.04], [0.98, 1.38, 0.042, 0.026], [1.12, 1.3, 0.03, 0.014]],
  bones: { hips: [1.1, -0.46], spine: [1.04, -0.08], chest: [1.03, 0.34], neck: [1.16, 0.46], head: [1.5, 0.76], jaw: [1.45, 0.86] },
  front: { x: 0.15, top: [1.0, 0.4], mid: [0.68, 0.36], low: [0.36, 0.38], foot: [0.055, 0.385], r: [0.14, 0.078, 0.05, 0.044], deep: 1.4 },
  rear: { x: 0.155, top: [1.08, -0.46], mid: [0.72, -0.33], low: [0.42, -0.55], foot: [0.055, -0.51], r: [0.19, 0.098, 0.052, 0.044], deep: 1.55 },
  foot: [0.052, 0.085, 0.07], hoof: true,
  tail: { at: [1.18, -0.62], len: 0.12, r: 0.035, droop: 1.3 },
  ears: { at: [0.085, 1.56, 0.8], h: 0.09, w: 0.055, out: 1.1 },
  eye: [0.088, 1.55, 0.89], eyeR: 0.014,
  fur: { body: 0, ruff: 0, ridge: 0, tail: 0 },
  coat: { back: 0.72, pale: [0.56, 0.5, 0.4], under: 0.55, legs: -0.5, mask: 0.2 },
  horns: 0.2, tame: true, tailUp: 0.4, headLow: 0.02,
};

const MOUNT_SPECS = { horse: [HORSE, 0x281912], elk: [ELK, 0x3e2e20], ram: [RAM, 0x54493e] } as const;
/** Riding animals, built on the beasts' anatomy. `mesh.userData.seat` is where a rider sits, in the rig's own space; it rides the `spine` bone. */
export function buildMount(kind: keyof typeof MOUNT_SPECS, tint?: number): SkinRig {
  const [spec, own] = MOUNT_SPECS[kind], t = tint ?? own;
  return buildBeast(spec, [((t >> 16) & 255) / 255, ((t >> 8) & 255) / 255, (t & 255) / 255].map((v) => Math.pow(v, 2.2)) as RGB);
}

const S = Math.sin, C = Math.cos, PI = Math.PI;
const c01 = (x: number): number => Math.max(0, Math.min(1, x));
const ease = (x: number): number => { x = c01(x); return x * x * (3 - 2 * x); };
const sm = (x: number, a: number, b: number): number => ease((x - a) / (b - a));
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** a station between the listed ones, by z */
function at(sts: St[], z: number): St {
  if (z <= sts[0][0]) return sts[0];
  for (let i = 1; i < sts.length; i++) if (z <= sts[i][0]) { const a = sts[i - 1], b = sts[i], t = (z - a[0]) / (b[0] - a[0]); return [z, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, a[3] + (b[3] - a[3]) * t]; }
  return sts[sts.length - 1];
}

export function buildBeast(s: BeastSpec, base: RGB): SkinRig {
  const R = new RigBuilder(); R.color = base;
  const bi = (n: string): number => R.bones.indexOf(R.by[n]);
  const B = s.bones;
  let seed = 11; const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // ---- bones
  R.bone('root', null, 0, B.spine[0], 0);
  R.bone('hips', 'root', 0, B.hips[0], B.hips[1]); R.bone('spine', 'root', 0, B.spine[0], B.spine[1]); R.bone('chest', 'spine', 0, B.chest[0], B.chest[1]);
  R.bone('neck', 'chest', 0, B.neck[0], B.neck[1]); R.bone('head', 'neck', 0, B.head[0], B.head[1]); R.bone('jaw', 'head', 0, B.jaw[0], B.jaw[1]);
  for (const sx of [-1, 1]) R.bone(sx < 0 ? 'earl' : 'earr', 'head', sx * s.ears.at[0], s.ears.at[1], s.ears.at[2]);
  const T = s.tail, td = V(0, -S(T.droop), -C(T.droop)), t0 = V(0, T.at[0], T.at[1]);
  const tp = [0, 1, 2, 3].map((i) => t0.clone().addScaledVector(td, (T.len * i) / 3));
  R.bone('tail', 'hips', tp[0].x, tp[0].y, tp[0].z); R.bone('tail2', 'tail', tp[1].x, tp[1].y, tp[1].z); R.bone('tail3', 'tail2', tp[2].x, tp[2].y, tp[2].z);
  const legs: [string, Leg, number, string][] = [['fl', s.front, 1, 'chest'], ['fr', s.front, -1, 'chest'], ['rl', s.rear, 1, 'hips'], ['rr', s.rear, -1, 'hips']];
  for (const [n, L, sx, par] of legs) { R.bone(n + '0', par, sx * L.x, L.top[0], L.top[1]); R.bone(n + '1', n + '0', sx * L.x, L.mid[0], L.mid[1]); R.bone(n + '2', n + '1', sx * L.x, L.low[0], L.low[1]); }

  // ---- the coat: a dark back, a pale underside
  const back = mul(base, s.coat.back), pale = s.coat.pale;
  const coat = (up: number): RGB => up > 0 ? mix(base, back, sm(up, 0.2, 0.9)) : mix(base, pale, sm(-up, 0.05, 0.75) * s.coat.under);
  const legC = (t: number): RGB => s.tame ? mix(base, [0.0035, 0.003, 0.0028], sm(t, 0.4, 0.66)) : s.coat.legs >= 0 ? mix(base, pale, s.coat.legs * (0.45 + 0.55 * t)) : mul(base, 1 + s.coat.legs * (0.4 + 0.6 * t));
  const ring = (st: St, b0: string, b1 = b0, w1 = 0): Ring => ({ p: V(0, st[1], st[0]), r: 1, sx: st[2], sy: st[3], b0: bi(b0), b1: bi(b1), w1 });
  /** the trunk bends between hips, spine and chest */
  const trunkW = (z: number): [string, string, number] => z < B.spine[1] ? ['hips', 'spine', c01((z - B.hips[1]) / (B.spine[1] - B.hips[1]))] : ['spine', 'chest', c01((z - B.spine[1]) / (B.chest[1] - B.spine[1]))];

  // ---- legs first, so the trunk's skin lies over their tops
  const legSpans: [number, number, number, number][] = [];   // [first vertex, end, blend from this height, to this]
  const vcount = (): number => (R as unknown as { pos: number[] }).pos.length / 3;
  for (const [n, L, sx] of legs) {
    const legV0 = vcount();
    const x = sx * L.x, pts = [V(x, L.top[0], L.top[1]), V(x, L.mid[0], L.mid[1]), V(x, L.low[0], L.low[1]), V(x, L.foot[0], L.foot[1])];
    const rs: Ring[] = [], sub = 5, cols: RGB[] = [];
    // with no coat over it, a shoulder or haunch that stands far out of the trunk meets it in a hard crease:
    // a sleek animal's is a shallow swell
    const flat0 = s.tame ? 0.54 : 0.82;
    // a sleek leg has no fur to hide its build: the top is rounded into the body, the knee, hock and fetlock
    // stand out as joints, and the cannon between them is lean
    const joint = (u: number): number => s.closeCoat ?
      1 + .115*Math.exp(-((u-2)**2)/.035) - .11*Math.exp(-((u-2.44)**2)/.06)
      + .22*Math.exp(-((u-2.91)**2)/.03) : s.tame ? 1 + 0.2 * Math.exp(-((u - 1) * (u - 1)) / 0.012) + 0.26 * Math.exp(-((u - 2) * (u - 2)) / 0.01) - 0.1 * Math.exp(-((u - 1.5) * (u - 1.5)) / 0.05)
      : s.hoof ? 1 + 0.1 * Math.exp(-((u - 1) * (u - 1)) / 0.02) + 0.42 * Math.exp(-((u - 2) * (u - 2)) / 0.03) - 0.16 * Math.exp(-((u - 2.4) * (u - 2.4)) / 0.03) + 0.4 * Math.exp(-((u - 2.8) * (u - 2.8)) / 0.01) : 1;
    for (const [dy, k] of [[0.9, 0.3], [0.62, 0.72], [0.3, 0.93]] as const) { rs.push({ p: V(x * (1 - 0.3 * dy), L.top[0] + L.r[0] * dy, L.top[1]), r: 1, sx: L.r[0] * flat0 * k, sy: L.r[0] * L.deep * k, b0: bi(n + 0), b1: bi(n + 0), w1: 0 }); cols.push(legC(0)); }
    for (let i = 0; i < 3; i++) for (let k = 0; k < sub; k++) {
      const t = k / sub, p = pts[i].clone().lerp(pts[i + 1], t), r = (L.r[i] + (L.r[i + 1] - L.r[i]) * t) * joint(i + t);
      const deep = i === 0 ? L.deep + (1 - L.deep) * t : 1, flat = i === 0 ? flat0 + (1 - flat0) * t : 1;
      rs.push({ p, r: 1, sx: r * flat, sy: r * deep, b0: bi(n + i), b1: bi(n + Math.max(0, i - 1)), w1: k === 0 && i > 0 ? 0.5 : 0 });
      cols.push(legC((i + t) / 3));
    }
    rs.push({ p: pts[3].clone(), r: 1, sx: L.r[3], sy: L.r[3], b0: bi(n + '2'), b1: bi(n + '2'), w1: 0 }); cols.push(legC(1));
    const shape=L===s.front ? s.foreleg : s.hindleg;
    if (shape) shape(R,sx,n,rs,cols);
    else R.rings(rs, s.tame ? 14 : 12, { shade: (_up, i) => s.tame ? cols[i] : mul(cols[i], 0.78) });   // skin under a coat is darker than the coat
    legSpans.push([legV0, vcount(), L.mid[0] + (L.top[0] - L.mid[0]) * 0.3, L.top[0] + L.r[0] * 0.2]);
    // paw or hoof
    const [fw, fl, fh] = s.foot, fz = L.foot[1];
    if (s.hoof && s.tame) R.blob(n + '2', V(x, L.foot[0] + 0.01, fz), V(x, 0, fz + 0.012), [[0, fw * 0.95], [0.5, fw * 1.1], [1, fw * 1.2]], { seg: 8, sy: fl / fw / 1.6, c: [0.02, 0.017, 0.014] });
    else if (s.hoof) {
      const hc: RGB = [0.02, 0.017, 0.014];
      for (const tx of [-1, 1]) R.blob(n + '2', V(x + tx * fw * 0.36, L.foot[0] + 0.012, fz - 0.004), V(x + tx * fw * 0.56, 0, fz + fl * 0.3), [[0, fw * 0.5], [0.45, fw * 0.62], [1, fw * 0.66]], { seg: 7, sy: fl / fw / 1.25, c: hc });
      const fy = L.low[0] + (L.foot[0] - L.low[0]) * 0.86;
      for (const tx of [-1, 1]) R.blob(n + '2', V(x + tx * fw * 0.5, fy, fz - L.r[3] * 0.9), V(x + tx * fw * 0.62, fy - 0.035, fz - L.r[3] * 1.5), [[0, 0.011], [0.6, 0.009], [1, 0.003]], { seg: 5, c: hc });
    }
    else {
      R.blob(n + '2', V(x, fh * 0.62, fz - fl * 0.34), V(x, fh * 0.5, fz + fl * 0.66), [[0, fw * 0.55], [0.25, fw * 0.95], [0.7, fw], [0.93, fw * 0.75], [1, fw * 0.3]], { seg: 9, sy: fh / fw / 1.7, c: legC(1) });
      if (s.wolf) {
        // Heel and metacarpals. Carry the skin over the top of the pad
        // and fan it forward to the toes on the same bone as the foot.
        if (s.closeCoat) R.blob(n+'2',V(x,.114,fz-.007),V(x,.024,fz+.044),
          [[0,.023],[.28,.032],[.6,.043],[.85,.048],[1,.039]],{seg:16,sy:.79,c:mul(legC(1),.8)});
        for (const i of [-1.5,-0.5,0.5,1.5]) {
          const tx=x+i*fw*0.45, tz=fz+fl*(0.82-0.11*Math.abs(i));
          R.blob(n+'2', V(tx,0.034,fz+fl*0.27),V(tx,0.018,tz),
            [[0,0.013],[0.48,0.017],[0.83,0.013],[1,0.009]],{seg:7,c:mul(legC(1),0.72)});
          R.blob(n+'2',V(tx,0.016,tz-0.006),V(tx,0.005,tz+0.013),
            [[0,0.006],[1,0.001]],{seg:5,c:[0.025,0.019,0.014]});
        }
      } else if (s.claws) for (let ci = 0; ci < 5; ci++) { const tx = (ci - 2) / 2.3, back = Math.abs(tx) * fl * 0.1; R.blob(n + '2', V(x + tx * fw * 0.86, fh * 0.6, fz + fl * 0.56 - back), V(x + tx * fw * 0.98, fh * 0.06, fz + fl * 0.66 + s.claws - back), [[0, 0.013], [0.5, 0.01], [1, 0.003]], { seg: 5, c: [0.26, 0.22, 0.16] }); }
      else for (const tx of [-0.5, 0.5]) R.blob(n + '2', V(x + tx * fw, fh * 0.42, fz + fl * 0.52), V(x + tx * fw * 1.05, fh * 0.2, fz + fl * 0.74), [[0, 0.008], [1, 0.003]], { seg: 4, c: [0.03, 0.026, 0.022] });
    }
  }
  // ---- trunk, neck (a sleek animal has no fur to round it off: its stations are drawn through as a curve)
  const fine = (sts: St[]): St[] => { const out: St[] = [], n = sts.length, g = (i: number): St => sts[Math.max(0, Math.min(n - 1, i))]; for (let i = 0; i < n - 1; i++) for (let k = 0; k < (s.tame ? 3 : 2); k++) { const t = k / (s.tame ? 3 : 2), a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2); out.push([0, 1, 2, 3].map((m) => 0.5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t * t * t)) as unknown as St); } out.push(sts[n - 1]); return out; };
  R.rings(fine(s.trunk).map((st) => { const [a, b, w] = trunkW(st[0]); return ring(st, a, b, w); }), s.tame ? 28 : 24, { shade: (up) => coat(up) });
  R.rings(fine(s.neck).map((st, i, all) => { const t = i / (all.length - 1); return t < 0.5 ? ring(st, 'chest', 'neck', t * 2) : ring(st, 'neck', 'head', (t - 0.5) * 1.2); }), 16, { shade: (up) => coat(up), capStart: false, capEnd: false });
  // ---- skull: a darker bridge to the muzzle, pale cheeks; the jaw under it
  const face = (up: number, i: number): RGB => { const m = i / (s.skull.length - 1); return up > 0 ? mix(base, back, sm(up, 0.3, 0.95) * (0.5 + 0.5 * m)) : mix(base, pale, sm(-up, -0.2, 0.6) * s.coat.mask); };
  R.rings(fine(s.skull).map((st) => ring(st, 'head')), 16, { shade: (up, i) => face(up, i / (s.tame ? 3 : 2)) });
  R.rings(fine(s.jaw).map((st) => ring(st, 'jaw')), 10, { shade: (up) => up > 0.2 ? [0.05, 0.03, 0.03] : mix(base, pale, s.coat.mask) });
  // the throat: skin from the neck to the jaw that rides with the head, so a lifted head opens no gap
  if (!s.closeCoat) { const j = s.jaw[0], z0 = s.neck[s.neck.length - 1][0] - 0.05, n0 = at(s.neck, z0); R.rings([[z0, n0[1] - n0[3] * 0.45, n0[2] * 0.8, n0[3] * 0.5], [(z0 + j[0]) / 2, j[1] + j[3] * 0.3, j[2] * 1.12, j[3] * 1.25], [j[0] + 0.05, j[1] + j[3] * 0.45, j[2] * 0.9, j[3] * 0.7]].map((st) => ring(st as St, 'head')), 10, { shade: () => mix(base, pale, s.coat.mask) }); }
  else {
    R.rings([ring([.62,.727,.076,.064],'neck','head',.71),ring([.7,.756,.07,.06],'neck','head',.89),
      ring([.765,.78,.053,.038],'head'),ring([.81,.782,.036,.02],'head')],16,
      {shade:()=>mix(base,pale,.51),capStart:false});
  }
  const nose = s.skull[s.skull.length - 1];
  R.blob('head', V(0, nose[1] + 0.006, nose[0] - 0.03), V(0, nose[1] - 0.002, nose[0] + 0.012), [[0, nose[2] * 1.0], [0.5, nose[2] * 1.5], [1, nose[2] * 0.9]], { seg: 8, sy: 0.85, c: [0.015, 0.012, 0.012] });
  for (const sx of [-1, 1]) {
    // eyes: a dark socket with a lit iris
    const e = V(sx * s.eye[0], s.eye[1], s.eye[2]);
    if (s.eyeR > 0) {
      R.blob('head', e.clone().add(V(-sx * 0.006, 0, -0.016)), e.clone().add(V(sx * 0.007, 0, 0.014)), [[0, s.eyeR * 0.9], [0.5, s.eyeR * 1.35], [1, s.eyeR * 0.5]], { seg: 7, c: [0.02, 0.016, 0.014] });
      R.blob('head', e.clone().add(V(sx * 0.002, 0.001, -0.008)), e.clone().add(V(sx * 0.011, 0.001, 0.012)), [[0, s.eyeR * 0.5], [0.5, s.eyeR * 0.82], [1, s.eyeR * 0.3]], s.tame || s.healthy ? { seg: 6, c: [0.09, 0.07, 0.06] } : { seg: 6, g: 1, c: [0.1, 0.06, 0.02] });
    }
    if (s.wolf) {
      if (s.closeCoat) {
        // Smaller dark pupil over a honey iris with a wet upper catchlight.
        const id = 'lid' + (sx < 0 ? 'l' : 'r');
        const dot = (x:number,y:number,z:number,r:number,c:RGB) =>
          R.blob('head', V(sx*x,y,z-.006),V(sx*(x+.002),y,z),[[0,r],[.6,r*.91],[1,r*.63]],{seg:12,c});
        dot(.058,.842,.853,.009,[.24,.115,.032]);
        dot(.059,.842,.855,.006,[.003,.002,.002]);
        dot(.058,.845,.856,.0019,[1.5,1.5,1.42]);
        R.bone(id,'head',sx*.057,.85,.839);
        R.blob(id,V(sx*.041,.848,.852),V(sx*.074,.857,.832),
          [[0,.003],[.45,.0075],[.83,.004],[1,.002]],{seg:10,c:mul(base,.66)});
        // Muzzle, jowl, mouth corner and whisker roots.
        R.blob('head',V(sx*.032,.797,.845),V(sx*.016,.783,1.02),
          [[0,.017],[.26,.022],[.57,.019],[.86,.013],[1,.007]],{seg:15,sy:1.16,c:mix(base,pale,.23)});
        R.blob('head',V(sx*.045,.777,.857),V(sx*.024,.768,1.011),
          [[0,.003],[.25,.008],[.66,.005],[1,.002]],{seg:10,c:[.013,.009,.009]});
        dot(.013,.785,1.048,.0056,[.003,.002,.002]);
        for(let i=0;i<8;i++){
          const u=i/8, y=.782+.008*S(29*u), z=.912+.084*u;
          const x=.043-.015*u;
          dot(x-.004,y,z,.0024,[.042,.03,.021]);
          R.blob('head',V(sx*(x-.007),y,z),V(sx*(x+.046+.012*C(i)),y+.013*S(i)-.013,z-.031-.036*u),
            [[0,.00083],[1,.00016]],{seg:4,c:mix(base,pale,.52)});
        }
      }
      // Ivory brow sweeping up into a dark guard-hair stripe. Leave a narrow almond of iris.
      const lid = e.clone().add(V(sx*0.004,0.006,0.006));
      R.blob('head',lid.clone().add(V(-sx*0.022,-0.006,0.022)),lid.clone().add(V(sx*0.017,0.011,-0.022)),[[0,0.004],[0.46,0.009],[1,0.006]],{seg:9,c:mul(base,0.32)});
      R.blob('head',V(sx*0.032,0.854,0.848),V(sx*0.055,0.865,0.786),[[0,0.005],[0.45,0.012],[1,0.006]],{seg:9,c:mix(base,pale,0.53)});
      R.blob('head',V(sx*0.038,0.804,0.866),V(sx*0.061,0.802,0.748),[[0,0.012],[0.45,0.026],[1,0.026]],{seg:12,c:mix(base,pale,0.68)});
    }
    // ears: a cupped triangle, dark inside
    const en = sx < 0 ? 'earl' : 'earr', E = s.ears, eb = V(sx * E.at[0], E.at[1], E.at[2]);
    const tip = eb.clone().add(V(sx * E.h * E.out, E.h, -E.h * 0.12)), fr = eb.clone().add(V(-sx * E.w * 0.3, -0.012, E.w * 0.42)), ou = eb.clone().add(V(sx * E.w * 0.62, -0.02, -E.w * 0.05)), bk = eb.clone().add(V(0, -0.012, -E.w * 0.5));
    if (s.earDetail) s.earDetail(R,sx,en);
    else if (s.wolf) {
      // Rounded, dark backs curve around a pale inner rim. The bowl is inset
      // behind two raised ridges that pick up the light as the ears swivel.
      const ear = (u:number,v:number,w:number) =>
        eb.clone().lerp(tip,v).add(V(sx*E.w*u,0,E.w*(w-u*0.39)));
      const rim = mix(base,pale,0.34);
      const lining = mix(back,[0.16,0.092,0.064],0.42);
      R.blob(en,ear(0,-0.23,0), ear(0,1,0),[[0,0.033],[0.34,0.038],[0.67,0.026],[0.92,0.012],[1,0.004]],{seg:13,sy:0.51,c:mix(base,back,0.63)});
      for (const side of [-1,1]) {
        const a=ear(0.41*side,0.01,0.26), b=ear(0.34*side,0.42,0.24), c=ear(0,0.93,0.09);
        R.panel([[a,en],[b,en],[ear(0,0.12,0.31),en],[ear(0,0.53,0.24),en]],lining);
        R.panel([[b,en],[c,en],[ear(0,0.53,0.24),en]],lining);
        R.blob(en,a,b,[[0,0.009],[1,0.007]],{seg:7,c:rim});
        R.blob(en,b,c,[[0,0.007],[1,0.002]],{seg:7,c:mix(rim,base,0.7)});
      }
    } else if (E.round) {
      // a thick round ear: a furred disc standing on the skull, a dark hollow in its face
      const top = eb.clone().add(V(sx * E.h * E.out, E.h, -E.h * 0.1));
      R.blob(en, eb.clone().add(V(0, -0.03, 0)), top, [[0, E.w * 0.42], [0.45, E.w * 0.56], [0.8, E.w * 0.46], [1, E.w * 0.2]], { seg: 9, sy: 0.5, c: mix(base, back, 0.4) });
      const c0 = eb.clone().lerp(top, 0.5).add(V(0, 0, E.w * 0.2));
      R.blob(en, c0, c0.clone().add(V(0, 0, E.w * 0.1)), [[0, E.w * 0.34], [1, E.w * 0.2]], { seg: 8, c: [0.035, 0.024, 0.02] });
    } else {
      R.panel([[fr, 'head'], [ou, 'head'], [tip, en]], mix(pale, [0.2, 0.12, 0.1], 0.5));
      R.panel([[ou, 'head'], [bk, 'head'], [tip, en]], mix(base, back, 0.45)); R.panel([[bk, 'head'], [fr, 'head'], [tip, en]], mix(base, back, 0.25));
    }
    if (s.fangs) {
      const m = at(s.skull, nose[0] - 0.07);
      R.blob('head', V(sx * m[2] * 0.62, m[1] - m[3] * 0.82, m[0]), V(sx * m[2] * 0.6, m[1] - m[3] * 0.82 - (s.wolf ? 0.017 : 0.03), m[0] + 0.004), [[0, 0.0062], [1, 0.0012]], { seg: 5, c: [0.82, 0.78, 0.66] });
      const j = at(s.jaw, nose[0] - 0.095);
      R.blob('jaw', V(sx * j[2] * 0.7, j[1] + j[3] * 0.6, j[0]), V(sx * j[2] * 0.68, j[1] + j[3] * 0.6 + (s.wolf ? 0.014 : 0.024), j[0] + 0.002), [[0, 0.0055], [1, 0.0012]], { seg: 5, c: [0.82, 0.78, 0.66] });
    }
    if (s.tusks) {
      const j = at(s.jaw, nose[0] - 0.13), k = s.tusks;
      R.blob('jaw', V(sx * j[2] * 0.85, j[1] + j[3] * 0.4, j[0]), V(sx * (j[2] + k * 0.42), j[1] + k * 0.55, j[0] + k * 0.2), [[0, 0.015], [0.5, 0.012], [1, 0.002]], { seg: 6, c: [0.78, 0.74, 0.6] });
      R.blob('jaw', V(sx * (j[2] + k * 0.42), j[1] + k * 0.55, j[0] + k * 0.2), V(sx * (j[2] + k * 0.5), j[1] + k * 1.05, j[0] - k * 0.05), [[0, 0.011], [1, 0.002]], { seg: 6, c: [0.84, 0.8, 0.66] });
    }
  }
  if (s.antlers) for (const sx of [-1, 1]) {
    const a = s.antlers, k = s.skull[1], ag = s.amberAntlers ?? 0, horn: RGB = ag ? [0.2, 0.1, 0.02] : [0.17, 0.125, 0.085], point: RGB = ag ? horn : [0.66, 0.6, 0.47];
    const b0 = V(sx * k[2] * 0.6, k[1] + k[3] * 0.85, k[0] + 0.02), hb = bi('head');
    const cp = [b0.clone().add(V(-sx * a * 0.04, -a * 0.1, a * 0.02)), b0, b0.clone().add(V(sx * a * 0.2, a * 0.28, -a * 0.14)), b0.clone().add(V(sx * a * 0.46, a * 0.6, -a * 0.1)), b0.clone().add(V(sx * a * 0.5, a * 0.95, a * 0.12)), b0.clone().add(V(sx * a * 0.46, a * 1.2, a * 0.36))];
    /** the beam: t 0 at the burr, 1 at its last point */
    const beam = (t: number): THREE.Vector3 => { const u = Math.min(2.999, Math.max(0, t) * 3), i = Math.floor(u), f = u - i, q = (m: 'x' | 'y' | 'z'): number => { const p0 = cp[i][m], p1 = cp[i + 1][m], p2 = cp[i + 2][m], p3 = cp[i + 3][m]; return 0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (3 * p1 - p0 - 3 * p2 + p3) * f * f * f); }; return V(q('x'), q('y'), q('z')); };
    const rad = (t: number): number => 0.03 * a * (1 - 0.74 * t) + 0.006;
    const tube = (pts: THREE.Vector3[], r: (u: number) => number, c: (u: number) => RGB, g: (u: number) => number): void => {
      R.rings(pts.map((p, i) => { const u = i / (pts.length - 1), rr = r(u); return { p, r: 1, sx: rr, sy: rr, b0: hb, b1: hb, w1: 0, c: c(u), g: g(u) }; }), 7);
    };
    const NB = 12;
    tube(Array.from({ length: NB + 1 }, (_, i) => beam(i / NB)), (u) => (u === 0 ? 1.45 : u < 0.1 ? 1.2 : 1) * rad(u) * (u > 0.99 ? 0.35 : 1), (u) => mix(horn, point, sm(u, 0.8, 1)), (u) => ag * (0.5 + 0.6 * u));
    /** a tine: off the beam at t, out along d, turning up as it goes */
    const tine = (t: number, d: [number, number, number], len: number, gl: number): void => {
      const o = beam(t), dir = V(sx * d[0], d[1], d[2]).normalize(), r0 = rad(t) * 0.62, n = 5;
      tube(Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return o.clone().addScaledVector(dir, len * a * u).add(V(0, len * a * 0.4 * u * u, 0)); }), (u) => r0 * (1 - 0.86 * u) + 0.0025, (u) => mix(horn, point, sm(u, 0.45, 1)), () => gl);
    };
    tine(0.05, [0.3, 0.12, 1], 0.36, ag);                       // brow
    tine(0.2, [0.55, 0.3, 0.8], 0.24, ag * 1.2);                // bez
    tine(0.5, [0.25, 0.4, 0.9], 0.3, ag * 1.2);                 // trez
    tine(0.84, [0.5, 0.75, -0.45], 0.24, ag ? ag * 1.2 : 0);    // the crown
    tine(0.9, [-0.45, 0.8, 0.1], 0.2, ag ? ag * 1.4 : 0);
    if (a > 1.2) {
      // a king's rack: back tines off each beam and a fuller crown
      tine(0.36, [-0.4, 0.7, -0.6], 0.2, ag * 1.2); tine(0.66, [-0.35, 0.75, -0.55], 0.2, ag * 1.2);
      tine(0.78, [0.7, 0.6, 0.3], 0.2, ag * 1.4); tine(0.95, [0.2, 0.9, -0.4], 0.16, ag * 1.4);
    }
  }
  if (s.horns) for (const sx of [-1, 1]) {
    // a ram's horn: up and back from the brow, down behind the ear, forward under the eye, the tip turning out
    const r = s.horns, k = s.skull[1], b0 = V(sx * k[2] * 0.5, k[1] + k[3] * 0.72, k[0] + 0.015), n = 12, th0 = -0.7, th1 = PI * 1.6;
    const pt = (i: number): THREE.Vector3 => { const t = i / n, th = th0 + t * th1, rr = r * (1 - 0.3 * t); return V(b0.x + sx * (0.015 + r * 1.05 * t * (0.45 + 0.55 * t)), b0.y + rr * C(th) - r * C(th0), b0.z - rr * S(th) + r * S(th0)); };
    const rad = (t: number): number => r * 0.33 * Math.pow(1 - t, 0.75) + 0.011;
    for (let i = 0; i < n; i++) R.blob('head', pt(i), pt(i + 1), [[0, rad(i / n) * (i % 2 ? 1 : 1.07)], [1, rad((i + 1) / n)]], { seg: 8, c: i % 2 ? [0.3, 0.24, 0.16] : [0.2, 0.155, 0.1] });
  }
  if (s.heart) {
    const [hy, hz, hr] = s.heart;
    R.blob('chest', V(0, hy + hr * 1.3, hz - hr * 0.2), V(0, hy - hr * 1.3, hz + hr * 0.1), [[0, hr * 0.35], [0.3, hr], [0.6, hr * 1.05], [1, hr * 0.3]], { seg: 9, sy: 0.8, g: 1, c: [0.22, 0.1, 0.02] });
    // ribs of wood closing over it
    for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) { const y = hy + (i - 1) * hr * 0.85; R.blob('chest', V(sx * hr * 1.9, y + hr * 0.2, hz - hr * 1.2), V(sx * hr * 0.22, y - hr * 0.1, hz + hr * 0.75), [[0, hr * 0.3], [0.6, hr * 0.24], [1, hr * 0.12]], { seg: 6, c: mul(base, 0.55) }); }
  }
  // ---- tail
  { const rs: Ring[] = []; const prof = T.tuft ? [1, 1, 0.8, 0.7, 0.6, 0.2] : [0.5, 0.95, 1.1, 1.05, 0.8, 0.22];
    for (let i = 0; i < prof.length; i++) { const t = i / (prof.length - 1), seg = Math.min(2, Math.floor(t * 3)), w = t * 3 - seg; const r = T.r * prof[i]; rs.push({ p: t0.clone().addScaledVector(td, T.len * t), r: 1, sx: r, sy: r, b0: bi(['tail', 'tail2', 'tail3'][seg]), b1: bi(['hips', 'tail', 'tail2'][seg]), w1: w < 0.01 ? 0.5 : 0 }); }
    R.rings(rs, 9, { shade: (up) => mix(coat(up * 0.6), back, 0.3) }); }

  // ---- fur: lying tufts over the back, flanks, neck and tail. Each is one triangle rooted in the skin.
  const _n = V(0, 0, 0), _f = V(0, 0, 0), _x = V(0, 0, 0), _l = V(0, 0, 0);
  const tuft = (p: THREE.Vector3, n: THREE.Vector3, flow: THREE.Vector3, len: number, wid: number, bone: Bind, c: RGB, lift = 0.2): void => {
    if (s.wolf) {
      wid *= s.closeCoat ? 0.21 + rnd()*0.27 : 0.46 + rnd()*0.45;
      flow = flow.clone(); // the tail shares its growth axis across every lock
      flow.x += (rnd()-0.5)*0.44;
      flow.y += (rnd()-0.5)*0.32;
      flow.normalize();
    }
    _x.crossVectors(n, flow).normalize().multiplyScalar(wid * 0.5);
    const a = p.clone().sub(_x).addScaledVector(n, -0.006), b = p.clone().add(_x).addScaledVector(n, -0.006);
    const tip = p.clone().addScaledVector(flow, len).addScaledVector(n, len * lift); tip.y -= len * 0.1;
    // a lock, not a spike: it leaves the skin steeply, then lies over; dark at the root, pale at the tip
    const mid = p.clone().addScaledVector(flow, len * 0.5).addScaledVector(n, len * (lift + 0.1)), k = 0.74 + 0.5 * rnd();
    const fan=s.closeCoat ? 0.50 : 0.66;
    const m0 = mid.clone().addScaledVector(_x, -fan), m1 = mid.clone().addScaledVector(_x, fan);
    _l.copy(n).addScaledVector(flow, 0.25); _l.y += 0.2; _l.normalize();   // lit as the coat it lies in, not as a card
    // (wound so the outside is the front face: a back face would turn the lent normal inwards)
    R.panel([[b, bone], [a, bone], [m1, bone], [m0, bone]], mul(c, k * 0.7), 0, _l);
    R.panel([[m1, bone], [m0, bone], [tip, bone]], mul(c, k * 1.0), 0, _l);
  };
  const cover = (sts: St[], z0: number, z1: number, step: number, around: number, len: (up: number, z: number) => number, bone: (z: number) => Bind, down: number): void => {
    for (let z = z0; z < z1; z += step) for (let k = 0; k < around; k++) {
      const zz = z + (rnd() - 0.5) * step, st = at(sts, zz), a = ((k + rnd() * 0.9) / around) * PI * 2, up = S(a);
      if (up < -0.94) continue;
      const L = len(up, zz) * (0.75 + 0.5 * rnd()); if (L <= 0.005) continue;
      const s0 = at(sts, zz + 0.02), s1 = at(sts, zz - 0.02);
      _f.set(C(a) * (s1[2] - s0[2]), s1[1] - s0[1] + S(a) * (s1[3] - s0[3]), -0.04).normalize();   // back along the skin
      _n.set(C(a) / st[2], S(a) / st[3], 0).normalize(); _n.addScaledVector(_f, -_n.dot(_f)).normalize();
      _f.y -= down * (1 - Math.max(0, up)); _f.normalize();
      tuft(V(C(a) * st[2], st[1] + S(a) * st[3], zz), _n, _f, L, 0.007 + L * (s.fur.lock ?? 0.11), bone(zz), s.lichen ? mul(s.lichen, 0.6 + 0.7 * rnd()) : coat(up));
    }
  };
  if (s.wolf) for(const sx of [-1,1]) {
    for(let i=0;i<220;i++){
      const t=rnd(), along=rnd(), a=t*1.8-1.25;
      const z=0.836-along*0.086;
      _n.set(sx*C(a),S(a),0.15).normalize();
      _f.set(sx*0.27,-0.41+t*0.31,-1).normalize();
      tuft(V(sx*(0.038+0.021*along+0.018*C(a)),0.804+S(a)*0.031,z),_n,_f,0.032+0.025*along,0.006,'head',mix(base,pale,(1-t)*0.64),0.19);
    }
  }
  if (s.closeCoat) {
    // A short fringe bridges the turn of the haunch, with just enough
    // weight on the thigh for the hairs to turn with the first kick.
    for (const sx of [-1,1]) for(let i=0;i<370;i++){
      const a=rnd()*1.9-1.04, t=rnd(), z=-.47+t*.24;
      const leg = sx>0 ? 'rl0' : 'rr0';
      const r=.126+.048*Math.cos((t-.31)*2.85);
      _n.set(sx*C(a),S(a),-.25).normalize();
      _f.set(.12*sx,-.49+.33*S(a),-.76).normalize();
      tuft(V(sx*r*C(a),.656+.134*S(a),z),_n,_f,.036+.058*rnd(),.011,['hips',leg,.24+.39*(1-t)],coat(S(a)),.21);
    }
    // Hairs below the carpal joint follow the slope of the pastern.
    for (const [n,L,sx] of legs) for (let i=0;i<310;i++) {
      const a = rnd()*2*PI, t = rnd();
      const y = L.low[0]*(1-t) + .056*t;
      const z = L.low[1]*(1-t) + (L.foot[1] + .012)*t;
      const r = L.r[2]*(1-t) + .034*t + .005*C(t*2*PI);
      _n.set(C(a),.04,S(a)).normalize();
      _f.set(0,-1,.19+.39*t).normalize();
      tuft(V(sx*L.x+r*C(a),y,z+r*S(a)),_n,_f,.017+.019*rnd(),.009,n+'2',mul(legC(.7+.3*t),.71+.22*t),.185);
    }
    // Dark crown meeting the cream mask. Thicker cheek guards sweep
    // back into the neck, leaving the eye and the bridge bare.
    for(const sx of [-1,1]) for(let i=0;i<645;i++) {
      const u=rnd(), a=rnd()*2.34-1.12;
      const z=.841-u*.145, st=at(s.skull,z);
      _n.set(sx*C(a),S(a),.13).normalize();
      _f.set(sx*(.12+.38*u),-.23+.27*S(a),-1).normalize();
      const tint = sm(.42-S(a)+.21*S(u*6.2),.14,.84);
      const c = mix(mul(base,.52),pale,tint*.9);
      tuft(V(sx*C(a)*st[2],st[1]+S(a)*st[3],z),_n,_f,.023+.047*u*rnd(),.008,'head',c,.19+.14*u);
    }
  }
  const F = s.fur;
  const span = s.trunk[s.trunk.length - 1][0] - s.trunk[0][0], big = span > 1.3 ? 36 : 32;   // a coat is many narrow locks, not a few flat triangles
  // ---- the hollowing: bark grown over the back in lapping plates, tucked at the front and lifted at the
  // back like shingles; under the lifted edge of some, the amber shows. No fur grows through them.
  const plated = !s.wolf && !s.healthy && !s.tame && (s.skin ?? 'fur') === 'fur', pz1 = s.front.top[1] + span * 0.04, pz0 = s.rear.top[1] - span * 0.03;
  if (s.wolf && !s.healthy) {
    // Sap spreads across the shoulder from one split, following the curve of
    // the ribs. A ragged dark lip and a fine hot core share each segment.
    const vein = (side:number, path:number[][], width:number) => {
      for(let j=1;j<path.length;j++) {
        const [z0,a0]=path[j-1], [z1,a1]=path[j];
        const taper=1-(j-1)*0.74/(path.length-1);
        const pt=(z:number, a:number, depth:number) => {
          const st=at(s.trunk,z), shoulder=0.026*Math.exp(-((z-0.36)**2)/0.007);
          return V(side*(st[2]+depth+shoulder)*S(a),st[1]+(st[3]+depth)*C(a),z);
        };
        const edge=(r:number,d:number,c:RGB,g:number)=>{
          const s0=width*r*taper, s1=s0*0.72;
          const dz=z1-z0, dy=0.19*(a1-a0), l=Math.hypot(dz,dy);
          const p=(z:number,a:number,w:number)=>pt(z+w*dy/l,a-w*dz/(l*0.19),d);
          R.panel([[p(z0,a0,s0),trunkW(z0)],[p(z0,a0,-s0),trunkW(z0)],
            [p(z1,a1,s1),trunkW(z1)],[p(z1,a1,-s1),trunkW(z1)]],c,g);
        };
        if(s.closeCoat) {
          const v = .84+.19*C(43*z1+16*a1);
          edge(2.42*v,.021,[.079,.047,.021],-1);
          edge(1.43*v,.025,[.18,.066,.009],.074);
          edge(.71*v,.029,[.45,.095,.012],.32);
          if (j%3===1) {
            const a2 = a1+.16*S(z0*37.)+.1;
            const end = pt(z1-.041,a2,.024);
            R.panel([[pt(z1,a1,.029),trunkW(z1)],[pt(z1+.01,a1,.025),trunkW(z1)],[end,trunkW(z1-.041)]],[.38,.12,.026],.18);
          }
        } else {
          edge(3.1,0.029,[0.093,0.047,0.019],-1);
          edge(1.0,0.034,[0.59,0.12,0.018],0.5);
        }
      }
    };
    for(const side of [-1,1]){
      vein(side,[[-0.31,0.34],[-0.18,0.44],[-0.13,0.38],[0.03,0.56],[0.105,0.51],[0.195,0.75],[0.24,0.68],[0.315,0.98],[0.302,1.27],[0.37,1.48],[0.35,1.82]],0.012);
      vein(side,[[0.195,0.75],[0.175,1.1],[0.09,1.21],[0.065,1.63],[0.02,1.78]],0.008);
      vein(side,[[0.24,0.68],[0.31,0.56],[0.33,0.31],[0.433,0.2]],0.009);
      vein(side,[[-0.13,0.38],[-0.16,0.76],[-0.21,0.96]],0.007);
      vein(side,[[0.315,0.98],[0.384,1.07],[0.438,0.91]],0.007);
    }
  }
  if (plated) {
    const pitch = span / 11, rows = Math.floor((pz1 - pz0) / pitch), cols = 7, wide = 1.4, u = span / 1.1;
    const P = (z: number, th: number, d: number): THREE.Vector3 => { const st = at(s.trunk, z), a = PI / 2 + th; return V(C(a) * (st[2] + d), st[1] + S(a) * (st[3] + d), z); };
    const tb = (z: number): Bind => trunkW(z);
    // the cracks: lines where the amber shows between the plates, running the length of the back and
    // wandering down the flank as they go. Each is a function from z to its angle off the spine.
    const cracks: ((z: number) => number)[] = [];
    for (const side of [-1, 1]) for (const [t0, t1, ph] of [[0.3, 0.62, 1.3], [0.78, 1.12, 4.1]]) cracks.push((z) => { const t = (pz1 - z) / (pz1 - pz0); return side * (t0 + (t1 - t0) * t + 0.1 * S(t * 12 + ph + side) + 0.04 * S(t * 31 + ph)); });
    for (const cr of cracks) { const n = 22, w = 0.017; for (let i = 0; i < n; i++) {
      if ((i * 7 + cracks.indexOf(cr) * 3) % 11 === 5) continue;                              // a crack breaks and takes up again
      const za = pz1 - (pz1 - pz0) * (0.04 + 0.92 * (i / n)), zb = pz1 - (pz1 - pz0) * (0.04 + 0.92 * ((i + 1) / n)), ta = cr(za), t1 = cr(zb), fade = S(((i + 0.5) / n) * PI);
      R.panel([[P(za, ta - w, 0.003 * u), tb(za)], [P(za, ta + w, 0.003 * u), tb(za)], [P(zb, t1 - w, 0.003 * u), tb(zb)], [P(zb, t1 + w, 0.003 * u), tb(zb)]], [0.16, 0.06, 0.01], 0.07 + 0.16 * fade);
    } }
    for (let r = 0; r <= rows; r++) for (let k = 0; k < cols; k++) {
      const end = Math.min(r, rows - r), th0 = -wide + ((k + 0.5 + (r % 2) * 0.5 - 0.25) / cols) * 2 * wide + (rnd() - 0.5) * 0.08, out = Math.abs(th0) / wide;
      if (rnd() < (out > 0.7 ? 0.45 : 0.04) + (end === 0 ? 0.35 : 0)) continue;            // a ragged edge
      const zf = pz1 - r * pitch + (rnd() - 0.5) * pitch * 0.6, len = pitch * (1.3 + 0.7 * rnd()), zr = zf - len;
      let hw = (wide / cols) * (0.8 + 0.6 * rnd()), th = th0;
      for (const cr of cracks) { const c0 = cr(zf - len * 0.5), gap = 0.05; if (Math.abs(th - c0) < hw + gap) { if (hw > 0.14) hw = Math.max(0.12, Math.abs(th - c0) - gap); if (Math.abs(th - c0) < hw + gap) th = c0 + Math.sign(th - c0 || 1) * (hw + gap); } }
      const lift = (0.009 + 0.01 * rnd()) * u, skew = (rnd() - 0.5) * 0.1, tone = 0.7 + 0.6 * rnd();
      const c: RGB = [0.3 * tone, 0.255 * tone, 0.2 * tone];   // (at 0.4 the plates were pale cards lying on a dark coat)
      const a = P(zf, th - hw, 0.004 * u), b = P(zf, th + hw, 0.004 * u), m = P(zr + len * 0.2, th + skew, lift * 1.1);
      const d = P(zr + (rnd() - 0.2) * pitch * 0.3, th - hw * 0.9 + skew, lift), e = P(zr + (rnd() - 0.2) * pitch * 0.3, th + hw * 0.9 + skew, lift), tip = P(zr - pitch * 0.18, th + skew, lift * 0.9);
      const bf = tb(zf), br = tb(zr);
      R.panel([[a, bf], [b, bf], [d, br], [e, br]], c, -1);                                // the plate
      R.panel([[d, br], [e, br], [tip, br]], mul(c, 0.85), -1);                             // its broken end
      // the lifted edge's underside: dark, or lit from within
      const lit = 0, d0 = P(d.z + pitch * 0.12, th - hw * 0.9 + skew, 0), e0 = P(e.z + pitch * 0.12, th + hw * 0.9 + skew, 0), t0 = P(tip.z + pitch * 0.16, th + skew, 0);
      const uc: RGB = lit ? [0.2, 0.09, 0.02] : [0.02, 0.016, 0.012];
      R.panel([[d, br], [tip, br], [d0, br], [t0, br]], uc, lit); R.panel([[tip, br], [e, br], [t0, br], [e0, br]], uc, lit);
      // the long edges, so a plate has thickness from the side
      R.panel([[a, bf], [d, br], [P(zf, th - hw, 0), bf], [d0, br]], mul(c, 0.5), -1); R.panel([[b, bf], [e, br], [P(zf, th + hw, 0), bf], [e0, br]], mul(c, 0.5), -1);
      void m;
    }
  }
  // the thighs and upper arms are furred too, or they stand out of the coat like peeled sticks
  // (lane P: from here on a wild beast is only leg and tail fur, which the far sun cascade cannot resolve)
  const furFrom = (R as unknown as { idx: number[] }).idx.length;
  if (!s.tame && F.body > 0) for (const [n, L, sx] of legs) for (let j = 0; j < 40; j++) for (let k = 0; k < 16; k++) {
    // t: -0.4 at the crown of the rounded top, 0 at the hip or shoulder, 1 at the knee or hock, 2 at the pastern
    const t = -0.4 + Math.pow((j + rnd()) / 40, 1.5) * 2.3, a = ((k + rnd()) / 14) * PI * 2, i = t < 1 ? 0 : 1, f = Math.max(0, t) - i;
    if (C(a) * sx < -0.55 && t > 0.1 && t < 0.8) continue;                                            // not on the inside, against the belly
    const cap = t < 0 ? Math.sqrt(Math.max(0.05, 1 - (t / 0.44) * (t / 0.44))) : 1;
    const r = (L.r[i] + (L.r[i + 1] - L.r[i]) * f) * cap, deep = i === 0 ? L.deep + (1 - L.deep) * f : 1, flat = i === 0 ? 0.82 + 0.18 * f : 1;
    const A = i === 0 ? L.top : L.mid, Bq = i === 0 ? L.mid : L.low;
    const y = t < 0 ? L.top[0] - t * L.r[0] * 2.2 : A[0] + (Bq[0] - A[0]) * f, z = t < 0 ? L.top[1] : A[1] + (Bq[1] - A[1]) * f, x = sx * L.x * (t < 0 ? 1 + 0.7 * t : 1);
    _n.set(C(a) / flat, t < 0 ? -t * 1.6 : 0, S(a) / deep).normalize(); _f.set(0, -1, -0.28).normalize();
    const len = t < 1 ? F.body * (0.95 - (0.95 - (F.shank ?? 0.42) - 0.13) * Math.max(0, t)) : F.body * ((F.shank ?? 0.42) - 0.2 * (t - 1));
    tuft(V(x + C(a) * r * flat, y, z + S(a) * r * deep), _n, _f, len * (0.75 + 0.5 * rnd()), 0.006 + len * (F.lock ?? 0.1), n + i, t < 0.3 ? coat(0.1) : legC(Math.max(0, t) / 3), 0.1);
  }
  const belly = (up: number): number => 1 + (F.belly ?? 0) * sm(-up, 0.1, 0.8);
  cover(s.trunk, s.trunk[1][0], s.trunk[s.trunk.length - 2][0], span / (s.closeCoat?72:44), s.closeCoat?54:big, (up, z) => plated && up > 0.12 && z > pz0 - span * 0.02 && z < pz1 ? 0 : (F.body + (F.ridge - F.body) * sm(up, 0.82, 0.98)) * belly(up), (z) => trunkW(z), 0.45);
  cover(s.neck, s.neck[0][0], s.neck[s.neck.length - 1][0], span / (s.closeCoat?74:40), s.closeCoat?48:22, (up) => s.lichen ? (up < 0.1 ? F.ruff * (0.5 - 0.5 * up) : up > 0.9 ? F.ridge : 0) : F.ruff * (up > 0.8 && F.body ? F.ridge / F.body * 0.8 : 1), (z) => { const t = c01((z - s.neck[0][0]) / (s.neck[s.neck.length - 1][0] - s.neck[0][0])); return t < 0.5 ? ['chest', 'neck', t * 2] : ['neck', 'head', (t - 0.5) * 1.2]; }, 0.7);
  // cheek ruff
  cover(s.skull, s.skull[1][0], s.skull[3][0], s.closeCoat?0.014:0.03, s.closeCoat?23:12, (up) => !s.lichen && up > -0.8 && up < 0.3 ? F.ruff * 0.55 : 0, () => 'head', 0.6);
  if (F.tail > 0) for (let i = 0; i < (s.closeCoat?640:300); i++) {   // a brush: many narrow locks lying close along it
    const t = 0.12 + 0.86 * rnd(), a = rnd() * PI * 2, seg = Math.min(2, Math.floor(t * 3)), r = T.r * (0.6 + 0.5 * S(t * PI));
    _n.set(C(a), -S(a) * td.z, S(a) * td.y).normalize();
    tuft(t0.clone().addScaledVector(td, T.len * t).addScaledVector(_n, r), _n, td, F.tail * (0.55 + 0.4 * rnd()) * (1 - 0.35 * t), 0.014, ['tail', 'tail2', 'tail3'][seg], mix(base, back, 0.4 + 0.5 * t), 0.1);
  }
  if (T.tuft) for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; _n.set(C(a), -S(a) * td.z, S(a) * td.y).normalize(); tuft(tp[3].clone().addScaledVector(td, -0.02), _n, td, T.tuft, 0.03, 'tail3', back, 0.12); }

  // ---- a horse's hair: a mane hanging off the crest to the near side, a forelock, a long tail
  const hairC: RGB = [0.0052, 0.0044, 0.004];   // black hair (at 0.016 a low sun made it brown)
  if (s.mane) {
    const z0 = s.neck[0][0] + 0.06, z1 = s.neck[s.neck.length - 1][0] + 0.02, n = 150;
    for (let i = 0; i < n; i++) for (const layer of [0, 1]) {
      const zz = z0 + ((i + rnd() * 0.8) / n) * (z1 - z0), st = at(s.neck, Math.min(zz, s.neck[s.neck.length - 1][0]));
      _n.set(0.75, 0.6, 0).normalize(); _f.set(0.42 + layer * 0.16, -1, -0.12 + rnd() * 0.1).normalize();
      tuft(V(layer * 0.012, st[1] + st[3] + 0.004, zz), _n, _f, s.mane * (0.78 + 0.34 * rnd()) * (0.75 + 0.25 * layer), 0.036, zz < (z0 + z1) / 2 ? 'chest' : 'neck', hairC, 0.02);   // (locks wide enough to lap: at 3 cm the coat showed through and the mane read brown)
    }
    // (and some of it falls short on the off side, so the crest is not bald from there)
    for (let i = 0; i < 70; i++) {
      const zz = z0 + ((i + rnd() * 0.8) / 70) * (z1 - z0), st = at(s.neck, Math.min(zz, s.neck[s.neck.length - 1][0]));
      _n.set(-0.75, 0.6, 0).normalize(); _f.set(-0.5 - rnd() * 0.2, -1, -0.12 + rnd() * 0.1).normalize();
      tuft(V(-0.008, st[1] + st[3] + 0.004, zz), _n, _f, s.mane * (0.22 + 0.3 * rnd()), 0.04, zz < (z0 + z1) / 2 ? 'chest' : 'neck', hairC, 0.02);
    }
    const k = s.skull[1];
    for (let i = 0; i < 6; i++) { _n.set(0, 0.7, 0.7).normalize(); _f.set((i - 2.5) * 0.14, -0.75, 0.66).normalize(); tuft(V((i - 2.5) * 0.012, k[1] + k[3] + 0.004, k[0] + 0.01), _n, _f, s.mane * 0.55 * (0.8 + 0.4 * rnd()), 0.035, 'head', hairC, 0.02); }
  }
  if (s.tailHair) for (let i = 0; i < 44; i++) {
    const t = 0.15 + 0.85 * rnd(), a = rnd() * PI * 2, seg = Math.min(2, Math.floor(t * 3));
    _n.set(C(a), -S(a) * td.z, S(a) * td.y).normalize(); _f.set(C(a) * 0.1, -1, -0.16 + S(a) * 0.08).normalize();
    tuft(t0.clone().addScaledVector(td, T.len * t).addScaledVector(_n, T.r * 0.7), _n, _f, s.tailHair * (0.55 + 0.5 * t) * (0.8 + 0.3 * rnd()), 0.06, ['tail', 'tail2', 'tail3'][seg], hairC, 0.02);
  }
  // ---- tack: a blanket, a saddle with flaps and stirrups, a girth; a bridle and reins
  let seat: THREE.Vector3 | null = null;
  if (s.tame) {
    const on = (sts: St[], z: number, a: number, d = 0): THREE.Vector3 => { const st = at(sts, z); return V(C(a) * (st[2] + d), st[1] + S(a) * (st[3] + d), z); };
    const tb = (z: number): string => { const [a, b, w] = trunkW(z); return w > 0.5 ? b : a; };
    const leather: RGB = [0.075, 0.038, 0.02], dark: RGB = [0.05, 0.035, 0.028], wool: RGB = [0.13, 0.03, 0.025], trim: RGB = [0.5, 0.4, 0.22], steel: RGB = [0.11, 0.11, 0.12];
    const arc = (z: number, a0: number, a1: number, n: number, d: number): [THREE.Vector3, string][] => Array.from({ length: n + 1 }, (_, j) => [on(s.trunk, z, a0 + ((a1 - a0) * j) / n, d), tb(z)] as [THREE.Vector3, string]);
    // the blanket lies over the back and a little down each flank, with a trimmed edge
    const bz = [-0.2, -0.08, 0.06, 0.2, 0.32, 0.4];
    R.sheet(bz.map((z) => arc(z, -0.28, PI + 0.28, 12, 0.012)), wool);
    for (const a of [-0.3, PI + 0.3]) R.sheet(bz.map((z) => [[on(s.trunk, z, a, 0.014), tb(z)], [on(s.trunk, z, a + (a < 0 ? 0.07 : -0.07), 0.016), tb(z)]] as [THREE.Vector3, string][]), trim);
    // the seat, with a raised cantle behind and a pommel in front
    const top = (z: number): number => { const st = at(s.trunk, z); return st[1] + st[3]; };
    // One skin of leather over the back: low where the rider sits, a broad cantle rising behind, a swell in
    // front with the horn on it. It comes down to the blanket at both ends, so it is closed from every side.
    {
      const zs = [-0.2, -0.175, -0.14, -0.09, -0.02, 0.07, 0.16, 0.23, 0.28, 0.315, 0.335], n = 14;
      const rise = (z: number, a: number): number => {
        const c = S(a), cantle = sm(-z, 0.03, 0.15) * (1 - sm(-z, 0.16, 0.2)), swell = sm(z, 0.19, 0.285) * (1 - sm(z, 0.3, 0.335));
        return 0.026 + cantle * 0.105 * c * c + swell * 0.075 * Math.pow(c, 4) + 0.012 * c * c;
      };
      R.sheet(zs.map((z) => Array.from({ length: n + 1 }, (_, j) => { const a = 0.36 + ((PI - 0.72) * j) / n; return [on(s.trunk, z, a, rise(z, a)), 'spine'] as [THREE.Vector3, string]; })), leather);
      // the skirt under it: a wider, darker leaf of leather
      R.sheet([-0.23, -0.05, 0.15, 0.36].map((z) => Array.from({ length: 9 }, (_, j) => { const a = 0.2 + ((PI - 0.4) * j) / 8; return [on(s.trunk, z, a, 0.02), 'spine'] as [THREE.Vector3, string]; })), mul(leather, 0.6));
      R.blob('spine', V(0, top(0.3) + 0.085, 0.292), V(0, top(0.3) + 0.175, 0.325), [[0, 0.03], [0.55, 0.02], [0.8, 0.034], [1, 0.022]], { seg: 8, c: leather });
    }
    seat = V(0, top(0.08) + 0.11, 0.08);
    for (const sx of [-1, 1]) {
      const a = sx > 0 ? 0 : PI, sg = sx > 0 ? 1 : -1;
      // flap
      R.sheet([-0.04, 0.1, 0.24].map((z) => [0.95, 0.55, 0.15, -0.2].map((da) => [on(s.trunk, z, a + sg * da, 0.024), 'spine'] as [THREE.Vector3, string])), leather);
      // stirrup leather and iron
      const hang = on(s.trunk, 0.12, a + sg * 0.25, 0.03), foot = V(hang.x + sx * 0.03, 0.74, 0.14);
      // a strap as wide as two fingers, and an iron: an arch with a flat tread, open fore and aft for the boot
      R.sheet([hang, hang.clone().lerp(foot, 0.5), foot].map((p) => [[V(p.x, p.y, p.z - 0.024), 'spine'], [V(p.x, p.y, p.z + 0.024), 'spine']] as [THREE.Vector3, string][]), dark);
      const iw = 0.058, ih = 0.125;
      R.rings(Array.from({ length: 11 }, (_, j) => { const q = (j / 10) * PI; return { p: V(foot.x + C(q) * iw, foot.y - ih + S(q) * ih, foot.z), r: 1, sx: 0.0075, sy: 0.011, b0: bi('spine'), b1: bi('spine'), w1: 0 }; }), 6, { shade: () => steel });
      R.blob('spine', V(foot.x - iw - 0.004, foot.y - ih, foot.z), V(foot.x + iw + 0.004, foot.y - ih, foot.z), [[0, 0.01], [0.5, 0.012], [1, 0.01]], { seg: 6, sy: 2.6, c: steel });
    }
    // the girth: a strap right round, just behind the elbow
    R.rings([0.14, 0.18, 0.22].map((z, i) => { const st = at(s.trunk, z), [a, b, w] = trunkW(z), d = i === 1 ? 0.016 : 0.008; return ring([z, st[1], st[2] + d, st[3] + d], a, b, w); }), 20, { capStart: false, capEnd: false, shade: () => dark });
    // bridle: a noseband, a strap over the poll, cheek pieces, a browband; reins back to the pommel
    const band = (z: number, w: number, c: RGB): void => R.rings([z - w, z, z + w].map((q, i) => { const st = at(s.skull, q), d = i === 1 ? 0.008 : 0.003; return ring([q, st[1], st[2] + d, st[3] + d], 'head'); }), 14, { capStart: false, capEnd: false, shade: () => c });
    band(1.31, 0.014, dark); band(0.99, 0.012, dark);
    for (const sx of [-1, 1]) {
      const a = sx > 0 ? 0 : PI, sg = sx > 0 ? 1 : -1;
      const hi = on(s.skull, 0.99, a + sg * 0.25, 0.008), lo = on(s.skull, 1.31, a + sg * 0.1, 0.008), bit = on(s.skull, 1.39, a - sg * 0.45, 0.006);
      R.blob('head', hi, lo, [[0, 0.009], [1, 0.009]], { seg: 4, sx: 0.4, c: dark });
      R.blob('head', lo, bit, [[0, 0.009], [1, 0.007]], { seg: 4, sx: 0.4, c: dark });
      R.blob('head', bit, bit.clone().add(V(sx * 0.012, 0, 0)), [[0, 0.018], [1, 0.016]], { seg: 7, c: steel });
      // the rein: a strip from the bit, slack along the neck, to the pommel
      const end = V(sx * 0.03, top(0.3) + 0.1, 0.33), rows: [THREE.Vector3, string][][] = [];
      for (let i = 0; i <= 6; i++) {
        const t = i / 6, p = bit.clone().lerp(end, t); p.y -= S(t * PI) * 0.16; p.x = sx * (Math.abs(p.x) + S(t * PI) * 0.07);
        const bn = t < 0.2 ? 'head' : t < 0.5 ? 'neck' : t < 0.8 ? 'chest' : 'spine';
        rows.push([[p.clone().add(V(0, 0.009, 0)), bn], [p.clone().add(V(0, -0.009, 0)), bn]]);
      }
      R.sheet(rows, dark);
    }
  }

  const { mat, u } = skinMaterial(s.skin ?? 'fur');
  const mesh = R.build(mat);
  // Shorten the bridge on the close animal, including teeth, lip and
  // whiskers. Move the material coordinates with the skin at rest.
  if (s.closeCoat) {
    const { position, normal, aRest } = mesh.geometry.attributes;
    for(let i=0;i<position.count;i++) {
      const z=position.getZ(i);
      if(z<=.86) continue;
      const d=z-.86, zz=.86+d*.71;
      position.setZ(i,zz); aRest.setZ(i,zz);
      const n=V(normal.getX(i),normal.getY(i),normal.getZ(i)/.71).normalize();
      normal.setXYZ(i,n.x,n.y,n.z);
    }
  }
  if (s.tame) {
    // With no coat to hide it, a shoulder or a haunch standing out of the barrel is lit as its own tube and shows
    // as flat facets on the flank. Toward its top a leg takes the barrel's own normal, so the two shade as one.
    const nA = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute, pA = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (const [v0, v1, lo, hi] of legSpans) for (let i = v0; i < v1; i++) {
      const y = pA.getY(i); if (y <= lo) continue;
      const st = at(s.trunk, pA.getZ(i)), w = sm(y, lo, hi);
      const tx = pA.getX(i) / (st[2] * st[2]), ty = (y - st[1]) / (st[3] * st[3]), tl = Math.hypot(tx, ty) || 1;
      const nx = nA.getX(i) * (1 - w) + (tx / tl) * w, ny = nA.getY(i) * (1 - w) + (ty / tl) * w, nz = nA.getZ(i) * (1 - w), nl = Math.hypot(nx, ny, nz) || 1;
      nA.setXYZ(i, nx / nl, ny / nl, nz / nl);
    }
  }
  if (!s.tame) furShadowLod(mesh, furFrom);
  const Bn = R.by, h = B.spine[0];
  mesh.userData.barkH = 1.6; u.uFace.value = s.neck[s.neck.length - 1][0] - 0.06;
  if (s.healthy) { u.uFace.value = -1e3; u.uVein.value = 0; }
  if (plated) u.uFace.value = -1e3;   // the bark is the plates; none is painted into the coat
  if (s.tame) { u.uFace.value = -1e3; u.uVein.value = 0; u.uSleek.value = 1; mat.roughness = 0.6; mat.envMap = envMap(); mat.envMapIntensity = 0.1; mesh.userData.seat = seat; }   // a groomed coat has a sheen
  const phase = [PI / 2, PI * 1.5, 0, PI]; // a walk: left hind, left fore, right hind, right fore
  const top = Math.max(s.ears.at[1] + s.ears.h, s.trunk.reduce((m, st) => Math.max(m, st[1] + st[3]), 0));
  return {
    mesh, u, height: top, radius: (s.skull[s.skull.length - 1][0] - s.trunk[0][0]) * 0.34, head: Bn.head, kind: 'quad',
    pose(p: Pose) {
      const gallop = c01((p.pace - 0.55) * 3), trot = c01((p.pace - 0.18) * 5), amp = Math.min(1.25, p.pace * 1.6), g = p.gait;
      let pitch = 0, headP = 0, headY = 0, jaw = 0, crouch = 0, roll = 0, lungeZ = 0, rear = 0, ears = 0;
      const k = p.dur > 0 ? c01(p.t / p.dur) : c01(p.t * 2);
      const breathe = S(p.time * 1.8);
      if (p.state === 'windup') {
        ears = -0.7;
        if (p.atk === 'slam') rear = ease(k) * 0.75;
        else if (p.atk === 'charge') { crouch = 0.16 * ease(k * 2); headP = 0.5 * ease(k * 2); }
        else { crouch = 0.26 * ease(k * 1.5); headP = 0.16; jaw = 0.3 * k; lungeZ = -0.14 * ease(k); }
      } else if (p.state === 'attack') {
        ears = -0.7;
        if (p.atk === 'slam') { rear = 0.75 * (1 - ease(k * 3)); crouch = 0.2 * S(Math.min(1, k * 3) * PI); }
        else if (p.atk === 'charge') headP = 0.45;
        else { lungeZ = 0.32 * S(Math.min(1, k * 1.6) * PI); jaw = 0.75; headP = -0.25; pitch = -0.12; }
      } else if (p.state === 'recover') { jaw = 0.2 * (1 - k); headP = 0.22 * (1 - k); crouch = 0.08 * (1 - k); ears = -0.4 * (1 - k); }
      else if (p.state === 'stagger') { const q = S(k * PI); pitch = -0.26 * q; headP = -0.45 * q; roll = 0.2 * q; crouch = 0.12 * q; ears = -0.8 * q; }
      else if (p.state === 'alert') { headP = -0.16 * ease(k * 3); ears = 0.25; }
      else if (p.state === 'idle' || p.state === 'wander') {
        // the head rides low, lifts to look round, and now and then goes down to the ground scent
        const scent = sm(S(p.time * 0.23 + 4.0), 0.72, 0.95) * (1 - trot);
        headP = s.headLow + S(p.time * 0.6) * 0.1 + scent * 0.75; headY = S(p.time * 0.37) * 0.4 * (1 - scent) * (1 - trot);
      } else if (p.aggro && !s.tame) {
        // hostile and not yet striking: the head comes down level with the back, the jaw parts, the body sinks a little
        ears = -0.35; headP = s.headLow + 0.3 * (1 - gallop * 0.6); jaw = 0.1 + 0.05 * S(p.time * 2.3); crouch = 0.06 * (1 - trot);
      }
      if (p.state === 'dying' && !p.dying && s.amberAntlers) {
        const bow = ease(p.t/1.4) * (1-ease((p.t-2.2)/1.33));
        headP = 0.83*bow - 0.09; crouch=0.14*bow; pitch=0.18*bow;
        ears = -0.41*bow; headY=0.18*Math.sin(p.t*1.4);
      }
      if (p.dying > 0) { const d = ease(p.dying * 1.6); roll = d * 1.38; crouch = d * 0.5; headP = d * 0.6; jaw = 0.4 * d; ears = -0.6 * d; }
      const bounce = (gallop * S(g * 2) * 0.05 + (1 - gallop) * Math.abs(S(g + PI / 4)) * 0.014) * amp * h;
      Bn.root.position.set(S(p.time * 0.43) * 0.006 * (1 - trot), h - crouch * h + bounce, lungeZ);
      const lope = gallop * S(g * 2 + 1) * 0.08 * amp;
      Bn.root.rotation.set(pitch - rear + lope, 0, roll + S(g) * 0.025 * amp * (1 - gallop));
      Bn.spine.rotation.x = gallop * S(g * 2) * 0.12 * amp;
      const br = 1 + breathe * 0.012; Bn.spine.scale.set(br, br, 1);
      Bn.chest.rotation.set(-gallop * S(g * 2) * 0.14 * amp + rear * 0.2, S(g) * 0.06 * amp * (1 - gallop), 0);
      Bn.hips.rotation.set(gallop * S(g * 2 + 0.6) * 0.16 * amp, -S(g) * 0.07 * amp * (1 - gallop), 0);
      // the head stays level while the body lopes under it
      Bn.neck.rotation.set(headP * 0.65 + rear * 0.5 - lope * 0.8 - gallop * S(g * 2) * 0.06 * amp, headY * 0.45, 0);
      Bn.head.rotation.set(headP * 0.45 - lope * 0.3 + (p.aggro ? 0 : S(p.time * 0.9) * 0.04), headY * 0.55, 0);
      Bn.jaw.rotation.x = jaw + (p.aggro && gallop > 0.5 ? 0.12 + 0.06 * S(g * 2) : 0);
      const flick = (o: number): number => Math.max(0, S(p.time * 0.9 + o) - 0.94) * 9;
      Bn.earl.rotation.set(ears + flick(0.4), 0, ears * 0.35 - flick(0.4) * 0.5); Bn.earr.rotation.set(ears + flick(2.9), 0, -ears * 0.35 + flick(2.9) * 0.5);
      const wag = S(p.time * 2.2 + g) * (0.1 + 0.12 * trot);
      Bn.tail.rotation.set(-0.12 + (gallop * 0.75 + (p.aggro ? 0.3 : 0)) * s.tailUp + S(p.time * 1.3) * 0.05, wag, 0);
      Bn.tail2.rotation.set(0.1 - gallop * 0.2 * s.tailUp, wag * 0.8, 0); Bn.tail3.rotation.set(0.12, wag * 0.7, 0);
      for (let i = 0; i < 4; i++) {
        const n = legs[i][0], rearL = i > 1;
        // walk in four beats, trot in diagonal pairs, gallop fore then hind
        const ph = g + (gallop > 0.5 ? (rearL ? PI * 0.9 : 0) + (i % 2) * 0.5 : phase[i] - (rearL ? (PI / 2) * trot : 0));
        const sw = S(ph), lift = Math.max(0, C(ph));
        const stride = (0.5 + gallop * 0.45) * amp;
        let up = -sw * stride, lo = lift * (0.85 + gallop * 0.55) * amp, ft = -lift * 0.55 * amp;
        if (rearL) lo = -lo * 0.9;
        if (rear > 0 && !rearL) { up = -1.3 * rear + S(p.time * 14 + i) * 0.1 * rear; lo = 1.1 * rear; }
        if (p.state === 'windup' && p.atk === 'charge' && i === 0) { const paw = S(p.t * 13); up = -0.5 + paw * 0.35; lo = 0.8 - paw * 0.4; }
        if (p.state === 'attack' && p.atk !== 'slam' && p.atk !== 'charge' && !rearL) up = -0.9 * S(Math.min(1, k * 1.6) * PI);
        const cr = crouch * 1.6;
        if (p.dying > 0) { const d = ease(p.dying * 1.6); up = up * (1 - d) + (rearL ? 0.5 : -0.5) * d; lo = lo * (1 - d) + (rearL ? -0.9 : 0.9) * d; }
        Bn[n + '0'].rotation.x = up + (rearL ? cr * 0.5 : -cr * 0.5) + (rearL ? -rear * 0.2 : 0);
        Bn[n + '1'].rotation.x = (rearL ? -1 : 1) * (Math.abs(lo) + cr);
        Bn[n + '2'].rotation.x = ft + (rearL ? cr * 0.6 : -cr * 0.6);
      }
    },
  };
}
