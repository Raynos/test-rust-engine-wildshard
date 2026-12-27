// The room's sky (base/air.ts `skyBackground`): the low sun, two decks of torn cloud, three ranks of evening cumulus, stars away from the sun, and far mesas on the skyline.
import { shader, SKY, v3 } from './common.ts';

const SUN = v3(SKY.towards), s = Math.hypot(SKY.towards[0], SKY.towards[2]), S2 = `vec2f(${(SKY.towards[0] / s).toFixed(6)}, ${(SKY.towards[2] / s).toFixed(6)})`;
export const sky = shader({
  name: 'sky', uses: ['fall', 'dome'], textures: ['cloud'],
  code: /* wgsl */ `
fn @C(m: MaterialRow, uv: vec2f) -> vec4f { return ws_tex(m, $cloud, uv, vec2f(.0015, 0.0), vec2f(0.0, .0015)); }
fn @r(x: f32, o: f32) -> f32 { return fract(sin(x * 12.9898 + o) * 43758.5453); }
fn @deck(m: MaterialRow, d: vec3f, lift: f32, k: vec2f, speed: f32, off: f32, t: f32) -> vec2f {
  let p = d.xz / (max(d.y, 0.0) + lift);
  let q = vec2f(dot(p, ${S2}), dot(p, vec2f(-${S2}.y, ${S2}.x)));
  return q * k + vec2f(t * speed, (@C(m, q * k * vec2f(.31, .27) + vec2f(t * speed * .4, off)).b - .5) * .22 + off);
}
fn @field(m: MaterialRow, uv: vec2f) -> f32 {
  return @C(m, uv).r * .56 + @C(m, uv * vec2f(2.6, 3.4) + vec2f(.31, .17)).g * .3 + @C(m, uv * vec2f(7.3, 9.1) + vec2f(.11, .53)).r * .14;
}
/** One rank of evening cumulus: heaps of round lobes, each on a base of its own height. The far ranks are smaller, so their edges are torn finer, and they melt into the haze. */
fn @heaps(m: MaterialRow, d: vec3f, brg: f32, t: f32, k: f32, N: f32, y0: f32, warm: f32) -> vec4f {
  let w = 6.2831853 / N;
  let up = d.y - y0;
  if (d.y < -.002 || d.y > select(select(.55, .31, k < 1.5), .14, k < .5)) { return vec4f(0.0); }
  let nearer = select(1.0, .6, k < .5);
  let u = brg * N + t * (N * .02 * (1.0 + k * .5)) + k * 13.7;
  let c0 = floor(u);
  var best = -1.0;
  var full = 1.0;
  for (var j = -1; j < 2; j++) {
    let cell = c0 + f32(j);
    let cw = cell - floor(cell / N) * N;
    let got = smoothstep(.46, .62, @C(m, vec2f((cw + .5) / N, .13 + k * .31)).r);
    let r = got * step(.3, got) * (@r(cw, k * 7.1 + 1.3) * .75 + .45) * w * select(1.0, .65, k < .5);
    let wide = w * (smoothstep(.3, .85, got) * .5 + .5) * nearer;
    let y = up - (@r(cw, k * 2.3 + 4.4) - .5) * y0 * .42;
    let cx = cell + .5 + (@r(cw, k * 3.7 + 5.1) - .5) * .5;
    let lx = cx + (@r(cw, k * 5.3 + 9.7) - .5) * .8;
    let sj = max(min(1.0 - length(vec2f((u - cx) * wide, y - r * .3)) / max(r, 1e-4), y / max(r * .4, 1e-4)), min(1.0 - length(vec2f((u - lx) * wide, y - r * .95)) / max(r * .62, 1e-4), y / max(r * .248, 1e-4)));
    if (sj > best) { full = got; best = sj; }
  }
  if (best < -.45) { return vec4f(0.0); }
  let fine = select(select(1.0, 1.5, k < 1.5), 3.0, k < .5);
  let lump = (@C(m, vec2f(brg * 24.0 * fine + t * .5, d.y * 4.0 * fine + k * .37)).r - .5) * .6 + (@C(m, vec2f(brg * 72.0 * fine + t * .9, d.y * 12.0 * fine + k * .61)).r - .5) * mix(.85, .3, smoothstep(.3, .85, full));
  let inside = smoothstep(0.0, select(select(.1, .2, k < 1.5), .5, k < .5), best + lump * smoothstep(-.45, .05, best));
  let bill = @C(m, vec2f(brg * 40.0 + t * .7, d.y * 7.0 + k * .23)).r - .5;
  let l = clamp(clamp(up / (w * 1.3), 0.0, 1.0) * .95 + lump * .7 + bill * .5 - .02, 0.0, 1.0);
  let under = mix(vec3f(.4, .24, .47), vec3f(.78, .36, .4), warm);
  let mid = mix(vec3f(.98, .47, .46), vec3f(1.3, .6, .4), warm);
  let top = mix(vec3f(1.48, .8, .46), vec3f(1.9, 1.0, .42), warm);
  return vec4f(mix(mix(under, mid, smoothstep(0.0, .5, l)), top, smoothstep(.45, 1.0, l)), inside * .95);
}
/** One rank of far country. x: how high the skyline stands here; y: a number of that mesa's own; z: where across it this is. */
fn @mesa(turn: f32, cells: f32, seed: f32) -> vec3f {
  let u = turn * cells;
  let c = floor(u);
  let q = c - floor(c / cells) * cells;
  let o = seed * 7.13;
  let r1 = @r(q, o + .3);
  let r3 = @r(q, o + 7.7);
  let r4 = @r(q, o + 11.9);
  let butte = step(.6, @r(q, o + 3.1));
  let wd = mix(mix(.1, .3, r3), mix(.03, .07, r3), butte);
  let x = fract(u) - .5 - (@r(q, o + 5.3) - .5) * .14;
  let cliff = clamp((wd - abs(x)) / mix(.012, .02, butte), 0.0, 1.0);
  let one = 1.0 - step(wd * .5, x * sign(r1 - .5)) * (r4 * .25 + .08);
  let skirt = clamp((wd * 1.35 + .03 - abs(x)) / (wd * .35 + .03), 0.0, 1.0) * .2;
  return vec3f(max(cliff * one, skirt) * mix(mix(.42, .8, r4), mix(.5, 1.0, r4), butte) * step(.38, r1), r3, x / wd);
}
fn surface_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let d = p.nrm;
  let az = @az(d);
  let warm = pow(az, 1.2);
  let t = p.time * .0022;
  let sd = max(dot(d, ${SUN}), 0.0);
  let base = @dome(d);
  var c = base;
  let sp = d * 190.0;
  let cell = floor(sp);
  let rnd = fract(sin(dot(cell, vec3f(12.9898, 78.233, 37.719))) * 43758.5453);
  c += vec3f(1.2, 1.15, 1.4) * (step(.9975, rnd) * @fall(.15, .5, length(sp - cell - .5)) * (sin(p.time * 2.0 + rnd * 90.0) * .3 + .7) * smoothstep(.3, .8, d.y) * (1.0 - az) * .9);
  let disc = smoothstep(.99966, .9998, sd);
  c += vec3f(34.0, 20.0, 7.0) * disc + vec3f(5.0, 2.4, .7) * pow(sd, 900.0);
  let hi = @C(m, @deck(m, d, .22, vec2f(.11, .24), .6, .4, t)).g * .55 + @C(m, @deck(m, d, .22, vec2f(.3, .66), .8, .7, t)).g * .45;
  c = mix(c, mix(vec3f(.8, .34, .5), vec3f(1.7, .75, .36), az * az), smoothstep(.52, .84, hi) * smoothstep(.03, .25, d.y) * .46);
  let brg = atan2(d.z, d.x) / 6.2831853;
  let clear = 1.0 - disc * .6;
  for (var i = 0; i < 3; i++) {
    let h = @heaps(m, d, brg, t, f32(i), select(select(48.0, 80.0, i == 1), 120.0, i == 0), select(select(.2, .105, i == 1), .05, i == 0), warm);
    c = mix(c, h.rgb, h.a * clear);
  }
  if (d.y > .008) {
    let uv = @deck(m, d, .4, vec2f(.8, .33), 1.0, 0.0, t);
    let den = @field(m, uv);
    let body = smoothstep(.5, .7, den);
    let thick = max(@field(m, uv + vec2f(.03, 0.0)) - .48, 0.0) + max(@field(m, uv + vec2f(.085, .006)) - .48, 0.0);
    let light = exp(thick * -22.0) * (1.0 - body * .35);
    let dark = mix(mix(vec3f(.3, .2, .42), vec3f(.62, .29, .38), warm), base, .3);
    let cl = mix(dark, mix(vec3f(1.15, .6, .52), vec3f(1.75, .95, .46), warm), light) + vec3f(2.4, 1.1, .35) * (pow(sd, 6.0) * (1.0 - body));
    c = mix(c, cl, smoothstep(.48, .57, den) * smoothstep(.008, .1, d.y) * .96 * clear);
  }
  let hz = @horizon(d);
  if (d.y < .12) {
    let x = normalize(d.xz + 1e-5);
    let side = sign(x.x * ${SKY.towards[2].toFixed(5)} - x.y * ${SKY.towards[0].toFixed(5)});
    for (var i = 0; i < 3; i++) {
      let k = f32(i);
      let q = @mesa(brg, select(select(19.0, 29.0, i == 1), 41.0, i == 0), 3.7 + k * 11.3);
      let tall = .11 * (.5 + k * .25);
      let top = q.x * tall - .001;
      let face = smoothstep(.1, .9, sin(x.x * (83.0 + k * 17.0) + x.y * 47.0 + k * 2.1) * sin(x.y * (31.0 + k * 9.0) - x.x * 19.0) * .5 + .5);
      let lit = clamp(smoothstep(-.7, .7, q.z * side) * .7 + face * .3, 0.0, 1.0);
      let at = (q.y - .5) * .16;
      let hn = d.y / tall;
      let bed = ((1.0 - smoothstep(.012, .03, abs(hn - at - .3))) * .55 + (1.0 - smoothstep(.008, .022, abs(hn + at * 1.4 - .5))) * .4) * step(top * .24, d.y);
      let rock = mix(mix(vec3f(.2, .09, .13), vec3f(.42, .16, .1), az) * (q.y * .24 + .88) * mix(vec3f(.66, .62, .88), vec3f(1.45, 1.24, 1.02), lit), vec3f(.95, .7, .6), bed);
      c = mix(c, mix(rock, hz, .86 - k * .2) + vec3f(1.3, .6, .2) * (pow(az, 6.0) * smoothstep(top - .012, top, d.y) * .22), @fall(top - .0012, top + .0012, d.y) * step(.0005, q.x));
    }
  }
  let floor_ = mix(hz * vec3f(.62, .5, .56), hz * vec3f(.3, .22, .34), @fall(-.4, 0.0, d.y));
  c = mix(c, mix(floor_, hz * .92, smoothstep(-.03, -.004, d.y)), @fall(-.002, .002, d.y));
  return Surface(c, 1.0, -d, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
