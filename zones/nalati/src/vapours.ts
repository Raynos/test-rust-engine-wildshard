// Smoke over the fires and smoke holes, mist at the waterfall's foot, and flames. Each is a ribbon a few points high (shaders/air.ts). At rest
// it is folded to a line, so it fades out where the engine changes from shader to paint: 240 m away at most.
import { BufferAttribute, BufferGeometry, Color, InstancedMesh, Matrix4, Mesh, type Material } from 'three';
import { fadesOut, far, solid, throwsShade, type Space, type Shader, type SurfaceMaterial, type Zone } from '@engine2/sdk';
import { ember, shaft, vapour } from '../shaders/air.ts';
import type { Find } from './finds.ts';

type P3 = { x: number; y: number; z: number };
interface Ribbon { foot: P3; tall: number; /** How far the top has drifted, metres. */ lean: readonly [number, number]; /** Half the width at the foot and at the top. */ wide: readonly [number, number]; colour: readonly number[] }
const ROWS = 7;

/** `first`: how many ribbons came before, so that each has a number of its own. */
function ribbons(list: readonly Ribbon[], first: number): BufferGeometry {
  const pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], wide: number[] = [], index: number[] = [];
  list.forEach((r, i) => {
    const own = ((first + i) * .618034 + .13) % 1, base = pos.length / 3;
    for (let j = 0; j <= ROWS; j++) {
      const t = j / ROWS;
      for (const u of [-1, 1]) {
        pos.push(r.foot.x + r.lean[0] * t ** 1.4, r.foot.y + r.tall * t, r.foot.z + r.lean[1] * t ** 1.4); nrm.push(0, 1, 0); uv.push(u, t); col.push(...r.colour);
        wide.push(r.wide[0] + (r.wide[1] - r.wide[0]) * t ** .7, own);
      }
      if (j) { const o = base + j * 2 - 2; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
  });
  const g = new BufferGeometry(), put = (name: string, v: number[], n: number): void => { g.setAttribute(name, new BufferAttribute(Float32Array.from(v), n)); };
  put('position', pos, 3); put('normal', nrm, 3); put('uv', uv, 2); put('color', col, 3); put('aWide', wide, 2); g.setIndex(index);
  return g;
}

/** What stands for a flame far away: two four-sided points foot to foot, white hot below and orange at the tip. */
function farFlame(tall: number, wide: number): BufferGeometry {
  const waist = .28, ring = [[1, 0], [0, 1], [-1, 0], [0, -1]], g = new BufferGeometry(), put = (name: string, v: number[], n: number): void => { g.setAttribute(name, new BufferAttribute(Float32Array.from(v), n)); };
  put('position', [0, 0, 0, ...ring.flatMap(([x, z]) => [x * wide, tall * waist, z * wide]), 0, tall, 0], 3); put('normal', Array.from({ length: 6 }, () => [0, 1, 0]).flat(), 3);
  put('aIn', [0, 0, ...ring.flatMap(([x, z]) => [-x * wide, -z * wide]), 0, 0], 2); put('color', [3, 2.4, 1.1, ...ring.flatMap(() => [2, 1, .2]), 1.6, .5, .06], 3);
  g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 5, 2, 1, 5, 3, 2, 5, 4, 3, 5, 1, 4]); return g;
}

/** Mist boils where the fall strikes, drifts off the pool the way the water was going, and climbs the face. Nine ribbons across the foot: from close by three to four lie over each other. */
export function fallMist(foot: P3, top: P3): Ribbon[] {
  const run = Math.hypot(foot.x - top.x, foot.z - top.z) || 1, ux = (foot.x - top.x) / run, uz = (foot.z - top.z) / run;
  return Array.from({ length: 9 }, (_, i) => {
    const side = (i - 4) * .8, on = .4 + ((i * .618) % 1) * 1.8;
    return { foot: { x: foot.x - uz * side + ux * on, y: foot.y - .9, z: foot.z + ux * side + uz * on }, tall: 3.4 + ((i * .37) % 1) * 2.6, lean: [ux * 1.6, uz * 1.6], wide: [1.2, 1.95], colour: [.92, .92, .94] };
  });
}

/** The colour of the light over each kind of find; what isn't named has the last one. */
const LIGHTS: Record<string, number> = { ribbon: 0xff9a8a, petroglyph: 0xffc27a, cache: 0xffd060, snow_lotus: 0xbfe6ff, feather: 0xffe6a8 }, OTHER = 0xffe0a0;

/** A shaft of light 3.4 m tall over every find, as the room has it up to 160 m away. It has no bottom and no lid. */
export function shafts(zone: Zone, all: readonly Find[], material: (s: Shader, set?: any, look?: object) => SurfaceMaterial, tell: (what: string, triangles: number, copies: number) => void): void {
  const SIDES = 14, pos: number[] = [], out: number[] = [], index: number[] = [];
  for (let i = 0; i <= SIDES; i++) for (const h of [0, 1]) { const a = i / SIDES * Math.PI * 2; pos.push(0, h * 3.4, 0); out.push(Math.sin(a), Math.cos(a), h); }
  for (let i = 0; i < SIDES * 2; i += 2) index.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  const g = new BufferGeometry(), put = (name: string, v: number[]): void => { g.setAttribute(name, new BufferAttribute(Float32Array.from(v), 3)); };
  put('position', pos); put('normal', pos.map((_, i) => (i % 3 === 1 ? 1 : 0))); put('aOut', out); g.setIndex(index);
  const at = all.flatMap((f) => f.at.map((m) => ({ m, colour: LIGHTS[f.kind] ?? OTHER }))), mesh = new Mesh(g, material(shaft, {}, { alpha: 'add', side: 'double', fog: false })); mesh.name = 'light over finds'; far(solid(mesh, false), 'none', { gone: 160, thin: 128, loads: 420 });
  // (on an iPhone a thing is loaded a sixth as far: 420 is 70 m there. The engine ends its shaders nearer than that, and there it fades)
  zone.scatter('lights over finds', throwsShade(mesh, false), at.length, (spot, i) => { spot.position.setFromMatrixPosition(at[i]!.m); spot.tint = new Color(at[i]!.colour); spot.alpha = 0; });
  tell('light over finds', SIDES * 2, at.length);
}

export function vapours(zone: Zone, barrow: Space, room: any, material: (s: Shader, set?: any, look?: object) => SurfaceMaterial, tell: (g: BufferGeometry, m: Material) => void): void {
  const { props, water } = room.world, fires = props.fires as (P3 & { size: number; kind: string })[], inside = (p: P3): boolean => Math.max(Math.abs(p.x), Math.abs(p.z)) < 248;
  const put = (to: Space, name: string, list: readonly Ribbon[], set: object, look: object): void => {
    // Each fire is a thing of its own, for it leaves by the distance to its own middle. The mist stands all in one place.
    const m = material(vapour, set, { alpha: 'blend', side: 'double', ...look }), each = name === 'mist' ? [list] : list.map((r) => [r]);
    each.forEach((l, i) => { const g = ribbons(l, i), mesh = far(fadesOut(new Mesh(g, m)), 'none', { gone: 250, thin: 200, from: 'own middle' }); mesh.name = name; to.add(mesh); tell(g, m); });
  };
  // The wind blows east; smoke leaves on a quarter of it.
  put(zone, 'smoke', (props.smokes as P3[]).filter(inside).map((s) => ({ foot: s, tall: 6.5, lean: [3.4, .6], wide: [.16, 1.35], colour: [.36, .36, .4] })), { rise: .055, thick: .5, tall: .32 }, {});
  // Torches are lit after dark, so by day only the camp fires, the herders' fires and the forge burn.
  const burning = fires.filter((f) => f.kind !== 'torch' && inside(f));
  for (const size of new Set(burning.map((f) => f.size))) {
    const all = burning.filter((f) => f.size === size), tall = .4 + .4 * size, g = farFlame(tall, .25 * size + .05), m = material(ember, {}, { fog: false }), mesh = new InstancedMesh(g, m, all.length), at = new Matrix4();
    all.forEach((f, i) => mesh.setMatrixAt(i, at.makeTranslation(f.x, f.y - .12, f.z))); mesh.name = 'far fires'; zone.add(far(throwsShade(mesh, false), 'none', { gone: 600 * tall, thin: 420 * tall })); tell(g, m);
  }
  put(zone, 'fire', burning.map((f) => ({ foot: { x: f.x, y: f.y - .12, z: f.z }, tall: .4 + .4 * f.size, lean: [.05, 0], wide: [.36 * f.size + .08, .3 * f.size + .05], colour: [1, .5, .1] })), { rise: .9, tall: .3, flame: 1 }, { fog: false });
  put(barrow, 'torch flames', ((room.barrow as any).fires as P3[]).map((f) => ({ foot: { x: f.x, y: f.y - .08, z: f.z }, tall: .8, lean: [0, 0], wide: [.24, .2], colour: [1, .5, .1] })), { rise: .9, tall: .22, flame: 1 }, { fog: false });
  // The mist hangs on the zone itself, after everything in `world`, so its material comes behind the fall's, the stream's and the lake's: see-through
  // things are drawn in that order, and it stands in front of all three.
  put(zone, 'mist', fallMist(water.fallFoot as P3, water.fallTop as P3), { rise: .05, thick: .7, tall: .22 }, {});
}
