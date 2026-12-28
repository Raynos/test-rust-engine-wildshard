// The room's evening sky. Nothing in it moves, so src/heaven.ts paints it while the zone is built, in three bands round the horizon, and this looks up the one that a way goes through. (Reckoned
// line by line it took a whole group of shaders, and every shader with a mirror carried it too.)
// And the haze over the whole city (its `hazed`): nothing up to 45 m, then thicker the lower one is, dark where little sky gets in, with the last sun in it and the glow of the streets round it. What burns
// shines through, and for an eye outside the city each house keeps a share of its own.
import { BANDS, DEEP, HIGH, KNEE, OVER } from '../src/heaven.ts';
import { STREETS } from '../src/streets.ts';
import { BRICK, f, HOUR, MIDDLE, shader, SUN, v3 } from './common.ts';

const [LINE, DOWN] = BANDS, per = (k: number): number => { const b = BANDS[k]!; return (1 - 2 * OVER / b.tall) / (b.to - b.from); };
/** height in a picture = angle * x + y */
const row = (k: number): string => { const b = BANDS[k]!; return `vec2f(${f(per(k))}, ${f(OVER / b.tall - b.from * per(k))})`; }, rows = BANDS.map((_, k) => row(k)).join(', ');
const { side, n, across, rim } = STREETS, half = side * n / 2, low = [BRICK.low[0], BRICK.low[1] - MIDDLE, BRICK.low[2]], middle = v3(low.map((v) => v + half));
/** whether a point is on what closes the city's cell from below and from the sides (src/heaven.ts, `DEEP`): there it has the light of the sky already */
export const IS_DEEP = /* wgsl */ `
fn @deep(p: PixelIn) -> bool {
  let out = abs(p.pos.xz) > vec2f(${f(DEEP.side - .2)});
  let in_ = p.nrm.xz * p.pos.xz < vec2f(-200.0);
  return p.pos.y < ${f(DEEP.y + 1)} || (out.x && in_.x) || (out.y && in_.y);
}`;
/** the sky below the horizon, for a point on that */
export const LOW_SKY = /* wgsl */ `
fn @low(p: PixelIn, m: MaterialRow) -> vec3f {
  let d = -p.view;
  let high = asin(clamp(d.y, -1.0, ${f(LINE.to - .01)}));
  let low = high < ${f(DOWN.to)};
  let row = select(${row(0)}, ${row(1)}, low);
  let along = p.ddx_pos - d * dot(p.ddx_pos, d);
  let dot_ = vec2f(length(along) / p.dist * .15915494, 0.0);
  let at = vec2f(atan2(d.z, d.x) * .15915494, high * row.x + row.y);
  let s = ws_tex(m, select($line, $down, low), at, dot_, dot_).rgb;
  return s * (${f(KNEE)} / max(1.0 - max(s.r, max(s.g, s.b)), .05));
}`;
export const sky = shader({
  name: 'sky', uses: ['end'], textures: ['line', 'down', 'high', 'streets'],
  code: IS_DEEP + /* wgsl */ `
fn @block(m: MaterialRow, at: vec2f, k: f32) -> vec4f {
  let row = floor((k + .5) / ${f(across)});
  // until its tile is there a picture gives (.5, .5, .5, 1), which would be white far off: then what the outer streets have on average
  let s = ws_tex(m, $streets, (vec2f(k - row * ${f(across)}, row) * ${f(rim)} + 1.0 + at) / vec2f(${f(across * rim)}, ${f(n / across * rim)}), vec2f(0.0), vec2f(0.0));
  return select(s, vec4f(.08, .06, .04, .7), s.b == .5);
}
fn haze_sky(light: vec3f, p: PixelIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  // The rock right on the border (src/edges.ts) looks outwards, so only an eye in another zone sees it, and over most of them it's day: its own dusk
  // is brought up to daylight, and the higher, the more it goes over into the blue of a far mountain. (Nothing says here what light the eye's zone has)
  if (max(p.pos.x * p.nrm.x, p.pos.z * p.nrm.z) > 250.002) { return mix(light * vec3f(7.6, 8.1, 6.9), vec3f(.33, .45, .62), p.pos.y * .0048); }
  let long = p.dist - 45.0;
  if (long <= 0.0 || @deep(p)) { return light; }
  let d = -p.view;
  let eye = p.pos + p.view * p.dist;
  let thick = max(.001, .0085 * exp(max((p.pos.y + eye.y) * .5 + ${f(MIDDLE - 120)}, 0.0) * ${f(-Math.LN2 / 130)}));
  // the streets nearest to what one sees, some metres before the wall
  let g = clamp((p.pos + p.view * min(p.dist * .3, 12.0) - ${v3(low)}) / ${f(side)}, vec3f(.5), vec3f(${f(n - .51)}));
  let k = floor(g.y - .5);
  let round_ = mix(@block(m, g.xz, k), @block(m, g.xz, k + 1.0), g.y - .5 - k);
  let off = abs(p.pos - ${middle}) - ${f(half)};
  let own = 1.0 - smoothstep(0.0, 8.0, max(off.x, max(off.y, off.z)));
  let outside = smoothstep(0.0, 60.0, length(max(abs(eye - ${middle}) - ${f(half)}, vec3f(0.0))));
  let last = ${v3(HOUR.glow)} * (pow(max(dot(d, ${SUN}), 0.0), 5.0) * mix(.45, .15, own));
  let under = ${v3(HOUR.under)};
  let skyline = ${v3(HOUR.skyline)};
  let open = (mix(under * mix(.5, 1.25, smoothstep(-.42, -.05, d.y)), skyline, smoothstep(-.09, .14, d.y)) + last) * mix(1.0, .45, own);
  let shut = (mix(under, skyline, smoothstep(-.25, .2, d.y)) + last) * .36;
  let left = mix(.3 * outside * own, 1.0, exp(-long * thick));
  let cool = mix(vec3f(1.0), vec3f(.72, .92, 1.3), (1.0 - left) * (1.0 - round_.a * .7));
  let air = mix(shut, open, round_.a) * cool + round_.rgb * round_.rgb * ${f(HOUR.most * .08 * HOUR.thrown)};
  return mix(air, light, mix(left, sqrt(left), smoothstep(1.0, 3.0, max(light.r, max(light.g, light.b)))));
}
fn surface_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let d = normalize(p.nrm);
  let high = asin(clamp(d.y, -1.0, 1.0));
  let which = select(select(2u, 0u, high < ${f(LINE.to)}), 1u, high < ${f(DOWN.to)});
  let row = array<vec2f, 3>(${rows})[which];
  // (by its own angle a way knows how large a dot is: along the picture's edge the turn jumps)
  let dot_ = vec2f(length(p.ddx_pos) * .15915494, 0.0);
  let kept = ws_tex(m, which, vec2f(atan2(d.z, d.x) * .15915494, high * row.x + row.y), dot_, dot_).rgb;
  let s = select(kept, kept * ${v3(HIGH.span)} + ${v3(HIGH.low)}, which == 2u);
  return @end(s * (${f(KNEE)} / max(1.0 - max(s.r, max(s.g, s.b)), .05)), d);
}`,
});
