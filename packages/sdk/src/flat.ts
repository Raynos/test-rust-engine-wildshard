// A shape whose faces are all flat is stored with one point for each corner, and the engine makes its edges sharp. One rounded face among
// them, and every corner is stored once for each face that meets there. So the flat faces of a mesh and its rounded ones are kept apart.
import { BufferAttribute, Vector3, type BufferGeometry, type Material, type Mesh, type Object3D } from 'three';
import { marksOf, type Marks } from './author.ts';
import { foliageOf } from './foliage.ts';
import { leavesOf } from './leaves.ts';
import { panelsOf } from './panels.ts';

/** What the cook asks of a flat face: its normals within 1.8 degrees of the face's own, as a cosine (crates/cook/src/scene.rs). */
const FLAT = .9995;
/** A split makes one more thing to draw, so it has to save this share of the stored corners. Land with some level faces in it stays whole. */
const WORTH = .15;
export interface FlatReport { /** Meshes that had both kinds. */ meshes: number; /** Triangles in them, and how many of those are flat. */ triangles: number; flat: number }

/**
 * Sorts the triangles of each mesh that stands once into flat ones and rounded ones, as two groups with the same material. Nothing else changes: no
 * point moves, and no normal does. A shape stays whole where that would save less than 15% of its corners. Call it on finished scenery. Copies stay as they are, since two shapes for each would cost more than they save.
 * So does what leaves, moves or is a plant: the cook makes a thing of its own of each, and two halves would get simpler each in its own way and part.
 */
export function splitFlat(root: Object3D): FlatReport {
  const report: FlatReport = { meshes: 0, triangles: 0, flat: 0 }, done = new Map<BufferGeometry, boolean>();
  const visit = (o: Object3D, above: Marks): void => {
    const marks = { ...above, ...marksOf(o) }, mesh = o as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean };
    if (marks.motion || marks.kind === 'plant' || marks.far === 'none') return;
    for (const c of o.children) visit(c, marks);
    if (!mesh.isMesh || mesh.isInstancedMesh || mesh.isSkinnedMesh || Array.isArray(mesh.material)) return;
    let split = done.get(mesh.geometry); if (split === undefined) done.set(mesh.geometry, (split = sort(mesh.geometry, report)));
    if (split) mesh.material = [mesh.material as Material, mesh.material as Material];
  };
  visit(root, {});
  return report;
}

function sort(g: BufferGeometry, report: FlatReport): boolean {
  const P = g.getAttribute('position'), N = g.getAttribute('normal'), I = g.index?.array;
  if (!P || !N || !I || g.groups.length || leavesOf(g) || foliageOf(g) || panelsOf(g) || g.drawRange.start !== 0 || g.drawRange.count < I.length) return false;
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), flat: number[] = [], round: number[] = [];
  for (let t = 0; t < I.length; t += 3) {
    const at = [I[t], I[t + 1], I[t + 2]]; a.fromBufferAttribute(P, at[0]); b.fromBufferAttribute(P, at[1]).sub(a); c.fromBufferAttribute(P, at[2]).sub(a); n.crossVectors(b, c).normalize();
    (at.every((i) => n.dot(a.fromBufferAttribute(N, i)) > FLAT * a.length()) ? flat : round).push(...at);
  }
  if (!flat.length || !round.length) return false;
  // Corners stored now, one for each place and way it looks, and afterwards, when the flat faces need only the place.
  const key = (i: number, way: boolean): string => `${P.getX(i)} ${P.getY(i)} ${P.getZ(i)}` + (way ? ` ${N.getX(i).toFixed(3)} ${N.getY(i).toFixed(3)} ${N.getZ(i).toFixed(3)}` : ''), many = (list: ArrayLike<number>, way: boolean): number => { const seen = new Set<string>(); for (let k = 0; k < list.length; k++) seen.add(key(list[k], way)); return seen.size; };
  if (many(flat, false) + many(round, true) > many(I, true) * (1 - WORTH)) return false;
  report.meshes++; report.triangles += I.length / 3; report.flat += flat.length / 3;
  g.setIndex(new BufferAttribute(Uint32Array.from([...flat, ...round]), 1)); g.addGroup(0, flat.length, 0); g.addGroup(flat.length, round.length, 1);
  return true;
}
