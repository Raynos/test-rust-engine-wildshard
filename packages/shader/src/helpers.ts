// Ready-made pieces: noise, texture mapping, wind, water, toon light. All plain graph code, so
// each is priced, bounded and evaluated like the author's own nodes.
import { ENGINE, SKY } from './fn.ts';
import {
  as, float, frontFacing, int, Node, normalWorld, origin, positionWorld, seed, skyVisibility, sunVisibility, table, texture,
  time, uv, vec2, vec3, viewDirection, zone, type Like, type TextureOptions,
} from './graph.ts';
import { here, ShaderError, sizeOf, whereOf, type N } from './ir.ts';

const PI = Math.PI;
type F = Like<'float'>;
const F = (v: F): Node<'float'> => new Node(as('float', v, 'this'));
const V3 = (v: Like<'vec3'>): Node<'vec3'> => new Node(as('vec3', v, 'this'));
const engine = (name: string, ...args: Node<any>[]): Node<'float'> => { const fn = ENGINE().get(name)!; return new Node({ op: 'call', type: 'float', args: args.map((a) => a.n), k: fn, loc: here() } as N); };
const flat = (p: Node<any>, two: string, three: string, who: string): Node<'float'> => {
  const size = sizeOf(p.n.type);
  if (size !== 2 && size !== 3) throw new ShaderError(`${who} needs a vec2 or vec3, not ${p.n.type}`, whereOf(here()));
  return engine(size === 2 ? two : three, p);
};
// ------------------------------------------------------------ noise, all 0 to 1
/** Smooth noise, one bump per unit. */
export const noise = (p: Node<'vec2'> | Node<'vec3'>): Node<'float'> => flat(p, 'ws_noise2', 'ws_noise3', 'noise');
/** A random number for each place. */
export const hash = (p: Node<'vec2'> | Node<'vec3'>): Node<'float'> => flat(p, 'ws_hash2', 'ws_hash3', 'hash');
/** Layers of noise, each finer and fainter. Up to 8 octaves. */
export function fbm(p: Node<'vec2'> | Node<'vec3'>, o: { octaves?: number; /** How much finer each layer is. */ lacunarity?: number; /** How much fainter. */ gain?: number } = {}): Node<'float'> {
  const { octaves = 4, lacunarity = 2, gain = 0.5 } = o;
  if (!(Number.isInteger(octaves) && octaves >= 1 && octaves <= 8)) throw new ShaderError(`fbm takes 1 to 8 octaves, not ${octaves}`, whereOf(here()));
  if (p.n.type === 'vec2' && lacunarity === 2 && gain === 0.5) return engine('ws_fbm2', p, int(octaves));
  let sum: Node<'float'> | undefined, weight = 1, total = 0, scale = 1;
  for (let i = 0; i < octaves; i++) {
    const n = noise((p as Node<'vec3'>).mul(scale).add(17.3 * i) as Node<'vec3'>).mul(weight);
    sum = sum ? sum.add(n) : n; total += weight; weight *= gain; scale *= lacunarity;
  }
  return sum!.div(total);
}
/** Sharp ridges, for rock and bark. */
export const ridged = (p: Node<'vec2'> | Node<'vec3'>, octaves = 4): Node<'float'> => fbm(p, { octaves }).mul(2).sub(1).abs().oneMinus();
/** Cells: x is the distance to the nearest point, y to the second, z a random number for the cell. */
export function cells(p: Node<'vec2'>, jitter: F = 1): Node<'vec3'> {
  const at = p.floor(), f = p.fract();
  let near = vec3(8, 8, 0);
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    const c = at.add(vec2(x, y)), spot = vec2(hash(c), hash(c.add(vec2(37.2, 11.7)))).sub(0.5).mul(jitter).add(0.5).add(vec2(x, y)), d = spot.sub(f).length();
    const closer = d.lessThan(near.x);
    near = vec3(d.min(near.x), closer.select(near.x, d.min(near.y)), closer.select(hash(c.add(5.1)), near.z));
  }
  return near;
}

// ------------------------------------------------------------ pictures and normals
/** Reads a picture from the three sides, for ground and rock without a uv. `scale` is tiles in a metre. */
export function triplanar(name: string, o: { scale?: F; position?: Node<'vec3'>; normal?: Node<'vec3'>; /** Higher blends less. */ sharpness?: number } & TextureOptions = {}): Node<'vec4'> {
  const { scale = 1, position = positionWorld, normal = normalWorld, sharpness = 4, ...rest } = o, p = position.mul(F(scale));
  const w = normal.abs().pow(sharpness), k = w.div(w.dot(vec3(1)).max(1e-5));
  return texture(name, p.zy, rest).mul(k.x).add(texture(name, p.xz, rest).mul(k.y)).add(texture(name, p.xy, rest).mul(k.z)) as Node<'vec4'>;
}
/** The surface normal bent by a height in metres. */
export function bumpNormal(height: Node<'float'>, strength: F = 1, normal: Node<'vec3'> = normalWorld): Node<'vec3'> {
  const dx = positionWorld.ddx(), dy = positionWorld.ddy(), r1 = dy.cross(normal), r2 = normal.cross(dx), det = dx.dot(r1);
  const bend = r1.mul(height.ddx()).add(r2.mul(height.ddy())).mul(det.sign()).mul(F(strength));
  return normal.mul(det.abs().max(1e-12)).sub(bend).normalize();
}
/** A normal map read through the uv it was made for. `strength` scales its bend. */
export function normalMap(name: string, at: Node<'vec2'> = uv(), strength: F = 1, normal: Node<'vec3'> = normalWorld): Node<'vec3'> {
  const map = texture(name, at).xyz.mul(2).sub(1), px = positionWorld.ddx(), py = positionWorld.ddy(), ux = at.ddx(), uy = at.ddy();
  const a = py.cross(normal), b = normal.cross(px), t = a.mul(ux.x).add(b.mul(uy.x)), s = a.mul(ux.y).add(b.mul(uy.y));
  const k = t.dot(t).max(s.dot(s)).max(1e-20).sqrt().reciprocal();
  return t.mul(k).mul(map.x.mul(F(strength))).add(s.mul(k).mul(map.y.mul(F(strength)))).add(normal.mul(map.z)).normalize();
}
/** 0 looking straight at the surface, 1 along it. */
export const fresnel = (power: F = 5, normal: Node<'vec3'> = normalWorld): Node<'float'> => viewDirection.dot(normal).saturate().oneMinus().pow(F(power));

// ------------------------------------------------------------ wind and water (movement)
/** The wind most zones share: gusts that roll over the land, 0 to 1. */
export const gust = (at: Node<'vec3'> = positionWorld, t: Node<'float'> = time): Node<'float'> => {
  const p = at.x.mul(0.042).add(at.z.mul(0.028)).sub(t.mul(0.31));
  return p.sin().mul(0.28).add(p.mul(2.7).add(1.3).sin().mul(0.16)).add(t.mul(1.3).add(seed.mul(6.28)).sin().mul(0.06)).add(0.5).saturate();
};
export interface Sway { /** Metres the tip moves in a full gust. */ amount?: number; /** Metres above the copy's foot where it sways fully. */ height?: number; /** Which way, x and z. */ direction?: readonly [number, number]; /** Fast shiver, as a share of the amount. */ flutter?: number; speed?: number }
/** Bends a plant from its foot. The bend is never more than `amount` metres. */
export function windSway(o: Sway = {}): Node<'vec3'> {
  const { amount = 0.15, height = 1, flutter = 0.2, speed = 1, direction = [0.55, 0.83] } = o, n = Math.hypot(...direction) || 1;
  const up = positionWorld.y.sub(origin.y).div(height).saturate(), t = time.mul(speed), phase = seed.mul(6.28).add(positionWorld.x.mul(1.7)).add(positionWorld.z.mul(2.3));
  const lean = gust(positionWorld, t).mul(1 - flutter).add(t.mul(5.1).add(phase).sin().mul(flutter)).clamp(-1, 1).mul(up.mul(up)).mul(amount);
  return vec3(direction[0] / n, 0, direction[1] / n).mul(lean) as Node<'vec3'>;
}
export interface Wave { /** Metres. */ height: number; length: number; /** Metres a second; the depth-free speed if left out. */ speed?: number; /** x and z. */ direction: readonly [number, number]; /** 0 round to 1 sharp. */ steepness?: number }
/** Rolling water. `offset` moves the points and `normal` shades them, at the unmoved place `at`. */
export function waves(list: readonly Wave[], at: Node<'vec2'> = positionWorld.xz, t: Node<'float'> = time): { offset: Node<'vec3'>; normal: Node<'vec3'>; crest: Node<'float'> } {
  let offset = vec3(0), slope = vec2(0), squeeze = float(0); const top = list.reduce((s, w) => s + w.height, 0);
  if (!list.length || list.length > 16) throw new ShaderError(`waves takes 1 to 16 waves, not ${list.length}`, whereOf(here()));
  for (const w of list) {
    const k = (2 * PI) / w.length, n = Math.hypot(...w.direction) || 1, d = [w.direction[0] / n, w.direction[1] / n] as const, q = (w.steepness ?? 0.5) / list.length;
    const phase = at.dot(vec2(d[0], d[1])).mul(k).sub(t.mul((w.speed ?? Math.sqrt(9.81 / k)) * k)), s = phase.sin(), c = phase.cos();
    offset = offset.add(vec3(c.mul(d[0] * q / k), s.mul(w.height), c.mul(d[1] * q / k)));
    slope = slope.add(vec2(d[0], d[1]).mul(c.mul(w.height * k))) as Node<'vec2'>; squeeze = squeeze.add(s.mul(q));
  }
  return { offset, normal: vec3(slope.x.negate(), squeeze.oneMinus(), slope.y.negate()).normalize(), crest: offset.y.div(top || 1) };
}

// ------------------------------------------------------------ light, in three.js's units, for shaders that finish their own
/** Light with hard steps: `steps` tones between shadow and full light. */
export const toonRamp = (light: Node<'float'>, steps = 3, softness: F = 0.02): Node<'float'> => {
  if (!(Number.isInteger(steps) && steps >= 2 && steps <= 16)) throw new ShaderError(`a toon ramp has 2 to 16 steps, not ${steps}`, whereOf(here()));
  const x = light.saturate().mul(steps), base = x.floor(), edge = F(softness).mul(steps).max(1e-4);
  return base.add(x.fract().smoothstep(float(1).sub(edge), 1)).div(steps - 1).min(1);
};
/** Tones you choose: the colour at `light` 0 to 1, in equal hard bands. */
export const toonBands = (light: Node<'float'>, colors: readonly string[]): Node<'vec3'> => table(colors, light.saturate().mul(colors.length).min(colors.length - 0.001).toInt()) as Node<'vec3'>;
/** How squarely the sun meets the surface, 0 to 1, with baked shadow. */
export const sunFacing = (normal: Node<'vec3'> = normalWorld): Node<'float'> => normal.dot(zone.sunDirection).max(0).mul(sunVisibility);
/** The light from the sky and ground on a surface facing `normal`. */
export const ambient = (normal: Node<'vec3'> = normalWorld): Node<'vec3'> => normal.y.mul(0.5).add(0.5).mix(zone.ambientDown, zone.ambientUp).mul(skyVisibility) as Node<'vec3'>;
/** The engine's matte light: albedo x (sun x facing + ambient) / PI. Pass your own `facing` to restyle it. */
export const matteLight = (albedo: Like<'vec3'>, o: { normal?: Node<'vec3'>; facing?: Node<'float'> } = {}): Node<'vec3'> =>
  V3(albedo).mul(zone.sunColor.mul(o.facing ?? sunFacing(o.normal)).add(ambient(o.normal)) as Node<'vec3'>).div(PI) as Node<'vec3'>;
/** The engine's sun highlight (GGX), as light to add. */
export function sunHighlight(o: { roughness?: F; normal?: Node<'vec3'>; f0?: Like<'vec3'> } = {}): Node<'vec3'> {
  const n = o.normal ?? normalWorld, l = zone.sunDirection, v = viewDirection, h = l.add(v).normalize(), ndl = n.dot(l).max(0), ndv = n.dot(v).max(1e-3), ndh = n.dot(h).max(0);
  const r = F(o.roughness ?? 0.5).max(0.05), a2 = r.mul(r).mul(r).mul(r), d = ndh.mul(ndh).mul(a2.sub(1)).add(1), k = a2.oneMinus();
  const vis = float(0.5).div(ndl.mul(a2.add(k.mul(ndv).mul(ndv)).sqrt()).add(ndv.mul(a2.add(k.mul(ndl).mul(ndl)).sqrt())).max(1e-5));
  const f0 = V3(o.f0 ?? 0.04), f = f0.add(vec3(1).sub(f0).mul(v.dot(h).max(0).oneMinus().pow(5)));
  return ndl.greaterThan(0).select(zone.sunColor.mul(ndl.mul(sunVisibility)).mul(f).mul(vis.mul(a2).div(d.mul(d).mul(PI))) as Node<'vec3'>, 0);
}
/** The space's plain sky in a direction, as the engine draws it. */
export const skyColor = (direction: Node<'vec3'>): Node<'vec3'> => new Node({ op: 'call', type: 'vec3', args: [zone.skyZenith.n, zone.skyHorizon.n, zone.skyGround.n, direction.n], k: SKY(), loc: here() } as N);
/** The engine's distance fog, 0 none to 1 full, without the low fog of the valleys. The engine adds it to every surface itself; this is for skies and tricks. */
export const fogAmount = (metres: Node<'float'>): Node<'float'> => { const d = metres.sub(zone.fogStart).max(0).mul(zone.fogDensity); return d.mul(d).negate().exp().oneMinus(); };
/** 1 on the front, -1 on the back. */
export const faceSign: Node<'float'> = frontFacing.select(1, -1);
