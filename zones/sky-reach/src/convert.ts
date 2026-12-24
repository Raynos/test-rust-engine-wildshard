// Turns the room's three.js scene into one the engine can carry: the room's GLSL materials become
// this zone's shaders, and each mesh keeps only the point data its shader reads.
import { travel } from './travel.ts';
import {
  BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, PointLight, Vector3,
  type DataTexture, type Object3D, type ShaderMaterial, type SkinnedMesh, type Texture,
} from 'three';
import { far, kind, leaves as looseLeaves, pixels, shareRepeats, surface, throwsShade, type Shader, type SurfaceMaterial, type Zone } from '@engine2/sdk';
import * as land from '../shaders/land.ts';
import * as things from '../shaders/things.ts';
import * as air from '../shaders/air.ts';
import * as beast from '../shaders/whale.ts';
import { detailPlate } from './room/render/detail.ts';
import { leaves } from './room/render/leafAtlas.ts';
import { noise2 } from './noise.ts';
import { land as lighter, simplified } from './slim.ts';
import { biggest, leaves as leavesEarly } from './leave.ts';
import { clumps, looseBlades, type Tuft } from './lawn.ts';

type Geo = BufferGeometry;
type Settings = Record<string, any>;
const SHADOW_ONLY = 2;
const f32 = (n: number): Float32Array => new Float32Array(n);
const linear = (byte: number): number => Math.pow(byte / 255, 2.2);     // the room's own decode
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export interface Report { meshes: number; dropped: Map<string, number>; byShader: Map<string, number>; tufts: number; lamps: number }

export function convert(root: Object3D, zone: Zone): Report {
  const plate = detailPlate(), shoots = leaves();
  const none = pixels(new Uint8Array([0, 0, 0, 255]), 1, 1, { srgb: false, wrap: 'clamp', name: 'no wheel marks' });
  const report: Report = { meshes: 0, dropped: new Map(), byShader: new Map(), tufts: 0, lamps: 0 };
  const count = (name: string, triangles: number): void => { report.byShader.set(name, (report.byShader.get(name) ?? 0) + triangles); };
  const drop = (why: string): void => { report.dropped.set(why, (report.dropped.get(why) ?? 0) + 1); };

  const materials = new Map<string, SurfaceMaterial>();
  const material = (shader: Shader, double: boolean, settings: Settings = {}, look: object = {}): SurfaceMaterial => {
    const key = `${shader.module.name} ${double} ${JSON.stringify(settings, (k, v) => (v?.isTexture ? v.uuid : v))}`;
    let m = materials.get(key);
    if (!m) {
      const pictures = Object.fromEntries(shader.textures.filter((t) => !(t in settings)).map((t) => [t, t === 'shoots' ? shoots : plate]));
      materials.set(key, (m = surface(shader, { ...pictures, ...settings }, { side: double ? 'double' : 'front', ...look } as any)));
    }
    return m;
  };

  // ---- one mesh of the room becomes one or more here, hung on the same parent ----
  const place = (from: Object3D, geometry: Geo, m: SurfaceMaterial, name: string): Mesh => {
    const many = (from as InstancedMesh).isInstancedMesh ? from as InstancedMesh : null, mesh = many ? new InstancedMesh(geometry, m, many.count) : new Mesh(geometry, m);
    if (many) { (mesh as InstancedMesh).instanceMatrix = many.instanceMatrix; (mesh as InstancedMesh).instanceColor = many.instanceColor; }
    mesh.name = `${from.name || name}`;
    mesh.position.copy(from.position); mesh.quaternion.copy(from.quaternion); mesh.scale.copy(from.scale);
    if (!from.matrixAutoUpdate) { mesh.matrixAutoUpdate = false; mesh.matrix.copy(from.matrix); }
    mesh.visible = from.visible;
    from.parent!.add(mesh);
    report.meshes++; count(m.shader.module.name, geometry.index!.count / 3 * (many?.count ?? 1));
    return mesh;
  };

  const stems = new Map<Geo, { trunk: Geo | null; rest: Geo | null }>();
  const split = new Map<Geo, Part[]>(), family: Record<string, Shader> = { ...things, sail: beast.sail };
  const prop = (mesh: Mesh, double: boolean, sail: boolean): void => {
    let parts = split.get(mesh.geometry);
    if (!parts) split.set(mesh.geometry, (parts = partsOf(mesh.geometry, sail, (mesh.material as ShaderMaterial).uniforms.uSwayScale.value)));
    for (const p of parts) {
      const look = material(family[p.shader], double, p.settings);
      if (!travel.on || mesh.name !== 'roots') { place(mesh, p.geometry, look, p.shader); continue; }
      // A hanging root keeps its one thick stem from afar. Its thinner arms and leaves draw back into the cliff before 500 m.
      let two = stems.get(p.geometry);
      if (!two) { const { trunk, rest } = p.shader === 'foliage' ? { trunk: null, rest: p.geometry } : biggest(p.geometry); stems.set(p.geometry, (two = { trunk: trunk && simplified(trunk, .04, Object.keys(trunk.attributes).filter((k) => k !== 'position' && k !== 'normal')), rest })); }
      if (two.trunk) place(mesh, two.trunk, look, p.shader).name = 'root stems';
      if (two.rest) far(place(mesh, two.rest, look, p.shader), 'none');
    }
  };

  const terrain = (mesh: Mesh): void => {
    const g = mesh.geometry, u = (mesh.material as ShaderMaterial).uniforms, n = g.attributes.position.count, out = trimmed(g);
    // Ledges and turf hang on a whole island. The room draws them within 205 m; here they leave at 500 m, into the rock.
    const slabs = travel.on ? g.userData.slabs as number : 0, all = out.index!.array as Uint32Array, less = (from: number, to: number): BufferAttribute => new BufferAttribute(lighter(out.attributes.position.array as Float32Array, all.slice(from, to), .1, .3, .1), 1);
    if (travel.on) out.setIndex(less(slabs, all.length));
    const colour = f32(n * 3), uv = f32(n * 2), c = g.attributes.color, look = landLook(u);
    for (let i = 0; i < n; i++) { colour.set(look(g, i), i * 3); uv.set([Math.min(c.getX(i), .999) + (c.getY(i) > .5 ? 2 : 0), c.getW(i)], i * 2); }
    out.setAttribute('color', new BufferAttribute(colour, 3)); out.setAttribute('uv', new BufferAttribute(uv, 2)); out.setAttribute('aMat', g.attributes.aMat);
    const v = (name: string): number[] => u[name].value.toArray(), marks = u.uWheelMarks.value as DataTexture | null;
    const wheels: Texture = marks ?? none, look2 = material(land.ground, false, { grass: v('uGrass'), grass2: v('uGrass2'), rock: v('uRock'), rock2: v('uRock2'), dirt: v('uDirt'), under: v('uUnder'), wheelUV: v('uWheelUV'), wheels });
    if (slabs) { const hung = out.clone(); hung.setIndex(less(0, slabs)); out.computeBoundingSphere(); leavesEarly(place(mesh, hung, look2, 'ledges'), out.boundingSphere!.center.clone()); }
    place(mesh, out, look2, 'island');
  };

  const crowns = new Map<Geo, Geo>();
  const canopy = (mesh: Mesh): void => {
    const known = crowns.get(mesh.geometry); if (known) { kind(place(mesh, known, material(land.canopy, true, {}, { alpha: 'mask', cutoff: .4 }), 'leaves'), 'tree'); return; }
    const g = mesh.geometry, n = g.attributes.position.count, out = trimmed(g), c = g.attributes.color.array, s = g.attributes.aStem.array, colour = f32(n * 4), leaf = f32(n * 2);
    for (let i = 0; i < n; i++) {
      colour.set([linear(c[i * 4]), linear(c[i * 4 + 1]), linear(c[i * 4 + 2]), c[i * 4 + 3] / 255], i * 4);
      leaf.set([s[i * 4] / 255, s[i * 4 + 2] > 0 ? 1 + s[i * 4 + 1] / 255 : 0], i * 2);
    }
    out.setAttribute('uv', g.attributes.uv); out.setAttribute('color', new BufferAttribute(colour, 4)); out.setAttribute('aLeaf', new BufferAttribute(leaf, 2));
    // Loose boughs of mixed sizes: near by nothing changes, and the cook fits one closed far shape to each crown. Without the mark it slides their points and gets stuck at 28 triangles a tree, 8 km away.
    crowns.set(g, looseLeaves(out, { islands: true }));
    kind(place(mesh, crowns.get(g)!, material(land.canopy, true, {}, { alpha: 'mask', cutoff: .4 }), 'leaves'), 'tree');
  };

  // ---- grass: every tuft in the zone is one shape with one material ----
  const tuft = tuftOf(), turf = surface(land.grass, {}, { side: 'double' });
  const LAWN = { gone: 400, thin: 120 };
  const grass = (mesh: Mesh): void => {
    const g = mesh.geometry as any, at = g.attributes.aPos.array, info = g.attributes.aInfo.array, n = g.instanceCount as number, u = (mesh.material as ShaderMaterial).uniforms;
    const one = u.uGrass.value as Vector3, two = u.uGrass2.value as Vector3, m = new Matrix4(), c = new Color();
    if (travel.on) {
      const tufts: Tuft[] = [];
      for (let i = 0; i < n; i++) {
        const k = smooth(.38, .78, info[i * 4 + 1] + (noise2(at[i * 4] * .23, at[i * 4 + 2] * .23) - .5) * .35), [r, gr, b] = [one.x + (two.x - one.x) * k, one.y + (two.y - one.y) * k, one.z + (two.z - one.z) * k], l = r * .3 + gr * .6 + b * .1;
        tufts.push({ x: at[i * 4], y: at[i * 4 + 1], z: at[i * 4 + 2], size: at[i * 4 + 3], turn: info[i * 4], nx: info[i * 4 + 2], nz: info[i * 4 + 3], colour: [r + (l * 1.38 - r) * .34, gr + (l * 1.06 - gr) * .34, b + (l * .62 - b) * .34] });
      }
      let moving = false; for (let o: Object3D | null = mesh; o; o = o.parent) moving ||= !!o.userData.moves;
      const made = moving ? [far(kind(new Mesh(looseBlades(tufts), turf), 'tree'), 'none')] : clumps(tufts).map(([shape, matrices, colours]) => { const many = new InstancedMesh(shape, turf, matrices.length); matrices.forEach((x, i) => { many.setMatrixAt(i, x); many.setColorAt(i, c.setRGB(...colours[i])); }); return kind(far(many, 'none', LAWN), 'tree'); });     // (a 'plant' can't say where it leaves, and what is 'static' is solid)
      // The room's grass throws no shade (its `grass.ts` never gets the shadow's layer), and a 'tree' here would.
      for (const o of made) { o.name = 'grass'; throwsShade(o, false); o.matrixAutoUpdate = false; o.matrix.copy(mesh.matrix); mesh.parent!.add(o); }
      report.tufts += n; count('grass', moving ? 7 * n : 21 * n); return;
    }
    const copies = new InstancedMesh(tuft, turf, n);
    for (let i = 0; i < n; i++) {
      const [x, y, z, s] = [at[i * 4], at[i * 4 + 1], at[i * 4 + 2], at[i * 4 + 3]], turn = info[i * 4], nx = info[i * 4 + 2], nz = info[i * 4 + 3], co = Math.cos(turn) * s, si = Math.sin(turn) * s;
      // Turned, sized, then sheared to stand on the slope, which also gives it the slope's normal.
      m.set(co, 0, si, x, -nx * co + nz * si, s, -nx * si - nz * co, y, -si, 0, co, z, 0, 0, 0, 1);
      copies.setMatrixAt(i, m);
      const k = smooth(.38, .78, info[i * 4 + 1] + (noise2(x * .23, z * .23) - .5) * .35), r = one.x + (two.x - one.x) * k, gr = one.y + (two.y - one.y) * k, b = one.z + (two.z - one.z) * k, l = r * .3 + gr * .6 + b * .1;
      copies.setColorAt(i, c.setRGB(r + (l * 1.38 - r) * .34, gr + (l * 1.06 - gr) * .34, b + (l * .62 - b) * .34));
    }
    copies.name = 'grass'; copies.matrixAutoUpdate = false; copies.matrix.copy(mesh.matrix);
    mesh.parent!.add(kind(copies, 'plant'));
    report.tufts += n; count('grass', 21 * n);
  };

  // ---- thin and glowing things ----
  const wind = (mesh: Mesh): void => {
    const g = mesh.geometry, u = (mesh.material as ShaderMaterial).uniforms, n = g.attributes.position.count, p = g.attributes.position.array, side = g.attributes.aSide.array, info = g.attributes.aInfo.array;
    const pos = f32(n * 3), uv = f32(n * 2), run = f32(n * 2), out = new BufferGeometry();
    for (let i = 0; i < n; i++) {
      const across = info[i * 4 + 1] * info[i * 4 + 3];
      for (let k = 0; k < 3; k++) pos[i * 3 + k] = p[i * 3 + k] + side[i * 3 + k] * across;
      uv.set([info[i * 4], info[i * 4 + 1]], i * 2); run.set([info[i * 4 + 2], u.uLen.value], i * 2);
    }
    out.setAttribute('position', new BufferAttribute(pos, 3)); out.setAttribute('normal', new BufferAttribute(new Float32Array(side), 3)); out.setAttribute('uv', new BufferAttribute(uv, 2)); out.setAttribute('aRun', new BufferAttribute(run, 2)); out.setIndex(g.index);
    const look = material(air.wind, true, { colour: u.uColor.value.toArray().map((v: number) => v * (travel.on ? .5 : 1)), speed: u.uSpeed.value, spire: u.uSpire.value }, { alpha: 'add', fog: false });
    if (!travel.on) { place(mesh, out, look, 'wind'); return; }
    // From 500 m two lines of each sixteen still show where the wind goes, with a bend every 16 m. The rest leave there.
    const lines: number[] = [0]; for (let i = 2; i < n; i += 2) if (info[i * 4] < info[i * 4 - 4]) lines.push(i);
    const strip = (keep: (line: number) => boolean, step: number): Geo => {
      const ix: number[] = []; lines.forEach((from, l) => { const last = (lines[l + 1] ?? n) - 2; if (keep(l)) for (let a = from; a < last;) { const b = Math.min(last, a + step * 2); ix.push(a, a + 1, b, a + 1, b + 1, b); a = b; } });
      const g2 = out.clone(); g2.setIndex(ix); return g2;
    };
    const afar = place(mesh, strip((l) => l % 8 === 3, 4), look, 'wind'); if (mesh.userData.gone) soft(afar, mesh.userData.gone, true);
    // In parts of about 800 triangles: the cook simplifies a bigger thing until it fits one group, here to 35 m of error.
    let part = 0, size = 0; const parts = lines.map((from, l) => { if (l % 8 === 3) return -1; const more = (lines[l + 1] ?? n) - from; if (size && size + more > 800) { part++; size = 0; } size += more; return part; });
    for (let k = 0; k <= part; k++) leavesEarly(place(mesh, strip((l) => parts[l] === k, 1), look, 'wind up close'));
  };
  const glowGeo = (g: Geo, colour: (i: number) => number[], uv: (i: number) => number[], extra: (i: number) => number[]): Geo => {
    const n = g.attributes.position.count, out = trimmed(g), c = f32(n * 3), t = f32(n * 2), e = f32(n * 3);
    for (let i = 0; i < n; i++) { c.set(colour(i), i * 3); t.set(uv(i), i * 2); e.set(extra(i), i * 3); }
    if (!g.attributes.normal) out.computeVertexNormals();
    out.setAttribute('color', new BufferAttribute(c, 3)); out.setAttribute('uv', new BufferAttribute(t, 2)); out.setAttribute('aGlow', new BufferAttribute(e, 3));
    return out;
  };
  const light = (): SurfaceMaterial => material(air.glow, true, { fades: travel.on ? 1 : 0 }, { alpha: 'add', fog: false });
  /** Its shader has faded it out by 240 m; `gone` counts from its middle, so what is wide goes later. */
  const soft = (mesh: Mesh, gone: number, middle = false): Mesh => {
    let moves = false; mesh.traverseAncestors((o) => { moves ||= o.userData.moves === true; });     // the engine decides when those leave
    return !travel.on ? mesh : moves ? far(mesh, 'none') : far(mesh, 'none', { gone, thin: gone * .8, ...(middle ? { from: 'own middle' as const } : {}) });     // `middle`: its points are in the room's coordinates
  };
  const orb = new IcosahedronGeometry(1, travel.on ? 1 : 2);
  { const n = orb.attributes.position.count; orb.setAttribute('normal', orb.attributes.position.clone()); orb.setIndex([...Array(n).keys()]); orb.setAttribute('aGlow', new BufferAttribute(f32(n * 3), 3));
    orb.setAttribute('color', new BufferAttribute(f32(n * 3).fill(BRIGHT), 3)); }     // some shine above 1, and a copy's tint can't
  const halos = (mesh: Mesh): void => {
    const c = mesh.geometry.attributes.aCenter.array, k = mesh.geometry.attributes.aColor.array, n = c.length / 12, copies = new InstancedMesh(orb, material(air.glow, false, { fades: travel.on ? 1 : 0 }, { alpha: 'add', fog: false }), n), m = new Matrix4(), tint = new Color();
    for (let i = 0; i < n; i++) {
      const s = k[i * 16 + 3];
      copies.setMatrixAt(i, m.makeScale(s, s, s).setPosition(c[i * 12], c[i * 12 + 1], c[i * 12 + 2]));
      copies.setColorAt(i, tint.setRGB(k[i * 16], k[i * 16 + 1], k[i * 16 + 2]).multiplyScalar(1 / BRIGHT));
    }
    copies.name = 'halos'; mesh.parent!.add(copies); soft(copies, 300); count('glow', n * orb.index!.count / 3);     // the shader fades them out
  };

  const water = (mesh: Mesh): void => {
    const g = mesh.geometry, u = (mesh.material as ShaderMaterial).uniforms, out = trimmed(g), n = g.attributes.position.count, up = f32(n * 3);
    for (let i = 0; i < n; i++) up[i * 3 + 1] = 1;
    out.setAttribute('normal', new BufferAttribute(up, 3)); out.setAttribute('depth', g.attributes.depth);
    place(mesh, out, material(air.water, false, { basin: u.uBasin.value.toArray(), pier: u.uPier.value.toArray(), skiff: u.uSkiff.value.toArray() }, { alpha: 'blend' }), 'water');
  };
  const storm = (mesh: Mesh): void => {
    const g = mesh.geometry, out = trimmed(g);
    out.setAttribute('uv', g.attributes.uv);
    const shell = place(mesh, out, material(air.storm, true, { layer: (mesh.material as ShaderMaterial).uniforms.uLayer.value }, { alpha: 'blend', fog: false }), 'storm');
    if (!travel.on || !shell.visible) return;
    // From 240 m on the baked look has the clearness of the copy alone: here none, or the storm would be a purple drum.
    const group = zone.scatter('storm', shell, 1, (spot) => { spot.alpha = 0; }), clear = group.children[0];
    group.removeFromParent(); shell.parent!.add(clear); shell.removeFromParent();
    soft(clear as Mesh, 420);     // the copy already holds the shell's own place
  };
  const whale = (mesh: Mesh): void => {
    const g = simplified(mesh.geometry, .03, ['aBody']), n = g.attributes.position.count, p = g.attributes.position.array, body = g.attributes.aBody.array, uv = f32(n * 2), c = f32(n * 3);
    for (let i = 0; i < n; i++) { uv.set([p[i * 3 + 2], p[i * 3 + 1]], i * 2); c.set(body[i * 4] < .5 && body[i * 4 + 2] < -.2 ? [.6, .45, .3] : [.024, .19, .24], i * 3); }
    g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('color', new BufferAttribute(c, 3));
    place(mesh, g, material(beast.whale, true), 'whale');
  };

  // ---- whole props that were merged again and again: a lantern, a bollard, a length of deck. Each is stored once ----
  // aMat packs the kind of surface, its finish, sway, glow and light through. Its two grain bits say which way timber lay in the merged shape: copies carry their own.
  const shared = shareRepeats(root, {
    only: (mesh) => { const m = mesh.material as ShaderMaterial; return !!m.uniforms?.uDissolve && !('KITEWICK_SAIL' in (m.defines ?? {})) && mesh.layers.mask !== SHADOW_ONLY; },
    ignore: ['aMat'], same: (g, i) => { const a = g.attributes.aMat.array, o = i * 4, code = a[o]; return (((code & 31) < 16 ? code & 0xf3 : code) << 24) | (a[o + 1] << 16) | (a[o + 2] << 8) | a[o + 3]; },
    tint: (c) => c.setRGB(c.r ** 2.2, c.g ** 2.2, c.b ** 2.2),
  });
  if (process.env.SKY_REACH_TELL) console.log('shared', shared);

  // ---- the walk: sort by which program a mesh was drawn with ----
  const list: Mesh[] = [];
  root.traverse((o) => { if ((o as Mesh).isMesh) list.push(o as Mesh); });
  for (const mesh of list) {
    const m = mesh.material as ShaderMaterial, u = m.uniforms ?? {}, hold = mesh.parent!;
    if (mesh.layers.mask === SHADOW_ONLY) drop('shadow-only copies of leaves and of the whale: the engine casts from what is drawn');
    else {
      if ((mesh as unknown as SkinnedMesh).isSkinnedMesh) freeze(mesh as unknown as SkinnedMesh);
      if (u.uWheelMarks) terrain(mesh);
      else if (u.uDissolve) prop(mesh, 'DOUBLE_SIDED_N' in (m.defines ?? {}), 'KITEWICK_SAIL' in (m.defines ?? {}));
      else if (u.uShoot) canopy(mesh);
      else if (u.uFade) grass(mesh);
      else if (u.uSpeed) wind(mesh);
      else if (u.uBasin) water(mesh);
      else if (u.uHinge) whale(mesh);
      else if (u.uBlink) place(mesh, openEye(mesh.geometry), material(beast.eye, true, { side: u.uSide.value }), 'eye');
      else if (u.uThin) storm(mesh);
      else if (u.uAlong) {
        const t = mesh.geometry.attributes.aUv, along = u.uAlong.value > 0 ? 1 : 0;
        soft(place(mesh, glowGeo(mesh.geometry, () => [.5, 1.6, 1.9], (i) => [t.getX(i), t.getY(i)], (i) => [3, t.getZ(i), along]), light(), 'bridge of light'), 400, true).visible = true;
      } else if (mesh.geometry.attributes.contour) place(mesh, flameShape(mesh.geometry), material(air.flame, false, {}, { alpha: 'blend' }), 'flame');
      else if (mesh.geometry.attributes.aCorner) halos(mesh);
      else if (mesh.geometry.attributes.aColor) {
        const c = mesh.geometry.attributes.aColor, t = mesh.geometry.attributes.aUv;
        soft(place(mesh, glowGeo(mesh.geometry, (i) => [c.getX(i), c.getY(i), c.getZ(i)], (i) => [t.getX(i), t.getY(i)], (i) => [c.getW(i) > .5 ? 2 : 1, 0, 0]), light(), 'soft light'), 400, true);
      } else if (u.uStrength) drop("the Bellwing's silver thread, a quest's hint");
      else throw new Error(`sky-reach: no shader here stands in for ${mesh.name || hold.name || 'a mesh'} (${Object.keys(u).join(' ')})`);
    }
    // Things that hang on the mesh stay; only its own shape goes.
    if (mesh.children.length === 0) hold.remove(mesh); else { mesh.geometry = EMPTY; mesh.material = turf; }
  }
  return report;
}
const BRIGHT = 1.5;
const EMPTY = new BufferGeometry().setAttribute('position', new BufferAttribute(f32(0), 3)).setAttribute('uv', new BufferAttribute(f32(0), 2)).setIndex([]);

/** A new geometry with the same points, and only the triangles the room draws from close by. */
function trimmed(g: Geo): Geo {
  const out = new BufferGeometry(), ix = g.index!.array, start = g.drawRange.start, end = Math.min(ix.length, start + g.drawRange.count);
  out.setAttribute('position', g.attributes.position);
  if (g.attributes.normal) out.setAttribute('normal', normalsOf(g));
  out.setIndex(new BufferAttribute(Uint32Array.from(ix.slice(start, end)), 1));
  return out;
}
/** The room packs normals as four signed bytes. */
function normalsOf(g: Geo): BufferAttribute {
  const a = g.attributes.normal, out = f32(a.count * 3);
  for (let i = 0; i < a.count; i++) out.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
  return new BufferAttribute(out, 3);
}

/** A piece of a prop mesh that one shader draws with one set of settings. */
interface Part { shader: string; settings: Settings; geometry: Geo }

/** Which shader draws a kind and finish of the room's one prop material, and what it needs to know once. */
function familyOf(kindOf: number, finish: number, glow: number, sways: boolean, through: number): [string, Settings] {
  if (glow > 0) return ['lamp', { fire: kindOf === 4 && finish === 21 ? 1 : 0 }];
  if (kindOf === 7) return ['metal', {}];
  if (kindOf === 2 || kindOf === 6) return ['stone', { paved: kindOf === 6 ? 1 : 0 }];
  if (kindOf === 3 || kindOf === 1) return ['foliage', { through }];
  if (finish >= 17 && finish <= 28 && finish !== 27) return ['hide', { finish, through }];
  return [sways ? 'cloth' : 'wood', { finish: finish >= 29 ? 16 : finish >= 4 && finish < 16 ? 4 : finish < 4 ? 0 : finish, through: finish >= 29 ? .32 : through }];
}

/**
 * Sorts a merged prop mesh into families, and works out what the room's pixel shader worked out for each
 * pixel: how far across its own face a point is, in metres. A point shared by faces that look different
 * ways is split. This is done in the shape's rest pose, so nothing swims when the thing moves.
 */
function partsOf(g: Geo, sail: boolean, swayScale: number): Part[] {
  const pos = g.attributes.position.array, nor = g.attributes.normal, col = g.attributes.color.array, mat = g.attributes.aMat.array, bolt = g.attributes.aBolt?.array, n = g.attributes.position.count;
  const ix = g.index!.array, start = g.drawRange.start, end = Math.min(ix.length, start + g.drawRange.count);
  interface Making { shader: string; settings: Settings; at: Map<number, number>; pos: number[]; nor: number[]; uv: number[]; col: number[]; extra: number[]; idx: number[] }
  const parts = new Map<string, Making>();
  for (let t = start; t < end; t += 3) {
    const a = ix[t], b = ix[t + 1], c = ix[t + 2], kindOf = mat[a * 4] >> 5, finish = mat[a * 4] & 31;
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2], vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx);
    if (nx + ny + nz < 1e-10) continue;     // a sliver with no area
    const sways = finish < 29 && (mat[a * 4 + 1] > 0 || mat[b * 4 + 1] > 0 || mat[c * 4 + 1] > 0);
    const [shader, settings] = sail ? ['sail', {}] as [string, Settings] : familyOf(kindOf, finish, mat[a * 4 + 2], sways, Math.round(mat[a * 4 + 3] / 12.75) / 20), timber = settings.finish === 4;
    // Which two directions the face lies in: 0 = x z, 1 = z y, 2 = x y; timber runs along its grain first.
    let face: number;
    if (timber) { const g3 = finish >> 2; face = g3 === 1 ? (nz > ny ? 2 : 0) : g3 === 2 ? (nz > nx ? 3 : 4) : nx > ny ? 1 : 5; } else face = ny > Math.max(nx, nz) ? 0 : nx > nz ? 1 : 2;
    const key = shader + JSON.stringify(settings);
    let part = parts.get(key);
    if (!part) parts.set(key, (part = { shader, settings, at: new Map(), pos: [], nor: [], uv: [], col: [], extra: [], idx: [] }));
    for (const v of [a, b, c]) {
      let at = part.at.get(v * 6 + face);
      if (at === undefined) {
        part.at.set(v * 6 + face, (at = part.pos.length / 3));
        const own = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], o = v * 4, [l, r] = FACES[face], sway = (mat[o + 1] / 255) * swayScale, on = sail && bolt![v * 3 + 2] > .5;
        part.pos.push(...own); part.nor.push(nor.getX(v), nor.getY(v), nor.getZ(v)); part.col.push(linear(col[o]), linear(col[o + 1]), linear(col[o + 2]), col[o + 3] / 255);
        part.uv.push(on ? bolt![v * 3] : own[l], on ? bolt![v * 3 + 1] : own[r]);
        if (sail) part.extra.push(on ? bolt![v * 3 + 2] : 0, sway, mat[o + 3] / 255);
        else if (shader === 'lamp') part.extra.push(sway, (mat[o + 2] / 255) * 8);
        else if (shader === 'foliage' || shader === 'cloth') part.extra.push(sway);
      }
      part.idx.push(at);
    }
  }
  return [...parts.values()].map((p) => {
    const geometry = new BufferGeometry(), count = p.pos.length / 3, set = (name: string, list: number[], size: number) => geometry.setAttribute(name, new BufferAttribute(Float32Array.from(list), size));
    set('position', p.pos, 3); set('normal', p.nor, 3); set('uv', p.uv, 2); set('color', p.col, 4);
    if (p.extra.length) set(p.shader === 'sail' ? 'aPanel' : p.shader === 'lamp' ? 'aLamp' : 'sway', p.extra, p.extra.length / count);
    geometry.setIndex(new BufferAttribute(Uint32Array.from(p.idx), 1));
    return { shader: p.shader, settings: p.settings, geometry };
  });
}

/** What an island's shader paints, as one plain colour for each point: the look from far away. */
function landLook(u: Settings): (g: Geo, i: number) => number[] {
  const v = (name: string): number[] => u[name].value.toArray(), [grass, grass2, rock, rock2, dirt, under] = ['uGrass', 'uGrass2', 'uRock', 'uRock2', 'uDirt', 'uUnder'].map(v), lerp = (a: number[], b: number[], t: number): number[] => a.map((x, i) => x + (b[i] - x) * t);
  return (g, i) => {
    const m = g.attributes.aMat, tint = g.attributes.color.getX(i), ao = g.attributes.color.getW(i), p = g.attributes.position, stone = smooth(.38, .62, m.getX(i)), path = smooth(.35, .6, m.getY(i));
    let turf = lerp(grass, grass2, smooth(.38, .78, tint + (noise2(p.getX(i) * .23, p.getZ(i) * .23) - .5) * .35)); const l = turf[0] * .3 + turf[1] * .6 + turf[2] * .1;
    turf = lerp(turf, [l * 1.38, l * 1.06, l * .62], .34).map((x, k) => x * [.71, .77, .515][k]);
    const wall = lerp(rock2, rock, .64).map((x, k) => x * (.62 + tint * .76) * [.62, .57, .53][k]);
    return lerp(lerp(turf, dirt.map((x) => x * .9), path * (1 - stone)), lerp(wall, under.map((x) => x * .72), m.getZ(i) * .9), stone).map((x) => x * (.5 + .5 * ao));
  };
}
const FACES = [[0, 2], [2, 1], [0, 1], [1, 0], [1, 2], [2, 0]] as const;

/** The room's tuft of seven blades. uv.y is height. */
function tuftOf(): Geo {
  const pos: number[] = [], uv: number[] = [], nor: number[] = [], idx: number[] = [];
  const put = (x: number, y: number, z: number): void => { pos.push(x, y, z); uv.push(0, y); nor.push(0, 1, 0); };
  for (let b = 0; b < 7; b++) {
    const a = (b / 7) * Math.PI * 2 + b * .7, lean = .22 + (b % 3) * .12, h = .75 + ((b * 37) % 10) / 28, w = .052, dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, spread = .1 + ((b * 13) % 7) * .035;
    const ox = dx * spread, oz = dz * spread, base = pos.length / 3, mx = ox + dx * lean * .4, mz = oz + dz * lean * .4;
    put(ox - px * w, 0, oz - pz * w); put(ox + px * w, 0, oz + pz * w); put(mx - px * w * .7, h * .5, mz - pz * w * .7); put(mx + px * w * .7, h * .5, mz + pz * w * .7); put(ox + dx * lean, h, oz + dz * lean);
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(nor), 3)); g.setAttribute('uv', new BufferAttribute(Float32Array.from(uv), 2)); g.setIndex(idx);
  return g;
}

/** Bones can't be carried: put the shape where its bones hold it now. */
function freeze(mesh: SkinnedMesh): void {
  mesh.updateWorldMatrix(true, false); mesh.skeleton.update();
  const g = mesh.geometry.clone(), p = g.attributes.position, v = new Vector3(), out = f32(p.count * 3);
  for (let i = 0; i < p.count; i++) mesh.getVertexPosition(i, v).toArray(out, i * 3);
  g.setAttribute('position', new BufferAttribute(out, 3));
  g.computeVertexNormals();
  mesh.geometry = g;
}

/** The eye's lids and ball are raised in the room's shader; here they are raised once, open. */
function openEye(g: Geo): Geo {
  const p = g.attributes.position, uvs = g.attributes.uv, out = g.attributes.aRadial, n = p.count, pos = f32(n * 3);
  for (let i = 0; i < n; i++) {
    const x = uvs.getX(i), y = uvs.getY(i), r = Math.hypot(x * 1.08, y * 1.12), slope = -.191 * x - .078, h = .75 * Math.sqrt(Math.max(0, 1 - 2.36 * x * x));
    const upper = slope + .489 * h + .026, lower = slope - .401 * h - .025, blend = 1 - smooth(.59, 1, r), ball = Math.max(0, 1 - (x * 1.41) ** 2 - (y * 1.52) ** 2);
    const lift = .24 * blend + Math.exp(-34 * Math.abs(y - upper - .18) ** 2) * .82 * blend + Math.exp(-117 * Math.abs(y - lower + .063) ** 2) * .14 * blend + 1.04 * ball - .105;
    pos.set([p.getX(i) + out.getX(i) * lift, p.getY(i) + out.getY(i) * lift, p.getZ(i) + out.getZ(i) * lift], i * 3);
  }
  const made = new BufferGeometry();
  made.setAttribute('position', new BufferAttribute(pos, 3)); made.setIndex(g.index); made.computeVertexNormals();
  made.setAttribute('uv', uvs); made.setAttribute('color', new BufferAttribute(f32(n * 3).fill(.12), 3));
  return simplified(made, .006, ['uv', 'color']);
}

/** The room keeps every flame point at its wick and shapes it in the shader. This is the same shape at rest. */
function flameShape(g: Geo): Geo {
  const p = g.attributes.position, c = g.attributes.contour, f = g.attributes.fuel, n = p.count, pos = f32(n * 3), uv = f32(n * 2), extra = f32(n * 4);
  for (let i = 0; i < n; i++) {
    const a = c.getX(i), h = c.getY(i), id = c.getZ(i), seed = c.getW(i), radius = f.getX(i), height = f.getY(i), spark = id >= 12;
    let x: number, y: number, z: number, heat: number;
    if (!spark) {
      const edge = id >= .5 ? 1 : 0, angle = id * 2.39996 + seed * .16, shape = Math.pow(Math.max(.0005, 1 - h), .72) * (.783 + .318 * Math.sin(h * 4.34 + .176)), fringe = 1 + .11 * Math.sin(3 * a + 2.27 * h);
      const reach = (edge ? .433 : .72) * shape * fringe, neck = edge ? .544 * (1 - .447 * h) : 0, up = h * (edge ? .698 + .172 * Math.sin(seed + 1) : 1);
      x = radius * (Math.cos(angle) * neck + Math.cos(a) * reach) + .86 * height * up * up * .151; z = radius * (Math.sin(angle) * neck + Math.sin(a) * reach) + .5 * height * up * up * .151; y = height * up;
      heat = 1 - h + (edge ? -.243 : .315);
    } else {
      const size = .012 + .018 * Math.abs(Math.sin(seed * 15)), r = seed + 1.3, wide = size * (1 - Math.abs(h - .5) * 2);
      x = radius * (.68 * Math.cos(r) + Math.cos(a) * wide); z = radius * (.68 * Math.sin(r) + Math.sin(a) * wide); y = height * (1.08 + (h - .5) * size * 1.67); heat = .46;
    }
    pos.set([p.getX(i) + x, p.getY(i) + y, p.getZ(i) + z], i * 3); uv.set([a, heat], i * 2); extra.set([h, seed, height, spark ? Math.min(2.6, height * 1.52) : 0], i * 4);
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3)); out.setIndex(g.index); out.computeVertexNormals();
  out.setAttribute('uv', new BufferAttribute(uv, 2)); out.setAttribute('aFlame', new BufferAttribute(extra, 4));
  return travel.on ? simplified(out, .008, ['uv', 'aFlame']) : out;
}

/** The room lights only the four lamps nearest the player. The engine can hold them all. */
export function lamps(all: any[], root: Object3D): number {
  let n = 0;
  for (const l of all) {
    const c = l.color as Color, peak = Math.max(c.r, c.g, c.b), lamp = new PointLight(new Color(c.r / peak, c.g / peak, c.b / peak), (peak * Math.PI) / 1.16, l.radius, 2);
    lamp.position.copy(l.local); lamp.name = l.fire ? 'fire' : 'lamp';
    (l.anchor ?? root).add(lamp); n++;
  }
  return n;
}
