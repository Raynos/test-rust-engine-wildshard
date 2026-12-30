// Posts under roofs and masts, kept from afar. From half a kilometre on the cook keeps only parts of the zone's own shape that are two pixels wide there,
// .6 m, and phones, which show the land with a tenth of its detail or less, are at that step from 17 m on. So a roof of planks hung in the air over the
// posts it had lost. A shape that is told where it ends keeps every piece until then. So the posts end too, but only where the whole zone is a speck.
import { BufferGeometry, Color, Matrix4, Mesh, Vector3, type InstancedMesh, type Object3D } from 'three';
import { far, type SurfaceMaterial } from '@engine2/sdk';
import { chosen, picked, piecesOf, type Taken } from './leave.ts';

/** m: by which they are gone, and where they start to go. */
const GONE = 1600;
/** m: a post is this tall at least, and so thick. What is thinner is no pixel wide from 100 m on a phone, what is thicker the cook keeps by itself. */
const TALL = 2, THICK = [.1, .6] as const;
/** A plain bar has 12 triangles, one with a foot and a head 36. Trunks and turned pillars have more, and are left to the cook. */
const MOST = 40;
/** Of a mesh with more copies than this the posts stay where they are: they would be stored that many times. */
const COPIES = 60;
/** m: the squares in which they are gathered. All of them are held at any time, so a few full pages are better than many small ones. The cook joins what ends alike in cubes of this size. */
const SQUARE = 128;
const OF = new Set(['wood', 'stone', 'metal']);

/** Takes them out of what stands still and hangs them on `root` in blocks. Before `gatherSmall`, which takes the rest apart. */
export function keepPosts(root: Object3D): { posts: number; triangles: number; blocks: number } {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert(), blocks = new Map<string, { material: SurfaceMaterial; list: Taken[] }>(), list: Mesh[] = [], out = { posts: 0, triangles: 0, blocks: 0 };
  const walk = (o: Object3D): void => { if (!o.visible || o.userData.moves) return; if ((o as Mesh).isMesh) list.push(o as Mesh); o.children.forEach(walk); };
  walk(root);
  const known = new Map<BufferGeometry, ReturnType<typeof piecesOf>>(), at = new Matrix4(), lo = new Vector3(), hi = new Vector3(), v = new Vector3();
  for (const mesh of list) {
    const material = mesh.material as SurfaceMaterial, name = material.shader?.module.name, g = mesh.geometry, many = (mesh as InstancedMesh).isInstancedMesh ? mesh as InstancedMesh : null;
    if (!name || !OF.has(name) || !g.index || mesh.userData.close || mesh.userData.paired || mesh.name === 'roots' || (many?.count ?? 1) > COPIES) continue;
    const world = new Matrix4().multiplyMatrices(home, mesh.matrixWorld), places = Array.from({ length: many?.count ?? 1 }, (_, i) => { if (!many) return world; many.getMatrixAt(i, at); return new Matrix4().multiplyMatrices(world, at); });
    const all = known.get(g) ?? piecesOf(g); known.set(g, all);
    const ix = g.index.array, p = g.attributes.position;
    const post = (tris: number[], size: number, width: number, to: Matrix4): boolean => {
      const grown = to.getMaxScaleOnAxis(); if (tris.length > MOST || size * grown < TALL) return false;
      lo.set(Infinity, Infinity, Infinity); hi.set(-Infinity, -Infinity, -Infinity); for (const t of tris) for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, ix[t * 3 + k]!).applyMatrix4(to); lo.min(v); hi.max(v); }
      // Four sides of a square bar are four times its side wide, and `width` is that over pi.
      const tall = hi.y - lo.y, side = width * grown * Math.PI / 4; hi.sub(lo); return tall >= TALL && side >= THICK[0] && side < THICK[1] && Math.max(hi.x, hi.z) < Math.max(.7, tall * .12);
    };
    // One shape for all copies: a piece is a post in every place, or in none.
    const mine = all.filter((q) => places.every((to) => post(q.tris, q.size, q.width, to))); if (!mine.length) continue;
    places.forEach((to, i) => {
      const tint = many?.instanceColor ? new Color().fromArray(many.instanceColor.array, i * 3) : null;
      for (const q of mine) {
        const c = q.middle.clone().applyMatrix4(to), key = `${material.uuid} ${Math.floor(c.x / SQUARE)} ${Math.floor(c.z / SQUARE)}`, b = blocks.get(key) ?? { material, list: [] }; blocks.set(key, b);
        b.list.push({ geometry: g, tris: q.tris, to, tint }); out.posts++; out.triangles += q.tris.length;
      }
    });
    const taken = new Set(mine), left = all.filter((q) => !taken.has(q)).flatMap((q) => q.tris);
    if (left.length) mesh.geometry = chosen(g, left); else mesh.removeFromParent();
  }
  for (const { material, list: from } of blocks.values()) {
    const g = picked(from), mesh = new Mesh(g, material); g.computeBoundingBox(); const c = g.boundingBox!.getCenter(new Vector3());
    g.translate(-c.x, -c.y, -c.z); mesh.name = 'posts'; mesh.position.copy(c); root.add(mesh); mesh.updateMatrixWorld(true);
    far(mesh, 'none', { gone: GONE, thin: GONE * .8, rounder: 8 }); out.blocks++;
  }
  return out;
}
