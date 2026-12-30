// Water, wind, fire and light in the air: thin things that blend over the picture.
import { shader } from './common.ts';

// The two lakes. extra = depth in metres.
export const water = shader({
  name: 'water', uses: ['air'], extra: ['depth'], maxOffset: .04,
  params: { basin: [0, 0, 0, 0], pier: [0, 0, 0, 0], skiff: [0, 0, 0, 0] },
  code: /* wgsl */ `
fn move_water(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  return vec3f(0.0, .017 * sin(dot(v.pos.xz, vec2f(.86, .5)) * 1.45 - v.time * 2.1) + .012 * sin(dot(v.pos.xz, vec2f(.32, -1.18)) + v.time * 1.81), 0.0);
}
fn @reflected(r: vec3f, q: vec2f, m: MaterialRow, p: PixelIn, z: ZoneRow) -> vec3f {
  let sa = clamp(dot(r, z.sun_dir.xyz), 0.0, 1.0);
  let h = max(0.0, r.y);
  var c = mix(@haze(sa), mix(vec3f(.495, .372, .502), vec3f(1.23, .574, .214), pow(sa, 1.22)), smoothstep(0.0, .12, h));
  c = mix(c, vec3f(.088, .178, .493), smoothstep(.11, .83, h) * (.99 - .37 * sa * sa));
  let u = r.xz / (h + .16) * vec2f(1.69, 2.87) - vec2f(.86, .5) * p.time * .007;
  let cloud = ws_noise2(u) * .69 + ws_noise2(u * 2.79 + .34) * .31;
  c = mix(c, mix(vec3f(.54, .44, .636), vec3f(1.27, .765, .408), sa), .9 * smoothstep(.47, .747, cloud) * smoothstep(.04, .26, h));
  c += z.sun_col.rgb * (.0668 * pow(sa, 17.0) + .14 * pow(sa, 91.0));
  let flat = max(length(r.xz), .003);
  let way = r.xz / flat;
  let lake = $basin.xy - q;
  let d = dot(lake, way);
  let reach = 1.39 * $basin.z;
  let range = d + sqrt(max(0.0, d * d - dot(lake, lake) + reach * reach));
  let shore = q + way * range;
  let bush = ws_noise2(shore * .217) * .68 + .32 * ws_noise2(shore * 1.28);
  let crown = 1.85 + smoothstep(.27, .61, bush) * 5.74 + .46 * bush;
  return mix(mix(vec3f(.087, .096, .191), vec3f(.19, .236, .252), bush), c, smoothstep(-.38, .31, r.y / flat * range - crown));
}
fn @jetty(v: vec2f, m: MaterialRow) -> vec2f { return vec2f(dot(v, vec2f($pier.w, -$pier.z)), dot(v, $pier.zw)); }
fn surface_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos.xz;
  let depth = p.extra.x;
  let wind = vec2f(.86, .5);
  let side = vec2f(-.5, .86);
  let t = p.time;
  let fade = 1.0 - smoothstep(.018, .12, p.dist * .0013 / max(.08, p.view.y));
  let chop = ws_noise2(q * .53 - wind * (t * .22));
  let fizz = ws_noise2(q * 8.0 + chop - t * .43);
  let loose = q + chop * .69;
  var s = wind * (cos(dot(q, wind) * 1.45 - t * 2.1) * .027) + vec2f(.007, -.021) * cos(dot(q, vec2f(.32, -1.18)) + t * 1.81);
  s += (wind + side * .64) * (sin(dot(loose, wind + side * .64) * 3.71 - t * 2.92) * .024);
  s += wind * (sin(dot(loose, wind - side * .12) * 11.42 - t * 4.91) * .032 * fade) + side * (sin(dot(loose, side - wind * .48) * 12.83 + t * 4.32) * .015 * fade);
  s += vec2f(fizz - .5, ws_noise2(q * 7.83 + t * .76) - .5) * (.031 * fade);
  let n = normalize(vec3f(-s.x, 1.0, -s.y));
  let r = reflect(-p.view, n);
  let nv = clamp(dot(n, p.view), 0.0, 1.0);
  let fres = .09 + .86 * pow(1.0 - nv, 5.0);
  let path = depth / max(.46, nv);
  let deep = 1.0 - exp(-path * .75);
  var pool = mix(vec3f(.525, .56, .296), select(vec3f(.053, .537, .454), vec3f(.11, .353, .417), $basin.w < 200.0), smoothstep(.04, .91, path));
  pool = mix(pool, vec3f(.014, .128, .261), smoothstep(1.0, 5.36, path));
  let focus = 1.0 - smoothstep(0.0, .079, abs(ws_noise2(loose * 2.9 + n.xz) - ws_noise2(q * 2.64 - n.xz)));
  pool += vec3f(.15, .197, .114) * (focus * chop * (1.0 - deep) * fade);
  pool *= vec3f(.416, .556, .768) + p.sun * vec3f(.658, .536, .293);
  var c = mix(pool, @reflected(r, q, m, p, z), clamp(fres + .169 * deep, 0.0, 1.0));
  c += z.sun_col.rgb * (.735 * pow(clamp(dot(r, z.sun_dir.xyz), 0.0, 1.0), 510.0) * p.sun);
  if ($basin.w > 200.0) {
    let here = @jetty(q - $pier.xy, m);
    let run = @jetty(r.xz, m) / max(.023, r.y);
    let deck = abs(here + run * .42 - vec2f(0.0, 3.5)) - vec2f(.934, 3.57);
    c = mix(vec3f(.135, .073, .074), c, smoothstep(-.06, .025, max(deck.x, deck.y)));
    let boat = here - $skiff.xy;
    c = mix(c, vec3f(.324, .135, .107), .73 * (1.0 - smoothstep(.93, 1.07, length((boat + run * .336) / $skiff.zw))));
    c = mix(vec3f(.018, .123, .144), c, smoothstep(.9, 1.02, length((boat + run * .15) / $skiff.zw)));
  }
  let lace = abs(depth - .085 - .025 * sin(3.64 * t + chop * 17.0) - .034 * fizz);
  let foam = min(.95, (1.0 - smoothstep(.015, .065, lace)) * (.28 + .54 * fizz));
  c = mix(c, vec3f(.632, .904, .882) * (.61 + .39 * p.sun), foam);
  return @end(c, min(1.0, mix(.36, .94, deep) + .42 * fres + .62 * foam) * step(0.0, depth), n, p, z);
}`,
});

// Ribbons of wind. The normal is the ribbon's own sideways direction.
// uv = metres along, and -BROAD to BROAD across. aRun = phase, whole length.
// The cook weighs a step in uv like a step in metres. From -1 to 1 it cost next to nothing to draw a ribbon's two edges into one
// point. So wide, it leaves out points along the ribbon.
// From 240 m on the engine paints with the light at the points, and all of them lie on the two rims, where there is none: only
// points that the cook had drawn together shone, as a chain of dashes. So out there a ribbon has its mean light all over.
export const BROAD = 256;
export const wind = shader({
  name: 'wind', extra: ['aRun'], maxOffset: .65, params: { colour: [.5, 1.9, 2.3], speed: 1, spire: 0 },
  code: /* wgsl */ `
fn move_wind(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  return v.nrm * (sin(v.uv.x * .11 + v.time * 1.3 + v.extra.x * 6.283) * .6);
}
fn surface_wind(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let u = p.uv.x;
  let x = p.uv.y / ${BROAD}.0;
  let f = fract(u / 46.0 - p.time * $speed / 46.0 + p.extra.x);
  let s = smoothstep(0.0, .5, f) * (1.0 - smoothstep(.62, 1.0, f));
  var a = mix(s * s * (1.0 - x * x), .298, smoothstep(150.0, 240.0, p.dist)) * smoothstep(0.0, 14.0, u) * smoothstep(0.0, 14.0, p.extra.y - u) * smoothstep(1.5, 9.0, p.dist) * .55;
  var hue = $colour;
  if ($spire > 0.0) {
    let across = length(p.view.xz) * p.dist;
    let fine = 1.0 - smoothstep(.012, .063 + p.dist * .002, abs(x - .57));
    let fringe = 1.0 - smoothstep(0.0, .22, abs(x + .38));
    let froth = pow(max(0.0, 1.0 - abs(f - .579) * 7.8), 3.0);
    let response = (.084 + .37 * fine + .041 * fringe + froth * .217) * smoothstep(0.0, $spire * .65, across);
    a *= mix(1.0, response, (1.0 - smoothstep($spire * 1.89, $spire * 4.57, across)) * (.38 + .62 * smoothstep(3.0, 30.0, u)));
    hue = mix(hue, vec3f(2.34, 1.73, .67), smoothstep(.816, .942, p.extra.x) * .94);
  }
  return Surface(hue * a, a, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

// Glow with no edge: lamps' halos (kind 0), light shafts (1), pools on floors (2) and the bridges
// of light (3). extra = kind, then what each needs. With `fades` it is gone by 240 m, where the
// engine's baked look takes over: that has no soft edges, so a shaft of light would be a solid bar.
export const glow = shader({
  name: 'glow', extra: ['aGlow'], params: { fades: 0 },
  code: /* wgsl */ `
fn surface_glow(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let kind = floor(p.extra.x + .5);
  let c = p.col.rgb;
  let v = abs(dot(p.nrm, p.view));
  var a = 1.0;
  var hue = c;
  if (kind < .5) {
    let r2 = 1.0 - v * v;
    a = (exp(-r2 * 5.0) * .5 + exp(-r2 * 40.0) * .5) * smoothstep(1.0, .7, sqrt(r2)) * (1.0 - smoothstep(260.0, 520.0, p.dist));
    a *= .9 + .1 * sin(p.time * 7.0 + p.seed * 40.0);
    hue = c * a;
  } else if (kind < 1.5) {
    hue = c * (v * v * (1.0 - p.uv.y) * smoothstep(0.0, .06, p.uv.y) * (.75 + .25 * sin(p.uv.x * 40.0 + p.time * .3 + p.pos.y * .6)));
  } else if (kind < 2.5) {
    hue = c * pow(max(1.0 - length(p.uv), 0.0), 1.8);
  } else {
    let u = p.uv.x;
    let x = abs(p.uv.y);
    let left = p.extra.y - u;
    let run = select(left, u, p.extra.z > 0.0);
    let edge = smoothstep(.787, .926, x) * (1.0 - smoothstep(.963, 1.0, x));
    let ch = fract((run + .989 * x) * .298 - p.time * .684);
    let chev = smoothstep(0.0, .047, ch) * (1.0 - smoothstep(.101, .238, ch));
    let twin = 1.0 - smoothstep(.009, .04, abs(ch - .259));
    let gold = (1.0 - smoothstep(.006, .029, abs(x - .752))) * smoothstep(.015, .125, fract(u * .69));
    let body = .152 + (.531 * chev + .182 * twin) * (1.0 - x * .64) + .37 * gold;
    a = (edge * 1.19 + body) * (.75 + .25 * ws_noise2(vec2f(u * .6 - p.time * 1.6, p.uv.y * 3.0)));
    a *= smoothstep(0.0, .581, u) * smoothstep(0.0, .581, left) * (1.0 - smoothstep(300.0, 520.0, p.dist) * .6);
    hue = mix(mix(vec3f(.081, 1.237, 1.695), vec3f(1.01, 2.324, 2.415), edge * .751 + chev * .245), vec3f(2.75, 1.14, .18), gold) * a;
  }
  hue *= 1.0 - $fades * smoothstep(150.0, 235.0, p.dist);
  return Surface(hue, clamp(a, 0.0, 1.0), p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

// Living flame. The points already stand in the flame's mean shape; the shader makes it lick.
// uv = angle, heat. extra = height 0 to 1, seed, size in metres, and a spark's rise or, below nothing, a flame's radius.
export const flame = shader({
  name: 'flame', uses: ['air'], extra: ['aFlame'], maxOffset: 1.9,
  code: /* wgsl */ `
fn move_flame(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let h = v.extra.x;
  let seed = v.extra.y;
  let size = v.extra.z;
  if (v.extra.w > 0.0) {
    let life = fract(seed * 4.163 + v.time * (.428 + .11 * sin(seed)));
    return vec3f(size * .4 * sin(seed + life * 2.6) + size * life * life * .5, v.extra.w * (life - .5), size * .4 * cos(seed + life * 2.6));
  }
  // The room's own numbers (world/hearth.ts): a tongue curls, pinches and lifts by the fire's radius, which stands in w, below nothing.
  let radius = -v.extra.w;
  let t = v.time * clamp(1.12 - .108 * size, .63, 1.12);
  let speed = t * 7.8 - 10.02 * h + seed;
  let f = t * 6.7 + seed;
  let around = v.uv.x;
  let pinch = .433 * pow(max(.0005, 1.0 - h), .72) * (.783 + .318 * sin(h * 4.34 + .176)) * (.195 * sin(speed) + .116 * cos(1.688 * speed + 2.0 * around));
  let k = radius * (.049 + .226 * h * h);
  let lift = .544 * (.138 * sin(f) + .119 * cos(1.432 * f + 1.5)) + .062 * sin(t * 8.3 + h * 9.0 + seed);
  return vec3f(sin(speed * .86) * k + cos(around) * pinch * radius, size * h * .8 * lift, cos(speed * .805 + 2.366) * k + sin(around) * pinch * radius);
}
fn surface_flame(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let spark = step(.001, p.extra.w);
  let life = fract(p.extra.y * 4.163 + p.time * (.428 + .11 * sin(p.extra.y)));
  let f = vec2f(p.uv.x * 1.411 + p.extra.y, p.extra.x * 6.12 - 4.973 * p.time);
  let rag = ws_noise2(f + vec2f(.677 * sin(f.y), 0.0)) + .383 * (ws_noise2(2.86 * f) - .5);
  let h = clamp(mix(p.uv.y, .654 - .39 * life, spark) + .287 * (rag - .45), 0.0, 1.0);
  let c = mix(mix(vec3f(1.262, .065, .013), vec3f(2.965, .968, .073), smoothstep(.047, .571, h)), vec3f(5.126, 3.654, 1.183), smoothstep(.523, .926, h));
  let a = mix((1.0 - smoothstep(.77, 1.0, p.extra.x)) * (.511 + .489 * smoothstep(.012, .32, h)), smoothstep(0.0, .194, life) * (1.0 - smoothstep(.41, 1.0, life)), spark);
  return @end(c * mix(.863 + .183 * sin(p.extra.y + p.time * 7.051 + p.extra.x * 4.0), 1.54, spark), a, p.nrm, p, z);
}`,
});

// The storm dragged round the Crown: three shells and a lid.
export const storm = shader({
  name: 'storm', uses: ['air'], params: { layer: 0 },
  code: /* wgsl */ `
fn @roll(q: vec3f) -> f32 { return ws_noise3(q) * .5 + ws_noise3(q * 2.03 + 11.7) * .25 + ws_noise3(q * 4.12 + 35.0) * .125; }
fn surface_storm(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let layer = $layer;
  let y = p.pos.y + 250.0;
  let a = atan2(p.pos.z + 10.0, p.pos.x) + layer * 1.7;
  let q = vec3f(cos(a) * 5.5, y * .045, sin(a) * 5.5);
  let n = @roll(q + vec3f(p.time * .03, -p.time * .012, 0.0));
  let n2 = @roll(q * 2.7 - vec3f(0.0, p.time * .02, p.time * .05));
  let n3 = @roll(p.pos * .09 + vec3f(p.time * .12, layer * 7.0, -p.time * .09));
  let cloud = smoothstep(.28, .72, n * .55 + n2 * .27 + n3 * .18);
  let edge = smoothstep(0.0, .16, p.uv.y) * (1.0 - smoothstep(.72, 1.0, p.uv.y));
  let cell = floor(a * 2.2 + 3.0);
  let beat = p.time * 1.3 + cell * 3.7;
  let flash = step(.93, ws_hash2(vec2f(floor(beat), cell))) * pow(max(0.0, 1.0 - fract(beat) * 2.2), 2.0) * smoothstep(.35, .8, n2);
  var c = mix(vec3f(.1, .055, .17), vec3f(.36, .2, .34), cloud) * (.82 + .18 * ws_noise2(vec2f(a * 60.0, y * .05 + p.time * .6)));
  c += vec3f(1.0, .5, .26) * ((max(0.0, cos(a)) * .5 + .2) * cloud * .42) + vec3f(1.32, 2.16, 2.4) * flash;
  let alpha = edge * .9 * (.55 + .45 * cloud) * (.75 + .25 * step(layer, .5)) * (.55 + .45 * smoothstep(.3, .62, n3));
  return Surface(max(c / z.sun_col.w, vec3f(0.0)), alpha, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** The mist that closes the zone's square below the roads: the sky's own colour just under the horizon, and lower down that of the sea of cloud. It looks at
 * its own place and not at the eye, so near and far show the same. */
export const mist = shader({
  name: 'mist', uses: ['air'], params: { outside: 0 },
  code: /* wgsl */ `
fn surface_mist(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let sa = max(0.0, dot(normalize(vec3f(p.pos.x, -20.0, p.pos.z)), z.sun_dir.xyz));
  let day = z.sun_col.rgb / 3.14159;
  let high = @haze(sa) + vec3f(.149, .101, .117) + day * (pow(sa, 7.0) * .28);
  let heaps = ws_noise2(p.pos.xz * .0095) * .6 + ws_noise2(p.pos.xz * .027 + 7.0) * .4;
  let sea = mix(vec3f(.34, .275, .52), vec3f(.62, .47, .66), mix(.5, heaps, abs(p.nrm.y)));
  // outside: only for eyes beyond the zone's border, full from 60 m on. It needs a shape that keeps its shader at every distance.
  let eye = p.pos + p.view * p.dist;
  let there = clamp((max(abs(eye.x), abs(eye.z)) - 250.0) / 60.0, 0.0, 1.0);
  let grain = fract(52.9829189 * fract(dot(p.px, vec2f(.06711056, .00583715))));
  let alpha = select(1.0, step(grain + .001, there), $outside > .5);
  return @end(mix(high, mix(high, sea, .6), smoothstep(-40.0, -238.0, p.pos.y)), alpha, p.nrm, p, z);
}`,
});
