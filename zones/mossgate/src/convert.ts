// Turns what the room built into what the engine can carry. The room swaps plants for plainer ones by distance and keeps its grass round the camera;
// here every plant stands once, from its best build, the grass is a field, and the engine does the rest.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, type Material, type Object3D, type ShaderMaterial, type Texture } from 'three';
import { far, kind, surface, type Shader, type SurfaceMaterial, type Zone } from '@engine2/sdk';
import * as air from '../shaders/air.ts';
import * as landing from '../shaders/land.ts';
import * as plants from '../shaders/plants.ts';
import * as things from '../shaders/things.ts';
import type { buildRoom } from './build-room.ts';
import type { Land } from './maps.ts';
import { Boar } from './room/art/mounts.ts';
import { streamRibbon } from './room/render/water.ts';
import { CELL } from './room/world/heights.ts';
import { BOG_WATER_Y, MILLPOND_Y, P, POND_Y, TARN_Y } from './room/world/layout.ts';

type Room = ReturnType<typeof buildRoom>;
const HALF = 250;
export interface Report { [what: string]: { shapes: number; copies: number; triangles: number } }

/** A plain copy of a geometry with only the attributes named (and how many numbers each has), as ordinary numbers. A missing one is filled with nothing, a missing colour with white. */
function plain(g: BufferGeometry, tint: Color | null, keep: Record<string, number> = {}): BufferGeometry {
  const out = new BufferGeometry(), count = g.getAttribute('position').count;
  const put = (name: string, size: number, from: string, empty: number): void => {
    const a = g.getAttribute(from), v = new Float32Array(count * size).fill(empty);
    if (a) for (let i = 0; i < count; i++) for (let j = 0; j < Math.min(size, a.itemSize); j++) v[i * size + j] = a.getComponent(i, j);
    out.setAttribute(name, new BufferAttribute(v, size));
  };
  put('position', 3, 'position', 0); put('normal', 3, 'normal', 0);
  if (tint) { put('color', 3, 'color', 1); const c = out.attributes.color.array as Float32Array; if (tint.r !== 1 || tint.g !== 1 || tint.b !== 1) for (let i = 0; i < count; i++) { c[i * 3] *= tint.r; c[i * 3 + 1] *= tint.g; c[i * 3 + 2] *= tint.b; } }
  for (const [name, size] of Object.entries(keep)) put(name, size, name, 0);
  out.setIndex(new BufferAttribute(g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: count }, (_v, i) => i), 1));
  return out;
}
/** Every triangle on its own points, lit flat. */
const faceted = (g: BufferGeometry): BufferGeometry => { const f = g.toNonIndexed(); f.computeVertexNormals(); f.setIndex([...Array(f.attributes.position.count).keys()]); return f; };

export function convert(room: Room, zone: Zone, land: Land, ground: SurfaceMaterial, world: Object3D): { report: Report; boar: () => Mesh } {
  const { scene, world: w } = room as any, T = land.textures as Record<string, Texture>, report: Report = {};
  const tell = (what: string, tris: number, copies: number): void => { const r = (report[what] ??= { shapes: 0, copies: 0, triangles: 0 }); r.shapes++; r.copies += copies; r.triangles += tris * copies; };
  const made = new Map<string, SurfaceMaterial>(), pictures = new Map<Texture, Texture>();
  const material = (s: Shader, settings: Record<string, any> = {}, look: object = {}): SurfaceMaterial => {
    const key = `${s.module.name} ${JSON.stringify(settings, (_k, v) => (v?.isTexture ? v.uuid : v))} ${JSON.stringify(look)}`;
    let m = made.get(key);
    if (!m) made.set(key, (m = surface(s, { ...Object.fromEntries(s.textures.filter((t) => t in T && !(t in settings)).map((t) => [t, T[t]])), ...settings } as any, look as any)));
    return m;
  };
  /** The room makes one picture for each material that wants it; the zone needs each once. */
  const byLook = new Map<string, Texture>();
  const picture = (t: Texture): Texture => {
    let mine = pictures.get(t);
    if (!mine) { const d = (t.image as any).data as Uint8Array; let h = 7; for (const v of d) h = (h * 31 + v) | 0; mine = byLook.get(String(h)); if (!mine) { mine = t.clone(); mine.name = `leaf strokes ${byLook.size}`; mine.flipY = false; byLook.set(String(h), mine); } pictures.set(t, mine); }
    return mine;
  };
  const add = (name: string, g: BufferGeometry, m: Material): Mesh => { const mesh = new Mesh(g, m); mesh.name = name; world.add(mesh); tell(name, g.index!.count / 3, 1); return mesh; };

  /** The room has one material with many switches (render/toon.ts). Which shader paints it here, with which settings, and what its points must carry. */
  const paintOf = (m: ShaderMaterial): { m: SurfaceMaterial; tint: Color; keep: Record<string, number>; flat: boolean } => {
    const u = m.uniforms, d = m.defines ?? {}, on = (k: string): number => (k in d ? 1 : 0), value = (k: string): number => +(u[k]?.value ?? 0), tint = (u.uTint?.value as Color) ?? new Color(1, 1, 1), look = m.side === DoubleSide ? { side: 'double' } : {}, flat = 'FLAT' in d;
    if (!('uMottle' in u)) return { m: material(things.glow, {}, look), tint, keep: {}, flat };
    const mottle = value('uMottle'), rim = value('uRim'), wind = value('uWindAmt'), leaf = { aSway: 1 };
    if ('GRAIN' in d || 'MILL_WHEEL' in d) return { m: material(things.wood, { mottle, rim }, look), tint, keep: { aGrain: 4 }, flat };
    if ('CRACKS' in d || 'COURSE' in d || 'MOSS' in d) return { m: material(things.stone, { moss: value('uMoss'), mottle, cracks: on('CRACKS'), course: on('COURSE'), boulder: on('FIELD_BOULDER'), mossy: (u.uMossCol.value as Color).toArray() }, look), tint, keep: { aGrain: 4 }, flat };
    if ('ROOF_TURF' in d) return { m: material(plants.crown, { turf: 1, wind: 0, frond: picture(u.uTurfPigment.value) }, look), tint, keep: leaf, flat };
    if ('ANCIENT_CROWN' in d) return { m: material(plants.crown, { turf: 0, wind, frond: picture(u.uOakPigment.value) }, look), tint, keep: leaf, flat };
    if ('TREE' in d) return { m: material(plants.tree, { wind, rim, mottle, dabs: on('DABS'), oak: on('OAK_FOLIAGE'), pasture: on('PASTURE_OAK'), frond: u.uOakPigment ? picture(u.uOakPigment.value) : T.noise }, look), tint, keep: leaf, flat };
    return { m: material(plants.plant, { wind, rim, mottle, dabs: on('DABS'), thin: on('THIN_GRASS') }, look), tint, keep: leaf, flat };
  };
  const shapeOf = (g: BufferGeometry, p: ReturnType<typeof paintOf>): BufferGeometry => { const s = plain(g, p.tint, p.keep); return p.flat ? faceted(s) : s; };

  // ---- everything planted: one set of copies for each kind, from its near build ----
  const kinds = new Map<string, InstancedMesh[]>();
  for (const c of w.flora.field.cells) kinds.set(`${c.near.name} ${c.near.geometry.uuid}`, [...(kinds.get(`${c.near.name} ${c.near.geometry.uuid}`) ?? []), c.near]);
  const TREES = /oak|birch|pine|willow|hawthorn|apple|pollard|hazel|coppice/i;
  for (const sets of kinds.values()) {
    const name = sets[0].name.replace(/[\d.-]+$/, ''), paint = paintOf(sets[0].material as ShaderMaterial), g = shapeOf(sets[0].geometry, paint), n = sets.reduce((s, m) => s + m.count, 0), mesh = new InstancedMesh(g, paint.m, n), at = new Matrix4(), tint = new Color();
    let k = 0; for (const s of sets) for (let i = 0; i < s.count; i++, k++) { s.getMatrixAt(i, at); mesh.setMatrixAt(k, at); s.getColorAt(i, tint); mesh.setColorAt(k, tint); }
    mesh.name = name; if (TREES.test(name)) kind(mesh, 'tree'); world.add(mesh); tell(name, g.index!.count / 3, n);
  }

  // ---- everything built ----
  const LATER = /^(under$|under:|underfires|sky$|grass$|flames$|water$|far-country$|contact)/;      // (what lies under the hills has its own part, still to come)
  const walk = (o: any, set: string): void => {
    if (LATER.test(o.name) || o === w.flora.field.group || o === w.particles.group || o === w.millWheel || o === w.glowworms) return;
    if (o.isLOD) { walk(o.levels[0].object, 'road stones'); return; }
    const here = o.parent === scene ? o.name || set : set;
    if (o.isMesh && !o.isInstancedMesh) {
      const m = o.material as ShaderMaterial, g = o.geometry as BufferGeometry;
      if (m.uniforms?.uBiomeTex) { if ('EXPOSED_GRANITE' in m.defines) add('granite', plain(g, null).applyMatrix4(o.matrixWorld), material(landing.ground, { granite: 1 })); }      // (the land itself is the zone's ground)
      else if (g.getAttribute('position') && m.uniforms) { const paint = paintOf(m); add(here, shapeOf(g, paint).applyMatrix4(o.matrixWorld), paint.m); }
      else console.log('mossgate: left out', here, m.type);
    }
    for (const c of o.children) walk(c, here);
  };
  void ground;
  scene.updateMatrixWorld(true);
  for (const c of scene.children) walk(c, '');

  water(); fires(); meadow();
  return { report, boar };

  /** The room's saddled boar, standing at rest. Its nose looks to +z there, and to -z here. */
  function boar(): Mesh {
    const from = new Boar(true).rig.mesh, paint = paintOf(from.material as unknown as ShaderMaterial), m = new Mesh(shapeOf(from.geometry, paint).rotateY(Math.PI), paint.m);
    m.name = 'boar'; m.geometry.name = 'boar'; return m;
  }

  /** Water on the land's own grid, only where it is wet, so its depth is right at every point. The mill stream is the room's ribbon, eight strips wide. */
  function water(): void {
    const H = w.H, pos: number[] = [], uv: number[] = [], deep: number[] = [], index: number[] = [];
    const sheet = (x0: number, z0: number, x1: number, z1: number, y: number, murk: number, inside: (x: number, z: number) => boolean): void => {
      const seen = new Map<string, number>(), I = (v: number): number => Math.round((v + HALF) / CELL);
      const corner = (i: number, j: number): number => { const k = `${i} ${j}`; let c = seen.get(k); if (c === undefined) { const x = i * CELL - HALF, z = j * CELL - HALF; seen.set(k, (c = pos.length / 3)); pos.push(x, y, z); uv.push(x, z); deep.push(Math.min(9, y - H.h(x, z)), murk, 0); } return c; };
      for (let j = I(z0); j < I(z1); j++) for (let i = I(x0); i < I(x1); i++) {
        const x = i * CELL - HALF, z = j * CELL - HALF; if (!inside(x + CELL / 2, z + CELL / 2)) continue;
        if (Math.min(H.h(x, z), H.h(x + CELL, z), H.h(x, z + CELL), H.h(x + CELL, z + CELL)) > y + .02) continue;
        const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1), d = corner(i + 1, j + 1); index.push(a, c, b, b, c, d);
      }
    };
    const pool = ([x, z]: readonly number[], r: number, y: number, murk: number): void => sheet(x - r, z - r, x + r, z + r, y, murk, (a, b) => Math.hypot(a - x, b - z) < r);
    pool(P.pond, 12.5, POND_Y, .05); pool(P.millpond, 27, MILLPOND_Y, .12); pool(P.tarn, 22, TARN_Y, 0);
    sheet(40, 40, 250, 250, BOG_WATER_Y, 1, () => true);
    const steps = streamRibbon(H), COLS = 8; let run = 0, before = -1;
    steps.forEach((s, k) => {
      if (k) run += Math.hypot(s.x - steps[k - 1].x, s.z - steps[k - 1].z);
      const first = pos.length / 3;
      for (let c = 0; c <= COLS; c++) { const t = c / COLS, x = s.l[0] + (s.r[0] - s.l[0]) * t, z = s.l[1] + (s.r[1] - s.l[1]) * t; pos.push(x, s.y, z); uv.push(run, t * (s.wl + s.wr)); deep.push(Math.max(-1, Math.min(9, s.y - H.h(x, z))), s.murk, s.speed); }
      if (before >= 0) for (let c = 0; c < COLS; c++) { const a = before + c, b = first + c; index.push(a, b, a + 1, a + 1, b, b + 1); }
      before = first;
    });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2)); g.setAttribute('aDepth', new BufferAttribute(Float32Array.from(deep), 3)); g.setIndex(index); g.computeVertexNormals();
    add('water', g, material(landing.water, {}, { alpha: 'blend', side: 'double' }));
  }

  /** The braziers and beacons, all lit as they are when the land is awake, and the smoke of the village's chimneys. */
  function fires(): void {
    const ROWS = 7; interface Ribbon { x: number; y: number; z: number; tall: number; lean: [number, number]; wide: [number, number]; colour: readonly number[] }
    const ribbons = (name: string, list: readonly Ribbon[], set: object): void => {
      const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], wide: number[] = [], index: number[] = [];
      list.forEach((r, k) => { const first = pos.length / 3; for (let j = 0; j <= ROWS; j++) { const t = j / ROWS; for (const u of [-1, 1]) { pos.push(r.x + r.lean[0] * t ** 1.4, r.y + r.tall * t, r.z + r.lean[1] * t ** 1.4); nrm.push(0, 1, 0); uv.push(u, t); col.push(...r.colour); wide.push(r.wide[0] + (r.wide[1] - r.wide[0]) * t ** .7, (k * .618034 + .13) % 1); } if (j) { const o = first + j * 2 - 2; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } } });
      const g = new BufferGeometry(), put = (n: string, v: number[], s: number): void => void g.setAttribute(n, new BufferAttribute(Float32Array.from(v), s)); put('position', pos, 3); put('normal', nrm, 3); put('uv', uv, 2); put('color', col, 3); put('aWide', wide, 2); g.setIndex(index);
      far(add(name, g, material(air.vapour, set, { alpha: 'blend', side: 'double' })), 'none');
    };
    const flames = (w.flames.list as { x: number; y: number; z: number; size: number }[]).filter((f) => f.y > w.H.h(f.x, f.z) - 3);
    ribbons('flames', flames.map((f) => ({ x: f.x, y: f.y - .05, z: f.z, tall: 1.6 * f.size, lean: [.1 * f.size, 0], wide: [.47 * f.size, .47 * f.size], colour: [1, 1, 1] })), { rise: .9, tall: .3, flame: 1 });
    ribbons('smoke', (w.smokeSpots as { x: number; y: number; z: number }[]).map((s) => ({ ...s, tall: 7.5, lean: [2.6, 1.9], wide: [.22, 1.4], colour: [.62, .59, .54] })), { rise: .055, thick: .2, tall: .32 });
  }

  /** The room's 64,000 tufts and 6,600 flowers follow the camera in a 68 m square: 13.8 and 1.43 to a square metre. Here they are fields with the same shapes. */
  function meadow(): void {
    const [tuft, ...heads] = w.grass.group.children as Mesh[], at = new Group(); void at;
    const g = tuft.geometry, n = g.attributes.position.count, extra = new Float32Array(n * 4), blade = plain(g, new Color(1 / 3, 1 / 3, 1 / 3));
    // (its height sets a tuft's size here; the room keeps short grass broader: .42 + half its height)
    for (let i = 0; i < n; i++) { const t = g.attributes.aBlade.getX(i), side = g.attributes.aFold.getX(i), way = g.attributes.aFold.getY(i), wide = 1.5; extra.set([t, g.attributes.aBlade.getY(i), side, way], i * 4); blade.attributes.position.setXYZ(i, g.attributes.position.getX(i) * wide + Math.cos(0) * .22 * t * t, g.attributes.position.getY(i) * (1 - .06 * t * t), g.attributes.position.getZ(i) * wide); }
    // The normal of a blade says which way its flat side looks, for the two tones of its fold.
    for (let i = 0; i < n; i++) { const way = extra[i * 4 + 3]; blade.attributes.normal.setXYZ(i, -Math.sin(way) * .7, .714, Math.cos(way) * .7); }
    blade.setAttribute('aBlade', new BufferAttribute(extra, 4));
    const LOWEST = .15, TALL = .575, top = (h: number): number => (h - LOWEST) / (TALL - LOWEST), name = (m: Mesh, s: string): Mesh => { m.name = s; m.geometry.name = s; return m; };
    zone.field('grass', name(new Mesh(blade, material(plants.blade, {}, { side: 'double' })), 'tuft'), {
      perM2: 13.8, reach: 60, size: [LOWEST, TALL], step: 1, density: (x, z) => land.grass(x, z).keep, tint: (x, z) => land.grass(x, z).colour.map((v) => v * 3) as [number, number, number],
      tall: (x, z) => top(.35 * (.75 + land.grass(x, z).lush * .4)) + .5 * (((x * 12.9898 + z * 78.233) % 1 + 1) % 1 - .5), height: (x, z) => w.H.h(x, z) - 250.03,
    });
    heads.forEach((h, k) => {
      const from = h.geometry, part = from.attributes.aPart, count = part.count, g2 = plain(from, new Color(1, 1, 1)), kindOf = from.attributes.aKind;
      const parts = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) { parts.set([part.getY(i), part.getZ(i), from.attributes.aKind.getZ(i), 0], i * 4); g2.attributes.normal.setXYZ(i, 0, 1, 0); }
      // From a few metres off the room swells a spike's bells by 1.4 round their middles and fills the gaps between them. They are built that way, and the shader draws them in
      // again near the eye: 2 added to the tone marks a bell, 4 a filler, and the fourth number is how far its middle lies above the point, for each metre of the point's height.
      if (k === 2) for (let i = 0; i < count; i++) if (part.getX(i) > .9) { const p = g2.attributes.position, mid = kindOf.getY(i); p.setXYZ(i, p.getX(i) * 1.4, mid + (p.getY(i) - mid) * 1.4, p.getZ(i) * 1.4); parts[i * 4 + 2] += part.getX(i) > 1.5 ? 4 : 2; parts[i * 4 + 3] = (mid - p.getY(i)) / Math.max(p.getY(i), .05); }
      g2.setAttribute('aPart', new BufferAttribute(parts, 4));
      const what = ['daisies', 'umbels', 'spikes'][k];
      zone.field(what, name(new Mesh(g2, material(plants.flower, { close: k === 2 ? 0 : .28 }, { side: 'double' })), what), {
        // (the engine keeps every plant up to an eighth of the reach: 20 m, about where the room starts to fade them)
        perM2: 1.43, reach: 160, size: [.82, 2], step: 1, density: (x, z) => { const f = land.flowers(x, z); return f.keep * f.kinds[k]; }, tint: (x, z) => land.flowers(x, z).petals[k],
        tall: (x, z) => ((.82 + .54 * (((x * 41.3 + z * 17.7) % 1 + 1) % 1)) * (1 + .47 * land.flowers(x, z).big) - .82) / 1.18, height: (x, z) => w.H.h(x, z) - 250.02,
      });
    });
  }
}
