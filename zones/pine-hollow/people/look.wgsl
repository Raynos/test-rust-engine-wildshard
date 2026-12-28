// How Pine Hollow's people are coloured: wool, hide, skin, iron, eyes, hair and wood, each with its own grain and wear from
// the place on the resting body, and a face drawn from its own measures (that room's chars/material.ts).
//
// A corner's kind: bit 0 = `uv` is a place on the face (7 for each metre) or on the cloak; 1 to 3 what it is made of; 4 to 7
// which colour of the look it has, and one more, 0 being its own; 8 = the cloak. Its colour: how much of that, or its own,
// and in the fourth how much of the sky it sees past the body.
// A look: 0 to 9 = skin, hair, eyes, tunic, jerkin, trousers, boots, belt, metal, cloak. Beside them, as the fourth number:
// 0 the height of the floor at home, 1 how weathered the face is, 2 = 1 under the ground.
// 10 = an eye's middle, half width, upper and lower height; 11 = its slant, the mouth's height and half width, the brow's height.
const PF_SUN = @sun;
const PF_UP = @up;
const PF_DOWN = @down;
// The room's sky and ground light as its people alone get it a second time, softly: above the ground, and in the mines.
const PF_WOOD_SKY = @woodsky;
const PF_WOOD_GROUND = @woodground;
const PF_CAVE_SKY = @cavesky;
const PF_CAVE_GROUND = @caveground;
const PF_CAVE_LIFT = @cavelift;
const PF_ONE_PI: f32 = 0.31831;
const PF_GREY = vec3f(0.3, 0.59, 0.11);

fn pf_dice(a: vec3f) -> f32 {
  var p = fract(a * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
fn pf_noise(x: vec3f) -> f32 {
  let i = floor(x);
  var f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  let e = vec2f(0.0, 1.0);
  return mix(mix(mix(pf_dice(i), pf_dice(i + e.yxx), f.x), mix(pf_dice(i + e.xyx), pf_dice(i + e.yyx), f.x), f.y),
             mix(mix(pf_dice(i + e.xxy), pf_dice(i + e.yxy), f.x), mix(pf_dice(i + e.xyy), pf_dice(i + e.yyy), f.x), f.y), f.z);
}
fn pf_sq(x: f32) -> f32 { return x * x; }
fn pf_bell(x: f32, wide: f32) -> f32 { return exp(-pf_sq(x / wide)); }

struct PfFace { colour: vec3f, rough: f32 }
// The face. `at`: metres from the middle between the eyes. `says`: how far the mouth is open, 0 to 1.
fn pf_face(on: vec3f, at: vec2f, rp: vec3f, fine: f32, says: f32) -> PfFace {
  var c = on;
  let eye = body_number(10u);
  let more = body_number(11u);
  let weathered = body_number(1u).w;
  let ax = abs(at.x);
  var fy = at.y;
  // The lower lip and the chin go down as somebody speaks; what is between the lips is dark.
  let open = 0.0105 * says * (1.0 - smoothstep(0.004, 0.024, ax));
  let shut = more.y;
  var inside = 0.0;
  if (fy < shut) {
    inside = smoothstep(shut - open - 0.0005, shut - open + 0.0005, fy) * step(0.0008, open);
    fy = min(shut, fy + open * (1.0 - smoothstep(0.012, 0.04, shut - fy)));
  }
  let dx = ax - eye.x;
  let q = clamp(1.0 - pf_sq(dx / eye.y), 0.0, 1.0);
  let yu = eye.z * pow(q, 0.62) + more.x * dx / eye.y;
  let yl = -eye.w * pow(q, 0.55) + more.x * dx / eye.y;
  let lash = (1.0 - smoothstep(0.00016, 0.00165, abs(fy - yu - 0.0002))) * smoothstep(0.0, 0.25, q);
  let lowl = (1.0 - smoothstep(0.0002, 0.0012, abs(fy - yl))) * smoothstep(0.0, 0.3, q);
  c *= (1.0 - 0.88 * lash) * (1.0 - 0.34 * lowl);
  c *= mix(vec3f(1.0), vec3f(0.66, 0.56, 0.56), 0.68 * pf_bell(dx, 0.021) * pf_bell(fy - 0.004, 0.013));
  // Hairs near the bridge stand up, those past the arch run down to the temple.
  let by = more.w + 0.0033 * smoothstep(0.006, 0.035, ax) - 0.0056 * smoothstep(0.033, 0.055, ax) + 0.00084 * sign(at.x);
  let arch = smoothstep(0.012, 0.049, ax);
  let brow_y = fy - by;
  let fibre = pf_noise(vec3f((ax - brow_y * (0.36 + arch * 1.8)) * 1280.0, fy * 350.0, sign(at.x)));
  let thick = mix(0.0039, 0.0015, arch) + (fibre - 0.5) * fine * 0.003;
  var brow = (1.0 - smoothstep(0.0002, thick + 0.0011, abs(brow_y))) * smoothstep(0.006, 0.016, ax) * (1.0 - smoothstep(0.043, 0.056, ax));
  brow *= mix(0.85, 0.64 + 0.48 * fibre, fine);
  c = mix(c, body_number(1u).rgb * 0.44, min(1.0, brow));
  // The lips.
  let lq = clamp(1.0 - pf_sq(at.x / more.z), 0.0, 1.0);
  let my = more.y + 0.0012 * (1.0 - lq);
  let up = 0.0064 * pow(lq, 0.6) - 0.0013 * pf_bell(at.x, 0.0045);
  let lo = 0.0088 * pow(lq, 0.75);
  let lip_u = smoothstep(my - 0.0003, my + 0.0006, fy) * (1.0 - smoothstep(my + up - 0.0012, my + up + 0.0004, fy));
  let lip_l = (1.0 - smoothstep(my - 0.0006, my + 0.0003, fy)) * smoothstep(my - lo - 0.0004, my - lo + 0.0016, fy);
  let lip = (lip_u + lip_l) * step(0.001, lq);
  c *= mix(vec3f(1.0), vec3f(0.78, 0.45, 0.43), 0.92 * lip);
  c *= 1.0 - 0.55 * (1.0 - smoothstep(0.0, 0.0011, abs(fy - my))) * smoothstep(0.0, 0.2, lq);
  // Blood under the skin, thin skin under the eye, a paler forehead, blotches and pores.
  let pore = pf_noise(rp * 1100.0);
  let blot = pf_noise(rp * 95.0 + 7.0);
  let cheek = pf_bell(ax - 0.043, 0.021) * pf_bell(fy + 0.03, 0.021);
  let nose = pf_bell(ax, 0.013) * pf_bell(fy + 0.04, 0.013);
  c *= mix(vec3f(1.0), vec3f(1.12, 0.83, 0.79), min(1.0, 0.55 * cheek + 0.5 * nose) * (0.7 + 0.6 * blot));
  let under = pf_bell(dx, 0.015) * pf_bell(fy + 0.0125, 0.0055);
  c *= mix(vec3f(1.0), vec3f(0.83, 0.78, 0.83), 0.5 * under);
  c *= 1.0 - 0.3 * (1.0 - smoothstep(0.0004, 0.0018, abs(fy - yu - 0.0042))) * smoothstep(0.0, 0.4, q);
  let forehead = pf_bell(fy - 0.05, 0.03);
  c *= mix(vec3f(1.0), vec3f(1.04, 1.0, 0.9), 0.5 * forehead);
  c *= 0.97 + 0.066 * blot + 0.043 * (pore - 0.5) * fine;
  let rough = 0.56 - 0.18 * lip - 0.12 * min(1.0, nose + 0.5 * forehead) + 0.09 * (pore - 0.5) * fine;
  // What a face's own shape shades: the nostrils, under the nose, the crease beside it, the fold to the mouth, under the lip.
  let nostril = pf_bell(ax - 0.0085, 0.0042) * pf_bell(fy + 0.0545, 0.0028);
  let under_nose = pf_bell(ax, 0.016) * pf_bell(fy + 0.0605, 0.0045);
  let alar = pf_bell(ax - 0.0205, 0.004) * pf_bell(fy + 0.049, 0.008);
  let fold = pf_bell(ax - (0.022 + (-0.05 - fy) * 0.35), 0.0035) * smoothstep(-0.085, -0.07, fy) * (1.0 - smoothstep(-0.056, -0.048, fy));
  let under_lip = pf_bell(ax, 0.014) * pf_bell(fy + 0.0895, 0.004);
  let shade = clamp(0.75 * nostril + 0.3 * under_nose + 0.28 * alar + 0.14 * fold + 0.22 * under_lip, 0.0, 1.0);
  c *= mix(vec3f(1.0), vec3f(0.42, 0.22, 0.18), shade);
  let freckle = smoothstep(0.66, 0.78, pf_noise(rp * 640.0 + 11.0)) * (0.2 + 0.8 * min(1.0, cheek + 0.9 * nose + 0.3 * forehead)) * (1.0 - lip);
  c *= mix(vec3f(1.0), vec3f(0.74, 0.58, 0.48), 0.34 * freckle);
  if (weathered > 0.0) {
    let wind = smoothstep(0.25, 0.75, blot) * min(1.0, cheek + nose + 0.2);
    let fleck = smoothstep(0.62, 0.8, pf_noise(rp * 315.0 + 0.46)) * min(1.0, cheek + nose + 0.22);
    let corner = smoothstep(0.041, 0.047, ax) * (1.0 - smoothstep(0.048, 0.065, ax));
    let lines = 1.0 - smoothstep(0.0002, 0.0014, min(abs(fy + 0.005 + (0.048 - ax) * 0.22), abs(fy + 0.01 - (0.048 - ax) * 0.46)));
    let scar = (1.0 - smoothstep(0.0004, 0.0017, abs(at.x - 0.039 + fy * 0.29))) * (1.0 - smoothstep(0.007, 0.016, abs(fy - 0.019)));
    c *= 1.0 + weathered * (vec3f(0.04, -0.08, -0.09) * wind - 0.16 * fleck - 0.24 * corner * lines - 0.23 * under - 0.17 * fold);
    c = mix(c, vec3f(0.49, 0.3, 0.22), 0.84 * scar * weathered);
  }
  // Teeth above, and dark.
  let teeth = smoothstep(shut - 0.0032, shut - 0.0022, at.y) * (1.0 - smoothstep(0.011, 0.016, ax));
  c = mix(c, mix(vec3f(0.035, 0.009, 0.008), vec3f(0.3, 0.26, 0.21), teeth * 0.8), inside);
  return PfFace(c, rough);
}

// Nothing there: between two hairs, past a torn hem.
fn pf_gone() -> BodyOut { return BodyOut(vec3f(0.0), 0.0f, 1.0f, 0.0f, vec3f(0.0), false, 0.0f); }

fn body_look(b: BodyIn) -> BodyOut {
  let rp = b.rest;
  // Grain only where it is several pixels wide. Asked for everywhere, or not at all.
  let fine = 1.0 - smoothstep(0.0012, 0.004, length(fwidth(rp)));
  let made = (b.kind >> 1u) & 7u;
  let which = (b.kind >> 4u) & 15u;
  let keeps = (b.kind & 1u) == 1u;
  let cloak = (b.kind & 256u) != 0u;
  let ao = b.colour.a;
  let lit = pow(b.colour.rgb, vec3f(2.2));
  var c = lit;
  if (which > 0u) { c = body_number(which - 1u).rgb * lit * 2.0; }
  let cave = body_number(2u).w;
  let grey = dot(c, PF_GREY);
  let n1 = pf_noise(rp * 11.0);
  let n2 = pf_noise(rp * 43.0);
  var rough = 1.0;
  var metal = 0.0;
  var wrap = 0.0;
  var strand = 0.5;
  var glow = vec3f(0.0);

  if (made == 0u) {
    // Wool: felted in blotches, pilled, greyer than its dye.
    if (cloak) { c.b *= 1.0 - 0.15 * smoothstep(0.8, 1.0, b.uv.y); }
    let felt = pf_noise(rp * 150.0) * 0.6 + pf_noise(rp * 340.0) * 0.4;
    c = mix(vec3f(dot(c, PF_GREY)), c, 0.74) * (0.72 + 0.5 * n1) * (0.86 + 0.28 * n2) * (0.66 + 0.68 * felt);
    if (fine > 0.0) {
      let weave = pf_noise(rp * vec3f(700.0, 260.0, 700.0));
      let pill = smoothstep(0.7, 0.9, pf_noise(rp * 900.0)) * fine;
      c *= mix(1.0, 0.82 + 0.36 * weave, fine) * (1.0 + 0.5 * pill);
    }
    if (cloak && b.uv.y > 0.9 - 0.035 * pf_noise(vec3f(rp.x * 23.0, 0.5, rp.z * 23.0))) {
      // Its hem is worn to rags.
      let rag = pf_noise(vec3f(rp.x * 70.0, 0.5, rp.z * 70.0)) * 0.65 + pf_noise(vec3f(rp.x * 260.0, 0.5, rp.z * 260.0)) * 0.35;
      if (b.uv.y > 0.9 + 0.1 * rag) { return pf_gone(); }
      c *= 0.78;
    }
    rough = 0.95;
    wrap = 0.45;
  } else if (made == 1u) {
    let scuff = smoothstep(0.5, 0.8, pf_noise(rp * 27.0 + 3.7) * 0.6 + pf_noise(rp * 90.0) * 0.4);
    let crease = smoothstep(0.6, 0.8, pf_noise(rp * vec3f(60.0, 210.0, 60.0)));
    c *= (0.74 + 0.48 * n1) * (0.86 + 0.28 * n2) * (1.0 - 0.3 * crease);
    if (fine > 0.0) { c *= mix(1.0, 0.8 + 0.4 * pf_noise(rp * 520.0), fine); }
    c = mix(c, dot(c, PF_GREY) * vec3f(1.9, 1.55, 1.2) + 0.01, scuff * 0.32);
    rough = 0.66 - 0.16 * scuff;
    wrap = 0.25;
  } else if (made == 2u) {
    c *= 0.96 + 0.08 * n2;
    c = mix(c, dot(c, PF_GREY) * vec3f(1.16, 0.98, 0.92), 0.34);
    rough = 0.6;
    wrap = 0.45;
    let at = b.uv / 7.0;
    if (keeps && at.y > -0.5 && at.y < 0.15) {
      let f = pf_face(c, at, rp, fine, smoothstep(0.03, 0.8, b.mouth));
      c = f.colour;
      rough = f.rough;
    }
  } else if (made == 3u) {
    // Rough, dark iron.
    let worn = smoothstep(0.55, 0.85, pf_noise(rp * 60.0));
    let streak = pf_noise(rp * vec3f(600.0, 40.0, 600.0));
    rough = 0.42 + 0.2 * n2 + 0.14 * (streak - 0.5);
    metal = 0.5;
    c *= (0.7 + 0.4 * n1) * (0.85 + 0.3 * streak) * vec3f(1.0, 0.93, 0.82);
    c = mix(c, c * 1.6 + 0.02, worn * 0.4);
  } else if (made == 4u) {
    let at = b.uv / 7.0;
    rough = 0.15;
    c *= 1.0 - 0.63 * smoothstep(-0.001, 0.005, at.y);
    c *= mix(vec3f(1.0), vec3f(1.0, 0.74, 0.67), smoothstep(0.007, 0.013, abs(abs(at.x) - body_number(10u).x)));
  } else if (made == 5u) {
    strand = pf_noise(rp * vec3f(420.0, 46.0, 420.0));
    let lock = pf_noise(rp * vec3f(95.0, 9.0, 95.0));
    // Where hair is thin there are strands with skin between them.
    if (keeps && b.uv.x > 0.07 && mix(0.56, strand, fine * 0.54) < b.uv.x / 7.0) { return pf_gone(); }
    c *= (0.55 + 0.9 * strand) * (0.66 + 0.68 * lock);
    rough = 0.5;
    wrap = 0.4;
  } else {
    let gr = pf_noise(rp * 40.0 + pf_noise(rp * 9.0) * 3.0);
    let fig = pf_noise(rp * vec3f(300.0, 300.0, 18.0)) * 0.5 + pf_noise(rp * vec3f(18.0, 300.0, 300.0)) * 0.5;
    c *= (0.62 + 0.5 * gr) * (0.7 + 0.6 * fig) * (1.0 - 0.5 * smoothstep(0.78, 0.9, pf_noise(rp * 130.0)));
    rough = 0.46 + 0.2 * fig;
  }

  // ---- the light that this room gives its people beside sun, sky and lamps
  let n = b.nrm;
  let ndl = dot(n, b.to_sun);
  let round_ = clamp((ndl + wrap) / (wrap + 1.0), 0.0, 1.0) - max(ndl, 0.0);
  let sky = mix(PF_WOOD_SKY, PF_CAVE_SKY, cave);
  let ground = mix(PF_WOOD_GROUND, PF_CAVE_GROUND, cave);
  let sun = PF_SUN * b.sun * (1.0 - cave);
  let lift = PF_CAVE_LIFT * cave;
  let fill0 = sky * 0.55 + ground * 0.6;
  let fill = mix(fill0, vec3f(dot(fill0, vec3f(0.3, 0.5, 0.2))), 0.7) * wrap * 0.75;
  let pale = mix(c, sqrt(max(c, vec3f(0.0))), 0.22);
  glow += (c * sun * round_ * 0.35 + pale * (fill + lift * (0.6 + 0.4 * n.y)) * ao) * PF_ONE_PI;
  // Under the ground nothing else gives them the even light that the room has there.
  glow += c * (1.0 - metal) * mix(PF_CAVE_GROUND, PF_CAVE_SKY, n.y * 0.5 + 0.5) * cave * ao * PF_ONE_PI;
  if (made == 2u) { glow += c * vec3f(0.5, 0.12, 0.06) * sun * round_ * 0.25 * PF_ONE_PI; }
  if (made == 0u) { glow += pow(1.0 - clamp(dot(n, b.to_eye), 0.0, 1.0), 3.0) * sky * 0.05 * ao; }
  let right = normalize(vec3f(b.to_eye.z, 0.0, -b.to_eye.x) + vec3f(1e-4, 0.0, 0.0));
  let above = cross(b.to_eye, right);
  if (made == 4u) {
    let bright = dot(sky, vec3f(0.3333));
    let half_ = normalize(normalize(b.to_sun + vec3f(0.0, 0.7, 0.0)) + b.to_eye);
    let spot = pow(max(dot(n, half_), 0.0), 260.0) * (1.0 - cave);
    let mirror = normalize(b.to_eye - right * 0.245 + above * 0.178);
    let glint = mix(0.16, 1.17, fine) * pow(max(0.0, dot(n, mirror)), mix(37.0, 335.0, fine));
    glow += vec3f(0.91, 0.96, 1.0) * (spot * 0.44 + glint) * bright + c * 0.28 * bright * PF_ONE_PI;
  }
  if (made == 5u) {
    // A band of shine across the strands, which run down the head.
    let along = normalize(vec3f(0.0, 1.0, 0.0) - n * n.y + n * (strand - 0.5) * 0.4 + vec3f(1e-4, 0.0, 0.0));
    let th = dot(along, normalize(normalize(b.to_sun + vec3f(0.0, 0.9, 0.0)) + b.to_eye));
    glow += (c * 2.4 + 0.012) * pow(max(1.0 - th * th, 0.0), 30.0) * (sun * 0.04 + sky * 0.4 + lift * 0.3) * ao * PF_ONE_PI;
  }

  // ---- what every surface of the zone gets (../shaders/light.ts): most of the sky's light that its bake took, and forest air
  if (cave < 0.5) {
    glow += c * (1.0 - metal) * mix(PF_DOWN, PF_UP, n.y * 0.5 + 0.5) * (1.0 - b.open) * ao * PF_ONE_PI * (1.0 - @dim);
    let way = clamp(b.dist, 4.0, 44.0) - 4.0;
    let y = body_number(0u).w + rp.y + b.to_eye.y * (b.dist - way * 0.5 - 4.0);
    let low = 1.0 - smoothstep(4.0, 10.0, y);
    let beam = @open * (0.54 + 0.46 * low) * (1.0 - smoothstep(14.0, 34.0, y)) * (0.00059 + 0.00286 * pow(max(-dot(b.to_sun, b.to_eye), 0.0), 5.0));
    glow += @strength * way * (vec3f(1.0, 0.815, 0.51) * beam + vec3f(0.43, 0.67, 0.8) * (0.00087 * (1.0 - 0.55 * @open) * low));
  }
  return BodyOut(c, metal, clamp(rough, 0.05, 1.0), ao, glow, true, 1.0f);
}
