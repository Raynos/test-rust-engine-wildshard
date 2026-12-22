// The trees: the room's own models and places, as copies whose crowns thin on to a few big sprays far away.
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, type InstancedMesh, type Material, type MeshStandardMaterial, type Texture } from 'three';
import { leaves, solid, type Zone } from '@engine2/sdk';
import { barkMaterial, birchMaterial, boughMaterial } from '../shaders/tree.ts';
import { askedOf, tex, texPair, pending } from './cuts/gfx.ts';
import { Forest } from './room/world/forest.ts';
import { Species, type TreeInst } from './room/world/layout.ts';
import type { TreeModel } from './room/world/treegen.ts';

/** Trees whose trunk stands this near the edge or past it are left out: the room's ground runs on to 330 m. */
const EDGE = 247;
/** A spruce or birch under this height is a sapling, seen from the ground between big trunks: over half of the sprays do, without the hidden limbs. */
const SAPLING = 12, SAPLING_SHARE = 0.55;

/** Metres from a road's edge to the middle of a giant: its foot spreads this far. */
const FLARE = 8;

/** Boughs are kept off a road up to this height above a tree's foot: riders pass under the rest. */
const HEAD = 4;

/** How far a tree's wood and boughs reach from its middle below each hundredth of its height, both as shares of that height. */
function reaches(m: TreeModel): number[] {
  const far = new Array<number>(101).fill(0);
  for (const g of [m.bark, m.leaf]) { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const at = Math.min(100, Math.max(0, Math.ceil(p.getY(i) / m.height * 100))); far[at] = Math.max(far[at], Math.hypot(p.getX(i), p.getZ(i)) / m.height); } }
  for (let i = 1; i <= 100; i++) far[i] = Math.max(far[i], far[i - 1]);
  return far;
}

/** Bake the solid shape. Save the move back to the original cutout in the
 * three unused wind channels, in the radial, vertical and tangential axes.
 * They turn and scale with the tree, including giants with a different girth. */
function outline(g: BufferGeometry, limit: number): BufferGeometry {
  const b = g.clone(), p = b.getAttribute('position'), end = b.getAttribute('outline'), wind = b.getAttribute('aWind');
  const open = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const dx = x - end.getX(i), dy = y - end.getY(i), dz = z - end.getZ(i);
    const k = limit / Math.max(limit, Math.hypot(dx, dy, dz));
    const a = x - k * dx, h = y - k * dy, c = z - k * dz, r = a * a + c * c;
    open[i * 4] = wind.getX(i);
    if (r < 0.01 || Math.abs(h) < 0.1) continue;
    p.setXYZ(i, a, h, c);
    open[i * 4 + 1] = k * (a * dx + c * dz) / r;
    open[i * 4 + 2] = k * dy / h;
    open[i * 4 + 3] = k * (a * dz - c * dx) / r;
  }
  b.setAttribute('aWind', new BufferAttribute(open, 4));
  b.deleteAttribute('outline');
  return b;
}

/** Keeps an even share of a crown's sprays and makes each bigger, so it covers as much. */
export function thin(g: BufferGeometry, share: number, each: number): BufferGeometry {
  const out = leaves(g.clone(), { each, last: 1 }), all = out.index!.count / 3 / each, keep = Math.round(all * share), idx = out.index!, p = out.getAttribute('position'), grow = Math.sqrt(1 / share);
  const used = new Map<number, number>(), index: number[] = [], places: number[][] = [];
  for (let l = 0; l < keep; l++) {
    const mine = [...new Set(Array.from({ length: each * 3 }, (_, i) => idx.getX(l * each * 3 + i)))], mid = [0, 1, 2].map((k) => mine.reduce((s, i) => s + p.getComponent(i, k), 0) / mine.length);
    for (const i of mine) { used.set(i, places.length); places.push([i, ...mid.map((c, k) => c + (p.getComponent(i, k) - c) * grow)]); }
    for (let i = 0; i < each * 3; i++) index.push(used.get(idx.getX(l * each * 3 + i))!);
  }
  const small = g.clone();
  for (const name of Object.keys(g.attributes)) {
    const a = g.getAttribute(name), n = a.itemSize;
    small.setAttribute(name, new BufferAttribute(Float32Array.from({ length: places.length * n }, (_, q) => {
      const place = places[Math.floor(q / n)], axis = q % n;
      if (name === 'position') return place[1 + axis];
      const value = a.getComponent(place[0], axis);
      if (name === 'outline') return place[1 + axis] + grow * (value - p.getComponent(place[0], axis));
      return value;
    }), n));
  }
  small.setIndex(index);
  return small;
}

interface Made { kinds: { model: TreeModel[]; lodMesh: InstancedMesh[][] }[]; group: Group; all: TreeInst[] }
const count = (g: BufferGeometry): number => g.index!.count / 3;

/** Plants the forest and says how many triangles there were and are. */
export async function forest(zone: Zone, clear: (x: number, z: number, more?: number) => boolean = () => false, lift: (x: number, z: number, r: number) => number = () => 0): Promise<{ trees: number; left: number; before: number; after: number }> {
  const made = new Forest(false) as unknown as Made;
  await Promise.all(pending);
  const boughs = tex('tex/boughs.webp', true, false), pine = texPair('bark_pine'), fir = texPair('bark_fir'), old = texPair('bark_old');
  await Promise.all(pending);
  const bark = [barkMaterial('bark pine', pine.map, pine.nra, 27), barkMaterial('bark fir', fir.map, fir.nra, 30), birchMaterial((made.kinds[4].lodMesh[0][0].material as MeshStandardMaterial).map as Texture)], leaf = [27, 30, 15].map((h) => boughMaterial(boughs, h));
  const wide = made.kinds.map((k) => reaches(k.model[0])), room = (t: TreeInst): number => (t.sp === Species.Giant ? FLARE : Math.max(1 + t.r * 1.3, 0.3 + t.s * wide[t.sp * 2 + (t.variant % 2)][Math.min(100, Math.ceil(HEAD / t.s * 100))]));
  const inside = made.all.filter((t) => Math.abs(t.x) < EDGE && Math.abs(t.z) < EDGE && !clear(t.x, t.z, room(t)));
  const told = { trees: made.all.length, left: 0, before: 0, after: 0 };
  made.kinds.forEach((kind, k) => {
    const sp = k >> 1, name = `${['pine', 'spruce', 'birch'][sp]} ${k & 1}`, is = (t: TreeInst): boolean => t.sp === sp && t.variant % 2 === (k & 1), near = kind.model[0];
    told.before += made.all.filter(is).length * (count(near.bark) + count(near.leaf));
    const young = (t: TreeInst): boolean => sp !== Species.Pine && t.s < SAPLING;
    for (const small of [false, true]) {
      const list = inside.filter((t) => is(t) && young(t) === small);
      if (!list.length) continue;
      const wood = small ? kind.model[1].bark : near.bark, crown = small ? thin(near.leaf, SAPLING_SHARE, 4) : near.leaf, one = new Group();
      wood.name = `${name}${small ? ' sapling' : ''} wood`; crown.name = `${name}${small ? ' sapling' : ''} boughs`;
      one.add(new Mesh(wood, bark[sp]), new Mesh(leaves(outline(crown, 1.15), { each: 4, last: 8 }), leaf[sp]));
      zone.scatter(`${name}${small ? ' saplings' : ''}`, one, list.length, (at, i) => { const t = list[i]; at.position.set(t.x, t.y + lift(t.x, t.z, t.r * 1.8), t.z); at.rotation.y = t.rot; at.scale.setScalar(t.s / near.height); }, { kind: 'tree' });
      told.left += list.length; told.after += list.length * (count(wood) + count(crown));
    }
  });
  // The giants: their near crowns only, since a pack thins crowns by itself.
  const giantBark = barkMaterial('bark old', old.map, old.nra, 165), giantLeaf = boughMaterial(boughs, 165), done = new Map<BufferGeometry, BufferGeometry>();
  const group = new Group(); group.name = 'giants';
  for (const o of [...made.group.children] as (Mesh & InstancedMesh)[]) {
    const key = askedOf(o.material as Material)?.key ?? '', crown = key.startsWith('leaf165');
    if (made.kinds.some((k) => k.lodMesh.flat().includes(o)) || !(crown || key === 'barkbark_old165')) continue;
    const n = o.isInstancedMesh ? o.count : 1;
    if (key.endsWith('far')) continue;
    told.before += n * count(o.geometry); told.after += n * count(o.geometry); if (!crown) told.left += n;
    if (crown && !done.has(o.geometry)) { o.geometry.name = `giant ${done.size} boughs`; done.set(o.geometry, leaves(outline(o.geometry, 1.23), { each: 4, last: 24 })); }
    if (crown) o.geometry = done.get(o.geometry)!;
    o.material = crown ? giantLeaf : giantBark; o.geometry.name ||= 'giant wood'; o.userData = {}; o.name = crown ? 'giant boughs' : 'giant wood';
    if (o.isInstancedMesh) { const e = o.instanceMatrix.array; let left = 0; for (let i = 0; i < n; i++) if (!clear(e[i * 16 + 12], e[i * 16 + 14], FLARE)) e.copyWithin(left++ * 16, i * 16, i * 16 + 16); o.count = left; for (let i = 0; i < left; i++) e[i * 16 + 13] += lift(e[i * 16 + 12], e[i * 16 + 14], 7); } else if (clear(o.position.x, o.position.z, FLARE)) continue; else o.position.y += lift(o.position.x, o.position.z, 7);
    if (!crown) solid(o, { surface: 'wood' });
    group.add(o);
  }
  zone.add(group);
  // What a body meets is the trunk, by the room's own rule: a post. One mesh of them all, which nothing draws.
  const posts: number[] = [], index: number[] = [];
  for (const t of inside) {
    if (t.sp === Species.Giant || t.r < 0.1) continue;
    const r = Math.max(0.14, t.r * 0.85), y = t.y + lift(t.x, t.z, t.r * 1.8), at = posts.length / 3;
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, x = t.x + Math.cos(a) * r, z = t.z + Math.sin(a) * r, j = (i + 1) % 6; posts.push(x, y, z, x, y + t.s * 0.84, z); index.push(at + i * 2, at + i * 2 + 1, at + j * 2, at + j * 2, at + i * 2 + 1, at + j * 2 + 1); }
  }
  const trunks = new BufferGeometry(); trunks.name = 'trunks to bump into'; trunks.setAttribute('position', new BufferAttribute(new Float32Array(posts), 3)); trunks.setIndex(index); trunks.computeVertexNormals();
  const wall = solid(new Mesh(trunks, new MeshBasicMaterial()), { surface: 'wood' }); wall.name = trunks.name; wall.visible = false; zone.add(wall);
  return told;
}
