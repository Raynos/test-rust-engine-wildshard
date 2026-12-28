// What hangs, turns and blows in the city by itself: shades on cords, fans, washing on lines (the room: src/moving/solid.ts).
import { f, shader } from './common.ts';
import { SUN_AT } from './sun.ts';

/** which part of a thing a point is on */
export const PART = { still: 0, swings: 1, turns: 2, blows: 3 } as const;
/** m/s: the wind of an ordinary evening there */
const WIND = 1.5;
export const hung = shader({
  name: 'hung', uses: ['air', 'lit', 'falls', 'through', 'end'], textures: ['suns', 'noise'], params: { part: 0 }, extra: ['aLook', 'aA', 'aB', 'aC'], maxOffset: 1.2,
  code: /* wgsl */ `${SUN_AT}
fn move_hung(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let own = v.seed * 90.0;
  let rel = v.pos - v.origin;
  if ($part == ${f(PART.swings)}) {
    // its cord, aA m long, is held at the thing's origin, and all of it leans as a pendulum of that length does
    let n = sqrt(9.8 / max(v.extra.y, .3));
    let much = ${f(0.022 + Math.min(0.12, WIND * 0.013))};
    let a = sin(v.time * n + own) * much * (.6 + .4 * sin(v.time * .23 + own));
    let b = sin(v.time * n * .93 + own * 2.0) * much * .7;
    let tipped = vec3f(rel.x * cos(b) - rel.y * sin(b), rel.x * sin(b) + rel.y * cos(b), rel.z);
    return vec3f(tipped.x, tipped.y * cos(a) - tipped.z * sin(a), tipped.y * sin(a) + tipped.z * cos(a)) - rel;
  }
  if ($part == ${f(PART.turns)}) {
    // (aA, aB: a blade's point in the fan's own plane, aC how far before it, all three at size 1. Which way the fan looks follows from where the point is)
    let me = v.extra.yzw;
    let size = length(rel) / max(length(me), 1e-4);
    let flat_ = vec2f(me.x, me.z);
    let across = vec2f(dot(rel.xz, flat_), rel.x * me.z - rel.z * me.x) / max(dot(flat_, flat_) * size, 1e-6);
    let pace = select(2.2 + v.seed * 7.0, .12, v.seed < .08) * select(-1.0, 1.0, fract(v.seed * 37.0) < .5);
    let w = v.time * pace + own;
    let on = vec2f(me.x * cos(w) - me.y * sin(w), me.x * sin(w) + me.y * cos(w));
    return size * vec3f(on.x * across.x + me.z * across.y, on.y, me.z * across.x - on.x * across.y) - rel;
  }
  if ($part == ${f(PART.blows)}) {
    // (aA: m along the line, aB: m below it)
    let beat = v.time * 1.7 + own;
    let blown = (sin(beat + v.extra.y * 1.4 - v.extra.z * 2.1) + sin(beat * .57 + v.extra.y * .6) * .8) * v.extra.z * ${f(0.1 + Math.min(0.5, WIND * 0.07))};
    return v.nrm * blown + vec3f(0.0, abs(blown) * .25, 0.0);
  }
  return vec3f(0.0);
}
fn surface_hung(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let n = select(-p.nrm, p.nrm, p.front);
  let side = abs(n);
  let on = select(select(p.pos.zy, p.pos.xy, side.z >= side.x), p.pos.xz, side.y > max(side.x, side.z)) * .31;
  let dirt = ws_tex(m, $noise, on, vec2f(length(p.ddx_pos) * .31, 0.0), vec2f(0.0, length(p.ddy_pos) * .31)).r;
  let dye = p.col.rgb * p.col.rgb;
  let own = dye * clamp(dirt * 1.1 + .4, .45, 1.15);
  @rough = clamp(fract(p.extra.x) + (dirt - .5) * .3, .1, 1.0);
  var light: vec3f;
  var shines = vec3f(0.0);
  if ($city > .5) { light = @there(m, p.pos, n, p.sun * @sun(m, p.pos, n, p.dist)); } else { light = @lit(m, p.pos, n, p.pos + p.view * p.dist, p.sun, false); shines = @glossy(m, p.pos, n, p.view, vec3f(.04), 1.0); }
  return @end(own * (light - @comes * ((1.0 - @keeps) * ${f(1 / Math.PI)} * step($city, .5))) + @floor(own, n) + shines + dye * (floor(p.extra.x) * .1), n);
}`,
});
