// Everything that isn't the room's one world paint: plain painted parts, cloth, herbs, stones, water, the hoverboard, lights and grass.
import { aroundWgsl } from '@engine2/sdk';
import { shader, v3 } from './common.ts';
import { ARENA, HALL_GLAZING } from '../src/room/world/layout.ts';

const LIT = ['noise', 'clouds', 'lit', 'end'] as const;
/** three.js's standard material: one picture, one colour, one roughness. `shine` lights the picture itself, as on a sign; `flow` runs it along, as on a belt. */
export const thing = shader({
  name: 'thing', uses: [...LIT], textures: ['base'], params: { rough: .8, metal: 0, shine: 0, flow: 0 },
  code: `
fn surface_thing(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = ws_tex(m, $base, p.uv - vec2f(fract(p.time * $flow), 0.0), p.ddx_uv, p.ddy_uv);
  let alb = p.col.rgb * t.rgb;
  return @end(@lit(alb, p.nrm, $rough, $metal, 1.0, p.sun * @clouds(p, m, z), p, z) + alb * $shine, t.a, p.nrm, p, z);
}` });
/** The Mainspring's castings: brass gone green in patches between its polished high points. */
export const casting = shader({
  name: 'casting', uses: [...LIT], textures: ['base'], params: { rough: .33, metal: .76 },
  code: `
fn surface_casting(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = (p.pos - p.origin) * 11.0;
  let spots = sin(q.x + 1.5 * sin(q.y)) * sin(q.y * .87 + sin(q.z)) * cos(q.z * .63 + .8 * q.x);
  let old = smoothstep(.02, .73, spots);
  let grain = sin(2.82 * q.y + 2.0 * sin(q.x * .727)) * cos(1.545 * q.x + .727 * q.z);
  let alb = p.col.rgb * ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv).rgb * mix(vec3f(1.0), vec3f(.44, .62, .53), old * .76) * (.96 + .05 * grain);
  return @end(@lit(alb, p.nrm, clamp($rough + .22 * old, 0.0, 1.0), $metal, 1.0, p.sun * @clouds(p, m, z), p, z), 1.0, p.nrm, p, z);
}` });
/** Its six falls of water, and the pool they ring. `pool` 1 is the still water with rings on it. */
export const fountain = shader({
  name: 'fountain', uses: [...LIT], params: { pool: 0 },
  code: `
fn surface_fountain(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos - p.origin;
  let sun = p.sun * @clouds(p, m, z);
  if ($pool > .5) {
    let r = length(q.xz);
    let out = q.xz / max(r, .01);
    let turn = atan2(q.z, q.x) + .523599;
    let s = turn - floor(turn / 1.047198) * 1.047198 - .523599;
    let d = length(vec2f(r * cos(s) - 3.48, r * sin(s)));
    let w = cos(d * 26.0 - p.time * 7.0) * exp(-d * 2.3) * .09 + sin(r * 7.0 - p.time * 2.6) * .018;
    return @end(@lit(p.col.rgb, normalize(p.nrm + vec3f(out.x * w, 0.0, out.y * w)), .18, .32, 1.0, sun, p, z), 1.0, p.nrm, p, z);
  }
  let lace = sin(q.y * 33.0 + p.time * 14.0 + sin(dot(q.xz, vec2f(19.0, 27.0))));
  let edge = pow(1.0 - abs(dot(p.nrm, p.view)), 1.7);
  let c = @lit(p.col.rgb + .2 * edge + .12 * smoothstep(.7, .94, lace), p.nrm, .2, .34, 1.0, sun, p, z);
  return @end(c, .25 + .42 * edge + .24 * smoothstep(.18, .94, lace), p.nrm, p, z);
}` });
/** A lamp's light, or the day's, seen in the air of the arena: a cone, strongest where the light comes in and where it is looked into deepest.
 * It is only ever added, so colour times opacity is all that counts, and the opacity stands in the colour: Low has a paint of the colour alone, and
 * the beams stood there as solid cones. */
export const beam = shader({
  name: 'beam', uses: ['noise'], params: { strength: .2, flip: 0 },
  code: `
fn surface_beam(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let deep = pow(max(abs(dot(p.nrm, p.view)), .0001), 1.6);
  let y = clamp(mix(p.uv.y, 1.0 - p.uv.y, $flip), 0.0, 1.0);
  let dust = @n(m, vec2f(p.uv.x, y), vec2f(2.0, .5), vec2f(0.0, -p.time * .06), p.ddx_uv, p.ddy_uv).r;
  let a = deep * (.4 + .6 * dust) * pow(max(1.0 - y, .0001), 1.3) * $strength;
  return Surface(p.col.rgb * clamp(a, 0.0, 1.0), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}` });
/** The slag that falls from the sluice in the slag yard (the room: world/dressing/ambient.ts). Its own light, holes at its edges. */
export const slagfall = shader({
  name: 'slagfall', uses: ['noise'],
  code: `
fn surface_slagfall(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let n = @n(m, p.uv, vec2f(.6, .22), vec2f(0.0, fract(p.time * .55)), p.ddx_uv, p.ddy_uv).r;
  let q = @n(m, p.uv, vec2f(1.7, .5), vec2f(.3, fract(p.time * .9)), p.ddx_uv, p.ddy_uv).g;
  let streak = smoothstep(.25, .75, n * .65 + q * .35); let edge = smoothstep(0.0, .08, p.uv.x) * (1.0 - smoothstep(.92, 1.0, p.uv.x));
  let c = mix(vec3f(.5, .07, .01), vec3f(3.4, 1.25, .2), streak) * (.75 + .25 * sin(p.time * 3.0 + p.uv.y * 9.0));
  return Surface(c, step(.3, edge * (.55 + streak)), p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}` });
/** The arena's windows (the room: world/titan-windows.ts): a stored picture of the quarry's rim, 155 m from the hall's middle, behind dusty glass. */
const f = (x: number): string => (Number.isInteger(x) ? `${x}.0` : `${x}`);
export const pane = shader({
  name: 'pane', textures: ['horizon'],
  code: `
fn surface_pane(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let ray = -p.view; let eye = p.pos + p.view * p.dist - vec3f(${f(ARENA.x)}, ${f(ARENA.y)}, ${f(ARENA.z)});
  let rr = max(dot(ray.xz, ray.xz), .0001); let b = dot(eye.xz, ray.xz);
  let t = (sqrt(max(0.0, b * b + rr * (155.0 * 155.0 - dot(eye.xz, eye.xz)))) - b) / rr;
  let rim = eye + ray * t - vec3f(0.0, 57.0, 0.0); let flat_ = length(rim.xz);
  let ripple = sin(p.uv.x * 7.6 + p.uv.y * .63) * sin(p.uv.y * 2.1);
  let uv = vec2f(.5 + atan2(rim.x, rim.z) / 6.2831853, (atan2(rim.y, flat_) + .349066) / 1.919862) + vec2f(.0006, .0008) * ripple;
  // (how much of the picture one point covers, by hand: the angle jumps once round the hall)
  let wide = length(p.ddx_pos - ray * dot(ray, p.ddx_pos)) / p.dist * t; let high = length(p.ddy_pos - ray * dot(ray, p.ddy_pos)) / p.dist * t;
  let far_ = ws_tex(m, $horizon, uv, vec2f(wide / flat_ / 6.2831853, 0.0), vec2f(0.0, high / length(rim) / 1.919862)).rgb;
  let low = 1.0 - smoothstep(${f(HALL_GLAZING.sill)}, ${f(HALL_GLAZING.sill + 1.6)}, p.uv.y); let edge = 1.0 - smoothstep(0.0, .28, ${f(HALL_GLAZING.halfWidth)} - abs(p.uv.x));
  return Surface(mix(far_ * 2.2, vec3f(.54, .57, .54), .075 + .11 * low + .1 * edge + .022 * ripple), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}` });
/** What only shines: lamps, painted light, dark mouths of pipes. */
export const glow = shader({
  name: 'glow', uses: ['end'], textures: ['base'], params: { shine: 1 },
  code: `
fn surface_glow(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  return @end(p.col.rgb * ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv).rgb * $shine, 1.0, p.nrm, p, z);
}` });
/** The guilds' standards. extra: which way they swing, and how far. */
export const cloth = shader({
  name: 'cloth', uses: [...LIT], textures: ['base'], extra: ['aFlutter'], maxOffset: .2,
  code: `
fn move_cloth(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(v.extra.x, 0.0, v.extra.y) * (v.extra.z * sin(v.time * 1.7 + v.pos.y * 1.9 + v.pos.x * .31)); }
fn surface_cloth(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv);
  return @end(@lit(p.col.rgb * t.rgb, p.nrm, .97, 0.0, 1.0, p.sun * @clouds(p, m, z), p, z), 1.0, p.nrm, p, z);
}` });
/** Painted plants on crossed cards; both faces take the same light. */
export const herb = shader({
  name: 'herb', uses: [...LIT], textures: ['base'], maxOffset: .1,
  code: `
fn move_herb(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(.027 * v.uv.y * v.uv.y * sin(v.pos.x * 2.4 + v.pos.z + v.time * 1.5), 0.0, 0.0); }
fn surface_herb(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv);
  let nn = select(-p.nrm, p.nrm, p.front);
  return @end(@lit(p.col.rgb * t.rgb, nn, .97, 0.0, 1.0, p.sun * @clouds(p, m, z), p, z), t.a, nn, p, z);
}` });
/** Limestone lying in the fields, bleached on top, with lichen (the room: world/fieldstone.ts). */
export const stone = shader({
  name: 'stone', uses: [...LIT, 'bump'], textures: ['base', 'detail', 'arm'],
  code: `
fn surface_stone(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let raw = ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv).rgb * p.col.rgb;
  let arm = ws_tex(m, $arm, p.uv, p.ddx_uv, p.ddy_uv);
  let value = dot(raw, vec3f(.23, .62, .15));
  let plane = p.pos.xz + vec2f(.47, -.31) * p.pos.y;
  let dx = p.ddx_pos.xz + vec2f(.47, -.31) * p.ddx_pos.y;
  let dy = p.ddy_pos.xz + vec2f(.47, -.31) * p.ddy_pos.y;
  let colony = ws_tex(m, $noise, plane * .63, dx * .63, dy * .63).g;
  let grain = ws_tex(m, $noise, plane * 2.7, dx * 2.7, dy * 2.7);
  let open = smoothstep(.06, .76, p.nrm.y);
  let crust = smoothstep(.67, .76, colony + .25 * (grain.r - .5) + .12 * open);
  let lime = mix(vec3f(value), raw, .23) * vec3f(1.03, 1.045, 1.06) * mix(1.04, 1.33, open);
  let lichen = mix(vec3f(.27, .235, .112), vec3f(.4, .277, .095), grain.g) * (.56 + 2.0 * value);
  let alb = mix(lime, lichen, crust * (.2 + .65 * open));
  let nn = @bump(p.nrm, ws_tex(m, $detail, p.uv, p.ddx_uv, p.ddy_uv).xy * 2.0 - 1.0, p, p.ddx_uv, p.ddy_uv);
  return @end(@lit(alb, nn, arm.g, arm.b, 1.0, p.sun * @clouds(p, m, z), p, z), 1.0, nn, p, z);
}` });
/** The hoverboard's own paint: a picture whose alpha says where the dye of the point colour lies. extra: metal, roughness, glow. */
export const board = shader({
  name: 'board', uses: [...LIT], textures: ['base'], extra: ['aMRE'],
  code: `
fn surface_board(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv);
  let paint = smoothstep(.02, .9, t.a);
  let alb = t.rgb * mix(vec3f(1.0), p.col.rgb, paint);
  let c = @lit(alb, p.nrm, mix(.42, p.extra.y, paint), max(p.extra.x, 1.0 - paint), 1.0, p.sun * @clouds(p, m, z), p, z);
  return @end(c + p.col.rgb * t.rgb * (p.extra.z * .4), 1.0, p.nrm, p, z);
}` });
/** Open water. extra: metres of water over the bed, and how fast the bed falls there to +x and to +z. */
export const water = shader({
  name: 'water', uses: ['end'], textures: ['noise', 'round'], extra: ['aDeep', 'aFall'], params: { shallow: [.14, .19, .13], shore: 0, deepest: 6, bed: [.021, .063, .074], dye: [.5, .2, .24], wall: [0, 0, 1, 1], tall: [0, 1, .01, 0], air: [.5, .5, .5], thin: .002, warm: [0, 0, 0, 0] },
  code: `${aroundWgsl('water', 'round')}
fn @r(m: MaterialRow, p: PixelIn, s: f32, o: vec2f) -> vec4f { return ws_tex(m, $noise, p.pos.xz * s + o * p.time, p.ddx_pos.xz * s, p.ddy_pos.xz * s); }
/** The net of light on the bed: where two drifting fields of the noise are equal (the room's gfx/caustics.ts). */
fn @net(m: MaterialRow, p: PixelIn, q: vec2f, soft: f32) -> f32 {
  let t = p.time; let wide = exp2(1.2 + soft * 2.6); let dx = p.ddx_pos.xz; let dy = p.ddy_pos.xz;
  let bend = ws_tex(m, $noise, q * .031 + t * vec2f(.009, -.007), dx * .031, dy * .031).rg - .5;
  let a = ws_tex(m, $noise, q * .19 + bend * .1 + t * vec2f(.016, .009), dx * .19 * wide, dy * .19 * wide);
  let b = ws_tex(m, $noise, q * .27 - bend * .08 + vec2f(.37, .61) - t * vec2f(.011, .014), dx * .27 * wide, dy * .27 * wide);
  let w = mix(.03, .11, soft); let l = w / (w + abs(a.gr - b.gr)); let k = l * l;
  return (k.x + k.y * .8) * (.55 + .75 * smoothstep(.25, .8, a.b));
}
fn surface_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos.xz;
  let n1 = @r(m, p, .035, vec2f(.012, .008));
  let n2 = @r(m, p, .09, vec2f(-.02, -.014));
  let d = p.extra.x + .05 * sin(p.time * .8 + n1.g * 9.0) - .03;
  let sw = vec2f(cos(q.x * .21 + q.y * .13 + p.time * .6), cos(q.y * .17 - q.x * .09 + p.time * .45)) * .05;
  let rp = (n1.rg + n2.gb - 1.0) * .2 + sw + vec2f(.025, .012) * sin(dot(q, vec2f(11.2, 4.9)) + p.time * 1.7 + n1.g * 4.0);
  let N = normalize(vec3f(rp.x, 1.0, rp.y));
  let e = 1.0 - max(dot(N, p.view), 0.0);
  let R = reflect(-p.view, N);
  let sky = mix(z.sky_horizon.rgb, z.sky_zenith.rgb, .45) * 2.381;
  let day = clamp(dot(sky, vec3f(.21, .72, .07)), .025, 1.2);
  // How much water the eye looks through, as the room measures it in its finished frame: down the ray to the bed. Where the bed falls away
  // from the eye that is far more than what the depth right here says, and without it the shore's sand shows pale a long way out.
  let falls = dot(p.extra.yz, -p.view.xz) * $shore;
  let through = min(max(d, 0.0) / max(p.view.y - falls, mix(.2, .02, $shore)), max($deepest, d) / max(p.view.y, .05));
  let pass_ = exp(-through * $dye);
  let keep = min(pass_.r, min(pass_.g, pass_.b));
  let body = mix($shallow, $bed, 1.0 - exp(-through * .5)) * ((.15 + .85 * day) * (.94 + .1 * n1.g));
  // The bed: sand at the edge, blue-green silt from 2.5 m down, and the net that the ripples throw on it. What stands
  // behind shows with one opacity for all colours: that of the colour the water swallows most, and what the others have more of it is added here.
  // With the mean of the three, pale sand would shine through in red, which nothing here can take away again.
  let bed = mix(vec3f(.3, .25, .17), vec3f(.069, .12, .143), smoothstep(.3, 2.5, d) * .8 * $shore);
  let light = z.sun_col.rgb * (z.sun_dir.y * p.sun * .3183);
  let soft = clamp(d / 5.0, 0.0, 1.0);
  let net = @net(m, p, q + (z.sun_dir.xz / max(z.sun_dir.y, .3) - p.view.xz / max(p.view.y, .3) * .7) * d, soft) * 1.25 - .22;
  let under = bed * .8 * (light + z.amb_up.rgb * .3183);
  var a = 1.0 - keep;
  var c = max(body * (1.0 - pass_) + under * (pass_ - keep) + bed * light * pass_ * (net * smoothstep(0.0, .22, d) * (1.0 - soft * soft)), vec3f(0.0)) / max(a, .02);
  let shine = .025 + .975 * e * e * e * e * e;
  let above = mix($air, sky, clamp(R.y * 1.7, 0.0, 1.0)) * (.82 + .22 * ws_tex(m, $noise, R.xz / (max(.16, R.y) + .15) * .19, vec2f(.02, 0.0), vec2f(0.0, .02)).b);
  // What stands round it, mirrored. The room marches through its finished frame for this, here it is a picture (src/convert.ts). Far off a ripple
  // is smaller than a pixel and its tilt averages out.
  let tilt = .45 / (1.0 + p.dist * .05);
  let Rm = reflect(-p.view, normalize(vec3f(rp.x * tilt, 1.0, rp.y * tilt)));
  let stands = @around(m, p.pos, vec3f(Rm.x, max(Rm.y, .01), Rm.z), $wall, $tall, length(p.ddx_pos) / max(p.dist, 1.0));
  let round_ = mix(above, stands.rgb, stands.a);
  let all = a + shine * (1.0 - a);
  c = (c * a * (1.0 - shine) + round_ * shine) / max(all, .02);
  a = all;
  let S = z.sun_dir.xyz;
  let Rf = reflect(-p.view, normalize(vec3f(rp.x * .15, 1.0, rp.y * .15)));
  let path = pow(max(dot(normalize(vec3f(Rf.x, Rf.y * .4, Rf.z)), normalize(vec3f(S.x, S.y * .4, S.z))), 0.0), 90.0);
  let swell = sin(dot(q, vec2f(1.7, .6)) + p.time * 1.3 + n1.r * 9.0) + sin(dot(q, vec2f(-.9, 2.3)) - p.time * 1.1 + n2.g * 7.0) + sin(dot(q, vec2f(2.9, -1.4)) + p.time * .7 + n1.b * 8.0);
  // Far off the lake is painted in one colour a point, 2 m apart, taken from 400 m: a glint in there is a fleck. The shader itself draws to 250 m.
  let near_ = 1.0 - smoothstep(250.0, 390.0, p.dist);
  let glint = path * smoothstep(.7, 1.5, swell) * 1.3 * near_;
  let spec = pow(max(dot(R, S), 0.0), 220.0) * .3 * near_;
  let lap = fract(d * 1.7 + p.time * .11 + n1.g * .9);
  let line = smoothstep(0.0, .12, lap) * (1.0 - smoothstep(.12, .42, lap)) * (1.0 - smoothstep(.15, .85, d));
  let raft = smoothstep(.52, .72, n2.g + n1.b * .35 - d * .55) * (1.0 - smoothstep(.1, .7, d));
  let edge = (1.0 - smoothstep(.05, .24, d)) * (.5 + .5 * smoothstep(.3, .6, n2.g));
  let foam = clamp(line * (.35 + .65 * smoothstep(.35, .6, n2.r)) * .8 + raft * .65 + edge * .9, 0.0, 1.0);
  let sun = z.sun_col.rgb * .3183;
  c = mix(c, sky * .45 + sun * .5 + .12, foam * .85) + sun * ((spec + glint) * 3.0 * (.72 - foam * .42));
  a = max(max(a, foam * .85), clamp(glint + spec, 0.0, 1.0)) * smoothstep(0.0, .07, d);
  // The room lays little more than half of its air on its water (gfx/energy.ts), the engine all of ours: 60 m off that is 15 % grey in place of 5 %.
  // So the engine's haze (ws_fog in shade.wgsl, for haze in the valleys, seen from above the water) is taken off beforehand and the room's laid on.
  // Not in the painted look, which is asked for at 400 m. warm is the haze's colour towards the sun and its power: the cook doesn't know the zone's own, sun_fog.
  let high = max(z.sky_horizon.w, 1.0); let rise = max(p.view.y * p.air / high, .02);
  let ours = min(1.0 - exp(-z.sky_zenith.w * p.air * exp(-p.pos.y / high) * (1.0 - exp(-rise)) / rise), 1.0 - z.amb_up.w);
  let toward = max(-dot(p.view, z.sun_dir.xyz), 0.0);
  let haze = mix(z.fog.rgb, $warm.rgb, select(0.0, pow(toward, max($warm.w, 1.0)), $warm.w > 0.0));
  let rooms = (1.0 - exp(-p.dist * $thin)) * .55;
  c = mix(c, max(mix(c, $air, rooms) - haze * ours, vec3f(0.0)) / max(1.0 - ours, .1), near_);
  return @end(c, a, N, p, z);
}` });
/** The meadow's painted tufts on cards. col.rgb is the soil's tint, col.a how ripe; extra: how far up the blade, which picture. */
export const grass = shader({
  name: 'grass', uses: [...LIT], textures: ['base'], extra: ['aUp', 'aSeed'], maxOffset: .6,
  code: `
fn move_grass(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let gust = sin(dot(v.origin.xz, vec2f(.071, .052)) - v.time * .8) * .5 + sin(dot(v.origin.xz, vec2f(.19, -.13)) - v.time * 1.3) * .25;
  let lean = gust * .3 + .12 + sin(v.time * (2.5 + v.seed * 2.0) + v.seed * 40.0) * .06;
  let up = v.extra.x * v.extra.x * (v.pos.y - v.origin.y);
  return vec3f(.8, -.28, .6) * (lean * up * .9);
}
fn surface_grass(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv);
  let tip = clamp(p.extra.x, 0.0, 1.0);
  let q = p.origin.xz * .045;
  let field = ws_tex(m, $noise, q, vec2f(0.0), vec2f(0.0));
  let ripe = smoothstep(.4, .66, .72 * field.r + .28 * field.g + .14 * (p.seed - .5));
  let flower = step(2.5, p.extra.y) * smoothstep(.46, .64, t.b);
  let straw = ripe * mix(.48, 1.0, tip) * (1.0 - flower);
  let value = dot(t.rgb, vec3f(.24, .64, .12));
  var c = mix(t.rgb, pow(vec3f(max(.001, value)), vec3f(.73)) * vec3f(1.36, 1.07, .54), straw);
  c *= mix(vec3f(1.0), clamp(p.col.rgb / max(.1, dot(p.col.rgb, vec3f(.28, .54, .18))), vec3f(.76), vec3f(1.2)), .22) * mix(.6, 1.02, pow(tip, .68));
  let nn = select(-p.nrm, p.nrm, p.front);
  let sun = p.sun * @clouds(p, m, z);
  let L = z.sun_dir.xyz;
  let to = max(-dot(L, p.view), 0.0);
  var light = z.sun_col.rgb * sun * (max(dot(nn, L), 0.0) + mix(vec3f(.73, 1.0, .52), vec3f(1.0, .86, .55), ripe) * (mix(.12, .62, tip) * (.29 + .46 * max(-dot(nn, L), 0.0) + .62 * to * to * to)));
  light += mix(z.amb_down.rgb, z.amb_up.rgb, nn.y * .5 + .5);
  return @end(c * light * .3183099, t.a * (1.0 + min(p.dist * .012, .32)), nn, p, z);
}` });
