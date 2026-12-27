// The rock and the ground of the mesa (the room: base/mat.ts `terrainNode`, base/lode.ts).
// The mesh's normal is the ground's rounded one; the true facet comes from the pixel's own slopes.
// Extra numbers: how open the point is, how much of it is packed earth, sky seen, shade of a far cliff. The point colour is the light of the lamps.
import { rgb, shader, SKY, v3 } from './common.ts';

const TEX = ['noise', 'detail'] as const, SUN = v3(SKY.towards), s = Math.hypot(SKY.towards[0], SKY.towards[2]), S2 = `vec2f(${(SKY.towards[0] / s).toFixed(6)}, ${(SKY.towards[2] / s).toFixed(6)})`;
const EXTRA = ['aOpen', 'aEarth', 'aSky', 'aShade'];
const READ = /* wgsl */ `
fn @N(m: MaterialRow, q: vec2f, gx: vec2f, gy: vec2f, s: f32, o: f32) -> vec4f { return ws_tex(m, $noise, q * s + o, gx * s, gy * s); }
fn @D(m: MaterialRow, q: vec2f, gx: vec2f, gy: vec2f, s: vec2f, o: vec2f) -> vec4f { return ws_tex(m, $detail, q * s + o, gx * s, gy * s); }
fn @facet(p: PixelIn, sn: vec3f) -> vec3f {
  let c = cross(p.ddx_pos, p.ddy_pos);
  let l = dot(c, c);
  if (l < 1e-24) { return sn; }
  let n = c / sqrt(l);
  return select(-n, n, dot(n, sn) > 0.0);
}
fn @grazed(n: vec3f, sn: vec3f) -> vec3f {
  let a = dot(n, ${SUN});
  let b = dot(sn, ${SUN});
  let lone = (1.0 - smoothstep(-.08, .14, a)) * smoothstep(.02, .24, b) + smoothstep(-.14, .08, a) * (1.0 - smoothstep(-.24, -.02, b));
  return normalize(mix(n, sn, max(1.0 - smoothstep(.1, .42, abs(b)), lone)));
}`;
/** The cliff's blocks: upright columns some eleven metres across, each cut into lengths. x, y: numbers of the block's own; z: metres to its edge. */
const BLOCK = /* wgsl */ `
fn @block(m: MaterialRow, along: f32, y: f32, ga: vec2f) -> vec3f {
  let warp = ws_tex(m, $noise, vec2f(along / 190.0, y / 150.0), vec2f(ga.x * .006), vec2f(ga.y * .006)).rg - .5;
  let u = along / 11.0 + warp.x * 2.2;
  let col = floor(u);
  let tall = ws_hash2(vec2f(col, 9.0)) * 8.0 + 5.0;
  let v = y / tall + warp.y * .8 + ws_hash2(vec2f(col, 3.0)) * 5.3;
  let row = floor(v);
  let fu = u - col;
  let fv = v - row;
  return vec3f(ws_hash2(vec2f(col, row + 40.0)), ws_hash2(vec2f(col + 170.0, row + 90.0)), min(min(fu, 1.0 - fu) * 11.0, min(fv, 1.0 - fv) * tall));
}`;

/** Everything under the sky: strata on the faces, sand on the flats, roads, stones, the river's bed. */
export const land = shader({
  name: 'land', uses: ['fall', 'clouds', 'ambient', 'sun', 'end'], textures: [...TEX, 'strata', 'roads', 'roadHeight', 'roadMiddle'], extra: EXTRA,
  code: READ + BLOCK + /* wgsl */ `
fn @stone(m: MaterialRow, q: vec2f, gx: vec2f, gy: vec2f, s: f32, o: f32, reach: f32) -> vec4f {
  let here = @D(m, q, gx, gy, vec2f(s), vec2f(o)).b - .5;
  let to = abs(@D(m, q, gx, gy, vec2f(s), o + ${S2} * reach).b - .5);
  let body = abs(here);
  return vec4f(smoothstep(.06, .12, here), smoothstep(.06, .12, -here), max(body - to, 0.0), max(to - body, 0.0));
}
// Far away only the colours at the points are known. This is what blocks, beds and partings do to them, at the same places.
fn @rock(m: MaterialRow, yy: f32, gx: f32, gy: f32) -> vec3f {
  let c = ws_tex(m, $strata, vec2f(.5, yy * .001953125), vec2f(0.0, gx * .00195), vec2f(0.0, gy * .00195)).rgb;
  let paleK = smoothstep(.2, .44, dot(c * vec3f(.86, .65, .78), vec3f(.3, .5, .2)));
  return c * mix(vec3f(.5, .86, 1.36), vec3f(.74, .62, .54), paleK) * (1.0 - paleK * .54);
}
fn far_land(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  let wp = p.pos + 250.0;
  let xz = wp.xz;
  let gx = p.ddx_pos.xz;
  let gy = p.ddy_pos.xz;
  let sn = p.nrm;
  let on = 1.0 - smoothstep(.5, .9, sn.y);
  let sideways = abs(sn.x) > abs(sn.z);
  let along = select(wp.x, wp.z, sideways);
  let ga = vec2f(select(p.ddx_pos.x, p.ddx_pos.z, sideways), select(p.ddy_pos.x, p.ddy_pos.z, sideways));
  let wall = vec2f(along, wp.y);
  let wx = vec2f(ga.x, p.ddx_pos.y);
  let wy = vec2f(ga.y, p.ddy_pos.y);
  let blk = @block(m, along, wp.y, ga);
  let column = @D(m, wall, wx, wy, vec2f(.015625, .00909091), vec2f(0.0));
  let course = @D(m, wall, wx, wy, vec2f(.04545455, .1), vec2f(0.0));
  let yy = wp.y + (@N(m, xz, gx, gy, .00322581, 0.0).r - .5) * 16.0 + (@N(m, xz, gx, gy, .02173913, 0.0).g - .5) * 3.0;
  // The points know the strata as they are over some twenty metres; what is finer comes from the picture.
  // The last numbers are the mean of this over the picture, so that it makes no face brighter or darker as a whole.
  let beds = clamp(@rock(m, yy, p.ddx_pos.y, p.ddy_pos.y) / max(@rock(m, yy, 20.0, 20.0), vec3f(.01)), vec3f(.4), vec3f(2.0)) / vec3f(.98, .93, .89);
  let face = ws_tex(m, $noise, vec2f((wp.x + wp.z) / 23.0, wp.y / 90.0), vec2f((gx.x + gx.y) / 23.0, p.ddx_pos.y / 90.0), vec2f((gy.x + gy.y) / 23.0, p.ddy_pos.y / 90.0)).g;
  // As in surface_land. .884 is its mean over the pictures.
  let tone = (1.0 - smoothstep(.56, .78, face) * .42) * (column.g * .3 + .85) * (course.g * .2 + .9)
    * (1.0 - @fall(0.0, max(.3, min(p.dist, 240.0) * .0035), blk.z) * .4) * (1.0 - smoothstep(.3, .7, column.r) * .08) * (1.0 - course.r * .09) / .884;
  let side = normalize(vec3f(sn.z, 0.0, -sn.x) + vec3f(1e-4, 0.0, 0.0));
  let toSun = (dot(side, ${SUN}) * (blk.x - .5) + (blk.y - .5) * ${SKY.towards[1].toFixed(5)}) * 2.0;
  let tint = mix(vec3f(.84, .74, .8), vec3f(1.12, 1.2, 1.02), smoothstep(-.5, .5, toSun)) / vec3f(.98, .97, .91);
  let cg = column.g - .5;
  let kg = (course.g - .5) * .2;
  let tilt = side * clamp((blk.x - .5) * 1.5 + cg * .35 + kg, -.55, .55) + vec3f(0.0, clamp((blk.y - .5) * 1.1 - cg * .25 + kg, -.55, .55), 0.0);
  // The zone's light is finished: how much of it is sun follows from the room's sun and its light from around.
  let sun = 3.2 * max(dot(sn, ${SUN}), 0.0);
  return Far(tilt * (-1.8 * on), mix(vec3f(1.0), beds * tint * tone, on), sun / (sun + .9));
}
fn surface_land(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let wp = p.pos + 250.0;
  let xz = wp.xz;
  let gx = p.ddx_pos.xz;
  let gy = p.ddy_pos.xz;
  let sn = normalize(p.nrm);
  let nt = @facet(p, sn);
  let up = mix(nt.y, sn.y, .85);
  let sky = p.extra.z;
  let d = p.dist;
  let nLow = @N(m, xz, gx, gy, .00322581, 0.0).r;
  let nMid = @N(m, xz, gx, gy, .02173913, 0.0).g;
  let sideways = abs(sn.x) > abs(sn.z);
  let along = select(wp.x, wp.z, sideways);
  let ga = vec2f(select(p.ddx_pos.x, p.ddx_pos.z, sideways), select(p.ddy_pos.x, p.ddy_pos.z, sideways));
  let wall = vec2f(along, wp.y);
  let wx = vec2f(ga.x, p.ddx_pos.y);
  let wy = vec2f(ga.y, p.ddy_pos.y);
  let flatly = sn.y > .65;
  let q = select(wall, xz, flatly);
  let qx = select(wx, gx, flatly);
  let qy = select(wy, gy, flatly);
  let nFine = @N(m, q, qx, qy, .2, .31).b;
  let nGrain = @N(m, q, qx, qy, .3030303, .17).b;
  // Every picture is read only where it shows: a look costs more than all the sums around it. On a face the ground's own noise moves the edge of the sand by .23 at most.
  var lies = up + (nMid - .5) * .24;
  if (flatly) {
    lies += (nFine - .5) * .16 + (nGrain - .5) * .3;
  } else if (lies > .27) {
    lies += (@N(m, xz, gx, gy, .2, .31).b - .5) * .16 + (@N(m, xz, gx, gy, .3030303, .17).b - .5) * .3;
  } else {
    lies = 0.0;
  }
  let flatness = smoothstep(.5, .9, lies);
  let faceC = 1.0 - smoothstep(.58, .9, nt.y);
  let n0 = @grazed(nt, sn);
  let stony = flatness < 1.0 || up < .97;
  var blk = vec3f(.5, .5, 9.0);
  var column = vec4f(.5);
  var course = vec4f(.5);
  if (stony || n0.y < .9) {
    blk = @block(m, along, wp.y, ga);
    column = @D(m, wall, wx, wy, vec2f(.015625, .00909091), vec2f(0.0));
    course = @D(m, wall, wx, wy, vec2f(.04545455, .1), vec2f(0.0));
  }

  // ---- rock: strata by height, blocks, thin beds, varnish
  var rock = vec3f(0.0);
  if (stony) {
    let yy = wp.y + (nLow - .5) * 16.0 + (nMid - .5) * 3.0 + (nFine - .5) * .9;
    rock = ws_tex(m, $strata, vec2f(.5, yy * .001953125), vec2f(0.0, p.ddx_pos.y * .00195), vec2f(0.0, p.ddy_pos.y * .00195)).rgb * vec3f(.86, .65, .78);
    let paleK = smoothstep(.2, .44, dot(rock, vec3f(.3, .5, .2)));
    rock *= mix(vec3f(.5, .86, 1.36), vec3f(.74, .62, .54), paleK) * (1.0 - paleK * .54);
    let nFace = ws_tex(m, $noise, vec2f((wp.x + wp.z) / 23.0, wp.y / 90.0), vec2f((gx.x + gx.y) / 23.0, p.ddx_pos.y / 90.0), vec2f((gy.x + gy.y) / 23.0, p.ddy_pos.y / 90.0)).g;
    let sideC = normalize(vec3f(sn.z, 0.0, -sn.x) + vec3f(1e-4, 0.0, 0.0));
    let toSun = (dot(sideC, ${SUN}) * (blk.x - .5) + (blk.y - .5) * ${SKY.towards[1].toFixed(5)}) * 2.0;
    let sy = yy + dot(xz, vec2f(.035, .022));
    let gs = vec2f(0.0, .071) * (abs(p.ddx_pos.y) + abs(p.ddy_pos.y));
    let b2 = ws_tex(m, $noise, vec2f(.37, sy * .071), gs, gs).g;
    let nearBed = @fall(70.0, 240.0, d);
    let thin = .2 * smoothstep(.35, .6, b2) * nearBed * smoothstep(12.0, 45.0, d);
    var beds = 1.0;
    if (thin > 0.0) { beds += sin(sy * 5.5 + ws_tex(m, $noise, vec2f(.71, sy * .29), gs * 4.0, gs * 4.0).b * 9.0) * thin; }
    var varnish = .14 * smoothstep(.05, .3, sky) * (1.0 - smoothstep(.3, .6, sn.y));
    if (varnish > 0.0) { varnish *= smoothstep(.58, .72, ws_tex(m, $noise, vec2f(along / 9.0, wp.y / 210.0), wx * vec2f(.111, .0048), wy * vec2f(.111, .0048)).g); }
    let parting = fract(sy * .42 + b2 * 1.5);
    rock *= (1.0 - smoothstep(.56, .78, nFace) * .42) * (nFine * .28 + .86) * (column.g * .3 + .85) * (course.g * .2 + .9)
    * (1.0 - @fall(0.0, max(.3, min(d, 240.0) * .0035), blk.z) * .4 * faceC)
    * beds
    * (1.0 - @fall(0.0, .09, parting) * .38 * (nearBed * .7 + .3))
    * (1.0 - smoothstep(.3, .7, column.r) * .08) * (1.0 - course.r * .09)
    * (1.0 - varnish);
    rock *= mix(vec3f(1.0), mix(vec3f(.84, .74, .8), vec3f(1.12, 1.2, 1.02), smoothstep(-.5, .5, toSun)), faceC);
  }

  // ---- sand, by country
  var alb = rock;
  if (flatness > 0.0) {
    var sand = mix(${rgb(140, 104, 96)}, ${rgb(186, 118, 78)}, smoothstep(40.0, 105.0, wp.y));
    sand = mix(sand, ${rgb(186, 114, 80)}, smoothstep(170.0, 235.0, wp.y));
    sand = mix(sand, ${rgb(172, 131, 102)}, smoothstep(290.0, 350.0, wp.y));
    sand *= mix(vec3f(1.0), vec3f(.84, .62, .5), smoothstep(.42, .66, @N(m, xz, gx, gy, .00833333, .37).r) * .45);
    sand *= mix(vec3f(1.0), vec3f(1.14, 1.1, 1.02), @fall(.3, .55, nLow) * .55) * vec3f(.776, .752, .776);
    sand *= nMid * .16 + mix(.5, nGrain, @fall(90.0, 360.0, d)) * .14 + .86;
    let drift = smoothstep(.42, .68, @N(m, xz, gx, gy, .02702703, .71).g) * .6 + smoothstep(.46, .64, @N(m, xz, gx, gy, .08, .23).r) * .4 * @fall(280.0, 900.0, d);
    sand *= mix(vec3f(1.0), vec3f(.72, .62, .58), drift) * (@D(m, xz, gx, gy, vec2f(.02631579), vec2f(0.0)).g * .12 + .94);
    // Scrub seen from far: a grey-green dot, and the long shadow it throws.
    if (d > 110.0) {
      let sc = floor(xz / 4.3);
      let h1 = ws_hash2(sc);
      let h2 = ws_hash2(sc + 700.0);
      let at = xz / 4.3 - sc - vec2f(h2, fract(h1 * 7.31)) * .3 - .35;
      let has = step(.86 - smoothstep(.38, .62, @N(m, xz, gx, gy, .01661130, .53).r) * .5, h1) * smoothstep(110.0, 200.0, d);
      let size = h2 * .11 + .12;
      let away = -dot(at, ${S2});
      let shadeK = @fall(size * .6, size * .95, abs(dot(at, vec2f(-${S2}.y, ${S2}.x)))) * smoothstep(0.0, .04, away) * @fall(size * 2.2, size * 4.0, away) * has;
      sand *= mix(vec3f(1.0), vec3f(.5, .44, .62), shadeK * .75);
      sand = mix(sand, mix(${rgb(80, 90, 62)}, ${rgb(112, 104, 66)}, h2), (1.0 - smoothstep(size * .7, size, length(at))) * has);
    }
    sand = mix(sand, rock, .85 * (1.0 - smoothstep(.78, .97, up)));
    alb = mix(rock, sand, flatness);
  }

  // ---- roads: packed earth, two ruts and the ridges beside them
  let ruv = xz * .002;
  let rx = gx * .002;
  let ry = gy * .002;
  var rd = vec4f(0.0);
  if (flatness > 0.0) { rd = ws_tex(m, $roads, ruv, rx, ry); }
  var road = rd.r * flatness;
  if (road > 0.0) { road *= step(abs(wp.y - ws_tex(m, $roadHeight, ruv, rx, ry).r * 512.0), 8.0); }
  let w = smoothstep(.08, .8, road + (nMid - .5) * .5 + (nGrain - .5) * .2) * step(.01, road);
  var scuff = 0.0;
  if (w > 0.0) {
    scuff = @N(m, xz, gx, gy, .5263158, 0.0).g;
    alb = mix(alb, ${rgb(190, 142, 110)} * (scuff * .34 + .8), w * .72);
  }
  let near = @fall(14.0, 60.0, d);
  var across = 0.0;
  if (w > .01 && d < 240.0) { across = ws_tex(m, $roadMiddle, ruv, rx, ry).r; }
  if (w * across > .01) {
    let e = .0016;
    let r1 = ws_tex(m, $roadMiddle, ruv + vec2f(e, 0.0), rx, ry).r;
    let r2 = ws_tex(m, $roadMiddle, ruv - vec2f(e, 0.0), rx, ry).r;
    let r3 = ws_tex(m, $roadMiddle, ruv + vec2f(0.0, e), rx, ry).r;
    let r4 = ws_tex(m, $roadMiddle, ruv - vec2f(0.0, e), rx, ry).r;
    let on = w * step(.03, across) * step(.03, min(min(r1, r2), min(r3, r4))) * @fall(1.3, 2.2, length(vec2f(r1 - r2, r3 - r4)) * 7.5);
    let off = (across - .5) * 12.0 + (@N(m, xz, gx, gy, .03448276, 0.0).r - .5) * .5;
    let small = @N(m, xz, gx, gy, .58823529, 0.0).b * .3;
    let worn = smoothstep(.3, .62, @N(m, xz, gx, gy, .16393443, 0.0).g + small);
    let track = abs(abs(off) - .74);
    let off2 = abs(off + (@N(m, xz, gx, gy, .05882353, .4).g - .5) * .9) - 2.7;
    let rut = max(@fall(.04, .2, track) * worn, @fall(.04, .17, abs(abs(off2) - .74)) * smoothstep(.36, .66, @N(m, xz, gx, gy, .1369863, .31).g + small) * .8);
    let crown = (1.0 - smoothstep(.15, .5, abs(off))) * scuff;
    alb *= 1.0 - on * (rut * .36 + crown * .1) + on * @fall(.06, .2, abs(track - .36)) * worn * .12;
    alb *= 1.0 - @fall(.34, .42, @D(m, xz, gx, gy, vec2f(.18867925), vec2f(.21)).b) * @fall(.2, 1.3, abs(off)) * on * .5;
  }
  if (w > 0.0 && d < 70.0) { alb *= 1.0 - @fall(.37, .43, @D(m, xz, gx, gy, vec2f(.24390244), vec2f(.53)).b) * w * @fall(25.0, 70.0, d) * .3; }
  let earthy = p.extra.y + (nGrain - .5) * .5;
  if (flatness > 0.0 && earthy > .07) {
    let earthK = smoothstep(.32, .68, earthy + (@N(m, xz, gx, gy, .11111111, .17).g - .5) * .5);
    alb = mix(alb, ${rgb(176, 128, 92)} * (nGrain * .26 + .86), earthK * flatness * (smoothstep(.7, .95, up) * .7 + .3));
  }

  // ---- stones and grit on the flats
  let lie = smoothstep(.55, .8, nt.y);
  let mid2 = @fall(50.0, 170.0, d);
  if (flatness * lie * mid2 > .004) {
    let patch_ = smoothstep(.35, .6, @N(m, xz, gx, gy, .05882353, .63).r);
    let clod = @D(m, xz, gx, gy, vec2f(.14285714), vec2f(.13));
    let plate = @D(m, xz, gx, gy, vec2f(.04347826), vec2f(.57));
    alb *= 1.0 + ((clod.g - .5) * .1 + (plate.g - .5) * .1 - clod.r * .035) * 2.4 * mid2 * flatness * lie;
    if (up > .8) {
      var st = @stone(m, xz, gx, gy, .125, 0.0, .005) * (patch_ * .75 + .25) + @stone(m, xz, gx, gy, .04761905, .63, .004) * ((patch_ * .85 + .15) * mid2);
      if (patch_ > 0.0) { st += @stone(m, xz, gx, gy, .19607843, .27, .006) * patch_; }
      if (near > 0.0) { st += @stone(m, xz, gx, gy, .37037037, .41, .006) * near; }
      st *= (1.0 - w * .3) * flatness * smoothstep(.8, .93, up) * lie * 1.6;
      let grey = dot(alb, vec3f(.3, .5, .2));
      alb = mix(alb, grey * vec3f(1.12, 1.04, .96) + .03, clamp(st.x, 0.0, 1.0) * .7);
      alb *= (1.0 - clamp(st.y, 0.0, 1.0) * .25) * (1.0 + (clamp(st.z, 0.0, .5) - clamp(st.w, 0.0, .5)) * .9);
    }
    if (near > 0.0 && up > .82) {
      let fleck = (@D(m, xz, gx, gy, vec2f(.16666667), vec2f(0.0)).a - .5) * .2 * near;
      var ripple = .07 * near * smoothstep(.52, .7, @N(m, xz, gx, gy, .02439024, .19).g) * (1.0 - w) * smoothstep(.1, .4, sky);
      if (ripple > 0.0) { ripple *= sin(dot(xz, vec2f(13.28, 8.96)) + @N(m, xz, gx, gy, .11111111, 0.0).r * 22.0); }
      alb *= mix(1.0, 1.0 + fleck + ripple, flatness * smoothstep(.82, .96, up) * lie);
    }
  }
  let wet = @fall(8.5, 10.8, wp.y);
  alb = mix(alb, mix(${rgb(84, 66, 54)}, ${rgb(138, 116, 90)}, nGrain) * mix(.55, 1.0, smoothstep(4.0, 9.0, wp.y)), wet);

  // ---- light: every block of a face sits a little off its plane
  let side = normalize(vec3f(n0.z, 0.0, -n0.x) + vec3f(1e-4, 0.0, 0.0));
  let cg = column.g - .5;
  let kg = (course.g - .5) * .2;
  let tilt = side * clamp((blk.x - .5) * 1.5 + cg * .35 + kg, -.55, .55) + vec3f(0.0, clamp((blk.y - .5) * 1.1 - cg * .25 + kg, -.55, .55), 0.0);
  let nw = normalize(n0 + tilt * ((1.0 - smoothstep(.58, .9, n0.y)) * 1.8 * (smoothstep(0.0, .3, sky) * .65 + .35)));
  let n = normalize(mix(nw, sn, flatness * .85));
  var light = @ambient(n, nt, sky, 1.0) * p.extra.x + p.col.rgb;
  if (dot(n, ${SUN}) > 0.0 && sky > 0.0 && (p.sun > 0.0 || p.extra.w > 0.0)) { light += @sun(n, p.sun, p.extra.w, sky, @clouds(p, m)); }
  return @end(alb * light, 1.0, n, p, z);
}`,
});

/** Tunnels and mines: soot, hewn blocks, packed floors. No sun and next to no sky, so no haze of its own either. */
export const mine = shader({
  name: 'mine', uses: ['fall', 'ambient', 'sun', 'end'], textures: [...TEX, 'strata'], extra: EXTRA, params: { hewn: 0 },
  code: READ + BLOCK + /* wgsl */ `
fn surface_mine(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let wp = p.pos + 250.0;
  let xz = wp.xz;
  let gx = p.ddx_pos.xz;
  let gy = p.ddy_pos.xz;
  let sn = normalize(p.nrm);
  let nt = @facet(p, sn);
  let up = mix(nt.y, sn.y, .85);
  let sky = p.extra.z;
  let nLow = @N(m, xz, gx, gy, .00322581, 0.0).r;
  let nMid = @N(m, xz, gx, gy, .02173913, 0.0).g;
  let sideways = abs(sn.x) > abs(sn.z);
  let along = select(wp.x, wp.z, sideways);
  let ga = vec2f(select(p.ddx_pos.x, p.ddx_pos.z, sideways), select(p.ddy_pos.x, p.ddy_pos.z, sideways));
  let wall = vec2f(along, wp.y);
  let wx = vec2f(ga.x, p.ddx_pos.y);
  let wy = vec2f(ga.y, p.ddy_pos.y);
  let flatly = sn.y > .65;
  let q = select(wall, xz, flatly);
  let qx = select(wx, gx, flatly);
  let qy = select(wy, gy, flatly);
  let nFine = @N(m, q, qx, qy, .2, .31).b;
  let nGrain = @N(m, q, qx, qy, .3030303, .17).b;
  let flatness = smoothstep(.5, .9, up + (nFine - .5) * .16 + (nGrain - .5) * .3 + (nMid - .5) * .24);
  let blk = @block(m, along, wp.y, ga);
  let column = @D(m, wall, wx, wy, vec2f(.015625, .00909091), vec2f(0.0));
  let course = @D(m, wall, wx, wy, vec2f(.04545455, .1), vec2f(0.0));
  let faceC = 1.0 - smoothstep(.58, .9, nt.y);
  let yy = wp.y + (nLow - .5) * 16.0 + (nMid - .5) * 3.0 + (nFine - .5) * .9;
  var rock = ws_tex(m, $strata, vec2f(.5, yy * .001953125), vec2f(0.0, p.ddx_pos.y * .00195), vec2f(0.0, p.ddy_pos.y * .00195)).rgb * vec3f(.86, .65, .78);
  let paleK = smoothstep(.2, .44, dot(rock, vec3f(.3, .5, .2)));
  rock *= mix(vec3f(.5, .86, 1.36), vec3f(.74, .62, .54), paleK) * ((1.0 - paleK * .54) * (nFine * .28 + .86) * (column.g * .3 + .85) * (course.g * .2 + .9) * (1.0 - @fall(0.0, max(.3, p.dist * .0035), blk.z) * .4 * faceC));
  // a passage under the mission and the rails: soot
  let under = max(1.0 - smoothstep(.3, .7, sky), (1.0 - flatness) * .92);
  let soot = mix(mix(rock, ${rgb(172, 131, 102)} * .8, flatness), mix(rock * vec3f(.8, .7, .7), ${rgb(78, 63, 62)} * (nGrain * .3 + .8), flatness), under);
  // worked rock: blocks the shots left, and the fractures between them
  let grey = dot(rock, vec3f(.3, .5, .2));
  var cut = mix(mix(rock, vec3f(grey), .5) * vec3f(.6, .54, .52), ${rgb(84, 68, 66)} * (nGrain * .35 + .75), flatness);
  let worked = $hewn * (1.0 - flatness) * (1.0 - smoothstep(0.0, .3, sky));
  if (worked > 0.0) {
    let w = wall + (ws_tex(m, $noise, wall / vec2f(53.0, 37.0) + .23, wx * .02, wy * .02).rg - .5) * vec2f(1.6, .9);
    let a = @D(m, w, wx, wy, vec2f(.01851852, .04), vec2f(.13));
    let b = @D(m, w, wx, wy, vec2f(.05882353, .11111111), vec2f(.57));
    let hewn = ((a.g - .5) * .55 + (b.g - .5) * .3 + 1.04) * (1.0 - max(smoothstep(.6, .95, a.r) * .6, smoothstep(.72, .97, b.r) * .34)) + max(@D(m, w, wx, wy, vec2f(.01851852, .04), vec2f(.13, .126)).r - a.r, 0.0) * .5;
    cut *= mix(1.0, hewn, (1.0 - flatness) * (1.0 - smoothstep(0.0, .3, sky)));
  }
  var alb = mix(soot, cut, $hewn);
  let near = @fall(50.0, 170.0, p.dist);
  let bits = near * flatness * smoothstep(.55, .8, nt.y);
  var here = 0.0;
  if (bits > 0.0) { here = @D(m, xz, gx, gy, vec2f(.125), vec2f(0.0)).b - .5; }
  alb = mix(alb, vec3f(dot(alb, vec3f(.3, .5, .2)) * 1.05 + .03), smoothstep(.06, .12, here) * bits * .7);
  alb *= 1.0 - smoothstep(.06, .12, -here) * bits * .25;
  let side = normalize(vec3f(nt.z, 0.0, -nt.x) + vec3f(1e-4, 0.0, 0.0));
  let tilt = side * clamp((blk.x - .5) * 1.5 + (column.g - .5) * .35, -.55, .55) + vec3f(0.0, clamp((blk.y - .5) * 1.1 + (course.g - .5) * .2, -.55, .55), 0.0);
  let n = normalize(mix(normalize(nt + tilt * (faceC * 1.8 * (smoothstep(0.0, .3, sky) * .65 + .35))), sn, flatness * .85));
  let light = @ambient(n, nt, sky, 1.0) * p.extra.x + @sun(n, p.sun, p.extra.w, sky, .89) + p.col.rgb;
  return @end(alb * light, 1.0, n, p, z);
}`,
});

/** The Mother Lode: ledges of blue-black stone, and bright veins that light the rock beside them. */
export const lode = shader({
  name: 'lode', uses: ['fall', 'ambient', 'end'], textures: TEX, extra: EXTRA,
  code: READ + /* wgsl */ `
struct lode_Bed { tone: f32, own: f32, up: f32, end: f32, along: f32 }
fn @beds(m: MaterialRow, wall: vec2f, g: f32, long: f32, tall: f32, bend: f32) -> lode_Bed {
  let warp = ws_tex(m, $noise, wall / vec2f(97.0, 61.0) + long * .013, vec2f(g * .012), vec2f(g * .012)).rg - .5;
  let v = (wall.y + warp.x * bend + wall.x * .06) / tall;
  let row = floor(v);
  let len = (ws_hash2(vec2f(row, 7.0)) * .9 + .55) * long;
  let u = (wall.x + warp.y * bend * .6) / len + ws_hash2(vec2f(row, 3.0)) * 9.7;
  let c = floor(u);
  let fu = u - c;
  return lode_Bed(ws_hash2(vec2f(c, row)), ws_hash2(vec2f(c + 137.0, row + 53.0)), v - row, min(fu, 1.0 - fu) * len, fu);
}
fn surface_lode(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let wp = p.pos + 250.0;
  let xz = wp.xz;
  let gx = p.ddx_pos.xz;
  let gy = p.ddy_pos.xz;
  let sn = normalize(p.nrm);
  let n = @facet(p, sn);
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let g2 = vec2f(g, 0.0);
  let rel = xz - vec2f(394.0, 422.0);
  let wall = vec2f(atan2(rel.x, rel.y) * 21.0, wp.y);
  let level = step(.6, n.y);
  let q = mix(wall, xz, level);
  let nFine = @N(m, q, g2, g2, .2, .31).b;
  let nGrain = @N(m, q, g2, g2, .3030303, .17).b;
  // a pixel is a wall or a ledge, never both, so only one of the two is read
  let flat_ = level > .5;
  var wallTone = 0.0;
  var lip = 0.0;
  var shadow = 0.0;
  var pb = vec4f(0.0);
  var pl = vec4f(0.0);
  var ch = vec4f(0.0);
  var grit = 1.0;
  var crack = 0.0;
  var haloC = 0.0;
  if (!flat_) {
    let mass = @beds(m, wall + vec2f(7.1, 3.3), g, 13.0, 7.5, 10.0);
    let big = @beds(m, wall, g, 4.6, 2.5, 5.0);
    let leaf = @beds(m, wall + vec2f(31.7, 11.3), g, 2.2, .8, 4.0);
    let slant = step(big.along + (big.own - .5) * .7, big.up * .7 + .15);
    let slantM = step(mass.along + (mass.own - .5) * .5, mass.up * .6 + .2);
    wallTone = mass.tone * .22 + slantM * .13 + big.tone * .35 + slant * .2 + leaf.tone * .1;
    lip = smoothstep(.8, .97, big.up) * .7 + smoothstep(.88, .98, mass.up) * .5 + smoothstep(.75, .95, leaf.up) * .12;
    shadow = @fall(0.0, .22, big.up) * .6 + @fall(0.0, .1, mass.up) * .5 + @fall(0.0, .2, leaf.up) * .12 + @fall(0.0, .09, big.end) * .6 + @fall(0.0, .14, mass.end) * .6;
  } else {
    let fw = xz + (@N(m, xz, gx, gy, .01639344, .17).rg - .5) * vec2f(5.0, 2.4);
    pb = @D(m, fw, gx, gy, vec2f(.00826446), vec2f(.29));
    pl = @D(m, fw, gx, gy, vec2f(.0212766), vec2f(.61));
    ch = @D(m, fw, gx, gy, vec2f(.05882353), vec2f(.33));
    grit = clamp((@D(m, xz, gx, gy, vec2f(.15873016), vec2f(.47)).b - .5) * 1.5, -.35, .6) + 1.0;
    let litA = smoothstep(.18, .5, @N(m, xz, gx, gy, .02631579, .9).g);
    let litB = smoothstep(.12, .4, @N(m, xz, gx, gy, .01754386, .43).g);
    let gape = @N(m, xz, gx, gy, .14285714, .2).g;
    let open = mix(.92, .5, smoothstep(.3, .7, gape));
    crack = max(max(smoothstep(open - .15, .97, pb.r) * litB, smoothstep(open, .97, pl.r) * litA), smoothstep(.8, .98, ch.r) * litA * smoothstep(.55, .75, gape) * .6);
    let soft = vec2f(.012, 0.0);
    haloC = max(ws_tex(m, $detail, fw / 121.0 + .29, soft, soft).r * litB, ws_tex(m, $detail, fw / 47.0 + .61, soft, soft).r * litA * .8);
  }
  let tone = mix(wallTone, (pb.g * .45 + pl.g * .35 + ch.g * .2) * .5 + .32, level);
  let dark = mix(shadow, max(max(pb.r, pl.r * .85), ch.r * .7) * .6, level);
  var reach = 1.0;
  if (!flat_) { reach = smoothstep(.3, .7, ws_tex(m, $noise, wall / vec2f(64.0, 41.0) + .37, g2 * .02, g2 * .02).g); }
  let stone = mix(${rgb(15, 13, 30)}, mix(${rgb(158, 148, 206)}, ${rgb(126, 119, 168)}, level), tone * mix(tone * .95 + .2, tone * .6 + .4, level))
    * ((1.0 + lip * (1.0 - level)) * (1.0 - min(dark, .85)) * mix(reach * .8 + .36, 1.3, level) * (nGrain * .34 + .8) * (nFine * .2 + .9) * mix(1.0, grit, level));
  // the veins: long wandering lines, as wide as a finger here and a hand there
  let plan = step(.6, abs(n.y));
  let vuv = mix(vec2f((wp.x + wp.z) * .7, wp.y) / 75.0 + wp.zx / 165.0, xz / 65.0 + .3, plan);
  let vg = g2 * .014;
  let F = (ws_tex(m, $noise, vuv, vg, vg).r + (ws_tex(m, $noise, vuv * 5.3, vg * 5.3, vg * 5.3).g - .5) * .028) * 5.0;
  let e = .00585938;
  let rise = vec2f(ws_tex(m, $noise, vuv + vec2f(e, 0.0), vg, vg).r - ws_tex(m, $noise, vuv - vec2f(e, 0.0), vg, vg).r, ws_tex(m, $noise, vuv + vec2f(0.0, e), vg, vg).r - ws_tex(m, $noise, vuv - vec2f(0.0, e), vg, vg).r);
  let gap = abs(fract(F) - .5) / max(length(rise) * 426.667 / mix(75.0, 65.0, plan), .05);
  // no vein's light goes further than .6
  var run = 0.0;
  var wide = .05;
  if (gap < .6) {
    run = smoothstep(.24, .46, ws_tex(m, $noise, vuv * 2.1 + .71, vg * 2.1, vg * 2.1).g) * smoothstep(.26, .48, ws_tex(m, $noise, xz / 53.0 + wp.y / 31.0 + .4, g2 * .02, g2 * .02).r);
    wide = ws_tex(m, $noise, vuv * 5.5, vg * 5.5, vg * 5.5).b * .09 + .02;
  }
  let halo = @fall(wide, .6, gap);
  let silver = max(@fall(wide * .35, wide, gap) * run, crack) * (nFine * .5 + .75);
  let onStone = (tone * .9 + .35) * (nGrain * .5 + .6) * (1.0 - min(dark, .8) * .6);
  let glow = vec3f(.34, .62, 1.5) * (silver * 1.4 + (halo * halo * run * .6 + haloC * haloC * .55) * onStone);
  let alb = mix(stone, ${rgb(184, 194, 220)}, clamp(silver, 0.0, 1.0));
  let light = @ambient(n, n, p.extra.z, 1.0) * p.extra.x + p.col.rgb;
  return @end(alb * light + glow + ${rgb(150, 175, 230)} * (silver * .05), 1.0, n, p, z);
}`,
});
