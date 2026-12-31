// The faces of the plain city's houses. Up to some 100 m the windows, balconies and shops before them are things of their own (src/flats.ts), and this is the bare wall between them, in the quiet
// wash of the room's fronts (its src/fronts/plain.ts, `washOf`). From there on it is the room's painted front, number for number (its pages/city/facade.ts): the same dice, so what was a window stays one.
import { SUN_AT } from './sun.ts';
import { CELLS, f, HOUR, shader, v3 } from './common.ts';
import { ATLAS } from '../src/atlas.ts';
import { SCANS } from './scans.ts';
import { FIELDS, TONES, tone, WALL } from './wall.ts';

/** the scans that the room's near walls wear, by the house's die (its src/fronts/make.ts, WALLS): where each begins in the picture of them all, how wide it lies (m), and its mean */
const C = ATLAS.size + 2 * ATLAS.rim, W = ATLAS.wide * C, H = ATLAS.tall * C;
const PLASTERS = [9, 2, 0, 10, 2, 11, /* and those of a wall that is only painted, by its own die (its src/look/near/near.ts, MADE) */ 9, 11, 3].flatMap((k) => [((k % ATLAS.wide) * C + ATLAS.rim) / W, (Math.floor(k / ATLAS.wide) * C + ATLAS.rim) / H, SCANS[k]!.metres, ...SCANS[k]!.mean]);
/** m from the eye: here the things before a wall sink into it, and it takes on their picture */
export const PAINTED = [92, 112] as const;
/** The same in a small window or with less detail, where the zone's own look ends sooner (at 43 m in a window 745 rows high): the fronts are in their wall, and the wall is painted, before that. Without it they came back
 *  out where the own look gave way, for nothing moves past it, and stood there in the painted look, black */
export const within = (d: string): string => `${d} * max(${f(PAINTED[1] / .9)} / ws_own_look(), 1.0)`;

/** the mean of @front's far walls, and of the light in them: what a point keeps past 240 m, and what far_home divides by */
const WALLS = v3([.2, .19, .155]), LAMPS = v3([.251, .179, .121]), DYE = [.42, .39, .33] as const;
/** The same light on the houses past the border (src/outside.ts), as one sees it and not as it adds up: their lit windows are many times brighter than white, and the plain mean of that stood at 1,100 m twice as bright as the same houses at 700 m. In the city its own dark air lies before the walls, there the plain mean is right. */
/** So much of their windows' light stays in the colour that the outer houses are painted with. With all of it the low ones, where little day falls, were more lamp than wall, and turned pale from 700 m on, where the far look goes and leaves that colour alone: 82 to 113 of 255 from 900 to 1,100 m.
 *  far_home reckons with the same, so nothing changes before. */
const GLOW = .2;
const OUTER_LAMPS = v3([.11 * GLOW, .1 * GLOW, .085 * GLOW]), lampsAt = (p: string): string => `select(${LAMPS}, ${OUTER_LAMPS}, max(abs(${p}.x), abs(${p}.z)) > 250.012)`;

export const home = shader({
  name: 'home', uses: ['air', 'falls', 'along', 'dayed', 'odd', 'end', 'comes'], textures: ['suns', 'noise', 'colour', 'slope', 'streaks'], extra: ['aKind', 'aAcross', 'aUp', 'aOwn'], kinds: ['aKind'],
  code: WALL + FIELDS + /* wgsl */ `${SUN_AT}
${TONES}
fn @rained(c: vec3f, o: @Old, pores: f32) -> vec3f { return c * mix(vec3f(1.06, 1.05, 1.03), vec3f(.6, .6, .56), o.stain) * ((1.0 - o.runs * .42) * (o.mid.a * .16 + .92) * pores); }
/** a house's own wash over the colour of its wall; 'up': 0 low in the city, 1 on its heights */
fn @wash(base: vec3f, H: f32, up: f32) -> vec3f {
  return mix(base * (@more(H, 19.0) * .35 + .62), max(dot(base, vec3f(.3, .55, .15)), .16) * ${tone('washes', '@more(H, 7.0)')} * (@more(H, 23.0) * .5 + .95), up * .6 + .32);
}
struct @Painted { colour: vec3f, shine: vec3f, hole: f32, flat_: f32 }
fn @gay(k: f32) -> vec3f { return ${tone('gay', 'k')}; }
/** a rectangle, its edges as soft as a dot */
fn @rect(x: f32, y: f32, x0: f32, x1: f32, y0: f32, y1: f32, w: f32, h: f32) -> f32 { return @box(x, x0, x1, w) * @box(y, y0, y1, h); }
/** What the room paints on a wall. 'by': 1 right before it. 'far': 1 where a window is but a few dots wide: from there on a cell's own colours are only noise, so the whole house has the one paint 'block' */
fn @front(p: PixelIn, base: vec3f, n: vec3f, no: i32, across: f32, storey: i32, high: f32, tall: f32, own: i32, along: f32, side: f32, soft: f32, o: @Old, by: f32, far: f32, block: vec3f) -> @Painted {
  let here = 1.0 - far;
  let y = p.pos.y + 250.0;
  let H = @house(no, storey, own);
  let C = @pcg(no * 3 + storey * 127 + own * 31 + 500);
  let up = @soft(70.0, 300.0, y);
  let K = select(@more(H, 37.0), @more(C, 131.0), @more(C, 53.0) >= .8);
  let less = step(vec4f(K), vec4f(.24, .5, .78, 1.0));
  let is_ = less - vec4f(0.0, less.xyz);
  let barred = is_.x;
  let wide = is_.y;
  let balcony = is_.z;
  let shut = is_.w;
  let some = step(.1, @more(C, 17.0));
  // the opening: from left to right (0 to 1), from below to above (m)
  let x0 = dot(is_, vec4f(.3, .14, .16, .32)) + @more(H, 91.0) * .06;
  let x1 = dot(is_, vec4f(.68, .84, .82, .66));
  let y0 = dot(is_, vec4f(1.3, .92, .12, .8));
  let y1 = 2.36 + @more(H, 57.0) * .2;
  let hole = @rect(across, high, x0, x1, y0, y1, side, soft) * some;
  let rim = @rect(across, high, x0 - .028, x1 + .028, y0 - .09, y1 + .07, side, soft) * some * (1.0 - hole);
  let k = (across - x0) / (x1 - x0);
  let painted = @wash(base, H, up);
  let paint = mix(painted, block, far * .85);
  var q = @bricks(paint, H, high, tall, along, soft, o.patch_ * (1.0 - far * .8), by);
  let wept = @box(across, x0 + .04, x1 - .04, side + .03) * @soft(0.0, 1.1, high) * step(high, y0 - .08) * some;
  q *= (1.0 - wept * .34) * (1.0 - @course(high, tall, soft) * (far * .24 + .26));
  let inHouse = fract((f32(no) + floor(f32(own) * 1.7) + across) / 4.0) * 4.0;
  q = mix(q, vec3f(.1, .09, .085), max(@box(inHouse, -1.0, .035, side), @box(inHouse, 2.02, 2.05, side) * step(.5, @more(H, 41.0))) * .75);
  q = mix(q, mix(vec3f(.3, .29, .27), paint * 1.25, @more(H, 29.0)), rim);
  // the glass: dark, with the light of the sky in its upper part; frames, bars, or an old blind
  let pane = mix(vec3f(.022, .028, .036), vec3f(.1, .125, .15), @soft(y0, y1, high) * @more(C, 97.0));
  let bar = max(max(@box(k, .32, .35, side), @box(k, .65, .68, side)) * wide, max(@box(k, .485, .515, side), @box(high, 1.86, 1.92, soft)) * max(shut, balcony));
  let grid = max(@lines(k * 7.0, .2, side * 7.0 / (x1 - x0)), @lines(high / .5, .1, soft / .5)) * barred;
  let blind = step(.64, @more(C, 211.0)) * step(mix(y0, y1, @more(C, 311.0) * .7 + .1), high);
  let reveal = max(@box(high, y1 - .16, y1 + .1, soft), @box(k, -.1, .06, side));
  q = mix(q, mix(mix(pane, (@gay(@more(C, 401.0)) * .55 + .12) * (1.0 - @lines(high / .07, .34, soft / .07) * by * .45), blind * here), vec3f(.16, .14, .12), max(bar, grid * .8)) * (1.0 - reveal * .6), hole);
  // shutters to both sides of it
  let wing = max(@box(across, x0 - .17, x0 - .02, side), @box(across, x1 + .02, x1 + .17, side)) * @box(high, y0 - .03, y1 + .03, soft) * shut * some;
  let gay = @gay(@more(H, 61.0));
  q = mix(q, gay * ((up * .5 + .5) * (1.0 - @lines(high / .11, .3, soft / .11) * .4) * (1.0 - o.stain * .3)), wing * (1.0 - far * .8));
  // a balcony: its slab, a rail of bars or a painted parapet, and what hangs over it to dry
  let on = balcony * some;
  let solid = step(.45, @more(H, 83.0));
  let rail = @rect(across, high, .06, .94, .14, 1.06, side, soft) * on;
  let slab = @rect(across, high, .06, .94, -.02, .16, side, soft) * on;
  let bars = max(max(@lines(across * 26.0, .24, side * 26.0), @box(high, .98, 1.06, soft)), solid);
  let over = @rect(across, high, .06, .94, 1.06, 2.75, side, soft) * on;
  q *= 1.0 - over * (1.0 - hole) * .38;
  q = mix(q, mix(vec3f(.07, .075, .075), mix(paint * 1.2, gay, step(.5, @more(H, 89.0))) * (1.0 - o.stain * .35), solid), rail * bars * (1.0 - far * .6));
  q = mix(q, vec3f(.33, .32, .3), slab);
  let what = fract(C * 77.0 + floor(across * 6.0) * .37);
  let hung = @rect(fract(across * 6.0), high, .1, .9, 1.02 - what * .6, 1.12, side * 6.0, soft) * step(.45, fract(what * 13.0)) * step(.5, @more(C, 173.0)) * step(.06, across) * step(across, .94) * on;
  q = mix(q, @gay(fract(what * 29.0)) * 1.15 + .08, hung * here);
  // a cooler under one window of four, and a tin hood over some
  let cools = step(.74, @more(C, 229.0)) * (barred + wide) * some;
  let cooler = @rect(across, high, .52, .8, .3, .76, side, soft) * cools;
  q *= 1.0 - @rect(across, high, .6, .64, -1.0, .3, side + .01, soft) * cools * .4;
  q = mix(q, vec3f(.46, .46, .43) * ((1.0 - @lines(high / .09, .4, soft / .09) * @box(across, .54, .68, side) * .6) * (1.0 - o.stain * .4)), cooler);
  let hood = @rect(across, high, x0 - .06, x1 + .06, y1 + .06, y1 + .24, side, soft) * step(.62, @more(H, 101.0)) * (1.0 - balcony) * some;
  q = mix(q, mix(vec3f(.3, .33, .32), gay * .8, step(.5, @more(H, 103.0))) * (1.0 - @lines(across * 18.0, .3, side * 18.0) * .3), hood * (1.0 - far * .8));
  // whose light is on: a flat is two windows wide
  let flat_ = @pcg((no >> 1u) + storey * 29 + own * 53 + 7);
  let l91 = @more(flat_, 91.0);
  let hue = select(select(select(vec3f(.5, 1.0, .74), vec3f(1.0, .24, .12), l91 < .9), vec3f(.62, .86, 1.0), l91 < .8), mix(vec3f(1.0, .48, .17), vec3f(1.0, .72, .4), @more(flat_, 37.0)), l91 < .62);
  let half = step(@more(flat_, 17.0) * 1.6, k);
  let dyed = step(.7, @more(flat_, 43.0));
  let shade = mix(vec3f(1.0), @gay(@more(flat_, 59.0)) * 1.6 + .25, dyed);
  // (close by a curtain hangs in folds, not two alike, and is darker at its hem)
  let fold = (cos(k * (@more(flat_, 67.0) * 16.0 + 30.0) + cos(k * 9.0 + @more(flat_, 71.0) * 6.0) * 1.6) * .31 + .69) * (@soft(y0 - .1, y0 + .45, high) * .4 + .6);
  let drawn = (1.0 - half * .7) * mix(1.0, fold, max(dyed, half) * by);
  let bright = @more(flat_, 23.0);
  let shine = hue * shade * (drawn * mix(.45, 1.3, @soft(y0, y1, high)) * (bright * bright * 1.9 + .35) * hole * (1.0 - max(bar, grid * .8)) * step(.67 - up * .03, flat_) * (1.0 - rail * bars) * (1.0 - hung));
  return @Painted(min(q, vec3f(.9)), shine, hole, flat_);
}
/** What fifty years of rain have left. On a wall that is only painted ('near' 1) one sees more of it close by: grit, pores, and paint and lime that come off in flakes with an edge. 'pores': how much of its light they leave */
fn @aged(m: MaterialRow, on: vec2f, g: f32, near: f32, dist: f32, pores: ptr<function, f32>) -> @Old {
  let q = vec2f(on.x * .81 - on.y * .59, on.x * .59 + on.y * .81);
  let one = ws_once(m, $noise, 0u);   // (looked up once: finding the picture costs more than reading it)
  let big = @noise(one, q * .021, g * .021);
  let fine = @noise(one, q * 1.9 + vec2f(.17, .71), g * 1.9);
  let close = near * (1.0 - @soft(6.0, 45.0, dist));
  let by = near * (1.0 - @soft(4.0, 18.0, dist));
  var o: @Old;
  o.by = by;
  o.mid = @noise(one, q * .13 + vec2f(.31, .17), g * .13);
  o.grit = @noise(one, q * .37 + vec2f(.53, .29), g * .37);
  o.stain = @soft(.4, .68, big.r * .6 + o.mid.r * .4 + ((o.grit.g - .5) * close + (fine.r - .5) * by) * .2);
  o.patch_ = @soft(.5 + close * .045, .6 - close * .045, big.g * .7 + o.mid.g * .3 + ((o.grit.r - .5) * close + (fine.r - .5) * by * .8) * .16);
  o.runs = @soft(.5, .85, @noise(one, vec2f(on.x * .053 + o.mid.g * .012, on.y * .011), g * .053).b) * @soft(.42, .62, mix(big.g, o.mid.r, .45));
  *pores = mix(1.0, o.grit.a * .34 + .8, max(close, 1.0 - near)) * mix(1.0, fine.a * .3 + fine.r * .36 + .68, by);
  return o;
}
fn surface_home(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let n = p.nrm;
  let side = abs(n.x) > abs(n.z);
  let along = select(p.pos.x, p.pos.z, side);
  let y = p.pos.y + 250.0;
  // (32 more: a wall that the room never builds, painted from near by too. The number between is how high it is)
  let painted = step(95.5, p.extra.x);
  let kind = p.extra.x - painted * 32.0;
  var pores = 1.0;
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let o = @aged(m, vec2f(along, y), g, painted, p.dist, &pores);
  let own = floor(p.extra.w + .5);
  let back = kind > 79.5;
  let tall = select(3.0, 3.2, back);
  let up = y / tall - select((kind - 64.0) / 12.0, 0.0, back);
  let storey = i32(floor(up));
  let high = fract(up) * tall;
  let no = i32(p.extra.y);
  let across = fract(p.extra.y);
  let dot_ = abs(p.ddx_pos) + abs(p.ddy_pos);
  let soft = max(dot_.y, .02);
  let away = max(@soft(${f(PAINTED[0])}, ${f(PAINTED[1])}, ${within('p.dist')}), painted);
  let H = @house(no, storey, i32(own));
  var c = vec3f(0.0);
  var wall = c;
  var shine = c;
  var bent = n;
  if (away < 1.0) {
    let base = @wash(p.col.rgb, H, @soft(70.0, 300.0, y));
    let dull = dot(base, vec3f(.135, .2475, .0675)) + .1;
    wall = base * .1782 + dull * vec3f(.448074, .476982, .52998);
    c = @rained(@bricks(wall, H, high, tall, along, soft, o.patch_ * @soft(18.0, 34.0, p.dist), .35) * (1.0 - @course(high, tall, soft) * .26), o, pores);
  }
  if (away > 0.0) {
    let q = @front(p, p.col.rgb, n, no, across, storey, high, tall, i32(own), along, max(select(dot_.x, dot_.z, side) / 2.9, .004), soft, o, o.by, 0.0, vec3f(0.0));
    c = mix(c, @rained(q.colour, o, select(1.0, pores, painted > 0.0)), away);
    if (painted > 0.0) { c = @fields(c, p, m, vec2f(along, y), own, p.extra.z, p.col.a * 63.75, o.stain, o.patch_); }
    shine = q.shine * (away * ${f(HOUR.lit)} * mix(1.0, 3.5, @soft(55.0, 160.0, p.dist)));
    // Past this shader a point keeps the mean of all walls in its own light, which is smooth, and far_home lays the houses and their windows out in it.
    let gone = @soft(225.0, 245.0, p.dist);
    c = mix(c, ${WALLS}, gone);
    shine = mix(shine, ${lampsAt('p.pos')}, gone);
  }
  // The plaster itself, scanned, in the house's colour: on a house's back wall too, and as far as the room has its real fronts (45 m). What is only painted has it right before it
  let near = 1.0 - @soft(32.0, 45.0, p.dist + painted * 18.0);
  if (near > 0.0) {
    let all = array<f32, ${PLASTERS.length}>(${PLASTERS.map(f).join(', ')});
    let k = select(min(5, i32(@pcg(i32(round(H * 1000000.0))) * 6.0)), 6 + i32(@odd(vec2f(own, 3.0)) * 3.0), painted > 0.0) * 6;
    let t = @along(n);
    let on = vec2f(dot(p.pos, t), y);   // (along the wall itself: many a house stands askew)
    let size = vec2f(${f(ATLAS.size / W)}, ${f(ATLAS.size / H)});
    let scale = size / all[k + 2];
    let at = vec2f(all[k], all[k + 1]) + fract(on / all[k + 2] + @odd(vec2f(own, 11.0)) * painted) * size;
    let dx = vec2f(dot(p.ddx_pos, t), p.ddx_pos.y) * scale;
    let dy = vec2f(dot(p.ddy_pos, t), p.ddy_pos.y) * scale;
    let relief = ws_tex(m, $slope, at, dx, dy).rgb;
    let slope = (relief.rg * 2.0 - 1.0) * near;
    let skin = ws_tex(m, $colour, at, dx, dy).rgb / vec3f(all[k + 3], all[k + 4], all[k + 5]);
    let grain = mix(vec3f(dot(skin, vec3f(.3, .55, .15))), skin, .8 - painted * .45);
    if (painted > 0.0) {
      let dirt = (1.0 - relief.b) * (o.stain * .315 + .225);
      c = mix(c, min(c * (grain * .6 + .4) * (1.0 - dirt * vec3f(.6, .64, .69)) * (1.18 - o.runs * .215), vec3f(.9)), near);
    } else {
      // (its dirt, number for number the room's scans/material.ts for a front, make.ts 'coat': runs from under each floor, long faint ones down the whole height, soot along the foot, and most of it in the hollows)
      let one = ws_once(m, $noise, 0u);
      let thin = @noise(one, on * vec2f(.31, .017), g * .31).b;
      let long = @noise(one, on * vec2f(.083, .0037), g * .083).b;
      let streak = ws_wide(ws_once(m, $streaks, 0u), vec2f(on.x * .31 + o.mid.g * .05, clamp(1.0 - (tall - high) / mix(1.1, 3.6, o.mid.r), .002, .998)), g * .31).r;
      var soot = streak * 1.15 + exp(high * -3.2) * (o.grit.g * 1.3 + .15) + @soft(.72, 1.25, (long + o.mid.r) * .6 + thin * .4) * .55;
      var boards = 1.0;
      if (k == 12) {
        // (cast concrete shows the boards it was cast in from across the street: PIECES there)
        let size = vec2f(1.8, 1.2);
        let laid = on / size;
        let q = abs(fract(laid) - .5) * size;
        let line = max(p.dist * .0011, .012);
        let ends = smoothstep(vec2f(line), vec2f(line * 2.3), vec2f(min(.9 - q.x, .6 - q.y), length(q - vec2f(.486, .3))));
        boards = mix(1.0, (@odd(floor(laid)) * .62 + .72) * min(mix(.7 - o.grit.g * .5, 1.0, ends.x), ends.y * .75 + .25), @soft(3.0, 14.0, p.dist));
        soot += exp((fract(laid.y) - 1.0) * 3.12) * @soft(.35, .75, thin) * .75;
      }
      c = mix(c, mix(min(wall * grain * vec3f(.95, 1.0, 1.06) * (dot(o.mid.rg, vec2f(.3, .5)) + .6), vec3f(.9)), vec3f(.05, .034, .02), min(soot * (1.35 - relief.b * .7), 1.0) * .69) * boards, near);
    }
    bent = normalize(n + t * slope.x + vec3f(0.0, slope.y, 0.0));
  }
  // (what end and comes would do, put together once)
  return Surface(c * @dayed(@falls(@air(m, p.pos, n, ${f(CELLS.off)}), bent, p.sun * @sun(m, p.pos, n, p.dist)), p.pos, n) + shine, @comes(p, m), n, .9, vec3f(0.0), 0.0, 1.0);
}
fn far_home(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  let n = p.nrm;
  let side = abs(n.x) > abs(n.z);
  let along = select(p.pos.x, p.pos.z, side);
  let y = p.pos.y + 250.0;
  let wide = select(abs(p.ddx_pos.x) + abs(p.ddy_pos.x), abs(p.ddx_pos.z) + abs(p.ddy_pos.z), side);
  let soft = max(abs(p.ddx_pos.y) + abs(p.ddy_pos.y), .02);
  // A far shape knows no windows of its own: they stand in one grid over the whole city, and each piece of 26 m has its own dice.
  let plot = (p.pos.xz - n.xz * .7) / 26.0;
  let lot = floor(plot + cos(plot * 2.3) * .16);
  let own = i32(@pcg(i32(lot.x) * 57 + i32(lot.y) + select(23700, 30100, side)) * 200.0);
  var o: @Old;
  o.stain = @soft(.4, .68, @noise(ws_once(m, $noise, 0u), vec2f(along + y, along - y) * .015, wide * .021).r);
  o.patch_ = .15;
  let across_ = max(wide / 2.9, .004);
  let far = @soft(.07, .17, across_);
  // the ground of the house that stands on this piece, and the gap between it and the next
  let B = @pcg(i32(lot.x) * 131 + i32(lot.y) + 58000);
  let ground = fract((lot.x + lot.y * 2.0 + 801.0) / 4.0) + .01;
  let front = (fract(along / 26.0 + cos(along * .08846) * .16) - .5) * 26.0;
  let blur = max(wide, .02) * .5;
  let gap = @soft(12.2 - blur, 12.2 + blur, abs(front)) * far;
  let base = ${v3(DYE)};
  let block = ${tone('grounds', 'ground')} * ((@more(B, 31.0) * .7 + .65) * (min(dot(base, vec3f(.3, .55, .15)), .5) * .9 + .72));
  let up = y / 3.0;
  let pane = along / 2.9;
  let high = fract(up) * 3.0;
  let q = @front(p, base, n, i32(floor(pane)), fract(pane), i32(floor(up)), high, 3.0, own, along, across_, soft, o, 0.0, far, block);
  // from afar the lamps burn in groups; the windows of a stairwell stand one over the other, and down the edge of one house in four hangs a long sign
  let group = @pcg(i32(floor(along / 11.0)) * 7 + i32(floor(y / 9.0)) * 983 + i32(floor(B * 97.0)) + 6500);
  let well = (@more(B, 13.0) - .5) * 13.0;
  let climbs = @rect(front, high, well - .9, well + .9, .5, 2.3, blur, soft) * step(.5, @more(B, 71.0)) * step(.3, @pcg(i32(floor(y / 38.0 + @more(B, 5.0))) + i32(floor(B * 977.0)) * 41 + 60));
  let down = fract(y / 74.0 + @more(B, 83.0)) * 74.0;
  let foot = @more(B, 47.0) * 13.0 + 23.0;
  let sign = @rect(front, down, 10.1, 11.7, 8.0, foot, blur, soft) * step(.74, @more(B, 29.0));
  let homes = select(vec3f(.7, .86, 1.0), vec3f(1.0, .58, .27), fract(group * 23.0) < .78) * (step(.52, group) * step(.3, fract(q.flat_ * 131.0)) * q.hole * (fract(group * 57.0) * .5 + .5) * .85);
  let lamps = mix(mix(homes, mix(vec3f(1.0, .66, .36), vec3f(.72, 1.0, .82), step(.6, @more(B, 19.0))) * .62, climbs), ${tone('tubes', '@more(B, 67.0)')} * ((@box(fract(down / 1.7), .14, .86, soft / 1.7) * .75 + .25) * .8), sign);
  let light = @dayed(@falls(@air(m, p.pos, n, ${f(CELLS.off)}), n, @sun(m, p.pos, n, 200.0)), p.pos, n);
  let seen = min(mix(q.colour, q.colour * .09, gap), vec3f(.9)) * (.95 - o.stain * .3) * light + mix(q.shine, lamps * (1.0 - gap), far) * ${f(HOUR.lit * 3.5)};
  return Far(vec3f(0.0), seen / (${WALLS} * light + ${lampsAt('p.pos')}), 0.0);
}`,
});
