import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** World-space, indexed stands sharing one cutout material. Keep the same
 * frustum tests and opaque depth order while submitting a single draw. */
export function meadowMesh(stands: THREE.BufferGeometry[], material: THREE.Material) {
  const geometry = mergeGeometries(stands);
  const index = geometry.index!.setUsage(THREE.DynamicDrawUsage);
  const original = index.array.slice();
  let offset = 0;
  const ranges = stands.map((stand, id) => {
    stand.computeBoundingSphere();
    const sphere = stand.boundingSphere!;
    sphere.radius += .027; // maximum wind displacement in highland.ts
    const start = offset;
    offset += stand.index!.count;
    return { id, sphere, start, end: offset, z: 0 };
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  const visible: typeof ranges = [], last: number[] = [];
  const vp = new THREE.Matrix4(), center = new THREE.Vector4();
  mesh.intersectsFrustum = f => {
    visible.length = 0;
    for (const range of ranges) if (f.intersectsSphere(range.sphere)) visible.push(range);
    return visible.length > 0;
  };
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    for (const range of visible) {
      const p = range.sphere.center;
      range.z = center.set(p.x, p.y, p.z, 1).applyMatrix4(vp).z;
    }
    visible.sort((a, b) => a.z - b.z || a.id - b.id);
    if (visible.length === last.length && visible.every((range, i) => range.id === last[i])) return;
    last.length = 0;
    let count = 0;
    for (const range of visible) {
      last.push(range.id);
      index.array.set(original.subarray(range.start, range.end), count);
      count += range.end - range.start;
    }
    geometry.setDrawRange(0, count);
    index.clearUpdateRanges();
    index.addUpdateRange(0, count);
    index.needsUpdate = true;
  };
  return mesh;
}
