// Keeps the castaway's scarf on top of the bedroll. The game's springs only know the chest and the shoulder, so at a run
// the bedroll comes through the cloth. Here the tails are turned until they lie on it.
import type { Bone, SkinnedMesh } from 'three';
import { Quaternion, Vector3 } from 'three';

/** Metres of air between the cloth and what is under it, and how often a tail is looked at again until it is clear. */
const AIR = 0.007, ROUNDS = 40;
/** Seconds in which most of a turn is given back once nothing is in the way. */
const EASE = 0.1;

/** Something round and long that hangs on a bone: its two ends, from there, and half its thickness. */
export interface Roll { bone: Bone; ends: readonly [Vector3, Vector3]; thick: number }

export class Tails {
  readonly #mesh: SkinnedMesh;
  readonly #roll: Roll;
  readonly #tails: { bones: Bone[]; corners: number[]; weights: number[][]; /** By how much more than the springs do. */ turned: Quaternion[] }[];
  constructor(mesh: SkinnedMesh, chains: readonly (readonly string[])[], roll: Roll) {
    this.#mesh = mesh; this.#roll = roll;
    const { bones } = mesh.skeleton, si = mesh.geometry.getAttribute('skinIndex'), sw = mesh.geometry.getAttribute('skinWeight');
    this.#tails = chains.map((names) => {
      const own = names.map((n) => bones.findIndex((b) => b.name === n)), corners: number[] = [], weights: number[][] = [];
      for (let v = 0; v < si.count; v++) {
        const w = own.map((b) => [0, 1, 2, 3].reduce((sum, k) => sum + (si.getComponent(v, k) === b ? sw.getComponent(v, k) : 0), 0));
        if (w.reduce((a, b) => a + b) > 0.5) { corners.push(v); weights.push(w); }
      }
      return { bones: own.map((i) => bones[i]!), corners, weights, turned: own.map(() => new Quaternion()) };
    });
  }

  /** How far a point has to go, and where to, to be outside. */
  #out(p: Vector3): Vector3 {
    const { bone, ends, thick } = this.#roll, [a, b] = ends.map((e) => e.clone().applyMatrix4(bone.matrixWorld)) as [Vector3, Vector3], way = b.sub(a), long = way.length(), off = p.clone().sub(a);
    way.divideScalar(long);
    // Rounded off beyond its ends, so that nothing jumps as it slides over them.
    const t = off.dot(way), beyond = Math.max(0, -t, t - long), round = Math.sqrt(Math.max(0, (thick + AIR) ** 2 - (beyond * 3) ** 2)), deep = Math.max(0, round - off.addScaledVector(way, -t).length());
    // Rather upwards than down between the body and the roll.
    return off.normalize().add(new Vector3(0, 0.6, 0)).addScaledVector(way, -0.6 * way.y).normalize().multiplyScalar(deep);
  }

  /** Turns the tails as the springs left them, `dt` seconds after the last time. Gives the metres by which the worst corner is still inside. */
  settle(dt: number): number {
    let worst = 0;
    for (const { bones, corners, weights, turned } of this.#tails) {
      // From how they lay a moment ago, so that they don't flip from one side to the other.
      const sprung = bones.map((b) => b.quaternion.clone());
      bones.forEach((b, i) => b.quaternion.premultiply(turned[i]!.slerp(new Quaternion(), 1 - Math.exp(-dt / EASE))));
      for (let round = 0; ; round++) {
        bones[0]!.updateMatrixWorld(true);
        const inside = corners.flatMap((v, i) => { const p = this.#mesh.getVertexPosition(v, new Vector3()).applyMatrix4(this.#mesh.matrixWorld), out = this.#out(p); return out.length() > 5e-4 ? [{ p, out, w: weights[i]! }] : []; });
        if (!inside.length || round === ROUNDS) { worst = Math.max(worst, ...inside.map((c) => c.out.length())); break; }
        bones.forEach((bone, k) => {
          const at = new Vector3().setFromMatrixPosition(bone.matrixWorld), turn = new Vector3();
          let heavy = 0;
          for (const { p, out, w } of inside) { const arm = p.clone().sub(at), much = w.slice(k).reduce((a, b) => a + b, 0); turn.addScaledVector(arm.clone().cross(out), much); heavy += much * arm.lengthSq(); }
          if (heavy < 1e-9) return;
          const angle = Math.min(0.2, turn.multiplyScalar(0.5 / heavy).length());
          if (angle < 1e-6) return;
          const above = bone.parent!.getWorldQuaternion(new Quaternion()), all = bone.getWorldQuaternion(new Quaternion()).premultiply(new Quaternion().setFromAxisAngle(turn.normalize(), angle));
          bone.quaternion.copy(above.invert().multiply(all));
        });
      }
      bones.forEach((b, i) => turned[i]!.copy(b.quaternion).multiply(sprung[i]!.invert()));
    }
    return worst;
  }
}
