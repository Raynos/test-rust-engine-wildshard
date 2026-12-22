// Turns a material graph of the old engine (shard-format's IR version 1) into a shader. Whatever
// can't be carried over is listed, and nothing is dropped without a word.
import {
  atan2, attribute, eyePosition, float, frontFacing, live, loop, Node, normalWorld, origin, param, pixelPosition, pointColor, positionWorld, seed, shader, skyVisibility, sunVisibility, table, texture, time, uv, vec2, vec3, vec4,
  viewDirection, wgslFn, zone, type Shader, type ShaderOptions,
} from '../graph.ts';
import { ambient, skyColor, sunHighlight } from '../helpers.ts';
import { baseOf, ShaderError, sizeOf, type Type } from '../ir.ts';

type Ref = string | number | readonly number[];
interface OldNode { op: string; in?: Ref[]; value?: number | number[]; param?: string; mask?: string; count?: number; body?: { nodes: Record<string, OldNode>; out: Ref }; name?: string; type?: string; default?: number | number[] }
interface OldParam { type: string; value: any; bind?: { day?: string; state?: string }; min?: number; max?: number; layers?: number }
export interface OldGraph {
  kind: 'material' | 'post' | 'fog'; model?: string; primitive?: string; doubleSided?: boolean; effectState?: { blend?: string; fog?: false | string; depthWrite?: boolean; depthBias?: object };
  params?: Record<string, OldParam>; arrays?: Record<string, { type: string; value: (number | number[])[] }>; nodes: Record<string, OldNode>; stages: Record<string, any>;
}
export interface OldOptions {
  /** The toon family's preset, for graphs of model "toon". */
  toon?: OldGraph;
  /** Layers in each picture array, if known. */
  layers?: (name: string) => number;
}
export interface Converted {
  shader?: Shader;
  /** Why it can't be converted as things stand. */
  needs: string[];
  /** What will look or work a little differently. */
  changes: string[];
}
const DEPTH = 'Depth along the camera\'s view is now the distance from the eye, a little more toward the picture\'s corners.';
type Place = 'move' | 'surface' | 'light';
class Missing extends Error {}

const PERLIN = `
fn rot(x: u32, k: u32) -> u32 { return (x << k) | (x >> (32u - k)); }
fn last(a0: u32, b0: u32, c0: u32) -> u32 {
  var a = a0; var b = b0; var c = c0;
  c ^= b; c -= rot(b, 14u); a ^= c; a -= rot(c, 11u); b ^= a; b -= rot(a, 25u); c ^= b; c -= rot(b, 16u);
  a ^= c; a -= rot(c, 4u); b ^= a; b -= rot(a, 14u); c ^= b; c -= rot(b, 24u); return c;
}
fn fade(t: f32) -> f32 { return t * t * t * (t * (t * 6.0 - 15.0) + 10.0); }`;
const perlin2 = wgslFn<'float'>(`${PERLIN}
fn slope(x: i32, y: i32, fx: f32, fy: f32) -> f32 {
  let s = 0xdeadbeefu + 21u; let h = last(s + bitcast<u32>(x), s + bitcast<u32>(y), s) & 7u;
  let u = select(fy, fx, h < 4u); let v = 2.0 * select(fx, fy, h < 4u);
  return select(u, -u, (h & 1u) != 0u) + select(v, -v, (h & 2u) != 0u);
}
fn perlin2(p: vec2f) -> f32 {
  let c = floor(p); let f = p - c; let x = i32(c.x); let y = i32(c.y); let u = fade(f.x); let v = fade(f.y);
  return 0.6616 * mix(mix(slope(x, y, f.x, f.y), slope(x + 1, y, f.x - 1.0, f.y), u), mix(slope(x, y + 1, f.x, f.y - 1.0), slope(x + 1, y + 1, f.x - 1.0, f.y - 1.0), u), v);
}`);
const perlin3 = wgslFn<'float'>(`${PERLIN}
fn slope(x: i32, y: i32, z: i32, fx: f32, fy: f32, fz: f32) -> f32 {
  let s = 0xdeadbeefu + 25u; let h = last(s + bitcast<u32>(x), s + bitcast<u32>(y), s + bitcast<u32>(z)) & 15u;
  let u = select(fy, fx, h < 8u); let v = select(select(fz, fx, h == 12u || h == 14u), fy, h < 4u);
  return select(u, -u, (h & 1u) != 0u) + select(v, -v, (h & 2u) != 0u);
}
fn perlin3(p: vec3f) -> f32 {
  let c = floor(p); let f = p - c; let x = i32(c.x); let y = i32(c.y); let z = i32(c.z); let g = f - vec3f(1.0); let u = fade(f.x); let v = fade(f.y);
  let near = mix(mix(slope(x, y, z, f.x, f.y, f.z), slope(x + 1, y, z, g.x, f.y, f.z), u), mix(slope(x, y + 1, z, f.x, g.y, f.z), slope(x + 1, y + 1, z, g.x, g.y, f.z), u), v);
  let far = mix(mix(slope(x, y, z + 1, f.x, f.y, g.z), slope(x + 1, y, z + 1, g.x, f.y, g.z), u), mix(slope(x, y + 1, z + 1, f.x, g.y, g.z), slope(x + 1, y + 1, z + 1, g.x, g.y, g.z), u), v);
  return 0.982 * mix(near, far, fade(f.z));
}`);
/** The old engine's lagoon swell: direction x and z, height, length, speed, steepness. */
const LAGOON = [[0.86, 0.51, 0.17, 27, 3.4, 0.55], [-0.34, 0.94, 0.12, 17, 2.6, 0.5], [0.62, -0.78, 0.07, 11.5, 2.1, 0.45], [-0.9, -0.43, 0.06, 14, 2.3, 0.4]] as const;
const WIND = { x: -0.5523804, z: 0.8335922, front: 150, speed: 11 };
/** The old engine's rolling gust fronts at a place on the ground. */
const windAt = wgslFn<'float'>(`
fn front(d: f32) -> f32 { let f = fract(d); let w = f + 0.12 * (1.0 - cos(6.283185307 * f)); let c = 0.5 + 0.5 * cos(6.283185307 * w); return c * c; }
fn windAt(p: vec2f, dir: vec2f, t: f32, gust: f32) -> f32 {
  let along = dot(p, dir); let across = p.y * dir.x - p.x * dir.y;
  let bend = 22.0 * sin(across * 0.021 + t * 0.043) + 9.0 * sin(across * 0.057 - t * 0.031);
  let d = along + bend - t * ${WIND.speed}.0;
  let fronts = 0.75 * front(d / ${WIND.front}.0) + 0.25 * front(d / ${WIND.front * 0.61} + 0.37);
  let patchy = 0.62 + 0.38 * sin(across * 0.025 + along * 0.004 - t * 0.05);
  return (0.3 + 0.7 * gust) * (0.3 + 0.9 * fronts * patchy);
}`);
const gustNow = (): Node<'float'> => time.mul(0.11).sin().mul(0.28).add(time.mul(0.37).add(1.3).sin().mul(0.16), time.mul(1.3).add(0.4).sin().mul(0.08)).add(0.5).saturate();

export function fromOldGraph(name: string, g: OldGraph, o: OldOptions = {}): Converted {
  const needs = new Set<string>(), changes = new Set<string>(), stage = g.stages;
  if (g.kind === 'post') return { needs: ['a pass over the finished picture (a "post" graph)'], changes: [] };
  if (g.kind === 'fog') return { needs: ['a zone\'s own fog formula (a "fog" graph)'], changes: [] };
  if (g.primitive === 'points') needs.add('round point sprites with a size in pixels (points.size)');
  if (stage['vertex.clip']) needs.add('a place set straight in screen space (vertex.clip)');
  const all = new Set<string>(); for (const m of JSON.stringify(g.nodes).matchAll(/"op":"(\w+)"/g)) all.add(m[1]);
  let fixed = 0, turned = false;
  const homes = placeAttributes(g.nodes, all, changes);

  const build = (constants: ReadonlySet<string>): Shader => {
    const memo = new Map<string, Node<any>>(), local = positionWorld.sub(origin);
    interface Scope { id: string; nodes: Record<string, OldNode>; up?: Scope; acc?: Node<any>; index?: Node<any>; params?: Record<string, OldParam>; seeds?: Record<string, Node<any>>; memo: Map<string, Node<any>> }
    const root: Scope = { id: 'root', nodes: g.nodes, memo };
    const lit: Record<string, Node<any>> = {};
    const lift = (v: number | readonly number[]): Node<any> => (typeof v === 'number' ? float(v) : v.length === 1 ? float(v[0]) : v.length === 2 ? vec2(...v) : v.length === 3 ? vec3(...v) : vec4(...v));
    const width = (v: Node<any>): number => sizeOf(v.n.type as Type);
    const to = (v: Node<any>, n: number): Node<any> => (width(v) === n ? v : n === 1 ? v.x : n === 2 ? vec2(v) : n === 3 ? vec3(v) : vec4(v));
    const num = (v: Node<any>): Node<'float'> => (baseOf(v.n.type) === 'b' ? float(v) : to(v, 1)) as Node<'float'>;
    const why = (what: string): never => { needs.add(what); throw new Missing(what); };
    const frame = (what: string): void => { if (!turned) { turned = true; changes.add('It works in the model\'s own axes. Here those are taken to be the zone\'s axes from the copy\'s origin, so copies may be moved but not turned or scaled.'); } void what; };

    const ref = (r: Ref, sc: Scope, at: Place): Node<any> => {
      if (typeof r !== 'string') return lift(r);
      let s: Scope | undefined = sc; while (s && !Object.hasOwn(s.nodes, r)) s = s.up;
      if (!s) throw new Error(`unknown node ${r}`);
      if (s.seeds?.[r]) return s.seeds[r];
      const key = `${at === 'move' ? 'move' : 'pixel'}/${r}`, old = s.memo.get(key); if (old) return old;
      const v = one(s.nodes[r], s, at); s.memo.set(key, v); return v;
    };
    const one = (n: OldNode, sc: Scope, at: Place): Node<any> => {
      if (n.op === 'loop') {
        const start = ref(n.in![0], sc, at);
        return loop(n.count!, start, (acc, i) => ref(n.body!.out, { id: `${sc.id}.`, nodes: n.body!.nodes, up: sc, acc, index: i.toFloat(), memo: new Map() }, at));
      }
      if (n.op === 'varying') { // worked out at each pixel instead of each point
        if (/"op":"(positionWorld|positionLocal|objectOrigin)"/.test(JSON.stringify(n)) && (stage['vertex.offset'] || stage['vertex.position'])) changes.add('Values it worked out at each point are now worked out at each pixel, after movement.');
        return ref(n.in![0], sc, at);
      }
      const a = (n.in ?? []).map((r) => ref(r, sc, at)), big = Math.max(1, ...a.map(width)), same = (): Node<any>[] => a.map((v) => to(v, big)), move = at === 'move';
      switch (n.op) {
        case 'const': return lift(n.value ?? 0);
        case 'param': {
          const own = sc.params ?? (sc.up?.params), p = own?.[n.param!] ?? g.params?.[n.param!]; if (!p) throw new Error(`unknown param ${n.param}`);
          const key = (own ? 'toon_' : '') + safe(n.param!), v = p.type === 'colour' ? linear(p.value) : p.value;
          if (p.bind) {
            const from = safe((p.bind.day ? 'day_' : 'state_') + (p.bind.day ?? p.bind.state)), k = p.type === 'float' ? 1 : p.type === 'colour' ? 3 : +p.type.slice(-1), range = { min: p.min, max: p.max };
            return k === 1 ? live(from, range) : lift(Array(k).fill(0)).add(k === 2 ? vec2(live(`${from}_x`), live(`${from}_y`)) : k === 3 ? vec3(live(`${from}_x`), live(`${from}_y`), live(`${from}_z`)) : vec4(live(`${from}_x`), live(`${from}_y`), live(`${from}_z`), live(`${from}_w`)));
          }
          return constants.has(key) || own ? lift(v) : param(key, v, { min: p.min, max: p.max });
        }
        case 'arrayElement': changes.add('Its number lists are constants, so the running game can\'t change them.'); return table(g.arrays![n.param!].value, num(a[0]).clamp(0, g.arrays![n.param!].value.length - 1).floor().toInt());
        case 'attribute': { const h = homes.get(n.name!); return h ? (h === 'uv' ? uv() : (pointColor as any)[h]) : attribute(safe(n.name!), n.type as 'float'); }
        // places and directions
        case 'uv': return uv();
        case 'positionLocal': case 'positionGeometry': frame(n.op); return local;
        case 'positionWorld': return positionWorld;
        case 'objectOrigin': return origin;
        case 'instanceOrigin': frame(n.op); return vec3(0);
        case 'instanceTransform': frame(n.op); return a[0];
        case 'normalLocal': case 'normalWorld': return normalWorld;
        case 'viewToWorld': case 'skinDirection': return a[0].normalize();
        case 'localToWorldVector': case 'worldToLocal': frame(n.op); return a[0];
        case 'modelScale': frame(n.op); return vec3(1);
        case 'positionView': return positionWorld.sub(eyePosition); // every direction here is in zone axes, so the angles between them are the same
        case 'cameraPosition': return eyePosition;
        case 'viewerPosition': changes.add('It fades around the camera instead of the player (viewerPosition).'); return eyePosition;
        case 'normalView': return lit.normal ?? normalWorld;
        case 'viewDirection': return viewDirection;
        case 'frontFacing': return frontFacing;
        case 'cameraNear': return float(0.1);
        case 'viewDepth': changes.add(DEPTH); return eyePosition.distance(to(a[0], 3) as Node<'vec3'>);
        case 'screenDirection': return why('the camera\'s projection (screenDirection)');
        case 'fragCoord': { changes.add('It reads the pixel\'s place on screen, which is 0 in the far bake.'); return n.type === 'vec2' || !n.type ? pixelPosition : vec4(pixelPosition, 0, 1); }
        case 'pointCoord': return why('the place inside a point sprite (pointCoord)');
        case 'cylindricalBillboard': case 'viewBillboard': {
          const e = eyePosition.sub(origin), z = n.op === 'viewBillboard' ? e.normalize() : e.mul(vec3(1, 0, 1)).normalize(), x = vec3(0, 1, 0).cross(z).normalize(), y = n.op === 'viewBillboard' ? z.cross(x) : vec3(0, 1, 0);
          frame(n.op); if (n.op === 'viewBillboard') changes.add('Its cards face the eye\'s place, not the picture plane.');
          return x.mul(local.x).add(y.mul(local.y));
        }
        case 'cameraRelativeBillboard': return why('things that travel with the camera, farther than 2 m from their own place (cameraRelativeBillboard)');
        // light
        case 'time': case 'windTime': return time;
        case 'windGust': return gustNow();
        case 'windDirection': return vec2(WIND.x, WIND.z);
        case 'windGustAt': return windAt(to(a[0], 2), vec2(WIND.x, WIND.z), time, gustNow());
        case 'fogColour': return zone.fogColor;
        case 'fogZenithColour': return zone.skyZenith;
        case 'atmosphereSunDirection': case 'skyLightDirection': case 'sunDirection': return zone.sunDirection;
        case 'sunColour': return zone.sunColor;
        case 'atmosphereSunColour': case 'skyLightColour': case 'keyLightColour': { changes.add(`The sun's hue is its light divided by its strongest channel (${n.op}).`); return zone.sunColor.div(zone.sunColor.x.max(zone.sunColor.y).max(zone.sunColor.z).max(1e-3)); }
        case 'sunShadow': return sunVisibility;
        case 'albedo': return lit.albedo ?? why('albedo outside its lighting stage');
        case 'litColour': return lit.lit ?? why('litColour outside its grade');
        case 'irradiance': return ambient(lit.normal ?? normalWorld);
        case 'environmentIrradiance': changes.add('Light from the environment picture comes from the ambient light.'); return ambient(lit.normal ?? normalWorld);
        case 'environmentIrradianceAt': changes.add('Light from the environment picture comes from the ambient light.'); return ambient(to(a[0], 3).normalize());
        case 'radiance': changes.add('Reflections of the environment picture are the plain sky.'); return skyColor(viewDirection.negate().reflect(lit.normal ?? normalWorld)).mul(skyVisibility);
        case 'lampLevel': case 'nightLevel': return live(n.op, { min: 0, max: 1 });
        case 'instanceHash': return seed;
        case 'vertexColour': return pointColor.xyz;
        case 'vertexColourAlpha': return pointColor.w;
        case 'instanceColour': return all.has('vertexColour') ? vec3(1) : pointColor.xyz; // the point colour already holds the copy's tint
        case 'materialColour': return constants.has('materialColour') ? vec3(1) : param('materialColour', [1, 1, 1]);
        case 'materialEmissive': return constants.has('materialEmissive') ? vec3(0) : param('materialEmissive', [0, 0, 0]);
        // pictures
        case 'texture': case 'textureLod': case 'textureGrad': case 'textureArray': case 'meshMap': case 'texture3D': case 'worldField': {
          if (move) return why(`a picture read by movement (${n.op})`);
          if (n.op === 'texture3D') return why('a picture with depth (texture3D)');
          if (n.op === 'meshMap') return texture(n.name === 'bump' ? 'bumpMap' : 'meshMap');
          if (n.op === 'worldField') { const f = safe(n.name!), b = param(`${f}_bounds`, [0, 0, 1, 1]); return texture(`field_${f}`, to(a[0], 2).sub(b.xy).div(b.zw.sub(b.xy).max(1e-4))); }
          const t = safe(n.param!), at2 = to(a[0], 2);
          if (n.op === 'texture') return texture(t, at2);
          if (n.op === 'textureGrad') return texture(t, at2, { ddx: to(a[1], 2), ddy: to(a[2], 2) });
          if (n.op === 'textureLod') { changes.add('A chosen blur level is turned into a pixel size for a 1,024-pixel picture.'); return texture(t, at2, { level: num(a[1]) }); }
          const layers = o.layers?.(n.param!) ?? 4; if (!o.layers) changes.add('Its picture array is taken to have 4 layers.');
          return texture(t, at2, { layer: num(a[1]).add(0.5).floor(), layers });
        }
        // arithmetic
        case 'add': case 'sub': case 'mul': case 'div': case 'min': case 'max': case 'mod': case 'pow': { const [x, y] = same(); return (x as any)[n.op](y); }
        case 'atan': { const [x, y] = a; return atan2(num(x), num(y)); }
        case 'step': { const [e, x] = same(); return x.step(e); }
        case 'clamp': { const [x, l, h] = same(); return x.clamp(l, h); }
        case 'smoothstep': { const [l, h, x] = same(); return x.smoothstep(l, h); }
        case 'mix': { const k = Math.max(width(a[0]), width(a[1])), f = width(a[2]) === 1 ? a[2] : to(a[2], k); return f.mix(to(a[0], k), to(a[1], k)); }
        case 'abs': case 'floor': case 'fract': case 'sin': case 'cos': case 'exp': case 'normalize': case 'negate': case 'oneMinus': case 'saturate': case 'length': case 'fwidth': return (a[0] as any)[n.op]();
        case 'dFdx': return a[0].ddx();
        case 'dFdy': return a[0].ddy();
        case 'float16': return a[0];
        case 'cross': return to(a[0], 3).cross(to(a[1], 3));
        case 'dot': return a[0].dot(a[1]);
        case 'lt': return num(a[0]).lessThan(num(a[1]));
        case 'lte': return num(a[0]).lessThanEqual(num(a[1]));
        case 'gt': return num(a[0]).greaterThan(num(a[1]));
        case 'gte': return num(a[0]).greaterThanEqual(num(a[1]));
        case 'eq': return num(a[0]).equal(num(a[1]));
        case 'and': return a[0].and(a[1]);
        case 'or': return a[0].or(a[1]);
        case 'not': return a[0].not();
        case 'select': { const [c, x, y] = a; return x.n.type === 'bool' && y.n.type === 'bool' ? c.and(x).or(c.not().and(y)) : c.select(to(x, Math.max(width(x), width(y))), to(y, Math.max(width(x), width(y)))); }
        case 'swizzle': {
          const m = n.mask ?? 'x', from = typeof n.in![0] === 'string' ? sc.nodes[n.in![0]] : undefined;
          if (from?.op === 'positionView') { if (m !== 'z') return why('the camera\'s own axes (positionView)'); changes.add(DEPTH); return eyePosition.distance(positionWorld).negate(); }
          return width(a[0]) === 1 ? to(a[0], m.length) : (a[0] as any)[m]; }
        case 'combine': return a.length === 1 ? a[0] : ([vec2, vec3, vec4][a.reduce((s, v) => s + width(v), 0) - 2])(...a);
        case 'noise': return width(a[0]) === 2 ? perlin2(a[0]) : perlin3(to(a[0], 3));
        case 'acc': { let s: Scope | undefined = sc; while (s && !s.acc) s = s.up; return s!.acc!; }
        case 'index': { let s: Scope | undefined = sc; while (s && !s.index) s = s.up; return s!.index!; }
        case 'gerstner': case 'gerstnerNormal': {
          const p = to(a[0], 2), t = num(a[1]), damp = num(a[2]); let offset: Node<any> = vec3(0), tx: Node<any> = vec3(0), tz: Node<any> = vec3(0);
          for (const [x, z, h, length, speed, steep] of LAGOON) {
            const k = (2 * Math.PI) / length, q = steep / (k * LAGOON.length), ph = p.x.mul(x).add(p.y.mul(z)).sub(t.mul(speed)).mul(k), sn = ph.sin(), cs = ph.cos();
            offset = offset.add(vec3(cs.mul(x * q), sn.mul(h), cs.mul(z * q)));
            tx = tx.add(vec3(sn.mul(-x * x * q * k), cs.mul(x * h * k), sn.mul(-x * z * q * k))); tz = tz.add(vec3(sn.mul(-z * x * q * k), cs.mul(z * h * k), sn.mul(-z * z * q * k)));
          }
          return n.op === 'gerstner' ? offset.mul(damp) : vec3(0, 0, 1).add(tz.mul(damp)).cross(vec3(1, 0, 0).add(tx.mul(damp)) as Node<'vec3'>).normalize();
        }
      }
      return why(`the "${n.op}" step`);
    };
    // every part is tried, so everything missing is listed at once
    const get = (r: Ref | undefined, at: Place, sc = root): Node<any> | undefined => { if (r === undefined) return; try { return ref(r, sc, at); } catch (e) { if (e instanceof Missing) return; throw e; } };
    const s = stage.surface ?? {}, parts: ShaderOptions = { steadyHash: true, side: g.doubleSided ? 'double' : 'front' }, fx = g.effectState ?? {};
    const colour = to(get(s.colour, 'surface') ?? vec3(1), 3) as Node<'vec3'>;
    const normal = s.normal !== undefined ? get(s.normal, 'surface') : stage['vertex.normal'] ? get(stage['vertex.normal'].normal, 'surface')?.normalize() : undefined;
    if (normal) { lit.normal = to(normal, 3); parts.normal = lit.normal; }
    const rough = get(s.roughness, 'surface'), metal = get(s.metalness, 'surface'), glow = get(s.emissive, 'surface'), occ = get(s.occlusion, 'surface');
    const roughV = rough ? num(rough) : float(1), metalV = metal ? num(metal) : float(0), glowV = glow && (to(glow, 3) as Node<'vec3'>);
    let alpha = get(s.alpha, 'surface'); const cut = get(s.discard, 'surface');
    const light = stage.lighting ?? (g.model === 'toon' ? o.toon?.stages.lighting : undefined);
    if (g.model === 'unlit') parts.light = glowV ? colour.add(glowV) : colour;
    else if (light) {
      const sc: Scope = stage.lighting ? root : { id: 'toon', nodes: o.toon!.nodes, params: o.toon!.params, seeds: { rough: float(0) }, memo: new Map() };
      lit.albedo = colour.mul(metalV.oneMinus());
      const sun = get(light.sun, 'light', sc), amb = light.ambient !== undefined ? get(light.ambient, 'light', sc) : ambient(lit.normal).mul(lit.albedo).div(Math.PI), spec = light.sunSpecular !== undefined ? get(light.sunSpecular, 'light', sc) : undefined;
      let sum = to(sun ?? vec3(0), 3).add(occ ? to(amb ?? vec3(0), 3).mul(num(occ)) : to(amb ?? vec3(0), 3)) as Node<'vec3'>;
      if (spec) sum = sum.add(sunHighlight({ roughness: roughV, normal: lit.normal as Node<'vec3'>, f0: metalV.mix(vec3(0.04), colour) }).mul(num(spec)));
      if (glowV) sum = sum.add(glowV);
      if (light.grade !== undefined) { lit.lit = sum; changes.add('Its graded colour still goes through the engine\'s tone curve.'); sum = to(get(light.grade, 'light', sc) ?? sum, 3) as Node<'vec3'>; }
      parts.light = sum;
    } else {
      if (g.model === 'toon') needs.add('the toon family\'s preset');
      parts.color = colour; parts.roughness = roughV; parts.metalness = metalV; if (glowV) parts.emissive = glowV;
      if (occ) changes.add('Its occlusion is dropped: the engine\'s baked sky light stands in for it.');
    }
    const blend = fx.blend;
    if (blend) {
      parts.alpha = blend === 'additive' ? 'add' : 'blend';
      if (blend === 'premultiplied') { alpha ??= float(1); changes.add('Colour already multiplied by its opacity is divided again; parts that only add light are lost.'); parts.light = (parts.light as Node<'vec3'>).div(num(alpha).max(1e-3)); }
      parts.opacity = alpha ? num(alpha) : 1;
    } else if (s.alphaCutoff !== undefined || cut) { parts.alpha = 'mask'; parts.cutoff = s.alphaCutoff ?? 0.5; parts.opacity = alpha && s.alphaCutoff !== undefined ? num(alpha) : 1; } else if (alpha) { parts.alpha = 'blend'; parts.opacity = num(alpha); }
    if (cut) parts.opacity = cut.select(0, num(parts.opacity as Node<any> instanceof Node ? (parts.opacity as Node<any>) : float(1)));
    const off = stage['vertex.offset'], abs = stage['vertex.position'];
    if (off) { const v = get(off.offset, 'move'); if (v) parts.move = to(v, 3); } else if (abs) { const v = get(abs.position, 'move'); frame('position'); if (v) parts.move = to(v, 3).sub(local); }
    if (fx.fog === false) parts.fog = false;
    if (typeof fx.fog === 'string') changes.add(`The zone's own fog "${fx.fog}" becomes the engine's fog.`);
    if (stage['vertex.scale']) changes.add('It took only part of the fog or sun at some points; now it takes all.');
    if (stage['shadow.offset']) changes.add('Its shifted shadow lookup is dropped: shadows are baked.');
    if (stage.outline) needs.add('a second, inside-out draw for its ink outline');
    if (fx.depthBias) changes.add('It was nudged toward the eye to sit on a wall; place it a little off the wall instead.');
    if (s.targetAlpha !== undefined) changes.add('The depth it wrote for a later pass is dropped.');
    for (const k of Object.keys(s)) if (k.startsWith('mask.')) needs.add('a mask written for a later pass');
    if (needs.size) throw new Missing();
    return shader(name, parts, { allowOver: true });
  };
  let constants = new Set<string>();
  for (;;) {
    try {
      const out = build(constants);
      if (fixed) changes.add(`${fixed} of its settings became constants, because a material holds 32 numbers.`);
      for (const c of out.info.notes) if (c.startsWith('Random')) changes.add(c);
      if (out.info.offset === 'clamped') changes.add('Its movement could not be proved small, so it is held to 2 m.');
      return { shader: out, needs: [], changes: [...changes] };
    } catch (e) {
      if (e instanceof Missing) return { needs: [...needs], changes: [...changes] };
      const m = e instanceof ShaderError && /the params take (\d+) numbers \((.*?)\)/.exec(e.message);
      if (!m) { if (!(e instanceof ShaderError)) throw e; return { needs: [e.message.replace(/^\S+:\d+:\d+: /, '')], changes: [...changes] }; }
      const list = m[2].split(', ').map((x) => x.split(': ')).filter(([k]) => !/^(day|state)_/.test(k)); // live values stay
      constants = new Set([...constants, ...list.slice(-Math.max(1, Math.ceil((+m[1] - 32) / 3))).map(([k]) => k)]); fixed = constants.size;
    }
  }
}
const safe = (s: string): string => { const t = s.replace(/[^A-Za-z0-9_]+/g, '_'); return /^[A-Za-z]/.test(t) ? t : `n${t}`; };
function linear(v: string | number | readonly number[]): readonly number[] {
  if (Array.isArray(v)) return v; const h = typeof v === 'number' ? v : parseInt(String(v).replace('#', ''), 16);
  return [h >> 16, h >> 8, h].map((c) => { const x = (c & 255) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
}
/** Point data past the four extra numbers goes where the graph leaves room: the point colour, then the uv. */
function placeAttributes(nodes: Record<string, OldNode>, ops: ReadonlySet<string>, changes: Set<string>): Map<string, string> {
  const list = new Map<string, number>(), homes = new Map<string, string>();
  const visit = (m: Record<string, OldNode>): void => { for (const n of Object.values(m)) { if (n.op === 'attribute') list.set(n.name!, n.type === 'float' ? 1 : +n.type!.slice(-1)); if (n.body) visit(n.body.nodes); } };
  visit(nodes);
  let need = [...list.values()].reduce((s, x) => s + x, 0); if (need <= 4) return homes;
  const rooms = [...(['vertexColour', 'vertexColourAlpha', 'instanceColour'].some((o) => ops.has(o)) ? [] : [{ at: 'colour', free: 4 }]), ...(ops.has('uv') || ops.has('meshMap') ? [] : [{ at: 'uv', free: 2 }])], extra = { at: 'extra', free: 4 };
  for (const [name, size] of [...list].sort((a, b) => b[1] - a[1])) {
    const room = [...rooms, extra].find((q) => q.free >= size && (q.at !== 'uv' || size === 2)); if (!room) return new Map();
    if (room.at === 'colour') homes.set(name, 'xyzw'.slice(4 - room.free, 4 - room.free + size)); if (room.at === 'uv') homes.set(name, 'uv');
    room.free -= size;
  }
  changes.add('More than four numbers a point: some travel in the point colour or uv, and the mesh must put them there.'); return homes;
}
