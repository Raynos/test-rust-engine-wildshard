// What glimmers under water: the strings of lights and the lantern jellies in the Trench, the ribbons and bubbles of the rivers in the sea, and the
// bubbles of the risers. (The room: render/deep/trenchDive.ts, seaLife.ts, currentFx.ts, vfx.ts.)
import { CROWNS, KINGS, SHAFT } from '../src/room/render/deep/descent.ts';
import { n, raw, shader } from './common.ts';

/** One light of a string. Those below the diver wake in a wave, each at its own moment, so the dark ahead is always filling; the others sleep. */
export const bead = raw({
  name: 'bead', maxOffset: 1.2, code: /* wgsl */ `
fn @on(o: vec3f, eye: vec3f) -> f32 {
  let ph = o.y * 1.7 + o.x;
  return smoothstep(-46.0, -30.0, o.y - eye.y + 4.0 * sin(ph * 5.0)) * (1.0 - smoothstep(16.0, 34.0, o.y - eye.y));
}
fn move_bead(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let o = v.origin;
  return (v.pos - o) * (.75 * @on(o, v.eye) - .45) + vec3f(sin(v.time * .5 + o.y * .13), 0.0, cos(v.time * .43 + o.y * .11)) * .5;
}
fn surface_bead(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let o = p.origin;
  let k = .16 + @on(o, p.pos + p.view * p.dist) * (.9 + .22 * sin(p.time * 1.7 + o.y * 1.7 + o.x));
  return Surface(p.col.rgb * (k * 1.7 * exp(-p.dist * .011)), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** A lantern jelly beats, and drifts in a small round. (In the room its round is up to 5.5 m wide; a shader may move a point by 2 m.) */
export const jelly = shader({
  name: 'jelly', place: 'sea', uses: ['glow', 'heart'], textures: ['noise'], maxOffset: 1.9, params: { rim: .9 },
  code: /* wgsl */ `
fn move_jelly(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let ph = v.seed * 6.283;
  let a = v.time * (.2 + .4 * fract(v.seed * 7.3)) + ph;
  let beat = sin(v.time * 1.6 + ph * 3.0);
  let to = vec3f(cos(a), 0.0, sin(a)) * 1.1 + vec3f(0.0, sin(v.time * .35 + ph) * .9 + max(beat, 0.0) * .25, 0.0) + (v.pos - v.origin) * vec3f(.1, -.14, .1) * beat;
  return to * min(1.0, 1.88 / max(length(to), .001));
}
fn surface_jelly(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let nn = normalize(p.nrm * select(-1.0, 1.0, p.front));
  let c = p.col.rgb;
  let h = @heart(m, c, nn, p);
  return @end(@veil(@cel(min(c, vec3f(1.0)), nn, p, m, .03, 0.0, $rim) * (1.0 - h.a), mix(@glow(c, p), h.rgb, h.a), p, z), 1.0, nn);
}`,
});

/** Metres of one dash of flow, and of one bubble to the next on its thread. */
const DASH = 13;
export const BUBBLES_APART = 9;
/**
 * A long pale ribbon that runs along a river at its speed and always turns its flat side to the eye. `nrm` is the way of the river, `uv` the side
 * (-1 or 1) and the metres along it. Extra: half its width, its chance from 0 to 1 (2 more on a thread of bubbles), how long the river is, metres a second.
 * Two in three stand aside where there is something to look at behind them: the drowned kings and the crowns of stone.
 */
export const ribbon = raw({
  name: 'ribbon', extra: ['aHalf', 'aChance', 'aLength', 'aSpeed'], maxOffset: 1, code: /* wgsl */ `
fn @flat(d: vec3f) -> vec3f { return normalize(cross(d, select(vec3f(0.0, 1.0, 0.0), vec3f(1.0, 0.0, 0.0), abs(d.y) > .7))); }
fn move_ribbon(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let d = normalize(v.nrm);
  let laid = @flat(d) * v.uv.x * v.extra.x;
  let to = v.eye - v.pos + laid;
  let s = cross(d, to);
  let l = length(s);
  // (one by the eye is no wider in the picture than one across the river: it would be a white plank)
  return select(laid, s / max(l, .0001) * v.uv.x * min(v.extra.x, length(to) * .011), l > .0001) - laid;
}
fn @king(ball: vec4f, eye: vec3f, d: vec3f, far: f32) -> f32 {
  let b = ball.xyz - eye;
  let t = dot(b, d);
  return step(far, t) * (1.0 - smoothstep(ball.w, ball.w * 1.35, length(b - d * t)));
}
fn @crowns(eye: vec3f, d: vec3f, far: f32) -> f32 {
  let o = eye.xz - vec2f(${n(SHAFT.x)}, ${n(SHAFT.z)});
  let a = dot(d.xz, d.xz);
  let b = dot(o, d.xz);
  let q = b * b - a * (dot(o, o) - ${n(15.6 ** 2)});
  if (q <= 0.0 || a <= .0001) { return 0.0; }
  let t = (sqrt(q) - b) / a;
  let y = eye.y + d.y * t;
  let near = ${CROWNS.map(([y]) => `abs(y - ${n(y)})`).reduce((a, b) => `min(${a}, ${b})`)};
  return step(far, t) * (1.0 - smoothstep(2.4, 4.2, near));
}
fn surface_ribbon(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let half = p.extra.x;
  let bubbles = p.extra.y > 1.5;
  let chance = p.extra.y - select(0.0, 2.0, bubbles);
  var ends = smoothstep(0.0, 6.0, p.uv.y) * smoothstep(0.0, 9.0, p.extra.z - p.uv.y) * smoothstep(1.6, 6.0, p.dist) * (1.0 - smoothstep(33.0, 60.0, p.dist));
  if (bubbles) {
    // a ring with one bright spot, of its own size
    let at = (p.uv.y - p.time * p.extra.w * .8) / ${n(BUBBLES_APART)} + chance * 5.7;
    let r = .55 + .45 * fract(sin(floor(at) * 12.99 + chance * 78.2) * 437.58);
    let q = vec2f(p.uv.x * min(half, p.dist * .011), (fract(at) - .5) * ${n(BUBBLES_APART)}) / (half * r);
    let e = clamp(p.dist * .0012 / (half * r), .03, .5);
    let a = (1.0 - smoothstep(.1, .1 + e, abs(length(q) - .82))) * .75 + 1.0 - smoothstep(.16, .16 + e, length(q - vec2f(-.35, .35)));
    return Surface(vec3f(.687, .965, 1.0), min(a, 1.0) * ends * .1 / (.1 + e * .5), p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
  }
  if (p.pos.y < -30.0) {
    let d = -p.view;
    let eye = p.pos - d * p.dist;
    let k = max(@crowns(eye, d, p.dist), ${KINGS.map(([b, y]) => `@king(vec4f(${n(SHAFT.x + Math.sin(b) * 20.2)}, ${n(y + 8)}, ${n(SHAFT.z + Math.cos(b) * 20.2)}, 9.5), eye, d, p.dist)`).reduce((a, b) => `max(${a}, ${b})`)});
    ends *= 1.0 - k * select(.35, 1.0, chance > .34);
  }
  // a dash: a long tail and a shorter head, both drawn out to a point, and soft from the middle out
  let u = fract((p.uv.y - p.time * p.extra.w * (.85 + chance * .3)) / ${n(DASH)} + chance * 7.3);
  let body = smoothstep(0.0, .62, u) * (1.0 - smoothstep(.62, 1.0, u));
  let soft_ = 1.0 - smoothstep(0.0, 1.0, abs(p.uv.x) / max(.12 + .88 * body, .01));
  let soft = soft_ * soft_;
  return Surface(mix(vec3f(.1, .5, .66), vec3f(.6, .92, .98), soft), body * soft * ends * .42, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** A bubble of a riser: it climbs, shrinks and is gone, and begins again. `uv` is its corner, and it lies flat at the middle of its way. Extra: its size, seconds it lives, where in its life it begins, metres it climbs. */
export const bubble = raw({
  name: 'bubble', extra: ['aSize', 'aLife', 'aBegin', 'aClimb'], maxOffset: 1.6, code: /* wgsl */ `
fn @age(e: vec4f, t: f32) -> f32 { return fract(t / e.y + e.z); }
fn move_bubble(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let laid = vec3f(v.uv.x, 0.0, v.uv.y) * v.extra.x;
  let k = @age(v.extra, v.time);
  let to = normalize(v.eye - v.pos + laid + vec3f(.0001, 0.0, 0.0));
  let side = normalize(vec3f(to.z, 0.0, -to.x) + vec3f(.0001, 0.0, 0.0));
  let size = mix(v.extra.x, .02, k);
  return (side * v.uv.x + cross(to, side) * v.uv.y) * size + vec3f(0.0, (k - .5) * v.extra.w, 0.0) - laid;
}
fn surface_bubble(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let k = @age(p.extra, p.time);
  let e = clamp(p.dist * .0012 / mix(p.extra.x, .02, k), .03, .5);
  let a = (1.0 - smoothstep(.1, .1 + e, abs(length(p.uv) - .82))) * .75 + 1.0 - smoothstep(.16, .16 + e, length(p.uv - vec2f(-.35, .35)));
  return Surface(vec3f(.624, .956, 1.0), min(a, 1.0) * (1.0 - smoothstep(.55, 1.0, k)) * .1 / (.1 + e * .5), p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
