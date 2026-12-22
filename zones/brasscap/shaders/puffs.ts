// Fire, embers and smoke (the room: game/vfx.ts, which throws particles). Here a puff is handed on along a row of small
// squares: square `n` always shows the puff that was thrown n steps ago, so no square ever moves far, and a puff keeps its
// own numbers from birth to end. Speeds, lives, sizes, colours and how often they are thrown are the room's.
import { shader } from './common.ts';

/** By kind: seconds between two throws, how many each time, the shortest and the longest life. */
export const THROWS = { flame: { kind: 0, every: .05, many: 2, life: [.35, .7] }, ember: { kind: 1, every: .1, many: 1, life: [.8, 1.8] }, smoke: { kind: 2, every: .143, many: 1, life: [1.6, 3] }, plume: { kind: 3, every: .0859, many: 2, life: [2.4, 4.2] } } as const;
/** How far up a puff of an age is, and how far behind: where its square is built, so that the shader moves it little. */
export function middle(kind: number, t: number): [number, number] {
  const slow = (d: number): number => (1 - Math.exp(-d * t)) / d;
  return kind === 0 ? [1.9 * slow(.6), 0] : kind === 1 ? [2.4 * t + .6 * t * t, 0] : kind === 2 ? [.9 + 1.4 * slow(.3), 0] : [1.1 * slow(.9) + 1.2 * (t - slow(.9)) / .9, 12.8 * t];
}
const pick = (key: 'every' | 0 | 1): string => { const v = Object.values(THROWS).map((k) => (key === 'every' ? k.every : k.life[key])); return `select(select(select(${v[3]}, ${v[2].toFixed(4)}, q.x < 2.5), ${v[1].toFixed(4)}, q.x < 1.5), ${v[0].toFixed(4)}, q.x < .5)`; };

// aPuff: its kind, its step in the row, which of those thrown together. The normal is the way it is left behind by what
// moves, and 0 long for a fire.
const HELP = /* wgsl */ `
fn @hash(a: f32, b: f32) -> vec4f { return fract(sin(vec4f(a * 12.9898 + b * 78.233, a * 39.346 + b * 11.135, a * 73.156 + b * 52.235, a * 27.17 + b * 91.7)) * 43758.5453); }
// Its age in seconds, how much of its life is gone, and its own number.
fn @age(q: vec4f, seed: f32, time: f32) -> vec3f {
  let every = ${pick('every')};
  let u = time / every + seed * 50.0;
  let own = floor(u) - q.y;
  let id = own - floor(own / 512.0) * 512.0 + q.z * 600.0 + q.x * 1300.0 + seed * 97.0;
  let t = (q.y + fract(u)) * every;
  return vec3f(t, t / mix(${pick(0)}, ${pick(1)}, @hash(id, 9.1).x), id);
}`;
const MOVE = (name: string): string => /* wgsl */ `
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let q = v.extra;
  let a = @age(q, v.seed, v.time);
  let t = a.x;
  let h = @hash(a.z, 1.7);
  let g = @hash(a.z, 5.3);
  let out = normalize(h.xyz - .5 + 1e-4);
  var at = vec3f(g.x - .5, (g.y - .5) * .5, g.z - .5) * .36;
  var size = mix(.28, .5, h.w) * mix(1.0, .25, a.y);
  if (q.x < .5) { at += (out * mix(.2, .7, g.w) + vec3f(0.0, 1.9, 0.0)) * ((1.0 - exp(-.6 * t)) / .6); }
  else if (q.x < 1.5) { at += (out * mix(.3, 1.2, g.w) + vec3f(0.0, 2.4, 0.0)) * t + vec3f(0.0, .6 * t * t, 0.0); size = mix(.03, .05, h.w); }
  else if (q.x < 2.5) { at += vec3f(0.0, .9, 0.0) + (out * mix(.1, .4, g.w) + vec3f(0.0, 1.4, 0.0)) * ((1.0 - exp(-.3 * t)) / .3); size = mix(.35, .5, h.w) * mix(1.0, 3.4, a.y); }
  // (the room lets these grow to 4 m; the engine lets a point move 2 m, which stops them at 2.4)
  else { let k = (1.0 - exp(-.9 * t)) / .9; at = at * .4 + vec3f(out.x * .11, mix(.9, 1.3, g.w), out.z * .11) * k + vec3f(0.0, 1.2 * (t - k) / .9, 0.0) + v.nrm * (12.8 * t); size = min(mix(.6, .95, h.w) * mix(1.0, 4.2, a.y), 2.4); }
  if (a.y > 1.0) { size = 0.0; }
  let to = normalize(v.eye - v.origin - at);
  let side = normalize(vec3f(to.z, 0.0, -to.x) + vec3f(1e-5, 0.0, 0.0));
  return v.origin + at + (side * v.uv.x + cross(to, side) * v.uv.y) * (size * .5) - v.pos;
}`;
const DOT = /* wgsl */ `
  let u = min(@age(p.extra, p.seed, p.time).y, 1.0);
  let soft = 1.0 - smoothstep(.55, 1.0, dot(p.uv, p.uv));`;

/** Flames and embers: light on top of whatever is behind. */
export const fire = shader({
  name: 'fire', extra: ['aPuff'], maxOffset: 2,
  code: HELP + MOVE('fire') + /* wgsl */ `
fn surface_fire(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {${DOT}
  return Surface(select(vec3f(7.0, 2.6, .5), vec3f(8.0, 3.4, .8), p.extra.x > .5), soft * (1.0 - u * u), p.view, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
/** Smoke over a fire, and what the locomotive leaves hanging behind it. */
export const smoke = shader({
  name: 'smoke', extra: ['aPuff'], maxOffset: 2,
  code: HELP + MOVE('smoke') + /* wgsl */ `
fn surface_smoke(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {${DOT}
  let plume = p.extra.x > 2.5;
  let c = select(vec3f(.26, .22, .22) * .9, vec3f(.207, .185, .2035) * .88, plume);
  let fade = min(1.0, u * 8.0) * (1.0 - u) * (1.0 - u) * 1.6;
  return Surface(c, soft * min(1.0, fade) * select(.2, .55, plume), p.view, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
