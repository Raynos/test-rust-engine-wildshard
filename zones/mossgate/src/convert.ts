// Turns what the room built into what the engine can carry. The room swaps plants for plainer ones by distance and keeps its grass round the camera;
// here every plant stands once, from its best build, the grass is a field, and the engine does the rest.
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, Vector3, type Material, type Object3D, type ShaderMaterial, type Texture } from 'three';
import { around, castsShadow, far, kind, leaves, shareRepeats, solid, surface, throwsShade, undergrowth, type Leaving, type Shader, type SurfaceMaterial, type Zone, fadesOut } from '@engine2/sdk';
import * as air from '../shaders/air.ts';
import { BROOK, UP } from '../shaders/common.ts';
import { poolOf } from './pools.ts';
import * as landing from '../shaders/land.ts';
import * as plants from '../shaders/plants.ts';
import * as things from '../shaders/things.ts';
import type { buildRoom } from './build-room.ts';
import { caveLight } from './caves.ts';
import { smooth, type Land } from './maps.ts';
import { Boar } from './room/art/mounts.ts';
import { streamRibbon } from './room/render/water.ts';
import { runsDown, streamAt } from './pond.ts';
import { CELL, GRID_N, HOLE_A, HOLE_B } from './room/world/heights.ts';
import { railFill, ways } from './ways.ts';
import { apart, crownSkin, outside, part, trunkAndCrown, tucked, unburied } from './small.ts';
import { BOG_WATER_Y, MILLPOND_Y, P, POND_Y, TARN_Y, WEIR_FOOT } from './room/world/layout.ts';

type Room = ReturnType<typeof buildRoom>;
const HALF = 250;
export interface Report { [what: string]: { shapes: number; copies: number; triangles: number } }

/** Lets a thing leave with distance, which the engine measures to its origin. The room builds in its own coordinates, 250 m above the zone's: left there, a pot was gone wherever one stood.
 *  To a quarter of a metre, so that points shared by two blocks of a cave's floor stay the same number in both: else single pixels between them see through. */
function leave(mesh: Mesh, when?: Leaving): Mesh {
  const g = mesh.geometry, c = new Vector3(); g.computeBoundingBox(); g.boundingBox!.getCenter(c).multiplyScalar(4).round().divideScalar(4); g.translate(-c.x, -c.y, -c.z); mesh.position.add(c);
  return far(mesh, 'none', when);
}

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

/** How many metres one strip of bark is on a round timber: fourteen go round it, as many as its normals turn, and the room reads that from the pixel (render/toon.ts, `girth`).
 *  Written into the fourth number of aGrain, a mean over the triangles round each point. 0 where the face is flat: there lie boards. */
function strips(g: BufferGeometry): void {
  const G = g.attributes.aGrain, P = g.attributes.position, N = g.attributes.normal, I = g.index!, sum = new Float32Array(P.count), many = new Uint16Array(P.count), at = (a: typeof P, i: number): Vector3 => new Vector3(a.getX(i), a.getY(i), a.getZ(i));
  for (let t = 0; t < I.count; t += 3) {
    const i = [I.getX(t), I.getX(t + 1), I.getX(t + 2)] as const, along = at(G as typeof P, i[0]); if (along.lengthSq() < .25) continue; along.normalize();
    const n = i.map((k) => { const v = at(N as typeof P, k); return v.addScaledVector(along, -v.dot(along)); }); if (n.some((v) => v.length() < .05)) continue;
    const turned = (a: Vector3, b: Vector3): number => Math.atan2(new Vector3().crossVectors(a, b).dot(along), a.dot(b)) * 14 / (2 * Math.PI), a = turned(n[0], n[1]), b = turned(n[0], n[2]);
    const p = at(P as typeof P, i[0]), u = at(P as typeof P, i[1]).sub(p), v = at(P as typeof P, i[2]).sub(p), uu = u.dot(u), uv = u.dot(v), vv = v.dot(v), whole = uu * vv - uv * uv; if (whole < 1e-14) continue;
    // how fast the turn grows on the triangle, a metre; the room's own reading of it is a fifth more on the mean of all ways of looking
    const steep = u.clone().multiplyScalar((a * vv - b * uv) / whole).addScaledVector(v, (b * uu - a * uv) / whole).length(); if (steep < 1e-3) continue;
    for (const k of i) { sum[k] += 1.2 / steep; many[k]++; }
  }
  for (let k = 0; k < P.count; k++) if (many[k]) (G as BufferAttribute).setW(k, sum[k] / many[k]);
}

export function convert(room: Room, zone: Zone, land: Land, ground: SurfaceMaterial, world: Object3D): { report: Report; boar: () => Mesh; dress: (name: string, mesh: Mesh) => Mesh } {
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
  const paintOf = (m: ShaderMaterial, cave = 0): { m: SurfaceMaterial; of?: (more: Record<string, number>) => SurfaceMaterial; tint: Color; keep: Record<string, number>; flat: boolean } => {
    const u = m.uniforms, d = m.defines ?? {}, on = (k: string): number => (k in d ? 1 : 0), value = (k: string): number => +(u[k]?.value ?? 0), tint = (u.uTint?.value as Color) ?? new Color(1, 1, 1), look = { ...(m.side === DoubleSide ? { side: 'double' } : {}), ...(cave ? { fog: false } : {}) }, flat = 'FLAT' in d;
    if (!('uMottle' in u)) return { m: material(things.glow, {}, look), tint, keep: {}, flat };
    const mottle = value('uMottle'), rim = value('uRim'), wind = value('uWindAmt'), leaf = { aSway: 1 };
    if ('MILL_WHEEL' in d) return { m: material(things.wheel, { water: value('uWheelWater') }, look), tint, keep: { aRest: 4 }, flat };
    if ('GRAIN' in d) return { m: material(things.wood, { mottle, rim, ...(cave ? { cave } : {}) }, look), tint, keep: { aGrain: 4 }, flat };
    // (Low paints stone at its points: a pillar of cut stones was one pale block there, so what has courses keeps its shader)
    if ('CRACKS' in d || 'COURSE' in d || 'MOSS' in d) return { m: material(things.stone, { ...(cave ? { cave } : {}), moss: value('uMoss'), mottle, cracks: on('CRACKS'), course: on('COURSE'), boulder: on('FIELD_BOULDER'), mossy: (u.uMossCol.value as Color).toArray() }, 'COURSE' in d ? { ...look, painted: false } : look), tint, keep: { aGrain: 4 }, flat };
    if ('ROOF_TURF' in d) return { m: material(plants.crown, { turf: 1, wind: 0, frond: picture(u.uTurfPigment.value) }, look), tint, keep: leaf, flat };
    if ('ANCIENT_CROWN' in d) return { m: material(plants.crown, { turf: 0, wind, frond: picture(u.uOakPigment.value) }, look), tint, keep: leaf, flat };
    if ('TREE' in d) return { m: material(plants.tree, { wind, rim, mottle, dabs: on('DABS'), oak: on('OAK_FOLIAGE'), pasture: on('PASTURE_OAK'), frond: u.uOakPigment ? picture(u.uOakPigment.value) : T.noise }, look), tint, keep: leaf, flat };
    // (Low paints the rest at its points, as seen from above in the sun, and both builds of a flower stand there at once: oxeyes became broad cream stars and vetch a pale violet, so these two keep their shader)
    const of = (more: Record<string, number>): SurfaceMaterial => material(plants.plant, { ...(cave ? { cave } : {}), wind, rim, mottle, dabs: on('DABS'), thin: on('THIN_GRASS'), ...more }, m.vertexShader.includes('aHeadSpread') ? { ...look, painted: false } : look);
    return { m: of({}), of, tint, keep: leaf, flat };
  };
  const shapeOf = (g: BufferGeometry, p: ReturnType<typeof paintOf>): BufferGeometry => {
    const s = plain(g, p.tint, p.keep), grain = s.attributes.aGrain, spread = g.getAttribute('aHeadSpread');
    // (from 3 to 10 m off the room closes the gaps between an oxeye's petals. Which way they widen no point here can say, so they are built half as much wider)
    if (spread) for (let i = 0; i < spread.count; i++) { const at = s.attributes.position; at.setXYZ(i, at.getX(i) + spread.getX(i) / 2, at.getY(i) + spread.getY(i) / 2, at.getZ(i) + spread.getZ(i) / 2); }
    if (grain && p.m.name.startsWith('wood') && !p.flat) strips(s);
    // (the wheel's brush marks turn with it, so its points know where they are on the wheel at rest, and which of them are timber)
    if (p.keep.aRest) for (let i = 0; i < s.attributes.position.count; i++) { const at = s.attributes.position, c = s.attributes.color; s.attributes.aRest.setXYZW(i, at.getX(i), at.getY(i), at.getZ(i), smooth(.012, .074, c.getX(i) - c.getY(i))); }
    // (stone asks only how long this is; without a direction, a block that stands somewhere else turned is still the same block)
    if (grain && p.m.name.startsWith('stone')) for (let i = 0; i < grain.count; i++) grain.setXYZ(i, 0, Math.round(Math.hypot(grain.getX(i), grain.getY(i), grain.getZ(i)) * 100) / 100, 0);
    return p.flat ? faceted(s) : s; };

  // ---- everything planted: one set of copies for each kind, from its near build ----
  // A tree is stored in two halves, wood and crown: the cook makes one simple far shape of them. What the room itself hides from 80 to 330 m on thins
  // out with distance here too. An oak on a bank is a common oak, with a foot of its own that follows the slope.
  // The room hides a whole cell of plants when its middle, less 0.6 of its radius, is farther off than the kind's number (render/instances.ts). Counted over all plants from 24
  // sides, a tenth of a kind is gone at the first metres here and nine tenths at the second: between these each small plant goes by itself. The third is `loads`: a phone draws
  // copies to a fifth of it, and none goes there sooner than in the room's low graphics, which take 0.7 of the number.
  // Thickets and stones have no such numbers. Their shade is painted on the land and would lie there alone, and what has a distance of its own is no part of the land's coarser
  // steps: without the boulders a soft shadow became a jagged star, and a boulder by itself has one light in all.
  const GOES: Record<string, [number, number, number]> = { 'orchard-grass': [119, 162, 350], vetch: [124, 166, 250], oxeye: [130, 169, 300], fern: [122, 163, 250], heather: [151, 190, 250], reeds: [156, 195, 500], toadstool: [76, 110, 250] };
  // From where on the room draws a kind's plain build. It asks whole cells, so its own number (lodAt: 15 and 22 m) is too near; these are the middle of what one sees on foot, counted from 16 sides.
  const PLAIN_FROM: Record<string, number> = { oxeye: 31, vetch: 31, fern: 31, 'orchard-grass': 40 };
  // Trees: from where the plain crown stands here, and between which metres the full one leaves. The room changes a whole cell of 62.5 m at once, at its own number (lodAt, 73 or 92 m) and .6
  // of the cell's radius from its middle: over all trees of a kind that is 91 m for an oak, 98 for a woodland oak, 105 for a pollard and about 80 for the others. Half of a full crown's leaves
  // are gone there here. The room trusts that both are nearly one size. Here the plain crown is whole before the first leaf of the full one goes: so there is always one of them to see,
  // and one in the sun's shadow picture. The trunk is the same one all the way. Pines and hawthorns keep their full crowns: a third of a pine's plain one lies outside it, and the
  // hawthorn's fills less than half of its room, more than the kit and the cook allow of what stands in for something.
  const TREES = /oak|birch|pine|willow|hawthorn|apple|pollard|hazel|coppice/i;
  // (the engine's moving shadows end at 80 m, and up to there it draws what stands in for something into them as well: a woodland oak's plain crown, half outside the full one, threw a dark
  // wedge on leaves that the room has in the sun. So these throw none, and no full crown thins out nearer than 80 m. Hazels and coppice change within the shadows, and there the room too
  // has the plain one throw them, at every distance.)
  const SWAPS: Record<string, [number, number, number]> = { oak: [78, 80, 102], woodlandOak: [84, 86, 110], villagePollard: [90, 92, 118], birch: [78, 80, 100], willow: [78, 80, 100], apple: [78, 80, 100], bankOak: [78, 80, 100] }, LOW_SWAP: [number, number, number] = [21, 22, 42];
  // A phone has the list of a crown only as far off as a sixth of its metres, in low graphics a ninth. With `gone` alone the old pollards' list went at 13 to 20 m, and their plain crown comes at 90: between the two
  // the trees stood bare. So these say `loads`: far enough that the one is there until the other is. That draws no more on a computer.
  const LOADS: Record<string, number> = { villagePollard: 700, woodlandOak: 800, oak: 800, birch: 800, willow: 800, apple: 800, bankOak: 800 };
  interface Planted { name: string; shape: BufferGeometry; plain?: { shape: BufferGeometry; from: number }; paint: ReturnType<typeof paintOf>; at: Matrix4[]; tint: Color[]; leaves: boolean }
  const kinds = new Map<string, Planted>(), feet = new Group(); feet.name = 'bank roots';
  for (const c of w.flora.field.cells) {
    const { near, def } = c as { near: InstancedMesh; def: { like?: BufferGeometry; maxDist?: number; far?: BufferGeometry; lodAt?: number } }, from = def.like ?? near.geometry, paint = paintOf(near.material as unknown as ShaderMaterial);
    let k = kinds.get(from.uuid); if (!k) kinds.set(from.uuid, (k = { name: '', shape: 'aSway' in paint.keep ? unburied(shapeOf(from, paint)) : shapeOf(from, paint), paint, at: [], tint: [], leaves: !!def.maxDist && 'aSway' in paint.keep }));
    if (!def.like) k.name = near.name.replace(/[\d.-]+$/, '');
    if (!def.like && !k.plain && def.far && TREES.test(k.name) && !/pine|hawthorn/.test(k.name)) k.plain = { shape: unburied(shapeOf(def.far, paint)), from: (SWAPS[k.name] ?? LOW_SWAP)[0] };
    if (!k.plain && def.far && def.lodAt && k.name in GOES) k.plain = { shape: unburied(shapeOf(def.far, paint)), from: PLAIN_FROM[k.name] };
    for (let i = 0; i < near.count; i++) {
      const at = new Matrix4(), tint = new Color(1, 1, 1); near.getMatrixAt(i, at); if (near.instanceColor) near.getColorAt(i, tint); k.at.push(at); k.tint.push(tint);
      if (def.like) { const all = near.geometry, own: number[] = []; for (let t = 0; t < all.index!.count; t += 3) if (all.index!.getX(t) < all.userData.roots) own.push(t); feet.add(new Mesh(part(shapeOf(all, { ...paint, tint: tint.clone().multiply(paint.tint) }), own).applyMatrix4(at), paint.m)); }
    }
  }
  for (const { name, shape, plain: other, paint, at, tint, leaves: thins } of kinds.values()) {
    const plant = (g: BufferGeometry, as?: 'tree' | 'plant', m = paint.m): Mesh => {
      const mesh = new InstancedMesh(g, m, at.length); at.forEach((m, i) => { mesh.setMatrixAt(i, m); mesh.setColorAt(i, tint[i]); }); mesh.name = name; if (as) kind(mesh, as); world.add(mesh); tell(name, g.index!.count / 3, at.length); return mesh;
    };
    if (TREES.test(name) && other) {
      const { trunk, crown } = trunkAndCrown(shape), [starts, thin, gone] = SWAPS[name] ?? LOW_SWAP, loads = LOADS[name], stands = (m: Mesh): Mesh => { m.name = `${name}, plain`; return far(throwsShade(m, false), 'auto', { starts }); };
      far(plant(leaves(crown, { islands: true }), 'tree'), 'none', { thin, gone, loads });
      const stood = stands(plant(trunkAndCrown(other.shape).crown, 'tree')); if (starts > 75) castsShadow(stood, false);
      // (the woodland oak's crown is a flat roof. The kit asks how much of the plain one lies outside of all that leaves with it, and without the trunk under it that would be half. So its trunk leaves too, and the same one stands there on)
      if (name === 'woodlandOak') { far(plant(trunk, 'tree'), 'none', { thin, gone, loads }); stands(plant(trunk, 'tree')); } else plant(trunk, 'tree');
    } else if (TREES.test(name)) { const { trunk, crown } = trunkAndCrown(shape); if (trunk.index!.count) plant(trunk, 'tree'); if (crown.index!.count) {
      const full = plant(leaves(crown, { islands: true }), 'tree');
      // From 430 m on a skin stands for each crown of leaf masses. A pine's few tiers are cheap as they are.
      // A willow's or a coppice's crown is mostly gaps: what hides in it is too small to stand for it, so those few keep their own.
      // Near by nothing of the skin may stand before the leaves, or the treetop looks melted: its points go in until none does, seen from 60 sides.
      const skin = crown.index!.count / 3 > 800 ? crownSkin(crown) : null;
      if (skin && outside(skin, crown).size > .75) { far(full, 'none', { thin: 200, gone: 430 }); throwsShade(plant(tucked(skin, crown), 'tree'), false).name = `${name} from afar`; }
    } } else {
      const goes = GOES[name];
      // (what is of kind 'plant' may have no distance of its own: so these are soft, throw no shade in the bake and get simpler in a crowd, all that the kind says besides)
      const small = (m: Mesh): Mesh => undergrowth(throwsShade(solid(m, false), false));
      // Hay, fern and the tall flowers have a plain build in the room, which it draws from about 31 or 40 m on (PLAIN_FROM): an oxeye is one star of ten points there, broad and cream. So each stands
      // twice, and the shader shows the one or the other. The full one has left before any other look could show it again.
      if (goes && other && paint.of) {
        const { of } = paint;
        far(small(plant(shape, undefined, of({ to: other.from }))), 'none', { thin: other.from + 2, gone: other.from + 16 });
        const mesh = small(plant(other.shape, undefined, of({ from: other.from }))); mesh.name = `${name}, plain`; far(mesh, 'none', { thin: goes[0], gone: goes[1], loads: goes[2] });
      } else if (goes) far(small(plant(shape)), 'none', { thin: goes[0], gone: goes[1], loads: goes[2] }); else plant(shape, thins ? 'plant' : undefined);
    }
  }
  for (const m of feet.children as Mesh[]) tell('bank roots', m.geometry.index!.count / 3, 1);
  if (feet.children.length) world.add(feet);

  // ---- everything built ----
  const LATER = /^(under$|under:|underfires|sky$|grass$|flames$|water$|far-country$|contact)/;      // (what lies under the hills has its own part)
  const STAYS = 'stays';      // (ropes over the bridges of the Canopy Walk, 1 m over the deck: people go through them, as in the room)
  const walk = (o: any, set: string): void => {
    if (LATER.test(o.name) || o === w.flora.field.group || o === w.particles.group || o === w.millWheel || o === w.glowworms) return;
    if (o.isLOD) { walk(o.levels[0].object, 'road stones'); return; }
    const here = o.parent === scene ? o.name || set : set;
    if (o.isInstancedMesh) {
      const from = o as InstancedMesh, paint = paintOf(from.material as unknown as ShaderMaterial), g = unburied(shapeOf(from.geometry, paint)), mesh = new InstancedMesh(paint.keep.aSway ? leaves(g, { islands: true }) : g, paint.m, from.count);
      const at = new Matrix4(), tint = new Color(); for (let i = 0; i < from.count; i++) { from.getMatrixAt(i, at); mesh.setMatrixAt(i, at.premultiply(o.matrixWorld)); from.getColorAt(i, tint); mesh.setColorAt(i, tint); }
      mesh.name = from.name; kind(mesh, 'tree'); world.add(mesh); tell(from.name, g.index!.count / 3, from.count);
    } else if (o.isMesh) {
      const m = o.material as ShaderMaterial, g = o.geometry as BufferGeometry;
      if (m.uniforms?.uBiomeTex) { if ('EXPOSED_GRANITE' in m.defines) add('granite', plain(g, null).applyMatrix4(o.matrixWorld), material(landing.ground, { granite: 1 })); }      // (the land itself is the zone's ground)
      else if (g.getAttribute('position') && m.uniforms) { const paint = paintOf(m), mesh = add(o.name === STAYS ? STAYS : here, shapeOf(g, paint).applyMatrix4(o.matrixWorld), paint.m); if (o.name === STAYS) solid(mesh, false); }
      else console.log('mossgate: left out', here, m.type);
    }
    for (const c of o.children) walk(c, here);
  };
  void ground;
  const way = ways(w.H); scene.add(way.lid, way.down);
  scene.updateMatrixWorld(true);
  for (const c of scene.children) walk(c, '');
  // What was built again and again and then merged is stored once. Of the rest, small loose pieces leave with distance (nobody sees a pot from 500 m).
  const SMALL = 1.5, built = world.children.filter((o: any) => o.isMesh && !o.isInstancedMesh && !['granite', STAYS].includes(o.name)) as Mesh[], own = new Group(); own.name = 'built';
  highBeacon(built);
  for (const m of built) own.add(m);
  world.add(own); const found = shareRepeats(own); report['built, shared again'] = { shapes: found.things, copies: found.copies, triangles: found.after - found.before };
  for (const m of [...own.children] as Mesh[]) {
    if ((m as InstancedMesh).isInstancedMesh) {
      const g = m.geometry, at = new Matrix4(), list = m as InstancedMesh; g.computeBoundingSphere(); let size = 0; for (let i = 0; i < list.count; i++) { list.getMatrixAt(i, at); size = Math.max(size, at.getMaxScaleOnAxis()); }
      if (list.count < 32 && 2 * g.boundingSphere!.radius * size < SMALL) far(m, 'none');
      continue;
    }
    // (what lies wholly in the ground, nobody sees: 7% of the dressing)
    const P = m.geometry.attributes.position, I = m.geometry.index!, deep = Array.from({ length: P.count }, (_, i) => P.getY(i) < w.H.h(P.getX(i), P.getZ(i)) - .05), seen: number[] = [];
    for (let t = 0; t < I.count; t += 3) if (!(deep[I.getX(t)] && deep[I.getX(t + 1)] && deep[I.getX(t + 2)])) seen.push(t);
    if (seen.length * 3 < I.count) m.geometry = part(m.geometry, seen);
    const { rest, blocks } = apart(m.geometry, SMALL); if (!blocks.length) continue;
    m.removeFromParent(); if (rest.index!.count) { const r = new Mesh(rest, m.material); r.name = m.name; own.add(r); }
    for (const b of blocks) { const s = new Mesh(b, m.material); s.name = `${m.name} small`; own.add(leave(s)); }
  }

  fires(); meadow(); under(); water();   // (water last: it mirrors all that stands round it)
  return { report, boar, dress };

  /** The High Beacon leaves by itself, all at once, where its 10 m are a pixel wide. In the zone's last shape, 156 points at most, a peak may sink by 32 m, and this tower stands 38 m over the ridge:
   *  so the cook held on to it with 54 points, and the mountain beside it was gone. The other two towers are 30 and 24 m tall. */
  function highBeacon(from: Mesh[]): void {
    const [bx, bz] = P.high_beacon, foot = w.H.h(bx, bz), WIDE = 6;
    for (const m of from) {
      if (m.name !== 'landmarks') continue;
      const at = m.geometry.attributes.position, I = m.geometry.index!, tower: number[] = [], others: number[] = [];
      for (let t = 0; t < I.count; t += 3) ([0, 1, 2].every((k) => Math.hypot(at.getX(I.getX(t + k)) - bx, at.getZ(I.getX(t + k)) - bz) < WIDE) ? tower : others).push(t);
      if (!tower.length) continue;
      const mesh = new Mesh(part(m.geometry, tower), m.material); mesh.name = 'high beacon'; m.geometry = part(m.geometry, others);
      mesh.geometry.translate(-bx, -foot, -bz); mesh.position.set(bx, foot, bz);
      world.add(far(mesh, 'none', { gone: 16000, thin: 12800, shares: 'the stone and the wood of one tower' })); tell('high beacon', tower.length, 1);
    }
  }

  /** The room's saddled boar, standing at rest. Its nose looks to +z there, and to -z here. */
  function boar(): Mesh {
    const from = new Boar(true).rig.mesh, paint = paintOf(from.material as unknown as ShaderMaterial), m = new Mesh(shapeOf(from.geometry, paint).rotateY(Math.PI), paint.m);
    m.name = 'boar'; m.geometry.name = 'boar'; return m;
  }

  /** One of the room's own meshes in this zone's materials, about its own middle. */
  function dress(name: string, mesh: Mesh): Mesh {
    const paint = paintOf(mesh.material as unknown as ShaderMaterial), g = shapeOf(mesh.geometry, paint), m = new Mesh('aSway' in paint.keep ? unburied(g) : g, paint.m); m.name = m.geometry.name = name; tell('walking hill', m.geometry.index!.count / 3, 1); return m;
  }

  /** Water on the land's own grid, only where it is wet, so its depth is right at every point. The mill stream is the room's ribbon, eight strips wide; its
   *  edges lie on the land where that falls away beside them, from the weir on; there it is nowhere deeper than `BROOK`. */
  function water(): void {
    const H = w.H, pos: number[] = [], uv: number[] = [], deep: number[] = [], index: number[] = [];
    const sheet = (x0: number, z0: number, x1: number, z1: number, y: number, murk: number, inside: (x: number, z: number) => boolean, down?: ReturnType<typeof runsDown>): void => {
      const seen = new Map<string, number>(), I = (v: number): number => Math.round((v + HALF) / CELL);
      // At the lip of a shaft the water lies on the land, or its edge would stand in open air. The shader still gets the depth it had, or it would paint a shore there.
      const lip = (i: number, j: number): boolean => [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].some(([a, b]) => H.hole[b * (GRID_N - 1) + a]);
      const corner = (i: number, j: number): number => { const k = `${i} ${j}`; let c = seen.get(k); if (c === undefined) { const x = i * CELL - HALF, z = j * CELL - HALF; seen.set(k, (c = pos.length / 3)); pos.push(x, lip(i, j) ? Math.min(y, H.h(x, z) + .03) : y, z); uv.push(x, z); deep.push(Math.min(9, y - H.h(x, z)), murk, 0); } return c; };
      const FINE = 4, beside = new Map<string, boolean>(), points = new Map<string, number>();
      const byStream = (i: number, j: number): boolean => { const k = `${i} ${j}`; let b = beside.get(k); if (b === undefined) { b = false; for (let v = 0; v <= FINE && !b; v++) for (let u = 0; u <= FINE && !b; u++) b = down!((i + u / FINE) * CELL - HALF, (j + v / FINE) * CELL - HALF).near; beside.set(k, b); } return b; };
      const fine = (x: number, z: number): number => { const k = `${x.toFixed(3)} ${z.toFixed(3)}`; let c = points.get(k); if (c === undefined) { points.set(k, (c = pos.length / 3)); pos.push(x, down!(x, z).y, z); uv.push(x, z); deep.push(Math.min(9, y - H.h(x, z)), murk, 0); } return c; };
      for (let j = I(z0); j < I(z1); j++) for (let i = I(x0); i < I(x1); i++) {
        const x = i * CELL - HALF, z = j * CELL - HALF; if (!inside(x + CELL / 2, z + CELL / 2)) continue;
        if (Math.min(H.h(x, z), H.h(x + CELL, z), H.h(x, z + CELL), H.h(x + CELL, z + CELL)) > y + .02) continue;
        // (none over a shaft: the land is cut open there, half a square at a time)
        const cut = H.hole[j * (GRID_N - 1) + i]; if (cut === (HOLE_A | HOLE_B)) continue;
        // Beside the stream a square is made of finer ones, and one next to those shares their points along its edge.
        if (down && byStream(i, j)) {
          if (cut) throw new Error('a shaft opens where the pond meets the mill stream');
          for (let v = 0; v < FINE; v++) for (let u = 0; u < FINE; u++) {
            const four = [[u, v], [u, v + 1], [u + 1, v], [u + 1, v + 1]].map(([p, q]) => [x + p * CELL / FINE, z + q * CELL / FINE] as const);
            if (four.every(([p, q]) => down(p, q).gone) || Math.min(...four.map(([p, q]) => H.h(p, q))) > y + .02) continue;
            const [e, f, g, h] = four.map(([p, q]) => fine(p, q)); index.push(e, f, g, g, f, h);
          }
          continue;
        }
        if (down && !cut && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([p, q]) => byStream(i + p, j + q))) {
          const rim: number[] = [], side = (from: readonly number[], to: readonly number[], split: boolean): void => { for (let k = 0; k < (split ? FINE : 1); k++) rim.push(fine(x + (from[0] + (to[0] - from[0]) * k / FINE) * CELL, z + (from[1] + (to[1] - from[1]) * k / FINE) * CELL)); };
          side([0, 0], [0, 1], byStream(i - 1, j)); side([0, 1], [1, 1], byStream(i, j + 1)); side([1, 1], [1, 0], byStream(i + 1, j)); side([1, 0], [0, 0], byStream(i, j - 1));
          const mid = fine(x + CELL / 2, z + CELL / 2); rim.forEach((p, k) => index.push(mid, p, rim[(k + 1) % rim.length])); continue;
        }
        const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1); if (!(cut & HOLE_A)) index.push(a, c, b); if (!(cut & HOLE_B)) index.push(b, c, corner(i + 1, j + 1));
      }
    };
    const steps = streamRibbon(H), COLS = 8; let run = 0, before = -1;
    steps.forEach((s, k) => {
      if (k) run += Math.hypot(s.x - steps[k - 1].x, s.z - steps[k - 1].z) * landing.FLOW / Math.min(landing.FAST, (s.speed + steps[k - 1].speed) / 2);
      const first = pos.length / 3;
      for (let c = 0; c <= COLS; c++) { const t = c / COLS, x = s.l[0] + (s.r[0] - s.l[0]) * t, z = s.l[1] + (s.r[1] - s.l[1]) * t; const out = Math.min(c, COLS - c), y = s.t < WEIR_FOOT - .025 ? s.y : Math.min(s.y, H.h(x, z) + (out > 1 ? BROOK : out ? 1 : .3)); pos.push(x, y, z); uv.push(run, t * (s.wl + s.wr)); deep.push(Math.max(-1, y - H.h(x, z)), s.murk, s.speed); }
      if (before >= 0) for (let c = 0; c < COLS; c++) { const a = before + c, b = first + c; index.push(a, b, a + 1, a + 1, b, b + 1); }
      before = first;
    });
    const race = streamAt({ pos: [...pos], index: [...index], cols: COLS });
    const pool = ([x, z]: readonly number[], r: number, y: number, murk: number): void => sheet(x - r, z - r, x + r, z + r, y, murk, poolOf((a, b) => H.h(a, b), [x, z], r, y), runsDown(race, y, (a, b) => H.h(a, b)));
    const still = ([[P.pond, 12.5, POND_Y, .05, 2, 1024], [P.millpond, 27, MILLPOND_Y, .12, 1, 512], [P.tarn, 22, TARN_Y, 0, 1, 512]] as const).map(([at, r, y, murk, mirrors, width]) => { const from = index.length; pool(at, r, y, murk); return { at, r, y, mirrors, width, from, to: index.length }; });
    sheet(40, 40, 250, 250, BOG_WATER_Y, 1, () => true);
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2)); g.setAttribute('aDepth', new BufferAttribute(Float32Array.from(deep), 3)); g.setIndex(index); g.computeVertexNormals();
    const look = { alpha: 'blend', side: 'double' }, white = T.noise!, all = index.map((_, i) => i), of = (list: readonly number[]): BufferGeometry => { const part = g.clone(); part.setIndex(list.map((i) => index[i]!)); return part; };
    add('water', of(all.filter((i) => !still.some((s) => i >= s.from && i < s.to))), material(landing.water, { bank: white }, look));
    zone.scene.updateMatrixWorld(true);
    for (const s of still) {
      const y = s.y - UP, { picture: bank, wall, tall } = around(zone, zone.scene, { name: `the bank of the ${s.mirrors > 1 ? 'pond' : s.y > 300 ? 'tarn' : 'millpond'}`, from: [s.at[0]!, y + .1, s.at[1]!], radius: s.r + 5, low: y, high: y + (s.r + 5) * .9, width: s.width, height: s.width / 4, reach: 190, leave: (m) => /water|^solid/.test(m.name) });
      add('water', of(all.slice(s.from, s.to)), material(landing.water, { bank, wall, tall, mirrors: s.mirrors }, look));
    }
  }

  /** The braziers and beacons, all lit as they are when the land is awake, and the smoke of the village's chimneys. */
  function fires(): void {
    const ROWS = 7; interface Ribbon { x: number; y: number; z: number; tall: number; lean: [number, number]; wide: [number, number]; colour: readonly number[] }
    // Each fire is a thing of its own, or it would leave by the distance to the middle of them all.
    const ribbons = (name: string, list: readonly Ribbon[], set: object): void => list.forEach((r, k) => {
      const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], wide: number[] = [], index: number[] = [];
      for (let j = 0; j <= ROWS; j++) { const t = j / ROWS; for (const u of [-1, 1]) { pos.push(r.x + r.lean[0] * t ** 1.4, r.y + r.tall * t, r.z + r.lean[1] * t ** 1.4); nrm.push(0, 1, 0); uv.push(u, t); col.push(...r.colour); wide.push(r.wide[0] + (r.wide[1] - r.wide[0]) * t ** .7, (k * .618034 + .13) % 1); } if (j) { const o = j * 2 - 2; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } }
      const g = new BufferGeometry(), put = (n: string, v: number[], s: number): void => void g.setAttribute(n, new BufferAttribute(Float32Array.from(v), s)); put('position', pos, 3); put('normal', nrm, 3); put('uv', uv, 2); put('color', col, 3); put('aWide', wide, 2); g.setIndex(index);
      leave(fadesOut(add(name, g, material(air.vapour, set, { alpha: 'blend', side: 'double' }))), { gone: 250, thin: 200 });      // (240 m is as far as the engine runs a shader)
    });
    const flames = (w.flames.list as { x: number; y: number; z: number; size: number }[]);
    ribbons('flames', flames.map((f) => ({ x: f.x, y: f.y - .05, z: f.z, tall: 1.6 * f.size, lean: [.1 * f.size, 0], wide: [.47 * f.size, .47 * f.size], colour: [1, 1, 1] })), { rise: .9, tall: .3, flame: 1 });
    // Where a ribbon fades out, a small solid flame opens in its place. Fires of one size share it.
    const outside = flames.filter((f) => f.y > w.H.h(f.x, f.z) - 1);     // (those in the caves are never far away)
    for (const size of new Set(outside.map((f) => f.size))) {
      const all = outside.filter((f) => f.size === size), g = farFlame(1.6 * size, .33 * size, .1 * size), m = new InstancedMesh(g, material(air.ember, {}, { fog: false }), all.length), at = new Matrix4();
      all.forEach((f, i) => m.setMatrixAt(i, at.makeTranslation(f.x, f.y - .05, f.z))); m.name = 'far flames'; world.add(far(throwsShade(m, false), 'none', { gone: 1000 * size, thin: 700 * size })); tell('far flames', 8, all.length);
    }
    ribbons('smoke', (w.smokeSpots as { x: number; y: number; z: number }[]).map((s) => ({ ...s, tall: 7.5, lean: [2.6, 1.9], wide: [.22, 1.4], colour: [.62, .59, .54] })), { rise: .055, thick: .2, tall: .32 });
  }

  /** Two four-sided points foot to foot: white hot below, orange at the tip. */
  function farFlame(tall: number, wide: number, lean: number): BufferGeometry {
    const waist = .28, P = [0, 0, 0, ...[0, 1, 2, 3].flatMap((k) => [Math.cos(k * Math.PI / 2) * wide + lean * waist ** 1.4, tall * waist, Math.sin(k * Math.PI / 2) * wide]), lean, tall, 0], g = new BufferGeometry(), put = (n: string, v: number[], size: number): void => void g.setAttribute(n, new BufferAttribute(Float32Array.from(v), size));
    put('position', P, 3); put('normal', Array.from({ length: 6 }, () => [0, 1, 0]).flat(), 3); put('aIn', [0, 0, ...[0, 1, 2, 3].flatMap((k) => [-Math.cos(k * Math.PI / 2) * wide, -Math.sin(k * Math.PI / 2) * wide]), 0, 0], 2);
    put('color', [3, 2.6, 1.5, ...[0, 1, 2, 3].flatMap(() => [2, 1.15, .2]), 1.6, .5, .06], 3); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 5, 2, 1, 5, 3, 2, 5, 4, 3, 5, 1, 4]); return g;
  }

  /** Everything under the hills: the caves' floors, roofs and shafts, what stands in them, still water, the glowworms and the mill wheel. Its light is worked out here. */
  function under(): void {
    const { bake, at } = caveLight(room), DARK = { fog: false };
    const open: [number, number][] = [], cells = w.H.n - 1; (w.H.hole as Uint8Array).forEach((v, k) => { if (v) open.push([(k % cells + .5) * CELL - HALF, (Math.floor(k / cells) + .5) * CELL - HALF]); });
    const shells = scene.children.find((o: any) => o.name === 'under').children as Mesh[];
    for (const s of shells) {
      const g = s.geometry as BufferGeometry;
      if (s.name === 'underwater') {
        const P = g.attributes.position, D = g.attributes.aDepth, col = new Float32Array(P.count * 4), out = plain(g, null);
        for (let i = 0; i < P.count; i++) { col.set(at(P.getX(i), P.getY(i), P.getZ(i)), i * 4); col[i * 4 + 3] = Math.max(0, Math.min(1, D.getX(i) / 1.5)); }
        for (let i = 0; i < P.count; i++) out.attributes.normal.setXYZ(i, 0, 1, 0);
        out.setAttribute('color', new BufferAttribute(col, 4)); add('cave water', out, material(things.pool, {}, { alpha: 'blend', side: 'double', fog: false }));
        continue;
      }
      const bank = 'APERTURE_BANK' in (s.material as ShaderMaterial).defines, made = plain(g, new Color(1, 1, 1), { aPaving: 1 }), shell = bake(bank ? faceted(made) : made, !bank);
      const mesh = add(bank ? 'shaft' : 'cave', shell, material(things.rock, {}, bank ? { ...DARK, side: 'double' } : DARK)); solid(mesh, { surface: 'stone' });
      // (from the air one sees only what lies under an opening. A phone had a piece only from 50 m on, 33 m in low graphics, and behind a piece of rock there is nothing: so it says `loads`)
      shell.computeBoundingBox(); const b = shell.boundingBox!; if (!bank && !open.some(([x, z]) => x > b.min.x - 14 && x < b.max.x + 14 && z > b.min.z - 14 && z < b.max.z + 14)) leave(mesh, { gone: 300, thin: 200, loads: 650 });
    }
    for (const set of scene.children as any[]) {
      if (!/^under(:|fires)/.test(set.name)) continue;
      set.traverse((o: any) => { if (o.isMesh) cave(set.name.replace(':', ' '), o); });
    }
    // The wheel turns once in 21 s, its top going north as in the room. It takes its light as if it looked every way at once, so the light doesn't turn with it.
    const hub = w.millWheel.position, wheel = new Group(); w.millWheel.updateMatrixWorld(true);
    w.millWheel.traverse((o: any) => { if (!o.isMesh) return; const paint = paintOf(o.material, 1), g = bake(shapeOf(o.geometry, paint).applyMatrix4(o.matrixWorld), false, true).translate(-hub.x, -hub.y, -hub.z); wheel.add(new Mesh(g, paint.m)); tell('mill wheel', g.index!.count / 3, 1); });
    wheel.position.set(hub.x, hub.y - HALF, hub.z); zone.mover('mill wheel', wheel, { seconds: Math.PI * 2 / .3, spin: { axis: [1, 0, 0], turns: -1 } });
    // The root lift goes up and down by itself. It takes the light of the market, where it waits longest in the dark.
    const { x, z, top, bottom } = way.lift, deck = new Group(); way.deck.position.set(x, bottom, z); way.deck.updateMatrixWorld(true);
    way.deck.traverse((o: any) => { if (!o.isMesh) return; const paint = paintOf(o.material, 1), g = shapeOf(o.geometry, paint).applyMatrix4(o.matrixWorld); deck.add(new Mesh(('uMottle' in o.material.uniforms ? bake(g, false, true) : g).translate(-x, -bottom, -z), paint.m)); tell('root lift', g.index!.count / 3, 1); });
    // The rail runs straight from post to post, so between two posts up to 0.35 m of deck lay outside it. Whoever got onto that strip was wiped off by the shaft. This fills it, unseen: as high as
    // the rail beside the rail, and too steep outwards to stand on. The gap one steps on by stays open.
    const fill = new Mesh(railFill(), new MeshBasicMaterial()); fill.name = 'root lift rail'; fill.visible = false; solid(fill, { surface: 'wood', always: true }); deck.add(fill);
    deck.position.set(x, bottom - HALF, z);
    // In the room it stands at the top until somebody calls it, and nobody calls a mover. Its shaft has no rail there: with the deck away one falls 86 m. So it waits longest at the top, 21 of 45 s, and
    // who comes to the market's end just as it leaves still rides within 40 s. 9.5 s for the way, as in the room.
    const low = [x, bottom - HALF, z] as const, high = [x, top - HALF, z] as const, ride = 9.5, below = 5, above = 21, loop = below + above + ride * 2;
    zone.mover('root lift', deck, { seconds: loop, keys: [{ at: 0, position: low }, { at: below / loop, position: low }, { at: (below + ride) / loop, position: high }, { at: 1 - ride / loop, position: high }, { at: 1, position: low }] });
    glowworms();

    /** What stands in the caves: gone by 220 m: no cave is that long. Copies are lit where the brightest of them stands, and each is dimmed to its own place. */
    function cave(name: string, o: Mesh): void {
      const m = o.material as ShaderMaterial, paint = paintOf(m, 1), lit = 'uMottle' in m.uniforms, g = shapeOf(o.geometry as BufferGeometry, paint), list = o as unknown as InstancedMesh;
      if (!list.isInstancedMesh) { for (const b of apart(lit ? bake(g.applyMatrix4(o.matrixWorld)) : g.applyMatrix4(o.matrixWorld), Infinity).blocks) leave(add(name, b, paint.m), { gone: 220, thin: 150 }); return; }
      g.computeBoundingSphere();
      const mid = g.boundingSphere!.center, spots = new BufferGeometry(), P = new Float32Array(list.count * 3), at = Array.from({ length: list.count }, (_, i) => { const q = new Matrix4(); list.getMatrixAt(i, q); q.premultiply(o.matrixWorld); mid.clone().applyMatrix4(q).toArray(P, i * 3); return q; });
      spots.setAttribute('position', new BufferAttribute(P, 3)); spots.setAttribute('normal', new BufferAttribute(Float32Array.from(P, (_, i) => (i % 3 === 1 ? 1 : 0)), 3)); spots.setAttribute('color', new BufferAttribute(new Float32Array(P.length).fill(1), 3));
      const C = bake(spots, false, true).attributes.color, sum = (i: number): number => C.getX(i) + C.getY(i) + C.getZ(i); let best = 0; for (let i = 1; i < list.count; i++) if (sum(i) > sum(best)) best = i;
      let own = [0, 0, 0]; if (lit) { const b = bake(g.clone().applyMatrix4(at[best])); g.setAttribute('color', b.attributes.color); own = b.userData.own; }
      const mesh = new InstancedMesh(g, paint.m, list.count), tint = new Color(), of = (a: number, b: number, e: number): number => own[e] + (1 - own[e]) * Math.max(.05, Math.min(1, a / Math.max(b, 1e-4)));
      at.forEach((q, i) => { mesh.setMatrixAt(i, q); mesh.setColorAt(i, lit ? tint.setRGB(of(C.getX(i), C.getX(best), 0), of(C.getY(i), C.getY(best), 1), of(C.getZ(i), C.getZ(best), 2)) : tint.setRGB(1, 1, 1)); });
      mesh.name = `${name} ${list.name}`; world.add(far(mesh, 'none', g.boundingSphere!.radius < 1 ? { gone: 140, thin: 90 } : { gone: 220, thin: 150 })); tell(mesh.name, g.index!.count / 3, list.count);
    }
  }
  /** Lights on the roof like stars: the room draws round points of light, here each is a small three-sided gem that glows. */
  function glowworms(): void {
    const from = w.glowworms.geometry as BufferGeometry, P = from.attributes.position, C = from.attributes.color, S = from.attributes.aSeed, gem = new BufferGeometry(), at = new Matrix4(), tint = new Color();
    gem.setAttribute('position', new BufferAttribute(Float32Array.from([0, .5, 0, 1, 0, 0, -.5, 0, .87, -.5, 0, -.87, 0, -1, 0]), 3)); gem.setAttribute('normal', new BufferAttribute(Float32Array.from([0, 1, 0, 1, 0, 0, -.5, 0, .87, -.5, 0, -.87, 0, -1, 0]), 3)); gem.setIndex([0, 2, 1, 0, 3, 2, 0, 1, 3, 4, 1, 2, 4, 2, 3, 4, 3, 1]);
    const mesh = new InstancedMesh(gem, material(things.glow, {}, { fog: false }), P.count);
    for (let i = 0; i < P.count; i++) { const r = .055 + .035 * S.getY(i); mesh.setMatrixAt(i, at.makeScale(r, r, r).setPosition(P.getX(i), P.getY(i), P.getZ(i))); mesh.setColorAt(i, tint.setRGB(C.getX(i) * 1.6, C.getY(i) * 1.6, C.getZ(i) * 1.6)); }
    mesh.name = 'glowworms'; gem.name = 'glowworm'; world.add(far(mesh, 'none', { gone: 200, thin: 140 })); tell('glowworms', 6, P.count);
  }

  /** The room's 64,000 tufts and 6,600 flowers follow the camera in a 68 m square: 13.8 and 1.43 to a square metre. Here they are fields with the same shapes. */
  function meadow(): void {
    const [tuft, ...heads] = w.grass.group.children as Mesh[], at = new Group(); void at;
    const g = tuft.geometry, n = g.attributes.position.count, extra = new Float32Array(n * 4), blade = plain(g, new Color(1 / 3, 1 / 3, 1 / 3));
    // The map says how tall a tussock is, by the room's own two noises. What differs from tuft to tuft is the shader's: how high it stands of that, its seed stalk, how broad
    // it is and which way it is combed. For that each point carries its own height in the shape, by which the shader knows the tuft's size.
    const ways = new Float32Array(n);
    for (let i = 0; i < n; i++) { const t = g.attributes.aBlade.getX(i), side = g.attributes.aFold.getX(i), way = g.attributes.aFold.getY(i), wide = 1.5; extra.set([t, g.attributes.aBlade.getY(i), side, g.attributes.position.getY(i) * (1 - .06 * t * t)], i * 4); ways[i] = way; blade.attributes.position.setXYZ(i, g.attributes.position.getX(i) * wide + Math.cos(0) * .22 * t * t, g.attributes.position.getY(i) * (1 - .06 * t * t), g.attributes.position.getZ(i) * wide); }
    // The normal of a blade says which way its flat side looks, for the two tones of its fold.
    for (let i = 0; i < n; i++) { const way = ways[i]; blade.attributes.normal.setXYZ(i, -Math.sin(way) * .7, .714, Math.cos(way) * .7); }
    blade.setAttribute('aBlade', new BufferAttribute(extra, 4));
    const LOWEST = .144, TALL = .564, top = (h: number): number => (h - LOWEST) / (TALL - LOWEST), name = (m: Mesh, s: string): Mesh => { m.name = s; m.geometry.name = s; return m; };
    zone.field('grass', name(new Mesh(blade, material(plants.blade, {}, { side: 'double' })), 'tuft'), {
      // (whole to 45 m, as in the room, which has it gone at 54. What it loses in shade comes from this zone's own shaders, run with sun and without)
      // Of the cook's coarser tufts the second is as good as the first. The last is one small triangle, and for low grass it came in from 20 m on: a bare lawn.
      // On phones with all its shapes: an iPhone has 54 pictures a second so, 47 in the worst one. Whole tufts are twice the triangles, untimed, and too bright in shade there.
      whole: 45, shapes: 2, onPhones: { whole: 45 }, inShade: { sunny: [.89, .831, .604], turned: .929 },
      perM2: 13.8, reach: 60, size: [LOWEST, TALL], step: 1, density: (x, z) => land.grass(x, z).keep, tint: (x, z) => land.grass(x, z).colour.map((v) => v * 3) as [number, number, number],
      tall: (x, z) => { const t = land.grass(x, z); return top(.35 * (.75 + t.lush * .4) * (.55 + .85 * t.clump)); }, height: (x, z) => w.H.h(x, z) - 250.03,
    });
    heads.forEach((h, k) => {
      const from = h.geometry, part = from.attributes.aPart, count = part.count, g2 = plain(from, new Color(1, 1, 1)), kindOf = from.attributes.aKind;
      const parts = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) { parts.set([part.getY(i), part.getZ(i), from.attributes.aKind.getZ(i), 0], i * 4); g2.attributes.normal.setXYZ(i, 0, 1, 0); }
      // From a few metres off the room swells a spike's bells by 1.4 round their middles and fills the gaps between them. They are built that way, and the shader draws them in
      // again near the eye: the fourth number is how far its middle lies above the point, for each metre of the point's height, and 4 more for a bell, 8 more for a filler. The shader rounds to the nearest 4, so it must stay less than 2 either way.
      // The cook gives a far flower the mean of its numbers. So the tone stands alone, and what is read only near the eye may be a mean of nothing.
      if (k === 2) for (let i = 0; i < count; i++) if (part.getX(i) > .9) { const p = g2.attributes.position, mid = kindOf.getY(i); p.setXYZ(i, p.getX(i) * 1.4, mid + (p.getY(i) - mid) * 1.4, p.getZ(i) * 1.4); const lift = (mid - p.getY(i)) / Math.max(p.getY(i), .05); if (!(Math.abs(lift) < 1.9)) throw new Error(`a spike's bell ${lift} from its middle`); parts[i * 4 + 3] = lift + (part.getX(i) > 1.5 ? 8 : 4); }
      g2.setAttribute('aPart', new BufferAttribute(parts, 4));
      // (how high each point lies in the shape, and how far out: by these the shader finds the plant's size and its true width)
      const lies = new Float32Array(count * 2), P = g2.attributes.position; for (let i = 0; i < count; i++) lies.set([P.getY(i), Math.hypot(P.getX(i), P.getZ(i))], i * 2); g2.setAttribute('uv', new BufferAttribute(lies, 2));
      // Phones draw the coarser shapes as well, from two steps off, and those of a daisy were a bare red stalk: its petals went first. As loose leaves they stay.
      // (the kit takes a copy of a field's shape, and a copy isn't known as leaves any more: so it gets this one)
      if (k === 0) { leaves(g2, { each: 1, last: 4 }); g2.clone = () => g2; }
      const what = ['daisies', 'umbels', 'spikes'][k];
      // (Low paints most things at their points and moves none: there the swollen bells stayed swollen, three times too large in front of your feet, and all one pale blue)
      zone.field(what, name(new Mesh(g2, material(plants.flower, { close: k === 2 ? 0 : .28 }, { side: 'double', painted: false })), what), {
        // Of the coarser shapes the cook left the daisies and umbels a stalk without petals and the bells petals without a stalk.
        whole: 45, shapes: 1, onPhones: { shapes: 1 }, inShade: { sunny: [.682, .627, .518], turned: 1 },
        // (without `whole` the engine keeps every plant up to an eighth of the reach: 20 m, about where the room starts to fade them)
        perM2: 1.43, reach: 160, size: [.82, 2], step: 1, density: (x, z) => { const f = land.flowers(x, z); return f.keep * f.kinds[k]; }, tint: (x, z) => land.flowers(x, z).petals[k],
        tall: (x, z) => ((.82 + .54 * (((x * 41.3 + z * 17.7) % 1 + 1) % 1)) * (1 + .47 * land.flowers(x, z).big) - .82) / 1.18, height: (x, z) => w.H.h(x, z) - 250.02,
      });
    });
  }
}
