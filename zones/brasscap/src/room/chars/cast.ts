// Whose shadow is worth drawing: everybody's costs a draw of its own in the map of what moves. Somebody
// behind a counter stands in the shade of the house, so from the street there is nothing of theirs to see.
import type { Object3D } from 'three';
import { LAYER_SHADOW_MOVE } from '../render/shadows.ts';

/** Someone indoors casts for whoever is this near them, in metres: in the room, or at its door. */
export const CAST_INDOORS = 11;

const kept = new WeakMap<Object3D, Object3D[]>();

/** Does this person cast a shadow? Ask each frame they are posed: a body that steps to another of its levels sets its layers again. */
export function casting(root: Object3D, on: boolean): void {
  const was = kept.get(root);
  if (on) {
    if (!was) return;
    for (const o of was) o.layers.enable(LAYER_SHADOW_MOVE);
    kept.delete(root);
    return;
  }
  if (was) {
    for (const o of was) o.layers.disable(LAYER_SHADOW_MOVE);
    return;
  }
  const list: Object3D[] = [];
  root.traverse((o) => {
    if (!o.layers.isEnabled(LAYER_SHADOW_MOVE)) return;
    o.layers.disable(LAYER_SHADOW_MOVE);
    list.push(o);
  });
  kept.set(root, list);
}
