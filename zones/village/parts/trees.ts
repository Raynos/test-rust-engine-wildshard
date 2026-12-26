// 1,153 trees of 12 shapes. Crowns are loose leaves that grow bigger and fewer with distance; the wood is a mesh of its own.
import { BufferAttribute, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Vector3, type BufferGeometry } from 'three';
import { leaves, type Zone } from '@engine2/sdk';
import { PATHS, ROADS } from '../trailer/ground.js';
import { plan } from '../trailer/plan.js';
import { tree } from '../trailer/shapes.js';
import { matterMaterial, plantMaterial } from '../shaders/index.ts';
import { height } from './land.ts';
import { standLight } from './shade.ts';

export interface Tree { kind: string; x: number; z: number; size: number; turn: number; seed: number }
/** Share of the trailer's leaves in the nearest step; fewer are bigger, so the crown is as full. */
const MANY: Record<string, number> = { oak: 0.35, linden: 0.35, apple: 0.6, poplar: 0.6, bush: 0.6 };
/** These have all of them if they stand this near to a road or a path, in metres: there they hang right before the eye. */
const BY_THE_WAY = 30, FULL = ['oak', 'linden', 'poplar'];
function isFull(tree: Tree): boolean {
  return FULL.includes(tree.kind) && ([...ROADS, ...PATHS] as { pts: [number, number][] }[]).some(({ pts }) => pts.some(([bx, bz], i) => {
    const [ax, az] = pts[i - 1] ?? [bx, bz], dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((tree.x - ax) * dx + (tree.z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(tree.x - ax - dx * t, tree.z - az - dz * t) < BY_THE_WAY;
  }));
}

/** The trailer's free number becomes how far the wind takes a point. */
export function swing(g: BufferGeometry, far: (x: number, y: number, z: number, extra: number) => number): BufferGeometry {
  const p = g.getAttribute('position'), e = g.getAttribute('extra');
  g.setAttribute('swing', new BufferAttribute(Float32Array.from({ length: p.count }, (_, i) => far(p.getX(i), p.getY(i), p.getZ(i), e ? e.getX(i) : 0)), 1));
  g.deleteAttribute('extra');
  return g;
}

/** Turns each leaf's triangle so that its front is the side its normal points to. The engine turns the normal of a back round, and past the reach of this zone's shader nothing turns it again: leaves seen from behind went dark there. */
function outward(g: BufferGeometry): BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), at = g.index!.array, [a, b, c, u, v, w] = Array.from({ length: 6 }, () => new Vector3());
  for (let i = 0; i < at.length; i += 3) {
    a.fromBufferAttribute(p, at[i]); b.fromBufferAttribute(p, at[i + 1]); c.fromBufferAttribute(p, at[i + 2]); u.set(0, 0, 0);
    for (let k = 0; k < 3; k++) u.add(w.fromBufferAttribute(n, at[i + k]));
    if (v.crossVectors(b.sub(a), c.sub(a)).dot(u) < 0) [at[i + 1], at[i + 2]] = [at[i + 2], at[i + 1]];
  }
  return g;
}

export function trees(zone: Zone, clear: (x: number, z: number) => boolean): void {
  const bark = matterMaterial('bark'), leaf = plantMaterial('leaf', { through: 0.55, rough: 1 }), all = (plan() as Tree[]).filter((t) => !clear(t.x, t.z)), kinds = new Map<string, Tree[]>();
  // This oak's low boughs reach over the edge of the wide south road.
  if (zone.travel) for (const t of all) if (t.x === -7 && t.z === 53) t.x -= 2.5;
  for (const t of all) { const id = t.kind + t.seed + (isFull(t) ? ' full' : ''); kinds.set(id, [...(kinds.get(id) ?? []), t]); }
  const stand = (at: { position: { set(x: number, y: number, z: number): unknown }; rotation: { y: number }; scale: { setScalar(v: number): unknown }; tint?: { setRGB(r: number, g: number, b: number): unknown } }, t: Tree): void => { at.position.set(t.x, height(t.x, t.z), t.z); at.rotation.y = t.turn; at.scale.setScalar(t.size); const [r, g, b] = standLight(t.x, t.z); at.tint?.setRGB(r, g, b); };
  for (const [id, list] of kinds) {
    const made = tree(list[0].kind, 'tree-' + list[0].kind + list[0].seed, 0, isFull(list[0]) ? 1 : MANY[list[0].kind]) as { wood: BufferGeometry; leaf: BufferGeometry }, one = new Group();
    made.wood.deleteAttribute('extra'); made.wood.name = `${id} wood`; made.leaf.name = `${id} leaves`;
    one.add(new Mesh(made.wood, bark), new Mesh(leaves(swing(outward(made.leaf), (_x, y) => Math.min(0.45, y * 0.045)), { each: 2, last: 24 }), leaf));
    zone.scatter(id, one, list.length, (at, i) => stand(at, list[i]), { kind: 'tree' });
  }
  // What people bump into: a plain post inside each trunk.
  const post = new Mesh(new CylinderGeometry(0.4, 0.5, 3, 6).translate(0, 1.5, 0), new MeshBasicMaterial()), tall = all.filter((t) => t.kind !== 'bush');
  zone.scatter('trunks', post, tall.length, (at, i) => stand(at, tall[i]), { solid: { shape: 'mesh', surface: 'wood' } }).visible = false;
}
