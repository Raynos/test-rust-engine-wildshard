/**
 * Each character shares its geometry with others of the same cut. A mesh
 * starts with one joint per vertex. Tailored rigs blend across the seams.
 */
import { Bone, Euler, Object3D, Skeleton, SkinnedMesh, Vector3 } from 'three';
import type { BufferGeometry, ShaderMaterial } from 'three';
import { MeshBuilder } from '../util/meshBuilder.ts';
import { makePropMaterial } from '../render/materials.ts';
import { LAYER_SHADOW } from '../../cuts/engine.ts';
import { DoubleSide } from 'three';

/** Bodies of the same kind share one geometry. */
const GEO_CACHE = new Map<string, BufferGeometry>();

export interface BoneSpec {
  name: string;
  parent: string | null;
  /** Bind position in model space. */
  pos: [number, number, number];
}

type BuildRig = (b: MeshBuilder, bone: (name: string) => number) => void;
type FinishRig = (g: BufferGeometry) => void;
type RigOptions = { doubleSided?: boolean; cacheKey?: string; finish?: FinishRig };

export class Rig {
  readonly root = new Object3D();
  readonly mesh: SkinnedMesh;
  readonly bones: Bone[] = [];
  readonly material: ShaderMaterial;
  private index = new Map<string, number>();
  /** Bind positions in model space, per bone. */
  readonly bind: Vector3[] = [];
  private restLocal: Vector3[] = [];

  private cached = false;

  constructor(specs: BoneSpec[], build: BuildRig, opts: RigOptions = {}) {
    specs.forEach((s, i) => this.index.set(s.name, i));
    for (const s of specs) {
      const b = new Bone();
      b.name = s.name;
      this.bones.push(b);
      this.bind.push(new Vector3(...s.pos));
    }
    specs.forEach((s, i) => {
      const b = this.bones[i];
      if (s.parent) {
        const pi = this.index.get(s.parent)!;
        this.bones[pi].add(b);
        b.position.copy(this.bind[i]).sub(this.bind[pi]);
      } else {
        b.position.copy(this.bind[i]);
      }
      this.restLocal.push(b.position.clone());
    });
    const geo = this.geometry(build, opts);
    this.cached = !!opts.cacheKey;
    this.material = makePropMaterial(opts.doubleSided === false ? {} : { side: DoubleSide });
    this.mesh = new SkinnedMesh(geo, this.material);
    for (let i = 0; i < specs.length; i++) if (!specs[i].parent) this.mesh.add(this.bones[i]);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new Skeleton(this.bones));
    this.mesh.frustumCulled = false;
    this.mesh.layers.enable(LAYER_SHADOW);
    this.root.add(this.mesh);
  }

  private geometry(build: BuildRig, opts: RigOptions): BufferGeometry {
    let geo = opts.cacheKey ? GEO_CACHE.get(opts.cacheKey) : undefined;
    if (!geo) {
      const mb = new MeshBuilder();
      build(mb, (name) => {
        const i = this.index.get(name);
        if (i === undefined) throw new Error(`no bone ${name}`);
        mb.bone = i;
        mb.reset();
        return i;
      });
      geo = mb.build(true);
      opts.finish?.(geo);
      if (opts.cacheKey) GEO_CACHE.set(opts.cacheKey, geo);
    }
    return geo;
  }

  /** Swap only the cut. Keep the pose, attachments, and all runtime uniforms. */
  reskin(cacheKey: string, build: BuildRig, finish?: FinishRig): void {
    const geo = this.geometry(build, { cacheKey, finish });
    if (!this.cached) this.mesh.geometry.dispose();
    this.cached = true;
    this.mesh.geometry = geo;
  }

  bone(name: string): Bone {
    return this.bones[this.index.get(name)!];
  }
  boneIndex(name: string): number {
    return this.index.get(name) ?? -1;
  }
  rest(name: string): Vector3 {
    return this.restLocal[this.index.get(name)!];
  }

  set flash(v: number) {
    this.material.uniforms.uFlash.value = v;
  }
  get flash(): number {
    return this.material.uniforms.uFlash.value as number;
  }
  set dissolve(v: number) {
    this.material.uniforms.uDissolve.value = v;
  }
  /** 0..1: how much of the body is dithered away (the camera pressed up against it). */
  set ghost(v: number) {
    this.material.uniforms.uGhost.value = v;
  }
  setTint(r: number, g: number, b: number): void {
    (this.material.uniforms.uTintMul.value as Vector3).set(r, g, b);
  }
  setFlashColor(r: number, g: number, b: number): void {
    (this.material.uniforms.uFlashColor.value as Vector3).set(r, g, b);
  }

  dispose(): void {
    if (!this.cached) this.mesh.geometry.dispose();
    this.material.dispose();
    this.mesh.skeleton.dispose();
  }
}

/**
 * A pose: Euler angles per bone plus a root offset. Poses blend linearly,
 * which is fine at the angles characters use.
 */
export class Pose {
  readonly rot: Float32Array;
  /** Offset of the hips/root bone from rest (metres). */
  readonly off = new Vector3();
  readonly count: number;
  constructor(count: number) { this.count = count;
    this.rot = new Float32Array(count * 3);
  }
  clear(): this {
    this.rot.fill(0);
    this.off.set(0, 0, 0);
    return this;
  }
  set(i: number, x: number, y = 0, z = 0): this {
    this.rot[i * 3] = x;
    this.rot[i * 3 + 1] = y;
    this.rot[i * 3 + 2] = z;
    return this;
  }
  add(i: number, x: number, y = 0, z = 0): this {
    this.rot[i * 3] += x;
    this.rot[i * 3 + 1] += y;
    this.rot[i * 3 + 2] += z;
    return this;
  }
  copy(o: Pose): this {
    this.rot.set(o.rot);
    this.off.copy(o.off);
    return this;
  }
  /** this = lerp(this, o, w) */
  blend(o: Pose, w: number): this {
    if (w <= 0) return this;
    const a = this.rot;
    const b = o.rot;
    for (let i = 0; i < a.length; i++) a[i] += (b[i] - a[i]) * w;
    this.off.lerp(o.off, w);
    return this;
  }
  /** Blend only the listed bones. */
  blendBones(o: Pose, w: number, bones: readonly number[]): this {
    if (w <= 0) return this;
    const a = this.rot;
    const b = o.rot;
    for (const i of bones) {
      const k = i * 3;
      a[k] += (b[k] - a[k]) * w;
      a[k + 1] += (b[k + 1] - a[k + 1]) * w;
      a[k + 2] += (b[k + 2] - a[k + 2]) * w;
    }
    return this;
  }
  apply(rig: Rig, rootBone: number): void {
    const r = this.rot;
    const bones = rig.bones;
    for (let i = 0; i < bones.length; i++) {
      _e.set(r[i * 3], r[i * 3 + 1], r[i * 3 + 2], 'YXZ');
      bones[i].quaternion.setFromEuler(_e);
    }
    const rb = bones[rootBone];
    rb.position.copy(rig.rest(rb.name)).add(this.off);
  }
}
const _e = new Euler();

/** Piecewise smooth keyframes: [[t, v], ...] sorted by t. */
export function kf(t: number, keys: readonly (readonly [number, number])[]): number {
  if (t <= keys[0][0]) return keys[0][1];
  const last = keys[keys.length - 1];
  if (t >= last[0]) return last[1];
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t <= b[0]) {
      let u = (t - a[0]) / (b[0] - a[0]);
      u = u * u * (3 - 2 * u);
      return a[1] + (b[1] - a[1]) * u;
    }
  }
  return last[1];
}
