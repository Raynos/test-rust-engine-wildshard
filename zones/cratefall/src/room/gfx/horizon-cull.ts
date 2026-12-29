import * as THREE from 'three';

// Only apply the gameplay camera's eye to its actual frustum.
// Three computes the final camera matrix just before visiting the scene.
export class HorizonView {
  camera?: THREE.PerspectiveCamera;
  private readonly matrix = new THREE.Matrix4();
  private readonly expected = new THREE.Frustum();

  matches(f: THREE.Frustum) {
    const c = this.camera;
    if (!c || !f.planes || c.parent) return false;
    this.expected.setFromProjectionMatrix(this.matrix.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    for (let i = 0; i < 6; i++) if (!f.planes[i].equals(this.expected.planes[i])) return false;
    return true;
  }
}

const BLOCK = 32 * 3, REUSE = 1;

/** The foothill loop and mountain sectors are static in world space. Retain
 * the native angular cut (including a wrap through the end of the loop)
 * and its triangle order. Neither surface casts shadows. */
export function cullHorizon(mesh: THREE.Mesh, view: HorizonView, loop: boolean) {
  const g = mesh.geometry, original = g.index, pos = g.attributes.position;
  if (!original || !(original.array instanceof Uint16Array) || !mesh.frustumCulled || mesh.castShadow ||
      Array.isArray(mesh.material) || mesh.material.side !== THREE.FrontSide) return;
  const src = original.array, size = loop ? src.length / 2 : src.length;
  if (size % 3 || (loop && g.drawRange.count > size)) return;
  const planes = new Float32Array(size / 3 * 4), boxes: THREE.Box3[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0, j = 0; i < size; i += 3, j += 4) {
    if (i % BLOCK === 0) boxes.push(new THREE.Box3());
    a.fromBufferAttribute(pos, src[i]);
    b.fromBufferAttribute(pos, src[i + 1]);
    c.fromBufferAttribute(pos, src[i + 2]);
    boxes[boxes.length - 1].expandByPoint(a).expandByPoint(b).expandByPoint(c);
    b.sub(a); c.sub(a);
    const edge = b.length() + c.length();
    b.cross(c);
    if (b.length() <= .01 * edge) continue;
    b.normalize().toArray(planes, j);
    planes[j + 3] = -b.dot(a);
  }
  for (const box of boxes) box.expandByScalar(.05);
  const visible = new Uint8Array(boxes.length), dest = new Uint16Array(size);
  const index = new THREE.BufferAttribute(dest, 1).setUsage(THREE.DynamicDrawUsage);
  const base = mesh.intersectsFrustum;
  let start = 0, count = 0, n = 0;
  const eye = new THREE.Vector3(Infinity), selection = new THREE.Vector3(Infinity), last = new THREE.Frustum();
  let ready = false;
  mesh.intersectsFrustum = function (frustum) {
    ready = false;
    if (!base.call(this, frustum)) return false;
    const f = frustum as THREE.Frustum;
    if (!view.matches(f)) return true;
    ready = true;
    const camera = view.camera!;
    const range = g.drawRange;
    if (start === range.start && count === range.count && eye.equals(camera.position) &&
        f.planes.every((p, i) => last.planes[i].equals(p))) return n > 0;
    let dirty = start !== range.start || count !== range.count || selection.distanceToSquared(camera.position) > REUSE * REUSE;
    start = range.start; count = range.count;
    eye.copy(camera.position); last.copy(f);
    const end = Math.min(src.length, start + count);
    for (let i = start; i < end;) {
      const offset = i >= size ? size : 0;
      const block = Math.floor((i - offset) / BLOCK), box = boxes[block];
      const show = f.intersectsBox(box) ? 1 : 0;
      if (visible[block] !== show) { visible[block] = show; dirty = true; }
      i = offset + Math.min(size, (block + 1) * BLOCK);
    }
    // Unit normals bound any change in facing by the distance travelled.
    // Reuse the uploaded indices only while every block still agrees.
    if (!dirty) return n > 0;
    selection.copy(eye);
    n = 0;
    for (let i = start; i < end;) {
      const offset = i >= size ? size : 0;
      const block = Math.floor((i - offset) / BLOCK);
      const stop = Math.min(end, offset + Math.min(size, (block + 1) * BLOCK));
      if (!visible[block]) { i = stop; continue; }
      for (let j = (i - offset) / 3 * 4; i < stop; i += 3, j += 4) {
        // Leave degenerate and grazing faces in the stream.
        if (planes[j] * eye.x + planes[j+1] * eye.y + planes[j+2] * eye.z + planes[j+3] < -REUSE - .2) continue;
        dest[n++] = src[i]; dest[n++] = src[i+1]; dest[n++] = src[i+2];
      }
    }
    if (n) {
      index.clearUpdateRanges();
      index.addUpdateRange(0, n);
      index.needsUpdate = true;
    }
    return n > 0;
  };
  mesh.onBeforeRender = (_r, _s, camera) => {
    if (!ready || camera !== view.camera || !n) return;
    g.setIndex(index); g.setDrawRange(0, n);
  };
  mesh.onAfterRender = () => {
    if (g.index === index) { g.setIndex(original); g.setDrawRange(start, count); }
  };
}
