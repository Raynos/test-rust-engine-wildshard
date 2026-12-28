// The room draws its props at three distances: whole decorations go from about 100 m on, and some have a plain stand-in from afar.
// Here such a decoration ends at 500 m (src/leave.ts), and one with a stand-in stays: the cook makes that one coarser itself.
import { BufferAttribute, BufferGeometry, Mesh, Vector3, type Object3D, type ShaderMaterial } from 'three';
import { piecesOf } from './leave.ts';

type Built = { scene: Object3D; world: { onView: ((eye: Vector3) => void)[] } };
/** For each mesh of the scene, in the scene's order: where its index starts and ends for an eye far away. */
export type Afar = [start: number, end: number][];
const span = (g: BufferGeometry): [number, number] => { const all = g.index?.count ?? g.attributes.position.count, s = Math.max(0, g.drawRange.start); return [s, Math.min(all, s + g.drawRange.count)]; };
const meshes = (o: Object3D): Mesh[] => { const out: Mesh[] = []; o.traverse((c) => { if ((c as Mesh).isMesh) out.push(c as Mesh); }); return out; };

/** Asks a room of its own, which is thrown away: its switches change more than the shapes. */
export function lookFromAfar(room: Built): Afar {
  const eye = new Vector3(3000, 400, 3000), list = meshes(room.scene);
  for (const view of room.world.onView) view(eye);
  return list.map((m) => span(m.geometry));
}

/** Decorations wider than this, in metres, stay: at 500 m a metre is two pixels on a screen of 1080 rows. For the width of a piece see src/leave.ts: a board a metre wide has .64. */
const WIDE = .64;

/** Parts each prop in what stays and what is only there close by. The second gets `userData.close`. Returns triangles. */
export function partByDistance(scene: Object3D, afar: Afar): Record<'close' | 'stay' | 'stoodIn' | 'wide' | 'shoots', number> {
  const out = { close: 0, stay: 0, stoodIn: 0, wide: 0, shoots: 0 }, list = meshes(scene); if (list.length !== afar.length) throw new Error(`sky-reach: ${list.length} meshes, and ${afar.length} seen from afar`);
  scene.updateMatrixWorld(true);
  const done = new Map<BufferGeometry, { stay: BufferGeometry; close: BufferGeometry | null }>(), v = new Vector3();
  list.forEach((mesh, i) => {
    const u = (mesh.material as ShaderMaterial).uniforms ?? {}, crown = !!u.uShoot; if (!mesh.geometry.index || !(crown || u.uDissolve) || mesh.name === 'roots' || mesh.layers.mask === 2) return;
    const g = mesh.geometry, [from, to] = span(g), [start, end] = afar[i]; if (crown ? end >= to : start <= from) return;
    let two = done.get(g);
    if (!two) {
      const ix = g.index!.array, p = g.attributes.position, cut = (list: number[] | Uint32Array): BufferGeometry => { const q = new BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) q.setAttribute(k, a); q.userData = g.userData; q.setIndex(new BufferAttribute(Uint32Array.from(list), 1)); return q; };
      // A crown's shoots stand in the order in which the room lets them go, the last ones first.
      if (crown) { const far = Uint32Array.from(ix.slice(from, end)); two = { stay: cut(far), close: cut(Uint32Array.from(ix.slice(end, to))) }; done.set(g, two); take(mesh, two); return; }
      const near = cut(Uint32Array.from(ix.slice(from, to))), grown = mesh.matrixWorld.getMaxScaleOnAxis(), shown = new Set<number>(), standIn = new Set<number>(), other: number[] = [];
      for (let k = from; k < to; k++) shown.add(ix[k]);
      // A stand-in made of the thing's own points, or one the room's author shaped by hand.
      for (let k = Math.max(start, to); k < end; k++) if (shown.has(ix[k])) standIn.add(ix[k]); else other.push(ix[k]);
      const stay: number[] = [], close: number[] = [], lo = new Vector3(), hi = new Vector3(), it = near.index!.array;
      for (const q of piecesOf(near)) {
        const into = (l: number[]): void => { for (const t of q.tris) l.push(it[t * 3], it[t * 3 + 1], it[t * 3 + 2]); }, corners = q.tris.flatMap((t) => [it[t * 3], it[t * 3 + 1], it[t * 3 + 2]]);
        if (q.tris.some((t) => from + t * 3 >= start)) { into(stay); continue; }
        lo.setScalar(Infinity); hi.setScalar(-Infinity); for (const c of corners) { v.fromBufferAttribute(p, c); lo.min(v); hi.max(v); }
        if (corners.some((c) => standIn.has(c)) || other.some((c) => { v.fromBufferAttribute(p, c); return v.x >= lo.x && v.y >= lo.y && v.z >= lo.z && v.x <= hi.x && v.y <= hi.y && v.z <= hi.z; })) { into(stay); out.stoodIn += q.tris.length; continue; }
        if (q.width * grown > WIDE) { into(stay); out.wide += q.tris.length; continue; }
        into(close);
      }
      done.set(g, (two = { stay: cut(stay), close: close.length ? cut(close) : null }));
    }
    take(mesh, two);
  });
  return out;
  function take(mesh: Mesh, two: { stay: BufferGeometry; close: BufferGeometry | null }): void {
    out.stay += two.stay.index!.count / 3; if (!two.close) return;
    out[(mesh.material as ShaderMaterial).uniforms.uShoot ? 'shoots' : 'close'] += two.close.index!.count / 3; mesh.geometry = two.stay;
    const near = new Mesh(two.close, mesh.material); near.name = mesh.name; near.layers.mask = mesh.layers.mask; near.userData.close = true; near.matrixAutoUpdate = false;
    mesh.add(near);
  }
}
