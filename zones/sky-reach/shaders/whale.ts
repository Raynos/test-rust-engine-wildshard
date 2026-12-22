// Old Mossback, and the pieced sail over Kitewick: two one-off skins.
import { shader } from './common.ts';

// uv = rest z, rest y in metres. aBody = part, distance along it, latitude, chord, as in the room.
// The room bends the tail 5 m; a shader may move a point 2 m, so his beat is gentler here.
export const whale = shader({
  name: 'whale', uses: ['air', 'toon', 'gloss'], textures: ['plate'], extra: ['aBody'], maxOffset: 2,
  code: /* wgsl */ `
fn move_whale(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let part = v.extra.x;
  let t = v.extra.y;
  let beat = v.time * .76;
  let a = max(0.0, (-v.uv.x - 33.0) * .0147);
  let tail = sin(beat - 1.78 * a) * 2.3 * a * a;
  var y = 0.0;
  if (part < .5) { y = tail; }
  else if (part > 1.5 && part < 2.5) { y = tail + sin(v.time * .8 - .46 - t * 1.2) * .5 * t * t; }
  else if (part < 1.5 || abs(part - 4.0) < .5) { y = sin(beat - .4 - t * 1.05) * 1.7 * t; }
  else { y = t * t * sin(v.time * 1.41 - t * 6.0) * 1.2; }
  return vec3f(0.0, clamp(y, -1.95, 1.95), 0.0);
}
fn @line(x: f32, w: f32, px: f32) -> f32 {
  let aa = min(w * .85, px);
  return 1.0 - smoothstep(w - aa * .7, w + aa + .0001, abs(x));
}
fn @marks(q: vec2f, size: f32) -> f32 {
  let c = floor(q);
  let seed = ws_hash2(c);
  let spot = q - c - .5 + .41 * (vec2f(seed, ws_hash2(c + 191.0)) - .5);
  return (1.0 - smoothstep(.55, 1.0, length(spot) / (size * (.27 + .73 * seed)))) * smoothstep(.19, .4, seed);
}
fn surface_whale(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let part = p.extra.x;
  let t = p.extra.y;
  let lat = p.extra.z;
  let along = p.uv.x;
  let s = clamp((72.0 - along) / 166.0, 0.0, 1.0);
  let skin = ws_tex(m, $plate, p.uv * vec2f(.046, .071), p.ddx_uv * .06, p.ddy_uv * .06);
  let fine = ws_tex(m, $plate, p.uv * vec2f(.21, .37) + skin.r * .04, p.ddx_uv * .29, p.ddy_uv * .29);
  let mottled = ws_noise2(p.uv * vec2f(.083, .21)) * .69 + .31 * skin.r;
  let noise = mottled - .5;
  let pore = (fine.g - .48) * .4 + (fine.r - .5) * .27 + (skin.r - .5);
  let ivory = vec3f(.84, .634, .424);
  let river = vec3f(.029, .29, .35);
  let ink = vec3f(.014, .052, .118);
  let gilt = vec3f(.88, .395, .096);
  let px = p.dist * .0013;
  var c = ink;
  var ao = 1.0;
  var flesh = .16;
  var stars = 0.0;
  var band = 0.0;
  var rough = .43;
  if (part < .5) {
    let chest = 1.0 - smoothstep(-.19, .035, lat + .19 + .062 * cos(.134 * along) + .16 * noise + .06 * pore);
    let brow = smoothstep(.31, 1.36, lat + noise * .65);
    c = mix(ink, river, .2 + .45 * smoothstep(.32, .77, mottled + .19 * pore) + .33 * brow);
    let stripe = sin(along * .52 + 1.25 * sin(along * .14) + lat * 4.0 + noise * 1.2);
    c = mix(c, vec3f(.13, .48, .405), .48 * (1.0 - smoothstep(.04, .34, abs(stripe))) * brow);
    c = mix(c, vec3f(.03, .17, .193), .62 * smoothstep(.28, .92, lat));
    c = mix(c, ivory * (.84 + noise * .27), chest);
    let folds = pow(.5 + .5 * cos((lat + 1.5707963) * 47.5), 2.0) * smoothstep(.52, .76, -lat) * smoothstep(.01, .045, s) * (1.0 - smoothstep(.38, .62, s));
    ao -= folds * .39;
    c *= 1.0 - folds * .19;
    let smile = -.411 - .13 * exp(-s * 30.0) + .132 * sin(min(1.0, s / .205) * 3.14159) + .058 * smoothstep(.13, .2, s);
    let lip = (lat - smile) * 15.0;
    let jaw = (1.0 - smoothstep(.173, .216, s)) * smoothstep(.0001, .009, s);
    let mouth = @line(lip, .31, px) * jaw;
    c = mix(c, vec3f(.122, .047, .064), jaw * (1.0 - smoothstep(.16, 1.25, abs(lip))) * .82);
    c = mix(c, vec3f(.021, .008, .023), mouth);
    ao *= 1.0 - mouth * .73;
    c = mix(c, vec3f(.76, .37, .192), @line(lip - .71, .14, px) * jaw * .77);
    let face = smoothstep(.17, .24, s);
    let y = lat + .09 * sin(along * .153) - .12 + .044 * pore;
    let phase = .213 * along + .91 * cos(.076 * along) + .42 * sin(.147 * along);
    let braid = sin(phase);
    let rune = @line(y - .13 * braid, .013, px * .1) * smoothstep(-.91, -.12, cos(.52 * phase))
      + @line(y + .117 * sin(phase + 2.3 + cos(phase * .51)) + .024, .008, px * .1) * smoothstep(-.37, .52, cos(.77 * phase + .95));
    let island = 1.0 - smoothstep(.73, 1.24, abs(y));
    let plane = vec2f(along, lat * clamp(16.0 * (1.0 - smoothstep(.65, 1.0, s)), 4.0, 16.0));
    let freckles = @marks(plane * .71 + .17, .185);
    let fleck = @marks(plane * .318, .158);
    c = mix(c, vec3f(.62, .805, .727), island * smoothstep(-.14, .06, lat) * (.26 * freckles + .58 * fleck));
    c = mix(c, gilt, .87 * face * @line(y - .33 * braid, .019, px * .1) * smoothstep(.13, .7, braid));
    band = face * min(1.0, rune) * island;
    stars = face * island * (.23 * freckles + fleck * max(0.0, .77 + noise)) + (1.0 - smoothstep(.69, 1.0, length(vec2f(y * 13.0, braid * 11.0)))) * face;
    rough = mix(.38, .67, chest);
    flesh += chest * .1;
  } else if (abs(part - 3.0) < .45) {
    c = mix(ink, gilt, smoothstep(.15, .25, abs(smoothstep(.22, .98, t) - .5)));
    band = .46 * smoothstep(.04, .95, t);
    stars = smoothstep(.85, .935, t);
    flesh = .44;
  } else {
    let rim = abs(p.extra.w);
    let count = select(select(10.0, 5.0, part > 4.5), 12.0, part < 1.5);
    let ribs = @line(sin((t * count + .64 * (1.0 - p.extra.w) - 1.07 * t * t) * 3.14159 + noise * .41), .13, px * .5);
    let edge = smoothstep(.77, .94, rim);
    c = mix(mix(ink, river, .24 + .72 * t + .36 * noise), mix(vec3f(.11, .41, .47), ivory, .83 * t), (1.0 - smoothstep(-.09, .38, lat)) * .78);
    c = mix(mix(c, vec3f(.64, .81, .74), ribs * .46 * t), ivory, .77 * edge);
    c = mix(c, gilt, smoothstep(.91, .987, rim) * .86);
    stars = @marks(vec2f(t * 24.0, lat * 3.6), .196) * (1.0 - edge) * smoothstep(.15, .47, t);
    band = @line(rim - .68, .043, px * .2) * smoothstep(.1, .44, t);
    if (part > 4.5) { c = mix(c, gilt, .74 * t); band += ribs * .46; }
    flesh = .22 + .47 * t;
    ao = .75 + .25 * smoothstep(0.0, .29, t);
  }
  c = max(c * vec3f(.99, 1.0, 1.02) + noise * .31 * c + pore * .19 * c, vec3f(0.0));
  let n = p.nrm;
  var lit = @toon(c, n, ao, flesh, p.sun, p, z) + @gloss(n, c, p.sun, ao, 0.0, rough, p, z) * .58;
  let song = pow(max(0.0, cos(p.time * 1.65 + along * .094)), 6.0);
  lit += vec3f(.135, 1.91, 2.58) * ((.45 + .29 * song) * (min(1.0, stars) + .63 * band));
  return @end(lit, 1.0, n, p, z);
}`,
});

export const eye = shader({
  name: 'eye', uses: ['air', 'toon'], params: { side: 1 },
  code: /* wgsl */ `
fn surface_eye(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.uv;
  let slope = -.191 * q.x - .078;
  let h = .75 * sqrt(max(0.0, 1.0 - 2.36 * q.x * q.x));
  let upper = slope + .489 * h + .026;
  let lower = slope - .401 * h - .025;
  let edge = min(upper - q.y, q.y - lower);
  let lid = min(edge, .61 - abs(q.x));
  let weight = 1.0 - smoothstep(.68, .94, abs(q.x));
  let vein = ws_noise2(22.0 * q + ws_noise2(3.0 * q));
  var skin = mix(vec3f(.023, .107, .152), vec3f(.067, .315, .334), ws_noise2(q * 4.7 + vein * .23)) * (.83 + vein * .31);
  skin = mix(skin, vec3f(.028, .044, .08), (1.0 - smoothstep(.41, .71, length(q))) * .65);
  skin = mix(skin, vec3f(.71, .368, .143), (1.0 - smoothstep(.021, .034, abs(edge + .058))) * weight * (1.0 - smoothstep(.53, .655, abs(q.x))) * .71);
  let arc = length(vec2f(q.x * .95, (q.y + .04) * 1.06));
  let line = 1.0 - smoothstep(.009, .026, abs(arc - .685));
  let fleck = (1.0 - smoothstep(.012, .042, abs(arc - .757))) * smoothstep(.39, .88, cos(atan2(q.y + .04, q.x) * 35.0));
  skin = mix(skin, vec3f(.8, .43, .13), (1.0 - smoothstep(.008, .015, abs(arc - .79))) * smoothstep(.13, .63, q.x - q.y * .7));
  skin = mix(skin, vec3f(.014, .007, .022), (1.0 - smoothstep(.02, .091, abs(lid))) * weight);
  let face = @toon(skin, p.nrm, 1.0, .22, p.sun, p, z) + vec3f(.09, 1.22, 1.43) * (smoothstep(-.24, .17, q.x - q.y * .73) * (line + fleck));
  let e = (q - vec2f(-.11, .005)) * vec2f(1.07, .831);
  let d = length(e);
  let angle = atan2(e.y, e.x);
  let ring = 1.0 - smoothstep(.018, .047, abs(d - .369));
  var iris = mix(vec3f(.24, .037, .006), vec3f(.98, .501, .068), ws_noise2(vec2f(angle * 28.0, d * 7.0)) * .62 + sin(angle * 61.0 + ws_noise2(e * 29.0) * .67) * .084 + .23);
  iris = iris * (.71 + .46 * ring - .72 * smoothstep(.419, .477, d)) + vec3f(.84, .42, .079) * ((.12 + .48 * ring) * smoothstep(.04, .37, -e.y));
  var orb = mix(iris, mix(vec3f(.05, .019, .028), vec3f(.535, .326, .167), smoothstep(.008, .13, edge)), smoothstep(.473, .481, d));
  orb = mix(vec3f(.005, .004, .016), orb, smoothstep(.292, .309, d));
  let dim = .4 + .6 * smoothstep(.04, .25, upper - q.y);
  let side = $side;
  var c = orb * (z.sun_col.rgb * (p.sun * .07) + .65) * dim + vec3f(.076, .132, .185) * (smoothstep(-.07, .23, e.y + .26 * e.x * side) * dim);
  c += vec3f(.351, .4485, .4095) * (1.0 - smoothstep(0.0, .018, abs(q.y - lower - .028)));
  c += vec3f(2.98, 2.67, 2.08) * (1.0 - smoothstep(.052, .065, length((e - vec2f(-.142 * side, .082)) * vec2f(.86, 1.2))));
  return @end(mix(face, c, smoothstep(-.009, .009, lid)), 1.0, p.nrm, p, z);
}`,
});

// uv = place in the cutting pattern. aPanel = panel number (0 = plain cloth), sway, light through.
export const sail = shader({
  name: 'sail', uses: ['air', 'toon', 'sway'], textures: ['plate'], extra: ['aPanel'], maxOffset: 1.5,
  code: /* wgsl */ `
fn move_sail(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return @sway(v.pos, v.extra.y, v.time); }
fn @palm(p: vec2f) -> f32 {
  let palm = max(length((p - vec2f(.019, -.132)) * vec2f(1.06, .83)) - .214, -.331 - p.y + .28 * abs(p.x));
  let thumb = length(vec2f(p.x + .239 + .62 * p.y, max(0.0, abs(p.y + .016) - .14))) - .068;
  let x = p.x / (1.0 + .36 * clamp(p.y, 0.0, .52));
  let k = clamp(floor(x / .112 + 2.0), 0.0, 3.0);
  let reach = .438 - .041 * abs(k - 1.0) - .066 * max(k - 2.0, 0.0);
  return min(min(thumb, palm), length(vec2f(x - .112 * (k - 1.5), max(0.0, max(-.072 - p.y, p.y - reach)))) - .039);
}
fn surface_sail(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var c = p.col.rgb;
  var sss = p.extra.z;
  let ao = p.col.a;
  if (p.extra.x > .5) {
    let at = p.uv;
    let st = abs(at);
    let k = vec2f(2.5, 1.6);
    let plate = ws_tex(m, $plate, at * k, p.ddx_uv * k, p.ddy_uv * k);
    let weave = ws_tex(m, $plate, at * vec2f(2.46, 1.65), p.ddx_uv * k, p.ddy_uv * k);
    let px = (abs(p.ddx_uv) + abs(p.ddy_uv)) * vec2f(12.0, 16.0);
    let slub = weave.g - .5;
    c *= .86 + .26 * plate.r + .22 * slub;
    let cols = st * vec2f(12.0, 16.0);
    let x = fract(cols.x + .5) - .5;
    let near = 1.0 - smoothstep(.08, .44, px.x);
    let seam = (1.0 - smoothstep(.004, .012 + .38 * px.x, abs(x))) * near;
    let band = smoothstep(.844, .865, st.y) * (1.0 - smoothstep(.965, .986, st.y)) * (1.0 - smoothstep(.22, .55, px.x));
    let gem = abs(st.y - .911) + abs(x) * .111;
    c = mix(c, vec3f(.148, .025, .048), band * (1.0 - smoothstep(.023, .036, gem))) + vec3f(.71, .34, .066) * ((1.0 - smoothstep(.007, .014, gem)) * band);
    let hem = 1.0 - smoothstep(.004, .01 + .027 * px.y, abs(abs(1.0 - st.y) - .037));
    c += vec3f(.71, .44, .171) * (hem * (.45 + .55 * step(.39, fract(cols.x * 6.0))) * near);
    c = c * (1.0 - seam * .44) + vec3f(.19, .102, .052) * ((1.0 - smoothstep(.002, .016 + .37 * px.x, abs(x - .026))) * near * (.26 + .74 * smoothstep(.3, .62, fract(cols.y * 2.35))));
    sss *= 1.0 - near * .29 * hem - .36 * seam;
    let radius = length(vec2f(st.x, st.y * (1.0 - st.x)) * vec2f(1.0, .78));
    c += vec3f(.37, .206, .054) * (1.0 - smoothstep(.002, .005, abs(radius - .208)));
    if (st.x > .09 && st.x < .585 && st.y > .27 && st.y < .824) {
      let cell = st.x * 12.0;
      let id = floor(cell);
      let a = sin(id * 13.17 + p.extra.x * 2.87);
      var hand = vec2f((fract(cell) - .5) * 1.41, (st.y - .563 - .018 * a - select(select(0.0, -.074, id == 4.0), .093, id == 3.0)) * 10.05);
      hand.x *= sign(a);
      hand *= 1.0 + .147 * cos(id * 2.37 + p.extra.x * .82);
      hand += vec2f(.204, -.174) * a * hand.yx;
      let ink = select(mix(vec3f(.402, .049, .081), vec3f(.047, .265, .266), step(.34, a)), vec3f(.82, .201, .014), (i32(p.extra.x + id) & 3) == 2);
      let mask = (1.0 - smoothstep(-.021, .013, @palm(hand) + slub * .019)) * smoothstep(.19, .419, weave.g);
      c = mix(c, ink, mask * (.748 + .18 * plate.r));
      sss *= 1.0 - .39 * mask;
    }
  }
  return @end(@toon(c, p.nrm, ao, sss, p.sun, p, z), 1.0, p.nrm, p, z);
}`,
});
