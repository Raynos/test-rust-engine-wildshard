// From inside the Brass Bell, any visible exterior piece has to be seen
// through one of the windows or doors. Keep all its shadow layers intact.
import { indoors } from '../render/lit.ts';
import { ROOFED } from '../render/shadows.ts';
import type { When } from '../game/data/town-stages.ts';
import type { V3 } from './props/joinery.ts';
import { Box3 } from 'three';
import type { Frustum, Object3D, Vector3 } from 'three';

type Opening = { x0: number; x1: number; y0: number; y1: number };
type Portal = Opening & { axis: 'x' | 'z'; at: number };
interface RoomBox {
  mid: Vector3;
  half: Vector3;
  front: Vector3;
  fill: [number, number];
  portals?: Portal[];
  /** This light only from one stage of the town to another (dress.ts `staged`). */
  when?: When;
}

export const ROOM_BOXES: RoomBox[] = ROOFED as RoomBox[];
const aperture = new Box3(), interior = new Box3();
const visible: Portal[] = [];

/** In the west-facing hall, the front and back run along Z. The side
 * windows are measured from their wall centres, looking in from outside. */
export function bellOpenings(x: number, y: number, z: number, width: number, depth: number,
  front: Opening[], back: Opening[], left: Opening[], right: Opening[]): Portal[] {
  const out: Portal[] = [];
  function wall(axis: 'x' | 'z', at: number, centre: number, sign: number, holes: Opening[]) {
    for (const h of holes) {
      const a = centre + sign * h.x0, b = centre + sign * h.x1;
      out.push({ axis, at, x0: Math.min(a, b) - 0.15, x1: Math.max(a, b) + 0.15, y0: y + h.y0 - 0.15, y1: y + h.y1 + 0.15 });
    }
  }
  wall('x', x, z, 1, front);
  wall('x', x + depth, z, 1, back);
  wall('z', z - width / 2, x + depth / 2, -1, left);
  wall('z', z + width / 2, x + depth / 2, 1, right);
  return out;
}

interface Block {
  whole: Object3D | null;
  box: Box3;
  pieces: { o: Object3D; box: Box3 }[];
  kids: Block[];
  shut: boolean;
}

// Project each aperture at the near and far faces of the box. Taking
// the wider bound on each axis keeps corners and partly seen silhouettes.
function outside(eye: Vector3, box: Box3): boolean {
  if (interior.intersectsBox(box)) return false;
  for (const p of visible) {
    const k = p.axis, u = k === 'x' ? 'z' : 'x';
    const d = p.at - eye[k];
    const far = ((d > 0 ? box.max[k] : box.min[k]) - eye[k]) / d;
    if (far < 1) continue;
    const near = Math.max(1, ((d > 0 ? box.min[k] : box.max[k]) - eye[k]) / d);
    const l = p.x0 - eye[u], r = p.x1 - eye[u], b = p.y0 - eye.y, t = p.y1 - eye.y;
    if (box.max[u] < eye[u] + l * (l < 0 ? far : near) || box.min[u] > eye[u] + r * (r > 0 ? far : near)) continue;
    if (box.max.y < eye.y + b * (b < 0 ? far : near) || box.min.y > eye.y + t * (t > 0 ? far : near)) continue;
    return false;
  }
  return true;
}

function screen(nodes: Block[], eye: Vector3, fr: Frustum): void {
  for (const n of nodes) {
    if (n.shut) {
      if (n.whole?.visible && outside(eye, n.box)) n.whole.layers.disable(0);
    } else if (n.kids.length) screen(n.kids, eye, fr);
    else for (const p of n.pieces) {
      if (p.o.visible && p.o.layers.isEnabled(0) &&
          (!fr.intersectsBox(p.box) || outside(eye, p.box))) p.o.layers.disable(0);
    }
  }
}

/** Called after the block walk has restored each visible camera layer. */
export function hideOutside(fr: Frustum, eye: Vector3, roots: Block[]): void {
  for (const room of ROOM_BOXES) {
    const { mid, half, front, portals } = room;
    if (!portals || front.x >= 0 || Math.abs(front.z) > 1e-6) continue;
    if (Math.abs(eye.x - mid.x) >= half.x - 0.25 || Math.abs(eye.z - mid.z) >= half.z - 0.25 ||
        eye.y < mid.y - half.y + 0.2 || eye.y >= mid.y + half.y - 0.2) continue;
    // A cutscene or an orthographic view can have a different eye.
    for (let i = 0; i < 4; i++) if (Math.abs(fr.planes[i]!.distanceToPoint(eye)) > 0.001) return;
    interior.min.copy(mid).sub(half);
    interior.max.copy(mid).add(half);
    interior.expandByScalar(0.4);
    visible.length = 0;
    for (const p of portals) {
      if (p.axis === 'x') {
        aperture.min.set(p.at - 0.2, p.y0, p.x0);
        aperture.max.set(p.at + 0.2, p.y1, p.x1);
      } else {
        aperture.min.set(p.x0, p.y0, p.at - 0.2);
        aperture.max.set(p.x1, p.y1, p.at + 0.2);
      }
      if (fr.intersectsBox(aperture)) visible.push(p);
    }
    screen(roots, eye, fr);
    return;
  }
}

/** The light in every room (render/lit.ts `indoors`): what has been round these walls is warm, and the evening sun on a floor is gold. */
export const TINT: V3 = [1.08, 0.98, 0.92];
const BEAM: V3 = [1.55, 1.5, 1.45];

/**
 * Each frame: the room nearest the camera is the one the light knows about
 * (render/lit.ts `indoors`). Two are never looked into at once: they are a
 * street or a shop apart.
 */
export function lightRooms(cam: Vector3, now: (w: When) => boolean = () => true): void {
  let best = 45;
  let on: (typeof ROOM_BOXES)[number] | null = null;
  for (const r of ROOM_BOXES) {
    if (r.when && !now(r.when)) continue;
    const dx = Math.max(0, Math.abs(cam.x - r.mid.x) - r.half.x);
    const dy = Math.max(0, Math.abs(cam.y - r.mid.y) - r.half.y);
    const dz = Math.max(0, Math.abs(cam.z - r.mid.z) - r.half.z);
    const dist = Math.hypot(dx, dy, dz);
    if (dist < best) {
      best = dist;
      on = r;
    }
  }
  if (!on) {
    indoors.mid.set(0, -9999, 0);
    return;
  }
  indoors.mid.copy(on.mid);
  indoors.half.copy(on.half);
  indoors.front.copy(on.front);
  indoors.fill.set(on.fill[0], on.fill[1]);
  indoors.tint.set(...TINT);
  indoors.beam.set(...BEAM);
}
