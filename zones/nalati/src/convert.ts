// Turns what the room built into what the engine can carry. The room draws by the camera (three builds of a tree, grass in rings);
// here every tree, rock and bush stands once, from its best build, and the engine does the rest.
import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, Object3D, Quaternion, Vector3, type Material, type ShaderMaterial, type Texture } from 'three';
import { cutCards, far, kind, leaves, solid, surface, throwsShade, type Shader, type SurfaceMaterial, type Zone } from '@engine2/sdk';
import * as land from '../shaders/land.ts';
import * as plants from '../shaders/plants.ts';
import * as things from '../shaders/things.ts';
import type { buildRoom } from './build-room.ts';
import { FLOWERS, bled, type Meadow } from './maps.ts';
import { CLIFF_NAMES } from './room/world/cliffs.ts';
import { rockKit } from './room/world/rocks.ts';
import { rng } from './chance.ts';
import { HALF_ROAD, isMain, travel } from './travel.ts';
import { LAKE_Y, ROADS } from './room/world/layout.ts';
import { DAY } from '../shaders/common.ts';
import { roomGrade } from './grade.ts';
import { halved } from './far-cards.ts';
import { placed } from './placed.ts';
import { plainRock } from './plain-rock.ts';
import { vapours } from './vapours.ts';

type Room = Awaited<ReturnType<typeof buildRoom>>;
type Settings = Record<string, any>;
/** What nobody misses from far away. Ferns alone were a fifth of the zone's weight at 1 km.
 *  Not shrubs, junipers and rocks: what is told to leave stays in full detail until it goes, and the cook makes those cheap by itself. */
const LEAVES: Record<string, { gone: number; thin: number }> = {
  ...Object.fromEntries(['fern', 'herb', 'reeds', 'ledge grass', 'fallen blocks'].map((name) => [name, { thin: 250, gone: 500 }])),
};
/** A full crown and its trunk leave between these distances. The room's own far tree, crossed cards cut along their picture, stands inside them from the start. The shader hides it only
 *  as near as the engine runs a zone's shaders on every screen (27 m at least detail): further off it draws painted points, and what hides there shows.
 *  The cook closes its cards to a shape of four triangles, a spruce's by 2 km and a broad tree's by 4, so it never has to leave. */
const FULL = { thin: 180, gone: 430 }, FAR_SHOWN = 24;
/** A full cliff leaves, and how many points the plain one has that stays. */
const CLIFF = { thin: 250, gone: 500 }, SINKS = { thin: 250, gone: 400 }, SKYLINE = 80, PLAIN = 140, ROCK = { thin: 130, gone: 300 }, ROCK_LAST = { thin: 600, gone: 1100 };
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
  const add = (name: string, g: BufferGeometry, m: Material): Mesh => { const mesh = new Mesh(g, m); mesh.name = name; world.add(mesh); tell(name, g.index!.count / 3, 1); return mesh; };
  const inside = (x: number, z: number, by = 0): boolean => Math.abs(x) < HALF - by && Math.abs(z) < HALF - by;
  const copies = (name: string, g: BufferGeometry, m: Material, at: readonly Matrix4[], tint?: (i: number, c: Color) => Color): InstancedMesh | null => {
    const kept = at.map((x, i) => [x, i] as const).filter(([x]) => inside(x.elements[12], x.elements[14]));
    if (!kept.length) return null;
    if (process.env.NALATI_EDGE) overEdge(name, g, kept.map(([x]) => x));
    const mesh = new InstancedMesh(g, m, kept.length), c = new Color();
    kept.forEach(([x, i], k) => { mesh.setMatrixAt(k, x); if (tint) mesh.setColorAt(k, tint(i, c)); });
    mesh.name = name; world.add(mesh); tell(name, g.index!.count / 3, kept.length);
    if (travel.on && LEAVES[name]) far(mesh, 'none', LEAVES[name]);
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
    const look = (more: Settings): SurfaceMaterial => material(plants.leaf, { base: cut[tree.atlas], detail: map(`${tree.atlas}_nrm`), bend, ...more, ...(conifer ? { thin: .3, wrap: .45, limb: .05, flutter: .012, snowy: 1 } : { thin: .75, wrap: .5, limb: .09, flutter: .03 }) }, { side: 'double', alpha: 'mask', cutoff: .42 });
    const m = copies('leaves', crown, look({}), at, tint);
    if (m) kind(m, 'tree');
    const b = copies('wood', plain(wood, 'aColor', ['uv', 'aTree']), material(plants.bark, { base: map(`bark_${tree.bark}_base`), detail: map(`bark_${tree.bark}_nrm`), bend, limb: conifer ? .05 : .09 }), at, tint);
    if (b) kind(b, 'tree');
    if (!travel.on || !m || !b) return;
    far(m, 'none', FULL); far(b, 'none', FULL);
    const cards = plain(tree.levels[2].leaf, 'aColor', ['uv', 'aTree']), rest = copies('far trees', leaves(conifer ? cards : halved(cards), { islands: true }), cutCards(look({ shown: FAR_SHOWN })), at, tint);
    if (rest) throwsShade(kind(rest, 'tree'), false);
  });
  // ---- reeds and lying rocks ----
  copies('reeds', plain((S[6].chunks[0].hi[0] ?? S[6].chunks[0].lo[0]).geometry, 'aColor', ['aData']), material(things.paint, { sway: .16, wrap: .7, sheen: .35, brush: 0 }, { side: 'double' }), matrices(S[6]));
  const kit = rockKit()!, stone = material(land.rock), rocky = new Map<string, BufferGeometry>();
  const rock = (name: string): BufferGeometry => { let g = rocky.get(name); if (!g) { const k = (kit as any)[name]; rocky.set(name, (g = plain(k.near ?? k.mid, 'aColor'))); } return g; };
  for (const v of [0, 1, 2]) {      // boulders, slabs and blocks
    const full = rockOf(S[7 + v]), at = matrices(S[7 + v]), rocks = copies('rocks', full, stone, at);
    if (!rocks) continue;
    kind(rocks, 'rock');
    if (!travel.on) continue;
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
  const whole = !!process.env.NALATI_WHOLE, height = (x: number, z: number): number => (inside(x, z, 1) ? w.zone.heightAt(x, z) : -Infinity);   // (no ground past the edge to hide anything)
  // They have no backs. Those that stand along the zone's edge are seen from the road behind them as well.
  const both = material(land.rock, {}, { side: 'double' }), RIM = 16;
  // The walls on the outer face, where the mountains end at the border, stand there only near by: the land is painted as the same rock and has the
  // big folds itself. They sink into it one by one, for each wall's origin is in the hill. The highest stay to the end, for they are the skyline.
  const outer = (m: Matrix4): boolean => {
    if (!travel.on) return false;
    const x = m.elements[12], z = m.elements[14], wide = Math.abs(x) > Math.abs(z), sx = wide ? Math.sign(x) : 0, sz = wide ? 0 : Math.sign(z);
    return !inside(x, z, 60) && w.zone.heightAt(x - sx * 5, z - sz * 5) - w.zone.heightAt(x + sx * 5, z + sz * 5) > 5;
  };
  const crest = (m: Matrix4): number => m.elements[13] + 8 - Math.max(...[0, 4, 8, 12, 16].map((r) => { const x = m.elements[12], z = m.elements[14], k = 1 - r / (Math.hypot(x, z) || 1); return w.zone.heightAt(x * k, z * k); }));
  const face: Matrix4[] = w.cliffs.sets.flatMap((s: any) => s.places.map((p: any) => p.m)).filter((m: Matrix4) => inside(m.elements[12], m.elements[14]) && outer(m));
  const skyline = new Set(face.filter((m) => m.elements[13] > 25 && crest(m) > 0).sort((a, b) => crest(b) - crest(a)).slice(0, SKYLINE)), sinks = new Set(face.filter((m) => !skyline.has(m)));
  if (process.env.NALATI_COUNT) console.log(`rock walls: ${face.length} on the outer face, ${skyline.size} of them stay to the end`);
  for (const s of w.cliffs.sets) for (const part of travel.on ? ['own', 'rim', 'sinks', 'skyline'] : ['own', 'rim']) {
    const rim = part !== 'own', list = s.places.map((p: any) => p.m).filter((m: Matrix4) => inside(m.elements[12], m.elements[14])
      && (part === 'sinks' ? sinks.has(m) : part === 'skyline' ? skyline.has(m) : !sinks.has(m) && !skyline.has(m) && inside(m.elements[12], m.elements[14], RIM) !== rim));
    const wall = CLIFF_NAMES.some(name => s.near.geometry === kit[name]?.near);
    if (list.length) for (const { g, at } of unburied(plain(s.near.geometry, 'aColor'), list, whole ? 0 : rim ? 4 : 8, height)) {
      const full = copies(part === 'sinks' ? 'outer cliffs' : 'cliffs', g, rim ? both : stone, at);
      if (full && wall) kind(full, 'rock');
      if (!full || !travel.on) continue;
      if (part === 'sinks') { far(full, 'none', SINKS); continue; }
      // A cliff leaves, and a plain rock stays in its place.
      far(full, 'none', CLIFF); const rest = copies('far cliffs', await plainRock(g, part === 'skyline' ? 35 : PLAIN), rim ? both : stone, at); if (rest) throwsShade(rest, false);
    }
  }
  // (the room never draws these from more than its middle build)
  copies('fallen blocks', plain((kit as any).block.mid, 'aColor'), stone, w.cliffs.talusAt.map((t: any) => t.m));
  const crag = w.cliffs.crag, peak = add('crag', plain(crag.full ?? crag.blocks, 'aColor'), material(land.rock, { granite: 1 })); peak.position.copy(crag.mesh.position);
  copies('ledge grass', tuft(plain(kit.tuft!.mid, 'aColor')), material(plants.grass, {}, { side: 'double' }), w.cliffs.tuftAt.map((t: any) => t.m));
  function tuft(g: BufferGeometry): BufferGeometry {
    const c = g.attributes.color as BufferAttribute;
    for (let i = 0; i < c.count; i++) { const t = c.getY(i), k = Math.min(1, t / .9); c.setXYZW(i, 3 * (.025 + .12 * k), 3 * (.036 + .16 * k), 3 * (.012 + .03 * k), t); }
    return g;
  }
  // ---- bushes ----
  const by: Record<string, any[]> = {}; for (const c of w.bushes.chunks.values()) for (const [piece, list] of c) (by[piece] ??= []).push(...list);
  for (const [piece, all] of Object.entries(by)) {
    const list = all.filter((b) => !onRoad(b.x, b.z, b.size));
    const g = plain(w.bushes.draws.get(`${piece}near`).geo, null, ['uv', 'aKit']), up = new Vector3(0, 1, 0);
    copies(piece, g, material(plants.bush, {}, { side: 'double', alpha: 'mask', cutoff: .5 }), list.map((b) => new Matrix4().compose(new Vector3(b.x, b.y, b.z), new Quaternion().setFromAxisAngle(up, b.yaw), new Vector3(b.size, b.size, b.size))), (i, c) => c.setRGB(list[i].tint, list[i].rnd, list[i].canopy));
  }

  // ---- what is left: camps, props, cloth, the barrow and the water, by the program each was drawn with ----
  // The barrow under the mounds is a place of its own: no sun, no sky, and torchlight the room baked into its stone.
  const barrow = zone.space('barrow', { box: [100, -34, 15, 186, 12, 106] }), under = barrow.part('barrow');
  barrow.sun(null); barrow.sky({ zenith: '#000000', horizon: '#000000', ground: '#000000' }); barrow.fog({ colour: new Color(.02, .018, .04), density: .002 });
  barrow.ambient(new Color(.5, .34, .22), new Color(.2, .13, .09)); barrow.exposure(DAY.exposure); barrow.grade((c) => roomGrade(c));
  scene.updateMatrixWorld(true);
  scene.traverse((o: any) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const u = (o.material as ShaderMaterial).uniforms ?? {}, a = o.geometry.attributes, defines = (o.material as ShaderMaterial).defines ?? {};
    const put = (name: string, g: BufferGeometry, m: Material): void => { const mesh = add(name, openMiddle(g.applyMatrix4(o.matrixWorld)), m); if (name === 'barrow') under.add(mesh); };
    if (o === w.props.barrowDoor || o === (room.barrow as any).goldDoor) { door(o, u); return; }
    if (u.uLamp) put('barrow', plain(o.geometry, 'aColor', ['aData']), material(things.cave, { laid: 'MASONRY' in defines ? 1 : 0 }, { fog: false }));
    else if (a.aKit && a.aColor) put('camp', plain(o.geometry, 'aColor', ['uv', 'aKit']), material(things.camp));
    else if (a.aData && u.uBrush) put(u.uSway.value ? 'cloth' : 'props', plain(o.geometry, 'aColor', ['aData']), material(things.paint, { sway: u.uSway.value, wrap: u.uWrap.value, sheen: u.uSheen.value, brush: u.uBrush.value.x, scale: u.uBrush.value.y, glow: u.uEmissive.value }, { side: o.material.side === 2 ? 'double' : 'front' }));
    else if (u.uMode) water(o, u);
  });
  const straw = material(things.paint, { wrap: .4, brush: .2, scale: 3 }), fleece = material(things.paint, { wrap: .3, brush: .05, scale: 3, sheen: .4 });
  for (const p of await placed((x, z) => w.ground(x, z))) copies(p.name, p.look === 'straw' ? plain(p.geometry, 'aColor', ['aData']) : p.geometry, p.look === 'straw' ? straw : fleece, p.at);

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
    add('water', g, material(mode === 2 ? land.fall : land.water, mode === 2 ? {} : { ...set, brook: mode, shut: mode === 0 && Math.abs(src.getY(0) - LAKE_Y) < .5 ? 1 : 0 }, { alpha: 'blend', side: 'double' }));
  }

  vapours(zone, barrow, room, material, (g, m) => tell('smoke and fire', g.index!.count / 3, 1));
  meadowPlants(zone, maps, material(plants.grass, {}, { side: 'double' }));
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
/** Travel: no bush grows into a main road. */
function onRoad(x: number, z: number, size: number): boolean {
  const q = { d: 0, s: 0 };
  return travel.on && ROADS.some((r) => isMain(r.id) && r.field.query(x, z, q) && q.d < HALF_ROAD + Math.min(3, size));
}
/** Travel: nothing stands in the middle of the crossing (in the full version, a low ring of stones). */
function openMiddle(g: BufferGeometry): BufferGeometry {
  if (!travel.on) return g;
  const P = g.attributes.position, I = g.index!.array, near = (i: number): boolean => Math.hypot(P.getX(i), P.getZ(i)) < 3, keep: number[] = [];
  for (let t = 0; t < I.length; t += 3) if (!(near(I[t]) && near(I[t + 1]) && near(I[t + 2]))) keep.push(I[t], I[t + 1], I[t + 2]);
  if (keep.length < I.length) g.setIndex(new BufferAttribute(Uint32Array.from(keep), 1));
  return g;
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

/** One plant from curved strips: every point has a colour (three times too bright, for the field's dark tint) and how far up it is. */
class Plant {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private i: number[] = [];
  blade(x: number, z: number, tall: number, wide: number, lean: number, turn: number, tone: readonly number[], tip: readonly number[], parts = 3): void {
    const dx = Math.cos(turn), dz = Math.sin(turn), base = this.p.length / 3;
    for (let k = 0; k <= parts; k++) {
      const t = k / parts, w = wide * (.1 + .9 * Math.min(1, t / .3)) * (1 - Math.max(0, (t - .4) / .6) ** 1.5), out = lean * tall * t * t, y = tall * (t - .35 * Math.min(1, lean * lean) * t * t), col = tone.map((v, q) => v + (tip[q] - v) * t);
      for (const s of k === parts ? [0] : [-1, 1]) { this.p.push(x + dx * out - dz * w * s, y, z + dz * out + dx * w * s); this.n.push(-dx * .6, .8, -dz * .6); this.c.push(...col, t); }
      if (k) { const a = base + (k - 1) * 2; if (k === parts) this.i.push(a, a + 1, a + 2); else this.i.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  }
  /** A round head of petals, a little domed, so it shows from the side too. */
  head(x: number, y: number, z: number, r: number, petals: number, tone: readonly number[], heart: readonly number[]): void {
    const mid = this.p.length / 3; this.p.push(x, y, z); this.n.push(0, 1, 0); this.c.push(...heart, 1);
    for (let k = 0; k < petals * 2; k++) { const a = k / petals * Math.PI, q = k % 2 ? r * .55 : r; this.p.push(x + Math.cos(a) * q, y - q * .45, z + Math.sin(a) * q); this.n.push(0, 1, 0); this.c.push(...tone, 1); this.i.push(mid, mid + 1 + (k + 1) % (petals * 2), mid + 1 + k); }
  }
  mesh(m: Material, name: string): Mesh {
    const g = new BufferGeometry(), put = (k: string, a: number[], n: number): void => void g.setAttribute(k, new BufferAttribute(Float32Array.from(a), n));
    put('position', this.p, 3); put('normal', this.n, 3); put('color', this.c, 4); g.setIndex(this.i); g.name = name;
    const mesh = new Mesh(g, m); mesh.name = name; return mesh;
  }
}
/** Blades to a clump, and clumps to a square metre: the room has 150 blades a square metre near the eye. */
const BLADES = 9, CLUMPS = 18, REACH = 120;
function meadowPlants(zone: Zone, maps: Meadow, m: Material): void {
  const r = rng('meadow'), pick = (a: number, b: number): number => a + r() * (b - a);
  // A plant is drawn at its height, its width with it, so short grass and tall grass are two plants: `real` is the height each is made for.
  const clump = (k: number, real: number, tall: boolean): Mesh => {
    const plant = new Plant(), way = pick(0, 6.28), hue = (k + .5) / 5;
    for (let i = 0; i < BLADES; i++) {
      // A fan: each blade is rooted on the side it leans to, the long ones outermost. Yellow-green to blue-green by the clump, a few gone to straw.
      const out = r(), a = i / BLADES * 6.28 + pick(-.4, .4), d = .19 / real * Math.sqrt(out), straw = r() < (tall ? .16 : .05), v = pick(.8, 1.15), broad = r() ** 3;
      const tone = (straw ? [1.5, 1.1, 1.0] : [1.1 - .26 * hue, 1.02 - .04 * hue, .74 + .36 * hue]).map((x) => x * v), tip = straw ? tone.map((x) => x * 1.2) : [tone[0] * 1.3 + .1, tone[1] * 1.24 + .1, tone[2] * .92];
      plant.blade(Math.cos(a) * d, Math.sin(a) * d, tall ? 1.16 - out * .46 : .85 + out * .7, .019 * (.7 + 1.0 * broad) * (tall ? .75 : 1) / real, (tall ? .3 : .45) + out * (tall ? .4 : .65), r() < .75 ? a + pick(-.3, .3) : way, tone, tip, tall ? 4 : 3);
    }
    return plant.mesh(m, `${tall ? 'tall ' : ''}grass ${k}`);
  };
  const share = (x: number, z: number): number => { const v = Math.min(1, Math.max(0, (maps.wild(x, z) - .35) / .3)); return v * v * (3 - 2 * v); }, tint = (x: number, z: number): [number, number, number] => maps.blade(x, z).map((v) => v * 3) as [number, number, number];
  for (const tall of [false, true]) {
    const LOW = tall ? .3 : .1, HIGH = tall ? 1.7 : 1;
    zone.field(tall ? 'tall grass' : 'grass', [0, 1, 2, 3].map((k) => clump(k, tall ? 1 : .42, tall)), {
      perM2: CLUMPS, reach: REACH, size: [LOW, HIGH], step: 1, upright: .7, tint,
      density: (x, z) => (maps.cover(x, z) - .19) / .3 * (tall ? share(x, z) : 1 - share(x, z)), tall: (x, z) => (maps.tall(x, z) - LOW) / (HIGH - LOW),
    });
  }
  // Between the drifts a few stand alone, of any kind: this share of the thickest. From 23 m on fewer and fewer are drawn; the room has its flowers whole to 44 m.
  const STRAYS = .02;
  // Heads this wide in metres, on a stalk made for .5 m.
  const SIZE = [.036, .042, .046, .056, .04, .038], PETALS = [5, 5, 9, 4, 5, 3];
  FLOWERS.forEach((colour, k) => {
    const plant = (): Mesh => { const f = new Plant(), h = pick(.95, 1.15), t = colour.map((v) => v * 3); f.blade(0, 0, h, .006, .15, pick(0, 6.28), [.2, .45, .12], [.3, .6, .2], 2); f.head(.13, h * .95, 0, SIZE[k] * 2, PETALS[k], t, k === 3 ? [.15, .12, .1] : [2.4, 1.1, .1]); return f.mesh(m, `flower ${k}`); };
    zone.field(`flowers ${k}`, [plant(), plant()], { perM2: 12, reach: 180, size: [.25, 1.3], step: 1, density: (x, z) => { const [thick, kindOf] = maps.drift(x, z); return (kindOf === k ? thick * 1.2 : 0) + (maps.stray(x, z) === k ? STRAYS : 0); }, tall: (x, z) => (maps.tall(x, z) * 1.15 + .06 - .25) / 1.05 });
  });
}
