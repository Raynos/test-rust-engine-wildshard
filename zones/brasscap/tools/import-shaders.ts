// Writes the room's rock and ground down as WGSL: node tools/import-shaders.ts <room folder>
// The room's own shader code is run as it is (tools/tsl), once for each kind of ground, so nothing is ported by hand and a newer room is one
// run away. What a kind of ground can't show is not in its shader: a wall has no roads, and only the corral has hoof pocks.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { openRoom, type Patch } from '../../../tools/tsl/room.ts';
import * as T from '../../../tools/tsl/tsl.ts';
import { OVER } from '../shaders/common.ts';

/** What a shader is written for: which ground, how it lies, and what the points know of it. `no`: parts it does without. */
interface Place { name: string; up: T.Range; steep: T.Range; mat: T.Range; high: T.Range; sky?: T.Range; street?: boolean; straw?: boolean; hollow?: boolean; soils?: string[]; no?: string[] }
const place = (): Place => (globalThis as any).place;
const from = resolve(process.argv[2]), three = resolve(import.meta.dirname, '../node_modules/three/build/three.module.js');

/** The parts of the ground's look that a kind of ground may do without, by where the room begins them. */
const PARTS: Record<string, string> = {
  chips: 'If(gd.lessThan(26).and(wild.greaterThan(0.5)).and(flatness.lessThan(0.97)), () => {', joints: 'If(plain.greaterThan(0.01), () => {', broken: 'If(broken.greaterThan(0.004), () => {', leaves: 'If(gd.greaterThan(12).and(gd.lessThan(240)).and(vMat.lessThan(1.5)), () => {',
  hooves: 'If(nearby.greaterThan(0.001), () => {', scree: 'If(rubble.greaterThan(0.01), () => {', stones: 'If(up.greaterThan(0.8).and(gd.lessThan(STONES)).and(vMat.lessThan(3.5).or(channel.greaterThan(0.5))), () => {',
  boots: 'If(gd.lessThan(11).and(up.greaterThan(0.6)).and(vMat.lessThan(3.5).or(channel.greaterThan(0.5))), () => {', scrub: 'If(gd.greaterThan(110).and(gd.lessThan(1900)), () => {', ripples: 'If(near.greaterThan(0.001).and(up.greaterThan(0.82)), () => {',
};
(globalThis as any).without = (part: string): boolean => place().no?.includes(part) ?? false;
const once: Patch[] = [
  // (a stone and a rider's prints are drawn several times over: written once)
  ['  property, uv,', '  property, outline, uv,'],
  ['const stoneAt = (p: any, toSun: any, cell: number, turn: number, k: number, fill: any) => {\n  const [c, s] = [Math.cos(turn), Math.sin(turn)];', "const stoneAt = (p: any, toSun: any, cell: number, turn: number, k: number, fill: any) => { const [cover, tone, lean, dark] = outline('stone', [p, toSun, cell, Math.cos(turn), Math.sin(turn), k, fill], (...a: any[]) => { const o = oneStone(...a as [any, any, any, any, any, any, any]); return [o.cover, o.tone, o.lean, o.dark]; }); return { cover, tone, lean, dark }; };\nconst oneStone = (p: any, toSun: any, cell: any, c: any, s: any, k: any, fill: any) => {"],
  ['die(row, float(0), k + 5)', 'die(row, float(0), k.add(5))'], ['die(id, row, k + 1)', 'die(id, row, k.add(1))'], ['die(id, row, k + 2)', 'die(id, row, k.add(2))'],
  ['const die = (a: any, b: any, k: number) => fract(sin(a.mul(12.9898).add(b.mul(78.233)).add(k * 37.719)).mul(43758.5453));', 'const die = (a: any, b: any, k: any) => fract(sin(a.mul(12.9898).add(b.mul(78.233)).add(float(k).mul(37.719))).mul(43758.5453));'],
  ['    for (const [lane, stride, seed, dir] of [[0.18, 0.92, 0, 1], [-1.45, 1.05, 7.3, -1]]) {', '    const prints = (lane: any, stride: any, seed: any, dir: any, damp: any, offHere: any, inTown: any, crumb: any, way: any, side: any, wp: any) => { const bit = float(0).toVar(); const lip = float(0).toVar();'],
  ['      const damp = lane > 0 ? inTown : float(0);\n', ''], ['N(wp.xz.div(12).add(seed * 0.13 + 0.37)).g', 'N(wp.xz.div(12).add(seed.mul(0.13).add(0.37))).g'],
  ['      bit.addAssign(fall(0.03, 0.062, r).mul(soft).mul(0.3));\n    }', "      bit.addAssign(fall(0.03, 0.062, r).mul(soft).mul(0.3)); return [bit, lip];\n    };\n    for (const [lane, stride, seed, dir] of [[0.18, 0.92, 0, 1], [-1.45, 1.05, 7.3, -1]] as [number, number, number, number][]) { const [b, l] = outline('print', [lane, stride, seed, dir, lane > 0 ? inTown : float(0), offHere, inTown, crumb, way, side, wp], prints as any); bit.addAssign(b); lip.addAssign(l); }"],
];
openRoom(`${from}/src`, three, {
  // (from 240 m on the engine keeps one look of the ground, so no cloud may be passing over it then)
  'src/base/air.ts': [['fall(1200, 4200, length(wp.sub(cameraPosition)))', 'fall(150, 240, length(wp.sub(cameraPosition)))']],
  'src/base/mat.ts': [
    ['return normalize(cameraViewMatrix.mul(vec4(soft, 0)).xyz);', 'return soft;'], ['const strata = strataTexture();', "const strata = strataTexture(); strata.name = 'strata';"], ['roads.needsUpdate = true;', "roads.needsUpdate = true; roads.name = 'roads';"],
    // (the normal comes with a length of 1, and how far off a point is comes with it)
    ['const upOf = (n: any) => mix(n.y, normalize(vSn).y, 0.85);', 'const upOf = (n: any) => mix(n.y, vSn.y, 0.85);'], ['const sn = normalize(vSn).toVar();', 'const sn = vSn;'], ['mix(n, normalize(vSn), flatness.mul(0.85))', 'mix(n, vSn, flatness.mul(0.85))'],
    ['const gd = length(wp.sub(cameraPosition)).toVar();', 'const gd = attribute("away", "float");'], ['smoothstep(5, 9, overGround(wp, n)).mul(0.75).add(0.25).toVar()', 'attribute("loud", "float")'],
    ...Object.entries(PARTS).map(([name, text]) => [text, `if (!(globalThis as any).without('${name}')) ${text}`] as const),
    // (on Main Street's own ground there are no ruts but the street's, and all prints are the street's: so it needn't ask how the road runs)
    ['flatness.assign(smoothstep(0.5, 0.9, ', 'flatness.assign((globalThis as any).place.street ? float(1) : smoothstep(0.5, 0.9, '],
    ['const rutted = onRoad.mul(float(1).sub(street)).toVar();', 'const rutted = (globalThis as any).place.street ? float(0) : onRoad.mul(float(1).sub(street)).toVar();'], ['const inTown = step(0.5, street);', 'const inTown = (globalThis as any).place.street ? float(1) : step(0.5, street);'],
    ['const rd = roadTex.sample(wp.xz.div(500));', "const rd = (globalThis as any).without('road') ? vec4(0) : roadTex.sample(wp.xz.div(500));"], ...once,
  ],
  'src/base/grounds.ts': [
    ['export function groundsAt(wp: any, sky: any) {', 'export function groundsAt(wp: any, sky: any) { const g: any = allGrounds(wp, sky); for (const k in g) if (!(globalThis as any).place.soils?.includes(k)) g[k] = float(0); return g; }\nfunction allGrounds(wp: any, sky: any) {'],
    ['    const pock = (p: any) => {', '    const pock = (p: any) => (globalThis as any).without("pocks") ? float(0) : (globalThis as any).outline("pock", [p], (q: any) => [onePock(q)])[0];\n    const onePock = (p: any) => {'],
  ],
  'src/base/street.ts': [
    ['export const onStreet = (wp: any) =>', 'const street = () => (globalThis as any).place.street;\nexport const onStreet = (wp: any) => !street() ? float(0) :'], ['export const nearHollow = (wp: any) =>', 'export const nearHollow = (wp: any) => !(globalThis as any).place.hollow ? float(0).greaterThan(1) :'],
    ['  If(far.lessThan(13).and(', '  if ((globalThis as any).place.straw) If(far.lessThan(13).and('],
    // (six stalks of straw, written once)
    ['        for (let i = 0; i < 6; i++) {\n          const r = dice(id, 5 + i).toVar();', '        for (let nth = 0; nth < 6; nth++) hay.assign(max(hay, (globalThis as any).outline("stalk", [id, q, lie, thin, float(nth)], (id: any, q: any, lie: any, thin: any, i: any) => {\n          const r = dice(id, i.add(5)).toVar();'],
    ['lie.add((i - 2.5) * 0.21)', 'lie.add(i.sub(2.5).mul(0.21))'], ['vec2(dice(id, 11 + i), dice(id, 17 + i))', 'vec2(dice(id, i.add(11)), dice(id, i.add(17)))'],
    ['          hay.assign(max(hay, blade.mul(r.mul(0.35).add(0.65))));\n        }', '          return [blade.mul(r.mul(0.35).add(0.65))];\n        })[0]));'],
    ['const dice = (id: any, k: number) => {', "const dice = (id: any, k: number) => (globalThis as any).outline('dice', [id, float(k)], (i: any, q: any) => [oneDie(i, q)])[0];\nconst oneDie = (id: any, k: any) => {"], ['vec3(id, k + SEED)', 'vec3(id, k.add(SEED))'],
  ],
  'src/base/light.ts': [
    ['class MesaAmbientNode extends', 'export class MesaAmbientNode extends'], ['const GLOW = vec4(0.6, 0.7, 1.1, 0);', 'export const GLOW = vec4(0.6, 0.7, 1.1, 0);'], ['const GLOW_OPEN = 0.45;', 'export const GLOW_OPEN = 0.45;'], ['const ASLANT = vec3(', 'export const ASLANT = vec3('], ['const WEST_TO = ', 'export const WEST_TO = '],
    ['export const skyVis = mix(float(1), probed.r, probeIn);', "export const skyVis = attribute('sky seen', 'float');"], ['const bounced = mix(vec3(0.02, 0.2, 0.03), probed.gba.mul(probed.gba), probeIn);', "const bounced = attribute('bounced', 'vec3');"],
    // (what bounces is worked out at each point: src/light.ts)
    ['const roomFill = mix(vec3(wide(indoors.tint)), vec3(1), outOfRoom).mul(roofed);', 'const roomFill = vec3(1);'], // (three's light comes pi times as large and is divided again)
    ['mul(Math.PI * 1.8)', 'mul(1.8)'], ['.mul(steep).mul(float(1).sub(air.dust.mul(0.8))).mul(Math.PI)', '.mul(steep)'], ['.mul(back).mul(float(1).sub(air.dust.mul(0.8))).mul(Math.PI)', '.mul(back)'], ['deep.mul(Math.PI)', 'deep'], ['.mul(float(1).sub(air.dust.mul(0.7))).mul(Math.PI)', ''], ['function sunColour()', 'export function sunColour()'], ['const mouths = wide(', 'export const mouths = wide('],
  ],
});
(globalThis as any).outline = T.outline;
const load = (f: string): Promise<any> => import(pathToFileURL(`${from}/src/${f}`).href);
const light = await load('base/light.ts'), air = await load('base/air.ts'), mat = await load('base/mat.ts'), { input, constant, bind, attributes } = T;
const noise = (await load('render/noiseTex.ts')).noiseTexture(), { cloudTexture, detailTexture } = await load('base/detail.ts');
{ // where the train goes into the rock, as the room's railway lays it
  const { default: m } = await import('../src/room/mouths.json', { with: { type: 'json' } }); light.mouths.value.fromArray(m);
}
/** What each of a picture's numbers can be. */
const extent = (t: any): T.Range[] => { const d = t.image.data as Uint8Array, r = [0, 1, 2, 3].map(() => [255, 0]); for (let i = 0; i < d.length; i++) { const k = r[i & 3]; k[0] = Math.min(k[0], d[i]); k[1] = Math.max(k[1], d[i]); } return r.map(([a, b]) => [a / 255, b / 255]); };
for (const [name, t] of [['noise', noise], ['detail', detailTexture()], ['cloud', cloudTexture()]] as const) T.pictures.set(t, { name, size: t.image.width, ranges: extent(t) });
T.pictures.set('strata', { name: 'strata', size: 2048 }); T.pictures.set('roads', { name: 'roads', size: 512, apart: ['roads', 'roadHeight', 'roadMiddle'] });

type Made = ReturnType<typeof T.write>;
const LINE = 1e9, UNIT: T.Range = [-1, 1], dx = input('p.ddx_pos', 3), dy = input('p.ddy_pos', 3), sun = light.sunColour();
/** `uv.y`: how high the point stands over the ground seven metres before its wall, of OVER metres (src/convert.ts): the lowest metres of a cliff are held calm. */
/** `extra`: tone of the block, what it sees of the west (or how much of it is packed earth), sky seen, shade of a far cliff. The point's colour is the light of the lamps and what bounces, and how open it stands. */
function ground(p: Place): Made {
  (globalThis as any).place = p;
  return T.write((w) => {
    const wp = input('wp', 3, { range: [[-LINE, LINE], p.high, [-LINE, LINE]], slope: [dx, dy] }), sn = input('sn', 3, { range: [UNIT, p.up, UNIT] });
    bind(T.positionWorld, wp); bind(T.normalWorldGeometry, input('ng', 3, { range: [UNIT, p.steep, UNIT] })); bind(T.cameraPosition, input('eye', 3)); bind(T.positionViewDirection, input('p.view', 3));
    const put = (name: string, n: T.N): void => bind(attributes.get(name) ?? T.attribute(name, ['float', 'float', 'vec2', 'vec3', 'vec4'][n.size]), n), extra = (i: number, range: T.Range = [0, 1]): T.N => input(`p.extra.${'xyzw'[i]}`, 1, { range });
    const tone = extra(0), sky = extra(2, p.sky), shade = extra(3);
    put('away', input('p.dist', 1, { range: [0, LINE] })); put('loud', T.smoothstep(5 / OVER, 9 / OVER, input('p.uv.y', 1, { range: [0, 1] })).mul(.75).add(.25)); put('sky seen', sky); put('bounced', constant(0, 0, 0));
    put('att', T.vec4(input('p.col.a', 1, { range: [0, 1] }), .3, p.mat[0] === p.mat[1] ? constant(p.mat[0] / 255) : input('p.uv.x', 1, { range: p.mat }).mul(1 / 255), tone)); put('sn', T.vec4(sn, extra(1)));
    const m = mat.terrainNode(), alb = m.colorNode.xyz.mul(T.oneMinus(m.metalnessNode)), n = w.keep(m.normalNode); bind(T.normalWorld, n);
    const context = { irradiance: T.vec3(0).toVar(), radiance: T.vec3(0).toVar() }; new light.MesaAmbientNode().setup({ material: m, context });
    const at = input('p.sun', 1, { range: [0, 1] }), lit = T.vec3(0).toVar(), facing = T.max(T.dot(n, air.air.sunDir), 0).mul(T.smoothstep(0, .03, sky)).toVar();
    // (the engine's shadows say how much of the sun comes; the rest is the glow in a far cliff's shade: base/light.ts, the end of SunShadowNode)
    T.If(facing.greaterThan(0), () => {
      const glow = light.GLOW.xyz.mul(T.mix(T.float(1), T.float(light.GLOW_OPEN), T.smoothstep(.5, .85, sky)));
      const aslant = p.no?.includes('clouds') ? T.float(0) : air.fall(.15, .65, T.dot(n, light.WEST_TO)).mul(air.fall(.35, .7, n.y)).mul(air.fall(80, 150, wp.y));
      lit.assign(glow.mul(T.oneMinus(at)).mul(shade).add(at).mul(T.mix(T.vec3(1), light.ASLANT, aslant)).mul(T.vec3(sun.r, sun.g, sun.b)).mul(facing).mul(p.no?.includes('clouds') ? 1 : air.cloudShade(wp)));
    });
    return alb.mul(context.irradiance.mul(m.aoNode).add(input('p.col.rgb', 3)).add(lit)).add(m.emissiveNode);
  });
}
air.air.time.value = 0; const clock = input('p.time', 1); air.air.time.holder = undefined; (air.air.time as any).op = 'slot'; bind(air.air.time, clock);
const steps = (s: Made): number => T.steps(s.body) + T.steps(s.helpers.replaceAll('@', 'x'));

// ---- the kinds of ground. zone.ts asks for ten groups of 1,560 steps, and eight of them are the rock's; the head in shaders/land.ts takes some 55 more ----
const ALL = ['stage', 'graves', 'slick', 'corral', 'sand', 'cap', 'clay'], HIGH: T.Range = [-60, 560], WALL = ['road', 'hooves', 'scree', 'stones', 'boots', 'scrub', 'ripples'];
const MOST = 1480, tell = process.argv[3] === 'tell', FLAT = { up: [.75, 1] as T.Range, steep: [.55, 1] as T.Range, high: HIGH };
const places: (Place & { first?: string[] })[] = [
  { name: 'wall', up: [-1, .3], steep: [-1, .4], high: HIGH, mat: [0, 0], no: [...WALL, 'leaves'], first: ['joints'] },
  { name: 'slope', up: [-.2, 1], steep: [-.2, 1], high: HIGH, mat: [0, 1], no: ['road', 'hooves', 'joints', 'stones', 'scrub', 'ripples', 'leaves', 'scree'], first: ['boots', 'chips', 'broken'] },
  { name: 'flat', ...FLAT, mat: [0, 1], straw: true, no: ['joints', 'broken', 'scree', 'chips', 'hooves', 'scrub'], first: ['leaves', 'ripples', 'boots'] },
  { name: 'soils', ...FLAT, mat: [0, 1], soils: ['stage', 'graves', 'sand'], no: ['joints', 'broken', 'scree', 'chips', 'scrub', 'leaves', 'hooves', 'ripples'], first: ['boots', 'stones'] },
  { name: 'corral', ...FLAT, mat: [0, 1], soils: ['corral'], no: ['joints', 'broken', 'scree', 'chips', 'scrub', 'leaves', 'hooves', 'ripples'], first: ['boots', 'stones'] },
  { name: 'slabs', ...FLAT, mat: [0, 1], soils: ['slick', 'cap', 'clay'], no: ['joints', 'broken', 'scree', 'chips', 'scrub', 'leaves', 'hooves', 'ripples', 'road'], first: ['boots', 'pocks', 'stones'] },
  { name: 'street', up: [.99, 1], steep: [.99, 1], high: [247, 254], mat: [0, 1], street: true, straw: true, no: ['joints', 'broken', 'leaves', 'chips', 'scrub', 'ripples', 'scree'], first: ['stones', 'boots', 'hooves'] },
  { name: 'under', up: [-1, 1], steep: [-1, 1], high: HIGH, sky: [0, .3], mat: [2, 4], no: ['road', 'hooves', 'scrub', 'ripples', 'clouds'], first: ['boots', 'leaves', 'joints', 'chips', 'broken'] },
  { name: 'channel', up: [-1, 1], steep: [-1, 1], high: HIGH, mat: [5, 5], no: ['road', 'hooves', 'chips', 'scrub', 'ripples'], first: ['boots', 'leaves', 'joints', 'broken'] },
];

const out: string[] = []; let told = '';
for (const p of places) {
  let made = ground(p); const left = [...p.first ?? []], gone: string[] = [];
  while ((tell || steps(made) > MOST) && left.length) { const part = left.shift()!; if (p.no?.includes(part)) continue; const was = steps(made), next = ground({ ...p, no: [...p.no ?? [], part] }); if (steps(next) >= was) continue; p.no = [...p.no ?? [], part]; made = next; gone.push(`${part} (${was - steps(next)})`); }
  told += `${p.name.padEnd(26)} ${String(steps(made)).padStart(5)} ${String(made.body.length).padStart(6)} ${gone.length ? `without ${gone.join(', ')}` : ''}\n`;
  if (steps(made) > MOST) { told += `${p.name}: too long, left out\n`; continue; }
  out.push(`  ${p.name}: { textures: ${JSON.stringify(made.pictures.sort())}, code: \`${made.helpers}\nfn @look(p: PixelIn, m: MaterialRow, wp: vec3f, eye: vec3f, sn: vec3f, ng: vec3f) -> vec3f {\n${made.body}}\` },`);
}
console.log(told);
writeFileSync(resolve(import.meta.dirname, '../shaders/rock.ts'), `// Made by tools/import-shaders.ts from the room's own shader code (base/mat.ts, grounds.ts, street.ts, lode.ts, light.ts). Don't change it here.\nexport interface Rock { textures: string[]; code: string }\nexport const ROCK: Record<string, Rock> = {\n${out.join('\n')}\n};\n`);
