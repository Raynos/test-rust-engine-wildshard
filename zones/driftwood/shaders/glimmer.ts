// What glimmers under water: the strings of lights and the lantern jellies in the Trench, the ribbons and bubbles of the rivers in the sea, and the
// bubbles of the risers. (The room: render/deep/trenchDive.ts, seaLife.ts, currentFx.ts, vfx.ts.)
import { CROWNS, KINGS, SHAFT } from '../src/room/render/deep/descent.ts';
import { n, raw } from './common.ts';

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
  // (the paint of Low: the cook asks from 400 m, where every light sleeps, and they hung there as black balls)
  if (p.dist > 300.0) { return Surface(p.col.rgb * .8, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }
  let k = .16 + @on(o, p.pos + p.view * p.dist) * (.9 + .22 * sin(p.time * 1.7 + o.y * 1.7 + o.x));
  return Surface(p.col.rgb * (k * 1.7 * exp(-p.dist * .011)), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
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

/** Metres that a card of spray is laid out by before the shader turns it to the eye: a puff's and a drop's. */
export const SPRAY_LAID = [.5, .1] as const;
/**
 * Thrown water at a fall's foot: puffs, drawn as clouds with a lit cap, and white drops (the room: vfx.ts, puff and drop). A card lies at the middle
 * of its flight, a puff in two cards, one for each half of its life. `nrm` is the way it is thrown. Extra: metres a second, seconds it lives, where in
 * its life it begins, and its chance from 0 to 1 (2 more for a puff's second half, 4 more for a drop).
 */
export const spray = raw({
  name: 'spray', extra: ['aSpeed', 'aLife', 'aBegin', 'aChance'], maxOffset: 2, code: /* wgsl */ `
fn @flown(way: vec3f, t: f32, drop: bool) -> vec3f {
  let drag = select(1.6, .4, drop);
  return way * ((1.0 - exp(-drag * t)) / drag) - vec3f(0.0, select(.25, 7.0, drop) * t * t, 0.0);
}
fn @size(k: f32, dist: f32, drop: bool) -> f32 {
  let o = 1.0 - k;
  let s = select(mix(.22, .85, 1.0 - o * o) * (.4 + .6 * smoothstep(0.0, .16, k)) * 1.12, mix(.16, .04, k), drop) * smoothstep(.5, 2.8, dist);
  // (none is wider in the picture than a sixth of it, however near the eye)
  return max(min(s, dist * select(.098, .017, drop)), .001);
}
fn move_spray(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let e = v.extra;
  let drop = e.w > 3.5;
  let late = !drop && e.w > 1.5;
  let k = fract(v.time / e.y + e.z);
  let way = normalize(v.nrm) * e.x;
  let laid = vec3f(v.uv.x, 0.0, v.uv.y) * select(${n(SPRAY_LAID[0])}, ${n(SPRAY_LAID[1])}, drop);
  let from_ = v.pos - laid - @flown(way, e.y * select(select(.25, .75, late), .5, drop), drop);
  let at = from_ + @flown(way, e.y * k, drop);
  let to = normalize(v.eye - at + vec3f(.0001, 0.0, 0.0));
  let right = normalize(vec3f(to.z, 0.0, -to.x) + vec3f(.0001, 0.0, 0.0));
  let up = cross(to, right);
  var q = vec2f(v.uv.x, v.uv.y * (.8 + .2 * fract(e.w)));
  if (drop) {
    let fall = way * exp(-.4 * e.y * k) - vec3f(0.0, 14.0 * e.y * k, 0.0);
    let s = vec2f(dot(fall, right), dot(fall, up));
    let d = normalize(s + .0001);
    q = d * v.uv.x * (1.0 + length(s) * .22) + vec2f(-d.y, d.x) * v.uv.y * .62;
  }
  let shown = select(select(0.0, 1.0, late == (k > .5)), 1.0, drop);
  q *= @size(k, distance(v.eye, at), drop) * shown;
  let go = select(vec3f(0.0) - laid, at - v.pos + right * q.x + up * q.y, shown > .5);
  return go * min(1.0, 1.95 / max(length(go), .001));
}
fn @edge(q: vec2f, s: f32) -> f32 {
  var d = length(q) - .52;
  for (var i = 0u; i < 6u; i++) {
    let f = f32(i);
    let a = (f + .35 * fract(sin(f * 91.7 + s * 47.3) * 437.5)) * 1.0472 + s * 6.283;
    let r = .26 + .17 * fract(sin((f + 9.0) * 91.7 + s * 47.3) * 437.5);
    d = min(d, length(q - vec2f(cos(a), sin(a)) * (.93 - r)) - r);
  }
  return d;
}
fn surface_spray(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let e = p.extra;
  let drop = e.w > 3.5;
  let k = fract(p.time / e.y + e.z);
  let w = clamp(p.dist * .0012 / @size(k, p.dist, drop), .004, .5);
  if (drop) {
    let wide = .62 * sqrt(max(0.0, 1.0 - p.uv.x * p.uv.x)) * smoothstep(-1.15, .55, p.uv.x);
    return Surface(mix(vec3f(.66, .87, .95), vec3f(1.0), step(-.12, p.uv.y)), (1.0 - smoothstep(wide - max(.12, w), wide, abs(p.uv.y))) * (1.0 - smoothstep(.55, 1.0, k)), p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
  }
  // a lit cap and a violet foot; the foot goes first, and the cap is left as a crescent
  let s = fract(e.w);
  let hole = smoothstep(.28, 1.0, k) * 1.95 - length((p.uv - vec2f(.42 * (s - .5), -.78)) * vec2f(.9, 1.0) + .09 * vec2f(sin(p.uv.y * 9.0 + s * 20.0), sin(p.uv.x * 9.0 + s * 30.0)));
  let lit = 1.0 - smoothstep(-w, w, @edge(p.uv - vec2f(-.13, .3), s));
  return Surface(mix(vec3f(.365, .584, .87), vec3f(.542, .856, 1.04), lit), 1.0 - smoothstep(-w, w, max(@edge(p.uv, s), hole)), p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
