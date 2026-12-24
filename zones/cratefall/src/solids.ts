// What you can stand on and bump into besides the land: the shapes the room gave its physics, unseen, one mesh for each place.
// Doors, gates and whatever else moves carry their own (src/movers.ts), so shapes the room opens and shuts stay behind. So do the decks
// that carry people (`rides`): to the room they are fixed bodies it puts elsewhere each frame, and here they'd stand still in the air.
import { BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, IcosahedronGeometry, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { solid, type Space } from '@engine2/sdk';
import { RAPIER, type Physics } from './room/core/physics.ts';
import { placeOf, type Place } from './convert.ts';
import { unmissed } from './travel.ts';
import { inWay } from './ways.ts';

const ONE = new Vector3(1, 1, 1), EDGE = 250;
export function solids(spaces: Record<Place, Space>, physics: Physics, rides: ReadonlySet<number>): string {
  const heaps = new Map<Place, { v: number[]; i: number[] }>(), v = new Vector3(), at = new Matrix4(), q = new Quaternion(); let shapes = 0, triangles = 0, left = 0;
  physics.world.forEachCollider((c) => {
    if (c.isSensor() || physics.toggles.has(c.handle) || rides.has(c.handle) || (c.parent() && !c.parent()!.isFixed())) { left++; return; }
    const s = c.shape as any, T = RAPIER.ShapeType; let points: ArrayLike<number>, index: ArrayLike<number>;
    if (s.type === T.TriMesh || s.type === T.ConvexPolyhedron) { points = s.vertices; index = s.indices; if (!index) { left++; return; } }
    else {
      const g = s.type === T.Cuboid ? new BoxGeometry(s.halfExtents.x * 2, s.halfExtents.y * 2, s.halfExtents.z * 2) : s.type === T.Cylinder ? new CylinderGeometry(s.radius, s.radius, s.halfHeight * 2, 8) : s.type === T.Ball ? new IcosahedronGeometry(s.radius, 1) : null;
      if (!g) { left++; return; }
      points = g.attributes.position.array; index = g.index?.array ?? Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i);
    }
    const p = c.translation(), r = c.rotation(); at.compose(v.set(p.x, p.y, p.z), q.set(r.x, r.y, r.z, r.w), ONE);
    const world: number[] = [], mid = [0, 0, 0];
    for (let i = 0; i < points.length; i += 3) { v.set(points[i], points[i + 1], points[i + 2]).applyMatrix4(at).toArray(world, i); for (let k = 0; k < 3; k++) mid[k] += world[i + k] / (points.length / 3); }
    if (Math.max(Math.abs(mid[0]), Math.abs(mid[2])) > EDGE) { left++; return; }
    if (mid[1] > -30) {
      const size = Math.max(...[0, 1, 2].map((k) => { let a = Infinity, b = -Infinity; for (let i = k; i < world.length; i += 3) { a = Math.min(a, world[i]); b = Math.max(b, world[i]); } return b - a; }));
      // what isn't drawn over a shaft or before its gate (build-room.ts) can't be bumped into there either
      if (unmissed(mid[0], mid[2], size) || (size <= 5 && inWay(mid[0], mid[2]))) { left++; return; }
    }
    const place = placeOf(mid[0], mid[1], mid[2]); let h = heaps.get(place); if (!h) heaps.set(place, (h = { v: [], i: [] }));
    const base = h.v.length / 3; world.forEach((x, i) => h.v.push(i % 3 === 1 ? x : Math.min(EDGE, Math.max(-EDGE, x)))); for (let i = 0; i < index.length; i++) h.i.push(base + index[i]);
    shapes++; triangles += index.length / 3;
  });
  for (const [place, h] of heaps) {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(h.v), 3)); g.setIndex(h.i); g.computeVertexNormals();
    const m = solid(new Mesh(g), { surface: 'stone' }); m.name = 'solid stone and wood'; m.visible = false; spaces[place].add(m);
  }
  return `${shapes} solid shapes, ${triangles.toLocaleString('en')} triangles; ${left} that move, open or lie outside left to the rest`;
}
