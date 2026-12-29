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

/** Numbers as an `.m4a` has them. */
export const be32 = (...all: number[]): Buffer => { const b = Buffer.alloc(4 * all.length); all.forEach((v, i) => b.writeUInt32BE(v, 4 * i)); return b; };
export const part = (tag: string, ...all: Uint8Array[]): Buffer => { const own = Buffer.concat(all); return Buffer.concat([be32(own.length + 8), Buffer.from(tag, 'latin1'), own]); };
/** An `.m4a` as ffmpeg writes one for a loop of so many seconds, with four empty bytes for each packet. `odd`: what a test makes of a part's insides, by the part's name. */
export function m4a(seconds: number, odd: Readonly<Record<string, (own: Buffer) => Uint8Array>> = {}): Buffer {
  const box = (tag: string, ...all: Uint8Array[]): Buffer => { const own = Buffer.concat(all); return part(tag, odd[tag]?.(own) ?? own); }, hex = (text: string): Buffer => Buffer.from(text, 'hex');
  const first = 1024, samples = first + Math.round((seconds + 0.5) * 32_000), packets = Math.ceil(samples / 1024), last = samples - (packets - 1) * 1024, ms = Math.ceil((samples - first) / 32), size = 4;
  const movie = (at: number): Buffer => box('moov', box('mvhd', be32(0, 0, 0, 1000, ms), Buffer.alloc(80)), box('trak', box('tkhd', be32(0, 0, 0, 1, 0, ms), Buffer.alloc(60)), box('edts', box('elst', be32(0, 1, ms, first, 0x10000))), box('mdia', box('mdhd', be32(0, 0, 0, 32_000, samples, 0)), box('hdlr', Buffer.alloc(37)), box('minf', box('smhd', Buffer.alloc(8)), box('dinf', hex('0000001c6472656600000000000000010000000c75726c2000000001')), box('stbl',
    box('stsd', be32(0, 1), box('mp4a', be32(0, 1, 0, 0, 0x20010, 0, 32_000 * 65_536), box('esds', hex('000000000380808022000100048080801440150000000001771000017710058080800212900680808001' + '02')))),
    box('stts', be32(0, 2, packets - 1, 1024, 1, last)), box('stsc', be32(0, 1, 1, packets, 1)), box('stsz', be32(0, 0, packets), Buffer.alloc(size * packets, be32(size))), box('stco', be32(0, 1, at)))))));
  const head = box('ftyp', Buffer.from('M4A \0\0\x02\0M4A isom', 'latin1'));
  return Buffer.concat([head, movie(head.length + movie(0).length + 8), box('mdat', Buffer.alloc(size * packets))]);
}
