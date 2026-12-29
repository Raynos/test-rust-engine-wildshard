// What people stand on and walk against. The plain city's blocks, the land and the rock are solid as they are drawn; its rails, posts and other copies by their boxes (plain.ts, `besides`). In the districts it is the room's own boxes for its hero, one for
// each floor, step, rail, post, stall and wall, never drawn; so nothing that is only drawn there has to be solid. Then the roofs and ledges that the room has no box for.
import { BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, Quaternion, Vector3, type Group } from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { solid } from '@engine2/sdk';
import { MIDDLE } from '../shaders/common.ts';
import { backs, pieces, slits } from './slits.ts';
import { facesOf, shapes, standing, type Line } from './standing.ts';
import { bare } from './bare.ts';
import { buried } from './buried.ts';
import type { Piece } from './dressed.ts';

export interface Box { x: number; y: number; z: number; hx: number; hy: number; hz: number; rot?: { x: number; y: number; z: number; w: number }; /** radians round y, where it has no `rot` */ yaw?: number; /** its corners, from its middle */ hull?: readonly number[];
  /** Unseen, over a rail, for the hero on foot alone. 1 or -1: its +z or its -z is the side of the drop. Left out: the room opens them where a way leads through, here they shut 29 of the 81 main ways. */ edge?: number; hollow?: boolean; tone?: string }
const WIDE = 125, SIDES = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]] as const, inside = (v: number): number => Math.max(-250, Math.min(250, v));
/** Everything that stays solid as it is drawn. */
/** What is solid as it is drawn */
export const DRAWN = /^(land|city|mid|once rock)/;
/** Metres: what is smaller stops nobody. */
const LITTLE = .4;

const p = new Vector3(), q = new Quaternion();
const turn = (b: Box): void => { const r = b.rot ?? { x: 0, y: Math.sin((b.yaw ?? 0) / 2), z: 0, w: Math.cos((b.yaw ?? 0) / 2) }; q.set(r.x, r.y, r.z, r.w); };
/** The skin round a hull's corners, whatever their order: some of the room's go once round an outline, others along the axes. As its physics has it. Null: they have no body, and the box stands for them */
function skin(b: Box): number[] | null {
  const at = Array.from({ length: b.hull!.length / 3 }, (_, i) => new Vector3().fromArray(b.hull as number[], i * 3)), g = new ConvexGeometry(at), a = Array.from(g.getAttribute('position').array); return a.length >= 36 ? a : null;
}
/** `gone`: by box, the sides that are left out (src/buried.ts) */
export function boxed(all: readonly Box[], gone?: ReadonlyMap<Box, number>): BufferGeometry {
  const skins: number[] = [], list = all.filter((b) => { const s = b.hull && skin(b); if (!s) return true; turn(b); for (let i = 0; i < s.length; i += 3) { p.fromArray(s, i).applyQuaternion(q); skins.push(inside(p.x + b.x), p.y + b.y, inside(p.z + b.z)); } return false; });
  const first = list.length * 24, pos = new Float32Array(first + skins.length), index = new Uint32Array(list.length * 36 + skins.length / 3); pos.set(skins, first); for (let i = 0; i < skins.length / 3; i++) index[list.length * 36 + i] = first / 3 + i;
  list.forEach((b, n) => {
    const h = [b.hx, b.hy, b.hz].map((v) => Math.max(.02, v)); turn(b);
    for (let i = 0; i < 8; i++) { p.set(i & 1 ? h[0]! : -h[0]!, i & 2 ? h[1]! : -h[1]!, i & 4 ? h[2]! : -h[2]!); p.applyQuaternion(q); pos.set([inside(p.x + b.x), p.y + b.y, inside(p.z + b.z)], (n * 8 + i) * 3); }
    SIDES.forEach(([a, c, d, e], s) => index.set([a, c, d, a, d, e].map((i) => i + n * 8), n * 36 + s * 6));
  });
  const kept = gone ? index.filter((_, i) => i >= list.length * 36 || !((gone.get(list[Math.floor(i / 36)]!) ?? 0) >> Math.floor((i % 36) / 6) & 1)) : index;
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(pos, 3)); g.setIndex(new BufferAttribute(kept, 1)); return g;
}
export function solids(plain: readonly Box[], list: readonly Box[], pieces: readonly Piece[], world: Group, /** solid as well, in shapes of their own (`solid rails …`), so that a file can be made without them: the others are whole with or without */ rails: readonly Box[] = []): Record<string, number> {
  const told: Record<string, number> = { boxes: 0, edges: 0, little: 0 }, as = [] as BufferGeometry[], quarter = Boolean(process.env.NINE_QUARTER);
  for (const o of world.children) if (DRAWN.test(o.name)) { solid(o, { surface: 'stone' }); if (/^(land|once rock)/.test(o.name)) as.push((o as Mesh).geometry); } else solid(o, false);
  const unseen = (name: string, g: BufferGeometry): void => { g.computeVertexNormals(); const mesh = new Mesh(g, new MeshBasicMaterial({ name: 'unseen' })); mesh.name = `solid ${name}`; mesh.visible = false; world.add(solid(mesh, { surface: 'stone', always: true })); };
  const stops = (all: readonly Box[]): Box[] => all.filter((b) => { if (b.edge) { told.edges!++; return false; } if (b.hollow) return false; if (Math.max(b.hx, b.hy, b.hz) * 2 < LITTLE) { told.little!++; return false; } return true; }), cut = (all: Box[]): Box[] => (quarter ? all.filter((b) => b.x >= 0 && b.z >= 0) : all), held = stops(list), here = cut(held), more = cut(stops(rails));
  const lone = buried(here), both = buried([...here, ...more]), sides = (all: readonly Box[], gone: ReadonlyMap<Box, number>): number => all.reduce((s, b) => s + (gone.get(b) ?? 0).toString(2).replaceAll('0', '').length, 0);
  told.boxes = here.length; told.rails = more.length; told.buried = sides(here, lone) + sides(more, both);
  for (const [as, some, gone] of [['', here, lone], ['rails ', more, both]] as const) for (const [id, bs] of Map.groupBy(some, (b) => `${Math.floor(b.x / WIDE)} ${Math.floor((b.y - MIDDLE) / WIDE)} ${Math.floor(b.z / WIDE)}`)) { const g = boxed(bs, gone); if (g.index!.count) unseen(as + id, g); }
  const rest = bare([boxed(plain.filter((b) => !b.edge)), boxed(held), ...as], pieces.filter((o) => !/^(leaf|glow|cloth|awning|goods)$/.test(o.skin)).map((o) => o.geometry));
  told['bare m2'] = Math.round(rest.m2); if (rest.geometry) { told['bare triangles'] = rest.geometry.index!.count / 3; unseen('roofs', quarter ? corner(rest.geometry) : rest.geometry); }
  return told;
}
/** Drawn walls, crates, boats and stalls beside the main ways that nothing solid lies in: src/standing.ts. After solids(), for it goes by what is solid already */
export function besideWays(world: Group, ways: readonly Line[], told: Record<string, number>): void {
  const { drawn, held } = shapes(world, DRAWN), found = pieces(standing(drawn, held, ways, told)), shut = slits((function* () { for (const d of held) yield facesOf(d); })(), found, told), one = Float32Array.from(found.flatMap((u, i) => (shut.has(i) ? [] : u.tris)));
  told['kept'] = one.length / 9; for (const [side, all] of [['', one], ['back ', backs(one)]] as const) {
  const cells = new Map<string, number[]>();
  for (let i = 0; i < all.length; i += 9) { const id = [0, 1, 2].map((k) => Math.floor(((all[i + k]! + all[i + 3 + k]! + all[i + 6 + k]!) / 3 - (k === 1 ? MIDDLE : 0)) / WIDE)).join(' '), l = cells.get(id); if (l) l.push(i); else cells.set(id, [i]); }
  for (const [id, list] of cells) {
    // (shared corners once, as the solids' pages count them)
    const at = new Map<string, number>(), pos: number[] = [], index: number[] = []; for (const i of list) for (let v = i; v < i + 9; v += 3) { const k = `${Math.round(all[v]! * 1000)} ${Math.round(all[v + 1]! * 1000)} ${Math.round(all[v + 2]! * 1000)}`; let n = at.get(k); if (n === undefined) { at.set(k, (n = pos.length / 3)); pos.push(inside(all[v]!), all[v + 1]!, inside(all[v + 2]!)); } index.push(n); }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(index); g.computeVertexNormals(); const mesh = new Mesh(g, new MeshBasicMaterial({ name: 'unseen' })); mesh.name = `solid beside ${side}${id}`; mesh.visible = false; world.add(solid(mesh, { surface: 'stone', always: true }));
  } }
}
function corner(g: BufferGeometry): BufferGeometry { const a = g.getAttribute('position').array, ix = g.index!.array, out: number[] = []; for (let i = 0; i < ix.length; i += 3) if (a[ix[i]! * 3]! >= 0 && a[ix[i]! * 3 + 2]! >= 0) out.push(ix[i]!, ix[i + 1]!, ix[i + 2]!); g.setIndex(out); return g; }
