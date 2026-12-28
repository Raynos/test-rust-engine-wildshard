// What people built, what grows, the painted signs and the river (the room: base/mat.ts `litNode`, base/ports.ts `river`).
import { LAMP_STEPS, SHADE_STEPS, SKY_STEPS, STONE_STEP, TURNED, UPRIGHT, WAY } from '../src/grain.ts';
import { HUES } from '../src/hues.ts';
import { rgb, shader, SKY, v3, type Piece } from './common.ts';

const n = (v: number): string => v.toFixed(4);
const SUN = v3(SKY.towards), RAW = v3(SKY.raw), DOME = v3(SKY.sky), GROUND = v3(SKY.ground);
const fill0 = SKY.sky.map((v, i) => v * .55 + SKY.ground[i] * .6), grey = fill0[0] * .2126 + fill0[1] * .7152 + fill0[2] * .0722, FILL = v3(fill0.map((v) => (v + grey) / 2 * 1.7));

/** Pale paint is drawn in, no face is one flat tone, and the low sun runs along the edges. */
const PAINT = /* wgsl */ `
fn @c(m: MaterialRow, q: vec2f, g: f32) -> vec4f { return ws_tex(m, $cloud, q, vec2f(g, 0.0), vec2f(0.0, g)); }
fn @pale(c: vec3f) -> vec3f { let a = clamp(c, vec3f(0.0), vec3f(1.0)); return a / (max(dot(a, vec3f(.2126, .7152, .0722)) - .3, 0.0) * 2.0 + 1.0); }
fn @mottle(m: MaterialRow, p: vec3f, g: f32, much: f32) -> f32 {
  return 1.0 + ((@c(m, vec2f(p.x + p.z * .37, p.y + p.z * .61) / 2.3, g * .5).r - .55) * .3 + (@c(m, vec2f(p.z + p.x * .43, p.y - p.x * .29) / .47, g * 2.3).b - .5) * .2) * much;
}
fn @rim(p: PixelIn, sky: f32, much: f32) -> vec3f {
  let e = 1.0 - max(dot(p.nrm, p.view), 0.0);
  let t = max(dot(-p.view, ${SUN}), 0.0);
  return (${RAW} * ((t * t * .5 + .06) * .6) + ${DOME} * .25) * (e * e * e * much * sky);
}`;
/** Timber grain and masonry cracks. \`uv\` is metres on the face: along and across the piece for timber, plainly laid for the rest. */
const BUILT = /* wgsl */ `
fn @plank(m: MaterialRow, uv: vec2f, dx: vec2f, dy: vec2f, thin: f32) -> f32 {
  let streak = ws_tex(m, $cloud, uv * vec2f(.23, 6.1), dx * vec2f(.23, 6.1), dy * vec2f(.23, 6.1)).r - .5;
  let f = fract(ws_tex(m, $cloud, uv * vec2f(.1, 3.3) + vec2f(.37, .21), dx * vec2f(.1, 3.3), dy * vec2f(.1, 3.3)).b * 6.0);
  // (a line is 3 mm wide: the room blends many frames, and here a line much thinner than a pixel becomes its average)
  let line = mix(1.0 - smoothstep(.04, .13, min(f, 1.0 - f)), .17, smoothstep(.0012, .006, thin));
  return (1.0 + streak * .62) * (1.0 - line * .32);
}
fn @built(m: MaterialRow, uv: vec2f, dx: vec2f, dy: vec2f, kind: f32, dull: f32, upright: f32, g: f32, n: vec3f) -> f32 {
  if (kind > .01) {
    // Only boards that lie square to the map's axes show their grain in the room. It asks each pixel anew which way a face looks, a quarter of a kilometre from where it
    // counts from, and on the least slope its sums throw the grain up to half a metre aside, another way in each pixel: lapped boards, troughs, barrels and
    // turned posts are plain there, and what its frames blend them to is this.
    let a = abs(n);
    if (a.x + a.y + a.z - max(a.x, max(a.y, a.z)) > .002) { return mix(1.0, .971, min(kind, 1.0) * dull); }
    // The grain runs 30 to one, and the room looks 8 times across it in each pixel. One look as broad as the pixel takes in a yard of the plank's length:
    // from three metres off that left broad, blurred bands. Two looks, each a quarter as broad, are a third to a half as far off the room's grain, and flicker no more than it.
    let foot = length(vec2f(dx.y, dy.y));
    let across = vec2f(1.0, .25);
    let aside = vec2f(0.0, foot * .25);
    let grain = (@plank(m, uv - aside, dx * across, dy * across, foot * .25) + @plank(m, uv + aside, dx * across, dy * across, foot * .25)) * .5;
    return mix(1.0, grain, min(kind, 1.0) * dull);
  }
  let runs = (@c(m, uv * vec2f(.8, .06), g * .4).b - .5) * upright;
  if (kind > -.01) { return 1.0 + runs * dull; }
  let D = ws_tex(m, $detail, uv / 14.0, vec2f(g / 14.0, 0.0), vec2f(0.0, g / 14.0));
  let where_ = smoothstep(.54, .66, @c(m, uv / 7.3 + .63, g * .14).r);
  return mix(1.0 + runs * dull, (1.0 - D.r * where_ * .3) * (1.0 + (D.g - .5) * .22 * (where_ * .8 + .2)) * (1.0 + runs * .6), min(-kind, 1.0));
}`;
const LAMP = `vec3f(1.0, .4, .1)`;
/** The colours of the lamps' light on what stands once (src/hues.ts). */
const HUE = `
fn @hue(k: u32) -> vec3f { let all = array<vec3f, ${HUES.length}>(${HUES.map((h) => v3(h)).join(', ')}); return all[min(k, ${HUES.length - 1}u)]; }`;
/** The grain of what stands once, laid from where a point is (src/grain.ts): the file then needs no place on a face, and the faces round a corner share it. */
const LAID = /* wgsl */ `
fn @along(q: vec2f) -> vec3f {
  let turned = q.x > ${n(TURNED / 2)};
  let a = vec2f(select(q.x, q.x - ${n(TURNED)}, turned), q.y) / ${n(WAY)};
  let s = dot(a, a);
  return vec3f(2.0 * a.x, 1.0 - s, 2.0 * a.y) * (select(1.0, -1.0, turned) / (1.0 + s));
}
fn @across(x: vec3f, n: vec3f, a: vec3f) -> vec3f {
  let b = cross(x, a);
  let p = dot(n, a);
  let q = dot(n, b);
  return select(a * -sign(q), b * sign(p), abs(p) > abs(q));
}`;

const thing = (name: string, uses: Piece[], extra: string[], air: string, laid: string, more = '', drawn = false) => shader({
  name, uses: ['clouds', 'ambient', 'sun', 'end', ...uses], textures: ['cloud', 'detail'], extra, params: drawn ? { drawn: 0 } : {},
  code: PAINT + BUILT + more + /* wgsl */ `
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
${air}
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let gloss = clamp(p.col.a, 0.0, 1.0);
  let dull = 1.0 - smoothstep(.12, .4, gloss);
${laid}
  let alb = ${drawn ? 'select(@pale(p.col.rgb * end), max(p.col.rgb, vec3f(0.0)), $drawn > .5)' : '@pale(p.col.rgb * end)'} * (@mottle(m, at, g, 1.4) * @built(m, uv, dx, dy, kind, dull, select(.2, 0.0, abs(p.nrm.y) > .7), g, p.nrm));
  let n = p.nrm;
  let light = @ambient(n, sky, 1.0) + @sun(n, p.sun, shade, sky, @clouds(p, m)) + lamp${air.includes('@air(') ? ' + @thrown(p, m, p.pos, n) * mix(.55, 1.0, smoothstep(.3, .9, n.y))' : ''};
  // (and a painted board gives a little of the sky back whatever its paint)
  return @end(alb * light + vec3f(.0048, .0136, .0168) * (sky * (1.0 - smoothstep(.3, .9, n.y))) + max(p.col.rgb - 1.0, vec3f(0.0)) * ${drawn ? 'select(5.0, 0.0, $drawn > .5)' : '5.0'} + @rim(p, sky, .25), 1.0, n, p, z);
}`,
});
/** Everything that stands once. Extra, in whole steps (src/grain.ts `whole`): what it is made of and how its other numbers are kept, sky seen, shade of a far cliff, how strong the lamps' light is. */
export const built = thing('built', [], ['aKind', 'aSky', 'aShade', 'aLamp'], `
  let at = p.pos + 250.0;
  let told = u32(p.extra.x + .5);
  let made = told / ${HUES.length}u;
  let sky = p.extra.y / ${n(SKY_STEPS)};
  let stone = floor((p.extra.z + 2.0) / ${n(STONE_STEP)});
  let shade = (p.extra.z - stone * ${n(STONE_STEP)}) / ${n(SHADE_STEPS)};
  let lamp = @hue(told % ${HUES.length}u) * (p.extra.w / select(${n(LAMP_STEPS[0])}, select(${n(LAMP_STEPS[1])}, ${n(LAMP_STEPS[2])}, made % 9u > 5u), made % 9u > 2u));`, `
  var uv = p.uv;
  var dx = p.ddx_uv;
  var dy = p.ddy_uv;
  let kind = f32(made % 3u) - 1.0;
  var end = 1.0;
  if (made < 9u) {
    let steep = abs(p.nrm.y) <= .7;
    let side = steep && abs(p.nrm.x) > abs(p.nrm.z);
    var e1 = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), side);
    var e2 = select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), steep);
    if (kind > 0.0) {
      if (uv.x > ${n(UPRIGHT - 64)}) {
        let t = (uv.x - ${n(UPRIGHT)}) / ${n(WAY)};
        e1 = vec3f(0.0, 1.0, 0.0);
        e2 = @across(e1, p.nrm, vec3f(1.0 - t * t, 0.0, 2.0 * t) / (1.0 + t * t));
      } else {
        e1 = @along(uv);
        e2 = @across(e1, p.nrm, normalize(cross(e1, select(vec3f(0.0, 1.0, 0.0), vec3f(0.0, 0.0, 1.0), abs(e1.y) > .9))));
      }
      end = 1.0 - smoothstep(.75, .95, abs(dot(e1, p.nrm))) * .22 * kind * (1.0 - clamp((p.col.a - .12) / .28, 0.0, 1.0));
    }
    uv = vec2f(dot(at, e1), dot(at, e2));
    dx = vec2f(dot(p.ddx_pos, e1), dot(p.ddx_pos, e2));
    dy = vec2f(dot(p.ddy_pos, e1), dot(p.ddy_pos, e2));
  }`, LAID + HUE);
/** What stands in many copies, which reads the air where it stands. The room draws the pale paint in first, and then makes each copy darker or lighter:
 *  `drawn` is 1 where src/convert.ts has drawn it in. Done here, after the copy's own brightness, a dark copy no longer counted as pale and shone. */
export const copy = thing('copy', ['air'], ['aKind'], `
  let at = p.pos - p.origin;
  let a = @air(p, m, p.pos);
  let sky = a.r;
  let shade = a.g;
  let lamp = ${LAMP} * (a.b * a.b * 6.0) + vec3f(.2, .55, 1.0) * (a.a * a.a * 6.0);`, `
  let uv = p.uv;
  let dx = p.ddx_uv;
  let dy = p.ddy_uv;
  let kind = p.extra.x;
  let end = 1.0;`, '', true)

/** Brush, grass, trees and cactus: light gets round a leaf, and it leans with the gusts. */
export const plant = shader({
  name: 'plant', uses: ['clouds', 'ambient', 'sun', 'end', 'air'], textures: ['cloud'], maxOffset: 1.6, params: { wind: .5, wrap: .35 },
  code: PAINT + /* wgsl */ `
fn move_plant(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let h = max(v.pos.y - v.origin.y, 0.0);
  let ph = v.pos.x * .13 + v.pos.z * .17;
  let gust = sin(v.time * 1.3 + ph) * .6 + sin(v.time * 2.9 + ph * 1.7) * .4;
  let quick = sin(v.time * 7.0 + v.pos.x * 2.1 + v.pos.z * 1.7) * .12;
  let k = min($wind * h * h * .5, 1.4);
  return vec3f((gust + quick) * k * .8, 0.0, (gust * .6 + quick) * k * -.5);
}
fn surface_plant(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let a = @air(p, m, p.pos);
  let sky = a.r;
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  // (at a small triangle's edge a dark colour can come out a hair under 0, and its root would be no number at all)
  let base = clamp(p.col.rgb, vec3f(0.0), vec3f(1.0));
  let alb = @pale(p.col.rgb) * @mottle(m, p.pos - p.origin, g, .55);
  let n = p.nrm;
  let ndl = dot(n, ${SUN});
  let round = clamp((ndl + $wrap) / ($wrap + 1.0), 0.0, 1.0) - max(ndl, 0.0);
  let lamp = ${LAMP} * (a.b * a.b * 6.0) + vec3f(.2, .55, 1.0) * (a.a * a.a * 6.0);
  let light = @ambient(n, sky, 0.0) + @sun(n, p.sun, a.g, sky, @clouds(p, m)) + lamp + @thrown(p, m, p.pos, n);
  let through = base * ${RAW} * (round * .35 * smoothstep(.5, .9, sky)) + mix(base, sqrt(base), .5) * ${FILL} * ($wrap * max(sky, .15));
  return @end(alb * light + max(p.col.rgb - 1.0, vec3f(0.0)) * 5.0 + through + @rim(p, sky, .3), 1.0, n, p, z);
}`,
});

/** Lettering painted on boards, bills and stencils. The room doesn't count them as built, so they have all of the sky's light even in a porch. Seen from the side, a
 *  picture is read up to four times across the way it is squeezed, as the room's card does, or a bill eight metres off is a grey sheet. `size`: the picture's, in pixels. */
export const sign = shader({
  name: 'sign', uses: ['ambient', 'sun', 'end'], textures: ['map'], extra: ['aSky', 'aShade', 'aLamp', 'aHue'], params: { size: [1, 1] },
  code: HUE + /* wgsl */ `
fn @inked(m: MaterialRow, uv: vec2f, ddx: vec2f, ddy: vec2f) -> vec4f {
  let x = ddx * $size;
  let y = ddy * $size;
  let far = select(y, x, dot(x, x) > dot(y, y));
  let long = max(length(far), 1e-6);
  let short = max(abs(x.x * y.y - x.y * y.x) / long, 1e-6);
  let reads = clamp(ceil(long / short - .3), 1.0, 4.0);
  let step = far / reads;
  let side = vec2f(-far.y, far.x) / long * short;
  var sum = vec4f(0.0);
  for (var i = .5; i < reads; i += 1.0) { sum += ws_tex(m, $map, uv + step * (i - reads * .5) / $size, step / $size, side / $size); }
  return sum / reads;
}
fn surface_sign(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let ink = @inked(m, p.uv, p.ddx_uv, p.ddy_uv);
  let c = p.col.rgb * ink.rgb;
  let alb = min(c, vec3f(1.0)) / (max(dot(min(c, vec3f(1.0)), vec3f(.2126, .7152, .0722)) - .3, 0.0) * 2.0 + 1.0);
  let light = @ambient(p.nrm, p.extra.x, 0.0) + @sun(p.nrm, p.sun, p.extra.y, p.extra.x, .89) + @hue(u32(p.extra.w + .5)) * p.extra.z;
  return @end(alb * light + max(c - 1.0, vec3f(0.0)) * 5.0, ink.a, p.nrm, p, z);
}`,
});

/** The Sorrow: snowmelt green, foam on the shallows, and the canyon walls thrown back from it. Extra: which way it runs, sky seen. uv: metres along that way
 *  and to its left. The ripples lie on those: pushed along each corner's own way over the map, they were squeezed together in the bends, more with every second
 *  the page ran. `bedAt`: the bed's picture on the map. */
export const river = shader({
  name: 'river', uses: ['fall', 'end', 'dome'], textures: ['bed'], extra: ['aFlow', 'aSky'], params: { bedAt: [0, 0, 1, 1] },
  code: /* wgsl */ `
fn @ripple(p: vec2f, t: f32) -> f32 {
  let f = vec2f(1.0, 0.0);
  let q = p - f * (t * 1.6);
  return ws_noise2(q * .55 + vec2f(0.0, t * .12)) * .55 + ws_noise2(q * 1.7 - f * (t * .9) + 7.3) * .3 + ws_noise2(q * 4.3 + vec2f(t * .5, t * -.4)) * .15;
}
fn surface_river(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let w = p.uv;
  let f = vec2f(1.0, 0.0);
  let way = normalize(p.extra.xy + 1e-4);
  let t = p.time;
  let sky = p.extra.z;
  let bedAt = $bedAt;
  let raw = 6.5 - ws_tex(m, $bed, (p.pos.xz - bedAt.xy) * bedAt.zw, p.ddx_pos.xz * bedAt.zw, p.ddy_pos.xz * bedAt.zw).r * 8.0;
  let d = max(raw, 0.0);
  let near = 1.0 - smoothstep(80.0, 230.0, p.dist);
  let h0 = @ripple(w, t);
  let amp = smoothstep(0.0, 1.2, d) * .55 / .35 * near;
  let lean = vec2f(h0 - @ripple(w + vec2f(.35, 0.0), t), h0 - @ripple(w + vec2f(0.0, .35), t)) * amp;
  let n = normalize(vec3f(way.x * lean.x - way.y * lean.y, 1.0, way.y * lean.x + way.x * lean.y));
  let v = p.view;
  let fres = pow(1.0 - max(dot(n, v), 0.0), 5.0) * .97 + .03;
  let sh = smoothstep(.55, .9, sky);
  var body = mix(vec3f(.34, .56, .36), vec3f(.02, .25, .2), smoothstep(.2, 3.2, d));
  body *= (ws_noise2(w * .21 - f * (t * .25)) * .34 + .8) * (ws_noise2(w * .06 - f * (t * .1)) * .5 + .72);
  let open = smoothstep(0.0, .1, sky);
  let amb0 = (${DOME} + (${GROUND} * .92 + ${DOME} * .3) * (open * (1.0 - sky) * 1.1)) * (sky + open * .74 * (1.0 - sky));
  let lit = mix(amb0, vec3f(dot(amb0, vec3f(.3, .5, .2))), .6) * 1.25 + vec3f(.56, .56, .5) * (.27 * (open * .45 + .55)) + ${RAW} * (${(SKY.towards[1] * .5).toFixed(4)} * sh);
  var c = body * lit * .9;
  let r0 = reflect(-v, normalize(mix(vec3f(0.0, 1.0, 0.0), n, .45)));
  let R = vec3f(r0.x, abs(r0.y), r0.z);
  let wall = mix(vec3f(.3, .15, .22), vec3f(.72, .3, .16), smoothstep(.03, .3, R.y));
  c = mix(c, mix(@dome(R), wall, @fall(.3, .66, R.y) * (1.0 - smoothstep(.25, .75, sky))), clamp(fres * 1.1 + .03, 0.0, 1.0) * .8);
  let nh = max(dot(n, normalize(v + ${SUN})), 0.0);
  c += ${RAW} * ((pow(nh, 220.0) * 2.2 + step(.985, ws_noise2(w * 9.0 - f * (t * 3.0))) * pow(nh, 24.0) * 1.5 * near) * sh);
  let edge = @fall(.05, .9, d);
  let lace = ws_noise2(w * 2.6 - f * (t * 1.3)) * .7 + ws_noise2(w * 7.0 + t * .4) * .3;
  let foam = edge * smoothstep(.42, .8, lace + edge * .45);
  let along = w.x;
  let across = w.y;
  let streak = smoothstep(.72, .9, ws_noise2(vec2f(across * .7, along * .09 - t * .45))) * smoothstep(.5, 1.6, d) * .22;
  let cq = vec2f(across * .55, along * .2 - t * .5);
  let bent = cq * 2.2 + (vec2f(ws_noise2(cq * 1.3 + 7.7), ws_noise2(cq.yx * 1.1 + 2.3)) - .5) * 1.6;
  let crest = smoothstep(.9, .97, 1.0 - abs(ws_noise2(bent) * 2.0 - 1.0)) * smoothstep(.42, .7, ws_noise2(cq * .6 + 3.1)) * smoothstep(.4, 1.4, d) * .55 * near;
  c = mix(c, vec3f(.9, .88, .82) * (lit * .9 + .05), clamp(foam * .85 + streak + crest, 0.0, 1.0));
  let alpha = clamp(smoothstep(0.0, 1.5, d) * (smoothstep(.6, 2.4, d) * .3 + .7) + fres * .5 + foam * .8, 0.0, 1.0) * smoothstep(0.0, .5, raw);
  return @end(c, alpha, n, p, z);
}`,
});
/** A plain painted thing that moves: the train, the horses. Reads the air where it is now. */
export const mover = shader({
  name: 'mover', uses: ['clouds', 'ambient', 'sun', 'end', 'air'], textures: ['cloud'],
  code: PAINT + /* wgsl */ `
fn surface_mover(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let a = @air(p, m, p.pos);
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let lamp = ${LAMP} * (a.b * a.b * 6.0) + vec3f(.2, .55, 1.0) * (a.a * a.a * 6.0);
  let light = @ambient(p.nrm, a.r, 0.0) + @sun(p.nrm, p.sun, a.g, a.r, @clouds(p, m)) + lamp + @thrown(p, m, p.pos, p.nrm);
  return @end(@pale(p.col.rgb) * light + max(p.col.rgb - 1.0, vec3f(0.0)) * 5.0 + @rim(p, a.r, .3), 1.0, p.nrm, p, z);
}`,
});
void rgb;
