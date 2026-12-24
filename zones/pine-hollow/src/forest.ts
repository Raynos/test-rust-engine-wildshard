// The trees: the room's own models and places, as copies whose crowns thin on to a few big sprays far away.
import { BufferAttribute, BufferGeometry, Group, Matrix4, Mesh, Object3D, MeshBasicMaterial, type InstancedMesh, type Material, type MeshStandardMaterial, type Texture } from 'three';
import { far, kind as sort, leaves, solid, throwsShade, type Zone } from '@engine2/sdk';
import { barkMaterial, birchMaterial, boughMaterial } from '../shaders/tree.ts';
import { askedOf, tex, texPair, pending } from './cuts/gfx.ts';
import { boughs as cut, SPRAY, tips } from './fronds.ts';
import { Forest } from './room/world/forest.ts';
import { clearingAt, groundHeight, MANA, pathDistance, riverDistance, Species, type TreeInst } from './room/world/layout.ts';
import type { TreeModel } from './room/world/treegen.ts';

/** Trees whose trunk stands this near the edge or past it are left out: the room's ground runs on to 330 m. */
const EDGE = 247;
/** A spruce or birch under this height is a sapling, seen from the ground between big trunks: over half of the sprays do, without the hidden limbs. */
const SAPLING = 12, SAPLING_SHARE = 0.55;

/** Metres from a road's edge to the middle of a giant: its foot spreads this far. */
const FLARE = 8;

/** How far a tree that stands on a road may move to a place beside it, and how near trees may then stand to each other, trunk to trunk. */
const STEP_ASIDE = 30, APART = 2.6;

/** Boughs are kept off a road up to this height above a tree's foot: riders pass under the rest. */
const HEAD = 5;

/** How far a tree's wood and boughs, near and plain, reach from its middle below each hundredth of its height, both as shares of that height. */
function reaches(height: number, parts: BufferGeometry[]): number[] {
  const far = new Array<number>(101).fill(0);
  for (const g of parts) { const p = g.getAttribute('position'); for (let i = 0; i < p.count; i++) { const at = Math.min(100, Math.max(0, Math.ceil(p.getY(i) / height * 100))); far[at] = Math.max(far[at], Math.hypot(p.getX(i), p.getZ(i)) / height); } }
  for (let i = 1; i <= 100; i++) far[i] = Math.max(far[i], far[i - 1]);
  return far;
}

/** The nearest place beside the roads where a tree may stand by the room's own rules, or null. */
function aside(t: TreeInst, others: TreeInst[], free: (x: number, z: number) => boolean): TreeInst | null {
  for (let far = 1; far <= STEP_ASIDE; far++) for (let k = 0; k < 24; k++) {
    const a = t.rot + (k / 24) * Math.PI * 2, x = t.x + Math.cos(a) * far, z = t.z + Math.sin(a) * far;
    if (Math.abs(x) >= EDGE || Math.abs(z) >= EDGE || !free(x, z) || pathDistance(x, z) < 1.6 || riverDistance(x, z) < 1.8 || clearingAt(x, z) > 0.25 || Math.hypot(x - MANA.x, z - MANA.z) < MANA.rootR + 5) continue;
    if (Math.hypot(groundHeight(x + 1.5, z) - groundHeight(x - 1.5, z), groundHeight(x, z + 1.5) - groundHeight(x, z - 1.5)) / 3 > 1.15) continue;
    if (others.some((o) => Math.hypot(o.x - x, o.z - z) < (o.sp === Species.Giant ? o.r + 2.5 : APART))) continue;
    return { ...t, x, z, y: t.y + groundHeight(x, z) - groundHeight(t.x, t.z) };
  }
  return null;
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

/**
 * Keeps an even share of a crown's sprays and makes each bigger: by itself, so much that it covers as much as before.
 * `sink` metres lower, it can stand inside that crown: two sprays in one plane would flicker.
 */
export function thin(g: BufferGeometry, share: number, each: number, grow = Math.sqrt(1 / share), sink = 0): BufferGeometry {
  const out = leaves(g.clone(), { each, last: 1 }), all = out.index!.count / 3 / each, keep = Math.round(all * share), idx = out.index!, p = out.getAttribute('position');
  const used = new Map<number, number>(), index: number[] = [], places: number[][] = [];
  for (let l = 0; l < keep; l++) {
    const mine = [...new Set(Array.from({ length: each * 3 }, (_, i) => idx.getX(l * each * 3 + i)))], mid = [0, 1, 2].map((k) => mine.reduce((s, i) => s + p.getComponent(i, k), 0) / mine.length);
    for (const i of mine) { used.set(i, places.length); places.push([i, ...mid.map((c, k) => c + (p.getComponent(i, k) - c) * grow - (k === 1 ? sink : 0))]); }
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

/**
 * The room draws its full trees only to 30 m. From there it has a plainer build with a third of the leaf area, whose trunk and
 * gaps show. So here too: the full crown and trunk leave early, and the room's own plain build stands inside them from `SHOWN` on.
 * That is within the 40 m where the engine always runs a zone's shaders. Past their reach it draws baked points, which no
 * shader can hide: whatever a shader hides there has to look right while the fuller build still stands.
 */
const FULL = { thin: 45, gone: 95 }, SHOWN = 35;
/** A spruce's plain build has 866 triangles. From here on a share of its own sprays, a little bigger, stands alone. */
const MIDDLE = { thin: 150, gone: 330 }, SPRUCE_SHARE = 0.2, SPRUCE_GROW = 1.5;
/** A giant's full crown leaves here, and the middle one, some of its own sprays, by 1 km. The last one stays: a few triangles along the same sprays (src/fronds.ts), since the cook keeps wide sprays whole for kilometres. */
const GIANT = { thin: 175, gone: 500 }, GIANT_MIDDLE = { thin: 600, gone: 1000 }, GIANT_LAST = 230, LAST_SPRAYS = 60;
const YOUNG = { thin: 250, gone: 600 }, LIMBS = { thin: 300, gone: 800 };
/** A crown in two builds. The plain one is there all the time, inside the full one, but its shader hides it up close. */
function crowns(near: BufferGeometry, middle: BufferGeometry, reach: number, material: Material, late: Material, each = 4): Mesh[] {
  const full = new Mesh(leaves(outline(near, reach), { each, last: 8 }), material), rest = new Mesh(leaves(outline(middle, reach), { each, last: 6 }), late);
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

/** A giant's trunk by itself, and its limbs, each a loose tube: inside the crown nobody misses them far away. */
const split = new Map<BufferGeometry, { trunk: BufferGeometry; limbs: BufferGeometry }>();
function apart(g: BufferGeometry): { trunk: BufferGeometry; limbs: BufferGeometry } {
  if (split.has(g)) return split.get(g)!;
  const p = g.getAttribute('position'), idx = g.index!.array, top = Int32Array.from({ length: p.count }, (_, i) => i), same = new Map<string, number>(), size = new Map<number, number>();
  const root = (i: number): number => { while (top[i] !== i) i = top[i] = top[top[i]]; return i; }, join = (a: number, b: number): void => { a = root(a); b = root(b); top[Math.max(a, b)] = Math.min(a, b); };
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1000)).join(' '), j = same.get(k); if (j === undefined) same.set(k, i); else join(i, j); }
  for (let t = 0; t < idx.length; t += 3) { join(idx[t], idx[t + 1]); join(idx[t], idx[t + 2]); }
  for (let t = 0; t < idx.length; t += 3) { const k = root(idx[t]); size.set(k, (size.get(k) ?? 0) + 1); }
  const body = [...size].sort((a, b) => b[1] - a[1])[0][0], some = (main: boolean): BufferGeometry => {
    const out = new BufferGeometry(), used = new Map<number, number>(), list: number[] = [];
    for (let t = 0; t < idx.length; t += 3) if ((root(idx[t]) === body) === main) for (let k = 0; k < 3; k++) { const i = idx[t + k]; if (!used.has(i)) used.set(i, used.size); list.push(used.get(i)!); }
    for (const [name, a] of Object.entries(g.attributes)) { const n = a.itemSize, v = new Float32Array(used.size * n); for (const [i, j] of used) for (let k = 0; k < n; k++) v[j * n + k] = a.getComponent(i, k); out.setAttribute(name, new BufferAttribute(v, n)); }
    out.setIndex(list); out.name = main ? 'giant wood' : 'giant limbs'; return out;
  };
  const made = { trunk: some(true), limbs: some(false) }; split.set(g, made); return made;
}

/** Plants the forest and says how many triangles there were and are. */
export async function forest(zone: Zone, clear: (x: number, z: number, more?: number) => boolean = () => false, lift: (x: number, z: number, r: number) => number = () => 0, built: (x: number, z: number) => boolean = () => false): Promise<{ trees: number; left: number; before: number; after: number }> {
  const made = new Forest(false) as unknown as Made;
  await Promise.all(pending);
  const boughs = tex('tex/boughs.webp', true, false), pine = texPair('bark_pine'), fir = texPair('bark_fir'), old = texPair('bark_old');
  await Promise.all(pending);
  const bark = [barkMaterial('bark pine', pine.map, pine.nra, 27), barkMaterial('bark fir', fir.map, fir.nra, 30), birchMaterial((made.kinds[4].lodMesh[0][0].material as MeshStandardMaterial).map as Texture)], leaf = [27, 30, 15].map((h) => boughMaterial(boughs, h)), late = [27, 30, 15].map((h) => boughMaterial(boughs, h, SHOWN));
  const wide = made.kinds.map(({ model: [near, plain] }, k) => reaches(near.height, [near.bark, near.leaf, plain.leaf, ...(k >> 1 === Species.Spruce ? [thin(plain.leaf, SPRUCE_SHARE, 4, SPRUCE_GROW, 0.04)] : [])])), room = (t: TreeInst): number => (t.sp === Species.Giant ? FLARE : Math.max(1 + t.r * 1.3, 0.3 + t.s * wide[t.sp * 2 + (t.variant % 2)][Math.min(100, Math.ceil(HEAD / t.s * 100))]));
  const within = made.all.filter((t) => Math.abs(t.x) < EDGE && Math.abs(t.z) < EDGE), inside = within.filter((t) => !clear(t.x, t.z, room(t))), onRoad = within.filter((t) => t.sp !== Species.Giant && clear(t.x, t.z, room(t)));
  // The roads here are five times as wide as the room's. A tree that stood on one stands beside it, or the forest would thin out just where people ride.
  let moved = 0; for (const t of onRoad) { const next = aside(t, inside, (x, z) => !clear(x, z, room(t)) && !built(x, z)); if (next) { inside.push(next); moved++; } }
  console.log(`${moved} of ${onRoad.length} trees on the roads moved beside them`);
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
      const whole = new Mesh(wood, bark[sp]); one.add(small ? far(whole, 'none', YOUNG) : whole);
      if (!small) {
        const plain = stem(kind.model[1].bark, near.height); plain.name = `${name} middle wood`; far(whole, 'none', FULL); one.add(throwsShade(new Mesh(plain, bark[sp]), false));
      }
      const spruce = sp === Species.Spruce, plainer = small && !spruce ? thin(kind.model[1].leaf, SAPLING_SHARE, 4) : kind.model[1].leaf.clone(), few = thin(kind.model[1].leaf, SPRUCE_SHARE, 4, SPRUCE_GROW, 0.04);
      plainer.name = `${name}${small ? ' sapling' : ''} middle`; few.name = `${name}${small ? ' sapling' : ''} far`;
      const [full, rest] = crowns(crown, small && spruce ? few : plainer, 1.15, leaf[sp], late[sp]);
      one.add(full, small ? far(rest, 'none', YOUNG) : spruce ? far(rest, 'none', MIDDLE) : rest);
      if (!small && spruce) one.add(crowns(crown, few, 1.15, leaf[sp], late[sp])[1]);
      const place = (at: Pick<Object3D, 'position' | 'rotation' | 'scale'>, i: number): void => { const t = list[i]; at.position.set(t.x, t.y + lift(t.x, t.z, t.r * 1.8), t.z); at.rotation.y = t.rot; at.scale.setScalar(t.s / near.height); };
      zone.scatter(`${name}${small ? ' saplings' : ''}`, one, list.length, place, { kind: 'tree' });
      told.left += list.length; told.after += list.length * (count(wood) + count(crown));
    }
  });
  // The giants, each with three crowns one inside the other: the room's near one, a share of its sprays, and the last few.
  const giantBark = barkMaterial('bark old', old.map, old.nra, 165), giantLeaf = boughMaterial(boughs, 165), giantLate = boughMaterial(boughs, 165, SHOWN), giantFar = boughMaterial(boughs, 165, GIANT_LAST), done = new Map<BufferGeometry, Mesh[]>();
  const group = new Group(); group.name = 'giants';
  for (const o of [...made.group.children] as (Mesh & InstancedMesh)[]) {
    const key = askedOf(o.material as Material)?.key ?? '', crown = key.startsWith('leaf165');
    if (made.kinds.some((k) => k.lodMesh.flat().includes(o)) || !(crown || key === 'barkbark_old165')) continue;
    const n = o.isInstancedMesh ? o.count : 1;
    if (key.endsWith('far')) continue;
    told.before += n * count(o.geometry); told.after += n * count(o.geometry); if (!crown) told.left += n;
    if (crown && !done.has(o.geometry)) { o.geometry.name = `giant ${done.size} boughs`; const whole = cut(o.geometry), middle = cut(o.geometry, true, 0.06), last = new Mesh(leaves(outline(tips(o.geometry, LAST_SPRAYS, 0.12), 1.23), { islands: true }), giantFar); middle.name = `giant ${done.size} middle`; last.name = `giant ${done.size} far`; done.set(o.geometry, [...crowns(whole, middle, 1.23, giantLeaf, giantLate, SPRAY), last]); }
    const parts = crown ? done.get(o.geometry)! : [];
    o.material = crown ? giantLeaf : giantBark; o.geometry.name ||= 'giant wood'; o.userData = {}; o.name = crown ? 'giant boughs' : 'giant wood';
    if (o.isInstancedMesh) { const e = o.instanceMatrix.array; let left = 0; for (let i = 0; i < n; i++) if (!clear(e[i * 16 + 12], e[i * 16 + 14], FLARE)) e.copyWithin(left++ * 16, i * 16, i * 16 + 16); o.count = left; for (let i = 0; i < left; i++) e[i * 16 + 13] += lift(e[i * 16 + 12], e[i * 16 + 14], 7); } else if (clear(o.position.x, o.position.z, FLARE)) continue; else o.position.y += lift(o.position.x, o.position.z, 7);
    if (!crown) solid(o, { surface: 'wood' });
    if (!crown) { const { trunk, limbs } = apart(o.geometry), rest = o.clone(); o.geometry = trunk; rest.geometry = limbs; rest.name = 'giant limbs'; group.add(o, solid(far(rest, 'none', LIMBS), { surface: 'wood' })); continue; }
    for (const part of parts) { const copy = o.clone(); copy.geometry = part.geometry; copy.material = part.material; copy.name = part.name; if (part !== parts[0]) throwsShade(copy, false); group.add(part === parts[2] ? copy : far(copy, 'none', part === parts[0] ? GIANT : GIANT_MIDDLE)); }
  }
  zone.add(sort(group, 'tree'));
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
