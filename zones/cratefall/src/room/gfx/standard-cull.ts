import * as THREE from 'three';

const clip = new THREE.Frustum(), matrix = new THREE.Matrix4();

/** The seven standards are merged in three material draws across town.
 * Test each original piece against the actual lens, in merge order. The
 * sun's narrower receiver hull cannot be used for atlas-exact rejection. */
export function cullStandards(mesh: THREE.Mesh, pieces: THREE.BufferGeometry[]) {
  const g = mesh.geometry, index = g.index!;
  const src = index.array;
  if (!(src instanceof Uint16Array || src instanceof Uint32Array)) return;
  let start = 0;
  const ranges = pieces.map(piece => {
    piece.computeBoundingBox();
    // aFlutter.xy is a unit direction and |aFlutter.z| <= .12 m.
    const box = piece.boundingBox!.clone().expandByScalar(piece.hasAttribute('aFlutter') ? .14 : .02);
    const count = piece.index!.count;
    const range = {box, first: start, end: start + count};
    start += count;
    return range;
  });
  if (start !== src.length) return;
  // Keep separate uploads for the colour camera and each sun tile.
  const views = new WeakMap<THREE.Camera, {packed: THREE.BufferAttribute; visible: Uint8Array; count: number}>();
  let saved = 0, active = false;
  function prepare(camera: THREE.Camera) {
    if (g.index !== index || g.drawRange.start || g.drawRange.count < index.count) return;
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(mesh.matrixWorld);
    clip.setFromProjectionMatrix(matrix);
    let view = views.get(camera);
    if (!view) {
      view = {packed: new THREE.BufferAttribute(src.slice(), 1).setUsage(THREE.DynamicDrawUsage),
        visible: new Uint8Array(ranges.length).fill(1), count: index.count};
      views.set(camera, view);
    }
    const {visible, packed} = view;
    let changed = false;
    for (let i = 0; i < ranges.length; i++) {
      const show = clip.intersectsBox(ranges[i].box) ? 1 : 0;
      if (show !== visible[i]) { visible[i] = show; changed = true; }
    }
    if (changed) {
      let n = 0;
      for (let i = 0; i < ranges.length; i++) if (visible[i]) {
        const {first, end} = ranges[i];
        for (let j = first; j < end; j++) packed.array[n++] = src[j];
      }
      view.count = n;
      packed.clearUpdateRanges();
      if (n) packed.addUpdateRange(0, n);
      packed.needsUpdate = true;
    }
    active = true;
    saved = g.drawRange.count;
    g.setIndex(packed); g.setDrawRange(0, view.count);
  }
  function restore() {
    if (!active) return;
    g.setIndex(index); g.setDrawRange(0, saved);
    active = false;
  }
  mesh.onBeforeRender = (_r, _s, camera) => prepare(camera);
  mesh.onBeforeShadow = (_r, _o, _v, camera) => prepare(camera);
  mesh.onAfterRender = mesh.onAfterShadow = restore;
}
