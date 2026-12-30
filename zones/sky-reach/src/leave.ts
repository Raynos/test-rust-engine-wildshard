// What stops being drawn half a kilometre away. The cook can make a big shape simpler and simpler, but a
// thousand small loose pieces stay a thousand pieces. So small things are gathered into blocks that end at 500 m, where
// a metre is four pixels high, and what the room itself drops from 107 m on into blocks that end not far behind that.
import { BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, Vector3, type InstancedMesh, type Object3D } from 'three';
import { far, kind, type SurfaceMaterial } from '@engine2/sdk';
import { simplified } from './slim.ts';

/** Metres by which the two winds home from the Heights are gone. Thin lines can't be made coarser. */
export const HOME_WINDS_GONE = 3000;
/** Loose pieces shorter than this, in metres, leave: at 500 m they are six pixels long. */
const SMALL = 1.6;
/** Ropes, rails, hanging strands and chains leave as well, however long: thinner than this they are half a pixel wide at 500 m. */
const SLENDER = .12;
/** On what moves, a line thinner than this goes too, a pixel wide at 500 m: the big ship has 800 spars and stays, and the cook can't join them. */
const SLENDER_MOVING = .25;
/** What ends at a distance of its own. The cook puts neighbours into lists by what that costs, and each keeps its distance. */
const ending: { mesh: Mesh; gone: number }[] = [];
const ends = (mesh: Mesh, gone: number): Mesh => { ending.push({ mesh, gone }); return mesh; };
/** Of what stands many times over, the small pieces end by their size like the blocks do, one copy after the other over the last fifth. */
const copiesOf = (size: number): number => Math.min(GONE_STILL, Math.max(60, size * GONE_STILL / SMALL));
/** What the room itself draws only up close it ends between 107 and 163 m from the middle of a whole island. Here every block has a middle of its own, so it
 * may start to go this many metres from its outermost piece, and is gone a quarter further out. */
const NEAR_CLOSE = 105;
/** The room drops the finest of it at a first step: 36 m from the edge of an island, 76 m from the middle of the town, 31 m from a crown. */
const NEAR_FIRST = 50;
const CLOSE_COPIES = 140, FIRST_COPIES = 90;
/** Other small pieces the room draws from everywhere: it has no distance for them. So a piece goes where it looks as small as SMALL does at the far end of the
 * blocks, 4 pixels on a screen of 1080 rows and 9 on one of 2234: pieces shorter than a first number start to go that many metres from their block's outermost. */
const SHORTER = [[.2, 45], [.4, 75], [.8, 150], [1.2, 210]] as const;
/** What is long and thin keeps to its length, not its thickness: a rope across a square goes last. */
const early = (p: Piece, grown: number): number | undefined => SHORTER.find(([size]) => p.size * grown < size)?.[1];
/** How many blocks there may be, and how many triangles one holds at most. With 2,900 a third more pages were held: wide blocks stay in memory for their far edge. */
const BLOCKS = 7000, BLOCK = 8000;
/** How far a plainer shape on something that moves may be from the room's, in metres. */
const CLOSE_TO = .012;
/** The cook keeps a block of more than 10 m from middle to corner whole until it ends. */
const LEAST = 10.5;
/** Coarser steps of what ends come so many times later, so all but the first are never made. The cook keeps every loose plank to the end: its steps between a quarter and half a metre
 * saved a tenth of the triangles, and lay in memory beside the finest shape, 1,900 pages at the start of the zone and 2,300 from above. */
const LATER = 8;
/** Copies are spread over the blocks while that stores no more than this many triangles again: a shape of its own takes a page of the pool, however small it is. */
const SPREAD = 600;
/** Only plain things. Lamps stay: they are what you see of a village from afar. */
const PLAIN = new Set(['wood', 'stone', 'metal', 'cloth', 'foliage', 'hide']);
/** What the room itself draws only up close goes as well, however big (src/tiers.ts), and so do most shoots of a crown. */
const goes = (mesh: Mesh): boolean => { const m = mesh.material as SurfaceMaterial; return !!m.shader && (PLAIN.has(m.shader.module.name) || (mesh.userData.close === true && m.shader.module.name === 'canopy')); };
const named = (mesh: Mesh, m: SurfaceMaterial): Mesh => { mesh.name = m.shader.module.name === 'canopy' ? 'leaves up close' : `small ${m.shader.module.name}`; return m.shader.module.name === 'canopy' ? kind(mesh, 'tree') : mesh; };

/** Metres by which a block that stands still is gone. The cook's own 500 m stay for what moves. With everything of the room in view until 500 m, computers ran out of pages and lost detail near by. */
const GONE_STILL = 350;
/** No piece of a block that stands still starts to go nearer than this, in metres: the longest is six pixels long there. */
const NEAR = 250;

/** Ends a mesh at 500 m. It shrinks away towards its own middle, so its points are set round that first. `still`: it hangs on nothing that moves,
 * so it can be told to stay whole for whoever stands at its far end: distance counts from the middle. */
export function leaves(mesh: Mesh, middle?: Vector3, still = false, near?: number): Mesh {
  const g = mesh.geometry.clone(); g.computeBoundingSphere();
  const c = middle ?? g.boundingSphere!.center.clone();
  g.translate(-c.x, -c.y, -c.z); mesh.geometry = g;
  if (mesh.matrixAutoUpdate) mesh.updateMatrix();
  mesh.matrixAutoUpdate = false; mesh.matrix.multiply(new Matrix4().makeTranslation(c.x, c.y, c.z));
  if (!still) return far(mesh, 'none');
  const p = g.attributes.position, v = new Vector3(), grow = mesh.matrixWorld.getMaxScaleOnAxis(); let reach = 0;
  for (let i = 0; i < p.count; i++) reach = Math.max(reach, v.fromBufferAttribute(p, i).length() * grow);
  if (near) return ends(mesh, Math.ceil(reach + near) / .8);
  // A wide one would start to go while someone still stands beside its outermost pieces, and those slide through the air as it shrinks.
  return ends(mesh, Math.max(GONE_STILL, Math.ceil(reach + NEAR) / .8));
}

/** Parts a shape in two: its one biggest loose piece, by surface, and all the rest. */
export function biggest(g: BufferGeometry): { trunk: BufferGeometry; rest: BufferGeometry | null } {
  const all = piecesOf(g), p = g.attributes.position, ix = g.index!.array, [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const area = (q: Piece): number => q.tris.reduce((s, t) => { a.fromBufferAttribute(p, ix[t * 3]); b.fromBufferAttribute(p, ix[t * 3 + 1]).sub(a); c.fromBufferAttribute(p, ix[t * 3 + 2]).sub(a); return s + b.cross(c).length(); }, 0);
  const first = all.reduce((x, y) => (area(y) > area(x) ? y : x)), rest = all.filter((q) => q !== first).flatMap((q) => q.tris), only = (tris: number[]) => picked([{ geometry: g, tris, to: new Matrix4(), tint: null }]);
  return { trunk: only(first.tris), rest: rest.length ? only(rest) : null };
}

export interface Taken { geometry: BufferGeometry; tris: number[]; to: Matrix4; tint: Color | null }
interface Loose extends Taken { middle: Vector3; half: number }

/** Takes the small loose pieces out of everything that stands still, and hangs them on `root` in blocks. Returns what went where, in triangles. */
export function gatherSmall(root: Object3D): { blocks: number; triangles: number; soon: number; stay: number; copies: number } {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert(), loose = new Map<SurfaceMaterial, Loose[]>(), soonest = new Map<number, Map<SurfaceMaterial, Loose[]>>(), list: Mesh[] = [];
  const walk = (o: Object3D): void => {
    if (!o.visible || o.userData.moves) return;
    if ((o as Mesh).isMesh) list.push(o as Mesh);
    o.children.forEach(walk);
  };
  walk(root);
  let apart = 0, spread = 0, spreadShapes = 0; const pieces = new Map<BufferGeometry, Piece[]>(), gone: Mesh[] = [], undo: (() => void)[] = [];
  for (const mesh of list) {
    const material = mesh.material as SurfaceMaterial, close = mesh.userData.close === true; if (!goes(mesh) || mesh.userData.paired) continue;
    const g = mesh.geometry, all = pieces.get(g) ?? piecesOf(g); pieces.set(g, all);
    // What stands many times over stays a shape with copies: the cook ends those by themselves.
    if (mesh.name === 'roots' || ((mesh as InstancedMesh).isInstancedMesh && (mesh as InstancedMesh).count * g.index!.count > 60_000)) continue;
    const world = new Matrix4().multiplyMatrices(home, mesh.matrixWorld), many = (mesh as InstancedMesh).isInstancedMesh ? mesh as InstancedMesh : null, at = new Matrix4(), copies = many?.count ?? 1;
    const places = Array.from({ length: copies }, (_, i) => { if (many) many.getMatrixAt(i, at); return many ? new Matrix4().multiplyMatrices(world, at) : world; });
    const most = Math.max(...places.map((m) => m.getMaxScaleOnAxis())), small = close ? all : all.filter((p) => little(p, most));
    if (small.length === 0) continue;
    const stored = small.reduce((n, p) => n + p.tris.length, 0);
    if (many && stored * (copies - 1) > SPREAD) {     // the big pieces stay, copy for copy, and the small ones get a shape with the same places
      const of = small.reduce((n, p) => n + p.tris.length, 0); 
      const cut = (from: readonly Piece[]): BufferGeometry => picked([{ geometry: g, tris: from.flatMap((p) => p.tris), to: new Matrix4(), tint: null }]), two = many.clone(false) as InstancedMesh; two.geometry = cut(small); two.name = `small ${material.shader.module.name}, copies`;
      // Round their own middle: they shrink towards it, and at the very same places the big pieces would count as their stand-in from afar.
      two.geometry.computeBoundingBox(); const c = two.geometry.boundingBox!.getCenter(new Vector3()); if (c.length() < .05) c.y += .1; two.geometry.translate(-c.x, -c.y, -c.z); const shift = new Matrix4().makeTranslation(c.x, c.y, c.z); for (let i = 0; i < copies; i++) { two.getMatrixAt(i, at); two.setMatrixAt(i, at.multiply(shift)); }
      undo.push(() => { mesh.parent!.add(mesh.userData.until ? far(two, 'none', mesh.userData.until) : ends(two, close ? (mesh.userData.first ? FIRST_COPIES : CLOSE_COPIES) : copiesOf(Math.max(...small.map((p) => p.size)) * most))); if (small.length === all.length) mesh.removeFromParent(); else mesh.geometry = cut(all.filter((p) => !small.includes(p))); }); apart += of * copies; continue;
    }
    if (many) { spread += (copies - 1) * small.reduce((n, p) => n + p.tris.length, 0); spreadShapes++; }
    places.forEach((to, i) => {
      const tint = many?.instanceColor ? new Color().fromArray(many.instanceColor.array, i * 3) : null;
      const into = (near: number | undefined): Loose[] => { let where = near ? soonest.get(near) : loose; if (!where) soonest.set(near!, (where = new Map())); let l = where.get(material); if (!l) where.set(material, (l = [])); return l; };
      for (const p of small) into(close ? (mesh.userData.first ? NEAR_FIRST : NEAR_CLOSE) : early(p, to.getMaxScaleOnAxis())).push({ geometry: g, tris: p.tris, to, tint, middle: p.middle.clone().applyMatrix4(to), half: p.size / 2 * to.getMaxScaleOnAxis() });
    });
    if (small.length === all.length) gone.push(mesh);
    else { const left = all.filter((p) => !small.includes(p)).flatMap((p) => p.tris); undo.push(() => { mesh.geometry = picked([{ geometry: g, tris: left, to: new Matrix4(), tint: null }]); }); }
  }
  for (const m of gone) m.parent!.remove(m);
  for (const f of undo) f();
  let triangles = 0, blocks = 0, stay = 0, soon = 0;
  for (const { near, material, list: from } of cutWell([[undefined, loose] as const, ...soonest].flatMap(([near, some]) => [...some].map(([material, list]) => ({ near, material, list }))))) {
    const g = picked(from), mesh = named(new Mesh(g, material), material); g.computeBoundingSphere();
    triangles += g.index!.count / 3; blocks++;
    root.add(mesh);
    // What stands close together and nowhere else would thin out from 175 m on. It stays for good instead.
    if (near) soon += g.index!.count / 3;
    if (near || g.boundingSphere!.radius > LEAST) { mesh.updateMatrixWorld(true); leaves(mesh, undefined, true, near); } else { mesh.name += ' that stays'; stay += g.index!.count / 3; }
  }
  // They start to go from four fifths of the way, which is as late as the kit lets them.
  for (const { mesh, gone } of ending) far(mesh, 'none', { gone, thin: gone * .8, rounder: LATER });
  if (process.env.SKY_REACH_TELL) for (const eye of [new Vector3(-227, 252.7, 0), new Vector3(0, 350, 0), new Vector3(240, 253, -240)]) {
    let held = 0, drawn = 0, tris = 0, seen = 0; const o = new Vector3();
    ending.forEach(({ mesh, gone }) => { if ((mesh as InstancedMesh).isInstancedMesh) return; const g = mesh.geometry, d = o.setFromMatrixPosition(mesh.matrixWorld).distanceTo(eye.clone().applyMatrix4(root.matrixWorld)), r = (g.computeBoundingSphere(), g.boundingSphere!.radius + g.boundingSphere!.center.length()), n = g.index!.count / 3, pages = pagesOf(n); if (d - r < gone) { held += pages; tris += n; } if (d < gone) { drawn += pages; seen += n; } });
    console.log('blocks from', eye.toArray().join(), 'pages held, reckoned', Math.round(held), 'drawn', Math.round(drawn), '| triangles', tris, seen);
  }
  if (process.env.SKY_REACH_TELL) console.log('things that end', ending.length); ending.length = 0;
  if (process.env.SKY_REACH_TELL) console.log('copies spread into blocks', spreadShapes, 'shapes, triangles more than stored once', spread);
  return { blocks, triangles, soon, stay, copies: apart };
}

/** The same for what moves: a whale, ships and skiffs with a thousand planks, rails and rivets. Each thing that moves keeps one shape of small pieces for each material. */
export function gatherMoving(root: Object3D): { shapes: number; triangles: number; spared: number } {
  root.updateMatrixWorld(true);
  const loose = new Map<Object3D, Map<SurfaceMaterial, Loose[]>>(), out = { shapes: 0, triangles: 0, spared: 0 }, todo: (() => void)[] = [], left = new Set<Mesh>();
  const walk = (o: Object3D, mover: Object3D | null): void => {
    if (!o.visible) return;
    if (o.userData.moves) mover = o;
    if (mover && (o as Mesh).isMesh) take(o as Mesh, mover);
    o.children.forEach((c) => walk(c, mover));
  };
  const take = (mesh: Mesh, mover: Object3D): void => {
    const material = mesh.material as SurfaceMaterial; if (!goes(mesh) || !mesh.geometry.index) return;
    const g = mesh.geometry, all = piecesOf(g), many = (mesh as InstancedMesh).isInstancedMesh ? mesh as InstancedMesh : null, to = mover.matrixWorld.clone().invert().multiply(mesh.matrixWorld), at = new Matrix4();
    let most = to.getMaxScaleOnAxis(); if (many) { most = 0; for (let i = 0; i < many.count; i++) { many.getMatrixAt(i, at); most = Math.max(most, at.premultiply(to).getMaxScaleOnAxis()); } }
    const small = mesh.userData.close ? all : all.filter((p) => little(p, most, SLENDER_MOVING)); if (!small.length) return;
    const triangles = small.reduce((s, p) => s + p.tris.length, 0);
    if (small.length === all.length) { far(mesh, 'none'); out.triangles += triangles * (many?.count ?? 1); left.add(mesh); return; }     // it is a shape of its own already
    if (many) return;
    let by = loose.get(mover); if (!by) loose.set(mover, (by = new Map())); const into = by.get(material) ?? []; by.set(material, into);
    for (const p of small) into.push({ geometry: g, tris: p.tris, to, tint: null, middle: p.middle.clone().applyMatrix4(to), half: 0 });
    todo.push(() => { if (by.has(material)) { const gone = new Set(small); mesh.geometry = picked([{ geometry: g, tris: all.filter((p) => !gone.has(p)).flatMap((p) => p.tris), to: new Matrix4(), tint: null }]); } });
  };
  walk(root, null);
  const made: (() => void)[] = [];
  for (const [mover, by] of loose) for (const [material, list] of [...by]) {
    const triangles = list.reduce((s, l) => s + l.tris.length, 0); if (triangles < 100) { by.delete(material); continue; }     // not worth a shape
    made.push(() => { const mesh = named(new Mesh(picked(list), material), material); mover.add(leaves(mesh)); left.add(mesh); out.shapes++; out.triangles += triangles; });
  }
  for (const f of made) f(); for (const f of todo) f();
  // A whole thing under 5 m goes as well. (Joining what stays into one shape was tried: it made the sky ship heavier from afar.)
  const rest = (o: Object3D, mover: Object3D | null): void => {
    if (!o.visible) return; if (o.userData.moves) mover = o; const mesh = o as Mesh;
    if (mover && mesh.isMesh && !left.has(mesh) && !(mesh as InstancedMesh).isInstancedMesh) { mesh.geometry.computeBoundingBox(); if (mesh.geometry.boundingBox!.getSize(new Vector3()).length() * mesh.matrixWorld.getMaxScaleOnAxis() < 5) far(mesh, 'none'); }
    o.children.forEach((c) => rest(c, mover));
  };
  rest(root, null);
  // Leaves and stone of the whale's garden follow the room's bends to a centimetre, as src/slim.ts lets round things do: nobody sees that, but the cook holds every point of what moves.
  const known = new Map<string, BufferGeometry>();
  const plainer = (o: Object3D, mover: Object3D | null): void => {
    if (!o.visible) return; if (o.userData.moves) mover = o; const mesh = o as Mesh, name = mesh.isMesh ? (mesh.material as SurfaceMaterial).shader?.module.name : undefined;
    if (mover && mesh.geometry?.index && (name === 'foliage' || name === 'stone')) {
      const grown = mesh.matrixWorld.getMaxScaleOnAxis(), key = `${mesh.geometry.uuid} ${grown.toFixed(2)}`, was = mesh.geometry;
      if (!known.has(key)) { const less = simplified(was, CLOSE_TO / grown, Object.keys(was.attributes).filter((k) => k !== 'position')); less.userData = was.userData; known.set(key, less); out.spared += (was.index!.count - less.index!.count) / 3; }
      mesh.geometry = known.get(key)!;
    }
    o.children.forEach((c) => plainer(c, mover));
  };
  plainer(root, null);
  return out;
}

/** Pages of the pool that a block takes: one at least, and its last is half empty. */
const pagesOf = (tris: number): number => Math.max(1, tris / 270 + .5);
interface Lot { near: number | undefined; material: SurfaceMaterial; list: Loose[] }
interface Weighed extends Lot { tris: number; radius: number; cost: number; gain: number; cut?: [Weighed, Weighed] }
/** Cuts what leaves into blocks. A block of rare stuff would reach across the whole zone, and then stay as long as anybody is near one end of it. So the next cut
 * always goes where it saves most: whole pages times the ground from which they are held. */
function cutWell(lots: Lot[]): Lot[] {
  const weigh = (l: Lot): Weighed => {
    const lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(); let tris = 0, radius = 0; for (const p of l.list) { lo.min(p.middle); hi.max(p.middle); tris += p.tris.length; }
    const c = lo.add(hi).multiplyScalar(.5); for (const p of l.list) radius = Math.max(radius, c.distanceTo(p.middle) + p.half);
    const gone = l.near ? (radius + l.near) / .8 : Math.max(GONE_STILL, (radius + NEAR) / .8); return { ...l, tris, radius, cost: pagesOf(tris) * gone * gone, gain: 0 };
  };
  const look = (w: Weighed): Weighed => {
    let best = 0;
    for (const axis of ['x', 'y', 'z'] as const) { const sorted = [...w.list].sort((a, b) => a.middle[axis] - b.middle[axis]); for (let i = 1; i < 12; i++) { const at = Math.round(sorted.length * i / 12); if (at < 1 || at >= sorted.length) continue; const a = weigh({ ...w, list: sorted.slice(0, at) }), b = weigh({ ...w, list: sorted.slice(at) }), gain = w.cost - a.cost - b.cost; if (!w.cut || gain > best) { best = gain; w.cut = [a, b]; } } }
    w.gain = !w.cut ? 0 : w.tris > BLOCK && w.radius > LEAST ? Infinity : best; return w;
  };
  const all = lots.map((l) => look(weigh(l)));
  for (;;) {
    let i = 0; all.forEach((w, k) => { if (w.gain > all[i].gain) i = k; });
    const w = all[i]; if (!w?.cut || w.gain <= 0 || (all.length >= BLOCKS && w.gain < Infinity)) return all;
    all.splice(i, 1, ...w.cut.map((x) => { const { cut: _, ...fresh } = x; return look(fresh); }));
  }
}

/** `width`: surface over the round of its longest line. For a rope that hangs in a bow it is a little more than its thickness, for a sail much more. */
interface Piece { tris: number[]; size: number; width: number; middle: Vector3 }
export const little = (p: Piece, grown: number, slender = SLENDER): boolean => p.size * grown < SMALL || p.width * grown < slender;
/** The loose pieces of a shape: triangles that share places, to a millimetre. */
export function piecesOf(g: BufferGeometry): Piece[] {
  const p = g.attributes.position, ix = g.index!.array, ids = new Map<string, number>(), at = new Int32Array(p.count), up: number[] = [];
  for (let i = 0; i < p.count; i++) { const k = `${Math.round(p.getX(i) * 1000)} ${Math.round(p.getY(i) * 1000)} ${Math.round(p.getZ(i) * 1000)}`; let v = ids.get(k); if (v === undefined) { v = up.length; ids.set(k, v); up.push(v); } at[i] = v; }
  const top = (x: number): number => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; };
  for (let i = 0; i < ix.length; i += 3) { const a = top(at[ix[i]]); up[top(at[ix[i + 1]])] = a; up[top(at[ix[i + 2]])] = a; }
  const out = new Map<number, Piece & { lo: Vector3; hi: Vector3 }>(), v = new Vector3(), e = new Vector3(), f = new Vector3();
  for (let i = 0; i < ix.length; i += 3) {
    const c = top(at[ix[i]]); let q = out.get(c);
    if (!q) out.set(c, (q = { tris: [], size: 0, width: 0, middle: new Vector3(), lo: new Vector3(Infinity, Infinity, Infinity), hi: new Vector3(-Infinity, -Infinity, -Infinity) }));
    q.tris.push(i / 3); for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, ix[i + k]); q.lo.min(v); q.hi.max(v); }
    e.fromBufferAttribute(p, ix[i]); f.fromBufferAttribute(p, ix[i + 1]).sub(e); v.sub(e).cross(f); q.width += v.length() / 2;
  }
  for (const q of out.values()) { q.size = q.lo.distanceTo(q.hi); q.width /= Math.PI * (q.size || 1); q.middle.addVectors(q.lo, q.hi).multiplyScalar(.5); }
  return [...out.values()];
}

/** A geometry of its own from some triangles of another. */
export const chosen = (geometry: BufferGeometry, tris: number[]): BufferGeometry => picked([{ geometry, tris, to: new Matrix4(), tint: null }]);
/** One geometry of chosen triangles, each moved to its place, with every point's data. */
export function picked(from: readonly Taken[]): BufferGeometry {
  const names = Object.keys(from[0].geometry.attributes), data = new Map<string, number[]>(names.map((n) => [n, []])), index: number[] = [], v = new Vector3(), turn = new Matrix4(); let count = 0;
  for (const { geometry, tris, to, tint } of from) {
    const ix = geometry.index!.array, now = new Map<number, number>(), flip = to.determinant() < 0; turn.copy(to).invert().transpose();
    const point = (i: number): number => {
      let n = now.get(i); if (n !== undefined) return n;
      now.set(i, (n = count++));
      for (const name of names) {
        const a = geometry.attributes[name], out = data.get(name)!;
        if (name === 'position') { v.fromBufferAttribute(a, i).applyMatrix4(to); out.push(v.x, v.y, v.z); }
        else if (name === 'normal') { v.fromBufferAttribute(a, i).transformDirection(turn); out.push(v.x, v.y, v.z); }
        else for (let k = 0; k < a.itemSize; k++) out.push(a.getComponent(i, k) * (name === 'color' && tint && k < 3 ? [tint.r, tint.g, tint.b][k] : 1));
      }
      return n;
    };
    for (const t of tris) { const [a, b, c] = [point(ix[t * 3]), point(ix[t * 3 + 1]), point(ix[t * 3 + 2])]; if (flip) index.push(a, c, b); else index.push(a, b, c); }
  }
  const g = new BufferGeometry(); for (const n of names) g.setAttribute(n, new BufferAttribute(Float32Array.from(data.get(n)!), from[0].geometry.attributes[n].itemSize));
  g.setIndex(new BufferAttribute(Uint32Array.from(index), 1)); return g;
}
