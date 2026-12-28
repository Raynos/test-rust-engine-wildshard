// The islands: turf, roads and rock. The largest picture share of any shader here.
import { shader } from './common.ts';

export const ground = shader({
  name: 'ground', uses: ['air', 'toon', 'facet'], textures: ['plate', 'wheels'], extra: ['aMat'],
  params: { grass: [0, 0, 0], grass2: [0, 0, 0], rock: [0, 0, 0], rock2: [0, 0, 0], dirt: [0, 0, 0], under: [0, 0, 0], wheelUV: [0, 0, 0, 0] },
  // col = the look from afar, which this shader doesn't read: it paints every pixel itself.
  // uv = tint (+ 2 on iron-rich stones), ao. aMat = rock, path, underside, fringe.
  // Bare rock never has a path. There that value is how much of the sea of cloud lies over it: only the wall round the zone has it (tools/world/src/drop.ts).
  code: /* wgsl */ `
fn @hash1(x: f32) -> f32 { return ws_hash2(vec2f(x, 7.31)); }
fn @field(m: MaterialRow, q: vec3f, n: vec3f, px: f32) -> f32 {
  var a = n * n;
  a = a * a;
  // a side is read only where it has a fiftieth of the look
  a *= step(vec3f(.02 * (a.x + a.y + a.z)), a);
  a = a / max(.001, a.x + a.y + a.z);
  let g = vec2f(px, 0.0);
  var f = 0.0;
  if (a.x > 0.0) { f += ws_tex(m, $plate, q.zy, g, g.yx).g * a.x; }
  if (a.y > 0.0) { f += ws_tex(m, $plate, q.xz, g, g.yx).g * a.y; }
  if (a.z > 0.0) { f += ws_tex(m, $plate, q.xy, g, g.yx).g * a.z; }
  return f;
}
fn @rock(p: PixelIn, m: MaterialRow, q: vec3f, n1: f32, n2: f32, n3: f32, px: f32) -> vec3f {
  let tint = fract(p.uv.x * .5) * 2.0;
  let under = p.extra.z;
  let xz = q.xz;
  let warp = ws_noise2(xz * .045) * 2.6 + n1 * .7 + ws_noise3(q * .21) * .8;
  let cut = 1.82 * sin(xz.x * .051 + xz.y * .029) + 1.34 * sin(xz.y * .039 - xz.x * .024) + .167 * xz.y - .104 * xz.x;
  let strata = (q.y - cut) / 5.45 + (warp - 2.1) * .083 + (n3 - .5) * .048;
  let bed = floor(strata);
  let bf = strata - bed;
  let tone = .35 + .34 * @hash1(bed) + .32 * (n1 - .5);
  let lamina0 = 1.0 - smoothstep(0.0, .07, bf);
  var r = mix($rock2, $rock, .25 + .75 * tone) * ((1.0 - .105 * lamina0) * (.9 + .2 * n3) * (.62 + tint * .76));
  let near = 1.0 - smoothstep(3.0, 16.0, p.dist);
  let fs = q.y * 2.3 + n2 * .9 + warp * 3.0;
  let fine = (1.0 - near * (.24 * (1.0 - smoothstep(0.0, .14, fract(fs))) + .2 * (@hash1(floor(fs) + 91.0) - .5))) * (1.0 + near * .3 * (n2 - .5));
  r *= fine;
  r = mix(r, $under * ((.8 + .4 * n3) * (.74 + .52 * tone) * (1.0 - .17 * lamina0) * fine), under * .9);
  let lip = smoothstep(.714, .92, bf) * (1.0 - smoothstep(.96, 1.0, bf));
  let fold = smoothstep(.02, .21, bf) * (1.0 - smoothstep(.18, .68, bf));
  let mineral = smoothstep(.22, .78, tone * .71 + .38 * n1);
  r *= mix(vec3f(.72, .79, .88), vec3f(1.04, .95, .83), mineral);
  let g = vec2f(px, 0.0);
  let damp = ws_tex(m, $plate, xz * .053 + q.y * .013, g * .053, g.yx * .053).r;
  let deposit = smoothstep(.24, .78, damp + n1 * .28);
  r *= .81 + .12 * smoothstep(.14, .84, bf) + deposit * (lip * .22 - .18 * fold) + .19 * (damp - .52);
  r = mix(r, r * vec3f(.54, .75, .81), smoothstep(.24, .82, under) * (.49 + .51 * (1.0 - tint)));
  let shale = ws_tex(m, $plate, vec2f(dot(xz, vec2f(.058, -.039)), strata * .231), g * .06, g.yx * .06);
  let part = fract(strata + .054 * (shale.g - .5) + .087 * (shale.r - .5));
  let oxide = smoothstep(.21, .75, shale.r + .58 * @hash1(bed + 28.0) - .247);
  let stain = smoothstep(.33, .67, damp * .57 + shale.a * .35 + tone * .22);
  let grade = mix(mix(vec3f(.291, .362, .484), vec3f(.82, .481, .371), oxide), vec3f(1.041, .94, .83), stain * .615);
  let edge = smoothstep(.67, .86, part) * (1.0 - smoothstep(.881, .97, part));
  let seam = 1.0 - smoothstep(.016, .067, abs(part - .621));
  let lace = 1.0 - smoothstep(.016, .151, abs(fract(part * 4.67 + .36 * shale.g + .137 * n3) - .5));
  let size = px * .19;
  let groove = (.176 + .299 * shale.r) * seam * (1.0 - smoothstep(.041, .156, size)) + lace * (.042 + .151 * shale.a) * (1.0 - smoothstep(.018, .072, size));
  r *= grade * (.924 + .26 * (shale.g - .5) + edge * .221 - groove);
  if (p.uv.x >= 2.0) {
    let run = under + .053 * (n3 - .5) + .031 * (shale.r - .5);
    let over = smoothstep(.29, .333, run) * (1.0 - smoothstep(.34, .495, run));
    let dry = clamp(.36 * deposit + .32 * mineral + .44 * shale.g, 0.0, 1.0);
    r *= mix(vec3f(.87, .66, .59), vec3f(1.13, 1.04, .89), dry) * (1.0 - over * (.69 - .38 * n2) + (1.0 - smoothstep(.006, .061, abs(run - .285))) * (.14 + .63 * dry));
    r *= mix(vec3f(1.0), vec3f(.52, .81, .87), smoothstep(.17, .42, run) * smoothstep(.11, .87, shale.r));
  }
  return mix(r, mix(r, $grass * .9, .55), smoothstep(.55, .9, @facet(p).y) * (1.0 - under) * .6 * step(.3, n2));
}
// The sea of cloud as the sky paints it (sky.ts: its two tones, its mist), as one would see it here from the middle of the zone.
fn @veil(col: vec3f, much: f32, q: vec3f, p: PixelIn, z: ZoneRow) -> vec3f {
  let out = normalize(vec3f(p.pos.x, -20.0, p.pos.z));
  let sa = max(0.0, dot(out, z.sun_dir.xyz));
  let day = z.sun_col.rgb / 3.14159;
  let low = smoothstep(12.0, 120.0, -p.pos.y);
  let y = ws_noise3(q * vec3f(.022, .04, .022)) * .6 + ws_noise3(q * vec3f(.06, .1, .06) + 9.0) * .4;
  // At its foot the painted sea goes on behind it: there it has that sea's mean colour, so no edge shows from above.
  let foot = smoothstep(195.0, 225.0, -p.pos.y);
  let top = mix(smoothstep(.36, .62, y), .55, foot);
  let c = mix(vec3f(.34, .275, .52), mix(vec3f(.62, .47, .66), vec3f(1.12, .76, .60), .35 + .65 * mix(smoothstep(.45, .75, y), .5, foot)), top)
    + vec3f(.42, .17, .03) * (sa * sa * top) + day * (pow(sa, 9.0) * .22 * top);
  let mist = @haze(sa) + vec3f(.149, .101, .117) + day * (pow(sa, 7.0) * .28);
  // Its beds and chips come through a little, close by more.
  let thick = smoothstep(0.0, 1.0, much + (ws_noise3(q * vec3f(.21, .5, .21)) - .5) * .5 * much * (1.0 - much) * 4.0);
  return mix(col, mix(c, mist, .35 + .2 * low * (1.0 - foot)), thick * mix(.8, .97, smoothstep(12.0, 70.0, p.dist)));
}
fn surface_ground(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos + vec3f(0.0, 250.0, 0.0);
  let xz = q.xz;
  let mat = p.extra;
  let tint = fract(p.uv.x * .5) * 2.0;
  let px = p.dist * .0013;
  var n = p.nrm;
  let face = @facet(p);
  let n1 = ws_noise2(xz * .23);
  let n2 = ws_noise2(xz * 1.35 + 20.0);
  let n3 = ws_noise3(q * vec3f(.5, 1.4, .5));
  let bare = step(.999, mat.x);
  let rockM = smoothstep(.38, .62, mat.x + (n2 - .5) * .55 * (1.0 - bare));
  let pathM = smoothstep(.35, .6, mat.y + (n2 - .5) * .35);
  let fringe = mat.w;
  var g = mix($grass, $grass2, smoothstep(.38, .78, tint + (n1 - .5) * .35));
  g = mix(g, dot(g, vec3f(.3, .6, .1)) * vec3f(1.38, 1.06, .62), .34) * (.9 + .2 * n2);
  g = mix(g, g * vec3f(.82, .9, .78), fringe * .55);
  var dirt = $dirt * (.92 + .12 * n2);
  dirt *= 1.0 - .06 * smoothstep(.55, .8, ws_noise2(xz * 2.2)) + .03 * smoothstep(.6, .9, ws_noise2(xz * 9.0));
  var albedo = mix(g, dirt, pathM * (1.0 - rockM));
  let shaft = bare * smoothstep(0.0, .25, fringe);
  var vein = 0.0;
  if (rockM > 0.0) {
    var r = @rock(p, m, q, n1, n2, n3, px);
    if (shaft > 0.0) {
      let st = clamp((fringe - .25) / .75, 0.0, 1.0);
      let s2 = q.y * .42 + (n1 * .7 + ws_noise2(xz * .045) * 2.6) * .55;
      let b2 = floor(s2);
      let f2 = 1.0 - smoothstep(0.0, .1, s2 - b2);
      let w = mix($rock2 * .78, $rock * 1.12, @hash1(b2 + 9.0)) * ((1.0 - .34 * f2) * (.8 + .34 * smoothstep(.3, .7, ws_noise2(xz * .55 + 3.0))) * (.9 + .2 * n3));
      r = mix(r, w * mix(vec3f(.6, .66, .92), vec3f(1.3, 1.1, .84), smoothstep(.05, 1.0, st)), shaft);
      vein = step(.7, @hash1(b2 + 51.0)) * f2 * smoothstep(.35, .6, ws_noise2(xz * .16 + b2 * 3.7)) * (.6 + .4 * sin(p.time * 1.2 + b2 * 2.1 + xz.x * .25)) * shaft;
    }
    albedo = mix(albedo, r, rockM);
  }
  let flat = vec2f(px, 0.0);
  if (fringe > 0.0 && mat.x < .999) {
    let tuft = ws_tex(m, $plate, vec2f(xz.x * .76 + xz.y * .61, q.y * .36), flat, flat.yx * .4).g;
    let soil = smoothstep(.078, .521, fringe + .641 * (tuft - .5) + .35 * (n3 - .5));
    albedo = mix(albedo, $dirt * vec3f(.413, .321, .231) * (.42 + .95 * tuft), soil * (1.0 - smoothstep(.77, 1.0, fringe)));
  }
  var ao = p.uv.y;
  let close = (1.0 - smoothstep(22.0, 65.0, p.dist)) * smoothstep(.63, .89, n.y);
  var wash = vec4f(.5);
  if (max(rockM, pathM) < 1.0 || close * pathM > 0.0) { wash = ws_tex(m, $plate, xz * .022, p.ddx_pos.xz * .022, p.ddy_pos.xz * .022); }
  let till = smoothstep(.31, .72, wash.r + .24 * n2 - .11);
  albedo *= mix(mix(vec3f(.40, .71, .57), vec3f(1.02, .83, .46), till), vec3f(1.0), max(rockM, pathM));
  if (close > 0.0) {
    let uv = xz / 8.0;
    let dx = p.ddx_pos.xz / 8.0;
    let dy = p.ddy_pos.xz / 8.0;
    let grain = ws_tex(m, $plate, uv, dx, dy);
    let grit = ws_tex(m, $plate, uv * 2.96 + vec2f(.14, .32), dx * 2.96, dy * 2.96);
    let chip = grain.b - .5;
    let loose = grit.b - .5;
    let body = abs(chip) + abs(loose) * .6;
    let toward = ws_tex(m, $plate, uv + z.sun_dir.xz * .0048, dx, dy);
    let across = ws_tex(m, $plate, uv + vec2f(-z.sun_dir.z, z.sun_dir.x) * .0048, dx, dy);
    let pebble = 1.0 + chip * .93 + loose * .55 + .84 * (abs(chip) - abs(toward.b - .5));
    let mud = smoothstep(.29, .71, grain.r * .8 + wash.r * .28);
    let stones = mix(.6, 1.0, pathM) * close;
    albedo *= mix(vec3f(1.0), mix(vec3f(.56, .45, .41), vec3f(1.15, 1.09, .98), mud), pathM * close * .67);
    albedo *= mix(1.0, pebble + .26 * (grain.g - .5) + .19 * (grit.g - .5), stones);
    if ($wheelUV.z > 0.0 && pathM > 0.0) {
      let c = (xz - $wheelUV.xy + (grit.rg - .5) * .067) * $wheelUV.zw;
      let rut = ws_tex(m, $wheels, c, p.ddx_pos.xz * $wheelUV.zw, p.ddy_pos.xz * $wheelUV.zw).r * pathM * close * smoothstep(.12, .67, 1.0 - body) * (.846 + .33 * grain.g);
      albedo *= 1.0 - rut * vec3f(.42, .52, .55);
    }
    let here = abs(chip) * .74 + .2 * grain.g;
    let slope = (vec2f(abs(toward.b - .5) * .74 + .2 * toward.g, abs(across.b - .5) * .74 + .2 * across.g) - here) / .0384 * .009 * stones;
    let s = clamp(slope, vec2f(-.28), vec2f(.28));
    n = normalize(n - vec3f(z.sun_dir.x * s.x - z.sun_dir.z * s.y, 0.0, z.sun_dir.z * s.x + z.sun_dir.x * s.y));
  }
  let under = mat.z;
  if (rockM > .05) {
    let wall = @field(m, q * .075, n, px * .075);
    let shards = @field(m, q * .29, n, px * .29);
    albedo *= mix(vec3f(1.0), mix(vec3f(.56, .52, .51), vec3f(1.15, 1.09, 1.05), smoothstep(.26, .77, wall * .64 + shards * .36)), rockM);
    let notch = max(0.0, 1.0 - wall * 2.0);
    ao *= 1.0 - .26 * notch * notch * rockM;
    n = normalize(mix(n, mix(face, p.nrm, .62 + .24 * smoothstep(.28, .95, p.nrm.y)), rockM));
  }
  let cliff = rockM * smoothstep(.018, .136, under);
  let shadow = p.sun * (1.0 - cliff * (1.0 - smoothstep(-.089, .127, dot(face, z.sun_dir.xyz))));
  var col = @toon(albedo, n, ao, (1.0 - rockM) * (1.0 - pathM) * .22, shadow, p, z);
  col *= mix(vec3f(1.0), vec3f(1.36, 1.08, .76), pathM * (1.0 - rockM) * (1.0 - shadow));
  let unlit = rockM * (1.0 - smoothstep(-.22, .6, dot(n, z.sun_dir.xyz)) * shadow) * (1.0 - shaft);
  let fill = max(dot(face, normalize(vec3f(-z.sun_dir.x, .55, .35 - z.sun_dir.z))), 0.0);
  col += albedo * vec3f(.74, .5, .56) * (fill * fill * .6 * unlit * ao);
  if (bare * mat.y > 0.0) { col = @veil(col, mat.y, q, p, z); }
  return @end(col + vec3f(.33, 1.425, 1.65) * vein, 1.0, n, p, z);
}`,
});

// One tuft: seven bent blades. uv.y = height 0 to 1; the tint is the turf under it.
export const grass = shader({
  name: 'grass', uses: ['air', 'toon'], maxOffset: 1.6,
  code: /* wgsl */ `
fn move_grass(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let root = v.origin.xz;
  let wd = vec2f(.86, .5);
  let gust = ws_noise2(root * .05 - wd * (v.time * .6));
  let gust2 = ws_noise2(root * .19 - wd * (v.time * 1.5));
  let bend = .1 + gust * gust + gust2 * .22 + sin(v.time * 4.3 + root.x * 1.3 + root.y * 1.7) * .05;
  let t = v.uv.y;
  let s = v.uv.x;
  let off = wd * (bend * t * t * s * .85);
  return vec3f(off.x, -dot(off, off) * .55 / max(s, .05) * t, off.y);
}
fn surface_grass(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = p.uv.y;
  let wd = vec2f(.86, .5);
  let g = ws_noise2(p.pos.xz * .05 - wd * (p.time * .6));
  let base = p.col.rgb;
  var albedo = mix(base * .92, base * 1.22 + vec3f(.03, .035, 0.0), t * t);
  albedo = mix(albedo, albedo * vec3f(1.35, 1.3, .95) + .02, g * g * t * .55);
  let toSun = max(-dot(p.view, z.sun_dir.xyz), 0.0);
  let back = toSun * toSun * t;
  albedo = mix(albedo, dot(albedo, vec3f(.3, .6, .1)) * vec3f(1.5, 1.1, .46), back * .45);
  let n = p.nrm * select(-1.0, 1.0, p.front);
  let sss = (.22 + .4 * t) * mix(.45, 1.0, p.sun) * (1.0 - .35 * back);
  return @end(@toon(albedo, n, mix(.8, 1.0, t), sss, p.sun, p, z), 1.0, n, p, z);
}`,
});

// Leaf cards. col.a = how open the sky is. aLeaf = flex, and petals (0 for none, else 1 + their paleness).
export const canopy = shader({
  name: 'canopy', uses: ['air', 'amb'], textures: ['shoots'], extra: ['aLeaf'], maxOffset: 1.6,
  code: /* wgsl */ `
fn move_canopy(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let wd = vec2f(.86, .5);
  let q = v.pos;
  let wave = v.time * 1.71 - dot(q.xz, wd) * .187;
  let flutter = v.time * 6.6 - q.x * 1.43 + q.z * .84 + q.y;
  let wind = sin(wave) * .42 + .24 * sin(1.78 * wave + q.y * .44) + .134 * sin(flutter);
  let g = v.extra.x;
  return vec3f(wd.x * (.38 + wind), .23 * sin(1.19 * wave) + .157 * sin(flutter), wd.y * (.38 + wind)) * g;
}
fn surface_canopy(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let s = ws_tex(m, $shoots, p.uv, p.ddx_uv, p.ddy_uv);
  let sun = z.sun_col.rgb / 3.14159;
  let dx = p.ddx_uv * vec2f(1280.0, 640.0);
  let dy = p.ddy_uv * vec2f(1280.0, 640.0);
  let lod = .5 * log2(max(.000001, max(dot(dx, dx), dot(dy, dy))));
  let alpha = clamp(s.a * mix(1.0, 1.87, smoothstep(2.4, 5.2, lod)), 0.0, 1.0);
  let raw = p.nrm * select(-1.0, 1.0, p.front);
  let n = normalize(raw + vec3f(0.0, .18, 0.0) + p.nrm * .1);
  let open = p.col.a;
  let l = s.r / max(.32, s.a);
  let dye = s.b / max(.36, s.a);
  var albedo = p.col.rgb * mix(vec3f(.47, .67, .81), vec3f(1.26, 1.16, .81), s.g / max(.43, s.a)) * (.32 + 1.23 * l);
  albedo = mix(albedo, mix(vec3f(.67, .062, .04), vec3f(1.19, .87, .65), p.extra.y - 1.0), smoothstep(.52, .84, dye) * step(.5, p.extra.y));
  albedo = mix(vec3f(.083, .039, .022), albedo, smoothstep(.033, .21, dye));
  let side = dot(n, z.sun_dir.xyz);
  let through = pow(max(0.0, -dot(p.view, z.sun_dir.xyz)), 3.8) * p.sun;
  let key = clamp((side + .49) / 1.49, 0.0, 1.0) * p.sun;
  var c = albedo * (@amb(n, z) * ((.75 + .56 * open) * open) + sun * ((.079 + key * .71) * (.6 + .4 * smoothstep(.28, .87, l))));
  c *= mix(vec3f(.77, .87, .95), vec3f(1.0, 1.0, .98), smoothstep(.28, .76, l));
  c += albedo * vec3f(1.41, 1.08, .28) * (through * (.33 + .83 * l)) + vec3f(.24, .18, .073) * (through * l * l * open);
  c += vec3f(.0533, .0459, .0322) * (max(side, 0.0) * open * p.sun);
  c.b *= .8;
  return @end(c, alpha, n, p, z);
}`,
});
