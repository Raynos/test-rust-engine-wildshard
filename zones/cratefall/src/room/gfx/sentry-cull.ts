import * as THREE from 'three';
import { wallViews } from './wall-cull.ts';

type Indices = Uint16Array | Uint32Array;
interface Part { start: number; end: number; bone: number; box?: THREE.Box3; planes?: Float32Array }
const layouts = new WeakMap<THREE.BufferAttribute, Map<number, Part[]>>();

// Rigid machines have long runs of rigid triangles. Keep the authored
// ordering (including overlapping trim) and leave blended or tiny faces alone.
function layout(g: THREE.BufferGeometry, index: THREE.BufferAttribute, start: number, end: number) {
  let ranges = layouts.get(index);
  if (!ranges) layouts.set(index, ranges = new Map());
  const saved = ranges.get(start);
  if (saved && saved[saved.length-1].end === end) return saved;
  const {position, skinIndex, skinWeight} = g.attributes, src = index.array;
  const a = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  const parts: Part[] = [];
  const rigid = (i: number) => skinWeight.getX(i) === 1 && skinWeight.getY(i) === 0 &&
    skinWeight.getZ(i) === 0 && skinWeight.getW(i) === 0;
  for (let i = start; i < end; i += 3) {
    const j = src[i], k = src[i+1], l = src[i+2];
    let bone = skinIndex.getX(j);
    if (!rigid(j) || !rigid(k) || !rigid(l) ||
        skinIndex.getX(k) !== bone || skinIndex.getX(l) !== bone) bone = -1;
    const last = parts[parts.length-1];
    if (last && last.bone === bone) last.end = i+3;
    else parts.push({bone, start: i, end: i+3});
  }
  for (const part of parts) {
    if (part.bone < 0 || part.end - part.start < 100 * 3) continue;
    const box = part.box = new THREE.Box3();
    const planes = part.planes = new Float32Array((part.end - part.start) / 3 * 4);
    for (let i = part.start, k = 0; i < part.end; i += 3, k += 4) {
      a.fromBufferAttribute(position, src[i]);
      u.fromBufferAttribute(position, src[i+1]);
      v.fromBufferAttribute(position, src[i+2]);
      box.expandByPoint(a).expandByPoint(u).expandByPoint(v);
      u.sub(a); v.sub(a);
      const edge = u.length() + v.length();
      u.cross(v);
      if (u.length() <= .001 * edge) continue;
      u.normalize();
      planes[k] = u.x; planes[k+1] = u.y; planes[k+2] = u.z; planes[k+3] = -u.dot(a);
    }
  }
  ranges.set(start, parts);
  return parts;
}

const transform = new THREE.Matrix4(), eye = new THREE.Vector3();
const box = new THREE.Box3(), frustum = new THREE.Frustum();
// A draw finishes packing synchronously. Share the temporary space for
// changed runs across all actors, keeping only the packed result per pose.
let scratch16 = new Uint16Array(0), scratch32 = new Uint32Array(0);
function staging(size: number, wide: boolean) {
  if (wide) {
    if (scratch32.length < size) scratch32 = new Uint32Array(size);
    return scratch32;
  }
  if (scratch16.length < size) scratch16 = new Uint16Array(size);
  return scratch16;
}

function selection(parts: Part[], src: Indices) {
  const index = new THREE.BufferAttribute(src.slice(parts[0].start, parts[parts.length-1].end), 1).setUsage(THREE.DynamicDrawUsage);
  const base = parts[0].start;
  const pieces = parts.map(p => ({...p, offset: p.start - base, count: p.end-p.start,
    origin: new THREE.Vector3(), radius: 0, dirty: false}));
  let count = index.count;
  return (mesh: THREE.SkinnedMesh, g: THREE.BufferGeometry, camera: THREE.Camera, shadow: boolean) => {
    const bones = mesh.skeleton.boneMatrices;
    if (!bones || mesh.matrixWorld.determinant() <= 0) return;
    // Only the exterior gameplay camera has a registered wall view. Use
    // its frustum alone. Openings can expose part of an animated limb.
    const exterior = !shadow && wallViews.has(camera);
    if (exterior) frustum.setFromProjectionMatrix(transform.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const indices = staging(index.count, src instanceof Uint32Array);
    let changed = false;
    for (const piece of pieces) {
      const {planes, bone, origin} = piece;
      if (!planes) continue;
      // Use the actual uploaded pose. In bind space a perspective view is a
      // point and a back-side directional depth pass uses the light ray.
      transform.fromArray(bones, bone*16).multiply(mesh.bindMatrix)
        .premultiply(mesh.bindMatrixInverse).premultiply(mesh.matrixWorld);
      if (!(transform.determinant() > .01)) {
        if (piece.radius || !piece.count) {
          indices.set(src.subarray(piece.start,piece.end), piece.start - base);
          piece.count = piece.end - piece.start; piece.radius = 0; piece.dirty = changed = true;
        }
        continue;
      }
      // A rigid run's transformed box is valid even when the rest of the
      // skeleton is on screen.
      if (exterior) {
        box.copy(piece.box!).applyMatrix4(transform).expandByScalar(.05);
        if (!frustum.intersectsBox(box)) {
          if (piece.count) { piece.count = 0; piece.radius = 0; changed = true; }
          continue;
        }
      }
      transform.invert();
      if (shadow) eye.setFromMatrixColumn(camera.matrixWorld, 2).transformDirection(transform).negate();
      else eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(transform);
      if (origin.distanceToSquared(eye) < piece.radius * piece.radius) continue;
      // Unit plane normals bound the change in signed distance by the eye's
      // movement. Cap reuse on distant pieces to avoid carrying a wide
      // belt of backfaces. Keep the full precision and grazing margin.
      origin.copy(eye);
      const margin = .05 * (shadow ? 1 : Math.max(1, eye.length()));
      piece.radius = shadow ? margin : Math.min(margin, Math.max(1, margin * .25));
      const limit = -margin - piece.radius - (shadow ? 0 : .12);
      let n = piece.start - base;
      for (let i = piece.start, k = 0; i < piece.end; i += 3, k += 4) {
        const facing = planes[k]*eye.x + planes[k+1]*eye.y + planes[k+2]*eye.z + (shadow ? 0 : planes[k+3]);
        if (facing < limit) continue;
        indices[n++] = src[i]; indices[n++] = src[i+1]; indices[n++] = src[i+2];
      }
      piece.count = n - (piece.start - base);
      piece.dirty = changed = true;
    }
    if (changed) {
      count = 0;
      for (const piece of pieces) {
        // A run can only shrink relative to its original range, so packing
        // forward never overwrites the next changed run in staging.
        const from = piece.start - base;
        if (piece.dirty) indices.copyWithin(count, from, from + piece.count);
        else indices.set(index.array.subarray(piece.offset, piece.offset + piece.count), count);
        piece.dirty = false;
        piece.offset = count;
        count += piece.count;
      }
      index.array.set(indices.subarray(0, count));
      index.clearUpdateRanges();
      if (count) index.addUpdateRange(0, count);
      index.needsUpdate = true;
    }
    g.setIndex(index);
    g.setDrawRange(0, count);
  };
}

/** Wrap the model's normal LOD callbacks. Restore its shared geometry after
 * each draw so other poses, raycasts and the wreck builder see every face. */
export function cullSentry(mesh: THREE.SkinnedMesh) {
  const views = new Map<Part[], ReturnType<typeof selection>>();
  const shadows = new Map<Part[], ReturnType<typeof selection>>();
  let saved: THREE.BufferAttribute | null = null, start = 0, count = 0;
  function prepare(g: THREE.BufferGeometry, camera: THREE.Camera, mat: THREE.Material, shadow: boolean) {
    const index = g.index;
    if (!index || !g.drawRange.count || mesh.morphTargetInfluences || mat.side !== (shadow ? THREE.BackSide : THREE.FrontSide)) return;
    if (shadow ? !(camera as THREE.OrthographicCamera).isOrthographicCamera : !(camera as THREE.PerspectiveCamera).isPerspectiveCamera) return;
    start = g.drawRange.start; count = g.drawRange.count;
    const end = Math.min(index.count, start+count);
    if (start >= end) return;
    const parts = layout(g, index, start, end), cache = shadow ? shadows : views;
    let apply = cache.get(parts);
    if (!apply) cache.set(parts, apply = selection(parts, index.array as Indices));
    saved = index;
    apply(mesh, g, camera, shadow);
  }
  function restore(g: THREE.BufferGeometry) {
    if (!saved) return;
    g.setIndex(saved); g.setDrawRange(start,count); saved = null;
  }
  const before = mesh.onBeforeRender, after = mesh.onAfterRender;
  const cast = mesh.onBeforeShadow, uncast = mesh.onAfterShadow;
  mesh.onBeforeRender = function (...args) { before.apply(this,args); prepare(args[3],args[2],args[4],false); };
  mesh.onAfterRender = function (...args) { restore(args[3]); after.apply(this,args); };
  mesh.onBeforeShadow = function (...args) { cast.apply(this,args); prepare(args[4],args[3],args[5],true); };
  mesh.onAfterShadow = function (...args) { restore(args[4]); uncast.apply(this,args); };
}
