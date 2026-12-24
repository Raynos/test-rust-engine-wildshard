// Fires, wherever the room's builders ask for one. All are copies of one shape of six triangles.
import { BufferAttribute, BufferGeometry, InstancedMesh, Matrix4, type Material } from 'three';
import { far, throwsShade, type Zone } from '@engine2/sdk';
import { flameMaterial, SHEET } from '../shaders/flame.ts';

export interface Fire { x: number; y: number; z: number; size: number }
let made: { g: BufferGeometry; m: Material } | null = null;
export function flames(zone: Pick<Zone, 'add'>, fires: readonly Fire[], gone: number): void {
  if (!fires.length) return;
  if (!made) {
    const pos: number[] = [], nrm: number[] = [], uv: number[] = [], sheet: number[] = [], index: number[] = [];
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI + 0.3, c = Math.cos(a) * SHEET.half, s = Math.sin(a) * SHEET.half;
      pos.push(-c, SHEET.foot, -s, c, SHEET.foot, s, c, SHEET.top, s, -c, SHEET.top, -s); for (let i = 0; i < 4; i++) nrm.push(-Math.sin(a), 0, Math.cos(a)); uv.push(0, 1, 1, 1, 1, 0, 0, 0); sheet.push(k, k, k, k);
      const i = k * 4; index.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(nrm), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2)); g.setAttribute('aSheet', new BufferAttribute(Float32Array.from(sheet), 1)); g.setIndex(index); g.name = 'flames';
    made = { g, m: flameMaterial() as unknown as Material };
  }
  const all = new InstancedMesh(made.g, made.m, fires.length); all.name = 'flames';
  fires.forEach((f, i) => all.setMatrixAt(i, new Matrix4().makeRotationY(i * 2.4).scale({ x: f.size, y: f.size * (0.9 + 0.2 * ((i * 7) % 5) / 4), z: f.size } as never).setPosition(f.x, f.y, f.z)));
  zone.add(throwsShade(far(all, 'none', { gone }), false));
}
