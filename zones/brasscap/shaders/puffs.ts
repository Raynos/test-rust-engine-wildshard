// Fire, embers and smoke (the room: game/vfx.ts, which throws particles). Here every puff is a small square that lives,
// dies and starts again by the clock, so nothing has to be thrown: speeds, lives, sizes and colours are the room's.
import { shader } from './common.ts';

/** What each kind of puff does: metres a second up, drag, lift, narrowest and widest at birth, growth, sideways spread. */
export const KINDS = { flame: 0, ember: 1, smoke: 2, plume: 3 } as const;

// aPuff: how long it lives, where in its life it starts, its kind, and a number of its own. The normal is the way the
// puff is left behind, for what comes off something that moves; it is 0 long for a fire.
const HELP = /* wgsl */ `
fn @hash(a: f32, b: f32) -> vec4f { return fract(sin(vec4f(a * 12.9898 + b * 78.233, a * 39.346 + b * 11.135, a * 73.156 + b * 52.235, a * 27.17 + b * 91.7)) * 43758.5453); }
fn @age(q: vec4f, seed: f32, time: f32) -> vec2f { let u = time / q.x + q.y + seed * 7.0; return vec2f(fract(u), floor(u) - floor(u / 512.0) * 512.0); }`;
const MOVE = (name: string): string => /* wgsl */ `
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let q = v.extra;
  let age = @age(q, v.seed, v.time);
  let h = @hash(age.y + v.seed * 31.0, q.w);
  let g = @hash(age.y * 1.7 + 3.1, q.w + v.seed * 17.0);
  let t = age.x * q.x;
  let out = normalize(h.xyz - .5 + 1e-4);
  let kind = q.z;
  var at = vec3f(g.x - .5, (g.y - .5) * .5, g.z - .5) * .36;
  var size = mix(.28, .5, h.w) * mix(1.0, .25, age.x);
  if (kind < .5) { at += (out * mix(.2, .7, g.w) + vec3f(0.0, 1.9, 0.0)) * ((1.0 - exp(-.6 * t)) / .6); }
  else if (kind < 1.5) { at += (out * mix(.3, 1.2, g.w) + vec3f(0.0, 2.4, 0.0)) * t + vec3f(0.0, .6 * t * t, 0.0); size = mix(.03, .05, h.w); }
  else if (kind < 2.5) { at += vec3f(0.0, .9, 0.0) + (out * mix(.1, .4, g.w) + vec3f(0.0, 1.4, 0.0)) * ((1.0 - exp(-.3 * t)) / .3); size = mix(.35, .5, h.w) * mix(1.0, 3.4, age.x); }
  else { let k = (1.0 - exp(-.9 * t)) / .9; at = at * .4 + vec3f(out.x * .11, mix(.9, 1.3, g.w), out.z * .11) * k + vec3f(0.0, 1.2 * (t - k) / .9, 0.0) + v.nrm * (12.8 * t); size = mix(.6, .95, h.w) * mix(1.0, 4.2, age.x); }
  let foot = v.pos + at;
  let to = normalize(v.eye - foot);
  let side = normalize(vec3f(to.z, 0.0, -to.x) + vec3f(1e-5, 0.0, 0.0));
  return at + (side * v.uv.x + cross(to, side) * v.uv.y) * (size * .5);
}`;
const DOT = /* wgsl */ `
  let d = dot(p.uv, p.uv);
  let u = @age(p.extra, p.seed, p.time).x;
  let soft = 1.0 - smoothstep(.55, 1.0, d);`;

/** Flames and embers: light on top of whatever is behind. */
export const fire = shader({
  name: 'fire', extra: ['aPuff'], maxOffset: 7,
  code: HELP + MOVE('fire') + /* wgsl */ `
fn surface_fire(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {${DOT}
  let c = select(vec3f(7.0, 2.6, .5), vec3f(8.0, 3.4, .8), p.extra.z > .5);
  return Surface(c, soft * (1.0 - u * u), p.view, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
/** Smoke over a fire, and what the locomotive leaves hanging behind it. */
export const smoke = shader({
  name: 'smoke', extra: ['aPuff'], maxOffset: 62,
  code: HELP + MOVE('smoke') + /* wgsl */ `
fn surface_smoke(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {${DOT}
  let plume = p.extra.z > 2.5;
  let k = mix(.8, 1.0, fract(p.extra.w * 7.7));
  let c = select(vec3f(.26, .22, .22), vec3f(.207, .185, .2035), plume) * k;
  let fade = min(1.0, u * 8.0) * (1.0 - u) * (1.0 - u) * 1.6;
  return Surface(c, soft * min(1.0, fade * select(.2, .55, plume)), p.view, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
