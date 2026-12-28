// How Driftwood's people are coloured: that game's painted skins, its drawn faces and its cel light
// (its render/chars/charMat.ts, render/look.ts and render/shade.ts).
//
// A corner's kind: bit 0 says that it has a place in the picture, and then its colour is what it is: face, hair, skin, gold.
// Without it it is a thing (a rod, a boat, a weapon), and its colour is paint; stuff.x is light of its own.
// A look: 0 = an eye's middle, half width and half height; 1 = the mouth's height and size, the brow's height, what is
// special about the face; 2 = the plaster and how heavy the brows are; 3 = how the head is worn, and in the Dry Deep the number of its light;
// 4 = the iris above, and the face they wear; 5 = the iris below, and the face they talk with; 6 = the lines; 7 = the brows.
const THINGS = 0u;

struct Face { a: vec4f, b: vec4f, c: vec4f, d: vec4f }
// lid, lower lid, the shut line's curve, blush | brow, tilt, one brow alone, iris | mouth: half width, opening, corners,
// roundness | teeth, clench, smirk. In the order of `FACES` in index.ts.
const FACES = array<Face, 6>(
  Face(vec4f(0.9, 0.0, 0.6, 0.5), vec4f(0.0, -0.14, 0.25, 1.0), vec4f(0.72, 0.0, 0.55, 0.0), vec4f(0.0, 0.0, 0.35, 0.0)),
  Face(vec4f(0.9, 0.15, 0.6, 0.7), vec4f(0.1, -0.14, 0.25, 1.0), vec4f(0.85, 0.0, 0.75, 0.0), vec4f(0.0, 0.0, 0.45, 0.0)),
  Face(vec4f(0.9, 0.25, 0.6, 0.7), vec4f(0.12, -0.14, 0.55, 1.0), vec4f(1.05, 0.42, 0.9, 0.0), vec4f(1.0, 1.0, 0.5, 0.0)),
  Face(vec4f(0.84, 0.0, 0.6, 0.5), vec4f(-0.14, -0.34, 0.0, 1.0), vec4f(0.55, 0.0, -0.12, 0.0), vec4f(0.0, 0.0, 0.15, 0.0)),
  Face(vec4f(0.75, 0.0, 0.6, 0.5), vec4f(0.12, 0.5, 0.0, 1.0), vec4f(0.5, 0.0, -0.6, 0.0), vec4f(0.0, 0.0, 0.0, 0.0)),
  Face(vec4f(1.05, 0.0, 0.6, 0.5), vec4f(0.22, 0.42, 0.0, 0.88), vec4f(0.55, 0.22, -0.55, 0.0), vec4f(0.8, 1.0, 0.0, 0.0)));

fn once(d: f32, aa: f32) -> f32 { return smoothstep(-aa, aa, d); }
fn ink(r: f32, g: f32, b: f32) -> vec3f { return pow(vec3f(r, g, b), vec3f(2.2)); }
// How far a point is inside a stroke from a to b, half widths wa to wb.
fn stroke(p: vec2f, a: vec2f, b: vec2f, wa: f32, wb: f32) -> f32 {
  let d = b - a;
  let t = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0);
  return mix(wa, wb, t) - length(p - a - d * t);
}
fn chance(n: f32) -> f32 { return fract(sin(n * 127.1 + 11.7) * 43758.5453); }
// How shut a blink holds the lids. One comes about every four seconds, now and then two.
fn blinks(clock: f32, own: f32) -> f32 {
  let t = clock / 3.8 + own * 97.0;
  let turn = floor(t) + floor(own * 255.0) * 13.0;
  let begins = 0.1 + 0.75 * chance(turn);
  let since = (fract(t) - begins) * 3.8 / 0.18;
  let again = since - select(9.0, 0.4 / 0.18, chance(turn + 0.5) < 0.14);
  let u = select(since, again, again >= 0.0);
  if (u <= 0.0 || u >= 1.0) { return 0.0; }
  return select(1.0 - (u - 0.35) / 0.65, u / 0.35, u < 0.35);
}
// The face that is worn now: between that of every day and that of a talk, with a mouth that says something.
fn face_now(b: BodyIn) -> Face {
  let day = FACES[u32(body_number(4u).w + 0.5)];
  let talk = FACES[u32(body_number(5u).w + 0.5)];
  let k = smoothstep(0.0, 1.0, b.talks);
  var f = Face(mix(day.a, talk.a, k), mix(day.b, talk.b, k), mix(day.c, talk.c, k), mix(day.d, talk.d, k));
  let says = smoothstep(0.02, 0.12, b.mouth);
  f.c = mix(f.c, vec4f(0.62 + 0.2 * sin(b.clock * 7.3), 0.12 + 0.85 * b.mouth, f.c.z, 0.3 + 0.3 * sin(b.clock * 5.1 + 1.0)), says);
  f.d = mix(f.d, vec4f(1.0, 0.0, f.d.z, 0.0), says);
  return f;
}

// The face is drawn, not painted: every line is a curve on the resting head. `aa` is a pixel there.
fn drawn(on: vec3f, p: vec2f, aa: f32, f: Face, blink: f32) -> vec3f {
  var col = on;
  let eye = body_number(0u);
  let place = body_number(1u);
  let more = body_number(2u);
  let special = u32(place.w + 0.5);
  let iris0 = body_number(4u).rgb;
  let iris1 = body_number(5u).rgb;
  let line = body_number(6u).rgb;
  let sd = select(1.0, -1.0, p.x < 0.0);
  let q = vec2f(p.x * sd, p.y);
  let blush = f.a.w;
  // A soft round of blush with three short hatches.
  let round_ = (q - vec2f(eye.x * 1.4, eye.y - 0.03)) / vec2f(0.019, 0.0105);
  col = mix(col, col * vec3f(1.06, 0.7, 0.62), exp(-dot(round_, round_) * 1.3) * 0.62 * blush);
  var hatch = 0.0;
  for (var i = 0; i < 3; i++) {
    let o = vec2f(eye.x * 1.34 + f32(i) * 0.0058, eye.y - 0.0275);
    hatch = max(hatch, once(stroke(q, o - vec2f(0.0016, 0.0026), o + vec2f(0.0016, 0.0026), 0.0006, 0.0003), aa));
  }
  col = mix(col, ink(0.86, 0.38, 0.28), hatch * 0.55 * blush * clamp(1.6 - aa * 900.0, 0.0, 1.0));
  // The nose: a short shade on one side of its tip and a touch of light on it.
  col = mix(col, ink(0.7, 0.36, 0.22), once(stroke(p, vec2f(0.006, 1.495), vec2f(0.001, 1.4928), 0.0007, 0.0014), aa * 1.4) * 0.75);
  let tip = (p - vec2f(-0.0015, 1.4995)) / vec2f(0.0035, 0.003);
  col = mix(col, min(col * 1.22 + 0.05, vec3f(1.0)), exp(-dot(tip, tip)) * 0.55);

  // ---- the mouth
  {
    let mw = f.c.x;
    let mo = f.c.y;
    let mc = f.c.z;
    let mr = f.c.w;
    let teeth = f.d.x;
    let clench = f.d.y;
    let smirk = f.d.z;
    let sc = place.y;
    let w = max(mw, 0.05) * mix(1.0, 0.82, mr);
    var m = (p - vec2f(smirk * 0.005, place.x)) / sc;
    m.y -= m.x * smirk * 0.2;
    let t = clamp(m.x / w, -1.0, 1.0);
    let t2 = t * t;
    let side = w - abs(m.x);
    let ma = aa / sc;
    let cor = mc * 0.34 * w * (t2 - 0.45);
    let arch = pow(max(1.0 - t2, 0.0), mix(0.62, 0.5, mr));
    let top = cor + mo * mix(0.1, 0.42, mr) * arch;
    let bot = cor - mo * mix(0.74, 0.52, mr) * arch;
    let open = smoothstep(0.02, 0.12, mo);
    let body = once(min(min(top - m.y, m.y - bot), side), ma) * open;
    var c = mix(ink(0.36, 0.07, 0.06), ink(0.52, 0.12, 0.1), 1.0 - smoothstep(0.0, 1.0, (m.y - bot) / max(top - bot, 1e-4)));
    let tongue = (m - vec2f(0.0, bot - 0.02)) / vec2f(w * 0.62, max(mo * 0.4, 0.02));
    c = mix(c, ink(0.9, 0.4, 0.34), once(1.0 - length(tongue), 0.08) * (1.0 - clench));
    let th = mix(min(0.26, mo * 0.46), 9.0, clench);
    var tooth = once(m.y - (top - th), ma) * teeth;
    // Two front teeth and a gap.
    if (special == 1u) { tooth = once(min(m.y - (top - mix(max(th, min(0.4, mo * 0.55)), 9.0, clench)), min(0.3 - abs(m.x), abs(m.x) - 0.036)), ma) * teeth; }
    c = mix(c, ink(0.99, 0.97, 0.93) * mix(1.0, 0.86, smoothstep(top - 0.09, top, m.y)), tooth);
    // One of gold.
    if (special == 2u) { c = mix(c, ink(0.93, 0.68, 0.2) * mix(1.25, 0.8, smoothstep(top - 0.26, top, m.y)), tooth * once(0.105 - abs(m.x + 0.26), ma)); }
    let bite = once(0.012 - abs(m.y - mix(bot, top, 0.46)), ma) * clench * (1.0 - smoothstep(0.7, 1.0, abs(t)));
    col = mix(col, mix(c, ink(0.66, 0.5, 0.46), bite * 0.8), body);
    // Its line: heavier above, with ticks at the corners.
    let lw = 0.048 * (1.0 - 0.45 * t2);
    let up = lw - abs(m.y - top);
    let lo = lw * 0.62 - abs(m.y - bot);
    var ln = max(once(min(up, side + 0.03), ma), once(min(lo, side + 0.02), ma) * open);
    let c0 = vec2f(w * sign(m.x), cor);
    ln = max(ln, once(stroke(m, c0 - vec2f(0.0, 0.03), c0 + vec2f(sign(m.x) * 0.045, 0.045 * mc + 0.01), 0.032, 0.012), ma) * (1.0 - mr));
    col = mix(col, line, ln * 0.92);
    let under = (m.y - bot + 0.24) / 0.07;
    col = mix(col, col * vec3f(0.9, 0.74, 0.68), exp(-under * under) * (1.0 - smoothstep(0.0, 0.55, abs(t))) * 0.5);
  }

  // ---- the eyes
  let e = (q - eye.xy) / eye.zw;
  let ea = aa / eye.w;
  let lid = f.a.x * (1.0 - blink);
  let bend = select(f.a.z, 0.6, blink > 0.5);
  let x = clamp(e.x, -1.0, 1.0);
  let ax = abs(x);
  let shut = -0.16 - bend * 0.34 * (1.0 - x * x) + 0.1 * x;
  let hi = (1.0 - pow(ax, 2.7)) * 0.98 + 0.13 * x - 0.06;
  let low = -(1.0 - pow(ax, 2.3)) * 0.94 + 0.1 * x;
  let up_y = mix(shut, hi, clamp(lid, 0.0, 1.3));
  var lo_y = mix(shut, low, clamp(lid * 3.0, 0.0, 1.0));
  lo_y = mix(lo_y, max(lo_y, -0.4 + 0.1 * x), f.a.y * step(0.05, lid));
  let inside = once(min(min(up_y - e.y, e.y - lo_y), 1.0 - abs(e.x)), ea);
  // The fold over the lid.
  let fold = 0.032 - abs(e.y - (mix(hi, up_y, 0.35) + 0.36 - 0.1 * x * x));
  col = mix(col, line * 1.8 + 0.04, once(min(fold, 0.72 - abs(e.x - 0.12)), ea) * 0.55 * smoothstep(0.1, 0.5, lid));
  var white = ink(1.0, 0.985, 0.965) * mix(vec3f(1.0), vec3f(0.7, 0.66, 0.78), smoothstep(-0.38, -0.02, e.y - up_y));
  let ir = vec2f(e.x * sd + 0.05 * sd, e.y) / vec2f(0.6, 0.87) / f.b.w;
  let r = length(ir);
  let ia = ea / 0.6;
  var ic = mix(iris1, iris0, smoothstep(-0.55, 0.42, ir.y));
  ic = mix(ic, iris1 * 1.45 + vec3f(0.06, 0.03, 0.0), (1.0 - smoothstep(0.0, 0.62, length((ir - vec2f(0.0, -0.56)) / vec2f(0.78, 0.46)))) * 0.85);
  ic = mix(ic, iris0 * 0.34, once(0.4 - length(ir / vec2f(0.92, 1.0)), ia));
  ic = mix(ic, iris0 * 0.42, smoothstep(0.8, 0.93, r));
  ic *= mix(1.0, 0.55, smoothstep(-0.42, 0.0, e.y - up_y));
  ic = mix(ic, vec3f(1.0), once(0.3 - length((ir - vec2f(-0.32, 0.38)) / vec2f(0.92, 1.0)), ia));
  ic = mix(ic, vec3f(1.0, 0.93, 0.82), once(0.15 - length(ir - vec2f(0.36, -0.4)), ia) * 0.9);
  white = mix(white, ic, once(1.0 - r, ia));
  col = mix(col, white, inside);
  // Lashes: a heavy band above with a flick at its outer end, and a light line below.
  let wide = clamp(lid, 0.0, 1.0);
  let band = mix(0.12, 0.3, smoothstep(-1.0, 0.75, e.x)) * mix(0.62, 1.0, clamp(lid * 1.6, 0.0, 1.0));
  var lash = once(min(min(e.y - up_y + 0.05, up_y + band - e.y), 0.99 - abs(e.x)), ea);
  let ey = mix(shut + 0.02, 0.4, wide);
  lash = max(lash, once(stroke(e, vec2f(0.8, ey + 0.055), vec2f(1.26, ey - 0.06 * wide + 0.03), 0.15, 0.014), ea));
  lash = max(lash, once(stroke(e, vec2f(-0.98, mix(shut, -0.18, wide)), vec2f(-0.86, mix(shut, 0.1, wide)), 0.018, 0.055), ea));
  col = mix(col, line * 0.75, lash);
  col = mix(col, line, once(min(min(0.036 - abs(e.y - lo_y + 0.02), e.x + 0.35), 0.98 - e.x), ea) * smoothstep(0.1, 0.4, lid) * 0.8);

  // ---- the brow
  {
    let lift = f.b.x + select(0.0, f.b.z, sd > 0.0);
    let b0 = (q - vec2f(eye.x + 0.0005, eye.y + place.z + lift * 0.0115)) / eye.z;
    let a = f.b.y * 0.95;
    let b = vec2f(cos(a) * b0.x - sin(a) * b0.y, sin(a) * b0.x + cos(a) * b0.y);
    let bt = clamp((b.x + 1.04) / 2.24, 0.0, 1.0);
    let mid = 0.17 * sin(bt * 2.5761) - 0.1 * bt;
    let hw = mix(0.235, 0.045, pow(bt, 1.5)) * smoothstep(-0.02, 0.1, bt + 0.05) * more.w;
    let d = min(hw - abs(b.y - mid), min(b.x + 1.04 + (b.y - mid) * 0.35, 1.2 - b.x));
    col = mix(col, body_number(7u).rgb * vec3f(1.25, 1.1, 1.0), once(d, aa / eye.z));
  }
  // ---- a patch over the left eye, its strap up over the brow and back under the ear
  if (special == 3u) {
    let c = eye.xy + vec2f(0.0005, 0.0015);
    let st = max(stroke(p, c + vec2f(-0.01, 0.012), vec2f(-0.052, 1.612), 0.003, 0.0026), stroke(p, c + vec2f(0.018, 0.01), vec2f(0.1, 1.556), 0.003, 0.0026));
    col = mix(col, ink(0.17, 0.11, 0.13), once(st, aa));
    var b = (p - c) / vec2f(0.0268, 0.0232);
    b.y += 0.1;
    let pd = 1.0 - pow(pow(abs(b.x), 2.5) + pow(abs(b.y) * select(1.0, 1.22, b.y > 0.0), 2.2), 0.42);
    let pa = aa / 0.024;
    var pc = mix(ink(0.2, 0.13, 0.15), ink(0.4, 0.29, 0.31), 1.0 - smoothstep(0.0, 0.55, length(b - vec2f(-0.25, 0.3))));
    pc = mix(pc, ink(0.1, 0.06, 0.08), once(0.1 - pd, pa));
    col = mix(col, pc, once(pd, pa));
  }
  // ---- a plaster on the cheek
  if (more.z > 0.5) {
    let o = p - more.xy;
    let b = vec2f(cos(0.3) * o.x + sin(0.3) * o.y, -sin(0.3) * o.x + cos(0.3) * o.y);
    let h = abs(b) - vec2f(0.0118, 0.005) + 0.0026;
    let d = 0.0026 - length(max(h, vec2f(0.0))) - min(max(h.x, h.y), 0.0);
    var pc = mix(ink(0.95, 0.76, 0.52), ink(0.98, 0.86, 0.66), once(0.0046 - abs(b.x), aa));
    pc = mix(pc, ink(0.74, 0.48, 0.3), once(0.0006 - length(abs(abs(b) - vec2f(0.0078, 0.002))), aa));
    col = mix(col, ink(0.62, 0.34, 0.2), once(d + 0.0009, aa) * 0.85);
    col = mix(col, pc, once(d, aa));
  }
  return col;
}

// ---- the cel light of the zone's own surfaces (../shaders/common.ts), above the sea and in the Dry Deep
struct Light { sun: vec3f, sky: vec3f, ground: vec3f, rim: vec3f, lift: vec3f, least: f32 }
const DAY = Light(@day);
const DEEP = array<Light, @many>(@deep);
const FLOOR = vec3f(0.026, 0.016, 0.042);
const WRAP = 0.03;

fn cel(alb: vec3f, n: vec3f, b: BodyIn, l: Light, ndl: f32, sun: f32, rim: f32, curve: f32) -> vec3f {
  let e = min(0.018 + b.dist * 0.0004, 0.1);
  let sh = max(sun, l.least);
  let lit = smoothstep(WRAP - e, WRAP + e, ndl) * sh * (0.8 + 0.2 * smoothstep(0.05, 0.85, ndl));
  let dim = 1.0 - clamp(lit, 0.0, 1.0);
  let amb = l.sky * (0.84 + 0.16 * n.y) + l.ground * (0.5 - 0.5 * n.y);
  var c = mix(alb, pow(max(alb, vec3f(0.0)), vec3f(1.32)) * 1.16, dim) * mix(vec3f(0.94, 0.97, 1.05), vec3f(1.04, 1.015, 0.95), n.y * 0.5 + 0.5) * (amb + l.sun * lit);
  c += alb * l.lift * (0.6 + 0.4 * n.y);
  c += FLOOR * (dim * exp(-14.0 * dot(c, vec3f(0.3, 0.5, 0.2))));
  // A crisp band of light on the sun's side of every rounded edge, over a faint soft one.
  let fr = 1.0 - max(dot(n, b.to_eye), 0.0);
  let edge = smoothstep(0.6, 0.67, fr) * smoothstep(0.04, 0.22, curve) * smoothstep(-0.15, 0.2, ndl);
  let band = edge * 0.6 + fr * fr * fr * 0.2 * (0.25 + 0.75 * smoothstep(-0.3, 0.3, ndl));
  return c + l.rim * band * rim * (0.3 + 0.7 * sh) * (0.35 + 0.65 * alb);
}

fn body_look(b: BodyIn) -> BodyOut {
  // How large a pixel is on the resting body, and how far it bends there: asked for everywhere, or not at all.
  let across = fwidth(b.rest);
  let turned = fwidth(b.nrm);
  let curve = length(turned) / max(length(across), 1e-6);
  let worn = body_number(3u);
  let at = vec3f(b.rest.x, b.rest.y - worn.y, b.rest.z) / worn.z + vec3f(0.0, worn.x, 0.0);
  let n = b.nrm;
  var l = DAY;
  if (worn.w > 0.5) { l = DEEP[u32(worn.w + 0.5) - 1u]; }
  let sun = smoothstep(0.3, 0.7, b.sun);
  let ndl = dot(n, b.to_sun);

  if ((b.kind & 1u) == THINGS) {
    let paint = b.colour.rgb * b.colour.rgb * (b.colour.rgb * 0.305 + 0.683) + b.colour.rgb * 0.0125;
    return BodyOut(vec3f(0.0), 0.0, 1.0, 0.0, cel(paint, n, b, l, ndl, sun, 0.6, curve) + paint * b.stuff.x * 4.0, true, 0.0);
  }
  let hair = b.colour.y;
  let gold = b.colour.w;
  var c = body_picture(b, b.uv * 0.125 + 0.5, vec4f(0.0, 0.0, 1.0, 1.0), vec2f(0.125)).rgb;
  let is_face = b.colour.x * smoothstep(0.03, 0.052, at.z);
  if (is_face > 0.01) {
    let aa = max(length(across.xy) / worn.z * 0.6, 1e-5);
    c = mix(c, drawn(c, at.xy, aa, face_now(b), blinks(b.clock, b.own)), smoothstep(0.0, 0.4, is_face));
  }
  // The light falls on a face as on something nearly flat, so that no shade crosses the nose.
  var raw = ndl;
  let d = ndl + 0.34 - WRAP;
  raw = mix(ndl, WRAP + d * mix(0.09, 1.0, smoothstep(0.1, 0.5, abs(d))), is_face);
  let sees = mix(sun, 1.0, is_face * 0.82);
  // Skin has a red edge where the light turns away, and a warm shade past it.
  let part = smoothstep(-0.1, 0.16, raw) * mix(0.35, 1.0, sees);
  c = mix(c, c * mix(vec3f(1.12, 0.9, 0.84), vec3f(1.0), part), b.colour.z);
  c = mix(c, c * vec3f(1.08, 0.86, 0.8), part * (1.0 - part) * 2.0 * b.colour.z);
  var glows = 0.0;
  // Which way it looks, as the eye has it: up in the picture, and toward the eye.
  let right = normalize(vec3f(b.to_eye.z, 0.0, -b.to_eye.x) + vec3f(1e-4, 0.0, 0.0));
  let above = cross(b.to_eye, right);
  let seen = vec3f(dot(n, right), dot(n, above), dot(n, b.to_eye));
  if (hair > 0.5 && gold > 0.5) { glows = 0.9; }
  else if (hair > 0.5) {
    // A broken band of shine that goes with the eye.
    let wave = sin(at.x * 95.0 + at.z * 60.0) * 0.007 + sin(at.x * 260.0 - at.z * 190.0) * 0.003;
    let shine = (1.0 - smoothstep(0.006, 0.013, abs(at.y - 1.64 - seen.y * 0.03 + wave))) * smoothstep(0.15, 0.6, seen.z);
    c = mix(c, min(vec3f(1.0), c * 1.55 + vec3f(0.13, 0.07, 0.03)), shine * 0.72);
  } else if (gold > 0.5) {
    let g = 2.0 * seen.z * seen.y;
    c = mix(c, min(vec3f(1.0), c * 1.35 + vec3f(0.16, 0.12, 0.03)), smoothstep(0.32, 0.4, g) * (1.0 - smoothstep(0.86, 0.92, g)) * 0.75);
    c = mix(c, c * vec3f(0.66, 0.5, 0.4), (1.0 - smoothstep(-0.32, -0.16, g)) * 0.7);
  }
  // A lock seen from its end is all edge: hair keeps a fifth of the rim.
  let rim = 0.75 * (1.0 - 0.8 * hair) * smoothstep(2.2, 6.0, curve);
  return BodyOut(vec3f(0.0), 0.0, 1.0, 0.0, cel(c, n, b, l, raw, sees, rim, curve) + c * glows, true, 0.0);
}
