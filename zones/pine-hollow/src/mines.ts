// Brakkenhold: the dwarves' halls, market, forge, foundry and deep mines under the hollow, and the caves between them. All of it is the
// room's own building code; ways.ts opens it to the surface. It is a space of its own: no sun, no sky, only lamps.
import { Box3, BufferAttribute, Color, Group, Mesh, BufferGeometry, ClampToEdgeWrapping, DataTexture, LinearFilter, type Material, type Object3D, MeshStandardMaterial, type ShaderMaterial, type Texture } from 'three';
import { exact, far, solid, throwsShade, type SurfaceMaterial, type Zone } from '@engine2/sdk';
import { behindMaterial, caveMaterial, crystalMaterial, lamplitMaterial, moltenMaterial, webMaterial } from '../shaders/mines.ts';
import { grade } from '../shaders/sky.ts';
import { convert, halved } from './convert.ts';
import { askedOf, pending, texPair } from './cuts/gfx.ts';
import { Physics } from './cuts/solids.ts';
import { flames, type Fire } from './flames.ts';
import { slim } from './slim.ts';
import { split } from './split.ts';
import { lampsOf, underLand } from './lamps.ts';
import { meshesIn } from './town.ts';
import { neighbours } from './ends.ts';
import { MAW, SHAFT } from './ways.ts';
import { Kit, type Lamp } from './room/world/kit.ts';
import { marketLight } from './room/world/marketlight.ts';
import { Y_MKT } from './room/world/mineplan.ts';
import { CART_PATH, DEEP_LIFT_PATH, buildMines } from './room/world/mines.ts';

/** Nothing down here shows from far: the longest view, across the foundry, is about 90 m, or 99 along the great hall. */
const ROCK = { gone: 170, thin: 136 }, FINE = [{ wide: 0.13, gone: 120, thin: 80 }, { wide: Infinity, gone: 170, thin: 120 }];
/** A phone in Low draws 390 rows and loads up to a fifth of the metres given, 34 of 170: at the end of the great hall and of the stair behind it stood night sky.
 *  So the six pieces of rock along that one line are gone at 520 m only. Once a page's store is small even that is too little for the far wall: from the other end, 90 m off, it was
 *  missing again (29 December). No number cures that, for a list is asked for by the metres to its ball: rooms.txt gives it a ball that holds the hall, so whoever stands in there has it. */
const NAVE = { gone: 520, thin: 400 }, inNave = ({ min, max }: Box3): boolean => min.x > 98 && max.x < 125 && min.y > -38 && max.y < -11 && min.z > -142 && max.z < -5;
/** What hangs before the hall's far wall: the rods and rings of its last lights, four small pieces. They load as far as the wall behind them. */
const atItsEnd = ({ min, max }: Box3): boolean => min.x > 110 && max.x < 125 && max.y > -32 && max.y < -11 && min.z > -60 && max.z < -5;
/** The shade its stalls throw on the market's floor, ten texels a metre. */
function marketShade(made: Object3D): Texture {
  const t = marketLight(made.getObjectByName('mines:market')!, Y_MKT), { data, width, height } = t.image as { data: Uint8Array; width: number; height: number }, all = new Uint8Array(width * height * 4);
  data.forEach((v, i) => all.fill(v, i * 4, i * 4 + 3).fill(255, i * 4 + 3, i * 4 + 4));
  const one = new DataTexture(all, width, height); one.name = 'market shade'; one.flipY = false; one.minFilter = one.magFilter = LinearFilter; one.wrapS = one.wrapT = ClampToEdgeWrapping; one.needsUpdate = true; return exact(one);
}
const light = (r: number, g: number, b: number): Color => new Color(r, g, b);

export async function mines(zone: Zone): Promise<{ rock: number; props: number; pieces: number }> {
  // Its top lies under the lowest open land (-3.6): whoever stands inside the box takes the light of the mines.
  const under = zone.space('mines', { box: [-240, -240, -240, 240, -4, 240], exposure: 1.45, glow: 0.12, grade: grade(0.94) });
  under.sun(null); under.sky({ zenith: '#000000', horizon: '#000000', ground: '#000000' });
  // The room gives its hunter a lantern to carry. Nobody has one here, so the dark is lighter: the shape of every hall can be read.
  under.ambient(light(0.36, 0.44, 0.58), light(0.26, 0.19, 0.12), 1.5);
  under.fog({ colour: light(0.018, 0.026, 0.038), density: 0.006 });

  // Its lamps are baked into the stone, and the room lights the five nearest once more as real ones: they make the pools on the floors and the shine under them. Here the strong ones are.
  const fires: Fire[] = [], lamps: Lamp[] = [], made = await buildMines(new Physics() as never, { add: (l: Lamp[], f: Fire[] = []) => { lamps.push(...l); fires.push(...f); } } as never); await Promise.all(pending);
  // The great forge burns: its fires, coals and lamps are at their full heat.
  (made.getObjectByName('forgeGlow')!.userData as { heat(t: number): void }).heat(1);
  const all = meshesIn(made), rocks = all.filter((m) => m.name.startsWith('mines:chunk:')), rest = all.filter((m) => !rocks.includes(m) && !(m.material as ShaderMaterial).isShaderMaterial);
  const count = (list: Mesh[]): number => list.reduce((n, m) => n + (m.geometry.index?.count ?? m.geometry.getAttribute('position').count) / 3, 0), told = { rock: count(rocks), props: count(rest) };
  const group = new Group(); group.name = 'brakkenhold';
  const pair = (n: string): { map: Texture; nra: Texture } => texPair(n), [r, b, f, p] = ['rock_cave', 'stone_blocks', 'stone_floor', 'pebbles'].map(pair); await Promise.all(pending);
  const stone = caveMaterial({ rockA: r.map, rockN: r.nra, blockA: b.map, blockN: b.nra, flagA: f.map, flagN: f.nra, pebbleA: p.map, pebbleN: p.nra, market: marketShade(made) }) as unknown as Material;
  let left = 0;
  for (const m of rocks) { const g = rockShape(m.geometry); if (g) { slim(g, 0.09, { normal: 0.05, color: 0.2, aCave: 0.08 }); left += g.index!.count / 3; const one = new Mesh(g, stone); one.name = m.name; const from = inNave(g.boundingBox!) ? NAVE : ROCK, at = g.boundingBox!.getCenter(one.position); g.translate(-at.x, -at.y, -at.z); group.add(far(one, 'none', from)); } }
  furnish(rest); group.add(...split(rest, { cell: 56, fine: FINE, name: 'mines' }).map((m) => (atItsEnd(new Box3().setFromObject(m)) ? far(m, 'none', NAVE) : m)));
  // Small neighbourhoods, each a list of its own. After the cook each list's ball is made to hold every place from which one sees it (tools/sees.ts, rooms.txt).
  neighbours(group, /^mines/, 40);
  under.add(solid(group, { surface: 'stone' }));
  under.add(throwsShade(far(new Mesh(shell(), behindMaterial() as unknown as Material), 'none', { gone: 480, thin: 370 }), false));
  lampsOf(under as never, lamps, { join: 6, least: 40, reach: underLand, ball: 8 }); flames(under as never, fires, 120);
  await rides(under as never);
  return { rock: left, props: told.props, pieces: group.children.length };
}

/** A box round all halls, 2 m over the highest vault, open where the shaft and Maw go through its lid. The engine draws the sky of the
 *  land wherever nothing stands, so without this one sees daylight in the hair cracks between two chunks and where far rock has left. */
function shell(): BufferGeometry {
  const X = 200, LOW = -232, LID = -14, N = 16, pos: number[] = [], index: number[] = [];
  const quad = (...q: [number, number, number][]): void => { const n = pos.length / 3; pos.push(...q.flat()); index.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  quad([-X, LOW, -X], [X, LOW, -X], [X, LOW, X], [-X, LOW, X]);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]].map((c, i, all) => [c, all[(i + 1) % 4]])) quad([a[0] * X, LOW, a[1] * X], [b[0] * X, LOW, b[1] * X], [b[0] * X, LID, b[1] * X], [a[0] * X, LID, a[1] * X]);
  // The lid: a square ring round each hole, and strips for the rest.
  const holes = [{ ...MAW, r: 11 }, { x: SHAFT.x, z: SHAFT.z, r: 12 }].sort((a, b) => a.x - b.x); let from = -X;
  const flat = (x0: number, z0: number, x1: number, z1: number): void => quad([x0, LID, z0], [x1, LID, z0], [x1, LID, z1], [x0, LID, z1]);
  for (const { x, z, r } of holes) {
    flat(from, -X, x - r, X); flat(x - r, -X, x + r, z - r); flat(x - r, z + r, x + r, X); from = x + r;
    const at = (i: number, wide: number): [number, number, number] => { const a = (i / N) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), k = wide ? 1 / Math.max(Math.abs(c), Math.abs(s)) : 1 / Math.cos(Math.PI / N) * 0.92; return [x + c * k * r, LID, z + s * k * r]; };
    for (let i = 0; i < N; i++) quad(at(i, 0), at(i, 1), at(i + 1, 1), at(i + 1, 0));
  }
  flat(from, -X, X, X);
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setIndex(index); g.computeVertexNormals(); g.name = 'behind the rock'; return g;
}

/** The room's numbers for each point of the rock, in the places our shader reads: which stone it is, the light on it, and its shade. */
export function rockShape(g: BufferGeometry): BufferGeometry | null {
  if (!g.index?.count) return null;
  const kind = g.getAttribute('aCave'), lit = g.getAttribute('aCvLit'), n = kind.count, colour = new Float32Array(n * 4), extra = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { const k = Math.min(3, Math.round(kind.getX(i))); if (k) colour[i * 4 + k - 1] = 1; colour[i * 4 + 3] = 1; extra.set([lit.getX(i), lit.getY(i), lit.getZ(i), kind.getY(i)], i * 4); }
  for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
  g.setAttribute('color', new BufferAttribute(colour, 4)); g.setAttribute('aCave', new BufferAttribute(extra, 4)); g.computeBoundingBox(); return g;
}

const done = new Map<Material, Material | SurfaceMaterial>();
/** Down here a thing shows only by the lamps baked on it, so even rope and cloth need a shader that reads them. */
function furnish(meshes: Mesh[]): void {
  const ours = (m: MeshStandardMaterial): Material | SurfaceMaterial | null => {
    const key = askedOf(m)?.key ?? '';
    if (m.name === 'mines:crystal') return crystalMaterial();
    if (m.name === 'mines:web') return webMaterial(m.map!);
    if (m.customProgramCacheKey?.() === 'kit-molten3') return moltenMaterial();
    // The tarn is still, black and smooth, with nothing of its own on it. (It keeps the room's plain material.)
    if (m.name === 'mines:water') return Object.assign(new MeshStandardMaterial({ color: m.color, roughness: m.roughness, metalness: m.metalness }), { name: 'tarn water' });
    if (!m.isMeshStandardMaterial || askedOf(m)?.nra) return null;
    return lamplitMaterial({ name: `lamplit ${key || m.color.getHexString()}`, map: key.startsWith('kitcloth') ? halved(m.map!) : m.map ?? texPair('stone_blocks').map, pictured: !!m.map, tint: m.color, shine: m.emissive, repeat: m.map ? [m.map.repeat.x, m.map.repeat.y] : [1, 1], rough: m.roughness, metal: m.metalness, double: m.side === 2 });
  };
  const left: Mesh[] = [];
  for (const mesh of meshes) {
    const m = mesh.material as MeshStandardMaterial, g = mesh.geometry, n = g.getAttribute('position').count;
    if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i));
    if (!done.has(m)) { const mine = ours(m); if (mine) done.set(m, mine); }
    const mine = done.get(m); if (!mine) { left.push(mesh); continue; }
    if (m.name === 'mines:crystal') {
      // Brighter than white: the colour is kept beside how many times brighter it is.
      const c = g.getAttribute('color'), out = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { const most = Math.max(1, c.getX(i), c.getY(i), c.getZ(i)); out.set([c.getX(i) / most, c.getY(i) / most, c.getZ(i) / most, most], i * 4); }
      g.setAttribute('color', new BufferAttribute(out, 4)); if (!g.getAttribute('normal')) g.computeVertexNormals();
    }
    if ((mine as Material).name.startsWith('lamplit') && !g.getAttribute('aLampLit')) g.setAttribute('aLampLit', new BufferAttribute(new Float32Array(n * 3), 3));
    mesh.material = mine as Material; mesh.userData = {};
  }
  convert(left);
}

/** The Deep Lift, the ore cart on the Glimmerdeep Line and the hoist in the Maw run by themselves, and wait at each end. */
async function rides(under: Zone): Promise<void> {
  const LIT = [1.1, 0.75, 0.4];
  const run = async (name: string, k: Kit, path: [number, number, number][], speed: number, wait: number, extra: object): Promise<void> => {
    const g = k.finish(null, name); await Promise.all(pending); const meshes = meshesIn(g);
    for (const m of meshes) { const n = m.geometry.getAttribute('position').count; m.geometry.setAttribute('aLampLit', new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => LIT[i % 3]), 3)); }
    furnish(meshes); g.userData = {}; g.position.set(...path[0]);
    let long = 0; for (let i = 1; i < path.length; i++) long += Math.hypot(...path[i].map((v, c) => v - path[i - 1][c]));
    under.mover(name, solid(g, { surface: 'wood' }), { seconds: 2 * (wait + long / speed), path, wait, back: true, ...extra } as never);
  };
  const lift = (k: Kit, half: number, high: number): void => {
    k.box('planks', 0, -0.08, 0, half * 2 + 0.2, 0.14, half * 2 + 0.2); for (const z of [0, half - 0.2, 0.2 - half]) k.box('dark', 0, -0.22, z, half * 2 + 0.4, 0.14, 0.26);
    for (const [x, z] of [[-half, -half], [half, -half], [-half, half], [half, half]]) {
      k.log('pale', x, 0, z, x, 2.7, z, 0.07, { seg: 6 }); k.rope(x, 2.7, z, 0, high, 0, 0.05, 0.03);
      k.log('bronze', x, 2.12, z, x, 2.18, z, 0.11, { seg: 6 }); k.log('glow', x, 2.18, z, x, 2.3, z, 0.085, { seg: 6, r2: 0.13 }); k.log('glow', x, 2.3, z, x, 2.46, z, 0.13, { seg: 6, r2: 0.08 }); k.log('bronze', x, 2.46, z, x, 2.5, z, 0.1, { seg: 6 });
    }
    for (const s of [-half, half]) { k.box('pale', 0, 2.7, s, half * 2 + 0.1, 0.08, 0.1); k.box('pale', s, 2.7, 0, 0.1, 0.08, half * 2 + 0.1); }
  };
  const deep = new Kit(0, 0, 0, 0); lift(deep, 1.6, 4.4); deep.fence('pale', [[-1.6, 0, 1.6], [-1.6, 0, -1.6], [1.6, 0, -1.6], [1.6, 0, 1.6]], 1.05);
  await run('deep lift', deep, DEEP_LIFT_PATH, 5, 8, {});
  const cart = new Kit(0, 0, 0, 0); cart.box('rust', 0, -0.06, 0, 1.3, 0.1, 2.3);
  for (const s of [-1, 1]) { cart.box('rust', s * 0.68, 0.36, 0, 0.07, 0.8, 2.3, { roll: -s * 0.1 }); cart.box('bronze', s * 0.72, 0.76, 0, 0.1, 0.08, 2.4); for (const z of [-0.75, 0.75]) cart.log('plate', s * 0.56, -0.34, z, s * 0.66, -0.34, z, 0.26, { seg: 12 }); }
  cart.box('rust', 0, 0.36, 1.15, 1.3, 0.8, 0.07); cart.box('rust', 0, 0.3, -1.15, 1.3, 0.7, 0.07); cart.box('dark', 0, -0.2, 0, 0.9, 0.16, 2.0);
  cart.log('rust', 0, 0.3, -1.2, 0, 1.2, -1.45, 0.035, { seg: 5 }); cart.box('rust', 0, 1.22, -1.5, 0.2, 0.05, 0.2); cart.box('glow', 0, 1.34, -1.5, 0.13, 0.18, 0.13);
  await run('ore cart', cart, CART_PATH.filter((_, i) => i % 4 === 0 || i === CART_PATH.length - 1), 4, 8, {});
}
