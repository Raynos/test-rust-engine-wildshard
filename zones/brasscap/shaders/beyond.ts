// The country past the edge as the room paints it (its base/farmat.ts): mesas, the canyon's further reaches and the plain, with their own evening haze.
// Nothing in the zone wears it: it is run while the zone is built, for the picture of that land in the sky (src/beyond.ts).
// extra: how much of the sky and of the sun reaches it, how much it is scree or earth, and a number of its own. The colour's red: the height in the rock.
import { rgb, shader, SKY, v3 } from './common.ts';

const flat = Math.hypot(SKY.towards[0], SKY.towards[2]), S2 = `vec2f(${(SKY.towards[0] / flat).toFixed(6)}, ${(SKY.towards[2] / flat).toFixed(6)})`, SUN = v3(SKY.towards);
export const beyond = shader({
  name: 'beyond', uses: ['fall', 'dome'], textures: ['noise', 'strata', 'map'], extra: ['aFar'], params: { plain: 0 },
  code: /* wgsl */ `
fn @N(m: MaterialRow, p: PixelIn, q: vec2f, s: f32) -> vec4f { return ws_tex(m, $noise, q, vec2f(s * length(p.ddx_pos), 0.0), vec2f(0.0, s * length(p.ddy_pos))); }
/** A place on the plain, on its map: fine near the zone and coarse far out. */
fn @map(v: f32) -> f32 { return sign(v) * log(abs(v) / 500.0 + 1.0) * ${(.5 / Math.log(1 + 14000 / 500)).toFixed(8)} + .5; }
fn @grove(m: MaterialRow, p: PixelIn, q: vec2f, b: f32) -> f32 { return @N(m, p, q / 431.0, .00232).g * .5 + @N(m, p, q / 167.0 + .4, .00599).b * .5 + (b - .5) * .34; }
/** The plain's own colour, before light: earth, washes, tracks and scrub. */
fn @earth(m: MaterialRow, p: PixelIn, w: vec2f, t: vec4f, away: f32) -> vec3f {
  var sand = ${rgb(186, 114, 80)} * vec3f(.66, .6, .62);
  sand = mix(sand, sand * vec3f(.76, .58, .52), smoothstep(.44, .66, @N(m, p, w / 1430.0 + .37, .0007).r) * .7);
  sand = mix(sand, sand * vec3f(1.2, 1.13, 1.02), smoothstep(.5, .72, @N(m, p, w / 390.0 + .71, .00256).g) * .6 * @fall(3000.0, 9000.0, away));
  sand *= (@N(m, p, w / 61.0, .0164).g - .5) * .3 * @fall(500.0, 1700.0, away) + 1.0;
  let rag = (@N(m, p, w / 83.0 + .19, .01205).b - .5) * .5 * @fall(700.0, 2200.0, away);
  let edge = smoothstep(150.0, 3000.0, away) * .3;
  sand = mix(sand, ${rgb(196, 140, 104)} * .8, smoothstep(.34 - edge, .62 + edge, t.g + rag) * .6);
  sand = mix(sand, ${rgb(218, 158, 118)} * .86, smoothstep(.3 - edge, .6 + edge, t.a + rag * .6) * .75);
  if (away > 500.0) {
    let soft = smoothstep(800.0, 5000.0, away) * .1 + .03;
    let on = smoothstep(500.0, 1100.0, away);
    let g = smoothstep(.56 - soft, .56 + soft, @grove(m, p, w, t.b)) * on;
    let gs = smoothstep(.56 - soft, .56 + soft, @grove(m, p, w + ${S2} * 15.0, t.b)) * on;
    sand = mix(sand, sand * vec3f(.42, .36, .52), max(gs - g, 0.0) * .85);
    sand = mix(sand, mix(${rgb(74, 78, 50)}, ${rgb(98, 90, 56)}, @N(m, p, w / 97.0, .0103).r), g * @fall(5000.0, 14000.0, away) * .86);
  }
  return sand;
}
/** One of the plain's low benches: how far it has gone violet by there, and the dark of the bench's edge along its foot. */
fn @bench(r: f32, e: f32) -> vec2f { return vec2f(smoothstep(e, e * 1.06, r) / 6.0, smoothstep(e * .985, e, r) * @fall(e, e * 1.1, r)); }
/** The light on open country. nl: how squarely it faces the sun; vis: how much of the sun it sees; ao: how much of the sky. */
fn @light(n: vec3f, nl: f32, vis: f32, ao: f32) -> vec3f {
  let up = n.y * .5 + .5;
  let a = mix(${v3(SKY.ground)}, vec3f(.62, .41, .54), up * up * (3.0 - 2.0 * up));
  return (a * 1.8 + vec3f(4.1, 2.0, 1.45) * mix(.03, .2, max(-n.y, 0.0))) * ao + ${v3(SKY.sun)} * (vec3f(.6, .7, 1.1) * (.45 * (1.0 - vis)) + vis) * nl;
}
/** The evening haze before a far thing: its colour, and how much of it lies between. The canyon's low dust doesn't reach up here. */
fn @haze(d: vec3f, away: f32) -> vec4f {
  let az = @az(d);
  let sd = max(dot(d, ${SUN}), 0.0);
  let gold = mix(vec3f(.7, .4, .25), vec3f(1.0, .54, .2), pow(az, 2.2));
  let c = mix(vec3f(.44, .27, .32), gold, az * .7 + .3) + vec3f(1.3, .65, .2) * (pow(sd, 12.0) * .3);
  return vec4f(mix(c, @horizon(d) * .92, smoothstep(350.0, 2600.0, away)), clamp(1.0 - exp(-${(SKY.fogDensity * .45).toFixed(8)} * max(away - 12.0, 0.0)), 0.0, .86));
}
fn surface_beyond(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let wp = p.pos + 250.0;
  let away = p.dist;
  let d = -p.view;
  let t = ws_tex(m, $map, vec2f(@map(p.pos.x), @map(p.pos.z)), vec2f(0.0), vec2f(0.0));
  let f = @haze(d, away);
  let to = dot(normalize(d.xz), ${S2}) * .5 + .5;
  let violet = mix(vec3f(.47, .29, .58), vec3f(.98, .5, .42), to * to);
  // (the clouds' shade as it lies on the average: in the room it wanders, and a picture stands still)
  let cloud = .89;
  var c = vec3f(0.0);
  if ($plain > .5) {
    let nl = max(t.r * .5, ${SKY.towards[1].toFixed(6)});
    let lit = @earth(m, p, wp.xz, t, away) * @light(vec3f(0.0, 1.0, 0.0), nl * cloud, t.r * .5 / nl, 1.0);
    // It goes violet in steps: low benches, one behind another.
    let r = length(p.pos.xz) * ((@N(m, p, wp.xz / 5300.0 + .13, .00019).r - .5) * .8 + 1.0);
    let b = @bench(r, 950.0) + @bench(r, 1500.0) + @bench(r, 2300.0) + @bench(r, 3600.0) + @bench(r, 5600.0) + @bench(r, 8800.0);
    let foot = b.y * smoothstep(.4, .62, @N(m, p, wp.xz / 1900.0 + .61, .00053).g);
    let ground = mix(lit, f.rgb, f.a) * (1.0 - vec3f(.2, .26, .12) * foot);
    c = mix(mix(ground, violet * .8, b.x * .42), @horizon(d) * .92, smoothstep(6000.0, 22000.0, away));
  } else {
    let n = p.nrm;
    let bed = p.col.r;
    let ao = p.extra.x;
    let k = p.extra.z;
    let own = p.extra.w;
    let y = bed + sin(wp.x * .012 + wp.z * .007) * 1.6;
    var rock = ws_tex(m, $strata, vec2f(.5, y / 512.0), vec2f(0.0), vec2f(0.0, length(p.ddy_pos) / 512.0)).rgb * ((own - .5) * .24 + 1.0);
    let along = wp.x * .8 + wp.z * .6;
    let band = fract((y + (@N(m, p, vec2f(along / 700.0, .43), .00143).g - .5) * 9.0 + (own - .5) * 1.1) / 47.0);
    rock = mix(rock, mix(${rgb(132, 82, 86)}, ${rgb(190, 118, 62)}, smoothstep(.36, .375, band) * @fall(.42, .436, band)), smoothstep(.3, .32, band) * @fall(.48, .5, band) * .62);
    rock *= 1.0 - smoothstep(.52, .7, @N(m, p, vec2f(along / 170.0, wp.y / 900.0), .00588).g) * .24;
    let scree = mix(${rgb(150, 88, 62)}, ${rgb(176, 108, 76)}, @N(m, p, wp.xz / 140.0, .00714).g) * .82;
    var alb = mix(mix(rock, scree, smoothstep(.08, .4, k)), @earth(m, p, wp.xz, t, away), smoothstep(.5, .95, k));
    if (bed < -.5) { alb = mix(${rgb(66, 74, 44)}, ${rgb(112, 106, 62)}, own) * (ao * .5 + .5); }
    if (bed < -1.5) { alb = vec3f(.05, .22, .22); }
    let lit = alb * @light(n, max(dot(n, ${SUN}), 0.0) * cloud, p.extra.y, ao);
    let rank = smoothstep(700.0, 5000.0, away);
    c = mix(mix(lit, mix(f.rgb, violet, rank * .7), f.a), violet, rank * .3);
  }
  return Surface(c, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
