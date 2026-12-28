// A light skeleton wrapper: bones with rest offsets, a pose expressed as
// per-bone Euler angles (cheap to author and blend procedurally), simple
// spring bones for cloth and tails, and two-bone IK.
import * as THREE from 'three';

export interface BoneDef {
  name: string;
  parent: number; // -1 for the root
  pos: [number, number, number]; // rest offset from the parent
}

/**
 * Euler order for every bone is ZXY: y = twist about the bone's own length
 * (bones run along y), x = pitch, z = roll, applied in that order.
 *
 * Signs, for a character facing +z with its left on +x:
 *   spine / head  +x = bend forward     +y = turn left      +z = lean right... (roll)
 *   arms          -x = swing forward    left arm +z = raise sideways (right arm -z)
 *   legs          -x = swing forward    shin +x = bend the knee
 *   forearm       -x = bend the elbow
 */
export class Rig {
  readonly bones: THREE.Bone[] = [];
  readonly index: Record<string, number> = {};
  readonly skeleton: THREE.Skeleton;
  readonly rest: THREE.Vector3[] = [];
  /** Pose: Euler angles per bone (x, y, z), radians. */
  readonly rot: Float32Array;
  /** Pose: positional offset per bone from rest. */
  readonly off: Float32Array;
  readonly n: number;
  private e = new THREE.Euler(0, 0, 0, 'ZXY');

  constructor(defs: BoneDef[]) {
    this.n = defs.length;
    this.rot = new Float32Array(this.n * 3);
    this.off = new Float32Array(this.n * 3);
    defs.forEach((d, i) => {
      const b = new THREE.Bone();
      b.name = d.name;
      b.position.set(d.pos[0], d.pos[1], d.pos[2]);
      this.rest.push(b.position.clone());
      this.bones.push(b);
      this.index[d.name] = i;
      if (d.parent >= 0) this.bones[d.parent]!.add(b);
    });
    this.bones[0]!.updateMatrixWorld(true);
    this.skeleton = new THREE.Skeleton(this.bones);
  }

  get root(): THREE.Bone {
    return this.bones[0]!;
  }

  /** Zero the pose (back to rest). */
  clear(): void {
    this.rot.fill(0);
    this.off.fill(0);
  }

  /** Write the pose into the bones. */
  apply(): void {
    const { bones, rot, off, rest, e } = this;
    for (let i = 0; i < this.n; i++) {
      const b = bones[i]!;
      e.set(rot[i * 3]!, rot[i * 3 + 1]!, rot[i * 3 + 2]!, 'ZXY');
      b.quaternion.setFromEuler(e);
      const r = rest[i]!;
      b.position.set(r.x + off[i * 3]!, r.y + off[i * 3 + 1]!, r.z + off[i * 3 + 2]!);
    }
  }
}

/** Blend pose `src` into `dst` by weight w (0 = keep dst, 1 = take src). */
export function blendPose(dst: Float32Array, src: Float32Array, w: number): void {
  if (w <= 0) return;
  if (w >= 1) {
    dst.set(src);
    return;
  }
  for (let i = 0; i < dst.length; i++) dst[i] = dst[i]! + (src[i]! - dst[i]!) * w;
}

/** Add pose `src` onto `dst`, scaled. */
export function addPose(dst: Float32Array, src: Float32Array, w: number): void {
  if (w === 0) return;
  for (let i = 0; i < dst.length; i++) dst[i] = dst[i]! + src[i]! * w;
}

/**
 * A damped pendulum for coat tails, hat strings, tails and ears: tracks how a
 * bone's anchor moves through the world and returns lag angles (x: fore/aft,
 * z: side to side) to add to the bone.
 */
export class Spring {
  private vel = new THREE.Vector3();
  private last = new THREE.Vector3();
  private init = false;
  ax = 0;
  az = 0;
  private vx = 0;
  private vz = 0;
  public stiffness = 60;
  public damping = 7;
  public drag = 0.09;
  public limit = 1.3;
  constructor(
    stiffness = 60,
    damping = 7,
    drag = 0.09,
    limit = 1.3,
  ) { this.stiffness = stiffness; this.damping = damping; this.drag = drag; this.limit = limit;}

  /**
   * @param anchor world position of the hinge this frame
   * @param yaw    facing of the owner (so lag is in its local frame)
   */
  update(dt: number, anchor: THREE.Vector3, yaw: number, gravityBias = 0): void {
    if (!this.init) {
      this.last.copy(anchor);
      this.init = true;
    }
    if (dt <= 0) return;
    this.vel.copy(anchor).sub(this.last).divideScalar(dt);
    this.last.copy(anchor);
    // world velocity -> local (x right-ish, z forward)
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const lx = this.vel.x * c - this.vel.z * s;
    const lz = this.vel.x * s + this.vel.z * c;
    // moving forward swings the tail back (+x pitch for a bone hanging down -y)
    const targetX = THREE.MathUtils.clamp(lz * this.drag + gravityBias + this.vel.y * -0.03, -this.limit, this.limit);
    const targetZ = THREE.MathUtils.clamp(-lx * this.drag, -this.limit, this.limit);
    const k = this.stiffness;
    const d = this.damping;
    const h = Math.min(dt, 1 / 30);
    this.vx += ((targetX - this.ax) * k - this.vx * d) * h;
    this.vz += ((targetZ - this.az) * k - this.vz * d) * h;
    this.ax += this.vx * h;
    this.az += this.vz * h;
  }

  kick(x: number, z: number): void {
    this.vx += x;
    this.vz += z;
  }
}

const DOWN = new THREE.Vector3(0, -1, 0);
const _inv = new THREE.Matrix4();
const _t = new THREE.Vector3();
const _d = new THREE.Vector3();
const _po = new THREE.Vector3();
const _el = new THREE.Vector3();
const _fd = new THREE.Vector3();
const _q1 = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _q3 = new THREE.Quaternion();
const _pq = new THREE.Quaternion();

/**
 * Two-bone IK for a limb whose bones run down -y at rest. Puts the origin of
 * `end` (wrist / ankle) on `target` (world space), bending toward `pole`
 * (a direction in the parent's local space), optionally giving the end bone a
 * world orientation. `weight` blends from whatever pose is already there.
 * World matrices of `parent` must be current.
 */
export function solveLimb(
  parent: THREE.Object3D,
  upper: THREE.Bone,
  lower: THREE.Bone,
  end: THREE.Bone,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  endWorldQuat: THREE.Quaternion | null,
  weight: number,
): void {
  if (weight <= 0) return;
  _inv.copy(parent.matrixWorld).invert();
  _t.copy(target).applyMatrix4(_inv);
  const l1 = lower.position.length();
  const l2 = end.position.length();
  _d.copy(_t).sub(upper.position);
  const raw = _d.length();
  if (raw < 1e-5) return;
  _d.divideScalar(raw);
  const dist = THREE.MathUtils.clamp(raw, Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3);
  const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  _po.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_po.lengthSq() < 1e-6) _po.set(0, 0, -1);
  _po.normalize();
  _el.copy(_d).multiplyScalar(x).addScaledVector(_po, h).normalize();
  _q1.setFromUnitVectors(DOWN, _el);
  // forearm direction in the parent's space, then into the upper bone's space
  _fd.copy(_d).multiplyScalar(dist).addScaledVector(_el, -l1).normalize();
  _q3.copy(_q1).invert();
  _fd.applyQuaternion(_q3);
  _q2.setFromUnitVectors(DOWN, _fd);
  if (weight >= 1) {
    upper.quaternion.copy(_q1);
    lower.quaternion.copy(_q2);
  } else {
    upper.quaternion.slerp(_q1, weight);
    lower.quaternion.slerp(_q2, weight);
  }
  if (endWorldQuat) {
    parent.getWorldQuaternion(_pq);
    _pq.multiply(upper.quaternion).multiply(lower.quaternion).invert().multiply(endWorldQuat);
    if (weight >= 1) end.quaternion.copy(_pq);
    else end.quaternion.slerp(_pq, weight);
  }
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();

/**
 * Two-bone IK in a plane: given upper/lower lengths and a target distance,
 * returns the bend at the root (toward the target line) and at the mid joint.
 */
export function twoBone(l1: number, l2: number, dist: number, out: { root: number; mid: number }): void {
  const d = THREE.MathUtils.clamp(dist, Math.abs(l1 - l2) + 1e-4, l1 + l2 - 1e-4);
  const cosMid = (l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2);
  const cosRoot = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  out.mid = Math.PI - Math.acos(THREE.MathUtils.clamp(cosMid, -1, 1));
  out.root = Math.acos(THREE.MathUtils.clamp(cosRoot, -1, 1));
}

void _a;
void _b;
