// Loose pieces that stand in several places, such as a plank, a ring or a stool's leg, stored once. The SDK's shareRepeats finds whole things that
// follow each other in one order; here every loose piece is looked at by itself, and its triangles, each tinted by chance, count as one piece.
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Vector3, type Material, type Mesh, type Object3D } from 'three';

/** How far a point of a copy may lie from where it was, in metres, and never more than 3% of the piece: the room bends some pieces a little by chance. */
const OFF = .015;
interface Piece { mesh: Mesh; list: number[]; frame: Matrix4; size: number }

/** `least`: triangles a piece needs. `shade`: how far a colour may be from the first one's times the copy's tint. */
export function sharePieces(root: Object3D, least: number, shade: number): { things: number; copies: number; saved: number } {
  const kinds = new Map<string, { lead: Piece; at: { matrix: Matrix4; tint: Color; piece: Piece }[] }[]>(), meshes: Mesh[] = [], told = { things: 0, copies: 0, saved: 0 };
  root.traverse((o: any) => { if (o.isMesh && !o.isInstancedMesh) meshes.push(o); });
  for (const mesh of meshes) {
    mesh.updateMatrix(); // (a block of small things stands round its own middle, and its pieces with it)
    const g = mesh.geometry, P = g.attributes.position, I = g.index!.array, up = Int32Array.from({ length: P.count }, (_, i) => i), same = new Map<string, number>(), lists = new Map<number, number[]>();
    const root = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < P.count; i++) { const k = `${Math.round(P.getX(i) * 500)} ${Math.round(P.getY(i) * 500)} ${Math.round(P.getZ(i) * 500)}`, j = same.get(k); if (j === undefined) same.set(k, i); else up[root(i)] = root(j); }
    for (let t = 0; t < I.length; t += 3) for (const k of [1, 2]) up[root(I[t + k])] = root(I[t]);
    for (let t = 0; t < I.length; t += 3) { const r = root(I[t]), l = lists.get(r); if (l) l.push(I[t], I[t + 1], I[t + 2]); else lists.set(r, [I[t], I[t + 1], I[t + 2]]); }
    for (const list of lists.values()) {
      if (list.length < least * 3) continue; const piece = framed(mesh, list), T = g.attributes.aTile, key = `${(mesh.material as Material).uuid} ${list.length} ${T ? T.getX(list[0]) : 0}`;
      let leads = kinds.get(key); if (!leads) kinds.set(key, (leads = []));
      let found = false; for (const kind of leads) { const fit = alike(kind.lead, piece, shade); if (fit) { kind.at.push({ ...fit, piece }); found = true; break; } }
      if (!found) leads.push({ lead: piece, at: [{ matrix: new Matrix4(), tint: new Color(1, 1, 1), piece }] });
    }
  }
  const gone = new Map<Mesh, Set<number>>();
  for (const leads of kinds.values()) for (const { lead, at } of leads) {
    if (at.length < 3) continue; const n = lead.list.length, g = lead.mesh.geometry, shape = new BufferGeometry(), most = [0, 1, 2].map((k) => Math.max(...at.map((a) => a.tint.toArray()[k])));
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]; for (const i of lead.list) for (let k = 0; k < 3; k++) { const v = g.attributes.position.getComponent(i, k); low[k] = Math.min(low[k], v); high[k] = Math.max(high[k], v); }
    const mid = [(low[0] + high[0]) / 2, low[1], (low[2] + high[2]) / 2];
    for (const [name, a] of Object.entries(g.attributes)) {
      const out = new Float32Array(n * a.itemSize); for (let i = 0; i < n; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(lead.list[i], k) * (name === 'color' && k < 3 ? most[k] : 1) - (name === 'position' ? mid[k] : 0);
      shape.setAttribute(name, new BufferAttribute(out, a.itemSize));
    }
    shape.setIndex(Array.from({ length: n }, (_, i) => i));
    const many = new InstancedMesh(shape, lead.mesh.material as Material, at.length); many.name = `piece ${told.things++}`; told.copies += at.length; told.saved += (at.length - 1) * n / 3;
    // (the engine keeps tints up to 1 only: the shape takes the brightest copy's colour, and the others dim it)
    at.forEach(({ matrix, tint, piece }, i) => { many.setMatrixAt(i, matrix.multiply(new Matrix4().makeTranslation(mid[0], mid[1], mid[2])).premultiply(piece.mesh.matrix)); many.setColorAt(i, tint.setRGB(tint.r / most[0], tint.g / most[1], tint.b / most[2])); let s = gone.get(piece.mesh); if (!s) gone.set(piece.mesh, (s = new Set())); for (const v of piece.list) s.add(v); });
    root.add(many);
  }
  for (const [mesh, out] of gone) { const kept: number[] = [], I = mesh.geometry.index!.array; for (let t = 0; t < I.length; t += 3) if (!out.has(I[t])) kept.push(I[t], I[t + 1], I[t + 2]); if (kept.length) mesh.geometry.setIndex(kept); else mesh.removeFromParent(); }
  return told;
}

/** The point furthest from the first one, and the one furthest from the line between them, make a piece's own axes. */
function framed(mesh: Mesh, list: number[]): Piece {
  const P = mesh.geometry.attributes.position, at = (i: number): Vector3 => new Vector3(P.getX(i), P.getY(i), P.getZ(i)), o = at(list[0]), v = new Vector3(), x = new Vector3(), y = new Vector3(); let size = 0, wide = 0;
  for (const i of list) { v.set(P.getX(i), P.getY(i), P.getZ(i)).sub(o); const l = v.length(); if (l > size * 1.01) { size = l; x.copy(v); } }
  x.divideScalar(size || 1);
  for (const i of list) { v.set(P.getX(i), P.getY(i), P.getZ(i)).sub(o); v.addScaledVector(x, -v.dot(x)); const l = v.length(); if (l > wide * 1.01) { wide = l; y.copy(v); } }
  y.divideScalar(wide || 1); const z = x.clone().cross(y);
  return { mesh, list, size, frame: new Matrix4().makeBasis(x, y, z).setPosition(o) };
}

/** How `b` stands to `a`, or nothing if they are not the same thing. */
function alike(a: Piece, b: Piece, shade: number): { matrix: Matrix4; tint: Color } | null {
  const k = b.size / a.size; if (!(k > .2 && k < 5)) return null;
  const matrix = b.frame.clone().multiply(new Matrix4().makeScale(k, k, k)).multiply(a.frame.clone().invert()), A = a.mesh.geometry.attributes, B = b.mesh.geometry.attributes, v = new Vector3(), w = new Vector3(), within = Math.min(OFF, b.size * .03) ** 2, n = a.list.length;
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(A.position as BufferAttribute, a.list[i]).applyMatrix4(matrix); w.fromBufferAttribute(B.position as BufferAttribute, b.list[i]); if (v.distanceToSquared(w) > within) return null; }
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(A.normal as BufferAttribute, a.list[i]).transformDirection(matrix); w.fromBufferAttribute(B.normal as BufferAttribute, b.list[i]); if (v.dot(w) < .97) return null; }
  for (const name in A) if (!/^(position|normal|color)$/.test(name)) { const p = A[name], q = B[name]; for (let i = 0; i < n; i++) for (let c = 0; c < p.itemSize; c++) if (Math.abs(p.getComponent(a.list[i], c) - q.getComponent(b.list[i], c)) > .004) return null; }
  const sum = [0, 0, 0], of = [0, 0, 0]; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { sum[c] += A.color.getComponent(a.list[i], c); of[c] += B.color.getComponent(b.list[i], c); }
  const ratio = sum.map((s, c) => (s > 1e-6 ? of[c] / s : 1));
  for (let i = 0; i < n; i++) { const q = [0, 1, 2].map((c) => B.color.getComponent(b.list[i], c)), most = Math.max(.04, ...q); for (let c = 0; c < 3; c++) if (Math.abs(A.color.getComponent(a.list[i], c) * ratio[c] - q[c]) > shade * most) return null; }
  return { matrix, tint: new Color().setRGB(ratio[0], ratio[1], ratio[2]) };
}
