// The land: turf, trodden earth, gravel, sand and glass, and the rock of the ridges (the room: world/terrain.ts).
import { shader } from './common.ts';
import { STORY } from './world.ts';

const turn = (c: number, s: number): string => `vec4f(${c}, ${-s}, ${s}, ${c})`;
/** The great fractures of the ridges and the dark runs of water. One word takes them away again, near and far. */
const FRACTURES = true;
const cracked = (code: string): string => (FRACTURES ? code : '');
export const land = shader({
  name: 'land', params: { lamps: .44, slag: 0 }, uses: ['noise', 'clouds', 'lit', 'lamps', 'end'],
  // (what the far look reads has to be among the first six)
  textures: ['noise', 'rock', 'ground', 'splat', 'story', 'track', 'grass', 'grass_n', 'dirt', 'dirt_n', 'gravel', 'gravel_n', 'sand', 'rock_n', 'litter'],
  code: STORY + /* wgsl */ `
fn @r(b: vec4f, v: vec2f) -> vec2f { return vec2f(dot(b.xy, v), dot(b.zw, v)); }
fn @back(b: vec4f, v: vec2f) -> vec2f { return vec2f(b.x * v.x + b.z * v.y, b.y * v.x + b.w * v.y); }
fn @z(m: MaterialRow, p: PixelIn, s: f32, o: f32) -> vec4f { return ws_tex(m, $noise, p.pos.xz * s + o, p.ddx_pos.xz * s, p.ddy_pos.xz * s); }
fn @y(m: MaterialRow, q: vec2f, g: f32) -> vec4f { return ws_tex(m, $noise, q, vec2f(g, 0.0), vec2f(0.0, g)); }
${cracked(`// How much of a great fracture is here: dark clefts tens of metres apart, in two sets.
fn @cleft(q: vec2f) -> f32 { let d = min(fract(q), 1.0 - fract(q)) * vec2f(27.0, 41.0); return 1.0 - smoothstep(.25, 1.5, min(d.x, d.y)); }`)}
fn @box(a: f32, b: f32, c: f32, d: f32, x: f32) -> f32 { return smoothstep(a, b, x) * (1.0 - smoothstep(c, d, x)); }
// The ridges from afar: the cracks of the rock's own picture, the lines of its beds and its ledges, at the same places as below. Blotches,
// wet streaks and lime are as wide as the points lie apart, so the paint has them already. The joints have faded in the room by then.
fn far_land(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  let at = p.pos;
  let slope = 1.0 - p.nrm.y;
  let rw = smoothstep(.28, .46, slope);
  if (rw <= 0.0) { return Far(vec3f(0.0), vec3f(1.0), 0.0); }
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let xz = at.xz;
  let macro_ = @z(m, p, .011, 0.0).r;
  let macro2 = @z(m, p, .063, .4).g;
  let an = abs(p.nrm);
  let bx = an.x / (an.x + an.z + 1e-4) > .5;
  let side = select(at.xy, at.zy, bx);
  let sx = select(p.ddx_pos.xy, p.ddx_pos.zy, bx);
  let sy = select(p.ddy_pos.xy, p.ddy_pos.zy, bx);
  let topP = smoothstep(.62, .8, p.nrm.y);
  let wallK = smoothstep(.4, .58, slope);
  var c = ws_tex(m, $rock, side * .09, sx * .09, sy * .09).rgb;
  let wall = @y(m, vec2f(dot(xz, vec2f(.0092, .0071)), at.y * .019) + .21, g * .015).b;
  c = mix(c, ws_tex(m, $rock, side * .031 + .37, sx * .031, sy * .031).rgb * 1.05, smoothstep(.28, .72, wall) * .62);
  c *= mix(1.0, .42 + 1.25 * dot(ws_tex(m, $rock, side * .0126 + .37, sx * .0126, sy * .0126).rgb, vec3f(.3333)), .8);
  let bed = @y(m, vec2f((at.y + (macro2 - .5) * 5.0 + (macro_ - .5) * 9.0) * .021, .37), g * .021).r;
  c *= 1.0 - (1.0 - smoothstep(0.0, .035, abs(bed - .5))) * .32 * (1.0 - topP);
  if (wallK > 0.0) {
    var sb = (at.y - 2.6 * sin(at.x * .021 + at.z * .013) - 3.1 * sin(at.z * .017 - at.x * .009) - .13 * at.z + .08 * at.x) / 11.0;
    sb += (@y(m, xz * .019 + at.y * .004, g * .019).r - .5) * .3 + (@z(m, p, .083, 0.0).g - .5) * .12;
    let sf = fract(sb);
    let on = smoothstep(.36, .46, @y(m, vec2f(dot(xz, vec2f(.0087, .0061)), floor(sb) * .173 + .31), g * .01).g) * wallK;
    let lip = smoothstep(.875, .89, sf);
    c *= 1.0 - on * .42 * smoothstep(.3, .875, sf) * (1.0 - lip);
    c = mix(c, c * vec3f(1.46, 1.38, 1.22), on * lip);
${cracked(`    let across = mix(at.z, at.x, smoothstep(-.25, .25, an.z - an.x));
    let fw = @y(m, vec2f(across, at.y) * .0041, g * .0041).g * 2.2;
    c *= 1.0 - .5 * wallK * @cleft(vec2f((across + at.y * .42) / 27.0 + fw, (across - at.y * .31) / 41.0 - fw * .7));`)}
  }
  // The divisor is the mean of all this over the zone's faces; the clefts take 4 % of it.
  return Far(vec3f(0.0), mix(vec3f(1.0), c / vec3f(${(FRACTURES ? [.733, .724, .704] : [.763, .754, .733]).join(', ')}), rw), 0.0);
}
fn surface_land(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let at = p.pos;
  let xz = at.xz;
  let gx = p.ddx_pos.xz;
  let gy = p.ddy_pos.xz;
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let mu = (xz + 250.0) * .002;
  var cm = ws_tex(m, $ground, mu, gx * .002, gy * .002);
  var sp = ws_tex(m, $splat, mu, gx * .002, gy * .002);
  let st = ws_tex(m, $story, mu, gx * .002, gy * .002);
  // Every picture is read only where it shows: a look costs more than all the sums around it.
  var worn = 0.0;
  if (st.r > .02) { worn = smoothstep(.22, .55, st.r + (@z(m, p, .15, 0.0).b - .5) * .4); }
  sp = vec4f(max(sp.r, worn), sp.g, sp.b * (1.0 - worn * .6), sp.a);
  cm = vec4f(mix(cm.rgb, cm.rgb * vec3f(.95, .88, .8), worn * .6), cm.a * (1.0 - worn));
  let wn = p.nrm;
  let slope = 1.0 - wn.y;
  let rockW = clamp(max(sp.g, smoothstep(.24, .46, slope)), 0.0, 1.0);
  let macro_ = @z(m, p, .011, 0.0).r;
  let macro2 = @z(m, p, .063, .4).g;
  let far = smoothstep(25.0, 110.0, p.dist);
  let bg = ${turn(.92, .39)};
  let bd = ${turn(.8, -.6)};
  let bv = ${turn(.97, .26)};
  let ud = @r(bd, xz) * .7;
  let ug = @r(bg, xz) * .39;
  let topP = smoothstep(.62, .8, wn.y);
  let an = abs(wn);
  let bx = smoothstep(.35, .65, an.x / (an.x + an.z + 1e-4));
  let side = select(at.xy, at.zy, bx > .5);
  let sx = select(p.ddx_pos.xy, p.ddx_pos.zy, bx > .5);
  let sy = select(p.ddy_pos.xy, p.ddy_pos.zy, bx > .5);
  var rA = vec4f(0.0);
  var rN = vec2f(0.0);
  var rw = 0.0;
  var lean = vec2f(0.0);
  let wallK = smoothstep(.4, .58, slope);
  if (rockW > .01) {
    rA = ws_tex(m, $rock, side * .09, sx * .09, sy * .09);
    rN = ws_tex(m, $rock_n, side * .09, sx * .09, sy * .09).xy - .5;
    rw = clamp((rockW - .5 + (rA.r - .5) * .6) * 3.0 + .5, 0.0, 1.0);
    var c = rA.rgb;
    if (far > 0.0) { c *= mix(1.0, .42 + 1.25 * dot(ws_tex(m, $rock, side * .0126 + .37, sx * .0126, sy * .0126).rgb, vec3f(.3333)), .8 * far); }
    let wall = @y(m, vec2f(dot(xz, vec2f(.0092, .0071)), at.y * .019) + .21, g * .015).b;
    if (wall > .28) { c = mix(c, ws_tex(m, $rock, side * .031 + .37, sx * .031, sy * .031).rgb * 1.05, smoothstep(.28, .72, wall) * .62); }
    c *= mix(.82, 1.15, smoothstep(.25, .75, macro2 * .45 + wall * .55));
    let bed = @y(m, vec2f((at.y + (macro2 - .5) * 5.0 + (macro_ - .5) * 9.0) * .021, .37), g * .021).rg;
    c = c * (mix(.76, 1.1, smoothstep(.3, .7, bed.x)) * (1.0 - (1.0 - smoothstep(0.0, .035, abs(bed.x - .5))) * .32 * (1.0 - topP))) * mix(vec3f(1.0), vec3f(1.14, .98, .84), smoothstep(.6, .64, bed.y));
    // what only a wall has: ledges, joints, wet streaks and lime
    if (wallK > 0.0) {
      var sb = (at.y - 2.6 * sin(at.x * .021 + at.z * .013) - 3.1 * sin(at.z * .017 - at.x * .009) - .13 * at.z + .08 * at.x) / 11.0;
      sb += (@y(m, xz * .019 + at.y * .004, g * .019).r - .5) * .3 + (@z(m, p, .083, 0.0).g - .5) * .12;
      let sf = fract(sb);
      let on = smoothstep(.36, .46, @y(m, vec2f(dot(xz, vec2f(.0087, .0061)), floor(sb) * .173 + .31), g * .01).g) * wallK;
      let lip = smoothstep(.875, .89, sf);
      c *= 1.0 - on * .42 * smoothstep(.3, .875, sf) * (1.0 - lip);
      c = mix(c, c * vec3f(1.46, 1.38, 1.22) + .02, on * lip);
      let jf = wallK * (1.0 - smoothstep(160.0, 240.0, p.dist));
      if (jf > 0.0) {
        let jr = floor(sb * 2.0);
        let jw = @z(m, p, .013, 0.0).r * 1.7;
        let ja = (at.x * .62 + at.z * .78) / 4.6 + jr * .43 + jw;
        let jb = (at.x * .78 - at.z * .62) / 5.3 + jr * .29 - jw;
        let tone = @y(m, vec2f(floor(ja) * .173 + floor(jb) * .117, jr * .091) + .05, 0.0).g;
        let fa = fract(ja);
        let fb = fract(jb);
        let fc = fract(sb * 2.0);
        let gap = min(min(min(fa, 1.0 - fa) * 4.6, min(fb, 1.0 - fb) * 5.3), min(fc, 1.0 - fc) * 5.5);
        c *= 1.0 + jf * ((tone - .5) * .42 - .36 * (1.0 - smoothstep(.08, .42, gap)));
        lean = (@y(m, vec2f(floor(ja) * .291 + jr * .153, floor(jb) * .217) + .41, 0.0).rg - .5) * vec2f(1.7, 1.1) * jf;
      }
      let across = mix(at.z, at.x, smoothstep(-.25, .25, an.z - an.x));
      var wet = smoothstep(.55, .72, @y(m, vec2f(across * .021, at.y * .0023 + .2), g * .021).r);
      if (wet > 0.0) { wet *= .5 + .5 * smoothstep(.3, .7, @y(m, vec2f(across * .11, at.y * .012), g * .11).g); }
      let lime = smoothstep(.6, .77, @y(m, vec2f(across * .017 + .63, at.y * .0019 + .71), g * .017).g) * (1.0 - wet);
      c *= mix(vec3f(1.0), vec3f(.6, .62, .68), wallK * wet * .8);
      c = mix(c, c * vec3f(1.36, 1.31, 1.2), wallK * lime * .6);
${cracked(`      let fw = @y(m, vec2f(across, at.y) * .0041, g * .0041).g * 2.2;
      let fq = vec2f((across + at.y * .42) / 27.0 + fw, (across - at.y * .31) / 41.0 - fw * .7);
      let ft = @y(m, floor(fq) * vec2f(.317, .229) + vec2f(.11, .57), 0.0).r;
      c *= 1.0 + wallK * ((ft - .5) * .5 - .5 * @cleft(fq));`)}
    }
${cracked(`    let drip = smoothstep(.3, .6, slope) * (1.0 - topP);
    if (drip > 0.0) { c *= 1.0 - .2 * drip * smoothstep(.56, .78, @y(m, vec2f(dot(xz, vec2f(.083, .061)), at.y * .0055 + .63), g * .103).r); }`)}
    c = mix(c, c * vec3f(1.13, 1.1, 1.04) + .01, topP);
    let survey = smoothstep(120.0, 140.0, at.x) * smoothstep(80.0, 101.0, at.z) * rw;
    if (survey > .001) {
      let strike = at.y + .048 * at.z + 1.5 * sin(at.z * .064) + .65 * macro2;
      let cycle = fract(strike / 6.8);
      let cap = @box(.55, .62, .91, .96, cycle);
      let shale = 1.0 - smoothstep(.08, .25, cycle);
      c *= mix(vec3f(1.0), mix(vec3f(.77, .77, .82), vec3f(1.31, 1.18, 1.01), cap) * ((1.0 - .32 * shale) * (.83 + .17 * smoothstep(.03, .16, fract(strike / 2.25 + .16 * macro_)))), survey);
    }
    rA = vec4f(c, rA.a);
  }
  let soil = 1.0 - rw;
  // the loose ground, only where rock doesn't cover it: turf, then earth with stones in it, gravel, and sand
  var sA = vec4f(0.0);
  var sN = vec2f(0.0);
  var vA = vec4f(0.0);
  var vT = vec2f(0.0);
  var sand = vec4f(0.0);
  var dW = 0.0;
  if (soil > 0.0) {
    let glassy = sp.a > .6;
    var edge = 0.0;
    if (max(sp.r, sp.b) >= .02 || sp.a >= .01) {
      let fray = @z(m, p, .19, 0.0).gb;
      edge = (fray.x - .5) * .9 + (fray.y - .5) * .35;
    }
    var gA0 = vec4f(0.0);
    var dA = vec4f(0.0);
    if (sp.r < 1.0) { gA0 = ws_tex(m, $grass, ug, @r(bg, gx) * .39, @r(bg, gy) * .39); }
    if (sp.r >= .02) {
      dA = ws_tex(m, $dirt, ud, @r(bd, gx) * .7, @r(bd, gy) * .7);
      dW = smoothstep(.38, .62, sp.r + (edge + (dA.r - gA0.r) * .6) * (1.0 - smoothstep(.85, 1.0, sp.r)));
    }
    let uv = @r(bv, xz) * .47;
    let vx = @r(bv, gx) * .47;
    let vy = @r(bv, gy) * .47;
    if (dW > 0.0 || sp.b >= .02 || glassy) { vA = ws_tex(m, $gravel, uv, vx, vy); }
    let vW = smoothstep(.38, .62, sp.b + (edge + (vA.r - .5) * .5) * step(.02, sp.b) * (1.0 - smoothstep(.85, 1.0, sp.b)));
    if (dW > 0.0 || vW > 0.0 || glassy) { vT = @back(bv, ws_tex(m, $gravel_n, uv, vx, vy).xy - .5); }
    if (dW < 1.0) {
      sN = @back(bg, ws_tex(m, $grass_n, ug, @r(bg, gx) * .39, @r(bg, gy) * .39).xy - .5);
      sA = gA0;
      if (far > 0.0) { sA = vec4f(mix(gA0.rgb, ws_tex(m, $grass, ug * .13, @r(bg, gx) * .0507, @r(bg, gy) * .0507).rgb * 1.04, far * .75), gA0.a); }
    }
    if (dW > 0.0) {
      let stones = smoothstep(.6, .72, @z(m, p, .047, .71).r + (vA.r - .5) * .25) * .85;
      var eA = mix(dA, vec4f(vA.rgb * 1.05, vA.a), stones);
      if (far > 0.0) { eA = vec4f(mix(eA.rgb, ws_tex(m, $dirt, ud * .11, @r(bd, gx) * .077, @r(bd, gy) * .077).rgb, far * .75), eA.a); }
      sA = mix(sA, eA, dW);
      sN = mix(sN, mix(@back(bd, ws_tex(m, $dirt_n, ud, @r(bd, gx) * .7, @r(bd, gy) * .7).xy - .5), vT, stones), dW);
    }
    let nW = smoothstep(.15, .35, sp.a + edge * .5 * step(.01, sp.a) * (1.0 - smoothstep(.42, .5, sp.a)));
    if (nW > 0.0 || glassy) { sand = ws_tex(m, $sand, ud.yx * .9, @r(bd, gx).yx * .63, @r(bd, gy).yx * .63); }
    sA = mix(mix(sA, vA, vW), sand, nW);
    sN = mix(mix(sN, vT, vW), vec2f(0.0), nW * .7);
  }
  var alb = cm.rgb * mix(sA.rgb * 1.25, rA.rgb * 1.2, rw) * ((.86 + .3 * macro_ + .1 * macro2) * mix(1.0, .62, cm.a * soil));
  let lum0 = dot(alb, vec3f(.27, .56, .17));
  alb = mix(alb, mix(vec3f(lum0), alb, .85), dW * soil);
  alb = mix(alb, lum0 * vec3f(.84, .65, .47), worn * dW * soil * .74);
  var rough = mix(sA.a, rA.a, rw);
  // The south dock's flood bank is faced with coursed stone, up to a chalk line where the water stood. Only there is its picture read.
  if (at.z > 222.0 && at.x > 12.0 && at.x < 83.0 && at.y < 14.0) {
    let margin = min(min(at.x - 12.0, 83.0 - at.x), min((14.0 - at.y) * .55, (at.z - 222.0) * .6));
    let dressed = smoothstep(.16, 1.1, margin + .58 * (macro2 - .5));
    if (dressed > 0.0) {
      // (the room reads a picture of masonry; a shader may read sixteen, and this one does: so its courses are reckoned, 45 cm high with blocks of 1.3 m)
      let up = (.62 * at.y + .75 * (at.z - 224.0)) / .446;
      let row = floor(up);
      let on = at.x / 1.32 + .5 * row + .3 * sin(row * 2.4);
      let own = @y(m, vec2f(floor(on) * .173 + .09, row * .117 + .31), 0.0).rg;
      let edge = min(min(fract(up), 1.0 - fract(up)) * .446, min(fract(on), 1.0 - fract(on)) * 1.32);
      let joint = (1.0 - smoothstep(.012, .04 + .7 * g, edge)) * (1.0 - smoothstep(.1, .3, g));
      let ashlar = mix(vec3f(.59) * (.8 + .4 * own.x), vec3f(.44, .4, .35), joint);
      let along = mix(at.z, at.x, smoothstep(-.25, .25, an.z - an.x));
      let damp = smoothstep(.55, .72, @y(m, vec2f(along * .021, at.y * .0023 + .2), g * .021).r) * (.5 + .5 * smoothstep(.3, .7, @y(m, vec2f(along * .11, at.y * .012), g * .11).g));
      let surge = at.y + .4 * macro2 + .18 * @y(m, vec2f(dot(xz, vec2f(.083, .061)), at.y * .0055 + .63), g * .103).r;
      let tint = mix(vec3f(.3, .63, .57), vec3f(.93, .9, .76), smoothstep(.45, 2.1, surge));
      let chalk = (1.0 - smoothstep(.056, .124, abs(surge - 2.55))) * smoothstep(.22, .73, macro2);
      alb = mix(alb, ashlar * tint * (mix(.59, 1.32, macro2) * (1.0 - .24 * damp)) + chalk * vec3f(.24, .18, .095), dressed * .9);
      rough = mix(rough, mix(.59, .86, smoothstep(0.0, 2.0, at.y)), dressed);
    }
  }
  if (st.a > .02) {
    let lt = ws_tex(m, $litter, ug * .7, @r(bg, gx) * .273, @r(bg, gy) * .273);
    let lm = smoothstep(0.0, .08, max(lt.r, lt.g) - lt.b * .5 + (macro2 - .5) * .2 - mix(.8, .22, st.a)) * soil;
    alb = mix(alb, lt.rgb * 1.1, lm);
    rough = mix(rough, .85, lm);
  }
  let glass = smoothstep(.6, .9, sp.a) * soil;
  if (glass > .001) {
    let c1 = @z(m, p, .043, .2);
    let c2 = @y(m, at.zx * .071 + .7, g * .071);
    let crack = (1.0 - smoothstep(.005, .017, min(abs(c1.r - .5), abs(c2.g - .5)))) * (1.0 - smoothstep(28.0, 60.0, p.dist));
    let slab = mix(.84, 1.16, step(.5, c1.r)) * mix(.92, 1.08, step(.5, c2.g));
    let drift = smoothstep(.45, .51, macro2 * .75 + macro_ * .45 - .12 + (c1.g - .5) * .1);
    let vein = (1.0 - smoothstep(.005, .02, abs(@z(m, p, .019, .61).b + (c2.b - .5) * .04 - .5))) * smoothstep(.3, .5, macro_);
    var c = mix(vec3f(.125, .17, .225), vec3f(.045, .05, .065), drift * .9) * ((.7 + .6 * sand.r) * slab * (1.0 - crack * .6));
    c = mix(c, vec3f(.36, .49, .51), vein * .62);
    let fused = smoothstep(.51, .67, macro2 * .64 + c1.g * .36);
    alb = mix(alb, mix(vA.rgb * vec3f(.24, .225, .19) * (.69 + .5 * macro_), c * vec3f(.76, .83, .81), fused), glass);
    rough = mix(rough, mix(.92, mix(.38, .76, crack), fused), glass);
    sN = mix(sN, vT, glass * (1.0 - fused));
  }
  var tilt = vec3f(0.0);
  let told = @story(st, vec4f(alb, rough), soil, p, m, &tilt);
  let tx = normalize(cross(wn, vec3f(0.0, 0.0, 1.0)) + vec3f(1e-4, 0.0, 0.0));
  let tz = cross(tx, wn);
  let soft = normalize(wn + (tx * sN.x + tz * sN.y) * (2.0 * mix(.75, .25, cm.a)));
  let rx = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), bx > .5);
  let up = vec3f(0.0, 1.0, 0.0);
  let bumps = (rx * rN.x + up * rN.y) * 1.8;
  var facet = cross(p.ddx_pos, p.ddy_pos);
  facet = facet * sign(dot(facet, wn)) / max(length(facet), 1e-12);
  var hard = normalize(wn + bumps);
  hard = normalize(mix(hard, facet + (hard - wn) * .5, .75 * (1.0 - smoothstep(40.0, 90.0, p.dist))));
  hard = normalize(hard + rx * lean.x + up * lean.y);
  let nn = normalize(mix(soft, hard, rw) + tilt);
  let open = ws_tex(m, $track, mu, gx * .002, gy * .002).a;
  var sun = p.sun;
  if (sun > 0.0) { sun *= @clouds(p, m, z); }
  let c = @lit(told.rgb, nn, told.a, 0.0, open, sun, p, z) + told.rgb * @lamps(m, p, nn, $lamps + $slag * @slag(p.pos), -12.0) * (.3183099 * mix(1.0, open, .6));
  return @end(c, 1.0, nn, p, z);
}` });
