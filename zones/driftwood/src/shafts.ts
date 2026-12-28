// Shafts of sun under water and under the Deep's ceiling (the room: render/water.ts, makeShafts). There eighteen cards hang on a lattice that wraps round
// the lens, each turned to it. A lattice that wraps stands still in the world, so here each card has its places in the zone.
// (The engine's own shafts are another thing: they are drawn out of what is very bright on the screen, away from the sun.)
import { BufferGeometry, Float32BufferAttribute, InstancedMesh, Matrix4, Vector3 } from 'three';
import { far, solid, throwsShade, type Space } from '@engine2/sdk';
import { CEIL, DAY, DEEP, MOOD, SEA, n, piece, raw, v3 } from '../shaders/common.ts';
import type { Maker } from './convert.ts';

type Kind = 'sea' | 'deep';
/** Which way the light falls, how many times wider than in the sea the lattice is, and into how many directions a card is laid out. */
const down = (towards: readonly number[]): Vector3 => new Vector3(-towards[0] * .55, -1, -towards[2] * .55).normalize();
const WAY = { sea: { d: down(DAY.towards), wide: 1, turns: 6, top: SEA - .05 }, deep: { d: down(DEEP.towards), wide: 6, turns: 20, top: CEIL - 1.2 } } as const;
/** A shader may move a point 2 m. So a card lies there in several directions, cut into strips: the direction nearest to the eye turns the rest of
 *  the way, and all other strips close to nothing. */
const STRIP = 3.6;

/** Two ways square to the light and to each other: a card's directions are counted from the first to the second. */
const flat = (d: Vector3): [Vector3, Vector3] => { const e1 = new Vector3().crossVectors(d, new Vector3(1, 0, 0)).normalize(); return [e1, new Vector3().crossVectors(d, e1)]; };

const look = (kind: Kind) => {
  const { d, wide, turns } = WAY[kind], deep = kind === 'deep', name = `shaft_${kind}`, [e1, e2] = flat(d);
  const elsewhere = (eye: string): string => (deep ? `${eye}.y > ${n(CEIL)}` : `${eye}.y > ${n(SEA)} || ${eye}.y < ${n(CEIL)}`);
  return raw({
    name, extra: ['aMiddle', 'aHalf', 'aLength', 'aSeed'], textures: deep ? ['noise', 'mood'] : ['noise'], maxOffset: 2, code: (deep ? piece('mood') : '') + /* wgsl */ `
const @DOWN: vec3f = ${v3(d.toArray())};
// Which of the directions this is. By its number, for a stored normal is up to half a degree off: with a limit on the angle both neighbours could stay shut.
fn @which(v: vec3f) -> f32 { let k = round(atan2(dot(v, ${v3(e2.toArray())}), dot(v, ${v3(e1.toArray())})) * ${n(turns / Math.PI)}); return k - ${n(turns)} * floor(k / ${n(turns)}); }
fn @side(top: vec3f, eye: vec3f) -> vec3f { return normalize(cross(@DOWN, vec3f(top.x - eye.x + .001, 0.0, top.z - eye.z))); }
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let to = @side(v.origin, v.eye);
  let c = dot(to, v.nrm);
  let across = dot(v.pos - v.origin, v.nrm);
  let far = length(v.origin.xz - v.eye.xz) > ${n(30 * wide)};
  if (@which(to) != @which(v.nrm) || far || ${elsewhere('v.eye')}) { return v.nrm * (v.extra.x - across); }
  return (to * sign(c) - v.nrm) * across;
}
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let eye = p.pos + p.view * p.dist;
  let to = @side(p.origin, eye);
  let c = dot(to, p.nrm) * select(-1.0, 1.0, p.front);   // (the engine turns the normal of a back face)
  // (the painted look, which the cook sees from 400 m: no card shines there, and one colour all over is nothing to cut its long strips for)
  if (p.dist > 300.0) { return Surface(vec3f(0.0), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }
  // (a strip that is closed still covers a pixel here and there)
  if (@which(to) != @which(p.nrm) || ${elsewhere('eye')}) { return Surface(vec3f(0.0), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }
  let x = p.uv.x * sign(c) / (2.0 * p.extra.y) + .5;
  let y = clamp(p.uv.y / p.extra.z, 0.0, 1.0);
  let off = length(p.origin.xz - eye.xz) * ${n(1 / wide)};
  var a = (1.0 - smoothstep(20.0, 30.0, off)) * smoothstep(${deep ? '7.0, 14.0' : '2.5, 7.0'}, off)${deep ? ' * 1.5' : ''};
${deep ? '  a *= 1.0 - smoothstep(.55, .85, abs(dot(p.view, @DOWN)));   // from below, along its own length, a card is a wedge and no beam\n' : ''}  // each card carries two or three beams, which drift slowly
  let beams = ws_tex(m, $noise, vec2f(x * .11 + p.extra.w, p.time * .006 + p.extra.w * .37), vec2f(0.0), vec2f(0.0)).r;
  a *= smoothstep(${deep ? '.42, .62' : '.5, .58'}, beams) * smoothstep(0.0, .12, x) * smoothstep(1.0, .88, x) * smoothstep(0.0, .06, y) * ${deep ? '(1.0 - y)' : 'pow(1.0 - y, 1.4)'};
  return Surface(${deep ? `mix(vec3f(.75, 1.0, .95), @mood(m, p, ${MOOD.sun}.0).rgb * 1.3, .85) * (a * .44)` : `${v3([.75, 1, .95].map((v, k) => v * .5 + DAY.sun[k] * .5))} * (a * .34)`}, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
  });
};

/** One card with its top in the middle: half its width, its length, and which of the room's noise it shows. */
function card(kind: Kind, half: number, long: number, seed: number): BufferGeometry {
  const { d, turns } = WAY[kind], [e1, e2] = flat(d), strips = Math.ceil(half * 2 / STRIP), step = half * 2 / strips;
  const at: number[] = [], nrm: number[] = [], uv: number[] = [], extra: number[] = [], index: number[] = [];
  for (let k = 0; k < turns; k++) {
    const a = k * Math.PI / turns, s = e1.clone().multiplyScalar(Math.cos(a)).addScaledVector(e2, Math.sin(a));
    for (let i = 0; i < strips; i++) {
      const from = -half + i * step, first = at.length / 3;
      for (const [x, y] of [[from, 0], [from + step, 0], [from + step, long], [from, long]]) { at.push(...s.clone().multiplyScalar(x).addScaledVector(d, y).toArray()); nrm.push(...s.toArray()); uv.push(x, y); extra.push(from + step / 2, half, long, seed); }
      index.push(first, first + 2, first + 1, first, first + 3, first + 2);
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(at, 3)); g.setAttribute('normal', new Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  ['aMiddle', 'aHalf', 'aLength', 'aSeed'].forEach((name, k) => g.setAttribute(name, new Float32BufferAttribute(extra.filter((_, i) => i % 4 === k), 1)));
  g.setIndex(index); return g;
}

/** The room's eighteen cards, each at all of its places inside the zone, in the sea as far as our beach has water. `bed` is the sea's bed: no card
 *  stands where there is hardly water. The room's lattice begins half a tile before the zone's middle. */
export function shafts(w: { sea: Space; deep: Space }, bed: (x: number, z: number) => number, make: Maker): void {
  let s = 4321; const next = (): number => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  const cards = Array.from({ length: 18 }, () => [next() * 64 - 32, next() * 64 - 32, next(), next()]);
  for (const kind of ['sea', 'deep'] as const) {
    const { wide, top } = WAY[kind], deep = kind === 'deep', across = 64 * wide, most = deep ? 250 : 262, material = make(look(kind), {}, { alpha: 'add', fog: false, side: 'double', ownLight: true });
    // (`ownLight`: a beam takes no light, so nothing is to be cut for it. Six of the cards had come out of the cook with up to 20,325 triangles:
    // 527 pages in the Deep, a twelfth of what a phone has)
    // (`rounder`: near its middle a card's directions lie decimetres apart, and a coarser shape makes one of several. In the Deep the cards were gone from 100 m on)
    cards.forEach(([cx, cz, a, b], i) => {
      const places: Matrix4[] = [], first = -Math.ceil(300 / across + .5) * across;
      for (let x = cx * wide + first; x < most; x += across) for (let z = cz * wide + first; z < most; z += across) if (x > -most && z > -most && (deep || bed(x, z) < SEA - 1.5)) places.push(new Matrix4().makeTranslation(x, top, z));
      if (!places.length) return;
      const all = new InstancedMesh(card(kind, (2 + 3 * a) * (deep ? 4.5 : 1), (8 + 9 * b) * (deep ? 9.5 : 1), a * 7 + b * 3), material, places.length); all.name = `shaft of light, ${kind} ${i + 1}`;
      places.forEach((m, k) => all.setMatrixAt(k, m)); solid(all, false); throwsShade(all, false); (deep ? w.deep : w.sea).add(far(all, 'none', { ...(deep ? { gone: 290, thin: 225 } : { gone: 100, thin: 78 }), rounder: 8 }));
    });
  }
}
