// Uzur-Tor, the Mountain That Walks: the visual rig.
//
// A colossus built from stratified rock masses hung on a simple bone hierarchy. Dormant, it
// kneels with its head bowed and is crusted over with slabs and drifted sand so that from
// anywhere in the zone it reads as a mountain. The boss logic (entities/boss) drives the bones.
//
// Local space: faces -z, y up, x to its right. All sizes in metres.

import * as THREE from 'three';
import { G } from '../core/g.ts';
import { insetQuartz } from '../render/coreBed.ts';
import { CoreMineral } from '../render/coreMineral.ts';
import { CELL, X0, Z0, TOE, ridgeHeight, ridgeSurvey } from './ridge.ts';
import { ridgeBreak } from '../render/ridgeBreak.ts';
import { shedSlab } from '../boss/shellFall.ts';
import { StoneGrasp } from '../boss/stoneGrasp.ts';
import { StoneBatch } from '../render/stoneBatch.ts';
import { skipCut } from '../render/visibility.ts';
import { mulberry32, lerp, clamp01, easeInOutCubic, smoothstep, noise2 } from '../core/math.ts';
import type { fbm2, ridged2 } from '../core/math.ts';
import { buildBoulderGeometry, makeRockMaterial, ROCK_PALETTES } from '../world/rocks.ts';

/** Overall scale of the colossus. */
export const SLEEPER_SCALE = 1.25;
const S = SLEEPER_SCALE;
const BREAST_BANK = 0.32;

export const DIM = {
  thigh: 31 * S,
  shin: 31 * S,
  footH: 7 * S,
  hipW: 13 * S,      // half distance between hip joints
  pelvisH: 15 * S,
  abdomen: 24 * S,   // spine length pelvis -> chest joint
  chest: 26 * S,     // chest joint -> neck
  shoulderW: 27 * S, // half shoulder width
  upperArm: 34 * S,
  forearm: 34 * S,
  hand: 11 * S,
  head: 15 * S,
};
/** Hip joint height when standing straight. */
export const STAND_HIP = DIM.thigh + DIM.shin + DIM.footH;

export type BoneName =
  | 'pelvis' | 'spine' | 'chest' | 'head'
  | 'armL' | 'foreL' | 'handL' | 'armR' | 'foreR' | 'handR'
  | 'thighL' | 'shinL' | 'footL' | 'thighR' | 'shinR' | 'footR';

export type Pose = Partial<Record<BoneName, [number, number, number]>> & { hipY: number; hipZ?: number; lean?: number };

// Pose sign conventions (rotation order YXZ, local space faces -z):
//  - limbs hang along -y: +x swings them FORWARD (hip / shoulder flexion), +z swings them toward +x
//    (so "outward" is -z for the L limbs at -x, +z for the R limbs).
//  - pelvis / spine / chest / head point along +y: NEGATIVE x bows them forward, +x tips them back.
//  - Every pose is authored so its planted contacts sit at y ~ 0 under the root (the boss logic
//    adds the root height from the terrain). Additive poses (POSE_LIFT_*) are deltas with hipY 0.

/** Kneeling, sitting back on its heels, hands on the ground, head bowed: the mountain. Fits under the shell. */
export const POSE_DORMANT: Pose = {
  hipY: 10, hipZ: 22,
  pelvis: [-0.05, 0, 0], spine: [-0.1, 0, 0],
  chest: [-0.3, 0, 0], head: [-0.95, 0, 0.05],
  armL: [0.85, 0, -0.24], armR: [0.8, 0, 0.24],
  foreL: [0.25, 0, 0.16], foreR: [0.3, 0, -0.16],
  handL: [0.2, 0, 0], handR: [0.2, 0, 0],
  thighL: [1.5, 0, -0.32], thighR: [1.5, 0, 0.32],
  shinL: [-3.05, 0, 0], shinR: [-3.05, 0, 0],
  footL: [0.45, 0, 0], footR: [0.45, 0, 0],
};

/** Upright on its hind legs, arms hanging (wake-up beat between RISE and REAR). */
export const POSE_STAND: Pose = {
  hipY: 90,
  pelvis: [-0.04, 0, 0], spine: [-0.12, 0, 0],
  chest: [-0.12, 0, 0], head: [0.15, 0, 0],
  armL: [0.28, 0, -0.2], armR: [0.28, 0, 0.2],
  foreL: [0.3, 0, 0.06], foreR: [0.3, 0, -0.06],
  handL: [0.1, 0, 0], handR: [0.1, 0, 0],
  thighL: [0.18, 0, -0.07], thighR: [0.18, 0, 0.07],
  shinL: [-0.2, 0, 0], shinR: [-0.2, 0, 0],
  footL: [0.06, 0, 0], footR: [0.06, 0, 0],
};

/** Wake: pushing up off its hands out of the dormant kneel, hips lifting. */
export const POSE_RISE: Pose = {
  hipY: 54, hipZ: 12,
  pelvis: [-0.45, 0, 0], spine: [-0.35, 0, 0],
  chest: [-0.3, 0, 0], head: [0.2, 0, 0],
  armL: [1.35, 0, -0.15], armR: [1.35, 0, 0.15],
  foreL: [0.15, 0, 0.05], foreR: [0.15, 0, -0.05],
  handL: [0.2, 0, 0], handR: [0.2, 0, 0],
  thighL: [1.55, 0, -0.2], thighR: [1.55, 0, 0.2],
  shinL: [-2, 0, 0], shinR: [-2, 0, 0],
  footL: [0.9, 0, 0], footR: [0.9, 0, 0],
};

/** Wake: reared up to full height (~230 m to the fists), arms flung up, head back: the roar. */
export const POSE_REAR: Pose = {
  hipY: 90,
  pelvis: [0.05, 0, 0], spine: [0.1, 0, 0],
  chest: [0.15, 0, 0], head: [0.5, 0, 0],
  armL: [2.5, 0, -0.7], armR: [2.5, 0, 0.7],
  foreL: [0.7, 0, 0.1], foreR: [0.7, 0, -0.1],
  handL: [0.3, 0, 0], handR: [0.3, 0, 0],
  thighL: [-0.05, 0, -0.1], thighR: [-0.05, 0, 0.1],
  shinL: [-0.05, 0, 0], shinR: [-0.05, 0, 0],
  footL: [0.05, 0, 0], footR: [0.05, 0, 0],
};

/** Neutral knuckle-walking stance: all four limbs planted, torso pitched forward, shoulders ~102 m. */
export const POSE_KNUCKLE: Pose = {
  hipY: 80,
  pelvis: [-0.75, 0, 0], spine: [-0.4, 0, 0],
  chest: [-0.3, 0, 0], head: [0.9, 0, 0],
  armL: [1.45, 0, -0.05], armR: [1.45, 0, 0.05],
  foreL: [0.1, 0, 0], foreR: [0.1, 0, 0],
  handL: [0.15, 0, 0], handR: [0.15, 0, 0],
  thighL: [1.15, 0, -0.05], thighR: [1.15, 0, 0.05],
  shinL: [-0.98, 0, 0], shinR: [-0.98, 0, 0],
  footL: [0.58, 0, 0], footR: [0.58, 0, 0],
};

/** Walk key 0 of 4 (lateral sequence; left hind leg about to swing). Cycle 0-1-2-3-0. */
export const POSE_WALK_0: Pose = {
  hipY: 80,
  pelvis: [-0.75, 0, 0], spine: [-0.4, 0, 0],
  chest: [-0.3, 0, 0], head: [0.9, 0, 0],
  armL: [1.417, 0, -0.05], armR: [1.55, 0, 0.05],
  foreL: [0.1, 0, 0], foreR: [0.1, 0, 0],
  handL: [0.15, 0, 0], handR: [0.15, 0, 0],
  thighL: [1.002, 0, -0.05], thighR: [1.199, 0, 0.05],
  shinL: [-0.98, 0, 0], shinR: [-0.98, 0, 0],
  footL: [0.728, 0, 0], footR: [0.531, 0, 0],
};

/** Walk key 1 (left foreleg about to swing). */
export const POSE_WALK_1: Pose = {
  hipY: 80,
  pelvis: [-0.75, 0, 0], spine: [-0.4, 0, 0],
  chest: [-0.3, 0, 0], head: [0.9, 0, 0],
  armL: [1.35, 0, -0.05], armR: [1.483, 0, 0.05],
  foreL: [0.1, 0, 0], foreR: [0.1, 0, 0],
  handL: [0.15, 0, 0], handR: [0.15, 0, 0],
  thighL: [1.298, 0, -0.05], thighR: [1.101, 0, 0.05],
  shinL: [-0.98, 0, 0], shinR: [-0.98, 0, 0],
  footL: [0.432, 0, 0], footR: [0.629, 0, 0],
};

/** Walk key 2 (right hind leg about to swing). */
export const POSE_WALK_2: Pose = {
  hipY: 80,
  pelvis: [-0.75, 0, 0], spine: [-0.4, 0, 0],
  chest: [-0.3, 0, 0], head: [0.9, 0, 0],
  armL: [1.55, 0, -0.05], armR: [1.417, 0, 0.05],
  foreL: [0.1, 0, 0], foreR: [0.1, 0, 0],
  handL: [0.15, 0, 0], handR: [0.15, 0, 0],
  thighL: [1.199, 0, -0.05], thighR: [1.002, 0, 0.05],
  shinL: [-0.98, 0, 0], shinR: [-0.98, 0, 0],
  footL: [0.531, 0, 0], footR: [0.728, 0, 0],
};

/** Walk key 3 (right foreleg about to swing). */
export const POSE_WALK_3: Pose = {
  hipY: 80,
  pelvis: [-0.75, 0, 0], spine: [-0.4, 0, 0],
  chest: [-0.3, 0, 0], head: [0.9, 0, 0],
  armL: [1.483, 0, -0.05], armR: [1.35, 0, 0.05],
  foreL: [0.1, 0, 0], foreR: [0.1, 0, 0],
  handL: [0.15, 0, 0], handR: [0.15, 0, 0],
  thighL: [1.101, 0, -0.05], thighR: [1.298, 0, 0.05],
  shinL: [-0.98, 0, 0], shinR: [-0.98, 0, 0],
  footL: [0.629, 0, 0], footR: [0.432, 0, 0],
};

/** ADDITIVE (deltas, hipY 0): lift the left foreleg (fist) during its swing. */
export const POSE_LIFT_FL: Pose = {
  hipY: 0,
  armL: [-0.35, 0, 0], foreL: [1, 0, 0],
  handL: [-0.25, 0, 0],
};

/** ADDITIVE: lift the right foreleg. */
export const POSE_LIFT_FR: Pose = {
  hipY: 0,
  armR: [-0.35, 0, 0], foreR: [1, 0, 0],
  handR: [-0.25, 0, 0],
};

/** ADDITIVE: lift the left hind leg. */
export const POSE_LIFT_BL: Pose = {
  hipY: 0,
  thighL: [0.3, 0, 0], shinL: [-0.75, 0, 0],
  footL: [0.45, 0, 0],
};

/** ADDITIVE: lift the right hind leg. */
export const POSE_LIFT_BR: Pose = {
  hipY: 0,
  thighR: [0.3, 0, 0], shinR: [-0.75, 0, 0],
  footR: [0.45, 0, 0],
};

/** Flinch when a core breaks: rears its forequarters up, head thrown back, elbows buckling. */
export const POSE_STAGGER: Pose = {
  hipY: 80,
  pelvis: [-0.75, 0, 0], spine: [-0.3, 0, 0],
  chest: [-0.15, 0, 0], head: [1.5, 0, 0.15],
  armL: [1.25, 0, -0.15], armR: [1.25, 0, 0.15],
  foreL: [0.45, 0, 0.1], foreR: [0.45, 0, -0.1],
  handL: [0.15, 0, 0], handR: [0.15, 0, 0],
  thighL: [1.15, 0, -0.05], thighR: [1.15, 0, 0.05],
  shinL: [-0.98, 0, 0], shinR: [-0.98, 0, 0],
  footL: [0.58, 0, 0], footR: [0.58, 0, 0],
};

/** Stomp windup: left fist raised high in front (~48 m). */
export const POSE_STOMP_UP_L: Pose = {
  hipY: 80,
  pelvis: [-0.75, 0, 0], spine: [-0.4, 0, 0],
  chest: [-0.25, 0.06, 0.05], head: [0.9, 0, 0],
  armL: [2.75, 0, -0.2], armR: [1.45, 0, 0.05],
  foreL: [-0.95, 0, 0.05], foreR: [0.1, 0, 0],
  handL: [0.4, 0, 0], handR: [0.15, 0, 0],
  thighL: [1.15, 0, -0.05], thighR: [1.15, 0, 0.05],
  shinL: [-0.98, 0, 0], shinR: [-0.98, 0, 0],
  footL: [0.58, 0, 0], footR: [0.58, 0, 0],
};

/** Stomp impact: left fist slammed down ahead of the stance (~92 m in front of the hips). */
export const POSE_STOMP_DOWN_L: Pose = {
  hipY: 80,
  pelvis: [-0.75, 0, 0], spine: [-0.4, 0, 0],
  chest: [-0.32, 0, -0.02], head: [0.9, 0, 0],
  armL: [1.68, 0, -0.08], armR: [1.45, 0, 0.05],
  foreL: [0.05, 0, 0], foreR: [0.1, 0, 0],
  handL: [0.15, 0, 0], handR: [0.15, 0, 0],
  thighL: [1.15, 0, -0.05], thighR: [1.15, 0, 0.05],
  shinL: [-0.98, 0, 0], shinR: [-0.98, 0, 0],
  footL: [0.58, 0, 0], footR: [0.58, 0, 0],
};

/** Stomp windup, right fist. */
export const POSE_STOMP_UP_R: Pose = {
  hipY: 80,
  pelvis: [-0.75, 0, 0], spine: [-0.4, 0, 0],
  chest: [-0.25, -0.06, -0.05], head: [0.9, 0, 0],
  armL: [1.45, 0, -0.05], armR: [2.75, 0, 0.2],
  foreL: [0.1, 0, 0], foreR: [-0.95, 0, -0.05],
  handL: [0.15, 0, 0], handR: [0.4, 0, 0],
  thighL: [1.15, 0, -0.05], thighR: [1.15, 0, 0.05],
  shinL: [-0.98, 0, 0], shinR: [-0.98, 0, 0],
  footL: [0.58, 0, 0], footR: [0.58, 0, 0],
};

/** Stomp impact, right fist. */
export const POSE_STOMP_DOWN_R: Pose = {
  hipY: 80,
  pelvis: [-0.75, 0, 0], spine: [-0.4, 0, 0],
  chest: [-0.32, 0, 0.02], head: [0.9, 0, 0],
  armL: [1.45, 0, -0.05], armR: [1.68, 0, 0.08],
  foreL: [0.1, 0, 0], foreR: [0.05, 0, 0],
  handL: [0.15, 0, 0], handR: [0.15, 0, 0],
  thighL: [1.15, 0, -0.05], thighR: [1.15, 0, 0.05],
  shinL: [-0.98, 0, 0], shinR: [-0.98, 0, 0],
  footL: [0.58, 0, 0], footR: [0.58, 0, 0],
};

/** Double slam windup: reared up on its hind legs, both fists overhead. */
export const POSE_SLAM_WIND: Pose = {
  hipY: 86.5,
  pelvis: [-0.35, 0, 0], spine: [-0.12, 0, 0],
  chest: [0.08, 0, 0], head: [0.55, 0, 0],
  armL: [3, 0, -0.35], armR: [3, 0, 0.35],
  foreL: [0.55, 0, 0], foreR: [0.55, 0, 0],
  handL: [0.3, 0, 0], handR: [0.3, 0, 0],
  thighL: [0.7, 0, -0.07], thighR: [0.7, 0, 0.07],
  shinL: [-0.62, 0, 0], shinR: [-0.62, 0, 0],
  footL: [0.27, 0, 0], footR: [0.27, 0, 0],
};

/** Double slam impact: both fists driven into the ground ~115 m ahead. */
export const POSE_SLAM_HIT: Pose = {
  hipY: 76,
  pelvis: [-0.8, 0, 0], spine: [-0.5, 0, 0],
  chest: [-0.35, 0, 0], head: [1.1, 0, 0],
  armL: [2.1, 0, -0.1], armR: [2.1, 0, 0.1],
  foreL: [0, 0, 0], foreR: [0, 0, 0],
  handL: [0.3, 0, 0], handR: [0.3, 0, 0],
  thighL: [1.3, 0, -0.05], thighR: [1.3, 0, 0.05],
  shinL: [-1.2, 0, 0], shinR: [-1.2, 0, 0],
  footL: [0.65, 0, 0], footR: [0.65, 0, 0],
};

/** Phase 2: down on its forearms, hips up, chest low (~42 m), head forward to sweep the beam. */
export const POSE_HEART: Pose = {
  hipY: 46,
  pelvis: [-0.9, 0, 0], spine: [-0.45, 0, 0],
  chest: [-0.2, 0, 0], head: [1.3, 0, 0],
  armL: [1.5, 0, -0.12], armR: [1.5, 0, 0.12],
  foreL: [1.5, 0, 0.12], foreR: [1.5, 0, -0.12],
  handL: [-0.7, 0, 0], handR: [-0.7, 0, 0],
  thighL: [1.98, 0, -0.15], thighR: [1.98, 0, 0.15],
  shinL: [-2.23, 0, 0], shinR: [-2.23, 0, 0],
  footL: [1.15, 0, 0], footR: [1.15, 0, 0],
};

/** Beam sweep start: torso and head turned to its left (beam yaw ~ +0.75 rad). */
export const POSE_BEAM_L: Pose = {
  hipY: 46,
  pelvis: [-0.9, 0, 0], spine: [-0.45, 0.35, 0],
  chest: [-0.2, 0.35, 0], head: [1.3, 0.3, 0],
  armL: [1.5, 0, -0.12], armR: [1.5, 0, 0.12],
  foreL: [1.5, 0, 0.12], foreR: [1.5, 0, -0.12],
  handL: [-0.7, 0, 0], handR: [-0.7, 0, 0],
  thighL: [1.98, 0, -0.15], thighR: [1.98, 0, 0.15],
  shinL: [-2.23, 0, 0], shinR: [-2.23, 0, 0],
  footL: [1.15, 0, 0], footR: [1.15, 0, 0],
};

/** Beam sweep end: turned to its right. */
export const POSE_BEAM_R: Pose = {
  hipY: 46,
  pelvis: [-0.9, 0, 0], spine: [-0.45, -0.35, 0],
  chest: [-0.2, -0.35, 0], head: [1.3, -0.3, 0],
  armL: [1.5, 0, -0.12], armR: [1.5, 0, 0.12],
  foreL: [1.5, 0, 0.12], foreR: [1.5, 0, -0.12],
  handL: [-0.7, 0, 0], handR: [-0.7, 0, 0],
  thighL: [1.98, 0, -0.15], thighR: [1.98, 0, 0.15],
  shinL: [-2.23, 0, 0], shinR: [-2.23, 0, 0],
  footL: [1.15, 0, 0], footR: [1.15, 0, 0],
};

/** Vent / rammed: chest dropped onto its forearms (chest cores ~22 m), the open-chest window. */
export const POSE_HEART_SLUMP: Pose = {
  hipY: 34,
  pelvis: [-1, 0, 0], spine: [-0.5, 0, 0],
  chest: [-0.3, 0, 0], head: [-0.25, 0, 0.05],
  armL: [2.55, 0, -0.18], armR: [2.55, 0, 0.18],
  foreL: [0.75, 0, 0.15], foreR: [0.75, 0, -0.15],
  handL: [-0.3, 0, 0], handR: [-0.3, 0, 0],
  thighL: [2, 0, -0.15], thighR: [2, 0, 0.15],
  shinL: [-2.35, 0, 0], shinR: [-2.35, 0, 0],
  footL: [1, 0, 0], footR: [1, 0, 0],
};

/** Phase 3: kneeling prostrate, forearms flat on the ground, head bowed; crown on its back ~45 m up. */
export const POSE_KNEEL: Pose = {
  hipY: 24,
  pelvis: [-0.85, 0, 0], spine: [-0.5, 0, 0],
  chest: [-0.3, 0, 0], head: [-0.25, 0, 0.05],
  armL: [2.55, 0, -0.18], armR: [2.55, 0, 0.18],
  foreL: [0.75, 0, 0.15], foreR: [0.75, 0, -0.15],
  handL: [-0.3, 0, 0], handR: [-0.3, 0, 0],
  thighL: [2.15, 0, -0.22], thighR: [2.15, 0, 0.22],
  shinL: [-2.87, 0, 0], shinR: [-2.87, 0, 0],
  footL: [0.5, 0, 0], footR: [0.5, 0, 0],
};

/** Phase 3 desperate heave: back arched up, fists lifted (throws climbers off). */
export const POSE_KNEEL_SHRUG: Pose = {
  hipY: 24,
  pelvis: [-0.75, 0, 0], spine: [-0.4, 0, 0],
  chest: [-0.2, 0, 0], head: [0.1, 0, 0],
  armL: [2.25, 0, -0.18], armR: [2.25, 0, 0.18],
  foreL: [0.75, 0, 0.15], foreR: [0.75, 0, -0.15],
  handL: [-0.3, 0, 0], handR: [-0.3, 0, 0],
  thighL: [2.15, 0, -0.22], thighR: [2.15, 0, 0.22],
  shinL: [-2.87, 0, 0], shinR: [-2.87, 0, 0],
  footL: [0.5, 0, 0], footR: [0.5, 0, 0],
};

/** Death: toppled onto its left side, limbs splayed. */
export const POSE_COLLAPSE: Pose = {
  hipY: 22,
  pelvis: [-1.3, 0, 0.35], spine: [-0.25, 0, 0.1],
  chest: [-0.05, 0, 0.12], head: [0.1, 0.2, 0.5],
  armL: [2.2, 0, -1.1], armR: [2.6, 0, 0.6],
  foreL: [0.4, 0, 0.2], foreR: [0.2, 0, -0.2],
  handL: [0, 0, 0], handR: [0, 0, 0],
  thighL: [2.4, 0, -0.6], thighR: [2, 0, 0.3],
  shinL: [-2.4, 0, 0], shinR: [-2.6, 0, 0],
  footL: [0.4, 0, 0], footR: [0.4, 0, 0],
};

/** Every named pose, for the boss state machine and look-dev. */
export const SLEEPER_POSES: Record<string, Pose> = {
  DORMANT: POSE_DORMANT, STAND: POSE_STAND, RISE: POSE_RISE, REAR: POSE_REAR, KNUCKLE: POSE_KNUCKLE,
  WALK_0: POSE_WALK_0, WALK_1: POSE_WALK_1, WALK_2: POSE_WALK_2, WALK_3: POSE_WALK_3,
  LIFT_FL: POSE_LIFT_FL, LIFT_FR: POSE_LIFT_FR, LIFT_BL: POSE_LIFT_BL, LIFT_BR: POSE_LIFT_BR,
  STAGGER: POSE_STAGGER, STOMP_UP_L: POSE_STOMP_UP_L, STOMP_DOWN_L: POSE_STOMP_DOWN_L,
  STOMP_UP_R: POSE_STOMP_UP_R, STOMP_DOWN_R: POSE_STOMP_DOWN_R, SLAM_WIND: POSE_SLAM_WIND,
  SLAM_HIT: POSE_SLAM_HIT, HEART: POSE_HEART, BEAM_L: POSE_BEAM_L, BEAM_R: POSE_BEAM_R,
  HEART_SLUMP: POSE_HEART_SLUMP, KNEEL: POSE_KNEEL, KNEEL_SHRUG: POSE_KNEEL_SHRUG,
  COLLAPSE: POSE_COLLAPSE,
};

export interface CoreDef {
  id: string;
  bone: BoneName;
  pos: [number, number, number];
  radius: number;
}

/**
 * The six signal cores, in bone-local space, ids and order matching the quest contract
 * (quests/content/mainQuest.ts SLEEPER_CORES). It knuckle-walks, so the "legs" are the forearms
 * (front) and shins (back); the chest pair sits on the underside plates of the chest.
 */
export const SLEEPER_CORES: CoreDef[] = [
  { id: 'leg_fl', bone: 'foreL', pos: [0, -DIM.forearm * 0.7, -7 * S], radius: 4.2 * S },
  { id: 'leg_fr', bone: 'foreR', pos: [0, -DIM.forearm * 0.7, -7 * S], radius: 4.2 * S },
  { id: 'leg_bl', bone: 'shinL', pos: [1.5 * S, -DIM.shin * 0.62, -6.4 * S], radius: 4.2 * S },
  { id: 'leg_br', bone: 'shinR', pos: [-1.5 * S, -DIM.shin * 0.62, -6.4 * S], radius: 4.2 * S },
  { id: 'chest_l', bone: 'chest', pos: [-10 * S, DIM.chest * 0.42, -13.5 * S], radius: 5 * S },
  { id: 'chest_r', bone: 'chest', pos: [10 * S, DIM.chest * 0.42, -13.5 * S], radius: 5 * S },
];

export class SleeperRig {
  readonly root = new THREE.Group();
  readonly stone: StoneBatch[] = [];
  readonly bones = {} as Record<BoneName, THREE.Group>;
  readonly grasp:StoneGrasp;
  readonly material: THREE.ShaderMaterial;
  readonly shellMaterial: THREE.ShaderMaterial;
  /**
   * The mountain: a continuous shell of rock over the kneeling body, pre-fractured into slabs
   * that slough off when it wakes. While it is intact the body underneath is not drawn.
   */
  readonly shell: { mesh: THREE.Mesh; inside: THREE.Mesh; out: THREE.Vector3; speed: number; delay: number; spin: number; gone: boolean }[] = [];
  readonly shellGroup = new THREE.Group();
  private readonly interiors = new THREE.Group();
  /** The ruined Fifth Voice as it shows on the dormant summit. */
  readonly summitSpire = new THREE.Group();
  shellIntact = true;
  ground?: {solidWhileAsleep(sleeping:boolean):void};
  /** `open`: the fight says this core can be hurt right now (it burns signal-blue; a shut one is a dull ember). */
  readonly cores: CoreMineral[] = [];
  readonly spire: THREE.Group;
  private eyeMat: THREE.MeshBasicMaterial;
  /** 0 = stone-dead mountain, 1 = fully awake (veins, eyes, cores lit). */
  awake = 0;
  heat = 1;
  private pose: Pose = structuredClone(POSE_DORMANT);
  private geos: THREE.BufferGeometry[] = [];

  constructor() {
    this.material = makeRockMaterial({ ...ROCK_PALETTES.sleeper, vein: 0xff6a22 }, { groundShadow: false });
    this.material.uniforms.uLocalTex.value = 1;
    this.material.uniforms.uFacet.value = 0.45;
    this.shellMaterial = makeRockMaterial({ ...ROCK_PALETTES.sleeper, dust: 0xa58a6c, dustAmount: 0.95 }, { groundShadow: false, side: THREE.DoubleSide });
    this.shellMaterial.uniforms.uLocalTex.value = 1;
    this.shellMaterial.uniforms.uFacet.value = 0.3;
    this.eyeMat = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });

    // A few shared boulder shapes; every chunk is a scaled instance with its own texture offset.
    for (let i = 0; i < 7; i++) this.geos.push(buildBoulderGeometry(900 + i * 17, { detail: 12, blocky: 4.2, strata: 0.035 }));

    this.buildSkeleton();
    this.buildBody();
    this.spire = this.buildCrownSpire();
    this.buildCores();
    this.buildShell();
    this.grasp=new StoneGrasp(this.bones,(parent,w,h,d)=>this.chunk(parent,0,0,0,w,h,d));
    this.applyPose(this.pose);
    this.setShellIntact(true);
    if (!skipCut('sleeper')) {
      this.root.updateMatrixWorld(true);
      this.stone.push(new StoneBatch(this.root,this.material,'Sleeper • body'));
      this.stone.push(new StoneBatch(this.root,this.shellMaterial,'Sleeper • shell'));
      insetQuartz(this.root,this.stone[0].mesh,this.cores);
    }
  }

  private bone(name: BoneName, parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    g.rotation.order = 'YXZ';
    parent.add(g);
    this.bones[name] = g;
    return g;
  }

  private buildSkeleton() {
    const D = DIM;
    const pelvis = this.bone('pelvis', this.root, 0, STAND_HIP, 0);
    const spine = this.bone('spine', pelvis, 0, D.pelvisH * 0.5, 0);
    const chest = this.bone('chest', spine, 0, D.abdomen, 0);
    this.bone('head', chest, 0, D.chest + 2 * S, -3 * S);
    for (const side of [1, -1] as const) {
      const L = side === 1 ? 'L' : 'R';
      // +x is the creature's right; "L" limbs sit at -x. Keep the naming consistent with that.
      const sx = side === 1 ? -1 : 1;
      const arm = this.bone(`arm${L}` as BoneName, chest, sx * D.shoulderW, D.chest * 0.78, 0);
      const fore = this.bone(`fore${L}` as BoneName, arm, 0, -D.upperArm, 0);
      this.bone(`hand${L}` as BoneName, fore, 0, -D.forearm, 0);
      const thigh = this.bone(`thigh${L}` as BoneName, pelvis, sx * D.hipW, -D.pelvisH * 0.2, 0);
      const shin = this.bone(`shin${L}` as BoneName, thigh, 0, -D.thigh, 0);
      this.bone(`foot${L}` as BoneName, shin, 0, -D.shin, 0);
    }
  }

  private chunkCount = 0;
  /** Add one rock mass to a bone. Size is full extents; rot is Euler XYZ. */
  private chunk(
    parent: THREE.Object3D, x: number, y: number, z: number, sx: number, sy: number, sz: number,
    rot: [number, number, number] = [0, 0, 0], mat: THREE.Material = this.material,
  ): THREE.Mesh {
    const n = this.chunkCount++;
    const src = this.geos[n % this.geos.length];
    const geo = src.clone();
    geo.userData.gridFaces = 12;
    geo.scale(sx / 2, sy / 2, sz / 2);
    geo.computeVertexNormals();
    const count = geo.getAttribute('position').count;
    const off = new Float32Array(count * 3);
    const ox = (n * 37.7) % 211, oy = (n * 13.3) % 97, oz = (n * 71.1) % 173;
    for (let i = 0; i < count; i++) {
      off[i * 3] = ox; off[i * 3 + 1] = oy; off[i * 3 + 2] = oz;
    }
    geo.setAttribute('aTexOff', new THREE.BufferAttribute(off, 3));
    const m = new THREE.Mesh(geo, mat);
    m.userData.rock = true;
    m.position.set(x, y, z);
    m.rotation.set(rot[0], rot[1], rot[2]);
    m.castShadow = false;
    m.receiveShadow = false;
    m.frustumCulled = false;
    parent.add(m);
    return m;
  }

  private buildBody() {
    const D = DIM;
    const b = this.bones;
    const c = (p: THREE.Object3D, x: number, y: number, z: number, sx: number, sy: number, sz: number, r?: [number, number, number]) =>
      this.chunk(p, x * S, y * S, z * S, sx * S, sy * S, sz * S, r);

    // Pelvis: a wide wedge with hip blocks.
    c(b.pelvis, 0, 0, 0, 36, 17, 24);
    c(b.pelvis, -14, -3, 1, 15, 15, 19, [0, 0.2, 0.1]);
    c(b.pelvis, 14, -3, 1, 15, 15, 19, [0, -0.2, -0.1]);
    c(b.pelvis, 0, -6, -6, 16, 12, 12, [0.3, 0, 0]);
    // Abdomen: stacked slabs narrowing to the waist, like a column of bedded stone.
    c(b.spine, 0, 4, 0, 30, 11, 21, [0, 0.1, 0]);
    c(b.spine, 0, 12, -0.5, 26, 10, 19, [0, -0.15, 0.04]);
    c(b.spine, 0, 20, -1, 30, 10, 21, [0.05, 0.1, -0.03]);
    // Chest: the great mass. Broad plates front and back, shoulder ridges.
    c(b.chest, 0, 10, 0, 50, 24, 29, [0.06, 0, 0]);
    c(b.chest, 0, 22, 1, 58, 15, 27, [0.02, 0, 0]);
    // The breast is a cleft. The pair lean away from the sternum so
    // each crystal faces the opposite rib across a clear inner bevel.
    c(b.chest, -13, 12, -12.65, 21, 21, 10, [0.1, -BREAST_BANK, 0.06]);
    c(b.chest, 13, 12, -12.65, 21, 21, 10, [0.1, BREAST_BANK, -0.06]);
    c(b.chest, 0, 13, 12.5, 40, 26, 9, [-0.12, 0, 0]);
    c(b.chest, -27, 23, 0, 20, 17, 23, [0, 0, 0.35]);
    c(b.chest, 27, 23, 0, 20, 17, 23, [0, 0, -0.35]);
    // Spinal ridge: a row of upthrust fins down the back.
    for (let i = 0; i < 5; i++) c(b.chest, (i % 2 ? 1.5 : -1.5), 2 + i * 6.2, 16.5 - i * 0.5, 7 + (i % 3) * 2, 9, 9 - i * 0.6, [-0.5, 0.2 * (i % 2 ? 1 : -1), 0]);
    for (let i = 0; i < 3; i++) c(b.spine, 0, 3 + i * 7, 12, 6, 8, 7, [-0.4, 0, 0]);
    // Neck + head: a blunt wedge, heavy brow, no jaw. It has a face only if you look for one.
    c(b.chest, 0, 27, -2, 16, 9, 15);
    c(b.head, 0, 7, 0, 19, 16, 21, [0.08, 0, 0]);
    c(b.head, 0, 12.5, -5.5, 21, 6.5, 12, [0.34, 0, 0]);   // brow
    c(b.head, 0, 2.5, -7.5, 13, 8, 8, [-0.2, 0, 0]);        // muzzle slab
    c(b.head, -8.5, 6, 1, 6, 13, 16, [0, 0, 0.14]);
    c(b.head, 8.5, 6, 1, 6, 13, 16, [0, 0, -0.14]);
    // Eyes: deep sockets under the brow that kindle when it wakes.
    for (const sx of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(1.5 * S, 12, 8), this.eyeMat);
      eye.position.set(sx * 5.2 * S, 8.6 * S, -9.6 * S);
      eye.scale.set(1.5, 0.55, 0.6);
      eye.frustumCulled = false;
      b.head.add(eye);
    }

    for (const L of ['L', 'R'] as const) {
      const sx = L === 'L' ? -1 : 1;
      const arm = b[`arm${L}` as BoneName];
      const fore = b[`fore${L}` as BoneName];
      const hand = b[`hand${L}` as BoneName];
      const thigh = b[`thigh${L}` as BoneName];
      const shin = b[`shin${L}` as BoneName];
      const foot = b[`foot${L}` as BoneName];
      // Shoulder boss + upper arm (two masses) + elbow
      c(arm, sx * 1, 1, 0, 21, 19, 22, [0, 0, sx * 0.2]);
      c(arm, 0, -12, 0, 15, 20, 16, [0, sx * 0.3, 0]);
      c(arm, 0, -26, 0.5, 13, 16, 14, [0.1, 0, 0]);
      c(fore, 0, 0, 0, 14, 12, 15);
      // Forearm flares toward the wrist: a club.
      c(fore, 0, -11, -0.5, 14, 18, 15, [0, sx * 0.2, 0]);
      c(fore, 0, -25, -1, 18, 18, 19, [0.05, 0, 0]);
      // Fist: a boulder with knuckle blocks.
      c(hand, 0, -5, -1, 19, 15, 20);
      for (let k = 0; k < 3; k++) c(hand, (k - 1) * 6, -11.5, -5, 6, 8, 9, [0.3, 0, 0]);
      // Thigh (two masses), knee cap
      c(thigh, 0, -8, 0, 20, 22, 21, [0, sx * 0.15, 0]);
      c(thigh, 0, -23, -0.5, 17, 18, 18);
      c(shin, 0, 0, -2, 16, 13, 17, [0.2, 0, 0]);
      // Shin: column that widens to the ankle, with a greave plate on the front.
      c(shin, 0, -13, 0, 14, 20, 15, [0, sx * 0.25, 0]);
      c(shin, 0, -26, 0, 17, 14, 17);
      c(shin, 0, -16, -6, 11, 22, 6, [0.08, 0, 0]);
      // Foot: a long slab with a heel block.
      c(foot, 0, -3, -7, 19, 9, 31, [0, 0, 0]);
      c(foot, 0, -1, 6, 15, 11, 13, [0, 0, 0]);
    }
    void D;
  }

  /** The Fifth Voice: a broken signal spire growing out of its shoulders like a crown. */
  private buildCrownSpire(): THREE.Group {
    const g = new THREE.Group();
    const b = this.bones.chest;
    g.position.set(0, DIM.chest * 0.9, 9 * S);
    g.rotation.x = -0.28;
    b.add(g);
    this.addShafts(g);
    return g;
  }

  private addShafts(g: THREE.Group) {
    const stone = this.material;
    const shaft = (h: number, r0: number, r1: number, x: number, z: number, tilt: number, ry: number) => {
      const geo = new THREE.CylinderGeometry(r1, r0, h, 7, 6);
      const pos = geo.getAttribute('position');
      const rng = mulberry32(Math.round(h * 100));
      for (let i = 0; i < pos.count; i++) {
        const k = 1 + (rng() - 0.5) * 0.14;
        pos.setXYZ(i, pos.getX(i) * k, pos.getY(i), pos.getZ(i) * k);
      }
      geo.translate(0, h / 2, 0);
      geo.computeVertexNormals();
      const off = new Float32Array(pos.count * 3).fill(31.7);
      geo.setAttribute('aTexOff', new THREE.BufferAttribute(off, 3));
      const m = new THREE.Mesh(geo, stone);
      m.userData.rock = true;
      m.position.set(x, 0, z);
      m.rotation.set(tilt, ry, 0, 'YXZ');
      m.frustumCulled = false;
      g.add(m);
      return m;
    };
    shaft(34 * S, 3.4 * S, 0.9 * S, 0, 0, 0, 0);
    shaft(19 * S, 2.4 * S, 0.7 * S, -5 * S, 1 * S, 0.22, 1.3);
    shaft(15 * S, 2.1 * S, 0.5 * S, 5.5 * S, 0.5 * S, 0.3, -1.4);
    shaft(10 * S, 1.8 * S, 0.5 * S, 1 * S, 4 * S, 0.35, 3.1);
  }

  /**
   * Every rock chunk that rides on a bone, as points in that bone's own space. The fight builds its
   * collision from these, so what stops a foot or a camera is the stone on screen.
   */
  rockPoints(bone: BoneName, step = 1): Float32Array[] {
    const bones = new Set<THREE.Object3D>(Object.values(this.bones));
    const out: Float32Array[] = [];
    const v = new THREE.Vector3();
    const walk = (o: THREE.Object3D, parent: THREE.Matrix4) => {
      for (const ch of o.children) {
        if (bones.has(ch)||ch.userData.finger) continue;
        ch.updateMatrix();
        const local = parent.clone().multiply(ch.matrix);
        const mesh = ch as THREE.Mesh;
        if (mesh.isMesh && ch.userData.rock) {
          const pos = mesh.geometry.getAttribute('position');
          const arr = new Float32Array(Math.ceil(pos.count / step) * 3);
          for (let i = 0, k = 0; i < pos.count; i += step, k += 3) {
            v.fromBufferAttribute(pos, i).applyMatrix4(local);
            arr[k] = v.x; arr[k + 1] = v.y; arr[k + 2] = v.z;
          }
          out.push(arr);
        }
        walk(ch, local);
      }
    };
    walk(this.bones[bone], new THREE.Matrix4());
    return out;
  }

  private buildCores() {
    for(const def of SLEEPER_CORES){
      const mineral=new CoreMineral(def,this.cores.length);
      if(def.bone==='chest')mineral.mesh.rotation.y=Math.sign(def.pos[0])*BREAST_BANK;
      this.bones[def.bone].add(mineral.mesh);
      this.cores.push(mineral);
    }
  }

  /** Height of the mountain shell above the root at a local point (metres; may be negative). */
  static shellHeight(x: number, z: number): number {
    return ridgeHeight(x,z);
  }

  private buildShell() {
    const cell=CELL, x0=X0, z0=Z0;
    const {nx,nz,h:H}=ridgeSurvey();
    const hAt = (i: number, j: number) => H[Math.min(nz - 1, Math.max(0, j)) * nx + Math.min(nx - 1, Math.max(0, i))];

    // Fracture pattern: Voronoi cells, smaller near the summit.
    const rng = mulberry32(4242);
    const seeds: { x: number; z: number; quads: number[] }[] = [];
    for (let i = 0; i < 34; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.pow(rng(), 0.75) * 100;
      seeds.push({ x: Math.cos(a) * r, z: 8 + Math.sin(a) * r * 1.05, quads: [] });
    }
    const FLOOR = TOE;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        if (Math.max(hAt(i, j), hAt(i + 1, j), hAt(i, j + 1), hAt(i + 1, j + 1)) < FLOOR) continue;
        const cx = x0 + (i + 0.5) * cell, cz = z0 + (j + 0.5) * cell;
        // jitter the lookup so fracture lines are ragged
        const jx = cx + noise2(cx / 9, cz / 9, 23) * 5, jz = cz + noise2(cx / 9 + 40, cz / 9, 23) * 5;
        let best = 0, bd = 1e9;
        for (let s = 0; s < seeds.length; s++) {
          const d = (jx - seeds[s].x) ** 2 + (jz - seeds[s].z) ** 2;
          if (d < bd) { bd = d; best = s; }
        }
        seeds[best].quads.push(j * nx + i);
      }
    }
    for (const seed of seeds) {
      if (seed.quads.length === 0) continue;
      const map = new Map<number, number>();
      const pos: number[] = [], nor: number[] = [], dust: number[] = [], idx: number[] = [];
      let sx = 0, sy = 0, sz = 0;
      const vert = (i: number, j: number) => {
        const key = j * nx + i;
        let id = map.get(key);
        if (id !== undefined) return id;
        id = pos.length / 3;
        const x = x0 + i * cell, z = z0 + j * cell, y = Math.max(hAt(i, j), FLOOR - 6);
        pos.push(x, y, z);
        const gx = (hAt(i + 1, j) - hAt(i - 1, j)) / (2 * cell), gz = (hAt(i, j + 1) - hAt(i, j - 1)) / (2 * cell);
        const il = 1 / Math.hypot(gx, 1, gz);
        nor.push(-gx * il, il, -gz * il);
        dust.push((1-smoothstep(-56,-24,y+noise2(x/14,z/14,29)*12))*.46);
        sx += x; sy += y; sz += z;
        map.set(key, id);
        return id;
      };
      for (const q of seed.quads) {
        const i = q % nx, j = (q / nx) | 0;
        const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
        idx.push(a, c, b, b, c, d);
      }
      const n = pos.length / 3;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      geo.setAttribute('aDust', new THREE.Float32BufferAttribute(dust, 1));
      geo.setAttribute('aTexOff', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, this.shellMaterial);
      mesh.frustumCulled = false;
      this.shellGroup.add(mesh);
      const inside=ridgeBreak(mesh);
      this.interiors.add(inside);
      const cx = sx / n, cy = sy / n, cz = sz / n - 8;
      const l = Math.hypot(cx, cz) || 1;
      this.shell.push({
        mesh, inside, out: new THREE.Vector3(cx / l, 0, cz / l),
        speed: 5 + rng() * 6,
        // The summit cracks first; the skirts go last.
        delay: clamp01(1 - (cy + 40) / 170) * 5.5 + rng() * 1.2,
        spin: (rng() - 0.5) * 0.25, gone: false,
      });
    }
    // The dormant batch ends before the first of the fresh faces.
    this.shellGroup.add(this.interiors);
    this.root.add(this.shellGroup);

    // The broken spire that crowns the summit: the one thing on the mountain that was built.
    this.addShafts(this.summitSpire);
    const sy = SleeperRig.shellHeight(3, 14);
    this.summitSpire.position.set(3, sy - 6, 14);
    this.summitSpire.rotation.set(-0.16, 0.4, 0.1);
    this.root.add(this.summitSpire);
  }

  // -------------------------------------------------------------------------------------------

  applyPose(p: Pose) {
    const b = this.bones;
    b.pelvis.position.y = p.hipY;
    b.pelvis.position.z = p.hipZ ?? 0;
    for (const k of Object.keys(b) as BoneName[]) {
      const r = p[k];
      if (r) b[k].rotation.set(r[0], r[1], r[2]);
    }
  }

  /** Blend between two poses into the live pose and apply it. */
  blendPose(a: Pose, b: Pose, t: number) {
    const k = easeInOutCubic(clamp01(t));
    const out = this.pose;
    out.hipY = lerp(a.hipY, b.hipY, k);
    out.hipZ = lerp(a.hipZ ?? 0, b.hipZ ?? 0, k);
    for (const name of Object.keys(this.bones) as BoneName[]) {
      const ra = a[name] ?? [0, 0, 0];
      const rb = b[name] ?? [0, 0, 0];
      out[name] = [lerp(ra[0], rb[0], k), lerp(ra[1], rb[1], k), lerp(ra[2], rb[2], k)];
    }
    this.applyPose(out);
  }

  /** World position of a core (for hit zones, aim assist, VFX). */
  corePos(i: number, out: THREE.Vector3): THREE.Vector3 {
    return this.cores[i].mesh.getWorldPosition(out);
  }

  /** Intact: the mountain. Not intact: slabs are free to fall and the body is drawn. */
  setShellIntact(v: boolean) {
    this.shellIntact = v;
    this.interiors.visible = !v;
    this.ground?.solidWhileAsleep(v);
    this.bones.pelvis.visible = !v;
    this.summitSpire.visible = v;
    if (v) {
      this.shellGroup.visible = true;
      this.shellGroup.quaternion.identity();
      this.shellGroup.position.set(0,0,0);
      for (const c of this.shell) {
        c.mesh.position.set(0, 0, 0);
        c.mesh.rotation.set(0, 0, 0);
        c.mesh.visible = c.inside.visible = true;
        c.gone = false;
      }
    }
  }

  /** Slough the mountain off. Call every frame with seconds since waking began. */
  updateShell(t: number, _dt: number) {
    let left = 0;
    for (const c of this.shell) {
      if (c.gone) continue;
      left++;
      if (shedSlab(c.mesh,c.inside,c.out,c.speed,c.spin,c.delay,t)) {
        c.mesh.visible = c.inside.visible = false;
        c.gone = true;
      }
    }
    if (left === 0) this.shellGroup.visible = false;
    return left;
  }

  update(_dt: number, time: number) {
    this.root.updateMatrixWorld(true);
    for (const batch of this.stone) batch.update();
    const a = this.awake;
    const flash=G.ui?.settings?.flash??1;
    const signal=this.material.uniforms.uStoneFlash;
    if(signal)signal.value=flash;
    this.material.uniforms.uVeinGlow.value = a * this.heat * (0.62 + flash*0.069*Math.sin(time*1.7));
    const flick = 1 + flash*.052*Math.sin(time*6.5);
    this.eyeMat.color.setRGB(3.8*a*flick,1.48*a*flick,.42*a);
    for(const c of this.cores)c.update(_dt,time,a,flash);
  }
}
