// Fewer models: each costs the page a place in its tables, however small it is.
import { far, throwsShade } from '@engine2/sdk';
import { BufferAttribute, Color, InstancedMesh, Matrix4, Mesh, type BufferGeometry, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** A thing in a hall with fewer triangles than this, all its copies counted, joins what else wears its paint there. */
const LITTLE = 500;

/** Puts the little things of one hall together, one shape for each paint. Call it when the movers have taken what is theirs. What is air (air.ts) stays
 * by itself: joined, the hoist chains lost that word and held people again. */
export function fewer(hall: Object3D, leaving: { gone: number; thin: number }): { things: number; shapes: number; more: number } {
  hall.updateMatrixWorld(true); const back = hall.matrixWorld.clone().invert(), by = new Map<string, Mesh[]>(), told = { things: 0, shapes: 0, more: 0 };
  hall.traverse((o) => {
    const m = o as InstancedMesh; if (!m.isMesh || Array.isArray(m.material) || !m.geometry.index || m.geometry.morphAttributes.position || m.children.length || /sways|leaves|beams|^way |, air$/.test(m.name)) return;
    if (m.geometry.index.count / 3 * (m.isInstancedMesh ? m.count : 1) > LITTLE) return;
    const key = `${(m.material as Material).uuid} ${m.castShadow} ${!!m.userData.shadeless} ${Object.entries(m.geometry.attributes).map(([k, a]) => `${k}${a.itemSize}`).sort().join(' ')}`; by.set(key, [...(by.get(key) ?? []), m]);
  });
  for (const list of by.values()) {
    if (list.length < 2) continue; const parts: BufferGeometry[] = [], at = new Matrix4(), tint = new Color();
    for (const m of list as InstancedMesh[]) {
      const n = m.isInstancedMesh ? m.count : 1; told.things++; told.more += m.geometry.index!.count / 3 * (n - 1);
      for (let i = 0; i < n; i++) {
        const g = m.geometry.clone(); for (const [k, a] of Object.entries(g.attributes)) g.setAttribute(k, new BufferAttribute(Float32Array.from({ length: a.count * a.itemSize }, (_, j) => a.getComponent(Math.floor(j / a.itemSize), j % a.itemSize)), a.itemSize));
        at.identity(); if (m.isInstancedMesh) m.getMatrixAt(i, at); at.premultiply(m.matrixWorld).premultiply(back); g.applyMatrix4(at);
        if (at.determinant() < 0) { const I = g.index!; for (let t = 0; t < I.count; t += 3) { const v = I.getX(t); I.setX(t, I.getX(t + 1)); I.setX(t + 1, v); } }
        if (m.isInstancedMesh && m.instanceColor && g.attributes.color) { m.getColorAt(i, tint); const C = g.attributes.color as BufferAttribute; for (let v = 0; v < C.count; v++) C.setXYZ(v, C.getX(v) * tint.r, C.getY(v) * tint.g, C.getZ(v) * tint.b); }
        parts.push(g);
      }
    }
    const whole = mergeGeometries(parts); if (!whole) throw new Error(`fewer: ${list[0].name} does not fit together`);
    const mesh = new Mesh(whole, list[0].material); mesh.name = `little ${list[0].name}`; mesh.castShadow = list[0].castShadow; mesh.receiveShadow = list[0].receiveShadow; if (list[0].userData.shadeless) throwsShade(mesh, false);
    for (const m of list) m.removeFromParent(); hall.add(far(mesh, 'none', { ...leaving, from: 'own middle' })); told.shapes++;
  }
  return told;
}
