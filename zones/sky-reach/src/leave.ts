// What stops being drawn half a kilometre away. The cook can make a big shape simpler and simpler, but a
// thousand small loose pieces stay a thousand pieces. So small things are gathered into blocks that end at 500 m, where
// a metre is four pixels high.
import { BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, Vector3, type InstancedMesh, type Object3D } from 'three';
import { far, kind, type SurfaceMaterial } from '@engine2/sdk';

/** Metres by which the two winds home from the Heights are gone. Thin lines can't be made coarser. */
export const HOME_WINDS_GONE = 3000;
/** Loose pieces shorter than this, in metres, leave: at 500 m they are six pixels long. */
const SMALL = 1.6;
/** Ropes, rails, hanging strands and chains leave as well, however long: thinner than this they are half a pixel wide at 500 m. */
const SLENDER = .12;
/** On what moves, a line thinner than this goes too, a pixel wide at 500 m: the big ship has 800 spars and stays, and the cook can't join them. */
const SLENDER_MOVING = .25;
/** Of what stands many times over, the small pieces end at 500 m, one copy after the other over the last hundred. */
const COPIES = { gone: 500, thin: 400 };
/** About how many triangles a block holds. Each needs a place in the zone's coarse groups, and a thousand find none. */
const BLOCK = 3000;
/** The cook keeps a block of more than 10 m from middle to corner whole until it ends. */
const LEAST = 10.5;
/** Copies are spread over the blocks only while that stores no more than this many triangles again. */
const SPREAD = 600;
/** Only plain things. Lamps stay: they are what you see of a village from afar. */
const PLAIN = new Set(['wood', 'stone', 'metal', 'cloth', 'foliage', 'hide']);
/** What the room itself draws only up close goes as well, however big (src/tiers.ts), and so do most shoots of a crown. */
const goes = (mesh: Mesh): boolean => { const m = mesh.material as SurfaceMaterial; return !!m.shader && (PLAIN.has(m.shader.module.name) || (mesh.userData.close === true && m.shader.module.name === 'canopy')); };
const named = (mesh: Mesh, m: SurfaceMaterial): Mesh => { mesh.name = m.shader.module.name === 'canopy' ? 'leaves up close' : `small ${m.shader.module.name}`; return m.shader.module.name === 'canopy' ? kind(mesh, 'tree') : mesh; };

/** Metres by which a block is gone, and where the cook lets it start to thin out. A wide one it keeps whole for longer: see `whole` in crates/cook/src/cook.rs. */
const GONE = 500, THIN = 175;
/** No piece of a block that stands still starts to go nearer than this, in metres: the longest is six pixels long there. */
const NEAR = 250;

/** Ends a mesh at 500 m. It shrinks away towards its own middle, so its points are set round that first. `still`: it hangs on nothing that moves,
 * so it can be told to stay whole for whoever stands at its far end: distance counts from the middle. */
export function leaves(mesh: Mesh, middle?: Vector3, still = false): Mesh {
  const g = mesh.geometry.clone(); g.computeBoundingSphere();
  const c = middle ?? g.boundingSphere!.center.clone();
  g.translate(-c.x, -c.y, -c.z); mesh.geometry = g;
  if (mesh.matrixAutoUpdate) mesh.updateMatrix();
  mesh.matrixAutoUpdate = false; mesh.matrix.multiply(new Matrix4().makeTranslation(c.x, c.y, c.z));
  if (!still) return far(mesh, 'none');
  g.computeBoundingBox(); const p = g.attributes.position, v = new Vector3(), grow = mesh.matrixWorld.getMaxScaleOnAxis(), half = g.boundingBox!.getSize(new Vector3()).length() / 2 * grow; let reach = 0;
  for (let i = 0; i < p.count; i++) reach = Math.max(reach, v.fromBufferAttribute(p, i).length() * grow);
  const whole = GONE - (GONE - THIN) / Math.min(11, Math.max(1, (GONE ** 2 - THIN ** 2) / (450 * half)));
  // A wide one would start to go while someone still stands beside its outermost pieces, and those slide through the air as it shrinks.
  const thin = Math.ceil(reach + NEAR);
  return thin < whole ? far(mesh, 'none') : far(mesh, 'none', { gone: Math.max(GONE, Math.ceil(thin / .8)), thin });
}

/** Parts a shape in two: its one biggest loose piece, by surface, and all the rest. */
export function biggest(g: BufferGeometry): { trunk: BufferGeometry; rest: BufferGeometry | null } {
  const all = piecesOf(g), p = g.attributes.position, ix = g.index!.array, [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const area = (q: Piece): number => q.tris.reduce((s, t) => { a.fromBufferAttribute(p, ix[t * 3]); b.fromBufferAttribute(p, ix[t * 3 + 1]).sub(a); c.fromBufferAttribute(p, ix[t * 3 + 2]).sub(a); return s + b.cross(c).length(); }, 0);
  const first = all.reduce((x, y) => (area(y) > area(x) ? y : x)), rest = all.filter((q) => q !== first).flatMap((q) => q.tris), only = (tris: number[]) => picked([{ geometry: g, tris, to: new Matrix4(), tint: null }]);
  return { trunk: only(first.tris), rest: rest.length ? only(rest) : null };
}

interface Taken { geometry: BufferGeometry; tris: number[]; to: Matrix4; tint: Color | null }
interface Loose extends Taken { middle: Vector3 }

/** Takes the small loose pieces out of everything that stands still, and hangs them on `root` in blocks. Returns what went where, in triangles. */
export function gatherSmall(root: Object3D): { blocks: number; triangles: number; stay: number; copies: number } {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert(), loose = new Map<SurfaceMaterial, Loose[]>(), list: Mesh[] = [];
  const walk = (o: Object3D): void => {
    if (!o.visible || o.userData.moves) return;
    if ((o as Mesh).isMesh) list.push(o as Mesh);
    o.children.forEach(walk);
  };
  walk(root);
  let apart = 0, spread = 0, spreadShapes = 0; const pieces = new Map<BufferGeometry, Piece[]>(), gone: Mesh[] = [], undo: (() => void)[] = [];
  for (const mesh of list) {
    const material = mesh.material as SurfaceMaterial, close = mesh.userData.close === true; if (!goes(mesh)) continue;
    const g = mesh.geometry, all = pieces.get(g) ?? piecesOf(g); pieces.set(g, all);
    // What stands many times over stays a shape with copies: the cook ends those by themselves.
    if (mesh.name === 'roots' || ((mesh as InstancedMesh).isInstancedMesh && (mesh as InstancedMesh).count * g.index!.count > 60_000)) continue;
    const world = new Matrix4().multiplyMatrices(home, mesh.matrixWorld), many = (mesh as InstancedMesh).isInstancedMesh ? mesh as InstancedMesh : null, at = new Matrix4(), copies = many?.count ?? 1;
    const places = Array.from({ length: copies }, (_, i) => { if (many) many.getMatrixAt(i, at); return many ? new Matrix4().multiplyMatrices(world, at) : world; });
    const most = Math.max(...places.map((m) => m.getMaxScaleOnAxis())), small = close ? all : all.filter((p) => little(p, most));
    if (small.length === 0) continue;
    const stored = small.reduce((n, p) => n + p.tris.length, 0);
    if (many && (close || small.length < all.length || stored * (copies - 1) > SPREAD)) {     // the big pieces stay, copy for copy, and the small ones get a shape with the same places
      const of = small.reduce((n, p) => n + p.tris.length, 0); if (of * copies < 400 && !close) continue;
      const cut = (from: readonly Piece[]): BufferGeometry => picked([{ geometry: g, tris: from.flatMap((p) => p.tris), to: new Matrix4(), tint: null }]), two = many.clone(false) as InstancedMesh; two.geometry = cut(small); two.name = `small ${material.shader.module.name}, copies`;
      // Round their own middle: they shrink towards it, and at the very same places the big pieces would count as their stand-in from afar.
      two.geometry.computeBoundingBox(); const c = two.geometry.boundingBox!.getCenter(new Vector3()); if (c.length() < .05) c.y += .1; two.geometry.translate(-c.x, -c.y, -c.z); const shift = new Matrix4().makeTranslation(c.x, c.y, c.z); for (let i = 0; i < copies; i++) { two.getMatrixAt(i, at); two.setMatrixAt(i, at.multiply(shift)); }
      undo.push(() => { mesh.parent!.add(far(two, 'none', COPIES)); if (small.length === all.length) mesh.removeFromParent(); else mesh.geometry = cut(all.filter((p) => !small.includes(p))); }); apart += of * copies; continue;
    }
    if (many) { spread += (copies - 1) * small.reduce((n, p) => n + p.tris.length, 0); spreadShapes++; }
    places.forEach((to, i) => {
      const tint = many?.instanceColor ? new Color().fromArray(many.instanceColor.array, i * 3) : null, into = loose.get(material) ?? []; if (into.length === 0) loose.set(material, into);
      for (const p of small) into.push({ geometry: g, tris: p.tris, to, tint, middle: p.middle.clone().applyMatrix4(to) });
    });
    if (small.length === all.length) gone.push(mesh);
    else { const left = all.filter((p) => !small.includes(p)).flatMap((p) => p.tris); undo.push(() => { mesh.geometry = picked([{ geometry: g, tris: left, to: new Matrix4(), tint: null }]); }); }
  }
  for (const m of gone) m.parent!.remove(m);
  for (const f of undo) f();
  let triangles = 0, blocks = 0, stay = 0;
  for (const [material, all] of loose) for (const from of halved(all)) {
    const g = picked(from), mesh = named(new Mesh(g, material), material); g.computeBoundingSphere();
    triangles += g.index!.count / 3; blocks++;
    root.add(mesh);
    // What stands close together and nowhere else would thin out from 175 m on. It stays for good instead.
    if (g.boundingSphere!.radius > LEAST) { mesh.updateMatrixWorld(true); leaves(mesh, undefined, true); } else { mesh.name += ' that stays'; stay += g.index!.count / 3; }
  }
  if (process.env.SKY_REACH_TELL) console.log('copies spread into blocks', spreadShapes, 'shapes, triangles more than stored once', spread);
  return { blocks, triangles, stay, copies: apart };
}

/** The same for what moves: a whale, ships and skiffs with a thousand planks, rails and rivets. Each thing that moves keeps one shape of small pieces for each material. */
export function gatherMoving(root: Object3D): { shapes: number; triangles: number } {
  root.updateMatrixWorld(true);
  const loose = new Map<Object3D, Map<SurfaceMaterial, Loose[]>>(), out = { shapes: 0, triangles: 0 }, todo: (() => void)[] = [], left = new Set<Mesh>();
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
    for (const p of small) into.push({ geometry: g, tris: p.tris, to, tint: null, middle: p.middle.clone().applyMatrix4(to) });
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
  return out;
}

/** Halves a list along its longest side until each part is small enough, or would be too narrow to stay whole. */
function halved(list: Loose[]): Loose[][] {
  const many = list.reduce((s, l) => s + l.tris.length, 0), lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(); if (many <= BLOCK * 1.4) return [list];
  for (const l of list) { lo.min(l.middle); hi.max(l.middle); }
  const size = hi.sub(lo), axis = size.x > Math.max(size.y, size.z) ? 'x' : size.z > size.y ? 'z' : 'y', sorted = [...list].sort((a, b) => a.middle[axis] - b.middle[axis]);
  let half = 0, sum = 0; while (sum < many / 2) sum += sorted[half++].tris.length;
  const parts = [sorted.slice(0, half), sorted.slice(half)];
  const wide = (l: Loose[]): number => { const a = new Vector3(Infinity, Infinity, Infinity), b = a.clone().negate(); for (const q of l) { a.min(q.middle); b.max(q.middle); } return a.distanceTo(b) / 2; };
  return parts.every((q) => q.length && wide(q) > LEAST + 1) ? parts.flatMap(halved) : [list];
}

/** `width`: surface over the round of its longest line. For a rope that hangs in a bow it is a little more than its thickness, for a sail much more. */
interface Piece { tris: number[]; size: number; width: number; middle: Vector3 }
const little = (p: Piece, grown: number, slender = SLENDER): boolean => p.size * grown < SMALL || p.width * grown < slender;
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
function picked(from: readonly Taken[]): BufferGeometry {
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
