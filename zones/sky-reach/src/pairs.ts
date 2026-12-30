// The room draws some things in two ways: finely laid up close, and as a plain shape its author made for afar. The stairs of a wind
// shrine are 26 rings of 36 loose stones, and from 63 m on seven bands. The cook makes a big shape coarser by itself, but it can't
// join loose stones: kept for good, those three stairs were three quarters of all the zone is made of from afar. So the fine shape
// leaves here, and the room's own plain one takes its place.
import { Box3, BufferGeometry, Color, Matrix4, Mesh, Vector3, type InstancedMesh, type Object3D } from 'three';
import { far, throwsShade, type SurfaceMaterial } from '@engine2/sdk';
import { little, picked, piecesOf, type Taken } from './leave.ts';

/** `step`: at which of the room's two steps the one goes and the other comes. */
export interface Pair { id: number; step: 0 | 1; plain: boolean }
/** Metres from the outermost piece at which the fine one starts to go, as for the other things of these steps (src/leave.ts). The room itself goes 36 m from the edge of an island, and at 107 m or more from its middle. */
const FROM = [50, 105] as const;
/** So many triangles a pair has to save, and so many times as many the fine one has to have. Each takes a place in the zone's lists and pages of its own. */
const SAVES = 300, TIMES = 1.5;
/** How far the boxes of the two may differ, as a share of the larger: the cook takes .4 at most. */
const APART = .38;

interface Half { mesh: Mesh; g: BufferGeometry; box: Box3; material: SurfaceMaterial }
const boxOf = (g: BufferGeometry): Box3 => { g.computeBoundingBox(); return g.boundingBox!.clone(); };
const sizes = (a: Box3, b: Box3): Vector3 => a.getSize(new Vector3()).max(b.getSize(new Vector3())).max(new Vector3(.001, .001, .001));
const volume = (b: Box3): number => { const s = b.getSize(new Vector3()).max(new Vector3(.01, .01, .01)); return s.x * s.y * s.z; };
const off = (a: Box3, b: Box3): number => { const s = sizes(a, b), l = a.min.clone().sub(b.min).divide(s), h = a.max.clone().sub(b.max).divide(s); return Math.max(...[l, h].flatMap((v) => v.toArray().map(Math.abs))); };
/** Whether the cook would let this plain shape take over from those: the same rule as `replaced` in crates/cook/src/stand_ins.rs, a little stricter. */
export function takesOver(plain: Half, fine: readonly Half[]): boolean {
  const within = fine.filter((f) => { const s = sizes(plain.box, f.box).multiplyScalar(APART); return f.box.min.clone().sub(plain.box.min).add(s).toArray().every((v) => v >= 0) && plain.box.max.clone().sub(f.box.max).add(s).toArray().every((v) => v >= 0); });
  if (!within.length) return false;
  const all = within.reduce((b, f) => b.union(f.box), new Box3());
  return off(plain.box, all) < APART && within.some((f) => { const both = plain.box.clone().intersect(f.box); return !both.isEmpty() && volume(both) * 1.9 > Math.max(volume(plain.box), volume(f.box)); });
}

/** Looks from the middle of the fine one, and the share of them that may meet the plain one farther out: the kit's own check (packages/sdk/src/standins.ts), a little stricter. */
const LOOKS = 400, SHOWS = .27, WAYS = Array.from({ length: LOOKS }, (_, i) => { const y = 1 - 2 * (i + .5) / LOOKS, r = Math.sqrt(1 - y * y), a = i * 2.39996323; return new Vector3(r * Math.cos(a), y, r * Math.sin(a)); });
function reachOf(list: readonly Half[], middle: Vector3, half: Vector3): Float64Array {
  const far = new Float64Array(LOOKS), [a, b, c, p, q] = [0, 1, 2, 3, 4].map(() => new Vector3()) as [Vector3, Vector3, Vector3, Vector3, Vector3];
  for (const { g } of list) { const at = g.attributes.position, ix = g.index!.array; for (let t = 0; t < ix.length; t += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(at, ix[t + k]!).sub(middle).divide(half)); b.sub(a); c.sub(a);
    for (let l = 0; l < LOOKS; l++) { const w = WAYS[l]!, det = b.dot(p.crossVectors(w, c)); if (Math.abs(det) < 1e-12) continue; const m = -a.dot(p) / det; if (m < 0 || m > 1) continue; q.crossVectors(b, a); const n = w.dot(q) / det; if (n < 0 || m + n > 1) continue; far[l] = Math.max(far[l]!, c.dot(q) / det); }
  } }
  return far;
}
export const sticksOut = (plain: Half, fine: readonly Half[]): boolean => shows(plain, fine) > SHOWS;
export function shows(plain: Half, fine: readonly Half[]): number {
  const box = fine.reduce((b, f) => b.union(f.box), new Box3()), middle = box.getCenter(new Vector3()), half = box.getSize(new Vector3()).multiplyScalar(.5).max(new Vector3(1e-3, 1e-3, 1e-3)), own = reachOf(fine, middle, half);
  return reachOf([plain], middle, half).reduce((n, r, l) => n + (r > own[l]! * 1.01 + 1e-3 ? 1 : 0), 0) / LOOKS;
}

/** Sets up every pair under `root`: call it after the materials are made and before the small things are gathered. Returns triangles. */
export function pairUp(root: Object3D): Record<'pairs' | 'fine' | 'plain' | 'little' | 'kept', number> {
  root.updateMatrixWorld(true); const home = root.matrixWorld.clone().invert();
  const out = { pairs: 0, fine: 0, plain: 0, little: 0, kept: 0 }, by = new Map<string, Mesh[]>(), tris = (l: readonly Half[]): number => l.reduce((n, h) => n + h.g.index!.count / 3, 0);
  root.traverse((o) => { const p = o.userData.pair as Pair | undefined; if (p) { const k = `${p.id} ${p.step}`; by.set(k, [...(by.get(k) ?? []), o as Mesh]); } });
  for (const list of by.values()) {
    const { step } = list[0]!.userData.pair as Pair, fine: Half[] = [], plain: Half[] = [];
    const rests: Mesh[] = [], at = new Matrix4(), tint = new Color();
    for (const mesh of list) {
      const isPlain = (mesh.userData.pair as Pair).plain, many = (mesh as InstancedMesh).isInstancedMesh ? mesh as InstancedMesh : null, to = new Matrix4().multiplyMatrices(home, mesh.matrixWorld); delete mesh.userData.pair;
      // The kit has made copies of the parts that are alike in one mesh. All go into one shape here, in the root's metres.
      const places = Array.from({ length: many?.count ?? 1 }, (_, i) => { if (many) many.getMatrixAt(i, at); return many ? new Matrix4().multiplyMatrices(to, at) : to; }), all = piecesOf(mesh.geometry), some = { large: [] as Taken[], small: [] as Taken[] };
      places.forEach((m, i) => { const colour = many?.instanceColor ? (many.getColorAt(i, tint), tint.clone()) : null, grown = m.getMaxScaleOnAxis(); for (const q of all) some[little(q, grown) ? 'small' : 'large'].push({ geometry: mesh.geometry, tris: q.tris, to: m, tint: colour }); });
      if (some.large.length) { const g = picked(some.large); (isPlain ? plain : fine).push({ mesh, g, box: boxOf(g), material: mesh.material as SurfaceMaterial }); }
      if (isPlain) mesh.removeFromParent();
      // Small loose pieces go by their size, as everywhere, and nothing takes their place.
      else if (some.small.length) { const rest = new Mesh(picked(some.small), mesh.material); rest.name = mesh.name; rest.layers.mask = mesh.layers.mask; rests.push(rest); }
    }
    // Only as a whole: what a plain shape of one material stands for may be of another. Where one of them can't take over, the fine ones stay for good, and the cook makes them coarser.
    const go = fine, come = plain, odd = come.filter((p) => !takesOver(p, go) || sticksOut(p, go)), saves = tris(go) - tris(come);
    if (process.env.SKY_REACH_TELL && tris(go) > 1000) { const at = go.reduce((b, f) => b.union(f.box), new Box3()).getCenter(new Vector3()).applyMatrix4(root.matrixWorld); console.log(`pair ${list.length} step ${step} fine ${tris(go)} plain ${tris(come)} at ${at.toArray().map(Math.round)}${odd.length ? ` no: ${odd.map((o) => `${o.material.shader.module.name} ${o.g.index!.count / 3} (${takesOver(o, go) ? '' : `box ${[...o.box.min.toArray(), ...o.box.max.toArray()].map((v) => v.toFixed(1))} in ${go.map((x) => [...x.box.min.toArray(), ...x.box.max.toArray()].map((v) => v.toFixed(1)).join()).join(' and ')} `}outside ${shows(o, go).toFixed(2)})`).join(', ')} | fine ${go.map((o) => `${o.material.shader.module.name} ${o.g.index!.count / 3}`).join(', ')}` : ''}`); }
    if (!come.length || odd.length || saves < SAVES || tris(go) < TIMES * tris(come)) { out.kept += tris(go); continue; }
    for (const mesh of list) mesh.removeFromParent();
    for (const rest of rests) { out.little += rest.geometry.index!.count / 3; root.add(rest); }
    out.fine += tris(go); out.plain += tris(come); out.pairs++;
    const middle = go.reduce((b, f) => b.union(f.box), new Box3()).getCenter(new Vector3()), v = new Vector3(), to = new Matrix4().makeTranslation(middle.x, middle.y, middle.z); let reach = 0;
    for (const { g } of go) { const p = g.attributes.position; for (let i = 0; i < p.count; i++) reach = Math.max(reach, v.fromBufferAttribute(p, i).distanceTo(middle)); }
    const thin = Math.ceil(reach + FROM[step]);
    for (const [half, isPlain] of [...go.map((h) => [h, false] as const), ...come.map((h) => [h, true] as const)]) {
      const mesh = new Mesh(half.g.translate(-middle.x, -middle.y, -middle.z), half.material); mesh.name = `${isPlain ? 'plain' : 'fine'} ${half.material.shader.module.name}`; mesh.layers.mask = half.mesh.layers.mask;
      mesh.matrixAutoUpdate = false; mesh.matrix.copy(to); mesh.userData.paired = true; root.add(mesh);
      if (isPlain) throwsShade(far(mesh, 'auto', { starts: thin * .95 }), false); else far(mesh, 'none', { gone: thin / .8, thin, rounder: 8 });     // as all that src/leave.ts ends: the cook puts them into blocks together, and a block has one such number
    }
  }
  return out;
}
