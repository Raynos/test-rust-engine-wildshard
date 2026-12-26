// The houses and all that stands about them. What repeats (sheaves, hives, vegetables, animals) is stored once and copied.
import { BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, Vector3, type Material } from 'three';
import { castsShadow, far, solid, throwsShade, type Zone } from '@engine2/sdk';
import { FIELDS, PLACES, WORN, fromField } from '../trailer/ground.js';
import { house } from '../trailer/house.js';
import { Mesher, hex, tint } from '../trailer/mesh.js';
import { barrel, basket, cart, crop, gardens, hay, hen, hive, rails, sheep, signpost, stook, washing, wattle, well } from '../trailer/props.js';
import { rng } from '../trailer/rng.js';
import { HOUSES, windmill } from '../trailer/village.js';
import { noise2 } from '../trailer/rng.js';
import { eavesMaterial, matterMaterial, plantMaterial, thatchMaterial } from '../shaders/index.ts';
import { hayPicture, strawPicture, wrapped } from './straw.ts';
import { height } from './land.ts';
import { smoke } from './smoke.ts';
import { swing } from './trees.ts';
import { eaveShade, type Eave } from './eaves.ts';
import { standLight, underClouds } from './shade.ts';

/** Straw is paler than in the trailer's list: its colours were first fitted without the clouds' shade. Measured on four roofs and two haystacks. */
const STRAW_LIT = 1.38, OF_STRAW = new Set(['straw', 'thatch', 'straws', 'wisps']);
const NAMES = ['wall', 'stone', 'wood', 'straw', 'thatch', 'straws', 'wisps', 'glass', 'cloth', 'leafy'] as const;
type Kit = Record<(typeof NAMES)[number], any> & { eaves: Eave[]; turn(x: number, y: number, z: number, ry: number, fn: () => void): void };
export type Clear = (x: number, z: number) => boolean;

/** Loose straws stand up to 0.66 m off a roof, as in the trailer. From afar that is a ring of specks, so there they sink into the roof. */
const STRAWS = { thin: 40, gone: 60 };
/** The stalks of a heap go in shares, one after the other, each sinking into the heap on its own stretch of the way. The round heap below them stays. */
const HEAP = shares(12, 18, 40), LOAD = shares(10, 22, 44);
type Leave = [thin: number, gone: number];
/** Nearly all of a stalk is under the skin a metre or two after it starts to sink. So with few shares each went in a burst: many small ones start at even distances. */
function shares(n: number, from: number, to: number): Leave[] { return Array.from({ length: n }, (_, i) => { const thin = from + ((to - from) * i) / (n - 1); return [thin, Math.max(35, thin * 1.4)]; }); }
/** How many dice the trailer's own houses throw. Ours throw fewer, and what stands at a door comes after them: at 9 of 13 it fell on the wrong side. */
const THROWS = [273055, 166877, 294414, 171303, 175144, 155298, 178608, 159170, 174899, 158752, 251586, 171253, 155356];
/** And how many before each flower box of a house. */
const BOXES = [[649, 885, 1121], [648], [683, 919, 1155], [595, 837, 1097], [652, 888, 1124, 1384], [591], [625, 861, 1097], [591, 851], [619, 855, 1091], [584], [608, 844, 1080], [620, 856, 1116], [584, 844]];
const thrown = (of: string, times: number): any => { const r = rng(of) as any; for (let k = 0; k < times; k++) r(); return r; };
/** Metres from a heap's skin to the core that throws its shadow. */
const CORE = 0.15;

function kit(): Kit {
  const m = Object.fromEntries(NAMES.map((n) => [n, new Mesher()])) as unknown as Kit;
  m.eaves = [];
  m.turn = (x, y, z, ry, fn) => { const q = new Matrix4().makeRotationY(ry).setPosition(x, y, z); for (const n of NAMES) m[n].push(q); fn(); for (const n of NAMES) m[n].pop(); };
  return m;
}

/** Feet wear the grass away round the well. Call it before anything asks for the maps. */
export function worn(): void { WORN.push([9.6, 8.4, 8, 6.6, 1.9] as never); }

export function village(zone: Zone, clear: Clear): void {
  const r = rng('village') as any;
  const mats: Record<string, Material> = {
    wall: matterMaterial('plaster'), eavesWall: eavesMaterial('plaster'), eavesWood: eavesMaterial('wood'), eavesGlass: eavesMaterial('glass'), stone: matterMaterial('stone'), wood: matterMaterial('wood'), straw: matterMaterial('straw'), thatch: thatchMaterial(strawPicture(512)), hay: thatchMaterial(hayPicture(256), 'hay'),
    // Wisps are loose straw too, but they don't leave with distance.
    // 'grass' in the name: the cook makes nothing solid of what grows. Without it every straw on a roof is something to stand on.
    straws: plantMaterial('loose straw grass', { through: 0.12, rough: 0.75, sway: 0 }), cloth: plantMaterial('washing', { through: 0.45, rough: 0.9, sway: 0.62 }), leafy: plantMaterial('vegetables', { through: 0.4, rough: 0.6, sway: 0.3 }),
    glass: new MeshStandardMaterial({ name: 'glass', vertexColors: true, roughness: 0.12, metalness: 0.1 }),
  };
  mats.wisps = mats.straws;
  const plain = matterMaterial('plain');
  /** Shapes from each mesher, one mesh for each material. */
  const shapes = (name: string, fn: (m: Kit) => void): Group => {
    const m = kit(), g = new Group(); g.name = name; fn(m);
    for (const n of NAMES) if (m[n].i.length) {
      const geometry = m[n].geometry({ normals: n === 'straw' || n === 'thatch' ? 'smooth' : 'keep' }) as BufferGeometry;
      if (n === 'cloth' || n === 'leafy') swing(geometry, (_x, _y, _z, extra) => extra * extra); else if (n === 'straws' || n === 'wisps') swing(geometry, () => 0); else geometry.deleteAttribute('extra');
      geometry.name = `${name} ${n}`;
      if (OF_STRAW.has(n)) { const c = geometry.getAttribute('color'); for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * STRAW_LIT, c.getY(i) * STRAW_LIT, c.getZ(i) * STRAW_LIT); }
      const shaded = m.eaves.length > 0 && (n === 'wall' || n === 'wood' || n === 'glass'); if (shaded) eaveShade(geometry, m.eaves);
      const mesh = new Mesh(geometry, mats[shaded ? (n === 'wall' ? 'eavesWall' : n === 'wood' ? 'eavesWood' : 'eavesGlass') : n]); mesh.name = geometry.name;
      // What hangs from an eave is thinner than a pixel of the shadow picture, which made blots of it. The wall's shader draws its shade.
      if (m.eaves.length && (n === 'straws' || n === 'wisps')) castsShadow(mesh, false);
      if (n === 'wall' || n === 'stone' || n === 'wood') solid(mesh, { surface: n === 'wood' ? 'wood' : 'stone' });
      // The cook asks for light at a wall's points only, and a beam or a foot stone before one would darken a foot of wall. The roof goes on throwing its shade.
      if (name.startsWith('house') && (n === 'stone' || n === 'wood')) throwsShade(mesh, false);
      g.add(mesh);
    }
    return g;
  };
  const lit = (g: Group): Group => { for (const o of g.children as Mesh[]) underClouds(o.geometry); return g; };
  const plot = (name: string, fn: (m: Kit) => void): void => { zone.scene.add(lit(shapes(name, fn))); };
  /** Something with a straw roof. How far away the straws are counts from their origin, which is the zone's middle: it moves into the roof's. */
  const roofed = (name: string, fn: (m: Kit) => void): void => {
    const g = lit(shapes(name, fn)), straws = g.children.find((c) => c.name === `${name} straws`) as Mesh | undefined;
    if (zone.travel && straws) { straws.geometry.computeBoundingBox(); const c = straws.geometry.boundingBox!.getCenter(straws.position); straws.geometry.translate(-c.x, -c.y, -c.z); far(straws, 'none', STRAWS); }
    zone.scene.add(g);
  };
  /** Deals the loose stalks of a heap out to as many meshes as there are stretches: one to the first, one to the second, and so on. A stalk is one triangle with three corners of its own. */
  const heaped = (g: Group, stretches: Leave[]): Group => {
    const straws = g.children.find((c) => c.name === `${g.name} straws`) as Mesh; if (!zone.travel) return g;
    // Seen from its back, a stalk asks for its sun a little way inside the heap, and its foot turned black. So the skin throws no shadow: a core a hand's breadth or two inside it does, down to the same foot, and the stalks throw none.
    const skin = g.children.find((c) => c.name === `${g.name} straw`) as Mesh, inner = (skin.geometry = wrapped(skin.geometry), skin.material = mats.hay, skin.geometry.clone()), box = (inner.computeBoundingBox(), inner.boundingBox!), mid = box.getCenter(new Vector3()), size = box.getSize(new Vector3()), foot = box.min.y;     // the box moves along with the shape
    inner.translate(-mid.x, -foot, -mid.z).scale(1 - 2 * CORE / size.x, 1 - CORE / size.y, 1 - 2 * CORE / size.z).translate(mid.x, foot, mid.z); inner.name = `${g.name} core`;
    const core = new Mesh(inner, skin.material); core.name = inner.name; castsShadow(skin, false); g.add(core);
    const all = straws.geometry, index = all.index!; g.remove(straws);
    stretches.forEach(([thin, gone], share) => {
      const rows: number[] = []; for (let k = share * 3; k < index.count; k += stretches.length * 3) rows.push(index.getX(k), index.getX(k + 1), index.getX(k + 2));
      const some = new BufferGeometry(); some.name = `${all.name} ${share}`;
      for (const [name, a] of Object.entries(all.attributes) as [string, BufferAttribute][]) { const n = a.itemSize, to = new (a.array.constructor as Float32ArrayConstructor)(rows.length * n); rows.forEach((r, i) => { for (let c = 0; c < n; c++) to[i * n + c] = a.array[r * n + c]; }); some.setAttribute(name, new BufferAttribute(to, n, a.normalized)); }
      some.setIndex(rows.map((_, i) => i)); some.computeBoundingBox();
      const mesh = new Mesh(some, straws.material), c = some.boundingBox!.getCenter(mesh.position); some.translate(-c.x, -c.y, -c.z); mesh.name = some.name; g.add(castsShadow(far(mesh, 'none', { thin, gone }), false));     // it sinks into the heap's middle, not into the ground
    });
    return g;
  };
  const stand = (name: string, x: number, z: number, ry: number, fn: (m: Kit) => void): void => { if (!clear(x, z)) plot(name, (m) => m.turn(x, height(x, z), z, ry, () => fn(m))); };
  const copies = (name: string, thing: Object3D, places: { x: number; z: number; turn: number; size?: number; lift?: number }[], of?: 'plant'): void => {
    const list = places.filter((p) => !clear(p.x, p.z));
    if (list.length) zone.scatter(name, thing, list.length, (at, i) => { const p = list[i]; at.position.set(p.x, height(p.x, p.z) + (p.lift ?? 0), p.z); at.rotation.y = p.turn; at.scale.setScalar(p.size ?? 1); const [r, g, b] = standLight(p.x, p.z); at.tint.setRGB(r, g, b); }, of ? { kind: of } : {});
  };

  const mouths: [number, number, number][] = [];
  (HOUSES as unknown as { at: [number, number]; to: [number, number]; d: number; door?: number }[]).forEach((o, i) => roofed(`house ${i}`, (m) => {
    const [x, z] = o.at, own = rng('house' + i) as any, hr = thrown('house' + i, THROWS[i]); let box = 0;
    const turn = Math.atan2(o.to[0] - x, o.to[1] - z);
    m.turn(x, height(x, z), z, turn, () => {
      const [cx, cy, cz] = house(m, own, { ...o, bloom: () => thrown('house' + i, BOXES[i][box++]) }) as unknown as [number, number, number], s = Math.sin(turn), c = Math.cos(turn);
      if (i % 5 !== 3) mouths.push([x + cx * c + cz * s, height(x, z) + cy, z - cx * s + cz * c]);     // one house in five has no fire
      const dx = (o.door ?? 0) + (hr() < 0.5 ? 1.5 : -1.6), dz = o.d / 2 + 0.55;
      if (hr() < 0.75) barrel(m, hr, dx, dz, hr.range(0.8, 1));
      if (hr() < 0.8) basket(m, hr, dx + 0.75, 0, dz + 0.1, 1, [0xb5281a, 0xd9a03a, 0x7a9a3a]);
      if (hr() < 0.6) basket(m, hr, dx + 1.2, 0, dz - 0.1, 0.8, [0xc9b27a, 0xb08a5a]);
      const bx = -(o.door ?? 0) * 0.6 + (dx > 0 ? -2.2 : 2.2);
      for (const s of [-0.6, 0.6]) m.wood.box(bx + s, 0.2, dz, 0.06, 0.22, 0.16, tint(hex(0x85705a), 0.8));
      m.wood.box(bx, 0.45, dz, 0.85, 0.035, 0.2, hex(0x85705a), { wobble: 0.01 });
    });
  }));

  smoke(zone, mouths);
  // On the wide roads of the version one rides through, what stands in the way moves just outside instead of going. Dice of their own, so that nothing after them moves.
  const aside = (x: number, z: number, X: number, Z: number): [number, number] => (clear(x, z) ? [X, Z] : [x, z]);
  stand('well', ...aside(9.6, 8.4, 9.8, 9), 0.5, (m) => well(m, zone.travel ? rng('well') : r));
  stand('signpost', ...aside(-6.4, -6.2, -8.75, -8.95), 0, (m) => signpost(m, zone.travel ? rng('signpost') : r));
  const [cx, cz] = aside(13, -7.4, 13, -9.2);
  copies('cart', heaped(shapes('cart', (m) => cart(m, r)), LOAD), [{ x: -27, z: 33, turn: 2.3 }, { x: cx, z: cz, turn: -0.25 }]);
  copies('hive', shapes('hive', (m) => hive(m, r)), [[-45, 30], [-46.2, 31.2], [-47.6, 31.8], [52, -78], [53.4, -78.6]].map(([x, z]) => ({ x, z, turn: 2.2 })));
  copies('haystack', heaped(shapes('haystack', (m) => hay(m, r, 0, 0, 0, 2.1, 2.6, 2.1, 5000)), HEAP), [{ x: -51, z: 55, turn: 0.3 }, { x: 48, z: -34, turn: 1.4, size: 1.1 }, { x: -66, z: -24, turn: 2.7 }]);
  const meadow = (FIELDS as any[]).find((f) => f.kind === 'hay'), sheaves: { x: number; z: number; turn: number }[] = [];
  for (let u = -24; u <= 24; u += 8) for (let v = -18; v <= 18; v += 7) { const [x, z] = fromField(meadow, u + r.range(-1, 1), v + r.range(-1, 1)); sheaves.push({ x, z, turn: r() * 6 }); }
  copies('sheaves', shapes('sheaves', (m) => stook(m, r)), sheaves);
  plot('washing', (m) => { for (const [a, b] of [[[-27.5, 44], [-20.5, 46.5]], [[-45, 4.5], [-49, 11]], [[26, 33], [33, 35]], [[-25.5, -22], [-28.5, -29]], [[26, -22], [26, -28]]]) washing(m, r, a as [number, number], b as [number, number]); });

  plot('fences', (m) => {
    const F = FIELDS as any[], A = (u: number, v: number) => fromField(F[1], u, v), corner = (f: any, s: number) => [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([u, v]) => fromField(f, u * (f.half[0] + s), v * (f.half[1] + s)));
    for (const line of [[A(-16, 4), A(-16.2, -18.2)], [A(-16.2, -18.2), A(16, -18.2)], [[-30, zone.travel ? 6 : 5], [-30.5, 12], [-33, 19]], zone.travel ? [[-15, 43], [-4.5, 43.4]] : [[-15, 43], [-3, 43.5], [-1.5, 36]], [[13, 22], [24, 24], [29, 17]], [[10, -22], [10, -28]], [[-44, 35], [-46, 47]]]) wattle(m, r, line);
    for (const line of [[[-112, 100], [-104, 88], [-112, 72]], corner(F[4], 1), corner(F[7], 1.2).slice(1, 4), [[44, -6.5], [100, -13]], [[-62, 5], [-104, 12]], [[9, 62], [10, 100]], [[58, 20], [120, 18], [126, 46], [88, 52]], [[-24, -62], [-25, -110], [-48, -112]]]) rails(m, r, line);
  });

  // Vegetables: two shapes of each kind, and a place and a tint for every plant.
  const beds: Record<string, [number, number, number][]> = {};
  gardens({ put: (is: string, x: number, y: number, z: number) => void (beds[is] ??= []).push([x, y, z]) }, rng('gardens'));
  for (const [is, all] of Object.entries(beds)) for (const half of [0, 1]) {
    const m = new Mesher() as any, list = all.filter(([x, , z], i) => i % 2 === half && !clear(x, z)), dice = rng(`${is}${half}`) as any;
    crop(m, dice, is, 0, 0, 0);
    const geometry = swing(m.geometry(), (_x, y, _z, extra) => extra * extra * Math.min(1, y * 2)); geometry.name = `${is} ${half}`;
    zone.scatter(geometry.name, new Mesh(geometry, mats.leafy), list.length, (at, i) => {
      const [x, , z] = list[i], light = dice.range(0.55, 0.8), [r, g, b] = standLight(x, z);
      at.position.set(x, height(x, z) + 0.03, z); at.rotation.y = dice() * 6.28; at.scale.setScalar(dice.range(0.85, 1.2)); at.tint.setRGB(light * r, light * g, light * 0.95 * b);
    }, { kind: 'plant' });
  }

  // Hens and sheep stand still: two poses of a sheep, four colours of hen.
  const beast = (name: string, g: BufferGeometry, places: { x: number; z: number; turn: number; size: number }[]): void => { g.deleteAttribute('extra'); g.name = name; copies(name, new Mesh(g, plain), places); };
  const flock = (groups: number[][], squash: number, lo: number, hi: number, shapesOf: BufferGeometry[], name: string): void => {
    const by: { x: number; z: number; turn: number; size: number }[][] = shapesOf.map(() => []);
    for (const [cx, cz, n, w] of groups) for (let i = 0; i < n; i++) by[Math.floor(r() * shapesOf.length)].push({ x: cx + r.range(-w, w), z: cz + r.range(-w, w) * squash, turn: r() * 6.28, size: r.range(lo, hi) });
    shapesOf.forEach((g, i) => by[i].length && beast(`${name} ${i}`, g, by[i]));
  };
  flock([[-31, 29, 6, 2.2], [10.5, -6, 4, 2.2], [-23, -8, 4, 2.2], [24, 6, 5, 2.2], [-9, 29.5, 4, 2.2]], 1, 0.9, 1.15, [0xb8763a, 0xeae0cc, 0x5a3a2a, 0xc98a4a].map((c, i) => hen(rng('hen' + i), hex(c))), 'hen');
  flock([[104, 34, 22, 15], [-118, 84, 9, 8], [-42, -84, 13, 13]], 0.8, 0.85, 1.1, [sheep(rng('ewe'), true), sheep(rng('ram'), false)], 'sheep');

  // The windmill on its knoll; its sails turn once in eleven seconds.
  let sails: any;
  roofed('windmill', (m) => { sails = windmill(m, r); });
  sails.geometry.deleteAttribute('extra'); sails.geometry.name = 'sails';
  const hub = new Group(), wheel = new Mesh(sails.geometry as BufferGeometry, new MeshStandardMaterial({ name: 'sails', vertexColors: true, roughness: 0.85 }));
  hub.position.copy(sails.at); hub.rotation.y = sails.facing; hub.add(wheel); zone.scene.add(hub);
  zone.mover('sails', wheel, { seconds: (2 * Math.PI) / 0.55, spin: { axis: [0, 0, -1], turns: 1 } });
}

/** The stone table on the green, its seats, and the nine stones asleep on it. */
export function table(zone: Zone): void {
  const r = rng('table') as any, stone = matterMaterial('stone'), grey = hex(0xa39b8c), [x, z] = PLACES.table, y = height(x, z), m = new Mesher() as any, N = 40, R = 5, p: number[] = [], c: number[] = [], ix: number[] = [];
  for (let i = 0; i <= R + 3; i++) for (let k = 0; k < N; k++) {
    const a = (k / N) * Math.PI * 2, over = Math.max(0, i - R) / 3, u = Math.min(1, i / R), e = 0.95 * (1 + 0.035 * noise2(Math.cos(a) * 2.3, Math.sin(a) * 2.3) + 0.022 * noise2(Math.cos(a) * 9, Math.sin(a) * 9)), d = e * u * (1 - 0.05 * over), h = 0.78 - (over ? 0.012 + 0.175 * over : 0);
    p.push(Math.cos(a) * d, h, Math.sin(a) * d); c.push(...tint(grey as [number, number, number], over ? 0.86 - 0.2 * over : 1.04));
    if (i) { const b = i * N + k, n = i * N + ((k + 1) % N); if (i > 1) ix.push(b - N, n - N, n); ix.push(b - N, n, b); }
  }
  const slab = new BufferGeometry(); slab.name = 'table';
  slab.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); slab.setAttribute('color', new BufferAttribute(new Float32Array(c), 3)); slab.setIndex(ix); slab.computeVertexNormals();
  underClouds(slab, x, z);
  const top = new Mesh(slab, stone); top.name = 'table'; top.position.set(x, y, z);
  m.place(x, y, z, 0.35, () => {
    for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.4; m.stone(Math.cos(a) * 0.5, 0.24, Math.sin(a) * 0.5, 0.26, 0.42, 0.22, tint(grey, 0.85), { seed: k + 2, detail: 2, sharp: 0.9 }); }
    for (const a of [0.5, 1.35, 2.2, 3.1, 5.95]) m.stone(Math.cos(a) * 1.75, 0.16, Math.sin(a) * 1.75, 0.34, 0.34, 0.3, tint(grey, r.range(0.8, 1.05)), { seed: a * 9, detail: 2, sharp: 0.8 });
  });
  m.stone(-15, height(-15, 12.2) + 0.17, 12.17, 0.34, 0.31, 0.27, tint(grey, 0.9), { seed: 41, detail: 2, sharp: 0.8 });
  for (let i = 0; i < 26; i++) { const a = r() * 6.28, d = r.range(1.5, 3.9), fx = x + Math.cos(a) * d, fz = z + Math.sin(a) * d; m.stone(fx, height(fx, fz), fz, r.range(0.25, 0.45), 0.06, r.range(0.25, 0.42), tint(grey, r.range(0.75, 1)), { seed: i, detail: 1, sharp: 0.8 }); }
  const seats = m.geometry() as BufferGeometry; seats.deleteAttribute('extra'); seats.name = 'seats'; underClouds(seats);
  const round = new Mesh(seats, stone); round.name = 'seats';
  zone.add(solid(top, { surface: 'stone' }), solid(round, { surface: 'stone' }));
  // A map of the land in nine worn slabs, each with a little of its own light.
  const stones: [number, number, number, number[]][] = [[0, -1, 0x7f8376, [0.42, 1, 0.2]], [-1, -1, 0x7c7f84, [0.1, 0.42, 1]], [-1, 0, 0xa5937a, [1, 0.74, 0.2]], [-1, 1, 0x8f7466, [1, 0.1, 0.045]], [0, 1, 0x8d868f, [0.72, 0.4, 1]], [1, 1, 0x758285, [0.06, 1, 0.78]], [1, 0, 0x94958b, [0.86, 0.93, 1]], [1, -1, 0x85836a, [1, 0.43, 0.07]], [0, 0, 0x9e9584, [1, 0.86, 0.58]]];
  for (const [i, j, rock, light] of stones) {
    const s = new Mesher() as any; s.box(0, 0.013, 0, 0.071, 0.013, 0.071, [1, 1, 1], { bevel: 0.006 });
    const g = s.geometry() as BufferGeometry; g.deleteAttribute('extra'); g.deleteAttribute('color'); g.name = 'table stone';
    const mesh = new Mesh(g, new MeshStandardMaterial({ name: `stone ${i} ${j}`, color: rock, roughness: 0.78, emissive: new Color(light[0], light[1], light[2]), emissiveIntensity: 0.06 }));
    mesh.position.set(-15 + i * 0.16, y + 0.777, 12.92 + j * 0.16); mesh.name = 'table stone'; zone.add(mesh);
  }
}
