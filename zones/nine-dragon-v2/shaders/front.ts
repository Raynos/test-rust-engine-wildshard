// The fronts of the plain city's houses from some 20 m on, as the room draws them (its src/look/parts/middle.ts and room-behind.ts; the mesh is src/flats.ts): shades on the wall and the light round a lit
// window, what stands out of the wall as plain boxes, and glass with a reckoned room behind it.
import { CELLS, f, shader } from './common.ts';
import { SUN_AT } from './sun.ts';
import { PAINTED, within } from './home.ts';
import { FURNISHED, LAMPS, ROOM_WALLS, SHELVES, SIGN_LIGHT, TINTS } from '../src/behind.ts';
import { WALL } from './wall.ts';

/** what a corner's kind says (the room: src/fronts/middle.ts) */
export const IS = { wall: 0, glass: 1, part: 2, bars: 3, stripes: 4, ribs: 5, glows: 6, top: 7 } as const;
/** m from the eye: what stands out of a wall comes out of it here. Nearer than that a copy of the real thing is there (src/fronts.ts) */
export const COMES = [40, 56] as const;
/** m: a lit shop's sign stands as a bar in its trade's colour from here on, before the board with its words, as in the room, which changes its forms at some 20 m; and how far before it */
const SIGNS = [16, 26] as const, BEFORE = .04;
/** m: while a copy of the real thing may stand there too (src/fronts.ts, `LEAVES`, and some metres for the width of a bay), all of this lies so far behind its own place, along its normals. Many faces of both lie in one plane, and which
 *  of them one saw was chance. It is one step of the corners, and not two: with 8 mm the slats of a closed shutter, which lie 7 to 8 mm deeper, came into the plane instead (609 m2 in a quarter of the city) */
const BEHIND = 1 / 256, BOTH = [62, 70] as const;
const extra = ['aWhat', 'aWide', 'aHigh', 'aOut'] as const;
/** What a corner of these meshes says, in four whole numbers of 12 bits, stored 2,048 lower: the cook keeps a shader's values as 16-bit floats, and those hold whole numbers only up to 2,048. In numbers of 16 bits half of the panes
 *  lost their kind and were drawn as walls. The lowest bits first:
 *  - x: the kind (3 bits), then for glass its room (5), its curtain (3) and the seed's bit 15; for a wall what it is (`as`, 9); for the rest the direction's upper 3 bits and which sign it is from near (4)
 *  - y: the width in fortieths of a metre (8), then for glass its lamp (3) and the seed's bit 14, else the lower half of `more`
 *  - z: the height (8), then for glass bits 10 to 13 of the seed, else the upper half of `more`
 *  - w: for glass its depth less 1 cm (2), then bits 0 to 9 of the seed; for a wall its depth (4) and direction (8); for the rest the depth (7) and the direction's lower 5 bits. So width, height and depth
 *    stand in the lowest bits everywhere, and a finished file leaves them out where they follow from the corners (`LAWS`)
 *  Glass looks the way it hangs, so its direction is its normal. `w` is one number for all corners of a pane; elsewhere the depth differs from corner to corner, so only the vertex shader may read it. */
export interface Says { kind: number; /** fortieths of a metre */ wide: number; high: number; /** cm before the wall */ depth: number; /** the wall's direction in 256ths of a turn; none for glass */ yaw?: number; as?: number; which?: number; more?: number; room?: number; curtain?: number; lamp?: number; seed?: number }
const SMALLER = 2048;
/** What a metre adds to `wide`, `high` and `depth` */
export const LAWS = [40, 40, 100] as const;
export function packed(s: Says): [number, number, number, number] {
  const put = (...parts: (readonly [value: number | undefined, bits: number])[]): number => {
    let v = 0, at = 0; for (const [value = 0, bits] of parts) { if (!Number.isInteger(value) || value < 0 || value >= 2 ** bits) throw new Error(`a front says ${JSON.stringify(s)}: ${value} doesn't fit in ${bits} bits`); v += value * 2 ** at; at += bits; }
    if (at > 12) throw new Error(`a front's number has ${at} bits`); return v - SMALLER;
  };
  if (s.kind === IS.glass) { const seed = s.seed ?? 0, bits = (from: number, n: number): number => Math.floor(seed / 2 ** from) % 2 ** n; return [put([s.kind, 3], [s.room, 5], [s.curtain, 3], [bits(15, 1), 1]), put([s.wide, 8], [s.lamp, 3], [bits(14, 1), 1]), put([s.high, 8], [bits(10, 4), 4]), put([s.depth - 1, 2], [bits(0, 10), 10])]; }
  const more = s.more ?? 0, yaw = s.yaw ?? 0, wide = put([s.wide, 8], [more % 16, 4]), high = put([s.high, 8], [Math.floor(more / 16), 4]);
  return s.kind === IS.wall ? [put([s.kind, 3], [s.as, 9]), wide, high, put([s.depth, 4], [yaw, 8])] : [put([s.kind, 3], [Math.floor(yaw / 32), 3], [s.which, 4]), wide, high, put([s.depth, 7], [yaw % 32, 5])];
}
/** The other way round, for the test that reads it back out of a cooked file */
export function unpacked(v: readonly number[]): Says {
  const [x, y, z, w] = v.map((n) => Math.round(n) + SMALLER) as [number, number, number, number], a = x >> 3, base = { kind: x & 7, wide: y & 255, high: z & 255 };
  if (base.kind === IS.glass) return { ...base, depth: (w & 3) + 1, room: a & 31, curtain: a >> 5 & 7, lamp: y >> 8 & 7, seed: w >> 2 | (z >> 8) << 10 | (y >> 11) << 14 | (a >> 8) << 15 };
  const more = y >> 8 | z >> 8 << 4;
  return base.kind === IS.wall ? { ...base, depth: w & 15, yaw: w >> 4, as: a, more } : { ...base, depth: w & 127, yaw: w >> 7 | (a & 7) << 5, which: a >> 3, more };
}
const vec = (c: readonly number[]): string => `vec${c.length}f(${c.map(f).join(', ')})`;
const table = (all: readonly (readonly number[])[]): string => `array<vec${all[0]!.length}f, ${all.length}>(${all.map(vec).join(', ')})`;
const flat = (all: readonly (readonly number[])[]): string => `array<f32, ${all.flat().length}>(${all.flat().map(f).join(', ')})`;
/** Things sink into their wall where another form takes over: near by, where the real thing is, and far off, where the wall is painted. So nothing comes or goes at once. `leave`: where it goes, far off */
const MOVE = /* wgsl */ `
fn move_@(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let said = vec4u(v.extra + ${f(SMALLER + .5)});
  let w = said.w;
  let kind = said.x & 7u;
  let wall = kind == ${IS.wall}u;
  let glass = kind == ${IS.glass}u;
  let out = f32(select(select(w & 127u, w & 15u, wall), (w & 3u) + 1u, glass)) * .01;
  let a = f32(select((w >> 7u) | ((said.x & 56u) << 2u), w >> 4u, wall)) * ${f(Math.PI / 128)};
  let d = length(v.pos - v.eye);
  let sign = kind == ${IS.glows}u;
  let near = select(1.0 - smoothstep(select(${f(COMES[0])}, ${f(SIGNS[0])}, sign), select(${f(COMES[1])}, ${f(SIGNS[1])}, sign), d), 0.0, glass);
  let far = smoothstep($from, $to, ${within('d')});
  return -select(vec3f(sin(a), 0.0, cos(a)), v.nrm, glass) * (min(out + .06, 1.9) * max(near, far) - select(0.0, ${f(BEFORE)}, sign)) - v.nrm * (${f(BEHIND)} * (1.0 - smoothstep(${f(BOTH[0])}, ${f(BOTH[1])}, d)));
}`;
const ROOM = /* wgsl */ `
fn @seen(start: vec3f, dir: vec3f, lo: vec3f, hi: vec3f, which: i32, seed: f32, wide: f32, home: f32) -> vec3f {
  let near = 1.0 - @soft(.018, .07, wide);
  let S = i32(seed * 9173.0);
  let size = hi - lo;
  let shop = step(7.5, f32(which));
  let way = select(dir, vec3f(1e-4), abs(dir) < vec3f(1e-4));
  let inv = 1.0 / way;
  let ends = (select(lo, hi, way >= vec3f(0.0)) - start) * inv;
  let t = min(ends.x, min(ends.y, ends.z));
  let q = start + way * t;
  let up = q.y - lo.y;
  let back = ends.z <= min(ends.x, ends.y);
  let level = !back && ends.y <= min(ends.x, ends.z);
  let sx = select(1.0, -1.0, way.x >= 0.0);
  let sy = select(1.0, -1.0, way.y >= 0.0);
  var n = select(select(vec3f(sx, 0.0, 0.0), vec3f(0.0, sy, 0.0), level), vec3f(0.0, 0.0, -1.0), back);
  let washes = ${table(ROOM_WALLS)};
  let tints = ${flat(TINTS)};
  let wash = washes[min(${ROOM_WALLS.length - 1}, i32(@pcg(S + 37) * ${f(ROOM_WALLS.length)}))] * (@pcg(S + 74) * .5 + .75);
  let low = mix(wash, vec3f(.13, .2, .17), step(.5, @pcg(S + 111)) * .75);
  let lining = 1.0 - @soft(0.0, .02, abs(up - 1.05) - .02);
  let walls = mix(select(wash, low, up <= 1.05), vec3f(.1, .06, .04), lining * near);
  var c = walls;
  if (back) {
    // on the back wall of a home a door, or a picture; in a shop and a workroom shelves with goods, three or four of a kind side by side
    let x = q.x - lo.x;
    let doorAt = (@pcg(S + 148) * .6 + .2) * size.x;
    let door = abs(x - doorAt) <= .42 && up <= 2.02 && @pcg(S + 185) >= .45;
    let frame = abs(x - (size.x - doorAt)) <= @pcg(S + 222) * .2 + .16 && abs(up - 1.6) <= @pcg(S + 259) * .15 + .2;
    c = select(select(walls, washes[min(${ROOM_WALLS.length - 1}, i32(@pcg(S + 296) * ${f(ROOM_WALLS.length)}))] * 1.25, frame), vec3f(.1, .055, .03), door);
    if (((${SHELVES}u >> u32(which)) & 1u) == 1u && up >= .25 && up <= 2.25) {
      let row = (up - .25) / .4;
      let shelf = floor(row);
      let ware = x / .17 + @pcg(i32(shelf) + 100 + i32(seed * 911.0)) * 3.0;
      let one = @pcg(i32(floor(ware / 3.4)) + i32(shelf) * 57 + i32(seed * 7331.0) + 1000);
      let rise = fract(row) - .08;
      let mid = abs(fract(ware) - .5);
      let thing = rise >= 0.0 && rise <= one * .4 + .36 - mid * mid * mid * 1.6 && mid <= one * .12 + .32 && one >= .12;
      let k = min(${TINTS.length - 1}, i32(fract(one * 77.0) * ${f(TINTS.length - 2)})) * 3;
      let goods = select(vec3f(.1, .068, .042) * ((1.0 - @soft(.2, .9, rise)) * .7 + .45), vec3f(tints[k], tints[k + 1], tints[k + 2]) * (1.15 - mid * 1.1), thing);
      c = mix(vec3f(.15, .11, .075), select(goods, vec3f(.2, .12, .06), rise <= 0.0), near);
    }
  } else if (level) {
    let tile = floor(q.x / .3) + floor(q.z / .3);
    c = select(select(vec3f(.2, .16, .11), mix(vec3f(.12, .15, .14), vec3f(.38, .35, .28), mix(.5, tile - 2.0 * floor(tile * .5), near)), @pcg(S + 333) >= .4), vec3f(.36, .33, .27), way.y >= 0.0);
  }
  // the furniture, half of the time the other way round
  let turned = @pcg(S + 370) >= .5 && shop < .5;
  let long = select(1.0, size.x / 2.6, size.x >= 2.6);
  let things = ${flat(FURNISHED.at.map((at, i) => [...at, ...FURNISHED.size[i]!]))};
  var best = t;
  var glow = 0.0;
  for (var i = 0; i < 4; i++) {
    let k = (which * 4 + i) * 8;
    let at = vec4f(things[k], things[k + 1], things[k + 2], things[k + 3]);
    let its = vec4f(things[k + 4], things[k + 5], things[k + 6], things[k + 7]);
    let half = vec3f(at.w * long, its.x, its.y) * .5;
    let mid = lo + vec3f(clamp(select(at.x, 1.0 - at.x, turned) * size.x, half.x, max(half.x, size.x - half.x)), at.y + half.y, clamp(at.z * size.z, half.z + .05, size.z - half.z));
    let a = (mid - half - start) * inv;
    let b = (mid + half - start) * inv;
    let first = min(a, b);
    let last = max(a, b);
    let tn = max(first.x, max(first.y, first.z));
    if (tn < 0.0 || tn > best || tn > min(last.x, min(last.y, last.z))) { continue; }
    let flank = first.x >= max(first.y, first.z);
    let top = !flank && first.y >= max(first.x, first.z);
    let hit = start + way * tn;
    let edge = select(0.0, .45, !top && mid.y + half.y - hit.y <= .035);
    let joint = select(0.0, .6, !top && !flank && fract(hit.x / .45) <= .035 && half.y >= .3);
    best = tn;
    n = select(select(vec3f(0.0, 0.0, -1.0), vec3f(0.0, sy, 0.0), top), vec3f(sx, 0.0, 0.0), flank);
    glow = its.w;
    let k3 = i32(its.z) * 3;
    c = vec3f(tints[k3], tints[k3 + 1], tints[k3 + 2]) * ((@pcg(S + 37 * (20 + i)) * .5 + .75) * (1.0 + edge) * (1.0 - joint * near));
  }
  // the lamp and its light: a bulb in most rooms, a tube in one of four; and what stands in a corner is darker
  let p = start + way * best;
  let lamp = vec3f(lo.x + size.x * (@pcg(S + 407) * .4 + .3), hi.y - .32, size.z * (@pcg(S + 444) * .3 + .35));
  let to = lamp - p;
  let falls = max(dot(n, normalize(to)), 0.0) * .75 + .25;
  let inner = min(min(p.x - lo.x, hi.x - p.x), min(p.y - lo.y, size.z - p.z));
  var seen = c * (2.1 / (dot(to, to) + .75) * falls * (@soft(-.1, .45, inner) * .45 + .55) + .05 + glow * 1.6);
  // whoever is at home, dark before the lit wall
  let tp = size.z * (@pcg(S + 481) * .35 + .35) / max(way.z, .05);
  let body = start + way * tp;
  let fx = abs(body.x - lo.x - size.x * (@pcg(S + 518) * .5 + .25));
  let fy = body.y - lo.y + step(.6, @pcg(S + 555)) * .42;
  let head = vec2f(fx / .095, (fy - 1.56) / .125);
  let man = home > .5 && tp <= best && (dot(head, head) <= 1.0 || (fx <= mix(.16, .225, @soft(.85, 1.3, fy)) * (1.0 - @soft(1.34, 1.46, fy))));
  seen = select(seen, select(vec3f(.07, .055, .05), wash * .22, @pcg(S + 592) >= .5 && fy <= 1.4), man);
  let tl = lamp.z / max(way.z, .05);
  let l = start + way * tl - lamp;
  let bulb = select(dot(l.xy, l.xy) <= .0045, abs(l.x) <= .55 && abs(l.y) <= .022, @pcg(S + 629) >= .75) && tl <= best && !man;
  return select(seen, vec3f(2.6), bulb);
}`;

export const front = shader({
  name: 'front', uses: ['air', 'falls', 'end'], textures: ['suns', 'noise'], extra: [...extra], params: { from: PAINTED[0], to: PAINTED[1] }, maxOffset: 1.91, ends: 'own look',
  code: WALL + MOVE.replace('move_@', 'move_front') + ROOM + /* wgsl */ `${SUN_AT}
struct @Seen { colour: vec3f, glow: vec3f }
fn @glass(p: PixelIn, W: f32, H: f32, which: i32, someone: f32, hue: i32, drawn: f32, seed: f32, lit: f32) -> @Seen {
  let u = p.uv.x;
  let v = p.uv.y;
  let gx = u * W;
  let gy = v * H;
  let shop = step(7.5, f32(which));
  let wd = max((abs(p.ddx_uv.x) + abs(p.ddy_uv.x)) * W, .004);
  let hd = max((abs(p.ddx_uv.y) + abs(p.ddy_uv.y)) * H, .004);
  let parts = max(floor(W / .8 + .5), 1.0);
  // (right before it the real frame is there)
  let frame = max(max(1.0 - @soft(.045, .045 + wd, abs(fract(u * parts + .5) - .5) * W / parts), 1.0 - @soft(.05, .05 + hd, min(gy, H - gy))), (1.0 - @soft(.025, .025 + hd, abs(gy - H * .7))) * (1.0 - shop)) * smoothstep(${f(COMES[0])}, ${f(COMES[1])}, p.dist);
  let lamps = ${flat(LAMPS)};
  let l = clamp(hue, 0, ${LAMPS.length - 1}) * 3;
  let ware = step(.42, @pcg(i32(floor(gx / .34)) + i32(floor(gy / .38)) * 31 + i32(seed * 9173.0)));
  let goods = mix(ware * .72 + .28, .7, @soft(.12, .3, max(wd, hd)));
  let glowing = mix(1.15, .5, v) * mix(.8, 1.1, fract(seed * 29.0)) * mix(1.0, goods * 1.15, shop);
  var inside = vec3f(glowing);
  if (lit > .01 && p.dist < 62.0) {
    let n = p.nrm;
    let eye = -p.view;
    let dir = vec3f(dot(eye, normalize(vec3f(n.z + 1e-5, 0.0, -n.x))), eye.y, max(-dot(eye, n), .03));
    let spare = mix(.5, .12, shop);
    let seen = @seen(vec3f(gx, gy, 0.0), dir, vec3f(-spare, mix(-.75, -.05, shop), 0.0), vec3f(W + spare, H + mix(.45, .25, shop), mix(seed * 1.2 + 2.2, 2.6, shop)), which, seed, max(wd, hd), someone);
    inside = mix(min(max(seen * 5.0, vec3f(glowing * .45)), vec3f(1.6)), vec3f(glowing), @soft(48.0, 62.0, p.dist));
  }
  let veil = step(u, drawn * .8) * step(.25, drawn) * (1.0 - shop);
  let cloth = mix(vec3f(.55, .36, .18), mix(vec3f(.45, .14, .09), vec3f(.25, .36, .32), step(.5, fract(seed * 17.0))), step(.4, fract(seed * 31.0)));
  let shade = (1.0 - @soft(H - .22, H, gy)) * .55 + .45;
  let pane = mix(mix(vec3f(.02, .025, .032), vec3f(.07, .09, .11), v * fract(seed * 7.0)), cloth * .35, veil) * shade;
  let wood = mix(vec3f(.05, .055, .05), vec3f(.16, .15, .13), step(.5, fract(seed * 53.0)));
  // (nobody looks into a home that is only reckoned: from some 13 m on a net curtain takes over, whole at 9)
  let net = (1.0 - smoothstep(9.0, 13.0, p.dist)) * (1.0 - shop) * (1.0 - veil) * .82;
  let netted = vec3f(.62, .52, .4) * ((cos(gx * 29.0 + cos(v * 3.0) * 1.1) * .16 + .8) * (1.0 - v * .35));
  return @Seen(mix(pane, wood, frame), mix(mix(inside, netted, net), cloth * (cos(gx * 38.0) * .2 + .7) * .42, veil) * vec3f(lamps[l], lamps[l + 1], lamps[l + 2]) * (lit * 1.8 * (1.0 - frame) * shade));
}
fn surface_front(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let said = vec4u(p.extra + ${f(SMALLER + .5)});
  let kind = said.x & 7u;
  let s0 = f32(said.y & 255u);
  let s1 = f32(said.z & 255u);
  let more = f32((said.y >> 8u) | ((said.z >> 8u) << 4u));
  let last = p.col.a;
  let n = p.nrm;
  let light = @falls(@air(m, p.pos, n, ${f(CELLS.off)}), n, @shade(m, p, n));
  if (kind == ${IS.glass}u) {
    let seed = (said.w >> 2u) | ((said.z >> 8u) << 10u) | ((said.y >> 11u) << 14u) | ((said.x >> 11u) << 15u);
    let seen = @glass(p, s0 / 40.0, s1 / 40.0, i32((said.x >> 3u) & 15u), f32((said.x >> 7u) & 1u), i32((said.y >> 8u) & 7u), f32((said.x >> 8u) & 7u) / 7.0, fract(f32(seed & 255u) * .00392 + f32(seed >> 8u) * .618 + .37), last);
    return @end(seen.colour * light + seen.glow, n);
  }
  let level = abs(n.y) > .6;
  let along = select(p.pos.x, p.pos.z, abs(n.x) > abs(n.z));
  let y = p.pos.y + 250.0;
  let g = max(length(p.ddx_pos), length(p.ddy_pos));
  let o = @old(m, select(vec2f(along, y), p.pos.xz, level), y, level, g);
  let dye = p.col.rgb * p.col.rgb;
  let afar = @soft(18.0, 34.0, p.dist);
  if (kind == ${IS.wall}u) {
    let as_ = f32(said.x >> 3u);
    let back = as_ > 79.5;
    let tall = select(3.0, 3.2, back);
    let up = y / tall - select((as_ - 64.0) / 12.0, 0.0, back);
    let high = fract(up) * tall;
    let soft = max(abs(p.ddx_pos.y) + abs(p.ddy_pos.y), .02);
    let wall = @bricks(dye, @house(i32(s0), i32(floor(up)), i32(s1)), high, tall, along, soft, o.patch_ * afar, .35) * (1.0 - @course(high, tall, soft) * .26);
    let u = max(p.uv.x * (1.0 - p.uv.x) * 4.0, 0.0);
    let v = max(p.uv.y * (1.0 - p.uv.y) * 4.0, 0.0);
    // (warm light round a lit window: strongest beside and below it, gone where the next bay begins)
    let spilt = wall * vec3f(1.0, .46, .15) * (more / 255.0 * pow(u, 1.6) * pow(v, 1.3) * afar * 3.2);
    return @end(@worn(wall, o, 1.0) * last * light + spilt, n);
  }
  if (kind == ${IS.glows}u) {
    let which = f32((said.x >> 6u) & 15u);
    let real = ${flat(SIGN_LIGHT)};
    let k = clamp(i32(which) - 1, 0, ${SIGN_LIGHT.length - 1}) * 3;
    let own = vec3f(real[k], real[k + 1], real[k + 2]) * (step(abs(p.uv.x - .5) * 2.0, more / 255.0) * .96 + .04);
    let sign = mix(select(dye, own, which > .5), dye, afar);
    return @end(sign * .4 * light + sign * (last * 4.0), n);
  }
  let x = p.uv.x * s0 / 40.0;
  let up = p.uv.y * s1 / 40.0;
  let rusty = mix(dye, mix(vec3f(.15, .06, .025), vec3f(.22, .1, .045), o.mid.a), o.patch_ * .28 + o.runs * .2);
  var thing = rusty;
  if (kind == ${IS.ribs}u) { thing = dye * (1.0 - @lines(up / .11, .36, (abs(p.ddx_uv.y) + abs(p.ddy_uv.y)) * s1 / 4.4) * .55); }
  if (kind == ${IS.stripes}u) { thing = mix(dye, vec3f(.5, .47, .4), step(.5, fract(x / .5))); }
  return @end(@worn(thing, o, 1.0) * last * light, n);
}`,
});
/** What one looks through: cages and rails. By itself, for only it leaves dots out. */
export const bars = shader({
  name: 'bars', uses: ['air', 'falls', 'end'], textures: ['suns', 'noise'], extra: [...extra], params: { from: PAINTED[0], to: PAINTED[1] }, maxOffset: 1.91, ends: 'own look',
  code: WALL + MOVE.replace('move_@', 'move_bars') + /* wgsl */ `${SUN_AT}
fn surface_bars(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let W = f32(u32(p.extra.y + ${f(SMALLER + .5)}) & 255u) / 40.0;
  let H = f32(u32(p.extra.z + ${f(SMALLER + .5)}) & 255u) / 40.0;
  let w = (abs(p.ddx_uv) + abs(p.ddy_uv)) * vec2f(W, H);
  let up = p.uv.y * H;
  let bar = max(max(@lines(p.uv.x * W / .13, .2, w.x / .13), @lines(up / .5, .07, w.y / .5)), max(step(H - .05, up), step(up, .04)));
  let n = p.nrm;
  let level = abs(n.y) > .6;
  let y = p.pos.y + 250.0;
  let o = @old(m, select(vec2f(select(p.pos.x, p.pos.z, abs(n.x) > abs(n.z)), y), p.pos.xz, level), y, level, max(length(p.ddx_pos), length(p.ddy_pos)));
  let rusty = mix(p.col.rgb * p.col.rgb, mix(vec3f(.15, .06, .025), vec3f(.22, .1, .045), o.mid.a), o.patch_ * .28 + o.runs * .2);
  let out = @end(@worn(rusty, o, 1.0) * p.col.a * @falls(@air(m, p.pos, n, ${f(CELLS.off)}), n, @shade(m, p, n)), n);
  return Surface(out.color, step(.5, bar), out.nrm, out.rough, out.glow, out.metal, out.lit);
}`,
});
