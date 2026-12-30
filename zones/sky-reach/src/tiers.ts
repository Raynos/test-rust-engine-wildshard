// The room draws its props at three distances: whole decorations go from about 100 m on, and some have a plain stand-in from afar.
// Here such a decoration ends as well (src/leave.ts), and one with a stand-in hands over to it (src/pairs.ts).
import { Box3, BufferAttribute, BufferGeometry, Mesh, Vector3, type InstancedMesh, type Object3D, type ShaderMaterial } from 'three';
import { piecesOf } from './leave.ts';
import type { Pair } from './pairs.ts';

interface Parts { stay: BufferGeometry; close: BufferGeometry | null; first: BufferGeometry | null; pairs?: { step: 0 | 1; fine: BufferGeometry; plain: BufferGeometry }[] }
type Built = { scene: Object3D; world: { onView: ((eye: Vector3) => void)[] } };
/** For each mesh of the scene, in the scene's order: where its index starts and ends for an eye far away, and for one that has just left its near step. */
type Span = [start: number, end: number];
export type Afar = { far: Span; first: Span }[];
const span = (g: BufferGeometry): [number, number] => { const all = g.index?.count ?? g.attributes.position.count, s = Math.max(0, g.drawRange.start); return [s, Math.min(all, s + g.drawRange.count)]; };
const meshes = (o: Object3D): Mesh[] => { const out: Mesh[] = []; o.traverse((c) => { if ((c as Mesh).isMesh) out.push(c as Mesh); }); return out; };

/** Asks a room of its own, which is thrown away: its switches change more than the shapes. */
export function lookFromAfar(room: Built): Afar {
  // Every switch asks how far the eye is from something. So the eye stays, far from everything, and the answer grows from 0.
  const eye = new Vector3(3000, 400, 3000), list = meshes(room.scene), real = Vector3.prototype.distanceTo, first: (Span | undefined)[] = []; let away = 0;
  const near = ((): Span[] => { Vector3.prototype.distanceTo = function (this: Vector3, v: Vector3) { return this === eye || v === eye ? away : real.call(this, v); }; try { for (const view of room.world.onView) view(eye); return list.map((m) => span(m.geometry)); } finally { Vector3.prototype.distanceTo = real; } });
  const whole = near(); for (away = 20; away < 600; away += 2) near().forEach((s, i) => { if (!first[i] && (s[0] !== whole[i][0] || s[1] !== whole[i][1])) first[i] = s; });
  away = 5000; near(); for (const view of room.world.onView) view(eye);
  return list.map((m, i) => { const far = span(m.geometry); return { far, first: first[i] ?? far }; });
}

/** Decorations wider than this, in metres, stay: at 500 m a metre is two pixels on a screen of 1080 rows. For the width of a piece see src/leave.ts: a board a metre wide has .64. */
const WIDE = .64;

/** Parts each prop in what stays and what is only there close by. The second gets `userData.close`, and `userData.first` if the room drops it at its first step already. Returns triangles. */
export function partByDistance(scene: Object3D, afar: Afar): Record<'first' | 'close' | 'stay' | 'stoodIn' | 'wide' | 'shoots', number> {
  const out = { first: 0, close: 0, stay: 0, stoodIn: 0, wide: 0, shoots: 0 }, list = meshes(scene); if (list.length !== afar.length) throw new Error(`sky-reach: ${list.length} meshes, and ${afar.length} seen from afar`);
  scene.updateMatrixWorld(true);
  const done = new Map<BufferGeometry, Parts>(), v = new Vector3();
  list.forEach((mesh, i) => {
    const u = (mesh.material as ShaderMaterial).uniforms ?? {}, crown = !!u.uShoot; if (!mesh.geometry.index || !(crown || u.uDissolve) || mesh.name === 'roots' || mesh.layers.mask === 2) return;
    const g = mesh.geometry, [from, to] = span(g), { far: [start, end], first } = afar[i]; if (crown ? end >= to : start <= from) return;
    let two = done.get(g);
    if (!two) {
      const ix = g.index!.array, p = g.attributes.position, cut = (list: number[] | Uint32Array): BufferGeometry => { const q = new BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) q.setAttribute(k, a); q.userData = g.userData; q.setIndex(new BufferAttribute(Uint32Array.from(list), 1)); return q; };
      // A crown's shoots stand in the order in which the room lets them go, the last ones first.
      if (crown) { const far = Uint32Array.from(ix.slice(from, end)); const mid = Math.min(to, Math.max(end, first[1])); two = { stay: cut(far), close: mid > end ? cut(ix.slice(end, mid) as Uint32Array) : null, first: to > mid ? cut(ix.slice(mid, to) as Uint32Array) : null }; done.set(g, two); take(mesh, two, i); return; }
      const near = cut(Uint32Array.from(ix.slice(from, to))), grown = mesh.matrixWorld.getMaxScaleOnAxis(), shown = new Set<number>(), comes = [{ own: new Set<number>(), other: [] as number[], all: [] as number[], fine: [] as number[] }, { own: new Set<number>(), other: [] as number[], all: [] as number[], fine: [] as number[] }] as const;
      for (let k = from; k < to; k++) shown.add(ix[k]);
      // A stand-in made of the thing's own points, or one the room's author shaped by hand.
      for (let k = Math.max(start, to); k < end; k++) { const c = comes[k < first[1] ? 0 : 1]; c.all.push(ix[k]); if (shown.has(ix[k])) c.own.add(ix[k]); else c.other.push(ix[k]); }
      const stay: number[] = [], close: number[] = [], soon: number[] = [], lo = new Vector3(), hi = new Vector3(), it = near.index!.array;
      // What a plain piece covers: nineteen rings of a stair are one cone from afar, which has points at its two rims alone.
      const covers = comes.map(({ all }) => (all.length ? piecesOf(cut(all)) : []).map((q) => { const b = new Box3(), jx = all; for (const t of q.tris) for (let k = 0; k < 3; k++) b.expandByPoint(v.fromBufferAttribute(p, jx[t * 3 + k]!)); return b.expandByScalar(.1); }));
      for (const q of piecesOf(near)) {
        const into = (l: number[]): void => { for (const t of q.tris) l.push(it[t * 3], it[t * 3 + 1], it[t * 3 + 2]); }, corners = q.tris.flatMap((t) => [it[t * 3], it[t * 3 + 1], it[t * 3 + 2]]);
        if (q.tris.some((t) => from + t * 3 >= start)) { into(stay); continue; }
        lo.setScalar(Infinity); hi.setScalar(-Infinity); for (const c of corners) { v.fromBufferAttribute(p, c); lo.min(v); hi.max(v); }
        const hit = comes.map(({ own, other }) => corners.some((c) => own.has(c)) || other.some((c) => { v.fromBufferAttribute(p, c); return v.x >= lo.x && v.y >= lo.y && v.z >= lo.z && v.x <= hi.x && v.y <= hi.y && v.z <= hi.z; }));
        if (hit[0] || hit[1]) { into(comes[hit[0] && q.tris.every((t) => from + t * 3 < first[0]) ? 0 : 1].fine); out.stoodIn += q.tris.length; continue; }
        const under = q.width * grown > WIDE ? covers.findIndex((l) => l.some((b) => b.containsPoint(lo) && b.containsPoint(hi))) : -1;
        if (under >= 0) { into(comes[under as 0 | 1].fine); out.stoodIn += q.tris.length; continue; }
        if (q.width * grown > WIDE) { into(stay); out.wide += q.tris.length; continue; }
        into(q.tris.every((t) => from + t * 3 < first[0]) ? soon : close);
      }
      done.set(g, (two = { stay: cut(stay), close: close.length ? cut(close) : null, first: soon.length ? cut(soon) : null, pairs: comes.flatMap(({ fine, all }, step) => (fine.length ? [{ step: step as 0 | 1, fine: cut(fine), plain: cut(all) }] : [])) }));
    }
    take(mesh, two, i);
  });
  return out;
  function take(mesh: Mesh, two: Parts, id: number): void {
    const crown = !!(mesh.material as ShaderMaterial).uniforms.uShoot; out.stay += two.stay.index!.count / 3; if (!two.close && !two.first && !two.pairs?.length) return;
    mesh.geometry = two.stay;
    // On what moves, and on what stands many times over, the fine one stays: the cook pairs neither.
    let alone = !(mesh as InstancedMesh).isInstancedMesh; for (let o: Object3D | null = mesh; o; o = o.parent) alone &&= !o.userData.moves;
    for (const { step, fine, plain } of two.pairs ?? []) for (const [g, isPlain] of [[fine, false], [plain, true]] as const) {
      if (isPlain && !alone) continue;
      const part = new Mesh(g, mesh.material); part.name = mesh.name; part.layers.mask = mesh.layers.mask; part.matrixAutoUpdate = false; if (alone) part.userData.pair = { id, step, plain: isPlain } satisfies Pair; mesh.add(part);
    }
    for (const [g, first] of [[two.close, false], [two.first, true]] as const) {
      if (!g) continue; out[first ? 'first' : crown ? 'shoots' : 'close'] += g.index!.count / 3;
      const near = new Mesh(g, mesh.material); near.name = mesh.name; near.layers.mask = mesh.layers.mask; near.userData.close = true; if (first) near.userData.first = true; near.matrixAutoUpdate = false;
      mesh.add(near);
    }
  }
}
