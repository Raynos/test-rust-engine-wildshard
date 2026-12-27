// A picture of what stands round a place, painted on a round wall: the bank of a pond for its water to mirror, or hills past the zone's edge for
// its sky. It is worked out while the zone is built, from the zone's own shapes and shaders, so nobody has to photograph anything. The shader
// looks it up once: where its ray meets the wall is the place in the picture, so what is near moves against what is far as one walks.
import { BufferAttribute, BufferGeometry, DoubleSide, Matrix3, Matrix4, Vector3, type AmbientLight, type HemisphereLight, type InstancedMesh, type Material, type Mesh, type Object3D, type Texture } from 'three';
import { INPUTS, ZONE_ROWS } from '../../shader/src/tape.ts';
import { lanes, looker, Mips, SEEN } from './alpha.ts';
import { marksOf, TINTS, type Space } from './author.ts';
import { linear } from './colour.ts';
import { ZoneError } from './errors.ts';
import { extract, type Need, type RawMesh } from './geometry.ts';
import { fogOf } from './lower.ts';
import type { Vec3 } from './pack.ts';
import { Shades, skyAt, startOf, sunAt, sunRays } from './rays.ts';
import type { SurfaceMaterial } from './shader.ts';
import { pixels, readTexture } from './texture.ts';

/** What a ray met, for `air`. */
export interface Sight { /** Where it is, in the zone's metres. */ at: Vector3; /** Which way it is seen, away from the eye. */ way: Vector3; /** Metres from the eye. */ far: number; normal: Vector3; /** The share of the sun there, 0 to 1. */ sun: number; mesh: Mesh; /** It is ground, seen from below through where the land before it is left out. */ under?: boolean }
export interface AroundOptions {
  name: string;
  /** The middle of the wall, and the height its picture is seen from. */
  from: Vec3;
  /** Metres from the middle to the wall. It fits best where most of what counts stands. */
  radius: number;
  /** Heights on the wall, in the zone's metres, where the picture ends. */
  low: number; high: number;
  /** Pixels round the wall and up it. */
  width: number; height: number;
  /** Rays side by side in each direction for one pixel. 2 if left out. */
  smooth?: number;
  /** Nothing nearer or further from the middle than this is seen. */
  near?: number; reach?: number;
  /** What to leave out, such as the water itself. */
  leave?: (mesh: Mesh) => boolean;
  /** Only what stands at such places is seen, such as past the zone's edge. */
  where?: (at: Vector3, mesh: Mesh) => boolean;
  /** The air between the eye and what is seen. The space's own haze if left out; false for none. */
  air?: false | ((colour: Vec3, sight: Sight) => Vec3);
  /** Keeps a skyline sharp however large the picture is drawn: alpha then holds how far off the outline is. Things thinner than a pixel are lost by it. */
  outline?: boolean;
  /** Which meshes are the ground. From the first of it downwards the picture has no holes: neither sky nor anything further off shows through a crack or from under its near edge. */
  land?: (mesh: Mesh) => boolean;
}
/** The picture, and the numbers its look-up needs: hand `wall` and `tall` to the shader as two settings of four numbers. */
export interface Around { picture: Texture; wall: [number, number, number, number]; tall: [number, number, number, number]; /** The share of the picture that shows something. */ shows: number }

/** How far, in pixels of the picture, an outline's alpha runs from none to all: so many on each side. */
const RAMP = 3;

interface Thing { raw: RawMesh; mesh: Mesh; at: Matrix4; turn: Matrix3; mirrored: boolean; material: Material; tint: readonly number[] | null }
type Look = (l: Float64Array, out: number[]) => void;
const WHOLE = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function around(space: Space, things: Object3D | readonly Object3D[], o: AroundOptions): Around {
  const who = `the picture round '${o.name}'`, smooth = o.smooth ?? 2, reach = o.reach ?? 250, near = o.near ?? 0;
  if (!(o.high > o.low) || !(o.radius > 0) || !(o.width >= 16) || !(o.height >= 8)) throw new ZoneError(who, 'its wall has no size', 'give a radius, a low and a higher high, and at least 16 x 8 pixels');
  const [cx, cy, cz] = o.from, eye = new Vector3(cx, cy, cz), rows = lightRows(space), sun = space.sunOptions ? new Vector3(...space.sunOptions.dir).normalize() : undefined;
  const { shades, all } = gather([things].flat() as Object3D[], o, eye, reach);
  const rays = sun ? sunRays(sun) : [], start = startOf(sun, space.sunOptions?.offset), looks = new Map<Material, Look>(), read = new Map<Texture, Mips>(), l = lanes(), seen = new Array<number>(SEEN).fill(0);
  const picture = (t: Texture): Mips => { let m = read.get(t); if (!m) { const r = readTexture(t, who, () => {}); read.set(t, (m = new Mips(r.rgba, r.w, r.h, r.srgb, r.wrap === 'repeat'))); } return m; };
  const lookOf = (m: Material): Look => { let k = looks.get(m); if (!k) { try { k = lookFrom(m, picture, rows); } catch (e) { throw new ZoneError(who, `the material '${m.name}' can't be run here: ${(e as Error).message}`, 'leave out what wears it, or give that a simpler one for this picture'); } looks.set(m, k); } return k; };

  const W = o.width, H = o.height, tileX = 2 * Math.PI * o.radius / W, tileY = (o.high - o.low) / H, light = new Float64Array(W * H * 3), cover = new Float64Array(W * H), far = new Float64Array(W * H), ground = new Uint8Array(W * H), below = new Uint8Array(W * H), sunk = new Uint8Array(W * H), bits = o.outline ? new Uint8Array(W * smooth * H * smooth) : null;
  const d = new Vector3(), right = new Vector3(), up = new Vector3(), sum: Vec3 = [0, 0, 0], got: Vec3 = [0, 0, 0]; let met: Sight | null = null, lost = false;
  const aim = (x: number, y: number, to: Vector3): number => { const a = x / W * 2 * Math.PI; to.set(Math.cos(a) * o.radius, o.low + y * tileY - cy, Math.sin(a) * o.radius); const far = to.length(); to.divideScalar(far); return far; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let part = 0, painted = 0, under = 0; sum.fill(0);
    for (let j = 0; j < smooth; j++) for (let i = 0; i < smooth; i++) {
      aim(x + (i + .5) / smooth, y + (j + .5) / smooth, d); aim(x + (i + 1.5) / smooth, y + (j + .5) / smooth, right); aim(x + (i + .5) / smooth, y + (j + 1.5) / smooth, up);
      // Every ray says whether something is there. Its colour is asked for along one diagonal, which is enough and much quicker.
      const wants = i === j || painted === 0, a = ray(d, wants);
      if (lost) under++; if (a <= 0) continue;
      part += a; if (bits && a >= .5) bits[(y * smooth + j) * W * smooth + x * smooth + i] = 1;
      if (wants) { painted += a; for (let k = 0; k < 3; k++) sum[k] += got[k]; }
    }
    const at = y * W + x; cover[at] = part / (smooth * smooth); if (under * 2 >= smooth * smooth) sunk[at] = 1; if (o.land && painted > 0 && met) { const m = met as Sight; far[at] = m.far; ground[at] = o.land(m.mesh) ? 1 : 0; below[at] = ground[at] && m.under ? 1 : 0; } if (painted > 0) for (let k = 0; k < 3; k++) light[at * 3 + k] = sum[k] / painted;
  }

  // Seen from over the ground, each thing further down in a picture is nearer. What lies further off there is seen from under the land's edge.
  if (o.land) apron();

  /** The ground's near edge goes on downwards, its colours running into each other more the further down they are. */
  function apron(): void {
    const hidden = new Uint8Array(W * H), edge = new Int32Array(W).fill(-1), from = new Float64Array(W), base = Float64Array.from(light);
    for (let x = 0; x < W; x++) {
      let last = 0, begins = -1, gone = false;
      for (let y = H - 1; y >= 0; y--) {
        const i = y * W + x, solid = cover[i]! >= .5;
        if (sunk[i] || gone) { hidden[i] = 1; gone = true; if (begins < 0) begins = y + 1; continue; }   // (what lies lower is under ground too)
        if (ground[i] && solid && (!last || below[i] || far[i]! <= last * 1.03)) {
          last = last ? Math.min(last, far[i]!) : far[i]!; edge[x] = y; from[x] = last; if (begins < 0) begins = y; if (cover[i]! >= .99) continue;
        }
        if (last && edge[x] !== y) hidden[i] = 1;
      }
      if (bits) for (let r = 0; r < begins * smooth; r++) bits.fill(1, (r * W + x) * smooth, (r * W + x) * smooth + smooth);
    }
    const run = new Int32Array(W);
    for (let y = H - 2; y >= 0; y--) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (!hidden[i]) { run[x] = 0; if (cover[i]! < 1 && cover[i]! > 0 && y < edge[x]!) cover[i] = 1; continue; }
      const wide = Math.min(64, ++run[x]! + 6), up = i + W; let r = 0, g = 0, c = 0, n = 0;
      for (let k = -wide; k <= wide; k++) { const q = (y + 1) * W + (x + k + W) % W; if (k && !(hidden[q] || (ground[q] && cover[q]! >= .5 && far[q]! < from[x]! * 1.5))) continue; r += base[q * 3]!; g += base[q * 3 + 1]!; c += base[q * 3 + 2]!; n++; }
      if (!n) { r = base[up * 3]!; g = base[up * 3 + 1]!; c = base[up * 3 + 2]!; n = 1; }
      // What stands before it, such as a pillar, stays.
      const own = !sunk[i] && far[i]! > 0 && !ground[i] && far[i]! <= from[x]! * 1.03 ? cover[i]! : 0; [r / n, g / n, c / n].forEach((v, k) => { base[i * 3 + k] = v; light[i * 3 + k] = light[i * 3 + k]! * own + v * (1 - own); }); cover[i] = 1;
    }
  }

  /** Follows a ray to the first thing that doesn't let it through; what it saw, times how much, is in `got`. */
  function ray(way: Vector3, wants: boolean): number {
    // `deep`: how many times it has gone into land that is left out, and not come out. While it is under ground it sees nothing.
    let from = near, clear = 1, deep = 0; got.fill(0); lost = false;
    for (let go = 0; go < 24 && clear > .02; go++) {
      const p = eye.clone().addScaledVector(way, from), hit = shades.first(p, way, reach - from); if (!hit) break;
      const far = from + hit.far, t = all[hit.caster], sight = at(t, hit.triangle, hit.u, hit.w, way, far); from = far + Math.max(1e-3, far * 1e-5);
      if (!sight) continue;
      if (o.where && !o.where(sight.at, sight.mesh)) { if (o.land?.(sight.mesh)) deep = Math.max(0, deep + (sight.under ? -1 : 1)); continue; }
      if (deep && !sight.under) { lost = true; return 0; } deep = 0;
      const alpha = (t.material as SurfaceMaterial).look?.alpha ?? (t.material.transparent ? 'blend' : t.material.alphaTest > 0 ? 'mask' : 'opaque'); if (alpha === 'add') continue;
      if (!wants && alpha === 'opaque') return 1;
      if (wants || alpha !== 'opaque') {
        const n = sight.normal, lit = sun ? n.dot(sun) : 0, one = [sight.at];
        sight.sun = wants && sun && (lit > 0 || t.material.side === DoubleSide || (t.material as SurfaceMaterial).look?.side === 'double') ? sunAt(shades, one, lit > 0 ? n : n.clone().negate(), rays, undefined, start) : 0;
        l[INPUTS.sun[0]] = sight.sun; l[INPUTS.sky[0]] = wants ? skyAt(shades, one, n) : 1;
        lookOf(t.material)(l, seen);
      }
      let a = alpha === 'opaque' ? 1 : seen[3]; const cut = (t.material as SurfaceMaterial).look?.cutoff ?? (t.material.alphaTest || .5);
      if (alpha === 'mask') { if (a < cut) continue; a = 1; } a = Math.min(1, Math.max(0, a));
      if (wants) { let c = finish(rows, seen, way, sight.sun, l[INPUTS.sky[0]]); if (o.air) c = o.air(c, sight); else if (o.air !== false) c = haze(space, c, eye, sight); for (let k = 0; k < 3; k++) got[k] += Math.max(0, c[k]) * a * clear; }
      if (wants && a >= .5) met = sight; clear *= 1 - a;
    }
    lost = deep > 0; return 1 - clear;
  }

  /** Fills in what a shader is told of a point, or says null for a back that isn't drawn. */
  function at(t: Thing, tri: number, u: number, w: number, way: Vector3, far: number): Sight | null {
    const { raw } = t, id = [raw.idx[tri * 3], raw.idx[tri * 3 + 1], raw.idx[tri * 3 + 2]], s = [1 - u - w, u, w], corner = id.map((i) => new Vector3().fromArray(raw.pos, i * 3).applyMatrix4(t.at));
    const e1 = corner[1].clone().sub(corner[0]), e2 = corner[2].clone().sub(corner[0]), face = e1.clone().cross(e2); if (t.mirrored) face.negate(); const size = face.length(); if (!(size > 0)) return null; face.divideScalar(size);
    const front = face.dot(way) <= 0, double = t.material.side === DoubleSide || (t.material as SurfaceMaterial).look?.side === 'double'; // Where the land in front is left out, a ray comes in under the edge of what goes on: ground is there all the same, painted as from above.
    const under = !front && !!o.land?.(t.mesh); if (!front && !double && !under) return null;
    const mean = (list: Float32Array, n: number, c: number): number => list[id[0] * n + c] * s[0] + list[id[1] * n + c] * s[1] + list[id[2] * n + c] * s[2];
    const n = new Vector3(mean(raw.nrm, 3, 0), mean(raw.nrm, 3, 1), mean(raw.nrm, 3, 2)).applyMatrix3(t.turn).normalize(); if (!front && !under) n.negate();
    const p = eye.clone().addScaledVector(way, far), put = (key: string, v: ArrayLike<number>): void => { for (let k = 0; k < INPUTS[key][1]; k++) l[INPUTS[key][0] + k] = v[k] ?? 0; };
    put('pos', p.toArray()); put('nrm', n.toArray()); put('view', [-way.x, -way.y, -way.z]); put('dist', [far]); put('air', [far]); put('front', [front ? 1 : 0]); put('origin', [t.at.elements[12], t.at.elements[13], t.at.elements[14]]); put('eye', eye.toArray());
    put('uv', raw.uv ? [mean(raw.uv, 2, 0), mean(raw.uv, 2, 1)] : []); put('col', [0, 1, 2, 3].map((k) => (raw.col ? mean(raw.col, 4, k) : 1) * (t.tint?.[k] ?? 1)));
    const extra = raw.extra.flatMap((e) => Array.from({ length: e.size }, (_, c) => mean(e.data, e.size, c))); put('extra', extra);
    // How far the surface and its picture run across one ray: to where the rays beside it meet the same plane, and no further than thirty times that.
    const flat = Math.min(-1 / 30, face.dot(way) * (front ? 1 : -1)), plane = face.clone().multiplyScalar(front ? 1 : -1);
    for (const [side, dp, du] of [[right, 'ddx_pos', 'ddx_uv'], [up, 'ddy_pos', 'ddy_uv']] as const) {
      const step = side.clone().sub(way).multiplyScalar(far), on = step.addScaledVector(way, -plane.dot(step) / flat); put(dp, on.toArray());
      if (raw.uv) { const f1 = on.clone().cross(e2).dot(face) / size * (t.mirrored ? -1 : 1), f2 = e1.clone().cross(on).dot(face) / size * (t.mirrored ? -1 : 1), run = (c: number): number => f1 * (raw.uv![id[1] * 2 + c] - raw.uv![id[0] * 2 + c]) + f2 * (raw.uv![id[2] * 2 + c] - raw.uv![id[0] * 2 + c]); put(du, [run(0), run(1)]); }
    }
    return { at: p, way: way.clone(), far, normal: n, sun: 1, mesh: t.mesh, under };
  }

  const shows = cover.reduce((s, v) => s + v, 0) / cover.length; if (!(shows > 0)) throw new ZoneError(who, 'nothing stands there', 'check its middle, its heights and what is left out');
  const edge = bits ? RAMP * Math.max(tileX, tileY) : 0, alpha = bits ? outlines(bits, W, H, smooth, tileX, tileY, edge) : cover;
  spread(light, cover, W, H);
  // Bytes hold 0 to 1. A picture brighter than that is stored darker, by one number for all of it; the brightest thousandth may be cut.
  const bright = Float64Array.from({ length: W * H }, (_, i) => (cover[i] > 0 ? Math.max(light[i * 3], light[i * 3 + 1], light[i * 3 + 2]) : 0)).sort(), gain = Math.max(bright[Math.floor(bright.length * .999)], 1e-3), bytes = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) { for (let k = 0; k < 3; k++) { const v = Math.min(1, light[i * 3 + k] / gain); bytes[i * 4 + k] = Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055)); } bytes[i * 4 + 3] = Math.round(255 * Math.min(1, alpha[i])); }
  const made = pixels(bytes, W, H, { name: o.name }); made.flipY = false;      // (its first row is the lowest)
  return { picture: made, wall: [cx, cz, o.radius, gain], tall: [o.low, o.high, .5 / H, edge], shows };
}

/** The look-up's WGSL, for a shader called `name` whose picture is called `picture`. It gives light, and in alpha how much of it is there:
 *  `<name>_around(m, spot, way, wall, tall, soft)`. `soft`: how wide the look is, in parts of its distance; a pixel's own width at least. */
export const aroundWgsl = (name: string, picture: string): string => `
fn ${name}_around(m: MaterialRow, spot: vec3f, way: vec3f, wall: vec4f, tall: vec4f, soft: f32) -> vec4f {
  let o = spot.xz - wall.xy; let a = max(dot(way.xz, way.xz), 1e-6); let b = dot(o, way.xz);
  let far = (sqrt(max(b * b - a * (dot(o, o) - wall.z * wall.z), 0.0)) - b) / a;
  let on = o + way.xz * far; let v = (spot.y + way.y * far - tall.x) / (tall.y - tall.x);
  if (v >= 1.0) { return vec4f(0.0); }
  let wide = soft * far;
  let c = ws_tex(m, $${picture}, vec2f(fract(atan2(on.y, on.x) * 0.15915494), clamp(v, tall.z, 1.0 - tall.z)), vec2f(wide * 0.15915494 / wall.z, 0.0), vec2f(0.0, wide / (tall.y - tall.x)));
  // Under its lower edge it fades out within a tenth of its height.
  let foot = clamp(1.0 + v * 10.0, 0.0, 1.0);
  if (tall.w <= 0.0) { return vec4f(c.rgb * wall.w, c.a * foot * min((1.0 - v) * 16.0, 1.0)); }   // (what is taller than the picture ends softly)
  return vec4f(c.rgb * wall.w, clamp((c.a - 0.5) * 2.0 * tall.w / max(wide, 1e-4) + 0.5, 0.0, 1.0) * foot);
}`;

/** The numbers of the engine's row for a space, as its shaders read them. */
function lightRows(space: Space): Float64Array {
  const rows = new Float64Array(ZONE_ROWS.length * 4), put = (key: string, v: readonly number[]): void => { rows.set(v, ZONE_ROWS.indexOf(key) * 4); }, f = fogOf(space), up: Vec3 = [...(space.ambientExtra?.up ?? [0, 0, 0])] as Vec3, down: Vec3 = [...(space.ambientExtra?.down ?? [0, 0, 0])] as Vec3;
  space.scene.traverse((q) => { const light = q as HemisphereLight & AmbientLight; if (!light.isHemisphereLight && !light.isAmbientLight) return; light.color.toArray().forEach((v, k) => { up[k] += v * light.intensity; }); (light.isHemisphereLight ? light.groundColor : light.color).toArray().forEach((v, k) => { down[k] += v * light.intensity; }); });
  const sky = space.skyOptions, colour = (c: unknown): number[] => linear(c as Parameters<typeof linear>[0]);
  put('sun_dir', [...(space.sunOptions ? new Vector3(...space.sunOptions.dir).normalize().toArray() : [0, 1, 0]), f.start]); put('sun_col', [...(space.sunOptions?.color ?? [0, 0, 0]), space.options.exposure ?? 1]);
  put('sky_zenith', [...(sky ? colour(sky.zenith) : f.color), f.low?.density ?? 0]); put('sky_horizon', [...(sky ? colour(sky.horizon) : f.color), f.low?.height ?? 0]); put('sky_ground', sky ? colour(sky.ground) : f.color);
  put('amb_up', [...up, 1 - (f.most ?? 1)]); put('amb_down', down); put('fog', [...f.color, f.density]);
  return rows;
}

/** Everything the rays can meet. A copy is a caster of its own; its number there is its place in `all`. */
function gather(roots: readonly Object3D[], o: AroundOptions, eye: Vector3, reach: number): { shades: Shades; all: Thing[] } {
  const shades = new Shades(), all: Thing[] = [], one = new Matrix4(), shapes = new Map<string, { raw: RawMesh; g: BufferGeometry } | null>(), middle = new Vector3(), low = o.low - 1;
  const walk = (q: Object3D): void => {
    if (!q.visible || marksOf(q).motion) return;
    const mesh = q as Mesh & { isInstancedMesh?: boolean };
    if (mesh.isMesh && !o.leave?.(mesh)) {
      const many = mesh.isInstancedMesh ? mesh as unknown as InstancedMesh : null, own = TINTS.get(mesh), list = Array.isArray(mesh.material) ? mesh.material : [mesh.material]; if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere(); const ball = mesh.geometry.boundingSphere!;
      for (let i = 0; i < (many ? many.count : 1); i++) {
        if (many) { many.getMatrixAt(i, one); one.premultiply(mesh.matrixWorld); } else one.copy(mesh.matrixWorld);
        const size = one.determinant(); if (Math.abs(size) < 1e-12) continue;
        middle.copy(ball.center).applyMatrix4(one); const wide = ball.radius * one.getMaxScaleOnAxis(); if (middle.distanceTo(eye) - wide > reach || middle.y + wide < low) continue;
        list.forEach((material, number) => {
          if (!material.visible) return; const key = `${mesh.geometry.uuid} ${Array.isArray(mesh.material) ? number : ''} ${material.uuid}`; let s = shapes.get(key);
          if (s === undefined) { const raw = extract(mesh.geometry, needOf(material, Array.isArray(mesh.material) ? number : null), mesh.name || 'a mesh', material.name); shapes.set(key, (s = raw && { raw, g: plain(raw) })); }
          if (!s) return; const at = one.clone(), c = many?.instanceColor, look = (material as SurfaceMaterial).look?.alpha, clear = look === 'blend' || look === 'add' || material.transparent;
          shades.add(s.g, at, !clear && marksOf(q).casts !== false); all.push({ raw: s.raw, mesh, at, turn: new Matrix3().getNormalMatrix(at), mirrored: size < 0, material, tint: own ? [...own.slice(i * 4, i * 4 + 4)] : c ? [c.getX(i), c.getY(i), c.getZ(i), 1] : null });
        });
      }
    }
    for (const c of q.children) walk(c);
  };
  for (const r of roots) { r.updateWorldMatrix(true, true); walk(r); }
  shades.close(); return { shades, all };
}
function needOf(m: Material, group: number | null): Need {
  const s = m as SurfaceMaterial & { map?: Texture | null; flatShading?: boolean }; if (s.isSurfaceMaterial) return { flat: false, back: s.look.side === 'back', mirror: false, uv: { channel: 0, matrix: WHOLE }, extra: s.shader.module.usesExtra, group };
  if (s.map?.matrixAutoUpdate) s.map.updateMatrix(); return { flat: s.flatShading === true, back: m.side === 1, mirror: false, uv: { channel: s.map?.channel ?? 0, matrix: s.map ? [...s.map.matrix.elements] : WHOLE }, extra: [], group };
}
function plain(raw: RawMesh): BufferGeometry { const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(raw.pos, 3)); g.setIndex(new BufferAttribute(raw.idx, 1)); return g; }

function lookFrom(m: Material, picture: (t: Texture) => Mips, rows: Float64Array): Look {
  const s = m as SurfaceMaterial; if (s.isSurfaceMaterial) return looker(s.shader.module, s.values, s.pictures.map(picture), rows);
  const p = m as Material & { color?: { r: number; g: number; b: number }; emissive?: { r: number; g: number; b: number }; emissiveIntensity?: number; map?: Texture | null; vertexColors: boolean; roughness?: number; metalness?: number; isMeshBasicMaterial?: boolean };
  const map = p.map ? picture(p.map) : null, t = new Float64Array(4), c = p.color ?? { r: .18, g: .18, b: .18 }, e = p.emissive, k = p.emissiveIntensity ?? 1, [U, X, Y, C, N] = [INPUTS.uv[0], INPUTS.ddx_uv[0], INPUTS.ddy_uv[0], INPUTS.col[0], INPUTS.nrm[0]];
  return (l, out) => {
    if (map) map.read(l[U], l[U + 1], l[X], l[X + 1], l[Y], l[Y + 1], t); else t.fill(1);
    [c.r, c.g, c.b].forEach((v, i) => { out[i] = v * t[i] * (p.vertexColors ? l[C + i] : 1); }); out[3] = t[3] * m.opacity; for (let i = 0; i < 3; i++) out[4 + i] = l[N + i]; out[7] = p.roughness ?? 1;
    [e?.r, e?.g, e?.b].forEach((v, i) => { out[8 + i] = (v ?? 0) * k; }); out[11] = p.metalness ?? 0; out[12] = p.isMeshBasicMaterial ? 1 : 0;
  };
}

/** The engine's light on what a shader handed over (ws_shade in crates/gpu), without lamps and highlights. */
function finish(rows: Float64Array, s: readonly number[], way: Vector3, sun: number, sky: number): Vec3 {
  if (s[12] >= .5) return [s[0] + s[8], s[1] + s[9], s[2] + s[10]];
  const row = (k: string, c: number): number => rows[ZONE_ROWS.indexOf(k) * 4 + c], face = Math.max(0, s[4] * row('sun_dir', 0) + s[5] * row('sun_dir', 1) + s[6] * row('sun_dir', 2)) * sun, up = s[5] * .5 + .5; void way;
  return [0, 1, 2].map((c) => s[c] * (1 - s[11]) * (row('sun_col', c) * face + (row('amb_down', c) + (row('amb_up', c) - row('amb_down', c)) * up) * sky) / Math.PI + s[8 + c]) as Vec3;
}
/** The space's haze (ws_fog in crates/gpu). */
function haze(space: Space, c: Vec3, eye: Vector3, { at, far, way }: Sight): Vec3 {
  const f = fogOf(space), depth = f.density * Math.max(0, far - f.start); let low = 0;
  if (f.low && f.low.density > 0 && f.low.height > 0) { const x = Math.abs(at.y - eye.y) / f.low.height; low = f.low.density * far * Math.exp(Math.min(-Math.min(at.y, eye.y) / f.low.height, 40)) * (x < .02 ? 1 - x * (.5 - x / 6) : (1 - Math.exp(-x)) / x); }
  const clear = Math.max(Math.exp(-depth * depth - low), 1 - (f.most ?? 1)), toward = f.sun && space.sunOptions ? Math.max(0, way.dot(new Vector3(...space.sunOptions.dir).normalize())) : 0, k = f.sun && toward > 0 ? Math.min(1, toward ** f.sun.power) : 0;
  return c.map((v, i) => { const fog = f.color[i] + ((f.sun?.color[i] ?? 0) - f.color[i]) * k; return fog + (v - fog) * clear; }) as Vec3;
}

/** How far each pixel's middle lies inside what shows, from 0 (`edge` metres outside) over .5 (on the outline) to 1. */
function outlines(bits: Uint8Array, W: number, H: number, n: number, tileX: number, tileY: number, edge: number): Float64Array {
  const out = new Float64Array(W * H), w = W * n, h = H * n, sx = tileX / n, sy = tileY / n, rx = Math.ceil(edge / sx), ry = Math.ceil(edge / sy);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const mx = (x + .5) * n - .5, my = (y + .5) * n - .5, own = bits[Math.floor(my) * w + Math.floor(mx)]; let best = edge * edge;
    for (let j = Math.max(0, Math.floor(my) - ry); j <= Math.min(h - 1, Math.floor(my) + ry); j++) { const dy = (j - my) * sy; if (dy * dy >= best) continue; for (let i = Math.floor(mx) - rx; i <= Math.floor(mx) + rx; i++) { if (bits[j * w + ((i % w) + w) % w] === own) continue; const dx = (i - mx) * sx, q = dx * dx + dy * dy; if (q < best) best = q; } }
    // (the nearest ray that says otherwise is half a ray's step past the outline)
    const far = Math.max(0, Math.sqrt(best) - Math.min(sx, sy) / 2); out[y * W + x] = best >= edge * edge ? own : .5 + (own ? .5 : -.5) * far / edge;
  }
  return out;
}
/** Runs the colours on into the empty part, so that no dark seam shows where the two are mixed. */
function spread(light: Float64Array, cover: Float64Array, W: number, H: number): void {
  const has = Uint8Array.from(cover, (v) => (v > 0 ? 1 : 0)), mean = [0, 0, 0]; let n = 0; for (let i = 0; i < has.length; i++) if (has[i]) { n++; for (let k = 0; k < 3; k++) mean[k] += light[i * 3 + k]; }
  for (let go = 0; go < 8; go++) {
    const add: [number, number, number, number][] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (has[i]) continue; let m = 0, r = 0, g = 0, b = 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = y + dy; if (v < 0 || v >= H) continue; const j = v * W + (x + dx + W) % W; if (has[j]) { m++; r += light[j * 3]; g += light[j * 3 + 1]; b += light[j * 3 + 2]; } } if (m) add.push([i, r / m, g / m, b / m]); }
    for (const [i, r, g, b] of add) { has[i] = 1; light.set([r, g, b], i * 3); }
  }
  for (let i = 0; i < has.length; i++) if (!has[i]) for (let k = 0; k < 3; k++) light[i * 3 + k] = mean[k] / n;
}
