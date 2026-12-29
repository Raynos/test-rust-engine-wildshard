import * as THREE from 'three';
import { CASTER } from '../world/chunks.ts';
import { ChunkCull } from './chunk-cull.ts';
import { fieldstoneBatch } from './fieldstone-batch.ts';
import { cullHorizon, HorizonView } from './horizon-cull.ts';
import { worldMat } from './material.ts';
import { looseCasters } from '../../cuts/batches.ts';
import { wallParts, wallViews } from './wall-cull.ts';
import type { WallCull } from './wall-cull.ts';

/**
 * Distance culling for things that are objects of their own (robots, townsfolk, the park's moving
 * props, rings, pickups): the static world drops what would cover a couple of pixels (see
 * world/chunks.ts), and these get the same treatment. Each is one or more draw calls however small
 * it is on screen, and a wide view holds a hundred of them past 200 m.
 *
 * A thing is left out of a frame when its bounding sphere would be under `px` rendered pixels
 * across. It is hidden only for the length of the render (`hide` before, `show` after), so game
 * logic that reads or sets `visible` never sees it. Large things (a crane, a cable, a sky card) are
 * never under the size. Instanced fields keep their own size and detail rules.
 *
 * The same pass keeps them out of the shadow map where their shadow would not be seen. A thing of
 * its own is one more draw call in every cascade it falls in, and the light's box takes in far more
 * ground than the shadows drawn on screen reach: a person past `castFolk` metres (whose shadow is a
 * few pixels of a wide frame, and who keeps the dark patch at their feet) and anything past the
 * shadows' own reach cast nothing for that frame. A character standing so near the camera that its
 * whole shadow lies in the near cascade (the hero, always) is left out of the far one, which shades
 * ground twenty metres and more away. And a pool of instances with nothing in it (no loot on the
 * ground, no debris in the air) is not drawn at all.
 */
/** How far the sun's shadows are drawn (world/environment.ts keeps it). */
export const CAST = {
  reach: 80,
  /** the far cascade's frustum, where on the view's depth it takes over from the near one, and metres of shadow per metre of height */
  farFrustum: null as unknown, split: 20, slope: 1,
};

// The beds are immutable. Preflight and culling must use the same two
// batches, including the bedWorld/bedView shader on their cloned materials.
const stones = new WeakMap<THREE.Object3D, ReturnType<typeof fieldstoneBatch>>();
export function fieldstoneFor(group: THREE.Object3D) {
  if (group.name !== 'Highland fieldstone') return;
  if (!stones.has(group)) stones.set(group, fieldstoneBatch(group, () => CASTER.frusta));
  return stones.get(group);
}

export class FarCull {
  /** rendered pixels across, under which a thing is not drawn */
  px = 9;
  /** the same in a landscape frame, which is under half as tall in pixels and holds far more of the zone */
  pxWide = 12;
  /** metres past which one of a crowd (townsfolk, adventurers) casts no shadow */
  castFolk = 24;
  /** metres past the shadows' reach that a thing still casts (a tall one throws its shadow back toward the eye) */
  castPad = 10;
  private walls?: WallCull;
  private readonly eye = new THREE.Vector3();
  private readonly lens = new HorizonView();
  private readonly horizons = new WeakSet<THREE.Object3D>();
  private readonly casters = new WeakMap<THREE.Scene, ReturnType<typeof looseCasters>>();
  private activeCasters?: ReturnType<typeof looseCasters>;
  private activeStones?: ReturnType<typeof fieldstoneBatch>;
  private hidden: THREE.Object3D[] = [];
  private uncast: THREE.Object3D[] = [];
  private readonly inactive: THREE.Object3D[] = [];
  readonly actorGroups: THREE.Group[] = [];

  /** Run before either camera. The character rosters stream in after their
   * stands and far meshes, so the initial geometry scan may see no skeletons.
   * Skip matrix walks only for explicitly registered, already hidden actors.
   * Their visible proxies are separate children and still update normally. */
  restActors() {
    for (const group of this.actorGroups) {
      if (!group.visible) this.restRig(group);
      else for (const actor of group.children) {
        if (!actor.visible && actor.children.length) this.restRig(actor);
      }
    }
  }

  private size = new WeakMap<THREE.Object3D, { r: number; n: number }>();

  hide(scene: THREE.Scene, camera: THREE.PerspectiveCamera, viewportPx: number) {
    // metres across, per metre of distance, that `px` pixels cover
    const k = ((camera.aspect > 1.2 ? this.pxWide : this.px) * 2 * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom / Math.max(1, viewportPx);
    const eye = camera.position;
    STAMP.frame = ++this.frame;
    this.walls = wallViews.get(camera);
    this.eye.copy(eye);
    const rigid = worldMat();
    if (!this.casters.has(scene)) this.casters.set(scene, looseCasters(scene, rigid, () => CASTER.frusta));
    this.lens.camera = camera;
    for (const c of scene.children) {
      if (!c.visible) {
        if (this.crowds.get(c)) this.restRig(c);
        continue;
      }
      if ((c as { isLight?: boolean }).isLight) continue;
      // The immutable horizon and groves have loose aggregate bounds.
      if ((c.name === 'beyond' || c.name === 'far range' || c.name === 'Quarry pine stands') && !this.horizons.has(c)) {
        this.horizons.add(c);
        for (const child of c.children) {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh || mesh.castShadow) continue;
          if ((mesh as THREE.InstancedMesh).isInstancedMesh) {
            if (mesh.name === 'Foothill firs') cullForest(mesh as THREE.InstancedMesh, this);
            if (c.name === 'Quarry pine stands') cullForest(mesh as THREE.InstancedMesh);
          }
          if (mesh.name === 'beyond-yard' && !mesh.frustumCulled) cullYard(mesh, this.lens);
          if (mesh.name === 'beyond-land' || c.name === 'far range') cullHorizon(mesh, this.lens, mesh.name === 'beyond-land');
        }
      }
      const pool = c as THREE.InstancedMesh;
      if (pool.isInstancedMesh && pool.count === 0) { c.visible = false; this.hidden.push(c); continue; }
      // Only known rigid pools (including the placed cogs) have bounds
      // described entirely by the live instance matrices.
      if (pool.isInstancedMesh && !pool.castShadow && !pool.frustumCulled &&
          (pool.name === 'traffic-drones' || pool.material === rigid || pool.name.startsWith('In flight / '))) {
        cullMoving(pool);
      }
      const crowd = this.crowd(c);
      if (crowd || herd(c)) {
        const far = Math.min(this.castFolk, CAST.reach);
        for (const e of c.children) {
          if (e.visible) { this.test(e, eye, k, far); this.nearOnly(e, eye); }
          else if (crowd && e.children.length) this.restRig(e);
        }
      } else { this.test(c, eye, k, CAST.reach + this.castPad); this.nearOnly(c, eye); }
      const beds = fieldstoneFor(c);
      if (beds && camera.layers.isEnabled(0)) {
        this.activeStones = beds;
        beds.begin(camera);
      }
    }
    this.activeCasters = this.casters.get(scene);
    this.activeCasters?.begin(this.uncast);
  }

  /** A character whose shadow ends short of where the far cascade begins is not drawn into that cascade this frame. */
  private nearOnly(o: THREE.Object3D, eye: THREE.Vector3) {
    if (!this.nearSplit) return;
    if ((o as THREE.Mesh).isMesh && !(o as THREE.SkinnedMesh).isSkinnedMesh && o.children.length === 0) {
      // a crowd member's one-mesh far form
      const g = (o as THREE.Mesh).geometry;
      if (!o.castShadow || !g.boundingSphere) return;
      const d = _c.setFromMatrixPosition(o.matrixWorld).distanceTo(eye), h = 2 * g.boundingSphere.radius;
      if (d + h * (0.5 + CAST.slope) < CAST.split) mark(o as THREE.Mesh, this.frame);
      return;
    }
    let h = this.tall.get(o);
    if (h === undefined) {
      h = 0;
      o.traverse((c) => { const m = c as THREE.SkinnedMesh; if (m.isSkinnedMesh) { if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); h = Math.max(h!, 2 * m.geometry.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis()); } });
      this.tall.set(o, h);
    }
    if (!(h > 0)) return;
    const d = _c.setFromMatrixPosition(o.matrixWorld).distanceTo(eye);
    if (d + h * (0.5 + CAST.slope) >= CAST.split) return;
    const f = this.frame;
    o.traverseVisible((c) => { if (c.castShadow && (c as THREE.Mesh).isMesh) mark(c as THREE.Mesh, f); });
  }
  /** off: every character is drawn into both cascades, as before */
  nearSplit = true;
  private tall = new WeakMap<THREE.Object3D, number>();
  private frame = 1;

  /**
   * The townsfolk and the adventurers: one group at the origin holding every body, each body's
   * one-mesh far form and whatever they carry, all placed in the world on their own.
   */
  private crowd(o: THREE.Object3D): boolean {
    if ((o as THREE.Mesh).isMesh || o.children.length < 8 || o.position.lengthSq() > 0) return false;
    let v = this.crowds.get(o);
    if (v === undefined) { v = false; o.traverse((c) => { if ((c as THREE.SkinnedMesh).isSkinnedMesh) v = true; }); this.crowds.set(o, v); }
    return v;
  }
  private crowds = new WeakMap<THREE.Object3D, boolean>();

  // A distant resident has a separate, visible proxy. Three updates the
  // entire hidden skeleton anyway. Skip only the ordinary root traversal
  // during this render, leaving simulation and custom update hooks alone.
  private restRig(root: THREE.Object3D) {
    if (root.updateMatrixWorld !== THREE.Object3D.prototype.updateMatrixWorld) return;
    root.updateMatrixWorld = skipRig;
    this.inactive.push(root);
  }

  show() {
    this.activeCasters?.end();
    this.activeCasters = undefined;
    this.lens.camera = undefined;
    this.activeStones?.end();
    this.activeStones = undefined;
    for (const root of this.inactive) {
      root.updateMatrixWorld = THREE.Object3D.prototype.updateMatrixWorld;
      root.matrixWorldNeedsUpdate = true;
    }
    this.inactive.length = 0;
    for (const o of this.hidden) o.visible = true;
    this.hidden.length = 0;
    for (const o of this.uncast) o.castShadow = true;
    this.uncast.length = 0;
  }

  behindWall(sphere: THREE.Sphere) {
    return this.walls?.hidden(sphere.getBoundingBox(_box)) ?? false;
  }

  private uncastMesh = (c: THREE.Object3D) => {
    const mesh = c as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.castShadow) { mesh.castShadow = false; this.uncast.push(mesh); }
    // Only non-casters on the main layer. A gate's open centre and a rig's
    // rest pose are poor proxies for what the camera can see right now.
    if (!this.walls || !wallParts.has(mesh) || !mesh.frustumCulled || mesh.layers.mask !== 1 || mesh.children.length) return;
    mesh.updateWorldMatrix(true, false);
    const skin = mesh as THREE.SkinnedMesh;
    if (skin.isSkinnedMesh) {
      if (!skin.boundingSphere) return;
      _sphere.copy(skin.boundingSphere).applyMatrix4(mesh.matrixWorld).getBoundingBox(_box);
    } else {
      const g = mesh.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      _box.copy(g.boundingBox!).applyMatrix4(mesh.matrixWorld);
      // The two single-sided signs face opposite directions.
      if (g.type === 'PlaneGeometry' && !Array.isArray(mesh.material) && mesh.material.side === THREE.FrontSide &&
          mesh.worldToLocal(_c.copy(this.eye)).z < -.02) {
        mesh.visible = false; this.hidden.push(mesh); return;
      }
    }
    if (this.walls.hidden(_box.expandByScalar(.1))) { mesh.visible = false; this.hidden.push(mesh); }
  };

  private test(o: THREE.Object3D, eye: THREE.Vector3, k: number, castFar: number) {
    let s = this.size.get(o);
    if (!s || s.n !== o.children.length) this.size.set(o, s = { r: radiusOf(o), n: o.children.length });
    if (!(s.r > 0)) {
      // Spaced fieldstone instances use a LOD node per bed. Their own
      // frustum test still applies to whichever level the renderer chooses.
      if ((o as THREE.LOD).isLOD && this.walls && o.position.distanceTo(eye) > castFar + 40) {
        _box.setFromObject(o);
        if (!_box.isEmpty() && _box.distanceToPoint(eye) > castFar && this.walls.hidden(_box)) {
          o.visible = false; this.hidden.push(o);
        }
      }
      return;
    }
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) _c.copy(mesh.geometry.boundingSphere!.center).applyMatrix4(o.matrixWorld); else _c.setFromMatrixPosition(o.matrixWorld);
    const d = _c.distanceTo(eye);
    if (d * k > 2 * s.r) { o.visible = false; this.hidden.push(o); return; }
    if (d - s.r > castFar) {
      // (whatever casts now: a body swapped for its far form, a weapon drawn, are other meshes than last frame's)
      o.traverseVisible(this.uncastMesh);
      // Only reject a whole prop beyond shadow reach. Refit its current
      // bounds (including moving parts) before trusting an occluder.
      if (this.walls && d > CAST.reach + this.castPad + s.r && !this.tall.get(o)) {
        _box.setFromObject(o);
        if (!_box.isEmpty() && this.walls.hidden(_box.expandByScalar(.1))) {
          o.visible = false; this.hidden.push(o);
        }
      }
    }
  }
}

function skipRig() {}

const _c = new THREE.Vector3(), _box = new THREE.Box3(), _sphere = new THREE.Sphere();

/** Keep a mesh out of the far cascade for the frame being drawn (its frustum test is wrapped once, the first time). */
function mark(m: THREE.Mesh, frame: number) {
  const u = m.userData as { nearCast?: number };
  if (u.nearCast === undefined) {
    const base = m.intersectsFrustum;
    m.intersectsFrustum = function (this: THREE.Mesh, f: THREE.Frustum) { return f === CAST.farFrustum && (this.userData as { nearCast?: number }).nearCast === STAMP.frame ? false : base.call(this, f); } as typeof m.intersectsFrustum;
  }
  u.nearCast = frame;
}
const STAMP = { frame: 0 };

/** A group that only holds other things, each standing somewhere of its own (the townsfolk, the adventurers). */
function herd(o: THREE.Object3D) {
  if ((o as THREE.Mesh).isMesh || o.children.length < 4 || o.position.lengthSq() > 0) return false;
  for (const c of o.children) if ((c as THREE.Mesh).isMesh || c.children.length === 0 || c.position.lengthSq() === 0) return false;
  return true;
}

/** Bounding radius of a thing, or 0 for what must not be culled here. */
function radiusOf(o: THREE.Object3D): number {
  let own = false, any = false;
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.isMesh || (c as THREE.Points).isPoints || (c as THREE.Line).isLine) { any = true; if (!c.frustumCulled || (c as THREE.InstancedMesh).isInstancedMesh || !m.isMesh) own = true; }
  });
  if (own || !any) return 0;
  const mesh = o as THREE.Mesh;
  if (mesh.isMesh && o.children.length === 0) {
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
    return mesh.geometry.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis();
  }
  if (mesh.isMesh && !mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  _box.setFromObject(o);
  if (_box.isEmpty()) return 0;
  return _box.getBoundingSphere(_sphere).radius;
}


/** Compact the static stand into one instance draw. Keep the original bounding
 * sphere and order so a turn can bring every tree back, including after a zero. */
function cullForest(mesh: THREE.InstancedMesh, cull?: FarCull) {
  if (mesh.instanceColor || mesh.morphTexture || !mesh.frustumCulled) return;
  const g = mesh.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  mesh.computeBoundingSphere();
  const matrices = mesh.instanceMatrix, source = matrices.array.slice();
  const spheres: THREE.Sphere[] = [], mat = new THREE.Matrix4(), world = new THREE.Sphere();
  const ids = new Int32Array(mesh.count).fill(-1);
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, mat);
    spheres.push(g.boundingSphere!.clone().applyMatrix4(mat));
  }
  mesh.intersectsFrustum = (frustum) => {
    const f = frustum as THREE.Frustum;
    if (!cull && !f.intersectsObject(mesh)) return false;
    let n = 0, changed = false;
    for (let i = 0; i < spheres.length; i++) {
      world.copy(spheres[i]).applyMatrix4(mesh.matrixWorld);
      if (!f.intersectsSphere(world) || cull?.behindWall(world)) continue;
      if (ids[n] !== i) {
        ids[n] = i; changed = true;
        for (let j = 0; j < 16; j++) matrices.array[n * 16 + j] = source[i * 16 + j];
      }
      n++;
    }
    mesh.count = n;
    if (changed) {
      matrices.clearUpdateRanges(); matrices.addUpdateRange(0, n * 16);
      matrices.needsUpdate = true;
    }
    return n > 0;
  };
}

// Dynamic rigid pools can span the map. Leave their slots and per-instance
// data intact, rejecting the draw only if every live instance misses the lens.
function cullMoving(mesh: THREE.InstancedMesh) {
  const g = mesh.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const mat = new THREE.Matrix4(), sphere = new THREE.Sphere();
  mesh.frustumCulled = true;
  mesh.intersectsFrustum = f => {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, mat);
      sphere.copy(g.boundingSphere!).applyMatrix4(mat).applyMatrix4(mesh.matrixWorld);
      if (!sphere.radius) continue;
      sphere.radius += .01;
      if (f.intersectsSphere(sphere)) return true;
    }
    return false;
  };
}

/** Unmoving cranes, towers and power lines, built directly in world space. */
function cullYard(mesh: THREE.Mesh, lens: HorizonView) {
  const geo = mesh.geometry, pos = geo.attributes.position.array, index = geo.index;
  if (!index || !(pos instanceof Float32Array) || Array.isArray(mesh.material) || mesh.material.side !== THREE.FrontSide) return;
  const src = index.array;
  if (!(src instanceof Uint16Array || src instanceof Uint32Array)) return;
  if (!geo.boundingBox) geo.computeBoundingBox();
  const count = src.length;
  const runs = new ChunkCull(src, pos, null, geo.boundingBox!, count);
  geo.setIndex(runs.index);
  mesh.frustumCulled = true;
  let view: THREE.Frustum;
  mesh.intersectsFrustum = (f) => {
    view = f as THREE.Frustum;
    if (!view.intersectsBox(geo.boundingBox!)) return false;
    const cam = lens.camera;
    return !cam || !lens.matches(view) || runs.prepare(0, view, cam.position, 0, count, wallViews.get(cam)) > 0;
  };
  mesh.onBeforeRender = (_r, _scene, cam) => geo.setDrawRange(0, runs.select(0, view, cam.position, 0, count, wallViews.get(cam)));
}
