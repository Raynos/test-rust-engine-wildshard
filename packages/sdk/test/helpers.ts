import assert from 'node:assert/strict';
import * as THREE from 'three';
import type { ZoneIdentity } from '../src/author.ts';
import { defineZone, type Zone, type ZoneError } from '../src/index.ts';
import { checkPack, type OpenPack } from '../src/read.ts';
import { reopen, runZone, type RunOptions } from '../src/run.ts';

/** Builds a zone in memory and insists the pack keeps the contract. */
export async function build(make: (zone: Zone) => void | Promise<void>, options: RunOptions = {}, budget?: ZoneIdentity['budget'], more: Partial<ZoneIdentity> = {}): Promise<OpenPack> {
  const open = reopen(await runZone(defineZone({ slug: 'test', seed: 5, budget, ...more }, make), options));
  assert.deepEqual(checkPack(open), []);
  return open;
}

/** The build must stop with a message that names the object, the reason and the fix. */
export async function refuses(make: (zone: Zone) => void, object: RegExp, reason: RegExp): Promise<void> {
  await assert.rejects(async () => build(make), (e: ZoneError) => {
    assert.equal(e.name, 'ZoneError', String(e.stack));
    assert.match(e.object, object); assert.match(e.reason, reason);
    assert.ok(e.fix.length > 10); assert.ok(e.message.includes(e.object) && e.message.includes(`Fix: ${e.fix}`));
    return true;
  });
}

export interface Corner { p: THREE.Vector3; n: THREE.Vector3 }
/** Every still triangle of the pack in zone metres, with the name of its material. */
export function soup(open: OpenPack): { material: string; corners: Corner[] }[] {
  const out: { material: string; corners: Corner[] }[] = [];
  for (const g of open.pack.instances) {
    const m = open.pack.meshes[g.mesh], pos = open.f32(m.pos, 3), nrm = open.f32(m.nrm!, 3), idx = open.u32(m.idx), xf = open.f32(g.xf, 12);
    for (let k = 0; k < g.xf.n; k++) {
      const x = xf.subarray(k * 12, k * 12 + 12), one = new THREE.Matrix4().set(x[0], x[1], x[2], x[3], x[4], x[5], x[6], x[7], x[8], x[9], x[10], x[11], 0, 0, 0, 1);
      const turn = new THREE.Matrix3().getNormalMatrix(one);
      for (let t = 0; t < idx.length; t += 3) {
        out.push({
          material: open.pack.materials[g.material].name,
          corners: [0, 1, 2].map((c) => ({ p: new THREE.Vector3().fromArray(pos, idx[t + c] * 3).applyMatrix4(one), n: new THREE.Vector3().fromArray(nrm, idx[t + c] * 3).applyMatrix3(turn).normalize() })),
        });
      }
    }
  }
  return out;
}
export const faceNormal = (c: Corner[]): THREE.Vector3 => new THREE.Vector3().crossVectors(c[1].p.clone().sub(c[0].p), c[2].p.clone().sub(c[0].p)).normalize();
export const close = (a: readonly number[], b: readonly number[], slack = 1e-5): void => {
  assert.equal(a.length, b.length);
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= slack, `[${a.join(', ')}] is not [${b.join(', ')}]`));
};
export const box = (name: string, material: THREE.Material | THREE.Material[] = new THREE.MeshStandardMaterial({ name: 'm' })): THREE.Mesh => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  mesh.name = name;
  return mesh;
};
