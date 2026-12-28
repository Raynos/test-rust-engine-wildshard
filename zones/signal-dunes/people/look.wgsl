// How the people of the dunes are coloured: the sums of that game's own shaders for woven cloth, hide, skin, brass and
// eyes, and for what people carry. The light's numbers (SUN, AMB_SKY, AMB_GROUND, HORIZON) are written before this by
// index.ts, out of that game's own golden evening.
//
// A corner's kind: 0 a body, 2 a thing, 4 a camel. Its colour is as the eye sees it. stuff.x: for a body what it is, in eighths
// (0 cloth, 1 leather, 2 bright metal, 3 skin, 4 glass, 5 an eye, 6 chased metal), for a thing its surface, in sixteenths.
// The picture: that game's noise on the left, its hide on the right.
const NOISE = vec4f(0.0, 0.0, 0.5, 1.0);
const HIDE = vec4f(0.5, 0.0, 0.5, 1.0);
// Sand on whoever has come a way, as that game gives everybody but the traveller.
const JOURNEY = 0.21;

var<private> ddx_rest: vec3f;
var<private> ddy_rest: vec3f;
// How far a rug's own place goes from one pixel to the next. A browser lets nobody ask for that behind an `if`.
var<private> weft_wide: vec2f;
// One look into the picture, at a place that is a sum of the resting body's x, y and z.
fn grain(b: BodyIn, tile: vec4f, u: vec3f, v: vec3f, off: f32) -> vec4f {
  let p = vec3f(-b.rest.x, b.rest.y, -b.rest.z);
  var c = b;
  c.du = vec2f(dot(ddx_rest, u), dot(ddx_rest, v));
  c.dv = vec2f(dot(ddy_rest, u), dot(ddy_rest, v));
  return body_picture(c, vec2f(dot(p, u), dot(p, v)) + off, tile, vec2f(1.0));
}
fn grey(c: vec3f) -> f32 { return dot(c, vec3f(0.26, 0.63, 0.11)); }

fn body_look(b: BodyIn) -> BodyOut {
  // That game looks to -z, and the engine to +z.
  ddx_rest = dpdx(b.rest) * vec3f(-1.0, 1.0, -1.0);
  ddy_rest = dpdy(b.rest) * vec3f(-1.0, 1.0, -1.0);
  weft_wide = abs(dpdx(b.stuff.yz)) + abs(dpdy(b.stuff.yz));
  let c = pow(clamp(b.colour.rgb, vec3f(0.0), vec3f(1.0)), vec3f(2.2));
  var o: BodyOut;
  if (b.kind == 0u) { o = worn(b, c); } else if (b.kind == 4u) { o = beast(b, c); } else { o = thing(b, c); }
  // The low sun behind somebody draws their edge.
  let edge = pow(1.0 - max(dot(b.nrm, b.to_eye), 0.0), 4.0) * max(dot(-b.to_eye, b.to_sun) * 0.5 + 0.5, 0.0);
  o.glow += SUN * mix(vec3f(0.35), o.color * 2.2, 0.75) * edge * select(select(0.12, 0.2, b.kind == 0u), 0.3, b.kind == 4u) * (0.13 + 0.87 * b.sun);
  return o;
}

fn worn(b: BodyIn, own: vec3f) -> BodyOut {
  let fin = b.stuff.x * 8.0;
  let cloth = 1.0 - smoothstep(0.3, 0.7, fin);
  let leather = smoothstep(0.3, 0.7, fin) * (1.0 - smoothstep(1.3, 1.7, fin));
  let chased = smoothstep(5.3, 5.7, fin);
  let metal = smoothstep(1.3, 1.7, fin) * (1.0 - smoothstep(2.3, 2.7, fin)) + chased;
  let skin = smoothstep(2.3, 2.7, fin) * (1.0 - smoothstep(3.3, 3.7, fin));
  let eye = smoothstep(4.3, 4.7, fin) - chased;
  let glass = smoothstep(3.3, 3.7, fin) - eye - chased;
  let U = vec3f(1.0, 0.0, 0.6);
  let V = vec3f(0.0, 1.0, 0.0);
  let a = grain(b, NOISE, vec3f(2.3, 0.0, 1.7), vec3f(0.0, 2.3, 1.7), 0.0);
  let s = grain(b, NOISE, U * 13.0, V * 1.1, 0.0);
  let t = grain(b, NOISE, U * 1.4, V * 19.0, 0.0);
  let g = grain(b, NOISE, U * 46.0, V * 46.0, 0.0);
  let hide_u = vec3f(1.0, 0.0, 0.7);
  let hide_v = vec3f(0.0, 1.0, -0.37);
  let pores = grain(b, HIDE, hide_u * 6.4, hide_v * 5.2, 0.0);
  let scuff = grain(b, HIDE, hide_v * 2.4, hide_u * 2.9, 0.29);
  // Threads, only while one is wider than a pixel.
  let p = vec3f(-b.rest.x, b.rest.y, -b.rest.z);
  let thread = vec2f(dot(p, U), p.y) * 2300.0;
  let across = max(abs(dot(ddx_rest, U)) + abs(dot(ddy_rest, U)), abs(ddx_rest.y) + abs(ddy_rest.y)) * 2300.0;
  let weave = sin(thread.x) * sin(thread.y) * (1.0 - smoothstep(0.5, 1.6, across));

  var c = own * (1.0 + cloth * (-0.07 + 0.07 * a.r + 0.13 * (s.g - 0.5) + 0.1 * (t.b - 0.5) + 0.045 * weave));
  let rub = smoothstep(0.56, 0.91, pores.a * 0.55 + scuff.a * 0.65);
  c *= mix(1.0, (1.13 + 0.53 * (pores.a - 0.5) + 0.43 * (scuff.a - 0.5)) * pores.b * scuff.b, leather);
  c += vec3f(0.075, 0.041, 0.021) * rub * leather;
  c *= 1.0 + cloth * (0.19 * (scuff.a - 0.42) + 0.19 * (s.r - 0.42));
  c *= 1.0 + skin * 0.1 * (g.g - 0.5);
  c *= 1.0 + metal * 0.16 * (g.b - 0.5);
  let oxide = smoothstep(0.49, 0.745, 0.31 * a.g + 0.43 * g.r + 0.32 * pores.a);
  let scour = smoothstep(0.54, 0.73, scuff.a * 0.69 + s.g * 0.35);
  c *= mix(vec3f(1.0), vec3f(0.46, 0.63, 0.74), chased * oxide);
  c += vec3f(0.11, 0.079, 0.044) * scour * chased;
  // Sand gathers low.
  let height = b.rest.y + 0.056 * (scuff.a - 0.46) + 0.02 * (g.g - 0.5);
  let dark = smoothstep(0.024, 0.12, dot(c, vec3f(0.25, 0.65, 0.1)));
  let sand = (1.0 - smoothstep(0.008, 0.31 + 0.27 * JOURNEY, height)) * (0.023 + 0.213 * JOURNEY)
    * (0.36 + 0.65 * pores.a + t.b * 0.27) * (0.36 + 0.64 * scuff.b) * (1.0 - metal);
  c = mix(c, vec3f(0.46, 0.285, 0.14) * (0.56 + 0.44 * dark), sand);

  var o = BodyOut(max(c, vec3f(0.0)), 0.0, 0.9, 1.0, vec3f(0.0), true, 1.0);
  o.rough = mix(o.rough, 0.62 + 0.3 * (pores.a - 0.5) - 0.14 * rub, leather);
  o.rough = mix(o.rough, 0.62, skin);
  o.rough = mix(o.rough, 0.3, metal);
  o.rough = mix(o.rough, 0.47 + 0.27 * oxide - 0.24 * scour, chased);
  o.rough = mix(o.rough, 0.12, glass);
  o.rough = mix(o.rough, 0.24, eye);
  o.metal = clamp(0.9 * metal - (0.27 + 0.27 * oxide) * chased, 0.0, 1.0);
  let fill = (AMB_SKY + AMB_GROUND) * 0.5;
  o.glow = (leather * 0.38 + cloth * 0.16) * o.color * mix(vec3f(grey(fill)), fill, 0.37)
    + (skin * 0.39 + eye * 0.27) * o.color * mix(vec3f(grey(fill)), fill, 0.28);
  // What an eye and a glass show of the sky: a band at the horizon, blue above, sand below. Metal has it from the engine.
  if (eye + glass > 0.5) {
    let way = reflect(-b.to_eye, b.nrm);
    let sky = mix(HORIZON * 1.25, select(AMB_GROUND * 1.6, ZENITH, way.y > 0.0), select(min(1.0, -way.y * 3.0), pow(max(way.y, 1e-4), 0.45), way.y > 0.0));
    o.glow += eye * (pow(max(dot(way, b.to_sun), 0.0), 142.0) * SUN * 0.27 + sky * (0.012 + 0.12 * pow(max(way.y, 0.0), 4.0)));
    o.glow += vec3f(0.045, 0.084, 0.092) * glass * sky;
  }
  return o;
}

// What people carry. That game lays its noise on the place in the world; here it goes with the thing.
fn thing(b: BodyIn, own: vec3f) -> BodyOut {
  let surface = u32(b.stuff.x * 16.0 + 0.5);
  let broad = grain(b, NOISE, vec3f(0.11, 0.0, 0.05), vec3f(0.0, 0.11, 0.05), 0.4);
  let fine = grain(b, NOISE, vec3f(0.71, 0.0, 0.3), vec3f(0.0, 0.71, 0.3), 0.2);
  let close = grain(b, NOISE, vec3f(5.5, 0.0, 3.3), vec3f(0.0, 5.5, 2.1), 0.0);
  let long = grain(b, NOISE, vec3f(23.0, 0.0, 13.0), vec3f(0.0, 2.0, 0.0), 0.0);
  // Painted things are dull there. Only leather, tools and brushed metal shine.
  var o = BodyOut(own, 0.0, 0.9, 1.0, vec3f(0.0), true, select(0.0, 1.0, surface >= 7u));
  if (surface == 0u) {
    o.color *= (0.8 + 0.36 * broad.r) * (0.9 + 0.2 * fine.g);
  } else if (surface == 1u) {
    o.color *= (0.78 + 0.4 * long.g) * (0.9 + 0.2 * fine.r);
  } else if (surface == 2u) {
    o.color *= (0.72 + 0.5 * broad.r) * (0.88 + 0.24 * fine.b);
  } else if (surface == 3u) {
    o.color *= (0.84 + 0.22 * broad.g) * (0.9 + 0.2 * long.b);
  } else if (surface == 4u) {
    o.color *= (0.8 + 0.34 * (close.r * 0.6 + long.g * 0.4)) * (0.9 + 0.16 * broad.b);
    o.glow = o.color * SUN * max(dot(-b.nrm, b.to_sun), 0.0) * b.sun * 0.34;
  } else if (surface == 5u) {
    o.color *= 0.7 + 0.4 * fine.r;
    o.glow = (0.4 + o.color * 2.0) * SUN * pow(max(dot(reflect(-b.to_eye, b.nrm), b.to_sun), 0.0), 22.0) * 0.45 * b.sun;
  } else if (surface == 7u) {
    o.rough = 0.86;
  } else if (surface == 8u) {
    o.rough = 0.44;
  } else if (surface == 9u) {
    // Brushed along its length.
    let brush = grain(b, NOISE, vec3f(41.0, -33.0, 0.0), vec3f(0.0, 0.0, 1.54), 0.0);
    let used = smoothstep(0.31, 0.64, brush.g);
    o.color *= 0.83 + 0.27 * brush.r + 0.07 * used;
    o.rough = clamp(0.34 + 0.21 * (brush.r - 0.46) + 0.11 * (used - 0.52), 0.22, 0.54);
    o.metal = 0.74;
  }
  return o;
}

// A pack camel: its coat, and on it leather, wool, brass, rugs and rolls. stuff.x: which of them, in eighths (0 coat, 1 leather,
// 2 wool, 3 brass, 4 an eye, 5 a rug, 6 a roll). stuff.yz: for a rug, where on the loom. What a lamp's colour lacks, it glows.
fn wide(u: vec3f) -> f32 { return abs(dot(ddx_rest, u)) + abs(dot(ddy_rest, u)); }
fn only(kind: f32, one: f32) -> f32 { return max(0.0, 1.0 - abs(kind - one)); }
fn beast(b: BodyIn, own: vec3f) -> BodyOut {
  let D = 1.85;
  let p = vec3f(-b.rest.x, b.rest.y, -b.rest.z);
  let n_a = grain(b, NOISE, vec3f(0.31, 0.0, 0.23) * D, vec3f(0.0, 0.31, 0.23) * D, 0.0);
  let n_b = grain(b, NOISE, vec3f(1.0, 0.0, 0.8) * D, vec3f(0.0, 1.0, -0.6) * D, 0.0);
  let n_c = grain(b, NOISE, vec3f(1.0, 0.0, -1.0) * (D * 4.3), vec3f(0.3, 1.0, 0.0) * (D * 4.3), 0.0);
  let lie_u = vec3f(1.0, 0.8, -0.6);
  let lie_v = vec3f(0.0, 0.6, 0.8);
  let near = 1.0 - smoothstep(0.012, 0.045, max(wide(lie_u), wide(lie_v)));
  let hair = grain(b, NOISE, lie_u * 31.0, lie_v * 2.6, 0.0);
  let hair2 = grain(b, NOISE, lie_u * 74.0, lie_v * 6.5, 0.37);
  var c = own * (1.0 - 0.174 + 0.348 * (0.45 * n_a.r + 0.35 * n_b.g + 0.2 * n_c.b));
  c = mix(c, vec3f(0.6, 0.44, 0.27), (1.0 - smoothstep(0.0, 0.45, p.y)) * (0.35 + 0.5 * n_b.r) * 0.55);

  let kind = b.stuff.x * 8.0;
  let coat = 1.0 - smoothstep(0.08, 0.84, kind);
  let hide = only(kind, 1.0);
  let alloy = only(kind, 3.0);
  let eye = only(kind, 4.0);
  let rug = only(kind, 5.0);
  let roll = only(kind, 6.0);
  let wool = only(kind, 2.0) + rug + roll;
  let nap = (hair.r - 0.5) * 0.82 + (hair2.g - 0.5) * 0.47;
  let creases = smoothstep(0.48, 0.61, n_b.a * 0.67 + n_c.g * 0.33);
  let ragged = 0.14 * nap + 0.23 * (n_c.g - 0.51);
  // Threads, only while one is wider than a pixel.
  let loom_u = vec3f(0.57, 0.0, 1.0) * 262.0;
  let loom_v = vec3f(0.45, 1.0, 0.0) * 152.0;
  let weft = b.stuff.yz;
  let loom = mix(vec2f(dot(p, loom_u), dot(p, loom_v)), weft * vec2f(220.0, 147.0), rug);
  let loom_wide = mix(max(wide(loom_u), wide(loom_v)), max(weft_wide.x * 220.0, weft_wide.y * 147.0), rug);
  let weave = 0.5 * sin(6.28318 * loom.x) * cos(6.28318 * loom.y) * (1.0 - smoothstep(0.07, 0.47, loom_wide));
  let pit = smoothstep(0.55, 0.72, n_b.g * 0.47 + n_c.g * 0.38 + hair2.a * 0.15);
  let rub = clamp(1.17 - n_b.a * 0.73 - pit * 0.71, 0.0, 1.0);
  let skin_u = vec3f(-0.746, 0.0, 1.0);
  let skin_v = vec3f(0.49, 1.0, 0.238);
  let close = 1.0 - smoothstep(0.002, 0.018, max(wide(skin_u), wide(skin_v)));
  let pores = grain(b, NOISE, skin_u * 34.0, skin_v * 49.0, 0.115);
  let worn_ = smoothstep(0.32, 0.74, n_b.r * 0.55 + n_c.b * 0.32 + hair.g * 0.13);
  let splits = (1.0 - smoothstep(0.012, 0.083, abs(pores.a * 0.6 + pores.g * 0.4 - 0.49))) * close;
  let pore = (pores.b - 0.47) * close;
  let folds = smoothstep(0.36, 0.68, n_c.g * 0.62 + n_b.b * 0.38);
  let lint = pore * 0.82 + nap * 0.63 + (n_c.a - 0.49) * 0.68;
  c *= mix(vec3f(1.0), mix(vec3f(0.26, 0.52, 0.46), vec3f(1.0), rub), alloy);
  c *= 1.0 + coat * (ragged * 0.59 + 0.28 * (creases - 0.5) + 0.18 * nap * near)
    + hide * (0.23 * (folds - 0.5) + 0.51 * (worn_ - 0.62) + 0.36 * pore - 0.21 * pit - 0.117 * splits)
    + wool * (weave * 0.34 + lint * 0.48 - 0.11 * pit);
  c = mix(c, vec3f(0.53, 0.304, 0.148), hide * worn_ * (0.029 + 0.073 * splits));

  let indigo = vec3f(0.014, 0.042, 0.084);
  let flax = vec3f(0.589, 0.34, 0.123);
  let rust = vec3f(0.381, 0.067, 0.027);
  if (rug > 0.5) {
    // Dark bindings and paired diamonds, sharp until a pixel is as wide as a row.
    let w = max(0.0016, min(0.1, weft_wide.x + weft_wide.y));
    let fine = 1.0 - smoothstep(0.004, 0.026, w);
    let t = weft + vec2f(0.0019 * nap, 0.0027 * (n_c.r - 0.5)) * fine;
    let seam = min(min(t.x, 1.0 - t.x), t.y * 0.88);
    let square = abs(fract(vec2f(7.0 * t.x, 4.4 * (t.y - 0.082))) - 0.5);
    let diamond = square.x + square.y;
    let da = w * 3.2;
    let cross_ = smoothstep(0.34 - da, 0.34 + da, diamond) - smoothstep(0.435 - da, 0.435 + da, diamond);
    let stud = 1.0 - smoothstep(0.082 - da, 0.142 + da, diamond);
    var body = mix(c, c * 0.51, 0.34 * (0.5 + 0.5 * cos(39.0 * t.y)));
    body = mix(body, flax, 0.76 * (cross_ + stud) * fine);
    body = mix(body, indigo, 0.7 * (1.0 - smoothstep(0.16 - da, 0.31 + da, diamond)) * (1.0 - stud) * fine);
    body = mix(body, indigo, 0.78 * (1.0 - smoothstep(0.048 - w, 0.048 + w, abs(t.y - 0.451))));
    let needle = abs(fract(t.x * 18.0) - 0.5) * 0.087;
    body = mix(body, flax, (1.0 - smoothstep(0.004, 0.011 + w, abs(abs(t.y - 0.451) + needle - 0.037))) * fine * 0.87);
    let border = 1.0 - smoothstep(0.083 - w, 0.083 + w, seam);
    let tick = step(0.5, fract(89.0 * (t.x + t.y)));
    let line = 1.0 - smoothstep(0.004 - w * 0.4, 0.007 + w, abs(seam - 0.064)) + 1.0 - smoothstep(0.004, 0.009 + w, abs(seam - 0.022));
    body = mix(body, mix(indigo, mix(flax, vec3f(0.934, 0.798, 0.489), tick), min(1.0, line) * fine), border);
    body = mix(body, rust, (1.0 - smoothstep(0.006, 0.011 + w, abs(seam - 0.044))) * fine);
    let tuck = smoothstep(0.51, 0.825, t.y) * (1.0 - smoothstep(0.21, 0.42, abs(t.x - 0.51)));
    let bag = max(abs(p.zy - vec2f(0.342, 1.453)) - vec2f(0.17, 0.19), vec2f(0.0));
    let mottle = clamp(0.91 + lint * 0.39 + weave * 0.39 + 0.31 * (worn_ - 0.5) - 0.16 * pit, 0.32, 1.55);
    c = body * mottle * (1.0 - 0.49 * tuck) * (1.0 - 0.39 * (1.0 - smoothstep(0.01, 0.17, length(bag))));
  } else if (roll > 0.5) {
    let t = abs(p.x);
    let fine = 1.0 - smoothstep(0.006, 0.022, wide(vec3f(1.0, 0.0, 0.0)));
    c = mix(c, indigo, (1.0 - smoothstep(0.021, 0.032, abs(t - 0.143))) * 0.95);
    c = mix(c, flax, clamp(fine * (2.0 - smoothstep(0.004, 0.007, abs(abs(t - 0.143) - 0.041)) - smoothstep(0.003, 0.006, abs(t - 0.079))) * 0.74, 0.0, 1.0));
    c *= clamp(0.93 + lint * 0.36 - 0.1 * splits, 0.45, 1.34);
  }
  c *= 1.0 - coat * 0.53 * (1.0 - smoothstep(0.018, 0.19, p.y));

  var o = BodyOut(max(c, vec3f(0.0)), 0.0, 0.9, 1.0, vec3f(0.0), true, 1.0);
  o.rough = clamp(0.94 - hide * (0.21 + 0.35 * worn_ - 0.09 * splits) - 0.08 * wool + alloy * (-0.37 - 0.29 * rub) - 0.82 * eye + 0.08 * ragged, 0.095, 1.0);
  // Brass and eyes show the sky and the sand round them, and so do the edges of coat and wool.
  let edge = 1.0 - clamp(dot(b.nrm, b.to_eye), 0.0, 1.0);
  let way = reflect(-b.to_eye, b.nrm);
  var sky = mix(AMB_GROUND * 0.62, HORIZON, smoothstep(-0.16, 0.06, way.y));
  sky = mix(sky, ZENITH, smoothstep(0.06, 1.0, way.y));
  let tint = mix(vec3f(0.48), normalize(c + vec3f(0.001)), 0.65);
  o.glow = sky * (alloy * tint * (0.088 + 0.346 * edge * edge) * rub + eye * (0.018 + 0.156 * edge * edge))
    + HORIZON * edge * edge * (0.043 * coat + 0.019 * wool) * (0.37 + c) + (1.0 - b.colour.a) * vec3f(1.5, 0.7, 0.2);
  return o;
}
