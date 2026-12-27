// Who casts the sun's shadows: the render base's shadow maps (src/base/light.ts)
// draw the near range from one layer and the static far range from another.
import * as THREE from 'three';

/** Still objects on this layer cast into the near shadow maps. */
export const LAYER_SHADOW_NEAR = 1;
/** Objects on this layer cast into the far (static) shadow map. */
export const LAYER_SHADOW_FAR = 2;

/** Moving casters: they have a map of their own over the near range, so the still one need not be redrawn for them. */
export const LAYER_SHADOW_MOVE = 3;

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

/** Rooms with walls and a roof: their middles and halves (world/room-view.ts puts them here). */
export const ROOFED: { mid: THREE.Vector3; half: THREE.Vector3; when?: unknown }[] = [];
/** How near the lens has to be to a room for the shadows of those in it to be seen, m. */
const PEER = 3;
/** Whether `p` is in a room that a lens at `eye` is not near. */
export function roomsAt(p: THREE.Vector3, eye: THREE.Vector3): boolean {
  for (let i = 0; i < ROOFED.length; i++) {
    const { mid, half, when } = ROOFED[i]!;
    // (a room of one stage of the town only: before it is built people stand there under the sky)
    if (when) continue;
    if (Math.abs(p.x - mid.x) < half.x && Math.abs(p.y - mid.y) < half.y + 0.5 && Math.abs(p.z - mid.z) < half.z)
      return Math.max(Math.abs(eye.x - mid.x) - half.x, Math.abs(eye.y - mid.y) - half.y, Math.abs(eye.z - mid.z) - half.z) > PEER;
  }
  return false;
}

/** Mark a moving object as a caster in the near range only. (A part with `userData.casts` false has another that casts for it.) */
export function castsDynamic(o: THREE.Object3D): void {
  o.traverse((c) => {
    if (c.userData.casts !== false) c.layers.enable(LAYER_SHADOW_MOVE);
  });
}
