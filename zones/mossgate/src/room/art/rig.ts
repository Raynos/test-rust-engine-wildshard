// Rigs for everything that moves: a handful of bones, rigid-skinned low-poly
// parts, an ink outline, and poses made in code (no animation files).
import * as THREE from 'three';
import { BODIES } from '../render/contact.ts';
import { castShadow } from '../../cuts/engine.ts';
import { outlineMaterial, toon } from '../render/toon.ts';
import type { ToonMaterial } from '../render/toon.ts';
import type { Geo } from './geo.ts';

export interface BoneDef {
  name: string;
  /** index of the parent bone, -1 for the root */
  parent: number;
  /** rest position in model space */
  at: [number, number, number];
}

/** Floats per bone in a pose: rotation xyz (radians, YXZ order), then offset xyz from rest. */
export const PF = 6;
const TAU = Math.PI * 2;

export type RigMat = ToonMaterial;

export class Rig {
  readonly root = new THREE.Group();
  readonly bones: THREE.Bone[] = [];
  readonly mesh: THREE.SkinnedMesh;
  readonly outline: THREE.SkinnedMesh | null = null;
  readonly mat: RigMat;
  /** the pose being written this frame */
  readonly pose: Float32Array;
  /** the pose on screen (follows `pose`) */
  private shown: Float32Array;
  private rest: THREE.Vector3[] = [];
  private names = new Map<string, number>();
  private first = true;
  /** half the body's width on the ground */
  readonly girth: number;
  /** flash colour strength, decays by itself */
  flash = 0;
  private flashRate = 8;

  constructor(defs: BoneDef[], geo: Geo | THREE.BufferGeometry, opts: { outline?: number; outlineColor?: number; rim?: number; shadow?: boolean; mat?: RigMat } = {}) {
    for (let i = 0; i < defs.length; i++) {
      const d = defs[i];
      const b = new THREE.Bone();
      b.name = d.name;
      b.rotation.order = 'YXZ';
      const p = d.parent >= 0 ? defs[d.parent].at : [0, 0, 0];
      b.position.set(d.at[0] - p[0], d.at[1] - p[1], d.at[2] - p[2]);
      this.rest.push(b.position.clone());
      if (d.parent >= 0) this.bones[d.parent].add(b); else this.root.add(b);
      this.bones.push(b);
      this.names.set(d.name, i);
    }
    this.pose = new Float32Array(defs.length * PF);
    this.shown = new Float32Array(defs.length * PF);
    const g = (geo as Geo).build ? (geo as Geo).build({ smooth: true }) : (geo as THREE.BufferGeometry);
    this.mat = opts.mat ?? toon({ vertexColors: true, rim: opts.rim ?? 0.35 });
    // the living are always painted, even where the land around them is still a drawing (render/look.ts)
    this.mat.defines = { ...this.mat.defines, ALIVE: '' };
    this.root.updateMatrixWorld(true);
    // how wide it stands, for the wash of shadow under it (render/contact.ts)
    g.computeBoundingBox();
    const bb = g.boundingBox;
    this.girth = bb ? Math.min(bb.max.x - bb.min.x, bb.max.z - bb.min.z) * 0.5 : 0.4;
    BODIES.add(this);
    const skeleton = new THREE.Skeleton(this.bones);
    this.mesh = new THREE.SkinnedMesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.root.add(this.mesh);
    this.mesh.bind(skeleton, new THREE.Matrix4());
    if (opts.shadow ?? true) castShadow(this.mesh);
    if (opts.outline !== 0) {
      this.outline = new THREE.SkinnedMesh(g, outlineMaterial(opts.outlineColor ?? 0x2b2118, opts.outline ?? 0.016, true));
      this.outline.frustumCulled = false;
      this.root.add(this.outline);
      this.outline.bind(skeleton, new THREE.Matrix4());
    }
  }

  bone(name: string): THREE.Bone { return this.bones[this.names.get(name)!]; }
  index(name: string): number { return this.names.get(name)!; }

  /** Start a fresh pose for this frame. */
  clear(): void { this.pose.fill(0); }

  r(bone: number, x: number, y = 0, z = 0): void { const k = bone * PF; this.pose[k] += x; this.pose[k + 1] += y; this.pose[k + 2] += z; }
  p(bone: number, x: number, y: number, z: number): void { const k = bone * PF + 3; this.pose[k] += x; this.pose[k + 1] += y; this.pose[k + 2] += z; }
  /** Overwrite a bone's rotation, blended by w. */
  set(bone: number, x: number, y: number, z: number, w = 1): void {
    const k = bone * PF, q = this.pose;
    q[k] += (x - q[k]) * w; q[k + 1] += (y - q[k + 1]) * w; q[k + 2] += (z - q[k + 2]) * w;
  }

  /** Move the shown pose toward the written one (rate per second; Infinity snaps) and put it on the bones. */
  apply(dt: number, rate = 18): void {
    const k = this.first || !isFinite(rate) ? 1 : 1 - Math.exp(-rate * dt);
    this.first = false;
    const s = this.shown, q = this.pose;
    for (let i = 0; i < s.length; i++) {
      let d = q[i] - s[i];
      // rotations take the short way round, so a full turn (a roll, a spin) ends cleanly
      if (i % PF < 3 && (d > Math.PI || d < -Math.PI)) { d -= Math.round(d / TAU) * TAU; s[i] = q[i] - d; }
      s[i] += d * k;
    }
    for (let i = 0; i < this.bones.length; i++) {
      const b = this.bones[i], o = i * PF, r = this.rest[i];
      b.rotation.set(s[o], s[o + 1], s[o + 2]);
      b.position.set(r.x + s[o + 3], r.y + s[o + 4], r.z + s[o + 5]);
    }
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * this.flashRate);
      this.mat.uniforms.uFlash.value.w = Math.min(1, this.flash);
    }
  }
  snap(): void { this.first = true; }

  /** Flash the whole body a colour (hits: white; fire: orange). */
  hitFlash(r = 1, g = 1, b = 1, strength = 1, rate = 8): void {
    this.mat.uniforms.uFlash.value.set(r, g, b, strength);
    this.flash = strength;
    this.flashRate = rate;
  }

  setVisible(v: boolean): void { this.root.visible = v; }

  dispose(): void {
    BODIES.delete(this);
    this.root.removeFromParent();
    this.mat.dispose();
    (this.outline?.material as THREE.Material | undefined)?.dispose();
    this.mesh.skeleton.dispose();
  }
}

// ---------------------------------------------------------------- clips
export type V3 = [number, number, number];
export interface Key {
  t: number;
  /** bone index → rotation */
  r?: Record<number, V3>;
  /** bone index → offset */
  p?: Record<number, V3>;
}
interface Track { bone: number; off: number; times: number[]; vals: V3[] }
export interface Clip { dur: number; tracks: Track[] }

/** Compile keyframes. A bone only needs to appear in the keys where it changes. */
export function clip(keys: Key[]): Clip {
  const tracks = new Map<string, Track>();
  let dur = 0;
  for (const k of keys) {
    dur = Math.max(dur, k.t);
    for (const [kind, rec] of [['r', k.r], ['p', k.p]] as const) {
      if (!rec) continue;
      for (const b in rec) {
        const id = kind + b;
        let tr = tracks.get(id);
        if (!tr) tracks.set(id, (tr = { bone: +b, off: kind === 'r' ? 0 : 3, times: [], vals: [] }));
        tr.times.push(k.t); tr.vals.push(rec[b]);
      }
    }
  }
  return { dur, tracks: [...tracks.values()] };
}

/** Lay a clip over the pose at time t. w blends it in (0..1). */
export function play(rig: Rig, c: Clip, t: number, w = 1): void {
  const q = rig.pose;
  for (const tr of c.tracks) {
    const n = tr.times.length;
    let i = 0;
    while (i < n - 1 && tr.times[i + 1] <= t) i++;
    const a = tr.vals[i];
    let x = a[0], y = a[1], z = a[2];
    if (i < n - 1 && t > tr.times[i]) {
      const b = tr.vals[i + 1];
      let u = (t - tr.times[i]) / (tr.times[i + 1] - tr.times[i]);
      u = u * u * (3 - 2 * u);
      x += (b[0] - x) * u; y += (b[1] - y) * u; z += (b[2] - z) * u;
    }
    const k = tr.bone * PF + tr.off;
    q[k] += (x - q[k]) * w; q[k + 1] += (y - q[k + 1]) * w; q[k + 2] += (z - q[k + 2]) * w;
  }
}
