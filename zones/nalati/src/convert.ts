// Turns what the room built into what the engine can carry. The room draws by the camera (three builds of a tree, grass in rings);
// here every tree, rock and bush stands once, from its best build, and the engine does the rest.
import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, Object3D, Quaternion, Vector3, type Material, type ShaderMaterial, type Texture } from 'three';
import { kind, leaves, surface, type Shader, type SurfaceMaterial, type Zone } from '@engine2/sdk';
import * as land from '../shaders/land.ts';
import * as plants from '../shaders/plants.ts';
import * as things from '../shaders/things.ts';
import type { buildRoom } from './build-room.ts';
import { FLOWERS, type Meadow } from './maps.ts';
import { rockKit } from './room/world/rocks.ts';
import { rng } from './chance.ts';

type Room = Awaited<ReturnType<typeof buildRoom>>;
type Settings = Record<string, any>;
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

export function convert(room: Room, zone: Zone, maps: Meadow, world: Object3D): Report {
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
    const mesh = new InstancedMesh(g, m, kept.length), c = new Color();
    kept.forEach(([x, i], k) => { mesh.setMatrixAt(k, x); if (tint) mesh.setColorAt(k, tint(i, c)); });
    mesh.name = name; world.add(mesh); tell(name, g.index!.count / 3, kept.length);
    return mesh;
  };
  const matrices = (s: any): Matrix4[] => s.chunks.flatMap((c: any) => { const im = (c.lo[0] ?? c.hi[0]) as InstancedMesh; return Array.from({ length: im.count }, (_, i) => { const m = new Matrix4(); im.getMatrixAt(i, m); return m; }); });

  // ---- trees: the near build of each, its wood and its loose leaves apart ----
  const KINDS = ['spruce', 'spruce-b', 'spruce-c', 'poplar', 'poplar-b', 'elm'], S = w.flora.scatters;
  KINDS.forEach((name, k) => {
    const tree = trees.trees[name], { wood, leaf } = tree.levels[0], conifer = tree.atlas === 'conifer', at = matrices(S[k]), map = (n: string): Texture => trees.maps[n].value;
    const tall = at.reduce((s, m) => s + new Vector3().setFromMatrixColumn(m, 1).length(), 0) / at.length, bend = tall * (conifer ? .035 : .07);
    const tint = (i: number, c: Color): Color => {
      const e = at[i].elements, a = hash(e[12] * .37, e[14] * .37), b = hash(e[14] * .91 + 3, e[12] * .91 + 3), v = 1 + (a - .5) * .34, q = (b - .5) * .5;
      return c.setRGB(v * (1 + .12 * q), v, v * (1 - .2 * q));
    };
    const crown = plain(leaf, 'aColor', ['uv', 'aTree']);
    const m = copies('leaves', crown, material(plants.leaf, { base: map(`${tree.atlas}_base`), detail: map(`${tree.atlas}_nrm`), bend, ...(conifer ? { thin: .3, wrap: .45, limb: .05, flutter: .012, snowy: 1 } : { thin: .75, wrap: .5, limb: .09, flutter: .03 }) }, { side: 'double', alpha: 'mask', cutoff: .42 }), at, tint);
    if (m) kind(m, 'tree');
    const b = copies('wood', plain(wood, 'aColor', ['uv', 'aTree']), material(plants.bark, { base: map(`bark_${tree.bark}_base`), detail: map(`bark_${tree.bark}_nrm`), bend, limb: conifer ? .05 : .09 }), at, tint);
    if (b) kind(b, 'tree');
  });
  void leaves;
  // ---- reeds and lying rocks ----
  copies('reeds', plain((S[6].chunks[0].hi[0] ?? S[6].chunks[0].lo[0]).geometry, 'aColor', ['aData']), material(things.paint, { sway: .16, wrap: .7, sheen: .35, brush: 0 }, { side: 'double' }), matrices(S[6]));
  const kit = rockKit()!, stone = material(land.rock), rocky = new Map<string, BufferGeometry>();
  const rock = (name: string): BufferGeometry => { let g = rocky.get(name); if (!g) { const k = (kit as any)[name]; rocky.set(name, (g = plain(k.near ?? k.mid, 'aColor'))); } return g; };
  ['boulder', 'slab', 'block'].forEach((_n, v) => copies('rocks', rockOf(S[7 + v]), stone, matrices(S[7 + v])));
  function rockOf(s: any): BufferGeometry {
    const far = (s.chunks[0].lo[0] ?? s.chunks[0].hi[0]).geometry, name = Object.keys(kit).find((k) => Object.values((kit as any)[k]).includes(far));
    if (!name) throw new Error('nalati: a scattered rock is not in the kit');
    return rock(name);
  }
  // ---- cliffs, scree, fallen blocks, the crag, and grass on the ledges ----
  for (const s of w.cliffs.sets) copies('cliffs', plain(s.near.geometry, 'aColor'), stone, s.places.map((p: any) => p.m));
  copies('fallen blocks', rock('block'), stone, w.cliffs.talusAt.map((t: any) => t.m));
  const crag = w.cliffs.crag, peak = add('crag', plain(crag.full ?? crag.blocks, 'aColor'), material(land.rock, { granite: 1 })); peak.position.copy(crag.mesh.position);
  copies('ledge grass', tuft(plain(kit.tuft!.mid, 'aColor')), material(plants.grass, {}, { side: 'double' }), w.cliffs.tuftAt.map((t: any) => t.m));
  function tuft(g: BufferGeometry): BufferGeometry {
    const c = g.attributes.color as BufferAttribute;
    for (let i = 0; i < c.count; i++) { const t = c.getY(i), k = Math.min(1, t / .9); c.setXYZW(i, 3 * (.025 + .12 * k), 3 * (.036 + .16 * k), 3 * (.012 + .03 * k), t); }
    return g;
  }
  // ---- bushes ----
  const by: Record<string, any[]> = {}; for (const c of w.bushes.chunks.values()) for (const [piece, list] of c) (by[piece] ??= []).push(...list);
  for (const [piece, list] of Object.entries(by)) {
    const g = plain(w.bushes.draws.get(`${piece}near`).geo, null, ['uv', 'aKit']), up = new Vector3(0, 1, 0);
    copies(piece, g, material(plants.bush, {}, { side: 'double', alpha: 'mask', cutoff: .5 }), list.map((b) => new Matrix4().compose(new Vector3(b.x, b.y, b.z), new Quaternion().setFromAxisAngle(up, b.yaw), new Vector3(b.size, b.size, b.size))), (i, c) => c.setRGB(list[i].tint, list[i].rnd, list[i].canopy));
  }

  // ---- what is left: camps, props, cloth, the barrow and the water, by the program each was drawn with ----
  const under = new Group(); under.name = 'barrow'; world.add(under);
  scene.updateMatrixWorld(true);
  scene.traverse((o: any) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const u = (o.material as ShaderMaterial).uniforms ?? {}, a = o.geometry.attributes, defines = (o.material as ShaderMaterial).defines ?? {};
    const put = (name: string, g: BufferGeometry, m: Material): void => { const mesh = add(name, g.applyMatrix4(o.matrixWorld), m); if (name === 'barrow') under.add(mesh); };
    if (u.uLamp) put('barrow', plain(o.geometry, 'aColor', ['aData']), material(things.cave, { laid: 'MASONRY' in defines ? 1 : 0 }));
    else if (a.aKit && a.aColor) put('camp', plain(o.geometry, 'aColor', ['uv', 'aKit']), material(things.camp));
    else if (a.aData && u.uBrush) put(u.uSway.value ? 'cloth' : 'props', plain(o.geometry, 'aColor', ['aData']), material(things.paint, { sway: u.uSway.value, wrap: u.uWrap.value, sheen: u.uSheen.value, brush: u.uBrush.value.x, scale: u.uBrush.value.y, glow: u.uEmissive.value }, { side: o.material.side === 2 ? 'double' : 'front' }));
    else if (u.uMode) water(o, u);
  });

  function water(o: Mesh, u: Settings): void {
    const zoneAt = (x: number, z: number): number => w.zone.heightAt(x, z), mode = u.uMode.value, set = { shallow: u.uShallow.value, deep: u.uDeep.value, clear: u.uClear.value, speed: u.uSpeed.value };
    const src = o.geometry.attributes.position, flow = o.geometry.attributes.aFlow, pos: number[] = [], uv: number[] = [], extra: number[] = [], index: number[] = [];
    if (mode === 0) {
      // A sheet of the ground's own 2 m squares, only where there is water in them.
      const y = src.getY(0), dir = new Vector3(flow.getX(0), 0, flow.getZ(0)).normalize(), at = new Map<string, number>(), basin = u.uBasin.value as Vector3;
      const x0 = Math.max(-HALF, Math.floor(src.getX(0) / 2) * 2), x1 = Math.min(HALF, src.getX(1)), z0 = Math.max(-HALF, Math.floor(src.getZ(0) / 2) * 2), z1 = Math.min(HALF, src.getZ(2));
      const corner = (x: number, z: number): number => {
        const k = `${x} ${z}`; let i = at.get(k);
        if (i === undefined) { at.set(k, (i = pos.length / 3)); pos.push(x, y, z); uv.push(x * dir.x + z * dir.z, -x * dir.z + z * dir.x); extra.push(Math.min(9, y - zoneAt(x, z))); }
        return i;
      };
      for (let z = z0; z < z1; z += 2) for (let x = x0; x < x1; x += 2) {
        if (basin.z > 0 && Math.hypot(x + 1 - basin.x, z + 1 - basin.y) > basin.z) continue;
        if (Math.min(zoneAt(x, z), zoneAt(x + 2, z), zoneAt(x, z + 2), zoneAt(x + 2, z + 2)) > y) continue;
        const a = corner(x, z), b = corner(x + 2, z), c = corner(x, z + 2), d = corner(x + 2, z + 2); index.push(a, c, b, b, c, d);
      }
    } else for (let i = 0; i < src.count; i++) {
      pos.push(src.getX(i), src.getY(i), src.getZ(i));
      if (mode === 1) { uv.push(flow.getY(i), o.geometry.attributes.aAcross.getX(i)); extra.push(src.getY(i) - zoneAt(src.getX(i), src.getZ(i)) - .05); }
      else { uv.push(flow.getX(i), flow.getY(i)); extra.push(flow.getZ(i)); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2));
    g.setAttribute(mode === 2 ? 'aDown' : 'aDepth', new BufferAttribute(Float32Array.from(extra), 1)); g.setIndex(index.length ? index : [...(o.geometry.index!.array as ArrayLike<number> as number[])]); g.computeVertexNormals();
    add('water', g, material(mode === 2 ? land.fall : land.water, mode === 2 ? {} : set, { alpha: 'blend', side: 'double' }));
  }

  meadowPlants(zone, maps, material(plants.grass, {}, { side: 'double' }));
  return report;
}
const fract = (v: number): number => v - Math.floor(v);
const hash = (x: number, y: number): number => { let a = fract(x * .1031), b = fract(y * .1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fract((a + b) * c); };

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
  /** A round head of petals, tipped towards the light. */
  head(x: number, y: number, z: number, r: number, petals: number, tone: readonly number[], heart: readonly number[]): void {
    const mid = this.p.length / 3; this.p.push(x, y, z); this.n.push(0, 1, 0); this.c.push(...heart, 1);
    for (let k = 0; k < petals * 2; k++) { const a = k / petals * Math.PI, q = k % 2 ? r * .55 : r; this.p.push(x + Math.cos(a) * q, y + r * .35, z + Math.sin(a) * q); this.n.push(0, 1, 0); this.c.push(...tone, 1); this.i.push(mid, mid + 1 + (k + 1) % (petals * 2), mid + 1 + k); }
  }
  mesh(m: Material, name: string): Mesh {
    const g = new BufferGeometry(), put = (k: string, a: number[], n: number): void => void g.setAttribute(k, new BufferAttribute(Float32Array.from(a), n));
    put('position', this.p, 3); put('normal', this.n, 3); put('color', this.c, 4); g.setIndex(this.i); g.name = name;
    const mesh = new Mesh(g, m); mesh.name = name; return mesh;
  }
}
/** Blades to a clump, and clumps to a square metre: the room has 150 blades near the eye. */
const BLADES = 9, CLUMPS = 15, REACH = 120;
function meadowPlants(zone: Zone, maps: Meadow, m: Material): void {
  const r = rng('meadow'), pick = (a: number, b: number): number => a + r() * (b - a);
  const clump = (k: number): Mesh => {
    const plant = new Plant(), way = pick(0, 6.28);
    for (let i = 0; i < BLADES; i++) {
      // Yellow-green to blue-green by the clump, a few blades gone to straw.
      const a = pick(0, 6.28), d = .13 * Math.sqrt(r()), straw = r() < .06, hue = k / 3, v = pick(.75, 1.1), tone = straw ? [1.5, 1.1, 1.0].map((x) => x * v) : [1.1 - .26 * hue, 1.02 - .04 * hue, .74 + .36 * hue].map((x) => x * v);
      const tip = straw ? tone.map((x) => x * 1.2) : [tone[0] * 1.3 + .1, tone[1] * 1.24 + .1, tone[2] * .92];
      plant.blade(Math.cos(a) * d, Math.sin(a) * d, pick(.62, 1.2), pick(.009, .02), pick(.25, .75), r() < .5 ? a + pick(-.7, .7) : way + pick(-.6, .6), tone, tip);
    }
    return plant.mesh(m, `grass ${k}`);
  };
  const LOW = .12, HIGH = 1.6;
  zone.field('grass', [0, 1, 2, 3].map(clump), {
    perM2: CLUMPS, reach: REACH, size: [LOW, HIGH], step: 1, upright: .7,
    density: (x, z) => (maps.cover(x, z) - .19) / .3, tall: (x, z) => (maps.tall(x, z) - LOW) / (HIGH - LOW), tint: (x, z) => maps.blade(x, z).map((v) => v * 3),
  });
  const SIZE = [.022, .03, .028, .04, .026, .022], PETALS = [5, 5, 9, 4, 5, 3];
  FLOWERS.forEach((colour, k) => {
    const plant = (): Mesh => { const f = new Plant(), h = pick(.85, 1.1), t = colour.map((v) => v * 3); f.blade(0, 0, h, .006, .15, pick(0, 6.28), [.2, .45, .12], [.3, .6, .2], 2); f.head(0, h * .98, 0, SIZE[k] * 2, PETALS[k], t, k === 3 ? [.15, .12, .1] : [2.4, 1.1, .1]); return f.mesh(m, `flower ${k}`); };
    zone.field(`flowers ${k}`, [plant(), plant()], { perM2: 9, reach: 80, size: [.2, .9], step: 1, density: (x, z) => { const [thick, kindOf] = maps.drift(x, z); return kindOf === k ? thick * .9 : 0; }, tall: (x, z) => (maps.tall(x, z) * 1.05 - .15) / .75 });
  });
}
