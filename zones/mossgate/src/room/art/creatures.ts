// The folk who live in the mist: one rigged model family per body shape, with
// colour and trim variants for each kind, its rare and its named elites.
// Every pose is procedural: a walk cycle, a breathing idle, and for each attack
// a wound-up pose and a struck pose that the timing of the fight blends between.
import * as THREE from 'three';
import { ENEMIES } from '../data/roster.ts';
import type { EliteId, EnemyId } from '../data/roster.ts';
import type { EnemyState } from '../../cuts/types.ts';
import { toon } from '../render/toon.ts';
import { Geo } from './geo.ts';
import type { PartOpts, Placement } from './geo.ts';
import { Rig } from './rig.ts';
import type { BoneDef } from './rig.ts';

export interface Variant { kind: EnemyId; rare: boolean; elite: EliteId | null }

export interface CreatureAnim {
  time: number;
  seed: number;
  /** planar speed m/s and the walk-cycle angle (advanced by Creature.update) */
  speed: number;
  phase: number;
  state: EnemyState;
  stateT: number;
  /** attack animation name, '' when none */
  anim: string;
  /** 0 none, 1 windup, 2 active, 3 recover; and 0..1 through it */
  stage: 0 | 1 | 2 | 3;
  t: number;
  /** seconds since the last hit, and its direction in body space (forward, left) */
  hit: number;
  hitF: number;
  hitS: number;
  /** seconds dead, −1 while alive */
  dead: number;
  exposed: boolean;
  /** a stone warden that has not woken */
  dormant: boolean;
  aggro: boolean;
  /** out: vertical squash/stretch for the whole body (1 = none) */
  squash: number;
  /** rule-side values a pose is drawn against (game/combat/animhooks.ts): 0..1 through the windup of a leap; 1 as a
   *  spent window opens, falling to 0 as it shuts; 1 while this one is next to strike and winding up, 0.5 while due */
  lunge?: number; spent?: number; next?: number;
  /** 0 to 1 over the last half second of a spent window: the head comes up before the body does */
  rise?: number;
}

export interface Family {
  bones: BoneDef[];
  /** walk-cycle radians per metre travelled */
  stride: number;
  outline?: number;
  rim?: number;
  double?: boolean;
  /** what the hide is painted as, close to (render/toon.ts) */
  hide?: 'fur' | 'stone' | 'skin' | 'wash';
  /** hovers: bob the whole body */
  floats?: number;
  build(g: Geo, v: Variant): void;
  /** w: wound up 0..1, s: struck 0..1 */
  pose(rig: Rig, a: CreatureAnim, w: number, s: number): void;
}

// ---------------------------------------------------------------- helpers
export const TAU = Math.PI * 2;
export const ease = (t: number): number => t * t * (3 - 2 * t);
export const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);
export const bone = (name: string, parent: number, x: number, y: number, z: number): BoneDef => ({ name, parent, at: [x, y, z] });
export const shadeHex = (hex: number, k: number): number => {
  const r = Math.min(255, ((hex >> 16) & 255) * k), g = Math.min(255, ((hex >> 8) & 255) * k), b = Math.min(255, (hex & 255) * k);
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
};
/** Seconds of spin for an attack that turns the body all the way round. */
export const turns = (a: CreatureAnim, n: number): number => (a.stage === 2 ? a.t * TAU * n : 0);

/** A pair of bead eyes with a catch-light, mirrored across x. */
export function eyes(g: Geo, x: number, y: number, z: number, r: number, b: number, color = 0x1c1a14, glow = 0): void {
  for (const s of [1, -1]) {
    g.ico(r, 1, [x * s, y, z], { color, bone: b, glow: glow || undefined });
    if (!glow) g.ico(r * 0.34, 0, [x * s - r * 0.25, y + r * 0.4, z + r * 0.72], { color: 0xffffff, bone: b, glow: 0.6 });
  }
}
/** Cones standing out of a ball along its normals (burs, thorns, quills). */
export function spikes(g: Geo, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, n: number, len: number, r: number, o: PartOpts, keep: (nx: number, ny: number, nz: number) => boolean, seed = 1): void {
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n, rad = Math.sqrt(1 - y * y), th = i * 2.399963 + seed;
    const nx = Math.cos(th) * rad, ny = y, nz = Math.sin(th) * rad;
    if (!keep(nx, ny, nz)) continue;
    const l = len * (0.75 + ((i * 7919) % 13) / 26);
    const ax = cx + nx * rx * 0.92, ay = cy + ny * ry * 0.92, az = cz + nz * rz * 0.92;
    g.limb(ax, ay, az, ax + nx * l, ay + ny * l + l * 0.15, az + nz * l - l * 0.2, r, r * 0.08, 4, o);
  }
}
/** A flat plate cut from an outline in the ground plane ([x, z] points), `thick` deep. Mirror with sx = −1. */
export function plate(g: Geo, pts: [number, number][], thick: number, at: Placement, o: PartOpts): void {
  const sh = new THREE.Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
  sh.closePath();
  const geo = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, thick / 2, 0);
  const [x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1] = at;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz));
  g.add(geo, { flat: true, ...o }, m);
}
/** Four-legged gait. legs = [FL, FR, BL, BR]. run 0 = trot, 1 = bound. */
export function gait(rig: Rig, legs: number[], ph: number, amp: number, run: number): void {
  const a = Math.sin(ph), b = Math.sin(ph + Math.PI);
  // A leading forefoot lands before its partner; the hind pair follows through in sequence.
  const fl = a, fr = b + (Math.sin(ph - 0.54) - b) * run;
  const bl = b + (Math.sin(ph + 2.25) - b) * run, br = a + (Math.sin(ph + 1.74) - a) * run;
  rig.r(legs[0], -fl * amp); rig.r(legs[1], -fr * amp); rig.r(legs[2], -bl * amp); rig.r(legs[3], -br * amp);
}

// ---------------------------------------------------------------- registry
export const FAMILIES: Record<string, Family> = {};
/** Model size relative to the family's base kind. */
const KIND_SIZE: Partial<Record<EnemyId, number>> = { gloomling: 0.95, hushling: 1.2, mudlurk: 1.12 };
const geoCache = new Map<string, THREE.BufferGeometry>();

export class Creature {
  readonly group = new THREE.Group();
  readonly rig: Rig;
  readonly anim: CreatureAnim;
  readonly family: Family;
  readonly familyName: string;
  /** model size multiplier for this kind (before rare/elite scale) */
  readonly size: number;

  readonly v: Variant;
  constructor(v: Variant, seed = 1) { this.v = v;
    this.familyName = ENEMIES[v.kind].shape;
    const fam = (this.family = FAMILIES[this.familyName]);
    const key = `${v.kind}|${v.rare ? 1 : 0}|${v.elite ?? ''}`;
    let geo = geoCache.get(key);
    if (!geo) {
      const g = new Geo();
      fam.build(g, v);
      geo = g.build({ smooth: true });
      geoCache.set(key, geo);
    }
    this.rig = new Rig(fam.bones, geo, { outline: fam.outline ?? 0.016, mat: toon({ vertexColors: true, rim: fam.rim ?? 0.4, side: fam.double ? THREE.DoubleSide : THREE.FrontSide, hide: fam.hide ? ({ fur: 1, stone: 2, skin: 3, wash: 4 } as const)[fam.hide] : undefined }) });
    this.size = KIND_SIZE[v.kind] ?? 1;
    this.group.add(this.rig.root);
    this.anim = { time: seed * 7.3, seed, speed: 0, phase: seed * 3.1, state: 'idle', stateT: 0, anim: '', stage: 0, t: 0, hit: 9, hitF: 0, hitS: 0, dead: -1, exposed: false, dormant: false, aggro: false, squash: 1 };
  }

  /** Pose from `anim` and put it on the bones. */
  update(dt: number): void {
    const a = this.anim, rig = this.rig, fam = this.family;
    a.time += dt;
    a.phase += a.speed * dt * fam.stride;
    a.squash = 1;
    rig.clear();
    const w = a.stage === 1 ? 1 - (1 - a.t) * (1 - a.t) : a.stage === 2 ? Math.max(0, 1 - a.t * 5) : 0;
    const s = a.stage === 2 ? Math.min(1, a.t * 5) : a.stage === 3 ? 1 - ease(a.t) : 0;
    fam.pose(rig, a, w, s);
    // the tell: a tremble that grows as the blow winds up
    if (w > 0) rig.r(0, 0, 0, Math.sin(a.time * 46) * 0.035 * w * w);
    // flinch away from a hit
    const f = Math.max(0, 1 - a.hit / 0.24);
    if (f > 0) { rig.r(0, a.hitF * 0.45 * f, 0, -a.hitS * 0.45 * f); rig.p(0, a.hitS * 0.06 * f, 0, a.hitF * 0.1 * f); a.squash *= 1 - 0.2 * f * f; }
    if ((a.spent ?? 0) > 0) { /* a spent creature has its own pose (the family draws it), not the borrowed slump */ }
    else if (a.state === 'stagger') { rig.r(0, -0.28, 0, Math.sin(a.time * 15) * 0.14); a.squash *= 0.93; }
    else if (a.exposed) rig.r(0, Math.sin(a.time * 5.5) * 0.16, 0, Math.cos(a.time * 5.5) * 0.16);
    else if (a.state === 'alert') { const u = Math.sin(clamp01(a.stateT / 0.42) * Math.PI); rig.p(0, 0, 0.16 * u, 0); a.squash *= 1 + 0.14 * u; }
    if (a.dead >= 0) { const d = clamp01(a.dead / 0.3); rig.r(0, -0.9 * ease(d)); a.squash *= 1 + 0.3 * Math.sin(d * Math.PI) - 0.35 * d; }
    if (fam.floats && a.dead < 0 && !a.dormant) rig.p(0, 0, Math.sin(a.time * 2.3 + a.seed) * fam.floats, 0);
    rig.apply(dt, a.stage === 2 ? 30 : 17);
    const q = Math.max(0.3, a.squash), xz = 1 / Math.sqrt(q);
    rig.root.scale.set(xz, q, xz);
  }

  dispose(): void { this.rig.dispose(); this.group.removeFromParent(); }
}
