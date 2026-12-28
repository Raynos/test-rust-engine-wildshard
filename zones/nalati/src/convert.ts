// Turns what the room built into what the engine can carry. The room draws by the camera (three builds of a tree, grass in rings);
// here every tree, rock and bush stands once, from its best build, and the engine does the rest.
import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, Object3D, Quaternion, Vector3, type Material, type ShaderMaterial, type Texture } from 'three';
import { around, cutCards, far, kind, leaves, solid, surface, throwsShade, undergrowth, type Shader, type SurfaceMaterial, type Zone } from '@engine2/sdk';
import * as land from '../shaders/land.ts';
import * as plants from '../shaders/plants.ts';
import * as things from '../shaders/things.ts';
import type { buildRoom } from './build-room.ts';
import { PAINTS, finds } from './finds.ts';
import { FLOWERS, bled, type Meadow } from './maps.ts';
import { CLIFF_NAMES } from './room/world/cliffs.ts';
import { rockKit } from './room/world/rocks.ts';
import { rng } from './chance.ts';
import { LAKE, LAKE_Y, ROADS } from './room/world/layout.ts';
import { DAY } from '../shaders/common.ts';
import { roomGrade } from './grade.ts';
import { halved } from './far-cards.ts';
import { plainRock } from './plain-rock.ts';
import { TURNS, frieze } from './frieze.ts';
import { shafts, vapours } from './vapours.ts';

type Room = Awaited<ReturnType<typeof buildRoom>>;
type Settings = Record<string, any>;
/** What nobody misses from far away. Ferns alone were a fifth of the zone's weight at 1 km.
 *  Not rocks: what is told to leave stays in full detail until it goes, and the cook makes those cheap by itself. Shrubs and junipers leave too, later than in the room, where they shrink away before
 *  170 m (world/bushes.ts `REACH`): their coarse steps are painted, without the holes of their leaves, and a juniper's cards are only a quarter leaf, so from afar it was four times as thick.
 *  The herbs one picks end too: without an end each was welded into the land, and at the thickest finds an iPhone had 143 pages more to load. On a computer they are 4 pixels tall where they go; the
 *  room's phone lets them go at 70 m (play/worldviews.ts `pickupR`), and 420 is 70 m on an iPhone.
 *  An iPhone loads a sixth as far (328 rows of 1,964): with 240 m alone they'd be gone at 40 m there. With 600 it's 100 m, where the room's own phone lets them go. */
const LEAVES: Record<string, { gone: number; thin: number; loads?: number }> = {
  ...Object.fromEntries(['juniper', 'shrub'].map((name) => [name, { thin: 180, gone: 240, loads: 600 }])),
  ...Object.fromEntries(['fern', 'herb', 'reeds', 'ledge grass', 'fallen blocks'].map((name) => [name, { thin: 250, gone: 500 }])),
  ...Object.fromEntries(['wormwood', 'thyme', 'buckthorn', 'currant'].map((name) => [name, { thin: 300, gone: 400, loads: 420 }])),
};
/** Up to where the room draws the full tree (world/flora.ts `stand`): past that it has crossed cards with the tree's own side view, here `far trees`. That view has a trunk and
 *  boughs painted in, so a card inside a full tree shows as brown boards. The shader hides the cards as far as the full tree stands, and each tree changes over by itself.
 *  With less detail on, the engine runs no zone's shaders past 27 m or more, and there the cards show inside the tree. The cook closes them to four triangles, so they never leave. */
// A far card stays away while its full tree stands there anyway, which goes one by one from 180 m on. The room changes over at 95, 90 and 150 m. A phone's list of copies ends nearer: the engine draws the full
// tree up to 72 m there, and with cards from 90 m on nothing stood between them. 65 m, since each tree starts up to a tenth later. Only at full detail: with less, a phone's full trees leave sooner still.
const SHOWN = 65, whole = { shown: SHOWN, thin: 180, gone: 430 };
/** The same for the walls and the scree (world/cliffs.ts: `midIn`), whose far build is the room's own. */
const WALL = { shown: 24, thin: 250, gone: 500 }, ROCK = { thin: 130, gone: 300 }, ROCK_LAST = { thin: 600, gone: 1100 };
const HALF = 250, f32 = (n: number): Float32Array => new Float32Array(n);
export interface Report { [what: string]: { shapes: number; copies: number; triangles: number } }

/** A plain copy of a geometry with only the attributes named, as ordinary numbers. `colour` becomes the point colour. */
function plain(g: BufferGeometry, colour: string | null, keep: readonly string[] = []): BufferGeometry {
  const out = new BufferGeometry(), real = (name: string): BufferAttribute => {
    const a = g.getAttribute(name), k = a.itemSize, v = f32(a.count * k);
    for (let i = 0; i < a.count; i++) for (let j = 0; j < k; j++) v[i * k + j] = a.getComponent(i, j);
    return new BufferAttribute(v, k);
  };
  out.setAttribute('position', real('position')); out.setAttribute('normal', real('normal'));
  if (colour) out.setAttribute('color', real(colour));
  for (const k of keep) out.setAttribute(k, real(k));
  out.setIndex(new BufferAttribute(Uint32Array.from(g.index ? g.index.array : [...Array(g.getAttribute('position').count).keys()]), 1));
  return out;
}

export async function convert(room: Room, zone: Zone, maps: Meadow, world: Object3D): Promise<Report> {
  const { scene, world: w, trees } = room as any, T = maps.textures, report: Report = {};
  const tell = (what: string, tris: number, copies: number): void => { const r = (report[what] ??= { shapes: 0, copies: 0, triangles: 0 }); r.shapes++; r.copies += copies; r.triangles += tris * copies; };
  const made = new Map<string, SurfaceMaterial>();
  const material = (s: Shader, settings: Settings = {}, look: object = {}): SurfaceMaterial => {
    const key = `${s.module.name} ${JSON.stringify(settings, (_k, v) => (v?.isTexture ? v.uuid : v))} ${JSON.stringify(look)}`;
    let m = made.get(key);
    if (!m) made.set(key, (m = surface(s, { ...Object.fromEntries(s.textures.filter((t) => t in T && !(t in settings)).map((t) => [t, T[t as keyof typeof T]])), ...settings } as any, look as any)));
    return m;
  };
  const last: (() => void)[] = [];
  const add = (name: string, g: BufferGeometry, m: Material): Mesh => { const mesh = new Mesh(g, m); mesh.name = name; world.add(mesh); tell(name, g.index!.count / 3, 1); return mesh; };
  const inside = (x: number, z: number, by = 0): boolean => Math.abs(x) < HALF - by && Math.abs(z) < HALF - by;
  const copies = (name: string, g: BufferGeometry, m: Material, at: readonly Matrix4[], tint?: (i: number, c: Color) => Color): InstancedMesh | null => {
    const kept = at.map((x, i) => [x, i] as const).filter(([x]) => inside(x.elements[12], x.elements[14]));
    if (!kept.length) return null;
    if (process.env.NALATI_EDGE) overEdge(name, g, kept.map(([x]) => x));
    const mesh = new InstancedMesh(g, m, kept.length), c = new Color();
    kept.forEach(([x, i], k) => { mesh.setMatrixAt(k, x); if (tint) mesh.setColorAt(k, tint(i, c)); });
    mesh.name = name; world.add(mesh); tell(name, g.index!.count / 3, kept.length);
    if (LEAVES[name]) far(mesh, 'none', LEAVES[name]);
    return mesh;
  };
  const matrices = (s: any): Matrix4[] => s.chunks.flatMap((c: any) => { const im = (c.lo[0] ?? c.hi[0]) as InstancedMesh; return Array.from({ length: im.count }, (_, i) => { const m = new Matrix4(); im.getMatrixAt(i, m); return m; }); });

  // ---- trees: the near build of each, its wood and its loose leaves apart ----
  const cut: Record<string, Texture> = { broadleaf: bled(trees.maps.broadleaf_base.value), conifer: bled(trees.maps.conifer_base.value) };
  const KINDS = ['spruce', 'spruce-b', 'spruce-c', 'poplar', 'poplar-b', 'elm'], S = w.flora.scatters;
  KINDS.forEach((name, k) => {
    const tree = trees.trees[name], { wood, leaf } = tree.levels[0], conifer = tree.atlas === 'conifer', at = matrices(S[k]), map = (n: string): Texture => trees.maps[n].value;
    const tall = at.reduce((s, m) => s + new Vector3().setFromMatrixColumn(m, 1).length(), 0) / at.length, bend = tall * (conifer ? .035 : .07);
    const tint = (i: number, c: Color): Color => {
      const e = at[i].elements, a = hash(e[12] * .37, e[14] * .37), b = hash(e[14] * .91 + 3, e[12] * .91 + 3), v = 1 + (a - .5) * .34, q = (b - .5) * .5;
      return c.setRGB(v * (1 + .12 * q), v, v * (1 - .2 * q));
    };
    const crown = leaves(plain(leaf, 'aColor', ['uv', 'aTree']), { islands: true });
    const look = (more: Settings): SurfaceMaterial => material(more.shown ? plants.far_leaf : plants.leaf, { base: cut[tree.atlas], detail: map(`${tree.atlas}_nrm`), bend, ...more, ...(conifer ? { thin: .3, wrap: .45, limb: .05, flutter: .012, snowy: 1 } : { thin: .75, wrap: .5, limb: .09, flutter: .03 }) }, { side: 'double', alpha: 'mask', cutoff: .42 });
    const m = copies('leaves', crown, look({}), at, tint);
    if (m) kind(m, 'tree');
    // (Low keeps the bark's picture near by: painted at its points a trunk is one smooth brown, where the room's phone shows its furrows)
    const b = copies('wood', plain(wood, 'aColor', ['uv', 'aTree']), material(plants.bark, { base: map(`bark_${tree.bark}_base`), detail: map(`bark_${tree.bark}_nrm`), bend, limb: conifer ? .05 : .09 }, { painted: false }), at, tint);
    if (b) kind(b, 'tree');
    if (!m || !b) return;
    const { shown, ...go } = whole; far(m, 'none', go); far(b, 'none', go);
    const cards = plain(tree.levels[2].leaf, 'aColor', ['uv', 'aTree']), rest = copies('far trees', leaves(conifer ? cards : halved(cards), { islands: true }), cutCards(look({ shown })), at, tint);
    if (rest) throwsShade(kind(rest, 'tree'), false);
  });
  // ---- reeds and lying rocks ----
  copies('reeds', plain((S[6].chunks[0].hi[0] ?? S[6].chunks[0].lo[0]).geometry, 'aColor', ['aData']), material(things.paint, { sway: .16, wrap: .7, sheen: .35, brush: 0 }, { side: 'double' }), matrices(S[6]));
  const kit = rockKit()!, WET = w.cliffs.sets[0].near.material.uniforms, fallen = { wetTop: WET.uWetTop.value.toArray() as number[], wetFoot: WET.uWetFoot.value.toArray() as number[] }, stone = material(land.rock, fallen), loose = material(land.rock, { ...fallen, joints: 0 }), rocky = new Map<string, BufferGeometry>();
  const rock = (name: string): BufferGeometry => { let g = rocky.get(name); if (!g) { const k = (kit as any)[name]; rocky.set(name, (g = plain(k.near ?? k.mid, 'aColor'))); } return g; };
  for (const v of [0, 1, 2]) {      // boulders, slabs and blocks
    const full = rockOf(S[7 + v]), at = matrices(S[7 + v]), rocks = copies('rocks', full, stone, at);
    if (!rocks) continue;
    kind(rocks, 'rock');
    // Two to four metres wide: a plain one from 300 m on, and nothing past 1.1 km.
    far(rocks, 'none', ROCK); const rest = copies('far rocks', await plainRock(full, 50), stone, at); if (rest) far(throwsShade(rest, false), 'none', ROCK_LAST);
  }
  function rockOf(s: any): BufferGeometry {
    const far = (s.chunks[0].lo[0] ?? s.chunks[0].hi[0]).geometry, name = Object.keys(kit).find((k) => Object.values((kit as any)[k]).includes(far));
    if (!name) throw new Error('nalati: a scattered rock is not in the kit');
    return rock(name);
  }
  // ---- cliffs, scree, fallen blocks, the crag, and grass on the ledges ----
  // Half of every wall is inside the hill, a different half each time: copies buried alike share a mesh without that part.
  const all = !!process.env.NALATI_WHOLE, height = (x: number, z: number): number => (inside(x, z, 1) ? w.zone.heightAt(x, z) : -Infinity);   // (no ground past the edge to hide anything)
  // They have no backs. Those that stand along the zone's edge are seen from the road behind them as well.
  const RIM = 16;
  for (const s of w.cliffs.sets) for (const rim of [false, true]) {
    const list = s.places.map((p: any) => p.m).filter((m: Matrix4) => inside(m.elements[12], m.elements[14]) && inside(m.elements[12], m.elements[14], RIM) !== rim);
    const wall = CLIFF_NAMES.some(name => s.near.geometry === kit[name]?.near);
    if (!list.length) continue;
    const kindOf = wall ? { ...fallen } : { ...fallen, joints: 0 }, sides = rim ? { side: 'double' } : {};
    for (const { g, at } of unburied(plain(s.near.geometry, 'aColor'), list, all ? 0 : rim ? 4 : 8, height)) {
      const full = copies('cliffs', g, material(land.rock, kindOf, sides), at);
      if (full && wall) kind(full, 'rock');
      if (full) far(full, 'none', WALL);
    }
    // Past that the room has a plain build at the very same places, 140 triangles a wall. The shader hides it as far as the full one stands.
    const rest = copies('far cliffs', plain(s.far.geometry, 'aColor'), material(land.rock, { ...kindOf, shown: WALL.shown }, { ...sides, alpha: 'mask', cutoff: .5 }), list); if (!rest) continue;
    // Scree is patches of small stones, up to four metres wide. From very far the summit under them sinks to a few triangles, and one patch hung 43 m over it. They end like the lying rocks, at 1.1 km. The walls stay.
    throwsShade(rest, false); if (!wall) far(rest, 'none', ROCK_LAST);
  }
  // (the room never draws these from more than its middle build)
  copies('fallen blocks', plain((kit as any).block.mid, 'aColor'), loose, w.cliffs.talusAt.map((t: any) => t.m));
  const crag = w.cliffs.crag, peak = add('crag', plain(crag.full ?? crag.blocks, 'aColor'), material(land.rock, { granite: 1 })); peak.position.copy(crag.mesh.position);
  const tufts = copies('ledge grass', tuft(plain(kit.tuft!.mid, 'aColor')), material(plants.grass, {}, { side: 'double' }), w.cliffs.tuftAt.map((t: any) => t.m)); if (tufts) undergrowth(tufts);
  function tuft(g: BufferGeometry): BufferGeometry {
    const c = g.attributes.color as BufferAttribute;
    for (let i = 0; i < c.count; i++) { const t = c.getY(i), k = Math.min(1, t / .9); c.setXYZW(i, 3 * (.025 + .12 * k), 3 * (.036 + .16 * k), 3 * (.012 + .03 * k), t); }
    g.setAttribute('aBlade', new BufferAttribute(f32(c.count * 4), 4));   // (its shader is the meadow's, which reads these there only)
    return g;
  }
  // ---- bushes ----
  const by: Record<string, any[]> = {}; for (const c of w.bushes.chunks.values()) for (const [piece, list] of c) (by[piece] ??= []).push(...list);
  for (const [piece, all] of Object.entries(by)) {
    const list = all;
    const g = plain(w.bushes.draws.get(`${piece}near`).geo, null, ['uv', 'aKit']), up = new Vector3(0, 1, 0);
    const mesh = copies(piece, g, material(plants.bush, {}, { side: 'double', alpha: 'mask', cutoff: .5 }), list.map((b) => new Matrix4().compose(new Vector3(b.x, b.y, b.z), new Quaternion().setFromAxisAngle(up, b.yaw), new Vector3(b.size, b.size, b.size))), (i, c) => c.setRGB(list[i].tint, list[i].rnd, list[i].canopy));
    if (mesh && (piece === 'fern' || piece === 'herb')) undergrowth(mesh);
  }

  // ---- what lies there to be found, each as itself. Nobody stands on them or bumps into them, as in the room ----
  const found = finds((x, z) => w.ground(x, z)); shafts(zone, found, material, tell);
  for (const { kind: what, paint, shape, at } of found) {
    const [settings, look] = PAINTS[paint], mesh = copies(what, plain(shape, 'aColor', ['aData']), material(things.paint, settings, look), at);
    if (mesh) solid(mesh, false);
  }

  // ---- what is left: camps, props, cloth, the barrow and the water, by the program each was drawn with ----
  // The barrow under the mounds is a place of its own: no sun, no sky, and torchlight the room baked into its stone. (Its box ends under the land, which begins at 4.1: a hero in it has its light.)
  const barrow = zone.space('barrow', { box: [100, -34, 15, 186, 4, 106] }), under = barrow.part('barrow');
  barrow.sun(null); barrow.sky({ zenith: '#000000', horizon: '#000000', ground: '#000000' }); barrow.fog({ colour: new Color(.02, .018, .04), density: .002 });
  barrow.ambient(new Color(.5, .34, .22), new Color(.2, .13, .09)); barrow.exposure(DAY.exposure); barrow.grade((c) => roomGrade(c));
  scene.updateMatrixWorld(true);
  scene.traverse((o: any) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const u = (o.material as ShaderMaterial).uniforms ?? {}, a = o.geometry.attributes, defines = (o.material as ShaderMaterial).defines ?? {};
    const put = (name: string, g: BufferGeometry, m: Material): Mesh => { g.applyMatrix4(o.matrixWorld); const line = name === 'props' ? dryingLine(g) : null; if (line) solid(add('drying line', line, m), false); const mesh = add(name, g, m); if (name === 'barrow') under.add(mesh); return mesh; };
    if (o === w.props.barrowDoor || o === (room.barrow as any).goldDoor) { door(o, u); return; }
    if (u.uLamp) {
      const laid = 'MASONRY' in defines ? 1 : 0, wears = (turn: number): Material => material(things.cave, { laid, turn }, { fog: false }), mesh = put('barrow', plain(o.geometry, 'aColor', ['aData']), wears(0));
      if (laid && frieze(mesh.geometry)) mesh.material = Array.from({ length: TURNS + 1 }, (_, turn) => wears(turn));
    }
    else if (a.aKit && a.aColor) put('camp', plain(o.geometry, 'aColor', ['uv', 'aKit']), material(things.camp));
    else if (a.aData && u.uBrush) put(u.uSway.value ? 'cloth' : 'props', plain(o.geometry, 'aColor', ['aData']), material(things.paint, { sway: u.uSway.value, wrap: u.uWrap.value, sheen: u.uSheen.value, brush: u.uBrush.value.x, scale: u.uBrush.value.y, glow: u.uEmissive.value }, { side: o.material.side === 2 ? 'double' : 'front' }));
    else if (u.uMode) water(o, u);
  });

  /** The camp's drying line, taken out of the props: a cord 2 cm thick at the height of a rider. As part of the props it is solid or not by chance, since the solids are made simpler to within 8 cm. */
  function dryingLine(g: BufferGeometry): BufferGeometry | null {
    const p = g.attributes.position!, I = [...g.index!.array], on = (i: number): boolean => p.getX(i) > 25.9 && p.getX(i) < 31.1 && p.getZ(i) > 80.4 && p.getZ(i) < 84.1 && p.getY(i) > 2.43 && p.getY(i) < 2.47;
    const cord: number[] = [], rest: number[] = []; for (let t = 0; t < I.length; t += 3) { const f = I.slice(t, t + 3); (f.every(on) ? cord : rest).push(...f); }
    if (!cord.length) return null;
    g.setIndex(rest); const line = g.clone().setIndex(cord).toNonIndexed(); return line.setIndex([...Array(cord.length).keys()]);
  }

  /** The two doors sink into the floor to open: the barrow's own by 3.3 m, the gold one by 4.3 m. They stand open, since nobody can work a switch yet. */
  function door(o: Mesh, u: Settings): void {
    const gold = !!u.uLamp, g = plain(o.geometry, 'aColor', ['aData']), { x, y, z } = o.position;
    const mesh = new Mesh(g, gold ? material(things.cave, { laid: 0 }, { fog: false }) : material(things.paint, { wrap: u.uWrap.value, sheen: u.uSheen.value, brush: u.uBrush.value.x, scale: u.uBrush.value.y }));
    mesh.position.copy(o.position); solid(mesh, { shape: 'box', surface: 'stone' }); tell('doors', g.index!.count / 3, 1);
    (gold ? barrow : zone).mover(gold ? 'gold door' : 'barrow door', mesh, { kind: 'switch', seconds: gold ? 3.4 : 3.2, ease: 'smooth', stops: [{ position: [x, y - (gold ? 4.3 : 3.3), z] }, { position: [x, y, z] }] });
  }

  function water(o: Mesh, u: Settings): void {
    const zoneAt = (x: number, z: number): number => w.zone.heightAt(x, z), mode = u.uMode.value, set = { shallow: u.uShallow.value, deep: u.uDeep.value, clear: u.uClear.value, speed: u.uSpeed.value };
    const src = o.geometry.attributes.position, flow = o.geometry.attributes.aFlow, pos: number[] = [], uv: number[] = [], extra: number[] = [], index: number[] = [];
    if (mode === 0) {
      // A sheet of the ground's own 2 m squares, only where there is water in them.
      const y = src.getY(0), dir = new Vector3(flow.getX(0), 0, flow.getZ(0)).normalize(), at = new Map<string, number>(), basin = u.uBasin.value as Vector3;
      const x0 = Math.max(-HALF, Math.floor(src.getX(0) / 2) * 2), x1 = Math.min(HALF, src.getX(1)), z0 = Math.max(-HALF, Math.floor(src.getZ(0) / 2) * 2), z1 = Math.min(HALF, src.getZ(2));
      // It ends 2 cm inside the zone's edge: only the land lies on that line, or water and land come apart there when they are drawn with less detail.
      const END = HALF - .02, inside = (v: number): number => Math.min(END, Math.max(-END, v));
      const corner = (x: number, z: number): number => {
        const k = `${x} ${z}`; let i = at.get(k);
        if (i === undefined) { at.set(k, (i = pos.length / 3)); pos.push(inside(x), y, inside(z)); uv.push(x * dir.x + z * dir.z, -x * dir.z + z * dir.x); extra.push(Math.min(9, y - zoneAt(x, z)), 0, 0); }
        return i;
      };
      for (let z = z0; z < z1; z += 2) for (let x = x0; x < x1; x += 2) {
        if (basin.z > 0 && Math.hypot(x + 1 - basin.x, z + 1 - basin.y) > basin.z) continue;
        if (Math.min(zoneAt(x, z), zoneAt(x + 2, z), zoneAt(x, z + 2), zoneAt(x + 2, z + 2)) > y) continue;
        const a = corner(x, z), b = corner(x + 2, z), c = corner(x, z + 2), d = corner(x + 2, z + 2); index.push(a, c, b, b, c, d);
      }
      // Where the zone's edge cuts through it the sheet turns down to the bed, or one looks in under it from the road.
      const foot = new Map<number, number>(), under = (i: number): number => {
        let j = foot.get(i); if (j !== undefined) return j;
        const [x, z] = [pos[i * 3], pos[i * 3 + 2]];
        foot.set(i, (j = pos.length / 3)); pos.push(x, Math.min(y, zoneAt(x, z)) - .1, z); uv.push(uv[i * 2], uv[i * 2 + 1]); extra.push(extra[i * 3], 0, 0); return j;
      };
      for (let k = 0, n = index.length; k < n; k += 3) for (let e = 0; e < 3; e++) {
        const a = index[k + e], b = index[k + (e + 1) % 3]; if (![0, 2].some((v) => Math.abs(pos[a * 3 + v]) === END && pos[a * 3 + v] === pos[b * 3 + v])) continue;
        index.push(b, a, under(a), b, under(a), under(b));
      }
    } else if (mode === 1) {
      // The stream's ribbon has points on its two banks only, where it lies under the ground. Depth is needed in between: 8 columns, and twice the rows.
      // Where its bed drops the water breaks white, and at the foot of a drop it churns.
      const ease = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
      const steps = (x: number, z: number, fx: number, fz: number): [number, number] => {
        const drop = ease(.13, .3, (zoneAt(x - fx * 1.6, z - fz * 1.6) - zoneAt(x + fx * 1.6, z + fz * 1.6)) / 3.2);
        return [drop, ease(.14, .34, (zoneAt(x - fx * 3.2, z - fz * 3.2) - zoneAt(x, z)) / 3.2) * (1 - drop)];
      };
      const across = o.geometry.attributes.aAcross, from = o.geometry.index!.array, COLS = 8;
      const row = (a: number, b: number, t: number): number => {
        const first = pos.length / 3, mix = (at: any, k: 'getX' | 'getY' | 'getZ', side: number): number => at[k](a * 2 + side) * (1 - t) + at[k](b * 2 + side) * t;
        for (let c = 0; c <= COLS; c++) {
          const s = c / COLS, x = mix(src, 'getX', 0) * (1 - s) + mix(src, 'getX', 1) * s, y = mix(src, 'getY', 0), z = mix(src, 'getZ', 0) * (1 - s) + mix(src, 'getZ', 1) * s;
          pos.push(x, y, z); uv.push(mix(flow, 'getY', 0), mix(across, 'getX', 0) * (1 - s) + mix(across, 'getX', 1) * s); extra.push(y - zoneAt(x, z) - .05, ...steps(x, z, mix(flow, 'getX', 0), mix(flow, 'getZ', 0)));
        }
        return first;
      };
      for (let k = 0; k < from.length; k += 6) {
        const a = from[k] / 2, rows = [row(a, a + 1, 0), row(a, a + 1, .5), row(a, a + 1, 1)];
        for (let r = 0; r < 2; r++) for (let c = 0; c < COLS; c++) { const i = rows[r] + c, j = rows[r + 1] + c; index.push(i, i + 1, j, i + 1, j + 1, j); }
      }
    } else for (let i = 0; i < src.count; i++) {
      pos.push(src.getX(i), src.getY(i), src.getZ(i));
      uv.push(flow.getX(i), flow.getY(i)); extra.push(flow.getZ(i));
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2));
    g.setAttribute(mode === 2 ? 'aDown' : 'aDepth', new BufferAttribute(Float32Array.from(extra), mode === 2 ? 1 : 3)); g.setIndex(index.length ? index : [...(o.geometry.index!.array as ArrayLike<number> as number[])]); if (mode === 0) g.setAttribute('normal', new BufferAttribute(Float32Array.from(pos, (_, i) => (i % 3 === 1 ? 1 : 0)), 3)); else g.computeVertexNormals();
    const look = { alpha: 'blend', side: 'double' }; if (mode === 2) { add('water', g, material(land.fall, {}, look)); return; }
    if (mode !== 0 || Math.abs(src.getY(0) - LAKE_Y) >= .5) { add('water', g, material(land.water, { ...set, brook: mode, bank: T.noise }, look)); return; }
    // The cirque lake is made last, since it mirrors what stands round it.
    last.push(() => { zone.scene.updateMatrixWorld(true); const { picture: bank, wall, tall } = around(zone, zone.scene, { name: 'the bank of the lake', from: [LAKE.x, LAKE_Y + .1, LAKE.z], radius: LAKE.r + 9, low: LAKE_Y, high: LAKE_Y + 44, width: 1024, height: 256, leave: (m) => /water|^solid/.test(m.name) }); add('water', g, material(land.water, { ...set, brook: 0, shut: 1, bank, wall, tall }, look)); });
  }

  vapours(zone, barrow, room, material, (g, m) => tell('smoke and fire', g.index!.count / 3, 1));
  for (const make of last) make();
  meadowPlants(zone, maps, material);
  return report;
}
const fract = (v: number): number => v - Math.floor(v);
const hash = (x: number, y: number): number => { let a = fract(x * .1031), b = fract(y * .1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fract((a + b) * c); };

/** Prints which copies reach past the 500 m square, how far, and how high their lowest part out there is. */
function overEdge(name: string, g: BufferGeometry, at: readonly Matrix4[]): void {
  const P = g.attributes.position as BufferAttribute, v = new Vector3(); let n = 0; const worst: string[] = [];
  g.computeBoundingSphere();
  for (const m of at) {
    const r = g.boundingSphere!.radius * m.getMaxScaleOnAxis() * 2; if (Math.max(Math.abs(m.elements[12]), Math.abs(m.elements[14])) + r < HALF) continue;
    let out = 0, low = 1e9; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(m); const o = Math.max(Math.abs(v.x), Math.abs(v.z)) - HALF; if (o > .25) { out = Math.max(out, o); low = Math.min(low, v.y); } }
    if (out > .25) { n++; worst.push(`${out.toFixed(1)} m at ${m.elements[12].toFixed(0)},${m.elements[14].toFixed(0)} from y ${low.toFixed(1)}`); }
  }
  if (n) console.log('EDGE', name, n, 'copies:', worst.sort((a, b) => parseFloat(b) - parseFloat(a)).slice(0, 8).join('; '));
}
/** Splits copies into groups buried alike, and gives each group the shape without what the ground hides in all of it. */
function unburied(g: BufferGeometry, at: Matrix4[], groups: number, height: (x: number, z: number) => number): { g: BufferGeometry; at: Matrix4[] }[] {
  if (!groups || !at.length) return [{ g, at }];
  const P = g.attributes.position, I = g.index!.array, N = I.length / 3, W = Math.ceil(N / 32), v = new Vector3(), DEEP = .2;
  const bits = (n: number): number => { n -= (n >>> 1) & 0x55555555; n = (n & 0x33333333) + ((n >>> 2) & 0x33333333); return (((n + (n >>> 4)) & 0xf0f0f0f) * 0x1010101) >>> 24; };
  const shown = at.map((m) => {
    const deep = Array.from({ length: P.count }, (_, i) => { v.fromBufferAttribute(P, i).applyMatrix4(m); return v.y < height(v.x, v.z) - DEEP; }), seen = new Uint32Array(W);
    // The ground bends between corners, so a triangle counts as hidden only when its middle is under as well.
    for (let t = 0; t < N; t++) { const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2]; let hid = deep[a] && deep[b] && deep[c]; if (hid) { v.set((P.getX(a) + P.getX(b) + P.getX(c)) / 3, (P.getY(a) + P.getY(b) + P.getY(c)) / 3, (P.getZ(a) + P.getZ(b) + P.getZ(c)) / 3).applyMatrix4(m); hid = v.y < height(v.x, v.z) - DEEP; } if (!hid) seen[t >> 5] |= 1 << (t & 31); }
    return seen;
  });
  // Join the two groups that cost the fewest extra triangles, until few enough are left.
  interface G { seen: Uint32Array; of: number[]; n: number }
  const size = (a: Uint32Array, b: Uint32Array): number => { let n = 0; for (let k = 0; k < W; k++) n += bits(a[k] | b[k]); return n; };
  const list: G[] = shown.map((seen, i) => ({ seen, of: [i], n: size(seen, seen) })), cost = (a: G, b: G): number => size(a.seen, b.seen) * (a.of.length + b.of.length) - a.n * a.of.length - b.n * b.of.length;
  const table = list.map((a, i) => list.map((b, j) => (j < i ? cost(a, b) : Infinity)));
  while (list.length > groups) {
    let bi = 1, bj = 0; for (let i = 1; i < list.length; i++) for (let j = 0; j < i; j++) if (table[i][j] < table[bi][bj]) { bi = i; bj = j; }
    const a = list[bj], b = list[bi]; for (let k = 0; k < W; k++) a.seen[k] |= b.seen[k]; a.of.push(...b.of); a.n = size(a.seen, a.seen);
    list.splice(bi, 1); table.splice(bi, 1); for (const row of table) row.splice(bi, 1);
    for (let k = 0; k < list.length; k++) if (k !== bj) { const c = cost(list[k], a); if (k > bj) table[k][bj] = c; else table[bj][k] = c; }
  }
  return list.filter((q) => q.n).map((q) => {
    const used = new Map<number, number>(), index: number[] = []; for (let t = 0; t < N; t++) if (q.seen[t >> 5] >>> (t & 31) & 1) for (let c = 0; c < 3; c++) { const i = I[t * 3 + c]; let k = used.get(i); if (k === undefined) used.set(i, (k = used.size)); index.push(k); }
    const out = new BufferGeometry(); for (const [name, a] of Object.entries(g.attributes)) { const d = f32(used.size * a.itemSize); for (const [from, to] of used) for (let k = 0; k < a.itemSize; k++) d[to * a.itemSize + k] = (a as BufferAttribute).getComponent(from, k); out.setAttribute(name, new BufferAttribute(d, a.itemSize)); }
    out.setIndex(new BufferAttribute(Uint32Array.from(index), 1)); return { g: out, at: q.of.map((i) => at[i]) };
  });
}

// ---- grass and flowers, as fields ----

/** One plant from strips. `own` are the four numbers its shader reads at each point, `up` how far up it is. */
class Plant {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private e: number[] = []; private i: number[] = [];
  point(x: number, y: number, z: number, n: readonly number[], up: number, own: readonly number[]): number { this.p.push(x, y, z); this.n.push(...n); this.c.push(1, 1, 1, up); this.e.push(...own); return this.p.length / 3 - 1; }
  /** Two sides, point by point from the foot up; one point at the end closes it. */
  strip(rows: readonly (readonly number[])[]): void { for (let k = 1; k < rows.length; k++) { const [a, b] = rows[k - 1], [c, d] = rows[k]; this.i.push(a, b, c); if (d !== undefined) this.i.push(b, d, c); } }
  fan(mid: number, rim: readonly number[]): void { rim.forEach((v, k) => this.i.push(mid, v, rim[(k + 1) % rim.length])); }
  mesh(m: Material, name: string, extra: string): Mesh {
    const g = new BufferGeometry(), put = (k: string, a: number[], n: number): void => void g.setAttribute(k, new BufferAttribute(Float32Array.from(a), n));
    put('position', this.p, 3); put('normal', this.n, 3); put('color', this.c, 4); put(extra, this.e, 4); g.setIndex(this.i); g.name = name;
    const mesh = new Mesh(g, m); mesh.name = name; return mesh;
  }
}
/**
 * The room's two rings (world/grass.ts, GRASS_LODS): fine blades thick to 7 to 11 m, then a few broad ones to 44 to 60 m, where the ground's own colour takes over. Both grow
 * wider with distance, which the shader does. `near` is thinned out by the engine; the far ring's plants hide in the near one by themselves.
 */
const RINGS = [{ name: '', perM2: 150 / 8, whole: 8, reach: 11, wide: .012, spread: .19, blades: 8, parts: 4, from: 0 }, { name: 'far ', perM2: 22 / 7, whole: 48, reach: 60, wide: .03, spread: .22, blades: 7, parts: 2, from: 1 }];
/** Flowers to a square metre in the near ring, and the far ring's share of them. */
const HEADS = 12;
function meadowPlants(zone: Zone, maps: Meadow, material: (s: Shader, settings?: Settings, look?: object) => SurfaceMaterial): void {
  const r = rng('meadow'), pick = (a: number, b: number): number => a + r() * (b - a), smooth = (a: number, b: number, x: number): number => { const v = Math.min(1, Math.max(0, (x - a) / (b - a))); return v * v * (3 - 2 * v); };
  // A plant is drawn at its height, its spread with it, so short grass and tall grass are two plants: `real` is the height each is made for.
  const clump = (ring: typeof RINGS[number], real: number, tall: boolean, m: Material): Mesh => {
    const plant = new Plant();
    for (let i = 0; i < ring.blades; i++) {
      // A fan: each blade is rooted on the side it leans to, the long ones outermost and lowest.
      const out = (i * .618 + r() * .3) % 1, a = i / ring.blades * 6.283 + pick(-.4, .4), dx = Math.cos(a), dz = Math.sin(a), root = ring.spread / real * (.25 + .75 * out) * pick(.8, 1.2), high = tall ? 1.16 - out * .46 : .68 + out * .64, own = r();
      const lean = (.12 + out * .4) * (tall ? .62 : 1), half = ring.wide * (.75 + own * .6) * (tall ? .93 : 1) * (.65 + .95 * r() ** 3), rows: number[][] = [];
      for (let k = 0; k <= ring.parts; k++) {
        const t = k / ring.parts, w = half * (.03 + .97 * smooth(0, .3, t)) * (1 - smooth(.4, 1, t) ** 1.5), go = root + lean * high * t ** (1.7 + .6 * out) * (1 + .28 * out), y = high * (t - .5 * lean * lean * t * t - .2 * out * t ** 3);
        rows.push((k === ring.parts ? [0] : [-1, 1]).map((s) => plant.point(dx * go - dz * w * s / real, y, dz * go + dx * w * s / real, [-dx * .6, .8, -dz * .6], t, [w * s, y, own, out])));
      }
      plant.strip(rows);
    }
    return plant.mesh(m, `${ring.name}${tall ? 'tall ' : ''}grass`, 'aBlade');
  };
  const share = (x: number, z: number): number => smooth(.35, .65, maps.wild(x, z)), tint = (x: number, z: number): [number, number, number] => maps.blade(x, z).map((v) => v * 3) as [number, number, number];
  const near: Mesh[][] = [];
  for (const ring of RINGS) for (const tall of [false, true]) {
    const LOW = tall ? .3 : .1, HIGH = tall ? 1.7 : 1, m = material(plants.grass, { kind: tall ? 2 : 1, from: ring.from }, { side: 'double' });
    const clumps = [0, 1, 2, 3].map(() => clump(ring, tall ? 1 : .42, tall, m));
    if (!ring.from) near.push(clumps);
    zone.field(`${ring.name}${tall ? 'tall grass' : 'grass'}`, clumps, {
      // (the far ring has a map each 2 m, as flowers and seed stalks below)
      // (of the cook's coarser clumps the last is one small triangle: a fifth of the far ring got it before its 48 m)
      perM2: ring.perM2, whole: ring.whole, ...(ring.from ? { shapes: 2 } : { onPhones: { reach: 0 } }), reach: ring.reach, size: [LOW, HIGH], step: ring.from ? 2 : 1, upright: .7, tint,
      density: (x, z) => (maps.cover(x, z) - .19) / .3 * (tall ? share(x, z) : 1 - share(x, z)), tall: (x, z) => (maps.tall(x, z) - LOW) / (HIGH - LOW),
    });
  }
  // Flowers and stalks gone to seed: flat shapes that the shader stands up before the eye, each on its bent stalk, as the room does. aPart: across, up, which part (0 stalk, 1 head,
  // 2 seed stalk, 3 seed head), the point's height in the shape.
  const PETALS = [5, 5, 13, 4, 5, 3], S = .06, up = [0, 1, 0], head = [1, 1.5].map((big) => material(plants.flower, { big }, { side: 'double' }));
  const flower = (k: number): Mesh => {
    const f = new Plant(), n = PETALS[k] * 4, at = (u: number, v: number): number => f.point(u * S, 1 + v * S, 0, up, 1, [u, v, 1, 1 + v * S]);
    f.strip([[-1, 1].map((s) => f.point(s * S * .14, 0, 0, up, 0, [s * .14, 0, 0, 0])), [-1, 1].map((s) => f.point(s * S * .14, 1 - S * .6, 0, up, 1 - S, [s * .14, 1, 0, 1 - S * .6]))]);
    f.fan(at(0, 0), Array.from({ length: n }, (_, i) => { const a = i / n * 6.2832, q = .98 * (.5 + .5 * Math.abs(Math.cos(a * PETALS[k] * .5)) ** (k === 2 ? .6 : 2)); return at(Math.cos(a) * q, Math.sin(a) * q); }));
    return f.mesh(head[k === 3 ? 1 : 0], `flower ${k}`, 'aPart');
  };
  // Where the grass is tall, a third of the flowers' places are stalks gone to seed.
  const seeds = (x: number, z: number): number => (maps.wild(x, z) > .55 ? .35 : 0);
  FLOWERS.forEach((colour, k) => zone.field(`flowers ${k}`, flower(k), {
    // (six kinds are six searches of a phone's. With `onPhones` here, at the stalks and at the grass it looks through 28 to 46% fewer blocks, and pictures at five places lost no flower)
    perM2: HEADS, whole: 48, reach: 60, onPhones: { reach: 16, whole: 7.5 }, shapes: 1, size: [.1, 1.7], step: 2, tint: () => colour as [number, number, number],
    // (one flower in ten of a drift is of another kind)
    density: (x, z) => { const [thick, kindOf] = maps.drift(x, z); return thick * 1.2 * (kindOf === k ? .9 : .02) * (1 - seeds(x, z)); }, tall: (x, z) => (maps.tall(x, z) - .1) / 1.6,
  }));
  const stalk = (): Mesh => {
    const f = new Plant(), W = .15, bow = (y: number): number => -.75 + .2 * y + .6 * smooth(.35, 1, y) ** 2, at = (x: number, y: number, part: number): number => f.point(x * W, y, 0, up, y, [x, y, part, y]);
    f.strip([0, .3, .55, .75, .9, .945].map((y) => [at(bow(y) - .024, y, 2), at(bow(y) + .024, y, 2)]));
    // the head hangs from the bowed tip, in steps
    f.strip([0, .32, .36, .66, .7, 1].map((u) => { const x = .01 + .44 * u ** .7, y = .945 - .15 * u, o = .1 * (1 - .27 * Math.floor(u * 2.99)) * (1 - smooth(.86, 1, u)) * smooth(-.02, .1, u) + .02; return [at(x - .04 - .05 * (1 - u), y, 3), at(x + o, y, 3)]; }));
    return f.mesh(head[0], 'seed stalk', 'aPart');
  };
  zone.field('seed stalks', stalk(), {
    // (a map each 2 m, as the ground has a point each 2 m: 1 m only for the near ring, whose edges one stands at. The maps of all fields are 152 blocks so, not 320)
    perM2: HEADS, whole: 48, reach: 60, onPhones: { reach: 30, whole: 7.5 }, shapes: 1, size: [.42, 1.2], step: 2, tint, density: (x, z) => seeds(x, z) * Math.min(1, Math.max(0, (maps.cover(x, z) - .36) / .3)), tall: (x, z) => maps.wild(x, z),
  });
  // Grass for phones alone, of the near ring's own plants; the near ring itself isn't there. All of it stands to 15 m, in low graphics to a third of that, 5 m,
  // as many plants as the meadow had there before, and the last is gone at 60 m. Its reach stays 120 m, whose eighth is the same 15 m, for a page that doesn't know
  // `onPhones` yet. Everywhere else `whole` holds, and .1 m of it is nothing. A map each 2 m, as those of four zones have to fit.
  // They stay the last fields: what .traits says of a field goes by its place in the list.
  for (const tall of [false, true]) {
    const LOW = tall ? .3 : .1, HIGH = tall ? 1.7 : 1;
    zone.field(`${tall ? 'tall grass' : 'grass'} for phones`, near[Number(tall)], {
      perM2: 18, whole: .1, reach: 120, onPhones: { reach: 60, whole: 15 }, size: [LOW, HIGH], step: 2, upright: .7, tint,
      density: (x, z) => (maps.cover(x, z) - .19) / .3 * (tall ? share(x, z) : 1 - share(x, z)), tall: (x, z) => (maps.tall(x, z) - LOW) / (HIGH - LOW),
    });
  }
}
