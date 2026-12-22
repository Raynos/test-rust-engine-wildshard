// Four-legged beasts on one rig: the Dust Jackal, the Horned Strider and the camel.
// Legs are three-segment IK limbs planted in ground space; everything else is posed from a small
// set of damped channels, so every action blends into the next without a pop.

import * as THREE from 'three';
import { setPad } from './pads.ts';
import type { CreatureAction } from '../../../cuts/types.ts';
import { Beast, Limb, R, RigDef, bump, clamp, damp, ease, hash, lerp, mixc, ramp, sat, shadec, sstep, stepCycle } from './beastKit.ts';
import type { Geo, BeastModel, Ring, Skin, V3 } from './beastKit.ts';

// ---- bones ----
export const QB = {
  root: 0, body: 1, chest: 2, hips: 3, neck1: 4, neck2: 5, neck3: 6, head: 7, jaw: 8, tail1: 9, tail2: 10, tail3: 11,
  flU: 12, flL: 13, flF: 14, frU: 15, frL: 16, frF: 17, hlU: 18, hlL: 19, hlF: 20, hrU: 21, hrL: 22, hrF: 23,
  earL: 24, earR: 25, bagL: 26, bagR: 27,
} as const;

export interface LegSpec {
  hip: V3; knee: V3; ankle: V3; toe: V3;
  /** Radii at hip, knee, ankle, toe. */
  r: [number, number, number, number];
}

export interface QuadSpec {
  body: V3; chest: V3; hips: V3;
  neck: [V3, V3, V3]; head: V3; jaw: V3; muzzle: V3;
  tail: [V3, V3, V3, V3];
  ears: [V3, V3];
  front: LegSpec; hind: LegSpec;
  walk: number; run: number;
  strideWalk: number; strideRun: number;
  dutyWalk: number; dutyRun: number;
  lift: number;
  /** Leg phase offsets FL, FR, HL, HR at a walk and at a run. */
  offWalk: [number, number, number, number];
  offRun: [number, number, number, number];
  bobWalk: number; bobRun: number; rockRun: number;
  /** Height of the spine above the ground when lying on its side. */
  lieH: number;
  /** How far the body drops when couched (sit). */
  sitDrop: number;
  /** Where saddlebags hang from (right side; mirrored). */
  bagPivot?: V3;
  kind: 'hound' | 'charger' | 'camel';
}

export function quadRig(S: QuadSpec): RigDef {
  const g = new RigDef();
  g.bone('root', -1, [0, 0, 0]);
  g.bone('body', QB.root, S.body);
  g.bone('chest', QB.body, S.chest);
  g.bone('hips', QB.body, S.hips);
  g.bone('neck1', QB.chest, S.neck[0]);
  g.bone('neck2', QB.neck1, S.neck[1]);
  g.bone('neck3', QB.neck2, S.neck[2]);
  g.bone('head', QB.neck3, S.head);
  g.bone('jaw', QB.head, S.jaw);
  g.bone('tail1', QB.hips, S.tail[0]);
  g.bone('tail2', QB.tail1, S.tail[1]);
  g.bone('tail3', QB.tail2, S.tail[2]);
  const mir = (p: V3): V3 => [-p[0], p[1], p[2]];
  // left = -x
  g.bone('flU', QB.chest, mir(S.front.hip)); g.bone('flL', QB.flU, mir(S.front.knee)); g.bone('flF', QB.flL, mir(S.front.ankle));
  g.bone('frU', QB.chest, S.front.hip); g.bone('frL', QB.frU, S.front.knee); g.bone('frF', QB.frL, S.front.ankle);
  g.bone('hlU', QB.hips, mir(S.hind.hip)); g.bone('hlL', QB.hlU, mir(S.hind.knee)); g.bone('hlF', QB.hlL, mir(S.hind.ankle));
  g.bone('hrU', QB.hips, S.hind.hip); g.bone('hrL', QB.hrU, S.hind.knee); g.bone('hrF', QB.hrL, S.hind.ankle);
  g.bone('earL', QB.head, mir(S.ears[0])); g.bone('earR', QB.head, S.ears[0]);
  const bp = S.bagPivot ?? [0.3, S.body[1], S.body[2]];
  g.bone('bagL', QB.body, mir(bp)); g.bone('bagR', QB.body, bp);
  return g;
}

/** Skin weights along the spine by z. */
export function spineSkin(S: QuadSpec, z: number): Skin {
  if (z > S.body[2]) return [QB.body, QB.hips, sat((z - S.body[2]) / (S.hips[2] - S.body[2])) * 0.9];
  return [QB.body, QB.chest, sat((S.body[2] - z) / (S.body[2] - S.chest[2])) * 0.9];
}

/** One leg as a single tube from the hip to the toe, with knobby joints. */
export function quadLeg(g: Geo, L: LegSpec, sx: number, parent: number, b: [number, number, number], col: number, low: number, o: { radial?: number; knob?: number; footCol?: number; footR?: number; bands?: boolean; separatePad?: boolean } = {}) {
  const m = (p: V3): V3 => [p[0] * sx, p[1], p[2]];
  const mid = (a: V3, c: V3, k: number): V3 => [lerp(a[0], c[0], k) * sx, lerp(a[1], c[1], k), lerp(a[2], c[2], k)];
  const kn = o.knob ?? 1.18;
  const cAt = (k: number) => mixc(col, low, sstep(0.25, 0.9, k));
  const rings: Ring[] = [
    R(mid(L.hip, L.knee, -0.25), L.r[0] * 0.9, L.r[0] * 1.15, col, parent),
    R(m(L.hip), L.r[0], L.r[0] * 1.3, col, [parent, b[0], 0.5]),
    R(mid(L.hip, L.knee, 0.5), lerp(L.r[0], L.r[1], 0.6), lerp(L.r[0], L.r[1], 0.55) * 1.2, cAt(0.2), b[0]),
    R(m(L.knee), L.r[1] * kn, L.r[1] * kn, cAt(0.4), [b[0], b[1], 0.5]),
    R(mid(L.knee, L.ankle, 0.35), L.r[1] * 0.92, L.r[1] * 1.0, cAt(0.5), b[1]),
    R(mid(L.knee, L.ankle, 0.8), lerp(L.r[1], L.r[2], 0.85), lerp(L.r[1], L.r[2], 0.85), cAt(0.65), b[1]),
    R(m(L.ankle), L.r[2] * kn, L.r[2] * kn, cAt(0.75), [b[1], b[2], 0.5]),
    R(mid(L.ankle, L.toe, 0.5), L.r[2] * 0.85, L.r[2] * 0.85, cAt(0.9), b[2]),
    R(mid(L.ankle, L.toe, 0.86), L.r[2] * 0.95, L.r[2] * 0.95, low, b[2]),
  ];
  g.tube(rings, {
    radial: o.radial ?? 8, cap0: 0.3, cap1: 0.2, side: [1, 0, 0],
    shade: o.bands ? (ring) => (ring >= 4 && ring % 2 === 0 ? 1.5 : 1) : undefined,
  });
  if(o.separatePad)return;
  // foot / hoof / pad
  const fr = o.footR ?? L.r[3];
  g.tube([
    R([L.toe[0] * sx, L.toe[1] + fr * 1.1, L.toe[2] + fr * 0.2], fr * 0.75, fr * 0.8, low, b[2]),
    R([L.toe[0] * sx, L.toe[1] + fr * 0.5, L.toe[2] - fr * 0.15], fr * 1.0, fr * 1.25, o.footCol ?? shadec(low, 0.6), b[2]),
    R([L.toe[0] * sx, L.toe[1] + 0.005, L.toe[2] - fr * 0.25], fr * 0.95, fr * 1.3, o.footCol ?? shadec(low, 0.5), b[2]),
  ], { radial: 7, cap0: 0.2, cap1: 0.1 });
}

// ---- channels ----
const N_CH = 30;
const C = { y: 0, z: 1, pitch: 2, roll: 3, yaw: 4, chest: 5, hips: 6, neck: 7, head: 8, headYaw: 9, headRoll: 10, jaw: 11, tail: 12, tailYaw: 13, ear: 14, side: 15, plant: 16, splay: 17, flY: 18, flZ: 19, frY: 20, frZ: 21, hlY: 22, hlZ: 23, hrY: 24, hrZ: 25, x: 26, neckYaw: 27, sit: 28, stiff: 29 } as const;

const _t = new THREE.Vector3();
const _a = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _fd = new THREE.Vector3();
const _st = { f: 0, y: 0 };
const _mp = new THREE.Matrix4();

export class Quad extends Beast {
  readonly spec: QuadSpec;
  private legs: Limb[];
  private toeRest: THREE.Vector3[];
  private parents: THREE.Bone[];
  private ch = new Float32Array(N_CH);
  private tc = new Float32Array(N_CH);
  private first = true;
  private gallop = 0;
  private headYawS = 0;
  private bagS = 0;
  private bagV = 0;
  private lastBob = 0;
  /** Which side it falls on. */
  protected fallDir: number;

  constructor(model: BeastModel, spec: QuadSpec, scale = 1, seed = 1) {
    super(model, scale, seed);
    this.spec = spec;
    const b = this.bones, S = spec;
    const mir = (p: V3): V3 => [-p[0], p[1], p[2]];
    this.legs = [
      new Limb(b[QB.flU], b[QB.flL], b[QB.flF], mir(S.front.hip), mir(S.front.knee), mir(S.front.ankle), mir(S.front.toe)),
      new Limb(b[QB.frU], b[QB.frL], b[QB.frF], S.front.hip, S.front.knee, S.front.ankle, S.front.toe),
      new Limb(b[QB.hlU], b[QB.hlL], b[QB.hlF], mir(S.hind.hip), mir(S.hind.knee), mir(S.hind.ankle), mir(S.hind.toe)),
      new Limb(b[QB.hrU], b[QB.hrL], b[QB.hrF], S.hind.hip, S.hind.knee, S.hind.ankle, S.hind.toe),
    ];
    this.toeRest = [
      new THREE.Vector3(...mir(S.front.toe)), new THREE.Vector3(...S.front.toe),
      new THREE.Vector3(...mir(S.hind.toe)), new THREE.Vector3(...S.hind.toe),
    ];
    this.parents = [b[QB.chest], b[QB.chest], b[QB.hips], b[QB.hips]];
    this.fallDir = hash(seed * 3.1) < 0.5 ? -1 : 1;
    this.sinkDepth = spec.lieH * 1.6;
    this.phase = hash(seed) * 4;
  }

  /** Target channel values for the current action. */
  private targets(a: CreatureAction, t: number) {
    const c = this.tc, S = this.spec, T = this.t;
    c.fill(0);
    c[C.plant] = 1;
    const H = S.body[1];
    const hound = S.kind === 'hound', charger = S.kind === 'charger', camel = S.kind === 'camel';
    const p = this.pose;
    const moving = sstep(0.1, 1.0, this.spd);
    // --- living idle ---
    const br = Math.sin(T * 1.7);
    c[C.y] = br * 0.006 * H;
    c[C.head] = Math.sin(T * 0.63 + 1) * 0.04 * (1 - moving);
    c[C.tailYaw] = Math.sin(T * (hound ? 2.6 : 1.3)) * (hound ? 0.25 : 0.18) + Math.sin(T * 0.7) * 0.12;
    c[C.ear] = Math.max(0, Math.sin(T * 0.9 + this.seed)) > 0.96 ? 1 : 0;
    c[C.x] = Math.sin(T * 0.45 + this.seed) * 0.012 * H * (1 - moving);
    const lookIdle = Math.sin(T * 0.31 + this.seed * 2) * Math.sin(T * 0.13) * 0.5 * (1 - moving);
    c[C.headYaw] = lookIdle;
    switch (a) {
      case 'alert':
        c[C.neck] = 0.22; c[C.head] = -0.12; c[C.ear] = 1; c[C.y] += 0.02 * H; c[C.tail] = 0.3; c[C.stiff] = 1;
        break;
      case 'taunt':
        if (hound) {
          // howl: sits back on its haunches, throat to the sky
          const k = bump(t, 0.02, 0.3, 1.0);
          c[C.pitch] = 0.28 * k; c[C.hips] = -0.3 * k; c[C.y] = -0.07 * H * k; c[C.neck] = 0.75 * k; c[C.head] = 0.55 * k;
          c[C.jaw] = bump(t, 0.2, 0.45, 0.92) * (0.75 + 0.2 * Math.sin(T * 30)); c[C.tail] = 0.5 * k; c[C.ear] = -1;
          c[C.hlZ] = c[C.hrZ] = -0.1 * H * k;
        } else {
          // paw the sand, toss the head
          const paw = bump(t, 0.0, 0.3, 0.75);
          c[C.flY] = Math.max(0, Math.sin(t * Math.PI * 5)) * 0.22 * H * paw;
          c[C.flZ] = Math.cos(t * Math.PI * 5) * 0.16 * H * paw;
          c[C.neck] = -0.45 * paw + 0.5 * bump(t, 0.65, 0.8, 1.0); c[C.head] = -0.3 * paw + 0.5 * bump(t, 0.68, 0.84, 1.0);
          c[C.jaw] = bump(t, 0.7, 0.82, 1.0); c[C.tail] = 0.8;
        }
        break;
      case 'windup':
        if (hound) {
          const k = ease(sat(t * 2.2));
          c[C.y] = -0.2 * H * k; c[C.pitch] = -0.16 * k; c[C.hips] = -0.22 * k; c[C.neck] = -0.3 * k; c[C.head] = 0.28 * k;
          c[C.z] = 0.1 * H * k; c[C.roll] = Math.sin(T * 26) * 0.035 * k; c[C.tail] = 0.6; c[C.ear] = -1; c[C.jaw] = 0.35 * k;
          c[C.tailYaw] = Math.sin(T * 18) * 0.3;
        } else {
          // head down, horns level, one hoof scraping
          const k = ease(sat(t * 2.5));
          c[C.neck] = -0.62 * k; c[C.head] = -0.5 * k; c[C.y] = -0.06 * H * k; c[C.z] = 0.12 * H * k; c[C.pitch] = -0.08 * k;
          c[C.frY] = Math.max(0, Math.sin(t * Math.PI * 6)) * 0.2 * H; c[C.frZ] = Math.cos(t * Math.PI * 6) * 0.15 * H;
          c[C.tail] = 0.9; c[C.roll] = Math.sin(T * 22) * 0.012;
        }
        break;
      case 'charge':
        c[C.neck] = -0.58; c[C.head] = -0.42; c[C.pitch] = -0.07; c[C.tail] = 1; c[C.stiff] = 1;
        break;
      case 'attack':
      case 'attack2':
      case 'attack3':
        if (hound) {
          const k = bump(t, 0.15, 0.4, 0.8);
          c[C.z] = -0.22 * H * k; c[C.neck] = -0.2 * k; c[C.head] = 0.2 * k; c[C.jaw] = bump(t, 0.0, 0.25, 0.42) * 0.9; c[C.y] = -0.05 * H * k;
        } else {
          // toss: horns hook upward from below
          const up = ramp(t, 0.18, 0.42), dn = ramp(t, 0.6, 1.0);
          const k = up - dn;
          c[C.neck] = lerp(-0.7, 0.55, up) * (1 - dn); c[C.head] = lerp(-0.6, 0.5, up) * (1 - dn);
          c[C.pitch] = 0.14 * k; c[C.flY] = c[C.frY] = 0.18 * H * bump(t, 0.25, 0.45, 0.75); c[C.y] = 0.03 * H * k; c[C.z] = -0.1 * H * k;
        }
        break;
      case 'leap': {
        if (camel) {
          const k = sstep(0, 0.25, t) * (1 - sstep(0.75, 1, t));
          c[C.plant] = 1 - k; c[C.flY] = c[C.frY] = 0.3 * H * k; c[C.flZ] = c[C.frZ] = -0.2 * H * k;
          c[C.hlY] = c[C.hrY] = 0.2 * H * k; c[C.hlZ] = c[C.hrZ] = 0.25 * H * k; c[C.pitch] = lerp(0.12, -0.14, t) * k; c[C.neck] = -0.2 * k;
        } else {
          const k = sstep(0, 0.18, t) * (1 - sstep(0.85, 1, t));
          c[C.plant] = 1 - k; c[C.y] = 0.42 * H * Math.sin(Math.PI * sat(t)) * k;
          c[C.pitch] = lerp(0.3, -0.32, ease(t)) * k;
          c[C.flY] = c[C.frY] = 0.3 * H * k; c[C.flZ] = c[C.frZ] = -0.5 * H * k * (1 - 0.6 * t);
          c[C.hlY] = c[C.hrY] = 0.12 * H * k; c[C.hlZ] = c[C.hrZ] = 0.5 * H * k;
          c[C.jaw] = 0.9 * k; c[C.neck] = 0.1; c[C.head] = 0.15; c[C.tail] = 0.7; c[C.ear] = -1;
        }
        break;
      }
      case 'hit': {
        const k = 1 - ease(t);
        c[C.z] = 0.12 * H * k; c[C.pitch] = 0.1 * k; c[C.neck] = 0.25 * k; c[C.head] = 0.3 * k; c[C.headRoll] = 0.3 * k * this.fallDir;
        c[C.y] = -0.05 * H * k; c[C.jaw] = 0.5 * k; c[C.roll] = 0.08 * k * this.fallDir;
        break;
      }
      case 'stagger': {
        const k = 1 - sstep(0.7, 1, t);
        const w = Math.sin(t * Math.PI * 3);
        c[C.roll] = (0.16 * w + 0.1) * k * this.fallDir; c[C.y] = -0.14 * H * k; c[C.neck] = -0.5 * k; c[C.head] = -0.2 * k;
        c[C.headYaw] = 0.5 * w * k; c[C.splay] = 0.14 * H * k; c[C.x] = 0.1 * H * w * k; c[C.jaw] = 0.4 * k; c[C.tail] = -0.4 * k; c[C.pitch] = -0.08 * k;
        break;
      }
      case 'down': {
        const k = ease(sat(t * 3));
        c[C.side] = k; c[C.plant] = 1 - k; c[C.neck] = -0.3; c[C.head] = 0.2 + Math.sin(T * 5) * 0.08;
        const tw = Math.sin(T * 9) * 0.04 * H;
        c[C.flZ] = tw; c[C.frZ] = -tw; c[C.hlZ] = -tw; c[C.hrZ] = tw; c[C.jaw] = 0.3;
        break;
      }
      case 'getup': {
        const k = 1 - ease(sat(t * 1.6));
        c[C.side] = k; c[C.plant] = 1 - k; c[C.y] = -0.2 * H * bump(t, 0.3, 0.6, 1.0); c[C.neck] = 0.2 * bump(t, 0.3, 0.7, 1); c[C.pitch] = -0.15 * bump(t, 0.4, 0.65, 0.95);
        break;
      }
      case 'die': {
        // front legs buckle, then it rolls onto its side and is still
        const buckle = bump(t, 0.0, 0.3, 0.7);
        const k = ramp(t, 0.3, 0.85);
        c[C.pitch] = -0.3 * buckle; c[C.y] = -0.22 * H * buckle; c[C.side] = k; c[C.plant] = 1 - k;
        c[C.neck] = lerp(0.3 * buckle, -0.45, k); c[C.head] = lerp(0.4 * buckle, 0.25, k); c[C.jaw] = 0.45; c[C.tail] = -0.5;
        c[C.flZ] = c[C.frZ] = 0.1 * H * k; c[C.hlZ] = c[C.hrZ] = 0.06 * H * k;
        break;
      }
      case 'sit': {
        // couch: knees first, then the haunches fold
        const f = ramp(t, 0.0, 0.55), r = ramp(t, 0.35, 1.0);
        c[C.sit] = 0.5 * (f + r);
        c[C.pitch] = -0.3 * (f - r); c[C.neck] = 0.12 * r; c[C.head] = -0.05;
        break;
      }
      case 'work': {
        // graze: muzzle to the sand, a look around now and then
        const up = bump(t, 0.72, 0.84, 1.0);
        const k = 1 - up;
        c[C.neck] = (camel ? -1.25 : -0.8) * k + 0.1 * up; c[C.head] = (camel ? 0.35 : -0.3) * k; c[C.jaw] = (0.25 + 0.25 * Math.sin(T * 9)) * k + 0.1;
        c[C.headYaw] = Math.sin(T * 0.8) * 0.2 * k + up * 0.6 * this.fallDir; c[C.neckYaw] = Math.sin(T * 0.37) * 0.2 * k;
        break;
      }
      default:
        break;
    }
    if(hound && p.beat==='pack_answer' && p.dead<0){
      // Lift the muzzle to answer, then gather low for the first leap.
      const f=p.opening??0;
      const up=bump(f,.35,.56,.72),brace=sstep(.65,.91,f);
      c[C.pitch]+=.16*up-.14*brace;
      c[C.neck]+=.73*up-.29*brace;
      c[C.head]+=.42*up+.31*brace;
      c[C.jaw]=.84*up+.14*brace;
      c[C.y]+=H*(.041*up-.145*brace);
      c[C.ear]=1-2*brace;
      c[C.tail]+=.52*brace;
    }
    if (camel && a !== 'sit' && this.lastAct === 'getup' && this.prevAct === 'sit') {
      // rising from the couch: haunches first
      const f = 1 - ramp(t, 0.35, 1.0), r = 1 - ramp(t, 0.0, 0.6);
      c[C.side] = 0; c[C.plant] = 1; c[C.sit] = 0.5 * (f + r); c[C.pitch] = -0.3 * (f - r); c[C.y] = 0;
    }
    c[C.headYaw] += p.aimYaw * (a === 'die' || a === 'down' ? 0 : 1);
    c[C.head] += p.aimPitch * 0.5;
    if (camel && a === 'idle' && p.dead < 0) {
      const brace = p.brake ?? 0;
      c[C.neck] -= .43*brace;
      c[C.head] -= .14*brace;
      c[C.chest] -= .055*brace;
      c[C.y] -= .064*brace;
      c[C.z] -= .065*brace;
      c[C.headYaw] -= .36*(p.listening ?? 0);
    }
  }

  protected animate(dt: number): void {
    const p = this.pose, S = this.spec, b = this.bones, ch = this.ch, tc = this.tc;
    const H = S.body[1];
    this.targets(p.action, p.actionT);
    // damp channels toward their targets (snappy for attacks, softer for posture)
    const k = this.first ? 1 : 1 - Math.exp(-16 * dt);
    const kSlow = this.first ? 1 : 1 - Math.exp(-7 * dt);
    for (let i = 0; i < N_CH; i++) ch[i] += (tc[i] - ch[i]) * (i === C.side || i === C.sit || i === C.headYaw || i === C.plant ? kSlow : k);
    this.first = false;

    // ---- gait ----
    const dead = p.dead >= 0;
    const sp = dead ? 0 : this.spd;
    const mv = sstep(0.05, 0.6, sp);
    const steps = S.kind === 'camel' && !dead ? p.steps : undefined;
    const runK = steps?.run ?? sstep(S.walk * 1.2, S.run * 0.85, sp);
    this.gallop = damp(this.gallop, runK, 6, dt);
    const g = this.gallop;
    const L = lerp(S.strideWalk, S.strideRun, g);
    const duty = lerp(S.dutyWalk, S.dutyRun, g);
    if (steps) this.phase = steps.phase;
    else if (sp > 0.02) this.phase += (dt * sp * duty) / L;
    const ph = this.phase;
    const w2 = ph * Math.PI * 2;
    const bob = (Math.sin(w2 * 2) * S.bobWalk * (1 - g) + Math.sin(w2 + 0.6) * S.bobRun * g) * mv;
    const rock = Math.cos(w2 + 0.6) * S.rockRun * g * mv + Math.sin(w2 * 2 + 1) * 0.012 * (1 - g) * mv;
    const sway = Math.sin(w2) * 0.03 * H * (1 - g) * mv;

    // ---- body ----
    this.body.rotation.set(p.pitch, 0, p.bank, 'YXZ');
    const body = b[QB.body];
    const side = ch[C.side];
    const sit = ch[C.sit];
    const sitDrop = sit * S.sitDrop;
    body.position.x += ch[C.x] + sway;
    body.position.y += ch[C.y] + bob - sitDrop - side * (H - S.lieH);
    body.position.z += ch[C.z];
    if (steps) body.position.y -= mv * (.045 + .023*g);
    body.rotation.set(ch[C.pitch] + rock, ch[C.yaw], ch[C.roll] + side * 1.48 * this.fallDir + Math.sin(w2) * 0.025 * mv * (1 - g), 'YXZ');
    const flex = Math.sin(w2 + 2.2) * 0.16 * g * mv;
    b[QB.chest].rotation.x = ch[C.chest] + flex * 0.5;
    b[QB.hips].rotation.x = ch[C.hips] - flex;
    b[QB.hips].rotation.y = Math.sin(w2) * 0.07 * mv * (1 - g);
    b[QB.chest].rotation.y = -Math.sin(w2) * 0.05 * mv * (1 - g);
    // neck + head: counter the body's rock so the head stays level
    const nk = ch[C.neck] - rock * 0.6 + Math.sin(w2 * 2 + 0.8) * 0.05 * mv * (1 - g) + Math.sin(w2 + 1.2) * 0.1 * g * mv;
    this.headYawS = damp(this.headYawS, ch[C.headYaw], 9, dt);
    const hy = this.headYawS;
    b[QB.neck1].rotation.set(nk * 0.4, hy * 0.2 + ch[C.neckYaw], 0);
    b[QB.neck2].rotation.set(nk * 0.35, hy * 0.25, 0);
    b[QB.neck3].rotation.set(nk * 0.25, hy * 0.25, 0);
    b[QB.head].rotation.set(ch[C.head] - nk * 0.45 * (S.kind === 'camel' ? 1 : 0.4), hy * 0.3, ch[C.headRoll], 'YXZ');
    b[QB.jaw].rotation.x = -ch[C.jaw] * 0.7;
    const ear = ch[C.ear];
    b[QB.earL].rotation.set(-ear * 0.35 + (ear < 0 ? 0.5 * ear : 0), 0, ear < 0 ? 0.5 * ear : -0.15 * ear);
    b[QB.earR].rotation.set(-ear * 0.35 + (ear < 0 ? 0.5 * ear : 0), 0, ear < 0 ? -0.5 * ear : 0.15 * ear);
    // tail: lift (negative x raises a tail that points back), sway, streams out at a run
    const tl = ch[C.tail] + g * 0.7 * mv;
    const ty = ch[C.tailYaw] * (1 - 0.6 * g) + Math.sin(w2) * 0.2 * mv;
    b[QB.tail1].rotation.set(-tl * 0.6, ty * 0.5, 0);
    b[QB.tail2].rotation.set(-tl * 0.35 + Math.sin(this.t * 2.1) * 0.06, ty * 0.7, 0);
    b[QB.tail3].rotation.set(-tl * 0.2 + Math.sin(this.t * 2.6 + 1) * 0.1, ty * 0.9, 0);
    // saddlebags swing behind the body's bounce
    const acc = (bob - this.lastBob) / Math.max(dt, 1e-3);
    this.lastBob = bob;
    this.bagV += (-this.bagS * 90 - this.bagV * 9 - acc * 14) * dt;
    this.bagS = clamp(this.bagS + this.bagV * dt, -0.3, 0.3);
    b[QB.bagL].rotation.z = -this.bagS - Math.abs(p.bank) * 0.2;
    b[QB.bagR].rotation.z = this.bagS + Math.abs(p.bank) * 0.2;

    // ---- legs ----
    this.syncBones();
    const plant = ch[C.plant];
    const liftH = S.lift * lerp(1, 1.9, g);
    for (let i = 0; i < 4; i++) {
      const leg = this.legs[i];
      const rest = this.toeRest[i];
      const front = i < 2;
      if (steps && sit<.002 && plant>.998) {
        if (i%2===0) this.boneSpace(this.parents[i],_mp);
        setPad(leg,steps.pads[i],this.body.quaternion,this.scale,_mp,front,i%2===0?-1:1);
        continue;
      }
      const off = lerp(S.offWalk[i], S.offRun[i], g);
      stepCycle(ph + off, duty, _st);
      const fy = ch[C.flY + i * 2], fz = ch[C.flZ + i * 2];
      const sx = rest.x < 0 ? -1 : 1;
      let lift = _st.y * mv;
      // ground-planted target (root space)
      _t.set(rest.x + sx * ch[C.splay], lift * liftH + Math.max(0, fy), rest.z - _st.f * L * mv + fz);
      if (sit > 0.001) {
        // couched: cannon bones flat on the sand, feet tucked under the body
        _t.z += (front ? 0.22 : -0.34) * H * sit;
        _t.x += sx * 0.03 * H * sit;
      }
      if (plant < 0.999) {
        // body-attached target: the rest foot carried rigidly by the body bone, a little curled
        _a.set(rest.x * (1 - 0.1 * side), rest.y - S.body[1] + fy + (H * 0.14) * side, rest.z - S.body[2] + fz + (front ? 0.06 : -0.06) * H * side);
        _a.applyQuaternion(body.quaternion).add(body.position);
        _t.lerp(_a, 1 - plant);
        lift = Math.max(lift, (1 - plant) * 0.5);
      }
      // foot bone direction: toe trails while the foot is in the air
      _fd.copy(leg.d3);
      const curl = Math.min(1, lift + sat(fy / (0.2 * H)) * 0.8) + sit * 1.2;
      _fd.y += 0.35 * curl;
      _fd.z += (front ? 1.0 : 0.8) * curl;
      _fd.normalize();
      // ankle = toe - footDir * l3
      _t.addScaledVector(_fd, -leg.l3);
      _pole.set(sx * 0.12, 0, front ? 1 : -1);
      if (i === 0 || i === 2) this.boneSpace(this.parents[i], _mp);
      _t.applyMatrix4(_mp);
      _pole.transformDirection(_mp);
      _fd.transformDirection(_mp);
      leg.solve(_t, _pole, _fd);
    }
  }
}
