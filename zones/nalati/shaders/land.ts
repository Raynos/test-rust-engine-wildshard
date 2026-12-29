// The ground, the rock and the water.
import { aroundWgsl } from '@engine2/sdk';
import { FORD } from '../src/room/world/layout.ts';
import { hex, shader, v3, DAY } from './common.ts';

/** Metres a side of the square the zone's maps cover (the room's grid), and of the two pictures of bare ground. */
export const MAP = 620, SOIL = 4.5, STONES = 5;

/** Meadow, trodden roads, river stones, scree, rock and snow (the room: world/ground-paint.ts). */
export const ground = shader({
  name: 'ground', uses: ['shade', 'lit', 'shine', 'end'], textures: ['meadow', 'cover', 'lines', 'soil', 'relief', 'stones', 'noise'],
  code: /* wgsl */ `
fn @q(at: f32, v: f32) -> f32 { return smoothstep(at - .09, at + .09, v); }
fn @earth(a: f32, b: f32, dark: vec3f, mid: vec3f, warm: vec3f) -> vec3f { return mix(mix(dark, mid, smoothstep(.22, .68, a)), warm, smoothstep(.55, .85, b) * .55); }
fn surface_ground(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let xz = p.pos.xz;
  let gx = p.ddx_pos.xz;
  let gy = p.ddy_pos.xz;
  let far = smoothstep(36.0, 70.0, p.dist);
  let near = 1.0 - smoothstep(22.0, 70.0, p.dist);
  let slow = ws_tex(m, $noise, xz * .045, gx * .045, gy * .045);
  let mid = ws_tex(m, $noise, xz * .06, gx * .06, gy * .06);
  let fine = ws_tex(m, $noise, xz * .11, gx * .11, gy * .11);
  // The edge between two grounds wanders, by metres and by a pace. Both ways by the noise's first, soft kind: its third is streaks a hand
  // high, and pushed by those the edge jumps by metres from one pace to the next, in patches with square corners.
  let push = vec2f(ws_tex(m, $noise, xz * .019 + .53, gx * .019, gy * .019).r, ws_tex(m, $noise, xz.yx * .019 + .17, gx.yx * .019, gy.yx * .019).r) - .5;
  let uv = (xz + push * 4.2 + (fine.rg - .5) * 1.6) / ${MAP}.0 + .5;
  let ux = gx / ${MAP}.0;
  let uy = gy / ${MAP}.0;
  let mead = ws_tex(m, $meadow, uv, ux, uy);
  let what = ws_tex(m, $cover, uv, ux, uy);
  let line = ws_tex(m, $lines, xz / ${MAP}.0 + .5, ux, uy);
  let fx = gx / ${SOIL};
  let fy = gy / ${SOIL};
  let sf = ws_tex(m, $soil, xz / ${SOIL}, fx, fy);
  let sm = ws_tex(m, $soil, xz / 23.0 + .37, gx / 23.0, gy / 23.0);
  // (the relief ends at 70 m, and river stones lie only on the bars, up to 32 m: elsewhere they aren't read)
  var lean = vec4f(.5);
  if (p.dist < 70.0) { lean = ws_tex(m, $relief, xz / ${SOIL}, fx, fy); }
  let mot = sf.r * .45 + sm.r * .55;
  let e = mid.g - .5;
  // The meadow: between the blades a short turf, lit and shaded a finger apart, with dark loam in it; past them the canopy's own colour.
  var turf = 0.0;
  if (p.dist < 26.0) {
    let grain = ws_tex(m, $noise, xz * 2.3 + sf.rg * .4, gx * 2.3, gy * 2.3).r * .6 + ws_tex(m, $noise, xz * .61 + .27, gx * .61, gy * .61).g * .4;
    turf = smoothstep(.3, .72, grain) * (1.0 - smoothstep(9.0, 26.0, p.dist));
  }
  var c = mead.rgb * mix(mix(vec3f(.24, .32, .26), vec3f(.62, .7, .46), turf), vec3f(1.0), far);
  c = mix(c, @earth(mot, sm.g, ${hex(46, 38, 29)}, ${hex(70, 56, 40)}, ${hex(88, 66, 42)}), .2 * (1.0 - far) * smoothstep(.2, .8, sf.r + (sm.g - .5) * .4));
  c *= mix(.8, 1.12, mid.r);
  // Trodden earth: two ruts and a crown of grass on a cart road, one line on a trail, all of it in a camp.
  let dirt_v = what.r + e * .45 + (fine.g - .5) * .35;
  var dirt_at = .525;
  if (far < 1.0) { dirt_at = mix(.58, .47, @q(.56, ws_tex(m, $noise, (xz + 17.3) * .13, gx * .13, gy * .13).b)); }
  var dirt = mix(@q(dirt_at, dirt_v), smoothstep(.3, .7, dirt_v), far);
  // The way the herds take to the ford is bare earth down its trodden middle, along a line that wanders.
  var drove = 0.0;
  if (xz.y > ${FORD.south.toFixed(1)} && xz.y < 216.0 && abs(xz.x - ${(FORD.x - .45).toFixed(2)}) < 3.2) {
    let line_at = ws_tex(m, $noise, xz * .031 + .4, vec2f(.0156, 0.0), vec2f(0.0, .0156)).r;
    let wide = ws_tex(m, $noise, vec2f(xz.y * .023, .37), vec2f(.0312, 0.0), vec2f(0.0, .0312)).g;
    drove = @q(0.0, mix(.12, .62, smoothstep(.34, .66, wide)) * smoothstep(216.0, 208.0, xz.y) - abs(xz.x - ${(FORD.x - .45).toFixed(2)} + (line_at - .5) * 2.2) - .03 + e * .3);
    dirt = max(dirt, drove);
  }
  let rd = line.rg * 12.0;
  let rag = (sm.r - .5) * .9 + (sf.g - .5) * .5;
  let rut = (1.0 - smoothstep(.15, .34, abs(rd.x - .95 + rag * .12))) * (1.0 - smoothstep(2.6, 3.4, rd.x));
  let crown = 1.0 - smoothstep(.34, .62, rd.x + rag * .25);
  let tread = max(1.0 - smoothstep(.3, .85, rd.y + rag * .3), drove);
  let pad = smoothstep(2.6, 4.0, rd.x) * smoothstep(1.2, 2.0, rd.y) * (1.0 - drove);
  let packed = max(max(rut, tread), pad * .75) * dirt;
  var road = mix(@earth(mot, sf.r, ${hex(96, 78, 58)}, ${hex(132, 108, 80)}, ${hex(150, 116, 78)}), @earth(mot, sm.g, ${hex(74, 60, 46)}, ${hex(102, 84, 62)}, ${hex(112, 88, 60)}), packed);
  let tuft = crown * smoothstep(.32, .6, sf.r + (sm.r - .5) * .5) * (1.0 - tread);
  road = mix(road, mix(${hex(82, 96, 46)}, ${hex(108, 116, 58)}, sm.g), tuft * .85);
  let pebble = mix(${hex(112, 106, 98)}, ${hex(164, 156, 142)}, fract(sf.b * 3.71));
  road = mix(road, pebble, smoothstep(.08, .3, sf.a) * (1.0 - packed * .85) * (1.0 - tuft) * (1.0 - smoothstep(8.0, 30.0, p.dist)));
  c = mix(c, road, dirt);
  // The river's bars: stones painted with this sun on them.
  let rise = p.pos.y - $level;
  let river = step(96.0, xz.y) * step(xz.y, 262.0);
  let bars = @q(.45, what.g + e * .35);
  let sand = mix(mix(${hex(150, 146, 140)}, ${hex(190, 184, 172)}, @q(.5, slow.g + (fine.b - .5) * .3)), ${hex(110, 108, 112)}, @q(.7, fine.g + (slow.r - .5) * .2) * .55);
  var st = vec4f(.5);
  if (bars > 0.0 && p.dist < 32.0) { st = ws_tex(m, $stones, xz / ${STONES}.0, gx / ${STONES}.0, gy / ${STONES}.0); }
  c = mix(c, mix(sand, st.rgb * mix(.9, 1.1, slow.b), 1.0 - smoothstep(9.0, 32.0, p.dist)), bars);
  // Rock where it shows through, scree below it, snow on top.
  let rock_v = what.b + e * .4 + (fine.g - .5) * .35;
  let steep = 1.0 - p.nrm.y;
  let rock = max(smoothstep(.45, .55, rock_v), @q(.48, steep + e * .14) * (1.0 - river * (1.0 - smoothstep(5.0, 8.0, rise))));
  let scree = @q(.09, what.b * 2.4 + max(steep - .14, 0.0) * .8 * step(.04, what.b) - .42 + e * .3 + (slow.g - .5) * 1.3 * smoothstep(.02, .15, what.b)) * (1.0 - rock) * (1.0 - dirt);
  c = mix(c, mix(@earth(sm.r, sf.r, ${hex(84, 80, 76)}, ${hex(116, 112, 104)}, ${hex(128, 112, 92)}), pebble * .92, smoothstep(.08, .3, sf.a) * near), scree * .9);
  // On a wall, seen from above, the soil's pictures would be long upright streaks: there they are laid on from the side.
  var s1 = sm.rg;
  var s2 = sf.r;
  let wall = smoothstep(.5, .32, p.nrm.y);
  if (wall > 0.0) {
    let k = p.nrm.x * p.nrm.x / max(p.nrm.x * p.nrm.x + p.nrm.z * p.nrm.z, .0001);
    let q = p.pos;
    let dx = p.ddx_pos;
    let dy = p.ddy_pos;
    let w1 = mix(ws_tex(m, $soil, q.xy / 23.0, dx.xy / 23.0, dy.xy / 23.0), ws_tex(m, $soil, q.zy / 23.0 + .37, dx.zy / 23.0, dy.zy / 23.0), k);
    let w2 = mix(ws_tex(m, $soil, q.xy / ${SOIL}, dx.xy / ${SOIL}, dy.xy / ${SOIL}), ws_tex(m, $soil, q.zy / ${SOIL}, dx.zy / ${SOIL}, dy.zy / ${SOIL}), k);
    s1 = mix(s1, w1.rg, wall);
    s2 = mix(s2, w2.r, wall);
  }
  var stone = @earth(s1.r, mix(s1.g, s2, near), ${hex(78, 74, 70)}, ${hex(122, 116, 106)}, ${hex(138, 112, 80)});
  // On the outer face, where the mountains end, it has the beds, partings and streaks of the rock walls (below): from afar it stands there alone.
  let outer = wall * smoothstep(192.0, 204.0, max(abs(p.pos.x), abs(p.pos.z)));
  if (outer > 0.0) {
    let dip = p.pos.y + p.pos.x * .11 + p.pos.z * .05 + (s1.r - .5) * 1.4;
    let tone = ws_noise2(vec2f(dip * .7, .37));
    stone *= mix(1.0, mix(.8, 1.16, smoothstep(.3, .7, tone)), outer * .8);
    stone *= 1.0 - .3 * (1.0 - smoothstep(0.0, .07, abs(fract(dip * .31 + tone * .9) - .5))) * outer;
    let along = dot(p.pos.xz, normalize(vec2f(-p.nrm.z, p.nrm.x) + .0001));
    stone = mix(stone, stone * vec3f(.26, .29, .28), smoothstep(.5, .78, ws_noise2(vec2f(along * 4.0, p.pos.y * .12))) * outer * .4);
  }
  stone = mix(stone, ${hex(106, 112, 84)}, smoothstep(.6, .85, p.nrm.y + (s1.g - .5) * .4) * .6) * mix(.5, 1.0, smoothstep(.5, .88, p.nrm.y));
  c = mix(c, stone, rock);
  let snow = @q(.47, what.a + e * .3) * @q(.52, p.nrm.y);
  c = mix(c, ${hex(236, 240, 248)}, snow);
  let bare = max(max(dirt, scree), max(bars, rock)) * (1.0 - snow);
  // Silt at the water's edge, and damp for a few metres up.
  let edge = line.b * 8.0 + rag;
  let silt = (1.0 - smoothstep(.5, .95, edge)) * (1.0 - snow);
  c = mix(c, @earth(mot, sf.r, ${hex(84, 78, 66)}, ${hex(112, 104, 88)}, ${hex(118, 100, 74)}), silt * .9);
  let damp = (1.0 - smoothstep(.6, 3.6, edge)) * (1.0 - snow);
  let wet = clamp(max(damp, max(mead.a * .55 * (1.0 - snow), river * (1.0 - @q(.05, rise)))), 0.0, 1.0);
  c *= mix(vec3f(1.0), vec3f(.6, .61, .64), wet * mix(.5, 1.0, max(bare, silt)));
  let slope = (lean.rg - .5) * 2.0 * near * mix(.35, 1.0, bare) * (1.0 - snow) * (1.0 - rock * .9);
  let n = normalize(p.nrm - vec3f(slope.x, 0.0, slope.y));
  let blades = (1.0 - far) * (1.0 - bare) * (1.0 - snow);
  var shadow = p.sun;
  if (shadow > 0.0) { shadow *= @clouds(p, m) * (1.0 - .5 * blades); }
  let ao = 1.0 - line.a * .45;
  let rough = mix(.9, .35, wet * max(bare, silt));
  c = @lit(c, n, mix(.55, .12, bare), 0.0, 0.0, ao, shadow, 0.0, p, z) + @shine(n, rough, ao, shadow, p, z);
  return @end(c, 1.0, n, p, z);
}`,
  params: { level: 0 },
});

/**
 * The river's stones on their bars once more, for phones: low graphics paint the ground from one averaged picture, half a metre a texel, and there the
 * bars are plain brown. It is the ground's own picture at the ground's own place, so where the ground shows its stones as well, each lies on itself.
 */
export const gravel = shader({
  name: 'gravel', uses: ['shade', 'lit', 'shine', 'end'], textures: ['stones', 'cover', 'lines', 'noise'],
  code: /* wgsl */ `
fn surface_gravel(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let xz = p.pos.xz;
  let gx = p.ddx_pos.xz;
  let gy = p.ddy_pos.xz;
  let st = ws_tex(m, $stones, xz / ${STONES}.0, gx / ${STONES}.0, gy / ${STONES}.0);
  let what = ws_tex(m, $cover, xz / ${MAP}.0 + .5, gx / ${MAP}.0, gy / ${MAP}.0);
  let line = ws_tex(m, $lines, xz / ${MAP}.0 + .5, gx / ${MAP}.0, gy / ${MAP}.0);
  let slow = ws_tex(m, $noise, xz * .045, gx * .045, gy * .045).b;
  let damp = 1.0 - smoothstep(.6, 3.6, line.b * 8.0);
  let c = st.rgb * mix(.9, 1.1, slow) * mix(vec3f(1.0), vec3f(.6, .61, .64), damp);
  let ao = 1.0 - line.a * .45;
  let shadow = p.sun * @clouds(p, m);
  let lit = @lit(c, p.nrm, .12, 0.0, 0.0, ao, shadow, 0.0, p, z) + @shine(p.nrm, mix(.9, .35, damp), ao, shadow, p, z);
  // Stones are a third of the picture, so where a pixel is as wide as one, all would be hole. There the patch closes, and has the picture's mean, as the ground.
  let closed = .25 * smoothstep(.015, .08, max(length(gx), length(gy)));
  return @end(lit, (st.a + closed) * smoothstep(.4, .5, what.g), p.nrm, p, z);
}`,
});

/** Every rock, cliff and scree piece (the room: world/rocks.ts). Point colour: r how open, g the bed's tone, b a worn edge, a bare of snow. */
export const rock = shader({
  name: 'rock', uses: ['shade', 'lit', 'shine', 'end'], textures: ['soil', 'noise'], params: { granite: 0, joints: 1, wetTop: [0, -9999, 0], wetFoot: [0, -9999, 0], shown: 0 },
  code: /* wgsl */ `
fn @h(p: vec2f) -> f32 {
  var q = fract(vec3f(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
fn @line(x: f32, s: f32) -> f32 {
  let i = floor(x);
  let f = fract(x);
  return mix(@h(vec2f(i, s)), @h(vec2f(i + 1.0, s)), f * f * (3.0 - 2.0 * f));
}
fn @bed(k: f32) -> f32 { return k * .5 + (@h(vec2f(k, 4.13)) - .5) * .28; }
/** The stone's second joints on one plane of a face, u across and v up: beds split again into blocks of 0.4 to 1.1 m, each leaning its own way, their edges
 *  worn round where a joint is open. The lean in u and v, how dark a joint is here, the block's tone; and whether a corner has broken off. */
struct @joint_row { lean: vec2f, dark: f32, tone: f32, spall: f32 }
fn @joints(at: vec2f, fw: f32) -> @joint_row {
  var p = at;
  let sg = floor(p.x + @line(p.y * .7, 3.3) * .8);
  p.y += .09 * sin(p.x * .9 + p.y * 1.3) + .04 * sin(p.x * 3.3 - p.y * 2.1) + (@h(vec2f(sg, 7.7)) - .5) * .22;
  var ri = floor(p.y / .5);
  if (p.y < @bed(ri)) { ri -= 1.0; } else if (p.y >= @bed(ri + 1.0)) { ri += 1.0; }
  let y0 = @bed(ri);
  let rh = @bed(ri + 1.0) - y0;
  let fy = (p.y - y0) / rh;
  let h1 = @h(vec2f(ri, 17.31));
  let cw = .45 + .75 * h1;
  let hs = @h(vec2f(ri, 8.83));
  let slant = select(1.0, -1.0, hs < .5) * (.18 + .4 * fract(hs * 7.31));
  let cx = (p.x + h1 * 5.3 + slant * (p.y - y0) + .05 * sin(p.y * 4.7 + ri)) / cw;
  let ci = floor(cx);
  let fx = fract(cx);
  let id = vec2f(ci, ri);
  var c1 = @h(id + 3.1);
  var c2 = @h(id + 9.7);
  let c3 = @h(id + 21.9);
  let sx = select(1.0, -1.0, fx < .5);
  var sy = select(1.0, -1.0, fy < .5);
  let ex = min(fx, 1.0 - fx) * cw;
  var ey = min(fy, 1.0 - fy) * rh;
  var wy = max(0.0, @line(p.x / .9, ri + step(.5, fy) + .5) - .5) * .05;
  if (c3 < .4) {
    let fc = .3 + .4 * c2 + (fx - .5) * (c1 - .5) * .5;
    let dc = abs(fy - fc) * rh;
    let cut = select(0.0, .002, c1 < .55);
    if (fy > fc) { c1 = @h(id + 41.3); c2 = @h(id + 47.9); }
    if (dc < ey) { ey = dc; sy = select(1.0, -1.0, fy > fc); wy = cut; }
  }
  let jx = @h(vec2f(ci + step(.5, fx), ri) + 5.5);
  let wx = select(select(.006 + .012 * (jx - .92) / .08, .002, jx < .92), 0.0, jx < .55);
  let aa = max(fw, .0001) * 1.5;
  let dx = (1.0 - smoothstep(wx, wx + aa, ex)) * step(.0001, wx) * min(1.0, 4.0 * wx / (2.0 * wx + aa)) * mix(.5, 1.0, smoothstep(.004, .01, wx));
  let dy = (1.0 - smoothstep(wy, wy + aa, ey)) * step(.0001, wy) * min(1.0, 4.0 * wy / (2.0 * wy + aa)) * mix(.5, 1.0, smoothstep(.004, .01, wy));
  let bw = .05 + .08 * c3;
  let bx = (1.0 - smoothstep(0.0, bw, ex - wx)) * (.35 * step(.0001, wx) + .65 * smoothstep(.004, .012, wx));
  let by = (1.0 - smoothstep(0.0, bw, ey - wy)) * (.35 * step(.0001, wy) + .65 * smoothstep(.004, .012, wy));
  var g = (vec2f(c1, c2) - .5) * .42 + vec2f(sx * bx, sy * by) * .8;
  let csx = select(1.0, -1.0, c1 < .5);
  let csy = select(1.0, -1.0, c3 < .5);
  let size = .1 + .16 * c3;
  let spall = step(c2, .25) * step(.5, sx * csx) * step(.5, sy * csy) * (1.0 - smoothstep(size - aa, size + aa, ex + ey * 1.3));
  g = mix(g, vec2f(sx, sy) * .45 + (vec2f(c2, c1) - .5) * .3, spall);
  return @joint_row(g, max(dx, dy), c1 * .6 + c2 * .4, spall);
}
fn @tri(m: MaterialRow, q: vec3f, dx: vec3f, dy: vec3f, w: vec3f, tile: f32) -> vec4f {
  let a = q / tile;
  let x = dx / tile;
  let y = dy / tile;
  return ws_tex(m, $soil, a.zy, x.zy, y.zy) * w.x + ws_tex(m, $soil, a.xz + .31, x.xz, y.xz) * w.y + ws_tex(m, $soil, a.xy + .67, x.xy, y.xy) * w.z;
}
fn surface_rock(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let n = p.nrm;
  var w = n * n;
  w = w * w;
  w /= w.x + w.y + w.z;
  let sf = @tri(m, p.pos, p.ddx_pos, p.ddy_pos, w, 2.4);
  let sm = @tri(m, p.pos, p.ddx_pos, p.ddy_pos, w, 11.0);
  let near = 1.0 - smoothstep(30.0, 90.0, p.dist);
  // The second joints, on the planes that the stone faces most. Gone by 28 m: further off they would read as a brick wall.
  let fk = $joints * (1.0 - $granite) * (1.0 - smoothstep(12.0, 28.0, p.dist));
  var lean = vec3f(0.0);
  var open = 0.0;
  var block = 0.0;
  var spall = 0.0;
  if (fk > .001) {
    var wj = pow(abs(n), vec3f(10.0));
    wj /= wj.x + wj.y + wj.z;
    let wide = abs(p.ddx_pos) + abs(p.ddy_pos);
    if (wj.x > .02) { let j = @joints(p.pos.zy, length(wide.zy)); lean += vec3f(0.0, j.lean.y, j.lean.x) * wj.x; open += j.dark * wj.x; block += (j.tone - .5) * wj.x; spall += j.spall * wj.x; }
    if (wj.z > .02) { let j = @joints(p.pos.xy + vec2f(31.7, 0.0), length(wide.xy)); lean += vec3f(j.lean, 0.0) * wj.z; open += j.dark * wj.z; block += (j.tone - .5) * wj.z; spall += j.spall * wj.z; }
    if (wj.y > .02) { let j = @joints(p.pos.xz + vec2f(57.1, 13.3), length(wide.xz)); lean += vec3f(j.lean.x, 0.0, j.lean.y) * (wj.y * .55); open += j.dark * wj.y * .6; block += (j.tone - .5) * wj.y * .6; }
    lean *= fk; open *= fk; block *= fk; spall *= fk;
  }
  let own = smoothstep(.2, .8, ws_tex(m, $noise, p.pos.xz * .0035 + p.pos.y * .0021, p.ddx_pos.xz * .0035, p.ddy_pos.xz * .0035).r);
  let g = $granite;
  let mot = mix(mix(sm.r, sf.r * .45 + sm.r * .55, near), sm.r, g * .75);
  let bed = .5 + (p.col.g - .5) * .45 + (own - .5) * .4;
  let mid = mix(mix(${hex(118, 112, 102)}, ${hex(128, 122, 114)}, own), mix(${hex(150, 152, 154)}, ${hex(174, 175, 174)}, p.col.g), g);
  let spot = mix(1.0 - sm.r, sm.g, g);
  var c = mix(mix(${hex(70, 66, 62)}, ${hex(62, 64, 68)}, g), mid, smoothstep(.2, .72, mot + (bed - .5) * .35));
  c = mix(c, mix(${hex(136, 108, 76)}, ${hex(158, 142, 124)}, g), smoothstep(.62, .9, spot + bed * .3) * (.45 - .3 * g));
  c *= 1.0 + block * .3;
  c = mix(c, c * 1.12 + vec3f(.012, .01, .008), spall * .6);
  if (g > 0.0) { c *= mix(1.0, .8 + .42 * @tri(m, p.pos, p.ddx_pos, p.ddy_pos, w, .55).g, g * (1.0 - smoothstep(14.0, 40.0, p.dist))); }
  c *= mix(.55, 1.0, smoothstep(.15, .85, p.col.r));
  c = mix(c, c * 1.28 + .015, smoothstep(.25, .8, p.col.b) * .7);
  // Lichen in pale rosettes, now and then orange, where the stone faces the sky.
  if (p.dist < 60.0) {
    var ls = sf;
    if (g < .5) { ls = @tri(m, p.pos, p.ddx_pos, p.ddy_pos, w, .9); }
    let lich = smoothstep(.08, .3, ls.a) * step(.55, fract(ls.b * 5.7)) * smoothstep(.45, .7, spot) * (1.0 - smoothstep(25.0, 60.0, p.dist));
    c = mix(c, mix(${hex(150, 154, 120)}, ${hex(176, 120, 58)}, step(.86, fract(ls.b * 3.1)) * (1.0 - g)), lich * smoothstep(-.2, .5, n.y + p.col.r * .4) * .8);
  }
  // Moss on the tops and in the cracks.
  c = mix(c, mix(${hex(62, 78, 38)}, ${hex(92, 104, 52)}, sf.r), smoothstep(.55, .85, n.y + (sf.r - .5) * .5 + (spot - .5) * .6) * smoothstep(.5, .9, p.col.r) * (.85 - .5 * g));
  c = mix(c, mix(mix(${hex(44, 58, 32)}, ${hex(76, 90, 46)}, sf.g), ${hex(30, 32, 34)}, g * .85), (1.0 - smoothstep(.2, .5, p.col.r)) * smoothstep(.3, .62, sf.r * .7 + spot * .5) * .75);
  c *= 1.0 - .5 * open;
  // Beds a few metres thick run through every wall, with a dark parting between, and rain streaks down them.
  let steep = 1.0 - smoothstep(.35, .7, abs(n.y));
  let dip = p.pos.y + p.pos.x * .11 + p.pos.z * .05 + (sm.r - .5) * 1.4;
  let run = .047 * vec2f(p.ddx_pos.y + p.ddx_pos.x * .11, p.ddy_pos.y + p.ddy_pos.x * .11);
  let tone = ws_tex(m, $soil, vec2f(dip * .047, .37), vec2f(run.x, 0.0), vec2f(run.y, 0.0)).g;
  c *= mix(1.0, mix(.8, 1.16, smoothstep(.3, .7, tone)), steep * (.8 - .6 * g));
  c *= 1.0 - .3 * (1.0 - smoothstep(0.0, .07, abs(fract(dip * .31 + tone * .9) - .5))) * steep * (1.0 - g) * (1.0 - fk);
  let along = dot(p.pos.xz, normalize(vec2f(-n.z, n.x) + .0001));
  // (its place along the face turns with the normal, so only a picture read broadly keeps still: fine noise here drew rings like a fingerprint's)
  let sr = ws_tex(m, $soil, vec2f(along * .31, p.pos.y * .012 + along * .02), p.ddx_pos.xz * .31, p.ddy_pos.xz * .31).r;
  let streak = smoothstep(.5, .78, sr) * steep;
  // Under the fall the wall is wet through, and green-black where it never dries.
  let fall = $wetFoot.xz - $wetTop.xz;
  let ft = clamp(dot(p.pos.xz - $wetTop.xz, fall) / max(dot(fall, fall), .001), 0.0, 1.0);
  let wet = (1.0 - smoothstep(2.5, 9.0, length(p.pos.xz - ($wetTop.xz + fall * ft)) + (sm.r - .5) * 4.0)) * (1.0 - smoothstep($wetTop.y, $wetTop.y + 2.0, p.pos.y));
  c = mix(c, c * vec3f(.26, .29, .28), max(wet * mix(.55, 1.0, smoothstep(.35, .6, sr)), streak * .45));
  c = mix(c, ${hex(34, 44, 34)}, wet * smoothstep(.3, .7, sf.r) * .45);
  let line = smoothstep(96.0, 124.0, p.pos.y + (sm.r - .5) * 30.0);
  // On the walls it lies on every ledge; from afar the room's simpler walls show little of it.
  c = mix(c, ${hex(244, 247, 255)}, line * smoothstep(.35, .65, n.y + (sm.r - .5) * .4) * mix(1.0, .2, smoothstep(50.0, 150.0, p.dist)));
  let lies = 1.0 - p.col.a;
  let snow = smoothstep(.3, .62, lies + (sf.r - .5) * .3 * step(lies, .97));
  c = mix(c, mix(${hex(206, 220, 242)}, ${hex(248, 250, 254)}, smoothstep(.3, .9, p.col.r) * (.5 + .5 * smoothstep(.25, .7, sm.r))), snow);
  let ao = mix(.35, 1.0, p.col.r) * (1.0 - .55 * open);
  let face = normalize(n + lean * (1.0 - snow));
  let sun = p.sun * @clouds(p, m);
  var lit = @lit(c, face, .08, 0.0, 0.0, ao, sun, 0.0, p, z);
  if (wet > .01) { lit += @shine(face, mix(.9, .38, wet * (.6 + .4 * streak)), ao, sun, p, z) * smoothstep(.01, .1, wet); }
  // (a far build hides as long as the full one stands; each changes over by itself)
  return @end(lit, select(1.0, 0.0, p.dist < $shown * (1.0 + .1 * p.seed)), face, p, z);
}`,
});

/** River, lake, tarn and stream (the room: world/water.ts). uv runs with the flow, `aDepth` is metres to the bed. */
export const water = shader({
  name: 'water', uses: ['shade', 'end'], textures: ['noise', 'bank'], extra: ['aDepth'], params: { shallow: '#5c8478', clear: 2.8, deep: '#26504c', speed: 1, brook: 0, shut: 0, wall: [0, 0, 1, 1], tall: [0, 1, .01, 0] },
  code: /* wgsl */ `${aroundWgsl('water', 'bank')}
fn @wave(m: MaterialRow, q: vec2f, dx: vec2f, dy: vec2f, s: vec2f, go: vec2f) -> vec2f {
  let a = ws_tex(m, $noise, q * s - go, dx * s, dy * s);
  return a.rg - .5;
}
fn surface_water(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let sun = z.sun_col.rgb * .3183099;
  let t = p.time * $speed;
  let running = clamp($speed - .35, 0.0, 1.0);
  let depth = max(p.extra.x, 0.0);
  let ease = 1.0 - $brook * smoothstep(.3, .55, depth);
  let breaks = max(p.extra.y, p.extra.z * .85) * ease;     // a stream's drops, and the churn at their feet
  let shoal = (1.0 - smoothstep(.1, .6, depth)) * mix(.6, .22, $brook) * running;
  var g = @wave(m, p.uv, p.ddx_uv, p.ddy_uv, vec2f(.03, .05), vec2f(t * .11, 0.0));
  g += @wave(m, p.uv, p.ddx_uv, p.ddy_uv, vec2f(.11, .16), vec2f(t * .26, t * .02)) * .6;
  let chop = (.03 + .2 * clamp($speed * .7, 0.0, 1.0)) * (1.0 + shoal * 3.0) * mix(.4, 1.0, 1.0 - smoothstep(40.0, 200.0, p.dist)) * 2.0;
  let n = normalize(vec3f(-g.x * chop, 1.0, -g.y * chop));
  let shadow = p.sun * @clouds(p, m);
  let key = max(dot(n, z.sun_dir.xyz), 0.0) * shadow;
  let light = z.amb_up.rgb * .3183099 + sun * (key + .03);
  let body = mix($shallow, $deep, 1.0 - exp(-depth * .55)) * light;
  let hide = 1.0 - exp(-depth * $clear);
  let nv = clamp(dot(n, p.view), 0.0, 1.0);
  let e = 1.0 - nv;
  let f = min(.02 + .98 * e * e * e * e * e, mix(.62, .4, running));
  let r = reflect(-p.view, n);
  let up = abs(r.y);
  let glare = max(dot(r, z.sun_dir.xyz), 0.0);
  var sky = mix(${v3(DAY.fog.map((v) => v * .9))}, ${v3(DAY.up.map((v) => v * 1.15))}, clamp(up * 1.6, 0.0, 1.0));
  sky = mix(sky, ${v3(DAY.fogSun)}, pow(glare, 8.0) * .55) * mix(1.0, .92, running);
  // A lake shut in by forest and rock mirrors those: its bank as a picture (src/convert.ts).
  if ($shut > 0.0) { let bank = water_around(m, p.pos, vec3f(r.x, up, r.z), $wall, $tall, max(length(p.ddx_pos), length(p.ddy_pos)) / max(p.dist, .5)); sky = mix(sky, bank.rgb, bank.a);
    // As in the room, more than half of that is the slopes' own grass, in wide patches between the dark wood.
    let meads = smoothstep(.40, .52, ws_tex(m, $noise, p.pos.xz * .021 + r.xz * .06, p.ddx_pos.xz * .021, p.ddy_pos.xz * .021).b);
    sky = mix(sky, vec3f(.047, .129, .051), meads * bank.a); }
  sky *= mix(vec3f(1.0), $shallow * 1.6, .25) * mix(1.0, .75 + .5 * ws_tex(m, $noise, p.uv * vec2f(.018, .22) - vec2f(t * .35, 0.0), p.ddx_uv * vec2f(.018, .22), p.ddy_uv * vec2f(.018, .22)).b, running);
  let h = normalize(p.view + z.sun_dir.xyz);
  let nh = max(dot(n, h), 0.0);
  let spec = sun * ((pow(nh, 600.0) * 18.0 + pow(nh, 70.0) * .35) * key);
  let lace = ws_tex(m, $noise, p.uv * vec2f(.28, .5) - vec2f(t * .55, 0.0), p.ddx_uv * .4, p.ddy_uv * .4).g * .6 + ws_tex(m, $noise, p.uv * vec2f(.9, 1.3) - vec2f(t * .9, 0.0) + .23, p.ddx_uv, p.ddy_uv).b * .4;
  let rim = (1.0 - smoothstep(0.0, mix(.05, .16, running), depth)) * mix(.35, .8, running);
  let rope = ws_tex(m, $noise, p.uv * vec2f(.05, .42) - vec2f(t * .5, 0.0), p.ddx_uv * vec2f(.05, .42), p.ddy_uv * vec2f(.05, .42));
  let ropes = smoothstep(.6, .85, rope.b * .75 + lace * .3) * running * $brook;
  let fall = breaks * smoothstep(.25, .7, rope.g * .6 + lace * .5);
  var want = max(max(shoal, rim * mix(1.0, .4, $brook)), max(ropes * .7, fall));
  want = mix(want, min(want, max(.42, fall)), $brook);
  let foam = smoothstep(1.0 - want, 1.18 - want, lace + want * .25) * step(.01, want);
  var a = 1.0 - (1.0 - hide) * (1.0 - f);
  var c = (body * hide * (1.0 - f) + sky * f) / max(a, .001) + spec / max(a, .2);
  c = mix(c, vec3f(.82, .86, .85) * light, foam);
  a = max(a, foam) * mix(smoothstep(0.0, .03, p.extra.x + foam * .03), smoothstep(-.07, .05, p.extra.x + breaks * .25), $brook);
  return @end(c, clamp(a + dot(spec, vec3f(.1)), 0.0, 1.0), n, p, z);
}`,
});

/** The Veil: strands of white over grey-green, dropping at three paces. uv: across -1 to 1, and metres fallen; `aDown` 0 lip to 1 foot. */
export const fall = shader({
  name: 'fall', uses: ['lit', 'end'], textures: ['noise'], extra: ['aDown'],
  code: /* wgsl */ `
fn surface_fall(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let u = p.uv.x;
  let v = p.uv.y;
  let down = p.extra.x;
  let dx = p.ddx_uv * vec2f(.9, .013);
  let dy = p.ddy_uv * vec2f(.9, .013);
  let a = ws_tex(m, $noise, vec2f(u * .9 + .13, (v - p.time * 7.0) * .013), dx, dy).b;
  let b = ws_tex(m, $noise, vec2f(u * 2.1 + .37, (v - p.time * 10.5) * .021), dx * 2.0, dy * 2.0).g;
  let c = ws_tex(m, $noise, vec2f(u * .33 + .6, (v - p.time * 4.5) * .008), dx, dy).r;
  let w = a * .45 + b * .35 + c * .3;
  let strike = smoothstep(.78, 1.0, down);
  let col = mix(${hex(92, 122, 124)}, ${hex(236, 240, 238)}, smoothstep(.36, .6, w + strike * .3));
  let n = normalize(p.view * .7 + vec3f(0.0, .3, 0.0));
  let fray = 1.0 - smoothstep(.5, 1.0, abs(u) + (b - .5) * .5 + (c - .5) * .3);
  var alpha = fray * smoothstep(.3, .52, w + .14 + strike * .3 + (1.0 - smoothstep(0.0, .12, down)) * .3);
  alpha *= smoothstep(0.0, .03, down) * (1.0 - smoothstep(.96, 1.0, down)) * .96;
  return @end(@lit(col, n, .6, .5, 0.0, 1.0, p.sun, 0.0, p, z), alpha, n, p, z);
}`,
});
