// What people stand on and walk against. The plain city's blocks, the land and the rock are solid as they are drawn; its rails, posts and other copies by their boxes (plain.ts, `besides`). In the districts it is the room's own boxes for its hero, one for
// each floor, step, rail, post, stall and wall, never drawn; so nothing that is only drawn there has to be solid. Then the roofs and ledges that the room has no box for.
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, Quaternion, Vector3, type Group } from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { solid } from '@engine2/sdk';
import { MIDDLE } from '../shaders/common.ts';
import { bare } from './bare.ts';
import type { Piece } from './dressed.ts';

export interface Box { x: number; y: number; z: number; hx: number; hy: number; hz: number; rot?: { x: number; y: number; z: number; w: number }; /** radians round y, where it has no `rot` */ yaw?: number; /** its corners, from its middle */ hull?: readonly number[];
  /** Unseen, over a rail, for the hero on foot alone. 1 or -1: its +z or its -z is the side of the drop. Left out: the room opens them where a way leads through, here they shut 29 of the 81 main ways. */ edge?: number; hollow?: boolean; tone?: string }
const WIDE = 125, SIDES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]] as const, inside = (v: number): number => Math.max(-250, Math.min(250, v));
/** Everything that stays solid as it is drawn. */
const DRAWN = /^(land|city|mid|once rock)/;
/** Metres: what is smaller stops nobody. */
const LITTLE = .4;

const p = new Vector3(), q = new Quaternion();
const turn = (b: Box): void => { const r = b.rot ?? { x: 0, y: Math.sin((b.yaw ?? 0) / 2), z: 0, w: Math.cos((b.yaw ?? 0) / 2) }; q.set(r.x, r.y, r.z, r.w); };
/** The skin round a hull's corners, whatever their order: some of the room's go once round an outline, others along the axes. As its physics has it. Null: they have no body, and the box stands for them */
function skin(b: Box): number[] | null {
  const at = Array.from({ length: b.hull!.length / 3 }, (_, i) => new Vector3().fromArray(b.hull as number[], i * 3)), g = new ConvexGeometry(at), a = Array.from(g.getAttribute('position').array); return a.length >= 36 ? a : null;
}
export function boxed(all: readonly Box[]): BufferGeometry {
  const skins: number[] = [], list = all.filter((b) => { const s = b.hull && skin(b); if (!s) return true; turn(b); for (let i = 0; i < s.length; i += 3) { p.fromArray(s, i).applyQuaternion(q); skins.push(inside(p.x + b.x), p.y + b.y, inside(p.z + b.z)); } return false; });
  const first = list.length * 24, pos = new Float32Array(first + skins.length), index = new Uint32Array(list.length * 36 + skins.length / 3); pos.set(skins, first); for (let i = 0; i < skins.length / 3; i++) index[list.length * 36 + i] = first / 3 + i;
  list.forEach((b, n) => {
    const h = [b.hx, b.hy, b.hz].map((v) => Math.max(.02, v)); turn(b);
    for (let i = 0; i < 8; i++) { p.set(i & 1 ? h[0]! : -h[0]!, i & 2 ? h[1]! : -h[1]!, i & 4 ? h[2]! : -h[2]!); p.applyQuaternion(q); pos.set([inside(p.x + b.x), p.y + b.y, inside(p.z + b.z)], (n * 8 + i) * 3); }
    SIDES.forEach(([a, c, d, e], s) => index.set([a, c, d, a, d, e].map((i) => i + n * 8), n * 36 + s * 6));
  });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(new BufferAttribute(index, 1)); return g;
}
export function solids(plain: readonly Box[], list: readonly Box[], pieces: readonly Piece[], world: Group): Record<string, number> {
  const told: Record<string, number> = { boxes: 0, edges: 0, little: 0 }, as = [] as BufferGeometry[], quarter = Boolean(process.env.NINE_QUARTER);
  for (const o of world.children) if (DRAWN.test(o.name)) { solid(o, { surface: 'stone' }); if (/^(land|once rock)/.test(o.name)) as.push((o as Mesh).geometry); } else solid(o, false);
  const unseen = (name: string, g: BufferGeometry): void => { g.computeVertexNormals(); const mesh = new Mesh(g, new MeshBasicMaterial({ name: 'unseen' })); mesh.name = `solid ${name}`; mesh.visible = false; world.add(solid(mesh, { surface: 'stone', always: true })); };
  const held = list.filter((b) => { if (b.edge) { told.edges!++; return false; } if (b.hollow) return false; if (Math.max(b.hx, b.hy, b.hz) * 2 < LITTLE) { told.little!++; return false; } return true; }), here = quarter ? held.filter((b) => b.x >= 0 && b.z >= 0) : held;
  told.boxes = here.length; const blocks = Map.groupBy(here, (b) => `${Math.floor(b.x / WIDE)} ${Math.floor((b.y - MIDDLE) / WIDE)} ${Math.floor(b.z / WIDE)}`); for (const [id, bs] of blocks) unseen(id, boxed(bs));
  const rest = bare([boxed(plain.filter((b) => !b.edge)), boxed(held), ...as], pieces.filter((o) => !/^(leaf|glow|cloth|awning|goods)$/.test(o.skin)).map((o) => o.geometry));
  told['bare m2'] = Math.round(rest.m2); if (rest.geometry) { told['bare triangles'] = rest.geometry.index!.count / 3; unseen('roofs', quarter ? corner(rest.geometry) : rest.geometry); }
  return told;
}
function corner(g: BufferGeometry): BufferGeometry { const a = g.getAttribute('position').array, ix = g.index!.array, out: number[] = []; for (let i = 0; i < ix.length; i += 3) if (a[ix[i]! * 3]! >= 0 && a[ix[i]! * 3 + 2]! >= 0) out.push(ix[i]!, ix[i + 1]!, ix[i + 2]!); g.setIndex(out); return g; }
