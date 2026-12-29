import * as THREE from 'three';

/** One colour draw per active level. Visit after the beds so Three makes
 * its usual LOD choices (including hysteresis). The original meshes still
 * cast into the sun tiles with their original transforms and bounds. */
export function fieldstoneBatch(group: THREE.Object3D, cascades: () => readonly unknown[]) {
  const near = levelBatch(group, 0), far = levelBatch(group, 1);
  if (!near || !far) return;
  const castOnly: THREE.InstancedMesh['intersectsFrustum'] = function (this: THREE.InstancedMesh, f) {
    return cascades().includes(f) && f.intersectsObject(this);
  };
  const levels = [near, far];
  return {
    meshes: [near.batch, far.batch],
    begin(view: THREE.Camera) {
      for (const level of levels) {
        level.camera = view;
        for (const {mesh} of level.beds) mesh.intersectsFrustum = castOnly;
        group.add(level.batch);
      }
    },
    end() {
      for (const {batch, beds} of levels) {
        group.remove(batch);
        for (const {mesh, test} of beds) mesh.intersectsFrustum = test;
      }
    },
  };
}

function levelBatch(group: THREE.Object3D, level: number) {
  const beds: {
    lod: THREE.LOD; mesh: THREE.InstancedMesh; spheres: THREE.Sphere[];
    test: THREE.InstancedMesh['intersectsFrustum']; z: number;
  }[] = [];
  let capacity = 0;
  const local = new THREE.Matrix4();
  for (const lod of group.children as THREE.LOD[]) {
    const mesh = lod.levels?.[level]?.object as THREE.InstancedMesh;
    if (!lod.isLOD || !mesh?.isInstancedMesh || mesh.instanceColor || mesh.morphTexture || mesh.count !== mesh.instanceMatrix.count ||
        !mesh.boundingSphere || !mesh.frustumCulled || mesh.layers.mask !== 1 || Array.isArray(mesh.material) ||
        mesh.material.transparent || mesh.intersectsFrustum !== THREE.InstancedMesh.prototype.intersectsFrustum) return;
    const g = mesh.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const spheres: THREE.Sphere[] = [];
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, local);
      const s = g.boundingSphere!.clone().applyMatrix4(local);
      s.radius += .05;
      spheres.push(s);
    }
    beds.push({ lod, mesh, spheres, test: mesh.intersectsFrustum, z: 0 });
    capacity += mesh.count;
  }
  if (beds.length < 2) return;
  const first = beds[0].mesh;
  if (beds.some(({mesh}) => mesh.geometry !== first.geometry || mesh.material !== first.material)) return;
  const source = first.material as THREE.Material;
  const material = source.clone();
  // Each bed is translated, never rotated or scaled. Folding its origin
  // into a float instance matrix rounds twice and moves distant silhouettes.
  // Keep the local matrix and the exact CPU model and model-view matrices.
  material.customProgramCacheKey = () => source.customProgramCacheKey() + '|fieldstone';
  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer);
    shader.vertexShader = shader.vertexShader.replace('void main() {', `
      attribute mat4 bedWorld;
      attribute mat4 bedView;
      void main() {
        #define modelMatrix bedWorld
        #define modelViewMatrix bedView
    `);
  };
  const geometry = new THREE.BufferGeometry();
  for (const [key, attr] of Object.entries(first.geometry.attributes)) geometry.setAttribute(key, attr);
  geometry.setIndex(first.geometry.index);
  const origins = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
  const views = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
  geometry.setAttribute('bedWorld', origins);
  geometry.setAttribute('bedView', views);
  const batch = new THREE.InstancedMesh(geometry, material, capacity);
  batch.name = level ? 'Distant fieldstone' : 'Near fieldstone';
  // The scan material precedes world surfaces. A late material clone
  // would reverse the depth tie where a stone meets a distant road.
  batch.renderOrder = -.5;
  batch.receiveShadow = first.receiveShadow;
  batch.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0); // sort centre only
  batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  origins.setUsage(THREE.DynamicDrawUsage);
  views.setUsage(THREE.DynamicDrawUsage);
  const visible: typeof beds = [];
  const vp = new THREE.Matrix4(), modelView = new THREE.Matrix4(), center = new THREE.Vector4();
  const sphere = new THREE.Sphere(), lastView = new THREE.Matrix4();
  const ids = new Int32Array(capacity).fill(-1);
  const state: {batch: THREE.InstancedMesh; beds: typeof beds; camera?: THREE.Camera} = {batch, beds};
  batch.intersectsFrustum = f => {
    const camera = state.camera!;
    visible.length = 0;
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    for (const bed of beds) {
      const {lod, mesh} = bed;
      if (!lod.visible || !mesh.visible || !f.intersectsObject(mesh)) continue;
      const p = mesh.boundingSphere!.center;
      bed.z = center.set(p.x, p.y, p.z, 1).applyMatrix4(mesh.matrixWorld).applyMatrix4(vp).z;
      visible.push(bed);
    }
    if (!visible.length) return false;
    visible.sort((a,b) => a.z - b.z || a.mesh.id - b.mesh.id);
    const moved = !lastView.equals(camera.matrixWorldInverse);
    lastView.copy(camera.matrixWorldInverse);
    let n = 0, changed = false;
    for (const {mesh, spheres} of visible) {
      const world = mesh.matrixWorld;
      modelView.multiplyMatrices(camera.matrixWorldInverse, world);
      for (let i = 0; i < mesh.count; i++) {
        if (!f.intersectsSphere(sphere.copy(spheres[i]).applyMatrix4(world))) continue;
        const id = mesh.id * capacity + i;
        if (n >= batch.count || ids[n] !== id) {
          ids[n] = id; changed = true;
          mesh.getMatrixAt(i, local); batch.setMatrixAt(n, local);
          world.toArray(origins.array, n * 16);
        }
        if (changed || moved) modelView.toArray(views.array, n * 16);
        n++;
      }
    }
    batch.count = n;
    if (changed) { upload(origins, n); upload(batch.instanceMatrix, n); }
    if (changed || moved) upload(views, n);
    return n > 0;
  };
  return state;
}

function upload(attribute: THREE.InstancedBufferAttribute, count: number) {
  if (!count) return;
  attribute.clearUpdateRanges();
  attribute.addUpdateRange(0, count * 16);
  attribute.needsUpdate = true;
}
