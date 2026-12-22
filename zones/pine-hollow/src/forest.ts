// The trees: the room's own models and places, as copies whose crowns thin on to a few big sprays far away.
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshBasicMaterial, type InstancedMesh, type Material, type MeshStandardMaterial, type Texture } from 'three';
import { far, leaves, solid, throwsShade, type Zone } from '@engine2/sdk';
import { barkMaterial, birchMaterial, boughMaterial } from '../shaders/tree.ts';
import { askedOf, tex, texPair, pending } from './cuts/gfx.ts';
import { Forest } from './room/world/forest.ts';
import { Species, type TreeInst } from './room/world/layout.ts';
import { CELL, type TreeModel } from './room/world/treegen.ts';
import { boughRings, wideSprays } from './middle.ts';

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

/** Keeps an even share of a crown's sprays and makes each bigger: by itself, so much that it covers as much as before. */
export function thin(g: BufferGeometry, share: number, each: number, grow = Math.sqrt(1 / share)): BufferGeometry {
  const out = leaves(g.clone(), { each, last: 1 }), all = out.index!.count / 3 / each, keep = Math.round(all * share), idx = out.index!, p = out.getAttribute('position');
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

/** Where a tree's full crown and trunk leave, one copy after another, and from where its stand-in shows: a little before that. */
const FULL = { thin: 120, gone: 340 }, SHOWN = 105;
/** A tall spruce has one more stand-in after that. */
const MIDDLE = { thin: 330, gone: 490 }, FAR_SHOWN = 300;
/** The same for a giant's full crown and for its middle one. */
const GIANT = { thin: 175, gone: 500 }, GIANT_SHOWN = 155, GIANT_MIDDLE = { thin: 600, gone: 1500 }, GIANT_FAR_SHOWN = 800;
/** The share of a giant's sprays that its middle crown keeps, and how much bigger they get: less than would cover the same, or the gaps between its whorls close. Then the same for its far one. */
const GIANT_SHARE = 0.4, GIANT_GROW = 1.3, GIANT_FAR_SHARE = 0.13, GIANT_FAR_GROW = 2;

/**
 * A crown in two builds. The full one leaves between 120 and 340 m. The middle one is there all the time, inside the full
 * one, but its shader hides it up close. Without this a pine keeps every spray up to 800 m, since its sprays are wide.
 */
function crowns(near: BufferGeometry, middle: BufferGeometry, reach: number, material: Material, late: Material, boughs = false): Mesh[] {
  const full = new Mesh(leaves(outline(near, reach), { each: 4, last: 8 }), material), rest = new Mesh(leaves(outline(middle, reach), boughs ? { islands: true } : { each: 4, last: 6 }), late);
  full.name = near.name; rest.name = middle.name;
  return [far(full, 'none', FULL), throwsShade(rest, false)];
}

/**
 * A tree's plain trunk, the room's own, for when the full one with all its limbs has left. It stands inside that one, a little
 * slimmer. With one trunk and one crown left, the cook can make a far tree a single shape.
 */
function stem(plain: BufferGeometry, tall: number): BufferGeometry {
  const g = plain.clone(), p = g.getAttribute('position'), n = g.getAttribute('normal');
  for (let i = 0; i < p.count; i++) { const slim = 0.03 * Math.min(1, Math.max(0, 2 - 2 * p.getY(i) / tall)); p.setXYZ(i, p.getX(i) - n.getX(i) * slim, p.getY(i), p.getZ(i) - n.getZ(i) * slim); }
  return g;
}

interface Made { kinds: { model: TreeModel[]; lodMesh: InstancedMesh[][] }[]; group: Group; all: TreeInst[] }
const count = (g: BufferGeometry): number => g.index!.count / 3;

/** Plants the forest and says how many triangles there were and are. */
export async function forest(zone: Zone, clear: (x: number, z: number, more?: number) => boolean = () => false, lift: (x: number, z: number, r: number) => number = () => 0): Promise<{ trees: number; left: number; before: number; after: number }> {
  const made = new Forest(false) as unknown as Made;
  await Promise.all(pending);
  const boughs = tex('tex/boughs.webp', true, false), pine = texPair('bark_pine'), fir = texPair('bark_fir'), old = texPair('bark_old');
  await Promise.all(pending);
  const bark = [barkMaterial('bark pine', pine.map, pine.nra, 27), barkMaterial('bark fir', fir.map, fir.nra, 30), birchMaterial((made.kinds[4].lodMesh[0][0].material as MeshStandardMaterial).map as Texture)], leaf = [27, 30, 15].map((h) => boughMaterial(boughs, h)), last = boughMaterial(boughs, 30, FAR_SHOWN), late = [27, 30, 15].map((h) => boughMaterial(boughs, h, SHOWN));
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
      const whole = new Mesh(wood, bark[sp]); one.add(whole);
      if (!small) {
        const plain = stem(kind.model[1].bark, near.height); plain.name = `${name} middle wood`; far(whole, 'none', FULL); one.add(throwsShade(new Mesh(plain, bark[sp]), false));
      }
      if (sp === Species.Spruce) {
        const rings = boughRings(near.leaf, CELL.spruce), sprays = wideSprays(near.leaf, CELL.spruce); rings.name = `${name}${small ? ' sapling' : ''} far`; sprays.name = `${name} middle`;
        if (small) one.add(...crowns(crown, rings, 1.15, leaf[sp], late[sp], true));
        else { const [full, middle] = crowns(crown, sprays, 1.15, leaf[sp], late[sp], true); one.add(full, far(middle, 'none', MIDDLE), crowns(crown, rings, 1.15, leaf[sp], last, true)[1]); }
      } else {
        const middle = kind.model[1].leaf.clone();
        middle.name = `${name}${small ? ' sapling' : ''} middle`; one.add(...crowns(crown, middle, 1.15, leaf[sp], late[sp]));
      }
      zone.scatter(`${name}${small ? ' saplings' : ''}`, one, list.length, (at, i) => { const t = list[i]; at.position.set(t.x, t.y + lift(t.x, t.z, t.r * 1.8), t.z); at.rotation.y = t.rot; at.scale.setScalar(t.s / near.height); }, { kind: 'tree' });
      told.left += list.length; told.after += list.length * (count(wood) + count(crown));
    }
  });
  // The giants, each with three crowns one inside the other: the room's near one, and two with fewer, bigger sprays that take over in turn.
  const giantBark = barkMaterial('bark old', old.map, old.nra, 165), giantLeaf = boughMaterial(boughs, 165), giantLate = boughMaterial(boughs, 165, GIANT_SHOWN), giantFar = boughMaterial(boughs, 165, GIANT_FAR_SHOWN), done = new Map<BufferGeometry, Mesh[]>();
  const group = new Group(); group.name = 'giants';
  for (const o of [...made.group.children] as (Mesh & InstancedMesh)[]) {
    const key = askedOf(o.material as Material)?.key ?? '', crown = key.startsWith('leaf165');
    if (made.kinds.some((k) => k.lodMesh.flat().includes(o)) || !(crown || key === 'barkbark_old165')) continue;
    const n = o.isInstancedMesh ? o.count : 1;
    if (key.endsWith('far')) continue;
    told.before += n * count(o.geometry); told.after += n * count(o.geometry); if (!crown) told.left += n;
    if (crown && !done.has(o.geometry)) { o.geometry.name = `giant ${done.size} boughs`; const middle = thin(o.geometry, GIANT_SHARE, 4, GIANT_GROW), last = thin(o.geometry, GIANT_FAR_SHARE, 4, GIANT_FAR_GROW); middle.name = `giant ${done.size} middle`; last.name = `giant ${done.size} far`; done.set(o.geometry, [...crowns(o.geometry, middle, 1.23, giantLeaf, giantLate), crowns(o.geometry, last, 1.23, giantLeaf, giantFar)[1]]); }
    const parts = crown ? done.get(o.geometry)! : [];
    o.material = crown ? giantLeaf : giantBark; o.geometry.name ||= 'giant wood'; o.userData = {}; o.name = crown ? 'giant boughs' : 'giant wood';
    if (o.isInstancedMesh) { const e = o.instanceMatrix.array; let left = 0; for (let i = 0; i < n; i++) if (!clear(e[i * 16 + 12], e[i * 16 + 14], FLARE)) e.copyWithin(left++ * 16, i * 16, i * 16 + 16); o.count = left; for (let i = 0; i < left; i++) e[i * 16 + 13] += lift(e[i * 16 + 12], e[i * 16 + 14], 7); } else if (clear(o.position.x, o.position.z, FLARE)) continue; else o.position.y += lift(o.position.x, o.position.z, 7);
    if (!crown) solid(o, { surface: 'wood' });
    if (!crown) { group.add(o); continue; }
    for (const part of parts) { const copy = o.clone(); copy.geometry = part.geometry; copy.material = part.material; copy.name = part.name; if (part !== parts[0]) throwsShade(copy, false); group.add(part === parts[2] ? copy : far(copy, 'none', part === parts[0] ? GIANT : GIANT_MIDDLE)); }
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
