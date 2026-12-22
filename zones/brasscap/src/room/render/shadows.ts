// Who casts the sun's shadows: the render base's shadow maps (src/base/light.ts)
// draw the near range from one layer and the static far range from another.
import * as THREE from 'three';

/** Objects on this layer cast into the near (per-frame) shadow map. */
export const LAYER_SHADOW_NEAR = 1;
/** Objects on this layer cast into the far (static) shadow map. */
export const LAYER_SHADOW_FAR = 2;

/** Static casters with a bound: the near pass leaves out a big one whose box is wide of its map (see `pickNear`). */
const bounded: { o: THREE.Object3D; s: THREE.Sphere }[] = [];

/**
 * Mark a static object as a shadow caster in both ranges. With `bound` (its
 * world bounding sphere, for a single mesh that never moves) the near pass
 * may leave it out when it cannot shadow what the map holds.
 */
export function castsStatic(o: THREE.Object3D, bound?: THREE.Sphere): void {
  o.traverse((c) => {
    c.layers.enable(LAYER_SHADOW_NEAR);
    c.layers.enable(LAYER_SHADOW_FAR);
  });
  if (bound) bounded.push({ o, s: bound.clone() });
}

/** Take a static caster out of the near pass for good (it can never shadow what is seen: the mines, cull-logic.ts). */
export function castsFarOnly(o: THREE.Object3D): void {
  o.traverse((c) => c.layers.disable(LAYER_SHADOW_NEAR));
  for (let i = bounded.length - 1; i >= 0; i--) if (bounded[i]!.o === o) bounded.splice(i, 1);
}

/**
 * The render base's near map with a reach (src/base/light.ts) is a short box; the renderer
 * tests a caster against it by its bounding sphere, which for a far block 200 m across, or a
 * cell standing tall on a slope, takes in casters a long way off. Before the map is drawn:
 * every big bounded caster whose box is out of the map's frustum leaves the near pass.
 */
export function pickNear(cam: THREE.OrthographicCamera, minR = 30): void {
  // the map's box in world space (an axis-aligned bound of its corners), for the test on the world's axes
  const inv = cam.matrixWorldInverse;
  _wb.makeEmpty();
  for (let i = 0; i < 8; i++)
    _wb.expandByPoint(_p.set(i & 1 ? cam.right : cam.left, i & 2 ? cam.top : cam.bottom, i & 4 ? -cam.far : -cam.near).applyMatrix4(cam.matrixWorld));
  for (const b of bounded) {
    if (b.s.radius < minR) continue;
    const o = b.o as THREE.Mesh & { boundingBox?: THREE.Box3 | null };
    const box = o.boundingBox ?? o.geometry?.boundingBox;
    if (!box) continue;
    // apart on the world's axes, or on the map's own (the box's corners seen from the sun)
    let on = _wb.intersectsBox(box);
    if (on) {
      _lb.makeEmpty();
      for (let i = 0; i < 8; i++) _lb.expandByPoint(_p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(inv));
      on = _lb.max.x >= cam.left && _lb.min.x <= cam.right && _lb.max.y >= cam.bottom && _lb.min.y <= cam.top && _lb.max.z >= -cam.far && _lb.min.z <= -cam.near;
    }
    if (on) o.layers.enable(LAYER_SHADOW_NEAR);
    else o.layers.disable(LAYER_SHADOW_NEAR);
  }
}
const _wb = new THREE.Box3();
const _lb = new THREE.Box3();
const _p = new THREE.Vector3();

/** Mark a moving object as a caster in the near range only. */
export function castsDynamic(o: THREE.Object3D): void {
  o.traverse((c) => c.layers.enable(LAYER_SHADOW_NEAR));
}
