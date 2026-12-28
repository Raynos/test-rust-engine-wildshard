// The islands' stone as the room draws it (render/cliffPaint.ts): a few long cracks with a lit edge under each, planes of three tones between
// them, and the one thing each kind of stone is known by. The cliffs' own skin reads the drawings by metres along the wall and up it; the
// land's bare stone reads the same, so a bank and a cliff are one rock.
import { RUN, SPAN, STONE } from '../src/room/render/cliffDraw.ts';
import { ISLES, TIDE_HIGH } from '../src/room/world/layout.ts';
import { SEA, n, shader } from './common.ts';

/** The five drawings on one sheet, and on a second one only how far the next long crack is. The file keeps that one as it is (`exact`): on a sheet
 * with four things in a texel it came back a centimetre wrong, a crack is seven wide, and all of them had knots. */
export const DRAWN = ['stones', 'cracks'] as const;
/** On a sheet the drawings lie one over the other, each `size` texels square and with `rim` rows of its own other end above and below. */
export const SHEET = { size: 256, rim: 16, high: (256 + 2 * 16) * 5 } as const;
/** The room measures how fine to draw by the metres a pixel covers, times this. */
const FINE = 900;

/** The kind of stone the bare land is made of, by the island it belongs to; sandstone if it is none of these (the room: terrainMesh.ts STONE_AT). */
export const KIND = `
fn @kind(q: vec2f) -> u32 {
  var k = 0u;
${([['lighthouse', STONE.chalk], ['shoals', STONE.chalk], ['ember', STONE.basalt], ['mossback', STONE.karst], ['wreck', STONE.slate], ['skull', STONE.slate], ['teeth', STONE.slate], ['stormwatch', STONE.slate]] as const)
  .map(([id, k]) => `  if (distance(q, vec2f(${n(ISLES[id].x)}, ${n(ISLES[id].z)})) < ${n(Math.max(ISLES[id].r, 30) + 26)}) { k = ${k}u; }`).join('\n')}
  return k;
}`;

/** `@drawn`: the stone's colour where it is `q` metres along the wall and up it, of a kind; gx and gy are q's change across a pixel. */
export const CLIFF = /* wgsl */ `
fn @nz(m: MaterialRow, q: vec2f, gx: vec2f, gy: vec2f) -> vec3f { return ws_tex(m, $noise, q, gx, gy).rgb; }
/** Where on a sheet the spot t of drawing k lies: t repeats, the sheet doesn't. */
fn @spot(k: u32, t: vec2f) -> vec2f { return vec2f(t.x, (f32(k) * ${n(SHEET.size + 2 * SHEET.rim)} + ${n(SHEET.rim)} + fract(t.y) * ${n(SHEET.size)}) * ${n(1 / SHEET.high)}); }
fn @drawn(m: MaterialRow, base: vec3f, q: vec2f, k: u32, dx: vec2f, dy: vec2f) -> vec3f {
  let px = max(length(dx), length(dy));
  let t = q / ${n(SPAN)};
  let part = vec2f(1.0, ${n(SHEET.size / SHEET.high)});
  let gx = dx / ${n(SPAN)} * part;
  let gy = dy / ${n(SPAN)} * part;
  let c = ws_tex(m, $stones, @spot(k, t), gx, gy);
  // three flat tones, each plane one of them; dark planes go to violet and light ones to the sun's side
  var col = base * mix(select(vec3f(.82, .78, .87), vec3f(.93, .92, .96), k == 1u), vec3f(1.0), smoothstep(.3, .37, c.g));
  col = mix(col, base * vec3f(1.13, 1.1, 1.03), smoothstep(.67, .74, c.g));
  // within a stone's throw every plane breaks again, a third the size: chips and faces a shade apart, and a scratch between
  let close = 1.0 - smoothstep(9.0, 26.0, px * ${n(FINE)});
  if (close > .01) {
    let other = select(select(k, 0u, k == 2u), 3u, k == 4u);
    let d = ws_tex(m, $stones, @spot(other, t.yx * select(vec2f(-3.0, 3.0), vec2f(2.0), k == 2u) + .37), dx.yx * ${n(3 / SPAN)} * part, dy.yx * ${n(3 / SPAN)} * part);
    let fine = mix(vec3f(.9, .89, .94), vec3f(1.0), smoothstep(.3, .38, d.g)) * mix(vec3f(1.0), vec3f(1.07, 1.06, 1.02), smoothstep(.64, .72, d.g));
    col *= mix(vec3f(1.0), fine * (1.0 - .3 * (1.0 - smoothstep(.03, .05 + px * 3.0, d.r * .5))), close);
    // and within a few strides once more, a ninth the size: chips, pits with a lit lower lip, and lichen in small drawn patches
    let touch_ = 1.0 - smoothstep(6.0, 15.0, px * ${n(FINE)});
    if (touch_ > .01) {
      let by = vec2f(7.0, 8.0);
      let e = ws_tex(m, $stones, @spot(other, t * by + .61), gx * by, gy * by);
      let chip = 1.0 - smoothstep(.02, .05 + px * 7.0, e.r * .5);
      let edge = 1.0 - smoothstep(.06, .1 + px * 7.0, e.r * .5);
      var grain = mix(vec3f(.87, .85, .92), vec3f(1.0), smoothstep(.33, .4, e.g)) * mix(vec3f(1.0), vec3f(1.08, 1.06, 1.0), smoothstep(.62, .7, e.g)) * (1.0 - .3 * chip + .08 * (edge - chip));
      let pq = q * vec2f(3.1, 4.3);
      let ph = fract(sin(dot(floor(pq), vec2f(127.1, 311.7)) + f32(k) * 9.0) * 43758.5453);
      let po = fract(pq) - .5 - (vec2f(fract(ph * 17.3), fract(ph * 41.7)) - .5) * .5;
      let pr = .05 + .13 * fract(ph * 7.7);
      let pa = px * 4.0 + .01;
      let pit = step(.66, ph) * (1.0 - smoothstep(pr - pa, pr + pa, length(po * vec2f(1.0, 1.7))));
      let lip = step(.66, ph) * (1.0 - smoothstep(pr - pa, pr + pa, length((po + vec2f(0.0, .05)) * vec2f(1.0, 1.7)))) * (1.0 - pit);
      grain *= mix(vec3f(1.0), vec3f(.74, .7, .8), pit) * (1.0 + .13 * lip);
      let l0 = @nz(m, q * .17 + f32(k) * .31, dx * .17, dy * .17).r + .35 * (@nz(m, q * .9, dx * .9, dy * .9).g - .5);
      let la = .012 + px * 1.5;
      let lc = select(vec3f(.4, .5, .4), vec3f(.62, .66, .36), dot(base, vec3f(.33)) > .3);
      col *= mix(vec3f(1.0), grain, touch_);
      col = mix(col, mix(lc, col, .35) * mix(.92, 1.12, smoothstep(.69 - la, .69 + la, l0)), smoothstep(.63 - la, .63 + la, l0) * .6 * touch_);
    }
  }
  // a long crack is never under a pixel wide until it is far off; hairlines only near
  let far = smoothstep(90.0, 260.0, px * ${n(FINE)});
  let near = 1.0 - smoothstep(22.0, 50.0, px * ${n(FINE)});
  let w = max(select(select(.036, .046, k == 4u), .028, k == 2u), px * .55);
  // (once a pixel is as wide as a crack its knots are too small to see, and one look will do)
  var away = c.r;
  if (px < .06) { away = ws_tex(m, $cracks, @spot(k, t), gx, gy).r; }
  let crack = 1.0 - smoothstep(w * .7, w + px * .9 + .008, away * ${n(RUN)});
  var lit = 0.0;
  if (far < 1.0 || k == 4u) {
    // the same cracks a hand's breadth up and to the side: the edge under each that takes the light
    lit = (1.0 - smoothstep(w, w + px + .02, ws_tex(m, $cracks, @spot(k, t + vec2f(.0042, .0062)), gx, gy).r * ${n(RUN)})) * (1.0 - crack);
  }
  let hair = (1.0 - smoothstep(.008, .02 + px, c.b * ${n(RUN)})) * near;
  let ink = base * select(select(vec3f(.4, .33, .44), vec3f(.5, .42, .55), k == 2u), vec3f(.6, .55, .66), k == 1u);
  col = mix(col, col * vec3f(1.2, 1.17, 1.1), lit * .75 * (1.0 - far));
  col = mix(col, ink, max(crack * mix(select(.85, .6, k == 2u), select(.35, .12, k == 2u), far), hair * .35));
  // what each stone is known by: paler beds, flints, rust, rain's stains, pale broken edges
  switch (k) {
    case 0u: { col *= 1.0 + .1 * c.a; }
    case 1u: { col = mix(col, vec3f(.3, .3, .38), smoothstep(.3, .55, c.a) * mix(.75, .3, far)); }
    case 2u: { col = mix(col, col * vec3f(1.5, .86, .66), c.a * .45); }
    case 3u: { col *= mix(vec3f(1.0), vec3f(.62, .68, .66), c.a * .75); }
    default: { col = mix(col, base * vec3f(1.7, 1.72, 1.7), c.a * lit * .6); }
  }
  return col;
}
/** What the sea does to stone y metres over it: the band every tide wets, dark, weed at its foot, and on a face the white water climbing it.
 * r is a noise of the place, along the metres along the wall, and steep 1 on a face. */
fn @tide(m: MaterialRow, p: PixelIn, was: vec3f, r: f32, along: f32, steep: f32, dx: vec2f, dy: vec2f) -> vec3f {
  let y = p.pos.y - ${n(SEA)};
  let mark = ${n(TIDE_HIGH + .75)} + .9 * (r - .5);
  if (p.pos.y > mark + .2 || y < -60.0) { return was; }
  let gx = vec2f(dx.x, p.ddx_pos.y);
  let gy = vec2f(dy.x, p.ddy_pos.y);
  let fing = @nz(m, vec2f(along * .045, .13 + p.time * .004), vec2f(gx.x * .045, 0.0), vec2f(gy.x * .045, 0.0)).r;
  let wash = .34 + .2 * sin(p.time * .9 + along * .21) + 1.5 * (fing - .45);
  let damp = 1.0 - smoothstep(mark - .05, mark + .05, p.pos.y);
  let wet = 1.0 - smoothstep(wash - .04, wash + .04, y);
  let dark = 1.0 - smoothstep(.05, .3, dot(was, vec3f(.3, .5, .2)));
  var col = mix(was, was * mix(vec3f(.52, .5, .62), vec3f(.86, .84, .98), dark), damp);
  let weed = damp * (1.0 - smoothstep(mark - 1.25 + .7 * r, mark - 1.15 + .7 * r, p.pos.y));
  col = mix(col, col * mix(vec3f(.5, .72, .5), vec3f(.6, 1.05, .62), dark) + vec3f(.004, .02, .01), weed * .75);
  // barnacles: colonies of small pale rings, seen from a few strides
  let barn = damp * steep * (1.0 - smoothstep(6.0, 11.0, p.dist));
  if (barn > .01) {
    let at = vec2f(along, y);
    let bp = at * 7.5 + 1.3 * (@nz(m, at * .23, gx * .23, gy * .23).rg - .5);
    let bc = floor(bp);
    let bh = fract(sin(vec3f(dot(bc, vec2f(127.1, 311.7)), dot(bc, vec2f(269.5, 183.3)), dot(bc, vec2f(419.2, 371.9)))) * 43758.5453);
    let home = @nz(m, at * .09 + .41, gx * .09, gy * .09).r + .25 * (@nz(m, at * .4, gx * .4, gy * .4).g - .5);
    let bd = length(fract(bp) - .5 - (bh.xy - .5) * .62);
    let br = .1 + .34 * fract(bh.z * 7.3);
    let ba = 7.5 * (length(gx) + length(gy)) * .7 + .02;
    let on = step(bh.z, smoothstep(.53, .68, home));
    let mouth = on * (1.0 - smoothstep(br * .4 - ba, br * .4 + ba, bd));
    col = mix(col, mix(vec3f(.62, .6, .62), vec3f(.14, .11, .2), mouth) * mix(1.0, .8, bh.x), on * (1.0 - smoothstep(br - ba, br + ba, bd)) * barn);
  }
  col = mix(col, col * vec3f(.7, .74, .82), wet);
  // white water climbing the stone in tongues, with holes in it as the sea's own foam has
  let foam = (1.0 - smoothstep(wash - .12, wash - .07, y)) * smoothstep(-1.1, -.35, y) * steep;
  if (foam > 0.0) { col = mix(col, vec3f(.93, .98, 1.0), foam * .95 * step(@nz(m, vec2f(along * .31, y * .42 - p.time * .03), gx * vec2f(.31, .42), gy * vec2f(.31, .42)).g, .57)); }
  // a pale line of salt along the mark
  col = mix(col, col * 1.35, (1.0 - smoothstep(.03, .08, abs(p.pos.y - mark - .05))) * .5);
  return min(col, vec3f(.97));
}`;

/** The land's bare stone: metres along the slope and up it, on whichever of four compass lines lies nearest the face. `gf` is a fine noise of the place. */
export const BANK = /* wgsl */ `
fn @bank(m: MaterialRow, p: PixelIn, nn: vec3f, base: vec3f, gf: f32) -> vec3f {
  let a = abs(nn.xz);
  let t = select(select(select(vec2f(.7071), vec2f(.7071, -.7071), nn.x * nn.z > 0.0), vec2f(0.0, 1.0), a.x > a.y * 2.414), vec2f(1.0, 0.0), a.y > a.x * 2.414);
  // (a rock's top has no up to be measured by)
  let level = nn.y > .74 + .1 * (gf - .5);
  let q = select(vec2f(dot(p.pos.xz, t), p.pos.y * 1.2), p.pos.xz + 3.7, level);
  let gx = select(vec2f(dot(p.ddx_pos.xz, t), p.ddx_pos.y * 1.2), p.ddx_pos.xz, level);
  let gy = select(vec2f(dot(p.ddy_pos.xz, t), p.ddy_pos.y * 1.2), p.ddy_pos.xz, level);
  let side = dot(normalize(nn.xz + 1e-4), vec2f(-.8, .6));
  let c = @drawn(m, base * select(select(select(1.05, .95, side < .4), .84, side < -.3), 1.0, nn.y > .8), q, @kind(p.pos.xz), gx, gy);
  return @tide(m, p, c, gf, q.x, 1.0 - smoothstep(.55, .7, nn.y), gx, gy);
}`;

/** Turf and moss on a cliff wear the leaves that the land does. */
const LEAVES = /* wgsl */ `
fn @leaves(m: MaterialRow, p: PixelIn, col: vec3f) -> vec3f {
  let r = @nz(m, p.pos.xz * .021 + p.pos.y * .013, p.ddx_pos.xz * .021, p.ddy_pos.xz * .021).rg;
  var in_ = 0.0;
  var tone = 0.0;
  let fade = 1.0 - smoothstep(45.0, 120.0, p.dist);
  if (fade > 0.0) {
    let c = vec2f(p.pos.x + p.pos.y * .7, p.pos.z - p.pos.y * .7) * .95 + (r - .5) * 1.6;
    let a = @hash(floor(c)) * 6.2832;
    let turn = mat2x2f(cos(a), sin(a), -sin(a), cos(a));
    let u = clamp(turn * (fract(c) - .5) * .86 + .5, vec2f(.01), vec2f(.99));
    let l = ws_tex(m, $leaf, vec2f(.5 + u.x * .5, u.y * .5), turn * (p.ddx_pos.xz + p.ddx_pos.y * vec2f(.7, -.7)) * .41, turn * (p.ddy_pos.xz + p.ddy_pos.y * vec2f(.7, -.7)) * .41);
    in_ = smoothstep(.45, .55, l.a) * fade;
    tone = l.r;
  }
  return col * mix(vec3f(.9, .93, .95), vec3f(1.2, 1.17, 1.0) * (.5 + .66 * tone), in_) * (.86 + .3 * smoothstep(.35, .65, r.g));
}`;

const skin = (place: 'air' | 'sea') => shader({
  name: place === 'air' ? 'cliff' : 'cliff_sea', place, uses: ['hash', 'noise'], extra: ['aRk'], textures: [...DRAWN, 'noise', 'leaf'],
  code: CLIFF + LEAVES + /* wgsl */ `
fn surface_@(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let nn = normalize(p.nrm * select(-1.0, 1.0, p.front));
  var c = p.col.rgb;
  if (p.extra.z > ${n(STONE.turf - .5)}) { c = @leaves(m, p, c); } else {
    // how the metres along the wall change across a pixel is read off the drawing's own: the wall is laid out without stretching
    let up = vec2f(p.ddx_pos.y, p.ddy_pos.y);
    let k = u32(p.extra.z + .5);
    let gx = vec2f(sqrt(max(dot(p.ddx_pos, p.ddx_pos) - up.x * up.x, 0.0)), up.x);
    let gy = vec2f(sqrt(max(dot(p.ddy_pos, p.ddy_pos) - up.y * up.y, 0.0)), up.y);
    c = @drawn(m, c, p.extra.xy, k, gx, gy);
    if (k == ${STONE.karst}u) {
      // karst is grown over in the wet runs between its bellies: moss in upright, ragged patches
      let g = @nz(m, vec2f(p.extra.x * .021, p.extra.y * .009 + .2), gx * vec2f(.021, .009), gy * vec2f(.021, .009)).g + .22 * (@nz(m, p.extra.xy * vec2f(.13, .07), gx * vec2f(.13, .07), gy * vec2f(.13, .07)).r - .5);
      let e = smoothstep(.56, .575, g);
      if (e > 0.0) { c = mix(c, @leaves(m, p, vec3f(.19, .37, .085)) * (.62 + .38 * smoothstep(.575, .6, g)), e); }
    }
    let face = cross(p.ddx_pos, p.ddy_pos);
    let r = @nz(m, p.pos.xz * .06 + p.pos.y * vec2f(.05, .043), p.ddx_pos.xz * .06, p.ddy_pos.xz * .06).r;
    c = @tide(m, p, c, r, p.extra.x, 1.0 - smoothstep(.3, .55, abs(face.y) / max(length(face), 1e-12)), gx, gy);
  }
  return @end(@veil(@cel(c, nn, p, m, .03, 0.0, .4), vec3f(0.0), p, z), 1.0, nn);
}`.replaceAll('surface_@', place === 'air' ? 'surface_cliff' : 'surface_cliff_sea'),
});
/** The cliffs' own skin: extra numbers are the metres along the wall and up it, and the kind of stone, or turf. */
export const SKIN = { air: skin('air'), sea: skin('sea') } as const;

/** Turf hanging from a lip: a ragged mass, long here and short there, its edge cut into blades of uneven width. Its extra numbers: metres along the lip, and 0 to 1 down. */
export const fringe = shader({
  name: 'fringe', place: 'air', uses: ['noise'], extra: ['aRk'], textures: ['noise'],
  code: /* wgsl */ `
fn surface_fringe(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let nn = normalize(p.nrm * select(-1.0, 1.0, p.front));
  let gx = length(p.ddx_pos.xz);
  let gy = length(p.ddy_pos.xz);
  let near = 1.0 - smoothstep(.04, .1, gx + gy);
  let s = p.extra.x * .31 + p.pos.y * .07;
  let m1 = ws_tex(m, $noise, vec2f(s * .11, .37), vec2f(gx * .034, 0.0), vec2f(gy * .034, 0.0)).r;
  let m2 = ws_tex(m, $noise, vec2f(s * .53, .71), vec2f(gx * .164, 0.0), vec2f(gy * .164, 0.0)).g;
  let b = p.extra.x / .17 + m2 * 3.0;
  let x = abs(fract(b + .35 * p.extra.y) - .5) * 2.0;
  let h = fract(sin(floor(b) * 91.7) * 43758.5453);
  var l = clamp(smoothstep(.3, .72, m1) * .75 + (m2 - .5) * .7 + .12, .08, 1.0);
  l = mix(l * .85, l * (.62 + .5 * h) * (1.0 - .55 * x * x), near);
  let c = p.col.rgb * mix(vec3f(1.08, 1.06, .92), vec3f(.6, .73, .78), smoothstep(.05, .95, p.extra.y / l)) * (1.0 + .22 * (h - .5) * near);
  return @end(@veil(@cel(c, nn, p, m, .03, 0.0, .4), vec3f(0.0), p, z), step(p.extra.y, l), nn);
}`,
});
