// How the people of the Reach are coloured: that game's own light and its sums for linen, skin, hair, eyes, hide, timber
// and brass. It has all of its light itself, as everything else in this zone has, so it is given to the engine as light.
//
// A corner's kind, without its lowest bit: 32 times what it is (0 painted or worn, 2 stone, 4 it glows, 7 metal), and what
// it is made of: 4-15 timber, 16 linen, 17 skin, 18 hair, 19 an eye, 20 hide, 21 a lip, 22 the front of an eye, 23 a lens,
// 29-31 needlework. Its colour is as the eye sees it, with the light that gets into its folds beside it. stuff.x: across
// the garment, stuff.y: the light it gives off, an eighth of it, stuff.z: along the garment, or what shines through.
const SUN = vec3f(3.23, 2.04, 0.99);
const AMB_SKY = vec3f(0.244, 0.263, 0.456);
const AMB_GROUND = vec3f(0.296, 0.161, 0.239);
const AMB_SIDE = vec3f(0.091, 0.052, 0.095);
const FAR_SUN = vec3f(1.05, 0.51, 0.275);
const FAR_AWAY = vec3f(0.382, 0.302, 0.57);
const WHOLE = vec4f(0.0, 0.0, 1.0, 1.0);

var<private> ddx_rest: vec3f;
var<private> ddy_rest: vec3f;
// One look at the plate, at a place that is a sum of the resting body's x, y and z.
fn plate(b: BodyIn, u: vec3f, v: vec3f, off: vec2f) -> vec4f {
  var c = b;
  c.du = vec2f(dot(ddx_rest, u), dot(ddx_rest, v));
  c.dv = vec2f(dot(ddy_rest, u), dot(ddy_rest, v));
  return body_picture(c, vec2f(dot(b.rest, u), dot(b.rest, v)) + off, WHOLE, vec2f(1.0));
}
fn h31(q: vec3f) -> f32 {
  var p = fract(q * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
fn cloud3(p: vec3f) -> f32 {
  let i = floor(p);
  let t = fract(p);
  let f = t * t * (3.0 - 2.0 * t);
  let o = vec2f(0.0, 1.0);
  let low = mix(mix(h31(i), h31(i + o.yxx), f.x), mix(h31(i + o.xyx), h31(i + o.yyx), f.x), f.y);
  let high = mix(mix(h31(i + o.xxy), h31(i + o.yxy), f.x), mix(h31(i + o.xyy), h31(i + o.yyy), f.x), f.y);
  return mix(low, high, f.z);
}

fn ambient(n: vec3f, to_sun: vec3f) -> vec3f {
  let a = mix(AMB_GROUND, AMB_SKY, smoothstep(0.1, 0.95, n.y * 0.5 + 0.5)) + AMB_SIDE * (1.0 - abs(n.y));
  return a + SUN * (0.045 * max(dot(n.xz, normalize(to_sun.xz)), 0.0));
}
fn toon(albedo: vec3f, n: vec3f, ao: f32, sss: f32, given: f32, b: BodyIn) -> vec3f {
  let ndl = dot(n, b.to_sun);
  let day = max(ndl, 0.0);
  let band = smoothstep(0.02, 0.14, ndl) * 0.55 + smoothstep(0.42, 0.6, ndl) * 0.45;
  let lit = mix(day, 0.12 * smoothstep(-0.22, 0.6, ndl) + 0.76 * band, 0.32) * b.sun;
  var col = albedo * (ambient(n, b.to_sun) * ao + SUN * lit);
  let to_sun = max(-dot(b.to_eye, b.to_sun), 0.0);
  let round = clamp((ndl + 0.38) / 1.38, 0.0, 1.0) - day;
  var fill = AMB_SKY * 0.55 + AMB_GROUND * 0.6;
  fill = mix(fill, vec3f(dot(fill, vec3f(0.2126, 0.7152, 0.0722))), 0.7);
  col += (albedo * SUN * (round * 0.35) + mix(albedo, sqrt(albedo), 0.22) * fill * 0.75) * (sss * ao);
  col += albedo * SUN * (sss * (0.09 + 0.79 * to_sun * to_sun) * (0.32 + 0.68 * b.sun));
  let edge = 1.0 - max(dot(n, b.to_eye), 0.0);
  let fr = edge * edge * edge * edge;
  col += vec3f(0.25, 0.134, 0.052) * (fr * b.sun * smoothstep(-0.14, 0.54, ndl) * (0.46 + to_sun));
  col += SUN * (albedo * 0.6 + 0.1) * (fr * (0.2 + 0.8 * to_sun) * (0.3 + 0.7 * b.sun) * smoothstep(-0.5, 0.2, n.y) * 0.3);
  return col + albedo * given;
}
// Varnish and metal: one sun, and strips of sky, bright horizon and dark deck.
fn gloss(n: vec3f, base: vec3f, ao: f32, metal: f32, rough: f32, round: f32, b: BodyIn) -> vec3f {
  let h = normalize(b.to_eye + b.to_sun);
  let nl = max(0.0, dot(n, b.to_sun));
  let nh = max(0.0, dot(n, h));
  let nv = max(0.02, dot(n, b.to_eye));
  let r = min(1.0, rough + min(0.32, round));
  let a2 = r * r * r * r;
  let t = nh * nh * (a2 - 1.0) + 1.0;
  let spread = a2 / (3.14159 * t * t + 0.00001) * 0.5 / max(0.001, mix(2.0 * nl * nv, nl + nv, r * r));
  let f0 = mix(vec3f(0.035), mix(base, sqrt(base), 0.46), metal);
  let grazing = pow(max(0.0, 1.0 - max(0.0, dot(h, b.to_eye))), 5.0);
  let spec = min(vec3f(5.0), (f0 + (1.0 - f0) * grazing) * SUN * (spread * nl)) * b.sun;
  let way = reflect(-b.to_eye, n);
  let horizon = 1.0 - smoothstep(0.05, 0.21 + r * 0.22, abs(way.y - 0.1));
  let room = mix(AMB_GROUND * 0.62, AMB_SKY * 1.16, smoothstep(-0.19, 0.28, way.y)) + horizon * mix(FAR_AWAY * 0.47, FAR_SUN * 0.91, max(dot(way, b.to_sun), 0.0));
  return spec + room * (f0 + (max(vec3f(1.0 - r), f0) - f0) * pow(1.0 - min(1.0, nv), 5.0)) * (ao * 0.92);
}

fn line(sdf: f32, band: f32, aa: f32) -> f32 { return 1.0 - smoothstep(band - aa, band + aa, abs(sdf)); }
// Below `at` all, above it nothing.
fn under(v: f32, at: f32, aa: f32) -> f32 { return 1.0 - smoothstep(at - aa, at + aa, v); }
// Selvedge, satin stitch and inlaid silk. Gives the dyed colour, and beside it how much of it is silk.
fn needlework(dye: vec3f, cut: u32, uv: vec2f, scale2: vec2f, yarn: vec4f) -> vec4f {
  let ribbon = cut == 29u;
  let t = uv.y;
  let x = abs(uv.x - 0.5);
  let ratio = select(1.0, 0.167, ribbon);
  let aa = max(0.00048, 0.57 * max(scale2.x * ratio, scale2.y));
  let fine = 1.0 - smoothstep(0.002, 0.011, aa);
  let body = 1.0 - smoothstep(0.018, 0.055, aa);
  let seam = min((0.5 - x) * ratio, 1.0 - t);
  let border = select(0.013, 0.005, ribbon);
  let threads = under(seam, border, aa);
  let piping = line(seam, select(0.004, 0.002, ribbon), aa);
  let inner = line(seam - border * 2.25, 0.00185, aa);
  let metal = vec3f(0.96, 0.54, 0.172);
  let lit = vec3f(1.0, 0.792, 0.423);
  let dark = vec3f(0.048, 0.017, 0.043);
  let teal = vec3f(0.04, 0.356, 0.387);
  var gilded = 0.0;
  var ink = dye;
  if (ribbon) {
    // A kite, its long trailing line and two banks of upward strokes.
    let zig = t - 0.86 + x * 0.121;
    let hem = line(zig, 0.018, aa) + line(zig + 0.046, 0.003, aa) * fine;
    let gem = abs(t - 0.719) * 0.68 + x * ratio;
    let wire = line(gem - 0.035, 0.0045, aa);
    let diamond = under(gem, 0.018, aa);
    let tail = line(x * ratio, 0.0017, aa) * (1.0 - smoothstep(0.664, 0.679, t)) * smoothstep(0.38, 0.615, t);
    let star = line(abs(t - 0.578) * 0.56 + x * 0.167, 0.01, aa);
    gilded = clamp(hem + wire + star + diamond + tail * fine, 0.0, 1.0);
    ink = mix(ink, ink * 0.55 + 0.45 * dark, 1.0 - smoothstep(0.021, 0.027, abs(zig - 0.009)));
    ink = mix(ink, teal, under(gem, 0.031, aa));
    ink = mix(ink, mix(metal, lit, clamp(wire + diamond, 0.0, 1.0)), gilded);
    ink = mix(ink, metal, 0.76 * line(t - 0.943, 0.009, aa));
  } else if (cut == 30u) {
    // The old wardens' sign: a rising sun between swept feathers of brass.
    let radial = length(vec2f(x, t - 0.415));
    let coin = under(radial, 0.089, aa);
    let seal = line(radial - 0.1, 0.006, aa) + line(radial - 0.118, 0.0028, aa) * fine;
    let crown = abs(t - 0.409) * 0.54 + x;
    let jewel = under(crown, 0.056, aa);
    let pin = line(crown - 0.044, 0.0075, aa);
    let u = clamp((x - 0.074) / 0.338, 0.0, 1.0);
    let fan = (t - 0.385 + 0.196 * u * u) / (0.21 - 0.074 * u);
    let blades = fract(fan * 4.0);
    let span = smoothstep(0.062, 0.121, x) * (1.0 - smoothstep(0.82, 0.89, u + 0.31 * fan));
    let feather = span * under(abs(blades - 0.5), 0.429, aa * 12.0);
    let wings = feather * smoothstep(-0.016, 0.016, fan) * (1.0 - smoothstep(0.974, 1.02, fan));
    let keel = line(abs(t - 0.595) * 0.68 + 1.51 * x - 0.069, 0.007, aa);
    let rule = line(x, 0.0028, aa) * smoothstep(0.686, 0.72, t) * (1.0 - smoothstep(0.75, 0.79, t));
    let tip = t - 0.885 + x * 0.22;
    let braid = line(tip, 0.013, aa) + line(tip + 0.043, 0.003, aa) * fine;
    let stars = abs(fract(x * 10.0 + 0.5) - 0.5) * 0.1 + abs(tip - 0.062);
    let clasp = under(stars, 0.026, aa);
    ink = mix(ink, teal, clamp(0.53 * coin + 0.57 * clasp, 0.0, 1.0));
    ink = mix(ink, mix(metal, lit, 0.2 + 0.68 * blades), wings);
    ink = mix(ink, mix(metal, lit, jewel), clamp(braid + seal + keel + rule * fine + jewel, 0.0, 1.0));
    ink = mix(ink, teal, under(crown, 0.026, aa));
    ink = mix(ink, lit, clamp(line(stars - 0.028, 0.004, aa) + pin, 0.0, 1.0));
    gilded = clamp(keel + wings + seal + braid + pin, 0.0, 1.0);
  } else {
    // A robe pieced by hand: blocks cut in half, turned and sewn round an ochre star on blue.
    let p = vec2f((uv.x - 0.5) * 8.0, (t - 0.47) * 6.0);
    let cell = floor(p);
    var q = fract(p);
    let sum = dot(cell, vec2f(3.0, 5.0));
    let roll = sum - 7.0 * floor(sum / 7.0);
    let a = select(select(vec3f(0.64, 0.19, 0.094), vec3f(0.32, 0.079, 0.105), roll < 4.0), teal, roll < 2.0);
    if (fract((cell.x + cell.y) * 0.5) < 0.25) { q.x = 1.0 - q.x; }
    let edge = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y));
    let star = abs(q.x - 0.5) + abs(q.y - 0.5);
    var tile = mix(a, select(dye, vec3f(0.092, 0.19, 0.256), roll < 3.0), smoothstep(-aa * 6.0, aa * 6.0, q.x - q.y));
    tile = mix(tile, lit, 0.77 * line(star - 0.34, 0.028, aa * 7.0));
    tile = mix(tile, metal, 0.76 * under(star, 0.121, aa * 6.0));
    ink = mix(dye * 0.77, tile, 1.0 - smoothstep(0.011, 0.037, aa));
    ink *= 1.0 - fine * (0.29 * line(edge, 0.023, aa * 6.0) + 0.14 * line(abs(q.x - q.y), 0.028, aa * 6.0));
    gilded = line(min(1.0 - t, 0.5 - x) - 0.069, 0.016, aa);
    ink = mix(ink, metal, gilded);
  }
  ink = mix(ink, mix(dark, metal, piping), threads);
  ink = mix(ink, lit, 0.74 * inner * fine);
  let sheen = clamp(gilded + piping + inner * fine, 0.0, 1.0);
  return vec4f(mix(dye, ink * (0.94 + 0.15 * yarn.r), body), sheen * body);
}

fn body_look(b: BodyIn) -> BodyOut {
  ddx_rest = dpdx(b.rest);
  ddy_rest = dpdy(b.rest);
  let wide = fwidth(b.stuff.xz);
  let bend = dot(fwidth(b.nrm), vec3f(0.36));
  let ddx_pos = -dpdx(b.to_eye * b.dist);
  let ddy_pos = -dpdy(b.to_eye * b.dist);
  // The way the resting surface looks: the plate lies on it as on the side of a box.
  let across = abs(cross(ddx_rest, ddy_rest));

  let made = b.kind >> 1u;
  let what = made >> 5u;
  let stuff = made & 31u;
  let ao = clamp(b.colour.a, 0.0, 1.0);
  let near = 1.0 - smoothstep(16.0, 54.0, b.dist);
  let p = b.rest;
  let sewn = what == 0u && stuff >= 29u;
  let sss = select(b.stuff.z, 0.32, sewn);
  var given = b.stuff.y * 8.0;
  var albedo = pow(clamp(b.colour.rgb, vec3f(0.0), vec3f(1.0)), vec3f(2.2));
  var rough = 0.79;
  var shine = 0.17;

  var U = vec3f(1.0, 0.0, 0.0);
  var V = vec3f(0.0, 1.0, 0.0);
  if (across.y > max(across.x, across.z)) { V = vec3f(0.0, 0.0, 1.0); } else if (across.x > across.z) { U = vec3f(0.0, 0.0, 1.0); }
  var detail = plate(b, U * 0.37, V * 0.37, vec2f(0.0));
  if (sewn) {
    let k = select(vec2f(0.69, 0.81), vec2f(0.13, 0.86), stuff == 29u) * 0.37;
    var c = b;
    c.du = vec2f(wide.x * k.x, 0.0);
    c.dv = vec2f(0.0, wide.y * k.y);
    detail = body_picture(c, b.stuff.xz * k, WHOLE, vec2f(1.0));
  }
  // What stands up from the surface, and by how much. Its slope is taken below, for all alike.
  var high = 0.0;
  var amp = 0.0;
  if (what == 0u && stuff >= 4u && stuff < 16u) {
    let grain = stuff >> 2u;
    var u = p.x; var v = select(p.z, p.y, across.z > across.y); var gu = vec3f(1.0, 0.0, 0.0); var gv = select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), across.z > across.y); var cap = across.x;
    if (grain == 2u) { gu = vec3f(0.0, 1.0, 0.0); gv = select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), across.z > across.x); cap = across.y; }
    if (grain == 3u) { gu = vec3f(0.0, 0.0, 1.0); gv = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 1.0, 0.0), across.x > across.y); cap = across.z; }
    let off = 0.52 * dot(b.colour.rgb, vec3f(0.18, 0.35, 0.52));
    let wood = plate(b, gu * 0.3, gv * 0.68, vec2f(off));
    let split = plate(b, gu * 0.213, gv * 1.6184, vec2f(off) * vec2f(0.71, 2.38) + 0.19);
    var streak = (wood.a - 0.53) * 0.85 + (split.a - 0.53) * 0.51 + 0.22 * (wood.r - 0.5);
    streak = mix(streak, (detail.g - 0.5) * 0.68, smoothstep(0.82, 0.97, cap / max(length(across), 1e-12)));
    let polish = smoothstep(0.61, 0.82, wood.r + 0.2 * wood.g);
    albedo *= 1.0 + streak * near;
    albedo = mix(albedo, albedo * vec3f(1.09, 1.04, 0.91) + vec3f(0.021, 0.014, 0.005), polish * near);
    rough = mix(0.68, 0.4, polish); shine = 0.57; high = streak; amp = 0.0026;
  } else if (what == 0u && (stuff == 16u || sewn)) {
    var silk = 0.0;
    if (sewn) { let n = needlework(albedo, stuff, b.stuff.xz, wide, detail); albedo = mix(albedo, n.rgb, near); silk = n.a; }
    // Hand-woven linen. Its threads stop before they could shimmer; the large slubs stay.
    let grid = select(vec2f(dot(p, U), dot(p, V)), b.stuff.xz, sewn) * 246.0;
    let step = select(vec2f(abs(dot(ddx_rest, U)) + abs(dot(ddy_rest, U)), abs(dot(ddx_rest, V)) + abs(dot(ddy_rest, V))), wide, sewn) * 246.0;
    let weave = sin(6.283185 * (grid + detail.r * 0.24)) * (1.0 - smoothstep(vec2f(0.2), vec2f(0.49), step));
    let flax = (detail.g * 0.48 + detail.a * 0.52 - 0.5) * 0.36 + 0.055 * weave.x + 0.045 * weave.y;
    albedo *= 1.0 + flax * near;
    rough = 0.81 - silk * 0.32; shine = 0.26 + silk * 0.31; high = flax; amp = 0.00062;
  } else if (what == 0u && (stuff == 17u || stuff == 21u)) {
    let pore = plate(b, U * 2.1, V * 2.1, vec2f(0.0)).g - 0.5;
    albedo *= 1.0 + near * (0.067 * pore + 0.058 * (plate(b, U * 0.62, V * 0.62, vec2f(0.08)).r - 0.5));
    rough = select(0.37, 0.55, stuff == 17u); shine = select(0.58, 0.47, stuff == 17u); high = pore; amp = 0.000106;
  } else if (what == 0u && stuff == 18u) {
    let fibre = plate(b, vec3f(0.0, 1.0, 0.21) * 0.57, vec3f(1.0, 0.0, 0.42) * 6.54, vec2f(0.0, 0.03924 * sin(p.y * 43.0 + p.x * 23.0)));
    let tuft = (fibre.a - 0.49) * 0.97 + (detail.g - 0.5) * 0.16;
    albedo *= 1.0 + tuft * near;
    rough = 0.39; shine = 0.56; high = tuft; amp = 0.00068;
  } else if (what == 0u && stuff == 20u) {
    let hide = (detail.g - 0.5) * 0.55 + (detail.r - 0.5) * 0.57;
    albedo *= 1.0 + near * hide;
    rough = 0.56 + 0.21 * hide; shine = 0.68; high = hide; amp = 0.001;
  } else if (what == 0u && stuff >= 19u && stuff <= 23u) {
    rough = 0.19; shine = 0.15;
  } else if (what == 0u) {
    albedo *= 1.0 + ((detail.r - 0.54) * 0.28 + (detail.g - 0.5) * 0.36) * near;
    high = detail.g - 0.5; amp = 0.0018;
  } else if (what == 4u) {
    given *= mix(1.0, 0.78 + detail.r * 0.33 + 0.12 * detail.g, step(0.001, near));
    rough = 0.29; shine = 0.44;
  } else if (what == 7u) {
    let worn = smoothstep(0.45, 0.82, detail.g + detail.r * 0.21);
    rough = 0.25 + 0.36 * worn; shine = 1.04; albedo *= 1.0 - 0.22 * worn; high = detail.g; amp = 0.0007;
  }
  if (what == 0u) { albedo *= 0.93 + 0.14 * cloud3(p * 2.2); }

  // The slope of what stands up, on whatever way the surface looks.
  let hx = dpdx(high);
  let hy = dpdy(high);
  var N = normalize(b.nrm);
  let s = cross(ddy_pos, N);
  let r = cross(N, ddx_pos);
  let d = dot(ddx_pos, s);
  let g = sign(d) * (hx * s + hy * r) * (amp * near / max(1e-7, abs(d)));
  N = normalize(N - clamp(g, vec3f(-0.28), vec3f(0.28)));

  albedo = max(albedo, vec3f(0.0));
  let metal = select(0.0, 1.0, what == 7u);
  var col = toon(albedo, N, ao, sss, given, b);
  let ndl = dot(N, b.to_sun);
  let nv = clamp(dot(N, b.to_eye), 0.0, 1.0);
  let half_way = normalize(b.to_eye + b.to_sun);
  let nh = max(0.0, dot(N, half_way));
  let bright = gloss(N, albedo, ao, metal, rough, bend, b);
  col = col * (1.0 - 0.53 * metal) + bright * shine * max(near, metal);
  // The way one looks, for what hangs on it: x to the right, y up, z to the eye.
  let right = normalize(cross(vec3f(0.0, 1.0, 0.0), b.to_eye) + vec3f(1e-5, 0.0, 0.0));
  let up = cross(b.to_eye, right);
  if (what == 0u && (stuff == 17u || stuff == 21u)) {
    // A warm, wide red edge of the shade, and enough of the sky to read a face against the sun.
    let radius = vec3f(0.35, 0.2, 0.13);
    let scatter = clamp((ndl + radius) / (1.0 + radius), vec3f(0.0), vec3f(1.0));
    let key = mix(SUN, vec3f(1.62, 1.44, 1.36), 0.3);
    let fill = mix(ambient(N, b.to_sun), vec3f(0.34, 0.33, 0.41), 0.26) + vec3f(0.043, 0.042, 0.047) * nv;
    let roll = pow(1.0 - nv, 3.0);
    var flesh = albedo * (fill * 0.9 + 0.63 * key * scatter * b.sun) * ao;
    flesh += vec3f(1.0, 0.56, 0.36) * (0.044 * max(0.0, 1.0 - ndl * ndl) * b.sun * ao);
    flesh += SUN * (roll * (0.025 + smoothstep(-0.3, 0.35, ndl) * 0.2) * (0.12 + 0.88 * b.sun));
    // What the pale road and the open sky beside the lens give back to a face.
    let close = (1.0 - smoothstep(2.5, 7.5, b.dist)) * smoothstep(1.38, 1.53, p.y);
    let vn = vec3f(dot(N, right), dot(N, up), dot(N, b.to_eye));
    let wrap = max(0.0, dot(vn, vec3f(-0.71, 0.54, 0.454)) + 0.12);
    var back = albedo * vec3f(0.34, 0.27, 0.23) * wrap * wrap;
    back += vec3f(0.051, 0.037, 0.03) * pow(max(0.0, dot(vn, vec3f(-0.38, 0.34, 0.86))), 26.0);
    back += vec3f(0.24, 0.163, 0.105) * (pow(1.0 - nv, 2.2) * max(0.0, dot(vn, vec3f(0.78, 0.49, -0.39))));
    back += vec3f(0.051, 0.019, 0.017) * max(0.0, -vn.y - 0.42);
    flesh += close * ao * back;
    col = mix(col, flesh, 0.94 * near) + bright * near * shine;
  } else if (what == 0u && stuff == 18u) {
    let sky = pow(max(0.0, dot(N, normalize(b.to_eye + vec3f(-0.2, 0.89, 0.4)))), 9.0);
    let halo = pow(1.0 - nv, 2.8) * smoothstep(-0.48, 0.29, ndl) * (0.13 + 0.87 * b.sun);
    let sheen = pow(max(0.0, 1.0 - abs(nh - 0.86) * 1.74), 9.0);
    col = col * (0.78 + 0.19 * ao) + near * sqrt(albedo) * (0.24 * sky * vec3f(0.71, 0.82, 1.0) + 0.94 * halo * SUN);
    col += near * (0.062 * pow(nh, 16.0) + 0.075 * pow(nh, 65.0)) * SUN * b.sun;
    col += near * sqrt(albedo) * ao * (0.17 * sheen * (b.sun * 0.78 + 0.22) + 0.078 * sky);
  } else if (what == 0u && (stuff == 19u || stuff == 22u)) {
    let day = ambient(N, b.to_sun) * 0.82 + SUN * (0.24 * max(0.0, ndl) * b.sun);
    var eye = albedo * ao * mix(day, vec3f(0.78, 0.78, 0.89), 0.62);
    if (stuff == 22u) {
      let way = reflect(-b.to_eye, N);
      let light = pow(max(0.0, dot(way, normalize(vec3f(0.64, 0.63, 0.33) + b.to_eye * 0.25))), 80.0);
      let window = pow(max(0.0, dot(vec3f(dot(way, right), dot(way, up), dot(way, b.to_eye)), vec3f(-0.33, 0.67, 0.665))), 18.0);
      eye += vec3f(0.64, 0.85, 1.0) * (0.027 * max(way.y, 0.0) + 0.25 * light + 0.093 * window) + SUN * (0.08 * pow(nh, 152.0) * b.sun);
    }
    col = mix(col, eye, step(0.001, near));
  } else if (what == 0u && stuff == 23u) {
    let way = reflect(-b.to_eye, N);
    let horizon = 1.0 - smoothstep(0.012, 0.07, abs(way.y - 0.16));
    let cloud = smoothstep(0.37, 0.59, cloud3(way * 3.2 + 0.44)) * smoothstep(0.13, 0.22, way.y);
    let image = mix(vec3f(0.025, 0.057, 0.095), vec3f(0.15, 0.57, 0.88), smoothstep(-0.1, 0.85, way.y)) + vec3f(0.46, 0.64, 0.66) * cloud + FAR_SUN * horizon;
    col = col * 0.31 + image * (0.3 + 0.7 * pow(1.0 - nv, 3.0)) + SUN * (1.8 * pow(nh, 160.0) * b.sun);
  } else if (what == 7u) {
    col += SUN * (0.6 * pow(nh, 48.0) * b.sun);
  }
  if (sss > 0.25 && what == 0u) {
    col += near * sqrt(albedo) * (sss * pow(1.0 - nv, 3.0)) * (0.24 * ambient(N, b.to_sun) + 0.048 * SUN * b.sun);
  }
  return BodyOut(vec3f(0.0), 0.0, 1.0, 0.0, max(col, vec3f(0.0)), true, 0.0);
}
