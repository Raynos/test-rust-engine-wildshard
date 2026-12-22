// Ways to get about: the boar you ride, the giant thistle that grows on the
// hilltops, and the parasol of thistledown you drift under.
import * as THREE from 'three';
import { toon } from '../render/toon.ts';
import type { ToonMaterial } from '../render/toon.ts';
import { bone, clamp01, ease, eyes, gait, shadeHex, TAU } from './creatures.ts';
import { Geo } from './geo.ts';
import { Rig } from './rig.ts';

// ================================================================ boar
const HIPS = 0, CHEST = 1, HEAD = 2, EARL = 3, EARR = 4, TAIL = 5, FL = 6, FR = 7, BL = 8, BR = 9;
const LEGS = [FL, FR, BL, BR];
const BOAR_BONES = [
  bone('hips', -1, 0, 0.76, -0.42), bone('chest', 0, 0, 0.8, 0.22), bone('head', 1, 0, 0.8, 0.62),
  bone('earl', 2, 0.2, 1.0, 0.66), bone('earr', 2, -0.2, 1.0, 0.66), bone('tail', 0, 0, 0.92, -0.86),
  bone('fl', 1, 0.25, 0.52, 0.34), bone('fr', 1, -0.25, 0.52, 0.34), bone('bl', 0, 0.25, 0.52, -0.46), bone('br', 0, -0.25, 0.52, -0.46),
];

export type BoarMode = 'idle' | 'graze' | 'paw' | 'skid' | 'happy' | 'sniff';
export interface BoarAnim {
  time: number; phase: number; speed: number; lean: number; mode: BoarMode;
  /** 0..1 through the mode, where the mode has a beginning and an end */
  t: number;
  /** off the ground: 0 standing, 1 mid-leap */
  air: number; vy: number;
  squash: number;
}

function buildBoar(g: Geo, saddled: boolean): void {
  const coat = 0xd29c62, dark = 0xb07a48, belly = 0xf0d8ac, bristle = 0x74492e, hoof = 0x2a2019, pink = 0xe69a8a;
  // barrel: a big shoulder hump, a rounder rump, joined
  g.ico(0.47, 2, [0, 0.82, 0.2, 0, 0, 0, 1, 1, 1.12], { color: coat, colorTop: dark, lumpy: 0.03, bone: CHEST });
  g.ico(0.42, 2, [0, 0.76, -0.44, 0, 0, 0, 1, 0.98, 1.1], { color: coat, colorTop: dark, lumpy: 0.025, bone: HIPS });
  g.limb(0, 0.74, -0.46, 0, 0.78, 0.2, 0.4, 0.45, 9, { color: coat, bone: HIPS, bone2: CHEST });
  g.ico(0.3, 1, [0, 0.52, -0.1, 0, 0, 0, 1, 0.6, 1.9], { color: belly, bone: HIPS, bone2: CHEST });
  // Four broad groups of bristles rise off the neck and lay down ahead of the saddle.
  for (const [z, y, size] of [[0.61, 1.091, 1], [0.38, 1.22, 1], [0.12, 1.23, 0.84], [-0.28, 1.16, 0.7], [-0.59, 1.078, 0.66]]) {
    g.sweep([[0, y - 0.055, z + 0.062, 0.058], [0, y + 0.035, z, 0.112 * size],
      [0.023, y + 0.154 * size, z - 0.077, 0.075 * size], [0.012, y + 0.22 * size, z - 0.212 * size, 0.009]],
      7, { color: bristle, colorTop: 0xb67a42, bone: z > -0.12 ? CHEST : HIPS }, 0.78);
  }
  // head: a broad wedge that runs straight into the snout
  g.ico(0.33, 2, [0, 0.8, 0.7, 0, 0, 0, 1, 0.98, 1.05], { color: coat, colorTop: dark, bone: HEAD });
  g.limb(0, 0.72, 0.82, 0, 0.64, 1.16, 0.24, 0.165, 8, { color: shadeHex(coat, 1.08), bone: HEAD });
  g.cyl(0.165, 0.15, 0.07, 8, [0, 0.635, 1.18, Math.PI / 2 - 0.22, 0, 0], { color: pink, colorTop: shadeHex(pink, 1.1), bone: HEAD });
  for (const s of [1, -1]) g.ico(0.03, 0, [0.064 * s, 0.669, 1.251, -0.22, 0, 0, 1, 1.38, 0.59], { color: 0x6a3a34, bone: HEAD });
  // tusks: up and round from the jaw
  for (const s of [1, -1]) {
    g.sweep([[0.155 * s, 0.597, 0.979, 0.051], [0.216 * s, 0.603, 1.033, 0.056], [0.268 * s, 0.657, 1.078, 0.045],
      [0.282 * s, 0.731, 1.076, 0.031], [0.265 * s, 0.814, 1.045, 0.007]], 7, { color: 0xd5ac7d, colorTop: 0xfff1d1, bone: HEAD });
    g.ico(0.07, 1, [0.25 * s, 0.7, 0.86, 0, 0, 0, 0.6, 1, 1], { color: 0xd98a78, bone: HEAD }); // rosy cheek
  }
  eyes(g, 0.2, 0.9, 0.9, 0.045, HEAD);
  for (const s of [1, -1]) g.limb(0.13 * s, 0.975, 0.93, 0.27 * s, 0.955, 0.86, 0.02, 0.014, 4, { color: bristle, bone: HEAD }); // brows
  // ears: soft leaves that flop
  for (const [b, s] of [[EARL, 1], [EARR, -1]] as const) {
    g.sweep([[0.199 * s, 1.004, 0.655, 0.063], [0.26 * s, 1.113, 0.639, 0.099],
      [0.334 * s, 1.142, 0.609, 0.08], [0.412 * s, 1.09, 0.578, 0.012]], 7, { color: dark, colorTop: coat, bone: b }, 0.64);
    g.sweep([[0.242 * s, 1.071, 0.686, 0.033], [0.295 * s, 1.129, 0.667, 0.058],
      [0.386 * s, 1.1, 0.607, 0.009]], 6, { color: pink, bone: b }, 0.4);
  }
  // a curl of a tail with a tuft
  g.limb(0, 0.92, -0.86, 0, 1.04, -0.98, 0.035, 0.028, 5, { color: coat, bone: TAIL });
  g.limb(0, 1.04, -0.98, 0.05, 1.14, -0.94, 0.028, 0.022, 5, { color: coat, bone: TAIL });
  g.ico(0.06, 0, [0.06, 1.17, -0.92, 0, 0, 0, 0.8, 1.3, 0.8], { color: bristle, bone: TAIL });
  // stout little legs and trotters
  for (const [i, sx, z] of [[FL, 1, 0.34], [FR, -1, 0.34], [BL, 1, -0.46], [BR, -1, -0.46]] as const) {
    const k = z < 0 ? -0.05 : 0.02;
    g.limb(0.25 * sx, 0.56, z, 0.25 * sx, 0.27, z + k, 0.135, 0.085, 6, { color: coat, colorTop: dark, bone: i });
    g.limb(0.25 * sx, 0.27, z + k, 0.25 * sx, 0.07, z + 0.01, 0.08, 0.07, 6, { color: dark, bone: i });
    for (const toe of [-1, 1]) {
      g.sweep([[0.25 * sx + toe * 0.023, 0.091, z + 0.017, 0.043],
        [0.25 * sx + toe * 0.037, 0.049, z + 0.057, 0.052],
        [0.25 * sx + toe * 0.043, 0.027, z + 0.123, 0.026]], 6, { color: hoof, colorTop: 0x554338, bone: i });
    }
  }
  if (saddled) {
    // a woven girth blanket in the lamplighter's colours, a little saddle, a bedroll and a lantern
    // The cloth lies over the back and ends high on each flank, exposing belly and forelegs.
    const selvage = [-0.405, -0.371, -0.325, 0.129, 0.174, 0.204];
    for (let band = 0; band < selvage.length - 1; band++) {
      const cloth = new THREE.BufferGeometry(), verts: number[] = [], indices: number[] = [];
      for (let j = 0; j <= 12; j++) {
        const angle = (j / 6 - 1) * 1.8, drop = Math.max(0, Math.abs(angle) - 1.14);
        for (const z of [selvage[band], selvage[band + 1]]) {
          verts.push(Math.sin(angle) * (0.48 - 0.035 * Math.abs(z)), 0.802 + Math.cos(angle) * 0.49 - drop * 0.052,
            z - drop * (z < -0.2 ? 0.151 : 0.034));
        }
        if (j < 12) { const n = j * 2; indices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
      }
      cloth.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      cloth.setIndex(indices); cloth.computeVertexNormals();
      const stripe = band === 1 || band === 3;
      g.add(cloth, { color: stripe ? 0xbb823c : 0x286367, colorTop: stripe ? 0xf1c25f : 0x408287, bone: HIPS, bone2: CHEST });
      cloth.dispose();
    }
    g.sphere(0.24, [0, 1.25, -0.08, 0, 0, 0, 1.05, 0.34, 1.35], { color: 0x6a4428, colorTop: 0x8a5a34, bone: HIPS, bone2: CHEST }, 8, 5);
    g.ico(0.07, 0, [0, 1.33, 0.22, 0, 0, 0, 1, 1.2, 0.8], { color: 0x8a5a34, bone: CHEST });
    g.cyl(0.1, 0.1, 0.46, 7, [0.23, 1.27, -0.5, 0, 0, Math.PI / 2], { color: 0xc9493a, colorTop: 0xe0705a, bone: HIPS });
    for (const s of [1, -1]) g.cyl(0.105, 0.105, 0.04, 7, [0.15 * s, 1.27, -0.5, 0, 0, Math.PI / 2], { color: 0xf2ead8, bone: HIPS });
    g.limb(-0.44, 1.02, -0.3, -0.5, 0.86, -0.3, 0.012, 0.012, 4, { color: 0x3c3f45, bone: HIPS });
    g.cyl(0.055, 0.065, 0.12, 6, [-0.5, 0.74, -0.3], { color: 0xffd98a, bone: HIPS, glow: 1.1 });
    g.cone(0.08, 0.06, 6, [-0.5, 0.88, -0.3], { color: 0x3c3f45, bone: HIPS });
    g.cyl(0.07, 0.07, 0.02, 6, [-0.5, 0.725, -0.3], { color: 0x3c3f45, bone: HIPS });
  }
}

const boarGeo = new Map<boolean, THREE.BufferGeometry>();

export class Boar {
  readonly group = new THREE.Group();
  readonly rig: Rig;
  readonly anim: BoarAnim = { time: 0, phase: 0, speed: 0, lean: 0, mode: 'idle', t: 0, air: 0, vy: 0, squash: 1 };
  /** where the rider's hips go, in the boar's own space */
  readonly seat = new THREE.Vector3(0, 1.3, -0.1);

  readonly saddled: boolean;
  constructor(saddled: boolean, seed = 1) { this.saddled = saddled;
    let geo = boarGeo.get(saddled);
    if (!geo) { const g = new Geo(); buildBoar(g, saddled); geo = g.build({ smooth: true }); boarGeo.set(saddled, geo); }
    this.rig = new Rig(BOAR_BONES, geo, { outline: 0.02, mat: toon({ vertexColors: true, rim: 0.4, hide: 1 }) });
    this.group.add(this.rig.root);
    this.anim.time = seed * 5.7;
  }

  update(dt: number): void {
    const a = this.anim, rig = this.rig;
    a.time += dt;
    a.phase += a.speed * dt * 2.3;
    a.squash = 1;
    const t = a.time, ph = a.phase, sp = clamp01(a.speed / 4), run = clamp01((a.speed - 5) / 6), ground = 1 - a.air;
    rig.clear();
    // breath, and the heave of a gallop
    rig.p(HIPS, 0, Math.sin(t * 2.1) * 0.012 + (Math.abs(Math.sin(ph)) * 0.05 * sp + Math.sin(ph + 1) * 0.08 * run) * ground, 0);
    rig.r(HIPS, Math.sin(ph + 0.6) * 0.13 * run * ground, 0, -a.lean * 0.34);
    // seen from behind, which is how a rider sees it: the haunches roll from side to side with the hind feet, and
    // the hips drop as each one takes the weight, with the tail thrown up after
    const dip = Math.max(0, Math.sin(ph * 2 + 0.4)) * sp * ground;
    rig.p(HIPS, 0, -0.06 * dip, 0);
    rig.r(HIPS, 0.05 * dip, Math.sin(ph) * 0.07 * sp * ground, Math.sin(ph) * 0.11 * sp * ground);
    rig.r(CHEST, -0.05 * dip, -Math.sin(ph) * 0.05 * sp * ground, -Math.sin(ph) * 0.09 * sp * ground);
    rig.r(TAIL, 0.5 * dip, 0, 0);
    // into a fast turn the outside haunch drives: the hips drop and pump with each stride and roll into the bend,
    // twice what the stride alone gives, so the turn reads from behind at a phone's distance
    const turn = Math.min(1, Math.abs(a.lean) * 1.5) * sp * ground;
    rig.p(HIPS, 0, -0.05 * turn + 0.075 * turn * Math.sin(ph * 2 + 0.4), 0);
    rig.r(HIPS, 0.06 * turn, 0, -a.lean * 0.26 * sp * ground);
    rig.r(CHEST, -Math.sin(ph + 0.6) * 0.2 * run * ground + Math.sin(t * 2.1) * 0.015, a.lean * 0.12, 0);
    rig.r(HEAD, Math.sin(t * 1.3) * 0.05 + 0.12 * sp + Math.sin(ph + 2) * 0.1 * run, Math.sin(t * 0.6) * 0.16 * (1 - sp) + a.lean * 0.3, 0);
    const flick = Math.max(0, Math.sin(t * 1.7 + 1) - 0.86) * 5;
    rig.r(EARL, -0.2 * run + flick * 0.4, 0, flick * 0.5 + Math.sin(ph) * 0.2 * run); rig.r(EARR, -0.2 * run, 0, -Math.max(0, Math.sin(t * 1.3) - 0.9) * 4 - Math.sin(ph) * 0.2 * run);
    rig.r(TAIL, -0.2 + 0.5 * run, Math.sin(t * 7) * 0.45, 0);
    gait(rig, LEGS, ph, (0.7 * sp + 0.4 * run) * ground, run);
    if (a.air > 0.02) {
      // a full-stretch leap: forelegs reaching, hind legs trailing
      const up = clamp01(a.vy / 8 + 0.5);
      rig.r(HIPS, (0.34 - up * 0.62) * a.air); rig.r(FL, -1.0 * a.air); rig.r(FR, -1.0 * a.air); rig.r(BL, 0.95 * a.air); rig.r(BR, 0.95 * a.air);
      rig.r(HEAD, -0.2 * a.air); rig.r(EARL, 0, 0, 0.6 * a.air); rig.r(EARR, 0, 0, -0.6 * a.air); rig.r(TAIL, 0.9 * a.air);
    }
    switch (a.mode) {
      case 'graze': {
        const k = 0.5 + 0.5 * Math.sin(t * 0.5);
        rig.r(HEAD, 0.55 + k * 0.25 + Math.sin(t * 9) * 0.05 * k, Math.sin(t * 1.1) * 0.25); rig.r(CHEST, 0.1); rig.r(TAIL, 0, Math.sin(t * 5) * 0.3);
        break;
      }
      case 'sniff':
        rig.r(HEAD, -0.3 + Math.sin(t * 11) * 0.06, Math.sin(t * 2.3) * 0.12); rig.r(CHEST, -0.06); rig.r(EARL, 0, 0, 0.3); rig.r(EARR, 0, 0, -0.3);
        break;
      case 'paw': {
        // head down, weight back, one trotter raking the turf
        const w = ease(clamp01(a.t * 3));
        rig.p(HIPS, 0, -0.06 * w, -0.12 * w); rig.r(HIPS, -0.1 * w); rig.r(CHEST, 0.3 * w); rig.r(HEAD, 0.2 * w + Math.sin(t * 30) * 0.03 * w);
        rig.r(FL, (-0.55 + Math.sin(t * 13) * 0.6) * w); rig.r(BL, -0.25 * w); rig.r(BR, -0.25 * w); rig.r(TAIL, 0.9 * w, Math.sin(t * 20) * 0.2);
        rig.r(EARL, -0.5 * w); rig.r(EARR, -0.5 * w);
        a.squash *= 1 - 0.06 * w;
        break;
      }
      case 'skid': {
        // all four brakes on
        const s = 1 - ease(clamp01(a.t));
        rig.p(HIPS, 0, -0.14 * s, 0); rig.r(HIPS, -0.34 * s); rig.r(CHEST, 0.22 * s); rig.r(HEAD, -0.3 * s);
        rig.r(FL, -0.8 * s); rig.r(FR, -0.8 * s); rig.r(BL, -0.95 * s); rig.r(BR, -0.95 * s); rig.r(EARL, 0, 0, 0.7 * s); rig.r(EARR, 0, 0, -0.7 * s);
        a.squash *= 1 - 0.1 * s;
        break;
      }
      case 'happy': {
        const hop = Math.abs(Math.sin(t * 8.5));
        rig.p(HIPS, 0, hop * 0.14, 0); rig.r(HIPS, -0.08 + hop * 0.1, Math.sin(t * 8.5) * 0.1); rig.r(HEAD, -0.25, Math.sin(t * 4) * 0.2); rig.r(TAIL, 0.4, Math.sin(t * 26) * 0.8);
        rig.r(FL, -0.4 * hop); rig.r(FR, -0.4 * hop); rig.r(BL, 0.3 * hop); rig.r(BR, 0.3 * hop);
        a.squash *= 1 + 0.06 * hop;
        break;
      }
    }
    rig.apply(dt, 16);
    const q = Math.max(0.5, a.squash), xz = 1 / Math.sqrt(q);
    rig.root.scale.set(xz, q, xz);
  }

  dispose(): void { this.rig.dispose(); this.group.removeFromParent(); }
}

// ================================================================ thistle
let thistleMat: ToonMaterial | null = null, fluffMat: ToonMaterial | null = null;
export const plantMat = (): ToonMaterial => (thistleMat ??= toon({ vertexColors: true, wind: 0.16, rim: 0.3 }));
export const fluffMaterial = (): ToonMaterial => (fluffMat ??= toon({ vertexColors: true, wind: 0.1, rim: 0.7, side: THREE.DoubleSide, noShadow: true }));

/** A ball (or dome) of thistledown: fine spokes, each with a star of white fluff at its tip. */
function fluff(g: Geo, cx: number, cy: number, cz: number, r: number, n: number, dome: number, sway: [number, number] | undefined, seed = 0): void {
  for (let i = 0; i < n; i++) {
    const y = 1 - ((i + 0.5) / n) * (1 + dome), rad = Math.sqrt(Math.max(0, 1 - y * y)), th = i * 2.399963 + seed;
    const nx = Math.cos(th) * rad, ny = y, nz = Math.sin(th) * rad;
    const len = r * (0.9 + ((i * 7) % 5) * 0.04);
    const tx = cx + nx * len, ty = cy + ny * len, tz = cz + nz * len;
    g.limb(cx + nx * r * 0.1, cy + ny * r * 0.1, cz + nz * r * 0.1, tx, ty, tz, r * 0.02, r * 0.012, 3, { color: 0xd9d2bf, colorTop: 0xffffff, sway });
    // the tuft: a little parachute of down, self-lit a touch so it reads as down
    const yaw = Math.atan2(nx, nz), pit = Math.acos(Math.max(-1, Math.min(1, ny)));
    g.cyl(r * 0.145, r * 0.012, r * 0.11, 6, [tx + nx * r * 0.06, ty + ny * r * 0.06, tz + nz * r * 0.06, pit, yaw, 0], { color: 0xd9d0b8, colorTop: 0xfbf6e8, glow: 0.32, sway }, true);
    g.ico(r * 0.035, 0, [tx, ty, tz], { color: 0xfff6dc, glow: 0.25, sway });
  }
}

/** The plant: a clump of tall spiny stalks with purple heads. The ripe seed head is a separate mesh. */
export function buildThistle(): { plant: THREE.BufferGeometry; head: THREE.BufferGeometry; headAt: THREE.Vector3 } {
  const g = new Geo();
  const green = 0x5f8f4a, pale = 0x9cbf6a, stem = 0x4f7a42;
  const stalks: [number, number, number, number][] = [[0, 0, 3.05, 0], [0.42, 0.2, 2.1, 0.5], [-0.36, 0.3, 1.7, -0.45], [0.1, -0.42, 1.35, 0.3]];
  for (const [x, z, h, bend] of stalks) {
    const bx = x + bend * 0.35, bz = z + bend * 0.2;
    g.limb(x, 0, z, (x + bx) / 2, h * 0.5, (z + bz) / 2, 0.07, 0.055, 6, { color: stem, colorTop: green, sway: [0, 0.3] });
    g.limb((x + bx) / 2, h * 0.5, (z + bz) / 2, bx, h, bz, 0.055, 0.04, 6, { color: green, sway: [0.3, 0.9] });
    // spiny leaves spiralling up the stalk
    const n = Math.round(h * 3.4);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.6) / (n + 0.5), y = h * u * 0.86, th = i * 2.4 + x * 5, len = (0.62 - u * 0.34) * (h > 2 ? 1.15 : 0.9);
      const px = x + (bx - x) * u * u, pz = z + (bz - z) * u * u, sw: [number, number] = [u * 0.5, u * 0.8 + 0.1];
      g.cone(0.13, len, 4, [px + Math.sin(th) * len * 0.42, y + len * 0.16, pz + Math.cos(th) * len * 0.42, 1.15, th, 0, 1, 1, 0.22], { color: green, colorTop: pale, sway: sw });
      for (const s of [1, -1]) g.cone(0.05, len * 0.36, 3, [px + Math.sin(th + 0.5 * s) * len * 0.5, y + len * 0.12, pz + Math.cos(th + 0.5 * s) * len * 0.5, 1.25, th + 0.9 * s, 0, 1, 1, 0.3], { color: pale, sway: sw });
    }
    if (h < 3) {
      // a purple thistle flower: a spiked green bulb and a shaving-brush of petals
      g.ico(0.17, 1, [bx, h + 0.1, bz, 0, 0, 0, 1, 1.15, 1], { color: 0x4f7a42, colorTop: 0x7aa052, sway: [0.9, 1] });
      for (let i = 0; i < 10; i++) { const th = i * 2.4, yy = h + 0.02 + (i % 3) * 0.07; g.cone(0.03, 0.12, 3, [bx + Math.sin(th) * 0.16, yy, bz + Math.cos(th) * 0.16, 1.2, th, 0], { color: pale, sway: [0.9, 1] }); }
      g.cone(0.2, 0.3, 8, [bx, h + 0.42, bz, Math.PI, 0, 0], { color: 0xb45ad0, colorTop: 0x8a3fb0, sway: [0.95, 1] });
      for (let i = 0; i < 8; i++) { const th = (i / 8) * TAU; g.cone(0.035, 0.24, 3, [bx + Math.sin(th) * 0.13, h + 0.5, bz + Math.cos(th) * 0.13, 0.35 * Math.cos(th), 0, -0.35 * Math.sin(th)], { color: 0xd884ea, colorTop: 0xf0b8f6, sway: [0.95, 1] }); }
    } else g.ico(0.13, 1, [bx, h + 0.04, bz, 0, 0, 0, 1, 0.8, 1], { color: 0x8a6a48, sway: [0.9, 1] });
  }
  // the ripe head, big as a parasol, at the top of the tall stalk
  const [x0, z0, h0, b0] = stalks[0];
  const at = new THREE.Vector3(x0 + b0 * 0.35, h0 + 0.1, z0 + b0 * 0.2);
  const hd = new Geo();
  fluff(hd, 0, 0.52, 0, 0.62, 64, 0.8, [0.9, 1], 1);
  hd.ico(0.11, 1, [0, 0.52, 0], { color: 0xcfc4a4, sway: [0.9, 1] });
  hd.limb(0, 0, 0, 0, 0.5, 0, 0.03, 0.03, 4, { color: 0x8a6a48, sway: [0.9, 1] });
  return { plant: g.build({ smooth: true }), head: hd.build(), headAt: at };
}

/** The seed head in the hand: a stalk for a handle and a wide dome of down overhead. Origin at the grip. */
export function buildParasol(): THREE.BufferGeometry {
  const g = new Geo();
  g.limb(0, -0.12, 0, 0, 0.78, 0, 0.022, 0.018, 5, { color: 0x8a6a48, colorTop: 0xb99a66 });
  g.ico(0.07, 1, [0, 0.8, 0, 0, 0, 0, 1, 0.7, 1], { color: 0x8a6a48 });
  fluff(g, 0, 0.8, 0, 0.92, 70, 0.1, undefined, 2);
  return g.build();
}
