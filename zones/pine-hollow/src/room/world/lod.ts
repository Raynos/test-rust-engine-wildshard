// Lane P (docs/PERF.md): culling that changes nothing on screen.
//
// 1. Streamed instanced batches (forest.ts trees, scatter.ts ground cover and clutter) are filled by distance
//    alone, all round the camera, with frustumCulled = false: every instance in range was drawn in the main pass
//    and again in both sun shadow cascades, whichever way the camera looked. Each frame, right before the main
//    render, a batch's instances are reordered
//      [ bounds touch the view frustum ... | casters whose shadow can reach the view ... | the rest ]
//    and the batch draws the first part in the main pass and the first two in the shadow pass. The owner keeps
//    filling the batch exactly as before: a new fill (instanceMatrix.needsUpdate) becomes the new source.
// 2. Every other shadow caster (buildings, decks, the giants, rigs) is left out of the shadow pass when its
//    shadow cannot fall on anything in view: its bounding sphere swept along the sunlight misses the view
//    frustum cut at the shadow distance.
// 3. Skinned rigs (creatures, people, the hunter) were frustumCulled = false; they get a fixed bounding sphere
//    that holds every pose, so three culls them like any mesh.
// "Can reach the view" is tested with the sun's own direction and the cascades' own far distance, with a margin
// for wind sway and shadow filtering, so every pixel the camera sees is lit and shadowed as before.
import * as THREE from 'three';
import { SUN_DIR } from '../../cuts/gfx.ts';
import type { Gfx } from '../../cuts/types.ts';

interface Batch {
  mesh: THREE.InstancedMesh;
  /** the owner's last fill: matrices and any other per-instance attributes, in the owner's order */
  src: Float32Array; extra: { attr: THREE.InstancedBufferAttribute; src: Float32Array }[];
  n: number; ver: number;
  /** per-instance world bounding sphere (x, y, z, r) of the source */
  sph: Float32Array;
  /** source index at each drawn slot, last frame */
  order: Int32Array;
  view: number; shadow: number;
  /** Tighter bounds for the trunk and individual crown levels of tall trees. */
  sections: THREE.Sphere[];
  worldSections: Float32Array;
  r0: number; c0: THREE.Vector3;
  /** a caster batch's shadow: one shadow-only copy per sun cascade, each holding the casters that cascade needs */
  casc: { mesh: THREE.InstancedMesh; n: number; order: Int32Array }[] | null;
  /** lane T: a level of detail, drawn only for instances whose crown distance lies in [min, max] (userData.lodRange) */
  rng: LodRange | null;
  /** per instance: x, z and the crown's lowest and highest y, for `rng` */
  crown: Float32Array;
}
/** A batch that is one level of detail of a model: drawn for the instances `min` to `max` metres from the camera,
 * the distance measured to the crown, the vertical segment from `lo` to `hi` (model units, times the instance's
 * y scale) above the instance's origin. Put on `mesh.userData.lodRange` before installCulling. */
export interface LodRange { min: number; max: number; lo: number; hi: number }

/** Margin (m) on every bounding sphere: wind sway (forest.ts windMain, scatter.ts PLANT_WIND) moves tips by well
 * under this, and it covers the shadow filter's reach (a few texels of the far cascade). */
const MARGIN = 1.5;
/** How far a shadow can run along the light (m): from the Heartpine's crown at 222 m to the ground at 34 degrees. */
const SHADOW_RUN = 500;
/** Smallest instanced batch worth culling per instance: below this many triangles an instance costs less than its bookkeeping. */
const MIN_TRIS = 32;

const batches: Batch[] = [];
let casters: THREE.Mesh[] = [];
const hidden: THREE.Mesh[] = [];
const _m = new THREE.Matrix4(), _s = new THREE.Sphere();
const _lastCam = new THREE.Matrix4(), _lastProj = new THREE.Matrix4(), _camPos = new THREE.Vector3();
const view = new THREE.Frustum();
/** the view frustum's six planes and two at the shadow distances: where a shadow can be seen, in all and per cascade */
const planes8 = (): THREE.Plane[] => Array.from({ length: 8 }, () => new THREE.Plane());
const seen = planes8(), seenC = [planes8(), planes8()];
/** shadow-only copies of the batches live on this layer, which the sun's shadow camera sees and the view does not */
export const LAYER_SHADOW = 30;
const LIGHT = SUN_DIR.clone().negate();   // the way sunlight travels
let mainCam: THREE.Camera | null = null;
let sunShadow: { getCamera(i: number): THREE.Camera } | null = null;
let forceNext = true;
/** ?nocull=batch,cast,rig turns parts off, to measure what each saves (docs/PERF.md) */
const OFF = new Set((typeof location === 'undefined' ? '' : new URLSearchParams(location.search).get('nocull') ?? '').split(','));
/** whether `?nocull=` turns this part off (lane T adds fur, far, sitesmerge, canopymerge, radius, terrain) */
export const cullOff = (k: string): boolean => OFF.has(k);
/** the player's view camera (any camera before culling is installed) */
export const isMainCam = (c: THREE.Camera): boolean => !mainCam || c === mainCam;
/** instances drawn last frame in the main / shadow pass, of how many; casters left out of the shadow pass */
export const cullStats = { frames: 0, view: 0, shadow: 0, total: 0, castersOut: 0, casters: 0 };

function sphereIn(p: THREE.Plane[], x: number, y: number, z: number, r: number): boolean {
  for (let i = 0; i < 6; i++) { const n = p[i].normal; if (n.x * x + n.y * y + n.z * z + p[i].constant < -r) return false; }
  return true;
}
/** the sphere swept from (x, y, z) along the light for SHADOW_RUN metres touches region `pl` */
function shadowSeen(x: number, y: number, z: number, r: number, pl: THREE.Plane[] = seen): boolean {
  // clip the swept segment [0, 1] by each plane pushed out by r: whatever is left lies inside the whole region
  let t0 = 0, t1 = 1;
  for (let i = 0; i < 8; i++) {
    const n = pl[i].normal, d0 = n.x * x + n.y * y + n.z * z + pl[i].constant + r, dd = SHADOW_RUN * (n.x * LIGHT.x + n.y * LIGHT.y + n.z * LIGHT.z);
    if (d0 < 0 && d0 + dd < 0) return false;
    if (d0 < 0) t0 = Math.max(t0, -d0 / dd);
    else if (d0 + dd < 0) t1 = Math.min(t1, -d0 / dd);
    if (t0 > t1) return false;
  }
  return true;
}

/** writes source instances `list[0..k)` into `mesh` when they differ from `order`; returns whether it wrote */
function writeSubset(mesh: THREE.InstancedMesh, src: Float32Array, list: Int32Array, k: number, order: Int32Array, total: number): boolean {
  let same = true;
  for (let i = 0; i < total; i++) if (order[i] !== list[i]) { same = false; break; }
  if (same) return false;
  order.set(list.subarray(0, total));
  const dst = mesh.instanceMatrix.array as Float32Array;
  for (let j = 0; j < k; j++) { const so = list[j] * 16, d = j * 16; for (let e = 0; e < 16; e++) dst[d + e] = src[so + e]; }
  mesh.instanceMatrix.clearUpdateRanges(); mesh.instanceMatrix.addUpdateRange(0, k * 16);
  mesh.instanceMatrix.needsUpdate = true;
  return true;
}

// Split triangles, not vertices: a long branch crossing a band stays fully
// enclosed. The broad sphere remains the inexpensive early rejection.
function treeSections(g: THREE.BufferGeometry): THREE.Sphere[] {
  g.computeBoundingBox();
  const box = g.boundingBox!, p = g.getAttribute('position'), index = g.index;
  if (!index || box.max.y - box.min.y < 10) return [];
  const bands = Array.from({length: 8}, () => new THREE.Box3());
  const scale = bands.length / (box.max.y - box.min.y);
  const point = new THREE.Vector3();
  for (let t = 0; t < index.count; t += 3) {
    const a = index.getX(t), b = index.getX(t+1), c = index.getX(t+2);
    const y = (p.getY(a) + p.getY(b) + p.getY(c)) / 3;
    const band = bands[Math.min(bands.length-1, Math.floor((y-box.min.y)*scale))];
    for (const v of [a,b,c]) band.expandByPoint(point.fromBufferAttribute(p,v));
  }
  return bands.filter(b => !b.isEmpty()).map(b => b.getBoundingSphere(new THREE.Sphere()));
}

function sectionsIn(b: Batch, instance: number, planes: THREE.Plane[], shadow: boolean): boolean {
  const data = b.worldSections, count = b.sections.length;
  if (!count) return true;
  for (let j = 0; j < count; j++) {
    const i = (instance * count + j) * 4;
    if (shadow ? shadowSeen(data[i],data[i+1],data[i+2],data[i+3],planes)
      : sphereIn(planes,data[i],data[i+1],data[i+2],data[i+3])) return true;
  }
  return false;
}

function snapshot(b: Batch): void {
  const m = b.mesh, n = m.count, a = m.instanceMatrix.array as Float32Array;
  if (b.src.length < n * 16) b.src = new Float32Array(Math.max(n, 16) * 16);
  b.src.set(a.subarray(0, n * 16));
  for (const e of b.extra) {
    const w = e.attr.itemSize;
    if (e.src.length < n * w) e.src = new Float32Array(Math.max(n, 16) * w);
    e.src.set((e.attr.array as Float32Array).subarray(0, n * w));
  }
  if (b.sph.length < n * 4) b.sph = new Float32Array(Math.max(n, 16) * 4);
  if (b.order.length < n) b.order = new Int32Array(Math.max(n, 16));
  const count = b.sections.length;
  if (b.worldSections.length < n * count * 4) b.worldSections = new Float32Array(n * count * 4);
  const s = b.src, c = b.c0, r0 = b.r0, mw = m.matrixWorld.elements, id = m.matrixWorld.equals(_m.identity());
  for (let i = 0; i < n; i++) {
    const o = i * 16;
    let x = s[o] * c.x + s[o + 4] * c.y + s[o + 8] * c.z + s[o + 12];
    let y = s[o + 1] * c.x + s[o + 5] * c.y + s[o + 9] * c.z + s[o + 13];
    let z = s[o + 2] * c.x + s[o + 6] * c.y + s[o + 10] * c.z + s[o + 14];
    let sc = Math.sqrt(Math.max(s[o] * s[o] + s[o + 1] * s[o + 1] + s[o + 2] * s[o + 2], s[o + 4] * s[o + 4] + s[o + 5] * s[o + 5] + s[o + 6] * s[o + 6], s[o + 8] * s[o + 8] + s[o + 9] * s[o + 9] + s[o + 10] * s[o + 10]));
    if (!id) {
      const X = mw[0] * x + mw[4] * y + mw[8] * z + mw[12], Y = mw[1] * x + mw[5] * y + mw[9] * z + mw[13], Z = mw[2] * x + mw[6] * y + mw[10] * z + mw[14];
      x = X; y = Y; z = Z; sc *= Math.sqrt(Math.max(mw[0] * mw[0] + mw[1] * mw[1] + mw[2] * mw[2], mw[4] * mw[4] + mw[5] * mw[5] + mw[6] * mw[6], mw[8] * mw[8] + mw[9] * mw[9] + mw[10] * mw[10]));
    }
    b.sph[i * 4] = x; b.sph[i * 4 + 1] = y; b.sph[i * 4 + 2] = z; b.sph[i * 4 + 3] = r0 * sc + MARGIN;
    if (count) {
      _m.fromArray(s,o).premultiply(m.matrixWorld);
      for (let j = 0; j < count; j++) {
        _s.copy(b.sections[j]).applyMatrix4(_m);
        const off = (i * count + j) * 4;
        _s.center.toArray(b.worldSections,off);
        b.worldSections[off+3] = _s.radius + MARGIN;
      }
    }
    if (b.rng) {
      if (b.crown.length < n * 4) b.crown = new Float32Array(Math.max(n, 16) * 4);
      // (the batches with a range are the giants, in the forest group: world space is the instance's own)
      const sy = Math.hypot(s[o + 4], s[o + 5], s[o + 6]);
      b.crown[i * 4] = s[o + 12]; b.crown[i * 4 + 1] = s[o + 14]; b.crown[i * 4 + 2] = s[o + 13] + b.rng.lo * sy; b.crown[i * 4 + 3] = s[o + 13] + b.rng.hi * sy;
    }
  }
  b.n = n; b.order.fill(-1, 0, n);
  if (b.casc) for (const c of b.casc) {
    if ((c.mesh.instanceMatrix.array as Float32Array).length < n * 16) {
      // grown past the copy's capacity: a new attribute (three uploads it whole)
      c.mesh.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(n, 16) * 16), 16).setUsage(THREE.DynamicDrawUsage);
    }
    if (c.order.length < n) c.order = new Int32Array(Math.max(n, 16));
    c.order.fill(-1, 0, n);
  }
}

const tmp = { ord: new Int32Array(1024), flag: new Uint8Array(1024), sub: new Int32Array(1024) };

/** Reorders one batch for this frame's view and light (see the head of the file). Exported for tests. */
export function cullBatch(b: Batch): void {
  const m = b.mesh;
  if (m.instanceMatrix.version !== b.ver) snapshot(b);
  const n = b.n, sph = b.sph, P = view.planes;
  if (tmp.ord.length < n) { tmp.ord = new Int32Array(n * 2); tmp.flag = new Uint8Array(n * 2); tmp.sub = new Int32Array(n * 2); }
  const ord = tmp.ord, flag = tmp.flag;
  flag.fill(0, 0, n);
  // lane T: a level of detail leaves out (as if out of view) the instances outside its distance range
  if (b.rng) {
    const R = b.rng, cr = b.crown, c = _camPos;
    for (let i = 0; i < n; i++) {
      const d = crownDist(c.x, c.y, c.z, cr[i * 4], cr[i * 4 + 1], cr[i * 4 + 2], cr[i * 4 + 3]);
      if (d < R.min || d > R.max) flag[i] = 2;
    }
  }
  // the view set first, in the owner's order (so a still camera keeps a still buffer)
  let v = 0;
  for (let i = 0; i < n; i++) if (!flag[i] && sphereIn(P, sph[i * 4], sph[i * 4 + 1], sph[i * 4 + 2], sph[i * 4 + 3]) && sectionsIn(b,i,P,false)) { ord[v++] = i; flag[i] = 1; }
  let s = v;
  if (b.casc) {
    // each cascade's copy: the casters whose shadow can reach that cascade's slice of the view, in the owner's order
    b.casc.forEach((c, ci) => {
      let k = 0;
      for (let i = 0; i < n; i++) if (flag[i] !== 2 && shadowSeen(sph[i * 4], sph[i * 4 + 1], sph[i * 4 + 2], sph[i * 4 + 3], seenC[ci]) && sectionsIn(b,i,seenC[ci],true)) tmp.sub[k++] = i;
      c.n = k; cullStats.shadow += k;
      for (let i = k; i < n; i++) tmp.sub[i] = -1;
      writeSubset(c.mesh, b.src, tmp.sub, k, c.order, n);
    });
  } else if (m.castShadow) for (let i = 0; i < n; i++) if (!flag[i] && shadowSeen(sph[i * 4], sph[i * 4 + 1], sph[i * 4 + 2], sph[i * 4 + 3])) { ord[s++] = i; flag[i] = 1; }
  let t = s;
  for (let i = 0; i < n; i++) if (flag[i] !== 1) ord[t++] = i;
  b.view = v; b.shadow = s;
  cullStats.view += v; if (!b.casc) cullStats.shadow += s; cullStats.total += n;
  // rewrite only when the order changed
  let same = true;
  for (let i = 0; i < n; i++) if (b.order[i] !== ord[i]) { same = false; break; }
  if (same) return;
  b.order.set(ord.subarray(0, n));
  const dst = m.instanceMatrix.array as Float32Array, src = b.src;
  for (let k = 0; k < n; k++) { const so = ord[k] * 16, d = k * 16; for (let e = 0; e < 16; e++) dst[d + e] = src[so + e]; }
  m.instanceMatrix.needsUpdate = true;
  for (const e of b.extra) {
    const w = e.attr.itemSize, da = e.attr.array as Float32Array;
    for (let k = 0; k < n; k++) for (let j = 0; j < w; j++) da[k * w + j] = e.src[ord[k] * w + j];
    e.attr.needsUpdate = true;
  }
  b.ver = m.instanceMatrix.version;
}

/** Puts an instanced batch under per-instance culling. Exported for tests. */
export function registerBatch(mesh: THREE.InstancedMesh, tight = false): Batch {
  const g = mesh.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const extra: Batch['extra'] = [];
  for (const k in g.attributes) { const a = g.attributes[k]; if ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) extra.push({ attr: a as THREE.InstancedBufferAttribute, src: new Float32Array(0) }); }
  if (mesh.instanceColor) extra.push({ attr: mesh.instanceColor, src: new Float32Array(0) });
  const b: Batch = { mesh, sections: tight ? treeSections(g) : [], worldSections: new Float32Array(0), src: new Float32Array(0), extra, n: 0, ver: -1, sph: new Float32Array(0), order: new Int32Array(0), view: 0, shadow: 0, r0: g.boundingSphere!.radius, c0: g.boundingSphere!.center.clone(), casc: null, rng: (mesh.userData.lodRange as LodRange | undefined) ?? null, crown: new Float32Array(0) };
  // A caster batch with no per-instance data but its matrices casts through two shadow-only copies, one per sun
  // cascade (same geometry and material, on LAYER_SHADOW), so each cascade draws only the casters it needs.
  if (mesh.castShadow && !extra.length) {
    b.casc = [0, 1].map((ci) => {
      const c = new THREE.InstancedMesh(g, mesh.material, Math.max(16, mesh.instanceMatrix.count));
      c.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      c.count = 0; c.frustumCulled = false; c.castShadow = true; c.receiveShadow = false;
      c.customDepthMaterial = mesh.customDepthMaterial; c.customDistanceMaterial = mesh.customDistanceMaterial;
      c.layers.set(LAYER_SHADOW); c.name = (mesh.name || 'batch') + ':shadow' + ci; c.userData.laneP = true;
      const cc = { mesh: c, n: 0, order: new Int32Array(0) };
      c.onBeforeShadow = (_r, _o, cam, shadowCam) => { c.count = cam === mainCam && sunShadow && shadowCam === sunShadow.getCamera(ci) ? cc.n : 0; };
      c.onBeforeRender = () => { c.count = 0; };
      mesh.add(c);   // a child: it takes the batch's transform and visibility
      return cc;
    });
  }
  // the main pass draws the view set; the sun's shadow pass the view set and the casters (or, split, nothing: the
  // copies cast); any other camera all
  mesh.onBeforeRender = (_r, _s, cam) => { mesh.count = cam === mainCam ? b.view : b.n; };
  mesh.onBeforeShadow = (_r, _o, cam) => { mesh.count = cam === mainCam ? (b.casc ? 0 : b.shadow) : b.n; };
  mesh.onAfterRender = () => { mesh.count = b.n; };
  mesh.onAfterShadow = () => { mesh.count = b.n; };
  mesh.userData.laneP = true;
  batches.push(b);
  return b;
}

/**
 * Sets this frame's view frustum and the regions where a shadow can be seen, for `cam` (exported for tests): all
 * of the view up to the shadow distance, and each cascade's slice of it, [from, to] metres along the view.
 */
export function setView(cam: THREE.Camera, shadowFar: number, slices: [number, number][] = [[0, shadowFar], [0, shadowFar]]): void {
  view.setFromProjectionMatrix(_m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
  const f = new THREE.Vector3(0, 0, -1).transformDirection(cam.matrixWorld), p = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), fp = f.dot(p);
  _camPos.copy(p);
  const cut = (pl: THREE.Plane[], from: number, to: number): void => {
    for (let i = 0; i < 6; i++) pl[i].copy(view.planes[i]);
    pl[6].normal.copy(f); pl[6].constant = -fp - from;        // at least `from` along the view
    pl[7].normal.copy(f).negate(); pl[7].constant = fp + to;  // at most `to`
  };
  cut(seen, 0, shadowFar);
  slices.forEach(([a, b], i) => cut(seenC[i], a, b));
}

/** Leaves out of this frame's shadow pass the casters whose shadow cannot be seen; puts them back after it. */
function hideCasters(): void {
  let out = 0;
  for (const m of casters) {
    if (!m.castShadow || !m.visible || !m.parent) continue;
    const sk = m as unknown as THREE.SkinnedMesh;
    const bs = sk.isSkinnedMesh ? sk.boundingSphere : m.geometry.boundingSphere;
    if (!bs) continue;
    _s.copy(bs).applyMatrix4(m.matrixWorld);
    const x = _s.center.x, y = _s.center.y, z = _s.center.z, r = _s.radius + MARGIN;
    if (!shadowSeen(x, y, z, r)) { m.castShadow = false; hidden.push(m); out++; continue; }
    // and per cascade: a caster whose shadow cannot reach one cascade's slice is not drawn into that cascade
    const mask = (shadowSeen(x, y, z, r, seenC[0]) ? 1 : 0) | (shadowSeen(x, y, z, r, seenC[1]) ? 2 : 0);
    if (mask !== 3 && !m.userData.lanePCasc) cascadeHook(m);
    m.userData.lanePMask = mask;
  }
  cullStats.castersOut = out; cullStats.casters = casters.length;
}
/** Wraps a caster's shadow hooks once: in the sun pass of the main render, an empty draw range for a cascade its mask leaves out. */
function cascadeHook(m: THREE.Mesh): void {
  m.userData.lanePCasc = true;
  const before = m.onBeforeShadow, after = m.onAfterShadow;
  let saved = -1;
  m.onBeforeShadow = function (r, o, cam, sc, g, dm, gr) {
    before.call(this, r, o, cam, sc, g, dm, gr);
    const ci = cam !== mainCam || !sunShadow ? -1 : sc === sunShadow.getCamera(0) ? 0 : sc === sunShadow.getCamera(1) ? 1 : -1;
    if (ci >= 0 && !((m.userData.lanePMask ?? 3) & (1 << ci))) { saved = m.geometry.drawRange.count; m.geometry.drawRange.count = 0; }
  };
  m.onAfterShadow = function (r, o, cam, sc, g, dm, gr) {
    if (saved !== -1) { m.geometry.drawRange.count = saved; saved = -1; }
    after.call(this, r, o, cam, sc, g, dm, gr);
  };
}
/** Lane T, for batches drawn by one call (batch.ts): which sun cascade a shadow draw is for, in the main render's
 * sun pass (0 or 1); -1 for any other draw, which then draws everything. */
export function sunCascade(camera: THREE.Camera, shadowCam: THREE.Camera): number {
  if (camera !== mainCam || !sunShadow || OFF.has('cast')) return -1;
  return shadowCam === sunShadow.getCamera(0) ? 0 : shadowCam === sunShadow.getCamera(1) ? 1 : -1;
}
/** ...and whether the shadow of a sphere can reach that cascade's slice of the view (the test hideCasters makes). */
export function shadowReaches(s: THREE.Sphere, cascade: number): boolean {
  return shadowSeen(s.center.x, s.center.y, s.center.z, s.radius + MARGIN, seenC[cascade]);
}
function restoreCasters(): void { for (const m of hidden) m.castShadow = true; hidden.length = 0; }

/**
 * Creatures, people and the hunter are skinned meshes built with frustumCulled = false (rigs.ts, src/chars), as a
 * pose moves their vertices off the rest shape. Each gets a fixed bounding sphere instead: its rest shape's, grown
 * by half and by 1.5 m, which holds any pose (a lunge, a rear, a death roll turns the body about a point inside it).
 */
function scan(scene: THREE.Scene): void {
  const list: THREE.Mesh[] = [];
  const visit = (o: THREE.Object3D): void => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh && !m.frustumCulled && !m.userData.lanePBound && m.bindMode === THREE.AttachedBindMode && !OFF.has('rig')) {
      m.userData.lanePBound = true;
      const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      const s = g.boundingSphere!.clone();   // attached bind mode: rest vertices are mesh-local as they stand
      s.radius = s.radius * 1.5 + 1.5;
      m.boundingSphere = s; m.frustumCulled = true;
    }
    const mm = o as THREE.Mesh;
    if (mm.isMesh && !(mm as THREE.InstancedMesh).isInstancedMesh && !(mm as THREE.BatchedMesh).isBatchedMesh && mm.frustumCulled && (mm.castShadow || hidden.includes(mm))) {
      if (!mm.geometry.boundingSphere) mm.geometry.computeBoundingSphere();
      list.push(mm);
    }
    for (const c of o.children) visit(c);
  };
  for (const c of scene.children) visit(c);
  casters = list;
}

/**
 * Hook for creature builders (beasts.ts): the index range from `furFrom` to the end of `mesh`'s geometry is fur
 * (locks a centimetre wide). The far sun cascade (texels ~9 cm, then filtered) cannot resolve them, so there the
 * body is drawn without them; the main pass and the near cascade are untouched.
 *   const furFrom = (R as unknown as { idx: number[] }).idx.length;   // before the first tuft
 *   ...; const mesh = R.build(mat); furShadowLod(mesh, furFrom);
 */
export function furShadowLod(mesh: THREE.Mesh, furFrom: number): void {
  const g = mesh.geometry, keep = { start: 0, count: Infinity };
  // lane T: the locks are shuffled (by a fixed seed) so that any first part of them is an even sprinkle over the
  // whole coat; beyond FUR_NEAR the main pass and the near cascade draw a share of them that falls with distance
  const locks = g.index ? shuffleLocks(g.index, furFrom) : 0;
  mesh.userData.furLocks = locks;
  const drawn = (cam: THREE.Camera): number => {
    if (!locks || cam !== mainCam || OFF.has('fur')) return Infinity;
    const e = mesh.matrixWorld.elements, p = cam.matrixWorld.elements;
    return furFrom + LOCK * Math.round(locks * furKeep(Math.hypot(e[12] - p[12], e[13] - p[13], e[14] - p[14])));
  };
  const set = (n: number): void => { keep.start = g.drawRange.start; keep.count = g.drawRange.count; g.setDrawRange(0, Math.min(n, keep.count)); };
  const put = (): void => { g.setDrawRange(keep.start, keep.count); };
  mesh.onBeforeRender = (_r, _s, cam) => set(drawn(cam));
  mesh.onAfterRender = put;
  mesh.onBeforeShadow = (_r, _o, cam, shadowCam) => set(sunShadow && shadowCam === sunShadow.getCamera(1) ? furFrom : drawn(cam));
  mesh.onAfterShadow = put;
}
/** indices per lock of fur (beasts.ts `tuft`: a quad and a triangle) */
const LOCK = 9;
/** Fur in the main pass (lane T): every lock up to FUR_NEAR metres, then a share that falls with distance, never
 * below FUR_MIN. A lock is a centimetre or two wide, under a pixel out there; the outline thins a lock at a time. */
export const FUR_NEAR = 35, FUR_MIN = 0.3;
export function furKeep(d: number): number { return d <= FUR_NEAR ? 1 : Math.max(FUR_MIN, Math.pow(FUR_NEAR / d, 1.5)); }
/** Shuffles the locks from index `from` on in place, by a fixed seed; returns how many there are (0: not all locks). */
export function shuffleLocks(index: THREE.BufferAttribute, from: number): number {
  const a = index.array as Uint16Array | Uint32Array, n = (a.length - from) / LOCK;
  if (n < 2 || n !== Math.floor(n)) return 0;
  let s = 7919; const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  const t = new Uint32Array(LOCK);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1)); if (j === i) continue;
    const pi = from + i * LOCK, pj = from + j * LOCK;
    for (let k = 0; k < LOCK; k++) t[k] = a[pi + k];
    for (let k = 0; k < LOCK; k++) a[pi + k] = a[pj + k];
    for (let k = 0; k < LOCK; k++) a[pj + k] = t[k];
  }
  index.needsUpdate = true;
  return n;
}

/** Distance from (x, y, z) to the vertical segment at (cx, cz) from y0 to y1. */
export function crownDist(x: number, y: number, z: number, cx: number, cz: number, y0: number, y1: number): number {
  return Math.hypot(cx - x, cz - z, Math.max(0, y0 - y, y - y1));
}
/** Lane T: the giant firs' far crown takes over from `GIANT_FAR[0]` to `GIANT_FAR[1]` metres (crown distance),
 * the two cross-faded by a screen dither in between, so no tree swaps at once. The crown runs from LO to HI. */
export const GIANT_FAR: [number, number] = [120, 136];
export const GIANT_CROWN = { lo: 0.45 * 165, hi: 165 };
/**
 * The shader side of a cross-faded level of detail (for patchMaterial): `near` fades out and `far` fades in over
 * [d0, d1] of crown distance, measured per instance as `crownDist` does, so the whole tree fades together. The
 * same screen-space dither on both, the one drawing exactly where the other does not.
 */
export function crownFade(which: 'near' | 'far', [d0, d1]: [number, number] = GIANT_FAR, { lo, hi } = GIANT_CROWN): { vertexPars: string; vertexMain: string; fragmentPars: string; fragmentColor: string } {
  const f = (v: number): string => v.toFixed(2);
  return {
    vertexPars: 'varying float vPhCF;',
    vertexMain: /* glsl */ `
      {
        #ifdef USE_INSTANCING
          vec3 phCB = instanceMatrix[3].xyz; float phCS = length( instanceMatrix[1].xyz );
        #else
          vec3 phCB = modelMatrix[3].xyz; float phCS = length( modelMatrix[1].xyz );
        #endif
        float phCY = max( 0.0, max( phCB.y + ${f(lo)} * phCS - cameraPosition.y, cameraPosition.y - phCB.y - ${f(hi)} * phCS ) );
        vPhCF = clamp( ( length( vec3( phCB.x - cameraPosition.x, phCY, phCB.z - cameraPosition.z ) ) - ${f(d0)} ) / ${f(d1 - d0)}, 0.0, 1.0 );
      }`,
    fragmentPars: 'varying float vPhCF;',
    fragmentColor: `{ float phCI = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); if ( phCI ${which === 'near' ? '<' : '>='} vPhCF ) discard; }`,
  };
}
const gates: (() => void)[] = [];
/** A single mesh's crown level (crownFade `which`, not instanced, not a caster): it is drawn only while the
 *  cross-fade can draw any of it, by its crown distance from the lens (set each view frame, installCulling). */
export function crownGate(mesh: THREE.Mesh, which: 'near' | 'far', [d0, d1]: [number, number] = GIANT_FAR, { lo, hi } = GIANT_CROWN): void {
  gates.push(() => {
    if (OFF.has('far')) return;
    const e = mesh.matrixWorld.elements, sy = Math.hypot(e[4], e[5], e[6]);
    const d = crownDist(_camPos.x, _camPos.y, _camPos.z, e[12], e[14], e[13] + lo * sy, e[13] + hi * sy);
    mesh.visible = which === 'near' ? d <= d1 + 1 : d >= d0 - 1;
  });
}
/**
 * A far model of foliage cards (treegen.ts `card`: rows of three vertices, the middle one the spine, two cells a
 * row): each row's two cells become one, edge to edge, so the card keeps its outline, its bend and its texture and
 * loses the slight cupping across it. Half the triangles. Returns null if the geometry is not all such cards.
 */
export function flattenCards(g: THREE.BufferGeometry): THREE.BufferGeometry | null {
  const a = g.index!.array, out: number[] = [];
  for (let i = 0; i < a.length; i += 12) {
    const p = a[i];
    // cell k=0: (p, p+1, p+3, p+1, p+4, p+3); cell k=1 the same from p+1
    if (i + 12 > a.length || a[i + 1] !== p + 1 || a[i + 2] !== p + 3 || a[i + 4] !== p + 4 || a[i + 6] !== p + 1 || a[i + 7] !== p + 2 || a[i + 10] !== p + 5) return null;
    out.push(p, p + 2, p + 3, p + 2, p + 5, p + 3);
  }
  const f = new THREE.BufferGeometry();
  for (const k in g.attributes) f.setAttribute(k, g.attributes[k]);
  f.setIndex(out); f.boundingSphere = g.boundingSphere?.clone() ?? null; f.boundingBox = g.boundingBox?.clone() ?? null;
  if (!f.boundingSphere) f.computeBoundingSphere();
  return f;
}

/**
 * Lane T: a copy of an instanced batch's material (and a depth material for its shadow) that dithers each instance
 * away as its distance across the ground from the camera goes from `from` to `to` metres, so a batch streamed to
 * a shorter radius (scatter.ts, the phone) thins out before its edge instead of popping there.
 */
export function farFade<M extends THREE.Material>(mat: M, from: number, to: number): { mat: M; depth: THREE.MeshDepthMaterial } {
  const f = (v: number): string => v.toFixed(2);
  const vs = (s: string): string => s.replace('#include <common>', '#include <common>\nvarying float vPhFF;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vPhFF = 1.0 - smoothstep( ${f(from)}, ${f(to)}, length( ( modelMatrix * instanceMatrix[3] ).xz - cameraPosition.xz ) );
#else
  vPhFF = 1.0;
#endif`);
  const fs = (s: string): string => s.replace('#include <common>', '#include <common>\nvarying float vPhFF;').replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  if ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) >= vPhFF ) discard;`);
  const wrap = (m: THREE.Material, base: THREE.Material | null): void => {
    const orig = base?.onBeforeCompile, key = base ? base.customProgramCacheKey() : 'depth';
    m.onBeforeCompile = (sh, r) => { if (orig) orig.call(m, sh, r); sh.vertexShader = vs(sh.vertexShader); sh.fragmentShader = fs(sh.fragmentShader); };
    m.customProgramCacheKey = () => `${key}:farfade${f(from)}-${f(to)}`;
  };
  const m = mat.clone() as M; wrap(m, mat);
  const depth = new THREE.MeshDepthMaterial(); wrap(depth, null);
  return { mat: m, depth };
}

/**
 * Lane T: the triangles of `g` (world-space vertices) grouped by the `cell`-metre grid cell their centre lies in,
 * one geometry per cell, so a big mesh can be culled a chunk at a time (batch.ts). The triangles and their
 * vertices are as they were, so the picture is too.
 */
export function chunkGeometry(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry[] {
  const idx = g.index!.array, P = g.attributes.position;
  const groups = new Map<string, number[]>();
  for (let t = 0; t < idx.length; t += 3) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) { const v = idx[t + k]; x += P.getX(v); y += P.getY(v); z += P.getZ(v); }
    const key = `${Math.floor(x / 3 / cell)},${Math.floor(y / 3 / cell)},${Math.floor(z / 3 / cell)}`;
    let l = groups.get(key); if (!l) groups.set(key, (l = [])); l.push(t);
  }
  if (groups.size < 2) return [g];
  const out: THREE.BufferGeometry[] = [];
  for (const tris of groups.values()) {
    const map = new Map<number, number>(), ni: number[] = [];
    for (const t of tris) for (let k = 0; k < 3; k++) { const v = idx[t + k]; let n = map.get(v); if (n === undefined) map.set(v, (n = map.size)); ni.push(n); }
    const c = new THREE.BufferGeometry();
    for (const name in g.attributes) {
      const a = g.attributes[name] as THREE.BufferAttribute, w = a.itemSize, src = a.array as Float32Array;
      const dst = new (src.constructor as Float32ArrayConstructor)(map.size * w);
      for (const [o, n] of map) for (let j = 0; j < w; j++) dst[n * w + j] = src[o * w + j];
      c.setAttribute(name, new THREE.BufferAttribute(dst, w, a.normalized));
    }
    c.setIndex(ni); c.computeBoundingSphere(); c.computeBoundingBox();
    out.push(c);
  }
  return out;
}

/**
 * Installs all of the above on gfx: instanced batches under `batchRoots` are culled per instance, every other
 * caster by its shadow, rigs by a pose-proof sphere. Call once, after the world is built (World.build).
 */
export function installCulling(gfx: Gfx, batchRoots: THREE.Object3D[]): void {
  mainCam = gfx.camera;
  const found: THREE.InstancedMesh[] = [];   // gathered first: registering adds the shadow copies as children
  for (const r of batchRoots) r.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isInstancedMesh || m.frustumCulled || m.userData.laneP) return;
    const g = m.geometry, tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    if ((tris >= MIN_TRIS || (gfx.quality.phone && g.hasAttribute('aCell'))) && !OFF.has('batch')) found.push(m);
  });
  for (const mesh of found) registerBatch(mesh, mesh.geometry.hasAttribute('aWind'));
  const sun = gfx.sun as unknown as THREE.Light & { shadow: { map: THREE.WebGLRenderTarget | null; camera: THREE.OrthographicCamera; getCamera(i: number): THREE.Camera; updateMatrices(l: THREE.Light, c: THREE.Camera): void; _cascadeData: THREE.Vector4[] } };
  sunShadow = sun.shadow;
  sun.shadow.camera.layers.enable(LAYER_SHADOW);   // the shadow pass sees layer 0 and the shadow-only copies
  let tick = 0;
  const r = gfx.renderer, sm = r.shadowMap, smRender = sm.render.bind(sm);
  // casters are left out just for the sun's pass of the main render, and put back right after it
  sm.render = (lights, scene, camera) => {
    const mine = camera === mainCam && sun.castShadow && !OFF.has('cast');
    // After the mine transition the sun is effectively black. Keep a valid map bound
    // for the existing shader, but skip both passes until the sun comes back.
    if (mine && lights.length === 1 && lights[0] === sun && sun.shadow.map && sun.intensity === 0) return;
    if (mine) hideCasters();
    try { smRender(lights, scene, camera); } finally { if (mine) restoreCasters(); }
  };
  // (WebGLRenderer calls a scene's onBeforeRender with (renderer, scene, camera, renderTarget) after updating the matrices, before shadows)
  const prev = gfx.scene.onBeforeRender as unknown as (...a: unknown[]) => void;
  gfx.scene.onBeforeRender = ((renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: unknown) => {
    prev.call(gfx.scene, renderer, scene, camera, target);
    if (camera !== mainCam) return;
    _camPos.setFromMatrixPosition(camera.matrixWorld); for (const g of gates) g();   // lane T: single crowns' levels
    if (tick++ % 30 === 0) scan(gfx.scene);   // enemies, riders and mounts come and go
    const cam = camera as THREE.PerspectiveCamera;
    let moved = forceNext || !_lastCam.equals(cam.matrixWorld) || !_lastProj.equals(cam.projectionMatrix);
    for (const b of batches) if (b.mesh.instanceMatrix.version !== b.ver) moved = true;
    if (!moved) return;
    forceNext = false; _lastCam.copy(cam.matrixWorld); _lastProj.copy(cam.projectionMatrix);
    // this frame's cascade slices: the same call three makes a moment later, when it renders the shadow map
    // (cascade i spans _cascadeData[i].x..y along the view; the first starts at the lens)
    sun.shadow.updateMatrices(sun, cam);
    const cd = sun.shadow._cascadeData, far = Math.min(sun.shadow.camera.far, cam.far);
    setView(cam, far, cd && cd.length >= 2 ? [[0, cd[0].y], [Math.max(0, cd[1].x), cd[1].y]] : undefined);
    cullStats.frames++; cullStats.view = 0; cullStats.shadow = 0; cullStats.total = 0;
    for (const b of batches) cullBatch(b);
  }) as unknown as typeof gfx.scene.onBeforeRender;
}
