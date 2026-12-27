import * as THREE from 'three';
import { MeshBuilder } from '../../chars/build.ts';

/** Rigid parts in one draw. Only the positions change. The lit shader takes
 * normals from the triangle and these parts use no directional wood grain. */
export function movingParts(parts: { shape: MeshBuilder; node: THREE.Object3D }[], material: THREE.Material) {
  const m = new MeshBuilder();
  const spans = parts.map(({ shape, node }) => {
    const start = m.count;
    m.merge(shape);
    return { start, end: m.count, node };
  });
  const geometry = m.geometry();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const pos = geometry.getAttribute('position') as THREE.BufferAttribute;
  pos.setUsage(THREE.StreamDrawUsage);
  const rest = pos.array.slice();
  const point = new THREE.Vector3();
  function pose() {
    for (const { start, end, node } of spans) {
      node.updateMatrix();
      for (let i = start; i < end; i++) {
        point.fromArray(rest, 3 * i).applyMatrix4(node.matrix);
        pos.setXYZ(i, point.x, point.y, point.z);
      }
    }
    pos.needsUpdate = true;
  }
  pose();
  mesh.userData.parts = parts.map(({ shape, node }) => ({ geometry: shape.geometry(), node })); // (ours: each part moves by itself in src/movers.ts)
  return { mesh, pose };
}
