// The sky at the zone's one hour (common.ts), with the snow ranges painted into it (the room: world/sky.ts and world/ranges.ts).
import { high } from '@engine2/sdk';
import { CLOUDS, DAY, shader, v3 } from './common.ts';

/** A picture of far land: all the way round, from this far below the horizon to this far above (as sines), painted from the zone's middle at `eye` metres. It stands
 *  `wall` metres away, so the land shifts as one walks. Above `top` of its height the picture holds nothing (src/maps.ts checks it), so nobody looks there. */
export interface Wall { low: number; high: number; eye: number; wall: number; top: number }
/** The level of a picture 4096 texels round, for low graphics: the nearest one alone, for `ws_tex` looks up two if it falls between them. `rows`: its texels in a
 *  sine of 1. The .01 keeps a rounded number from falling just under its level. */
const nearest = (rows: number): string => `vec2f(exp2(round(log2(max(length(p.ddy_pos) * ${Math.max(rows, 4096 / 6.2831853).toFixed(1)}, 1.0))) + .01) / 4096.0, 0.0), @o`;
/** An eye further out than `out`, or higher than `up`, counts as if it were there: then the look never runs off the picture, and from high up it doesn't sink under
 *  the horizon. */
const EYE = { out: 360, up: 120 } as const;
/** The snow ranges. Of 1.3 to 3.2 km, 2 km keeps the skyline nearest to the room's. */
export const RANGE: Wall & typeof EYE = { low: -.06, high: .42, eye: 20, wall: 2000, top: 1, ...EYE };
/** The green hills before them, where our neighbours stand and the room has land of its own. One wall for all of them was much further off than two. */
export const HILLS: Wall = { low: -.1, high: .4, eye: 20, wall: 850, top: .73 }, KNOLLS: Wall = { low: -.1, high: .4, eye: 20, wall: 520, top: .84 };
/** Which land goes to which wall. Nearer than `own` metres it stands there as real land. The other two cuts run round the zone behind the ridges, between these two
 *  distances: a hill cut through its face shows as two, for its halves part as one walks. */
export const CUTS = { own: 420, hills: [440, 860], ranges: [880, 1300] } as const;
const lit = v3(DAY.cloudLit.map((v) => v * 1.55)), shade = v3(DAY.cloudShade), fog = v3(DAY.fog), fogSun = v3(DAY.fogSun), th = (1 - (.12 + (CLOUDS.cover - .3) * .95)).toFixed(4);

/** One wall of far land. Its picture holds the air between the land and the middle. From an eye nearer to it there is less air, from one further off more: what
 *  isn't air is worth e^(-thickness x metres) as much, wherever on the way the land stands. */
const layer = (w: Wall, picture: string, rows: number, air: string): string => `  if (left > 0.0) {
    let far = (sqrt(along * along + a2 * (${(w.wall ** 2).toFixed(1)} - dot(off, off))) - along) / a2;
    let at = vec3f(off.x + d.x * far, lift + d.y * far, off.y + d.z * far);
    let from_middle = length(at);
    let v = (at.y / from_middle - (${w.low})) / ${(w.high - w.low).toFixed(3)};
    if (v > 0.0 && v < ${w.top.toFixed(2)}) {
      let r = ws_tex(m, $${picture}, vec2f(atan2(at.z, at.x) / 6.2831853, v), ${high(`vec2f(tx, p.ddx_pos.y / ${(w.high - w.low).toFixed(3)}), vec2f(ty, p.ddy_pos.y / ${(w.high - w.low).toFixed(3)})`, nearest(rows / (w.high - w.low)))});
      let thick = .0013 * mix(.3, 1.0, exp(-max(at.y * .5 + ${(w.eye + 10).toFixed(1)}, 0.0) * .012));
      let air = ${air};
      // (the picture repeats, so its foot would show as a thin line along its top; its foot itself runs out into the haze under the horizon)
      let a = r.a * smoothstep(0.0, .03, v)${w.top < .97 ? '' : ' * (1.0 - smoothstep(.97, .985, v))'};
      land += max(air + (r.rgb - air) * exp(thick * (from_middle - far)), vec3f(0.0)) * (a * left);
      left = select(left * (1.0 - a), 0.0, left * (1.0 - a) < .0005);
    }
  }
`;

/** A row of banks. In low graphics with four looks at the picture of the clouds instead of seven: the finest lumps are gone, all others stand where they stood. */
const BANK = /* wgsl */ `fn @bank(m: MaterialRow, d: vec3f, turn: f32, k: f32, base: f32, tall: f32, seed: f32, cover: f32, tilt: f32) -> vec3f {
  let y = (d.y - base) / tall;
  if (y < -.25 || y > 1.25) { return vec3f(0.0); }
  let x = turn * k;
  let swell = @c(m, vec2f(x, seed), @o, @o).a;
  let lump = @c(m, vec2f(x * 3.0, seed + .37), @o, @o).r;
  let head = smoothstep(.42 - cover * .3, .86 - cover * .3, swell + (lump - .5) * .3) * (.6 + .5 * lump);
  if (head < .02) { return vec3f(0.0); }
  let q = vec2f(x, d.y * k * .19);
  let b1 = @c(m, q * 3.0 + vec2f(0.0, seed), @o, @o).g;
  let b2 = @c(m, q * 7.0 + vec2f(seed, .3), @o, @o).g;
  let bil = (b1 - .5) * .3 + (b2 - .5) * .14 + (@c(m, q * 17.0, @o, @o).b - .5) * .05;
  let inside = head * (1.0 + bil * 1.5) + bil * .25 - y;
  let a = smoothstep(0.0, .07, inside) * smoothstep(-.12, .03, y + bil * .3);
  if (a < .004) { return vec3f(0.0); }
  let l = q + vec2f(tilt * .012, .014);
  let ht = clamp(y / max(head, .08), 0.0, 1.0);
  return vec3f(clamp(.36 + ht * .34 + (b1 - @c(m, l * 3.0 + vec2f(0.0, seed), @o, @o).g) * 1.5 + (b2 - @c(m, l * 7.0 + vec2f(seed, .3), @o, @o).g) * .7 + smoothstep(.3, 0.0, inside) * .2, 0.0, 1.0), ht, a);
}
`;
const BANK_LOW = /* wgsl */ `const @h = vec2f(.0078668, 0.0);
fn @bank(m: MaterialRow, d: vec3f, turn: f32, k: f32, base: f32, tall: f32, seed: f32, cover: f32, tilt: f32) -> vec3f {
  let y = (d.y - base) / tall;
  if (y < -.25 || y > 1.25) { return vec3f(0.0); }
  let x = turn * k;
  let swell = @c(m, vec2f(x, seed), @o, @o).a;
  let lump = @c(m, vec2f(x * 3.0, seed + .37), @o, @o).r;
  let head = smoothstep(.42 - cover * .3, .86 - cover * .3, swell + (lump - .5) * .3) * (.6 + .5 * lump);
  if (head < .02) { return vec3f(0.0); }
  if (y > head * 1.37 + .07) { return vec3f(0.0); }
  let q = vec2f(x, d.y * k * .19);
  let b = @c(m, q * 3.0 + vec2f(0.0, seed), @o, @o).gb;
  let bil = (b.x - .5) * .3 + (b.y - .5) * .14;
  let inside = head * (1.0 + bil * 1.5) + bil * .25 - y;
  let a = smoothstep(0.0, .07, inside) * smoothstep(-.12, .03, y + bil * .3);
  if (a < .004) { return vec3f(0.0); }
  let l = q + vec2f(tilt * .012, .014);
  let ht = clamp(y / max(head, .08), 0.0, 1.0);
  let lit = (b - @c(m, l * 3.0 + vec2f(0.0, seed), @o, @o).gb) * vec2f(1.5, .7);
  return vec3f(clamp(.36 + ht * .34 + lit.x + lit.y + smoothstep(.3, 0.0, inside) * .2, 0.0, 1.0), ht, a);
}
`;
/** All clouds. In low graphics each look takes one level of the picture (`@h`: the second, for what repeats three times as often), and the nearest cloud comes first: what it covers isn't worked out. */
const CLOUDS_HIGH = /* wgsl */ `  let reach = 1.0 / max(d.y, .05);
  let cu = d.xz * (reach * .168) + at * .4;
  let gx = p.ddx_pos.xz * (reach * .168);
  let gy = p.ddy_pos.xz * (reach * .168);
  let ci = @c(m, cu * vec2f(1.0, 3.2), gx * 3.0, gy * 3.0).b * @c(m, cu * .37 + .2, gx, gy).a;
  c = mix(c, ${lit} * .9, smoothstep(.34, .66, ci) * .3 * smoothstep(.03, .3, d.y));
  // Two rows of banks beyond the ranges.
  let turn = atan2(d.z, d.x) / 6.2831853 + p.time * .00001;
  let tilt = select(-1.0, 1.0, dot(vec2f(-d.z, d.x), z.sun_dir.xz) > 0.0);
  for (var i = 0; i < 2; i++) {
    let first = i == 0;
    let b = @bank(m, d, turn, select(5.0, 3.0, first), select(0.0, -.03, first), select(.2, .36, first), select(.23, .61, first), ${CLOUDS.cover} + select(0.0, .14, first), tilt);
    if (b.z > 0.0) {
      var k = mix(${shade} * mix(.8, 1.0, b.y), ${lit}, smoothstep(.22, .86, b.x)) + ${fogSun} * (s5 * s * (1.0 - b.z * .6) * .8);
      k = mix(k, mix(${fog}, ${fogSun}, s5 * .6), select(.2, .34, first) + .45 * exp(-h * 11.0));
      c = mix(c, k, b.z * .97);
    }
  }
  // The clouds over the valley, whose shade crosses the ground.
  let up = smoothstep(.1, .32, d.y);
  if (up > 0.0) {
    let k = (420.0 - p.pos.y) / d.y * .00042;
    let uv = p.pos.xz * .00042 + d.xz * k + at;
    let dx = p.ddx_pos.xz * k;
    let dy = p.ddy_pos.xz * k;
    let raw = @c(m, uv, dx, dy).r;
    let bil = @c(m, uv * 3.1 + vec2f(.31, .17) - at * .5, dx * 3.1, dy * 3.1).g;
    let shape = raw + (bil - .5) * .2 + (@c(m, uv * 6.3 - at * 1.7, dx * 6.3, dy * 6.3).b - .5) * .09;
    let thick = smoothstep(${th} - .01, ${th} + .07, shape);
    let side = raw - @c(m, uv + z.sun_dir.xz * .045, dx, dy).r;
    let l = smoothstep(.2, .75, clamp(.78 - smoothstep(${th} + .02, ${th} + .3, shape) * .55 + side * 3.2 + (bil - .5) * .5, 0.0, 1.0));
    c = mix(c, mix(${shade}, ${lit}, l) + ${fogSun} * (pow(s, 10.0) * (1.0 - thick * .6) * .9), thick * up);
  }
`;
const CLOUDS_LOW = /* wgsl */ `  var sum = vec3f(0.0);
  var open = select(1.0, 0.0, d.y < 0.0);
  let up = smoothstep(.1, .32, d.y);
  if (up > 0.0) {
    let uv = p.pos.xz * .00042 + d.xz * ((420.0 - p.pos.y) / d.y * .00042) + at;
    let raw = @c(m, uv, @o, @o).r;
    if (raw > ${th} - .16) {
      let fine = @c(m, uv * 3.1 + vec2f(.31, .17) - at * .5, @h, @o).gb - .5;
      let shape = raw + fine.x * .2 + fine.y * .09;
      let thick = smoothstep(${th} - .01, ${th} + .07, shape);
      if (thick > 0.0) {
        let side = raw - @c(m, uv + z.sun_dir.xz * .045, @o, @o).r;
        let l = smoothstep(.2, .75, clamp(.78 - smoothstep(${th} + .02, ${th} + .3, shape) * .55 + side * 3.2 + fine.x * .5, 0.0, 1.0));
        sum = (mix(${shade}, ${lit}, l) + ${fogSun} * (pow(s, 10.0) * (1.0 - thick * .6) * .9)) * (thick * up);
        open = 1.0 - thick * up;
      }
    }
  }
  let turn = atan2(d.z, d.x) / 6.2831853 + p.time * .00001;
  let tilt = select(-1.0, 1.0, dot(vec2f(-d.z, d.x), z.sun_dir.xz) > 0.0);
  for (var i = 1; i >= 0 && open > .02; i--) {
    let first = i == 0;
    let b = @bank(m, d, turn, select(5.0, 3.0, first), select(0.0, -.03, first), select(.2, .36, first), select(.23, .61, first), ${CLOUDS.cover} + select(0.0, .14, first), tilt);
    if (b.z > 0.0) {
      var k = mix(${shade} * mix(.8, 1.0, b.y), ${lit}, smoothstep(.22, .86, b.x)) + ${fogSun} * (s5 * s * (1.0 - b.z * .6) * .8);
      k = mix(k, mix(${fog}, ${fogSun}, s5 * .6), select(.2, .34, first) + .45 * exp(-h * 11.0));
      sum += k * (b.z * .97 * open);
      open *= 1.0 - b.z * .97;
    }
  }
  if (open > .02 && d.y > .03) {
    let cu = d.xz * (.168 / max(d.y, .05)) + at * .4;
    let ci = @c(m, cu * vec2f(1.0, 3.2), @h, @o).b * @c(m, cu * .37 + .2, @o, @o).a;
    c = mix(c, ${lit} * .9, smoothstep(.34, .66, ci) * .3 * smoothstep(.03, .3, d.y));
  }
  c = sum + c * open;
`;

export const sky = shader({
  name: 'sky', textures: ['clouds', 'ranges', 'hills', 'knolls'],
  code: /* wgsl */ `
const @o = vec2f(0.0);
fn @c(m: MaterialRow, uv: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return ws_tex(m, $clouds, uv, dx, dy); }
${high(BANK, BANK_LOW)}fn surface_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let d = p.nrm;
  let h = max(d.y, 0.0);
  let s = max(dot(d, z.sun_dir.xyz), 0.0);
  let s5 = s * s * s * s * s;
  let haze = mix(${fog}, ${fogSun}, s5 * .75);
  // The far land first, the nearest wall before the others: what one of them covers wholly isn't worked out, neither walls nor clouds.
  // They are painted once with their own snow, forest, light and haze. The clouds, the sun and the blue go by d and stand still; these go by
  // the way from where they were painted to where this look meets their wall.
  let off = p.pos.xz * min(1.0, ${RANGE.out.toFixed(1)} / max(length(p.pos.xz), 1.0));
  let lift = min(p.pos.y, ${RANGE.up.toFixed(1)}) - ${RANGE.eye.toFixed(1)};
  let a2 = max(dot(d.xz, d.xz), .0001);
  let along = dot(off, d.xz);
  let flat = max(d.x * d.x + d.z * d.z, .01) * 6.2831853;
  let tx = (d.x * p.ddx_pos.z - d.z * p.ddx_pos.x) / flat;
  let ty = (d.x * p.ddy_pos.z - d.z * p.ddy_pos.x) / flat;
  var land = vec3f(0.0);
  var left = 1.0;
${layer(KNOLLS, 'knolls', 256, 'haze * vec3f(.85, .92, 1.01)')}${layer(HILLS, 'hills', 256, 'haze * vec3f(.85, .92, 1.01)')}${layer(RANGE, 'ranges', 512, 'haze')}  if (left <= 0.0) { return Surface(land, 1.0, -d, 1.0, vec3f(0.0), 0.0, 1.0); }
  let tz = sqrt(h);
  let zenith = ${v3(DAY.zenith)};
  var c = mix(mix(${v3(DAY.horizon)}, mix(zenith, ${fog}, .55), clamp(tz * 2.2, 0.0, 1.0)), zenith, clamp(tz * 1.6 - .6, 0.0, 1.0));
  c = mix(c, zenith * .8, smoothstep(.5, 1.0, h) * .5);
  c = mix(c, mix(${v3(DAY.horizon)}, ${fogSun}, .6), pow(s, 14.0) * .45 + s * s * s * s * .06);
  c += ${fogSun} * (pow(s, 90.0) * .6 + pow(s, 420.0) * 1.4) + z.sun_col.rgb * (smoothstep(.99965, .9998, s) * 2.2);
  let at = vec2f(${CLOUDS.at[0]} + p.time * ${CLOUDS.drift[0]}, ${CLOUDS.at[1]});
  // High thin streaks, two rows of banks beyond the ranges, and the clouds over the valley, whose shade crosses the ground.
${high(CLOUDS_HIGH, CLOUDS_LOW)}  c = mix(c, haze, exp(-h * 9.0) * .92);
  c = select(c, haze, d.y < 0.0);
  return Surface(land + c * left, 1.0, -d, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
