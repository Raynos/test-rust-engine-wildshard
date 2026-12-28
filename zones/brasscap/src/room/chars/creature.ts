// What every creature shares: the body the game drives (speed, turn, one-shot
// acts, flinch, die), the act curve, the flinch spring, and the lofts their
// hides are built from. The animals themselves are in creatures.ts and
// steed.ts.
import * as THREE from 'three';
import { makeLit } from '../render/lit.ts';
import type { MeshBuilder, Col, Skin } from './build.ts';
import { Rig } from './rig.ts';
import type { BoneDef } from './rig.ts';

export type CreatureAct = 'bite' | 'claw' | 'sting' | 'tail' | 'leap' | 'slam' | 'spit' | 'roar' | 'swoop' | 'rear';

export interface Creature {
  readonly root: THREE.Group;
  readonly mesh: THREE.SkinnedMesh;
  readonly material: THREE.ShaderMaterial;
  readonly rig: Rig;
  /** Unscaled hit capsule: feet at the root, this tall, this wide. */
  readonly height: number;
  readonly radius: number;
  /** Where a rider sits (horses). */
  readonly seat?: THREE.Object3D;
  /** Horizontal speed, m/s (unscaled world speed). */
  speed: number;
  /** Yaw rate, rad/s: bodies bend and bank into turns. */
  turn: number;
  /** Off the ground (leaping, flying). */
  airborne: boolean;
  /** 0 above ground .. 1 fully under (wyrms). */
  sunk: number;
  /** Per-creature phase offset so packs don't move in step. */
  seed: number;
  dead: boolean;
  /** Play a one-shot: anticipate for `windup`, strike, settle for `recover`. */
  act(name: CreatureAct, windup: number, recover: number): void;
  flinch(strength: number): void;
  die(): void;
  update(dt: number): void;
  /** World position of the head / mouth. */
  head(out: THREE.Vector3): THREE.Vector3;
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Loft along z: rings are [z, y, halfWidth, halfHeight]. */
export function zloft(m: MeshBuilder, rings: { z: number; y: number; w: number; h: number; col: Col; skin: Skin; gloss?: number }[], sides = 6, phase = 0): void {
  m.push().rotate(Math.PI / 2, 0, 0);
  m.loft(
    rings.map((r) => ({ p: [0, r.z, -r.y] as [number, number, number], rx: r.w, rz: r.h, col: r.col, skin: r.skin, gloss: r.gloss ?? 0 })),
    sides,
    true,
    true,
    phase,
  );
  m.pop();
}

/**
 * A hide along z: like zloft, but each ring carries three colours, the back, the
 * flank and the belly, so an animal is darker above and pale below without a
 * second piece. Rings run tail to head; the ends should be small (they are open).
 */
export function hide(m: MeshBuilder, rings: { z: number; y: number; w: number; h: number; col: Col; back?: Col; belly?: Col; skin: Skin; gloss?: number }[], sides = 8): void {
  m.push().rotate(Math.PI / 2, 0, 0);
  const rows = rings.map((r) => {
    const row: { p: [number, number, number]; col: Col; gloss: number; skin: Skin }[] = [];
    for (let i = 0; i < sides; i++) {
      const a = ((i + 0.5) / sides) * Math.PI * 2;
      const dn = Math.sin(a); // +1 is straight down
      const col = dn > 0.6 ? (r.belly ?? r.col) : dn < -0.6 ? (r.back ?? r.col) : r.col;
      row.push({ p: [Math.cos(a) * r.w, r.z, -r.y + dn * r.h], col, gloss: r.gloss ?? 0, skin: r.skin });
    }
    return row;
  });
  m.grid(rows, true, false);
  m.pop();
}

export abstract class Base implements Creature {
  root = new THREE.Group();
  mesh!: THREE.SkinnedMesh;
  material!: THREE.ShaderMaterial;
  rig!: Rig;
  height = 1;
  radius = 0.4;
  seat?: THREE.Object3D;
  speed = 0;
  turn = 0;
  airborne = false;
  sunk = 0;
  seed = 0;
  dead = false;
  protected t = 0;
  protected phase = 0;
  protected actName: CreatureAct | null = null;
  protected actT = 0;
  protected actWind = 0.4;
  protected actRec = 0.4;
  protected flinchV = 0;
  protected flinchX = 0;
  protected deadT = 0;
  protected headBone = 0;
  protected headOff = new THREE.Vector3();

  protected finish(m: MeshBuilder, bones: BoneDef[], tint = 0.7): void {
    this.rig = new Rig(bones);
    this.material = makeLit({ wrap: 0.2, rim: 0.4, side: THREE.DoubleSide });
    this.material.uniforms.uTint!.value.setScalar(tint);
    this.mesh = new THREE.SkinnedMesh(m.geometry({ skinned: true }), this.material);
    this.mesh.frustumCulled = false;
    this.root.add(this.rig.root);
    this.root.add(this.mesh);
    this.mesh.bind(this.rig.skeleton);
  }

  act(name: CreatureAct, windup: number, recover: number): void {
    this.actName = name;
    this.actT = 0;
    this.actWind = Math.max(0.05, windup);
    this.actRec = Math.max(0.1, recover);
  }

  flinch(strength: number): void {
    this.flinchV += 9 * strength;
  }

  die(): void {
    this.dead = true;
    this.deadT = 0;
    this.actName = null;
  }

  head(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.headOff).applyMatrix4(this.rig.bones[this.headBone]!.matrixWorld);
  }

  /** Anticipation `a` (0..1 through the windup) and strike `s` (snaps to 1, settles through the recover). */
  protected curve(dt: number): { name: CreatureAct | null; a: number; s: number; u: number } {
    if (!this.actName) return { name: null, a: 0, s: 0, u: 0 };
    this.actT += dt;
    const t = this.actT;
    const name = this.actName;
    if (t < this.actWind) {
      const k = t / this.actWind;
      return { name, a: k * k * (3 - 2 * k), s: 0, u: k * 0.5 };
    }
    const v = (t - this.actWind) / this.actRec;
    if (v >= 1) {
      this.actName = null;
      return { name: null, a: 0, s: 0, u: 1 };
    }
    return { name, a: 0, s: Math.min(1, (t - this.actWind) / 0.06) * (1 - smooth(0.2, 1, v)), u: 0.5 + v * 0.5 };
  }

  protected common(dt: number): void {
    this.t += dt;
    // a kicked spring for flinches
    this.flinchV += (-this.flinchX * 160 - this.flinchV * 14) * dt;
    this.flinchX += this.flinchV * dt;
    if (this.dead) this.deadT += dt;
    const f = this.material.uniforms.uFlash!;
    f.value = Math.max(0, f.value - dt * 7);
  }

  abstract update(dt: number): void;
}
