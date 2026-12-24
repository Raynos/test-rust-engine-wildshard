// Made things: camps, props, cloth, and the stone of the barrow.
import { hex, shader } from './common.ts';

/** Props, cloth and reeds: painted colour with strokes of tone (the room: gfx/materials.ts). aData: how freely it sways, how much it glows. */
const painted = (name: string, colour: string, more = {}) => shader({
  name, uses: ['shade', 'gust', 'lit', 'end'], textures: ['noise'], extra: ['aData'], maxOffset: 1.2, params: { sway: 0, wrap: .3, sheen: .1, brush: .16, scale: 1, glow: 0, ...more },
  code: /* wgsl */ `
fn move_${name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let ph = v.origin.x * .31 + v.origin.z * .17;
  let g = .125 + @gust(v.origin.xz, v.time) * .375;
  let s = vec2f(g, 0.0) + vec2f(sin(v.time * 1.7 + ph), cos(v.time * 1.3 + ph * 1.3)) * .2 + vec2f(sin(v.time * 5.1 + v.pos.y * 2.0 + ph * 3.0), cos(v.time * 4.3 + v.pos.x * 2.0)) * .035;
  return vec3f(s.x, 0.0, s.y) * (v.extra.x * $sway);
}
fn surface_${name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let own = ${colour};
  let q = p.pos * $scale;
  let b = ws_tex(m, $noise, q.xz * .11 + q.y * .07, p.ddx_pos.xz * .11, p.ddy_pos.xz * .11).g * .6 + ws_tex(m, $noise, q.zy * .13 + q.x * .05, p.ddx_pos.zy * .13, p.ddy_pos.zy * .13).b * .4;
  let c = own * (1.0 + (smoothstep(.3, .7, b) - .5) * $brush * 2.0);
  let lit = @lit(c, p.nrm, $wrap, 0.0, $sheen, 1.0, p.sun * @clouds(p, m), 0.0, p, z);
  return @end(lit + own * (max(p.extra.y, 0.0) * $glow), 1.0, p.nrm, p, z);
}`,
});
export const paint = painted('paint', 'p.col.rgb');
/** A horse. Where its colour's fourth number is 1, the others say how much of the coat, the dark points and the white there is (src/horse.ts). */
export const hide = painted('hide', 'mix(p.col.rgb, $coat * p.col.r + $points * p.col.g + vec3f(.72, .69, .64) * p.col.b, p.col.a)', { coat: [1, 1, 1], points: [0, 0, 0] });

/** The camp's felt, wool, wood, rope, stone and reed (the room: world/camp-kit.ts). aKit: sky, which stuff, wear.
 *  `own` 1: a copy whose points bring the shade of its own parts, sun in aKit's fourth number and sky in the colour's (src/copies.ts). */
export const camp = shader({
  name: 'camp', uses: ['lit', 'end'], textures: ['noise'], extra: ['aKit'], params: { own: 0 },
  code: /* wgsl */ `
fn @nz(m: MaterialRow, p: PixelIn, s: vec2f, o: f32) -> f32 { return ws_tex(m, $noise, p.uv * s + o, p.ddx_uv * s, p.ddy_uv * s).g; }
fn @is(k: f32, a: f32, b: f32) -> f32 { return step(a, k) * step(k, b); }
fn surface_camp(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let k = floor(p.extra.y + .5);
  let wear = p.extra.z;
  let uv = p.uv;
  let mot = @nz(m, p, vec2f(.35), 0.0) * .6 + @nz(m, p, vec2f(1.4), .3) * .4;
  let grain = @nz(m, p, vec2f(3.0, .18), 0.0);
  let wall = step(k, .5);
  var c = p.col.rgb * (.9 + .15 * mot);
  var soft = 0.0;
  if (k < 1.5) {
    let seam = 1.0 - smoothstep(0.0, .025, abs(fract(uv.x / 2.35) - .5) * 2.35 - 1.12);
    c *= 1.0 - .07 * seam * wall;
    c = mix(c, c * vec3f(.66, .6, .52), wear * .85);
    c = mix(c, c * vec3f(.8, .78, .74), (1.0 - wall) * smoothstep(1.6, 2.6, uv.y) * .6);
    soft = 1.0;
  } else if (k < 2.5 || k > 15.5) {
    let tooth = abs(fract(uv.x / .28) - .5) * 2.0;
    c = mix(c, vec3f(.86, .82, .74), step(.06, uv.y) * step(uv.y, .94) * step(tooth * .86 + .08, uv.y) * step(15.5, k));
    soft = .8;
  } else if (@is(k, 3.5, 5.5) + @is(k, 6.5, 7.5) > .5) {
    c = p.col.rgb * mix(.78 + .34 * grain, .92 + .12 * grain, step(6.5, k));
    c = mix(c, c * 1.3, smoothstep(.55, .95, wear) * .5 * step(k, 6.5));
  } else if (@is(k, 5.5, 6.5) > .5) {
    c = p.col.rgb * (.75 + .8 * abs(fract(uv.y * 14.0 + uv.x * 6.0) - .5));
  } else if (@is(k, 9.5, 10.5) > .5) {
    c = p.col.rgb * (.74 + .4 * mot);
    c = mix(c, vec3f(.6, .62, .48), smoothstep(.62, .8, grain) * smoothstep(.2, .7, p.nrm.y + p.extra.x * .5) * .6);
  } else if (@is(k, 10.5, 11.5) > .5) {
    let d = abs(fract(uv.x / .42) - .5) + abs(uv.y / .6 - .5);
    c = select(select(select(c, vec3f(.8, .58, .2), d < .4), vec3f(.12, .25, .45), d < .34), vec3f(.55, .1, .08), d < .22) * (.82 + .36 * abs(fract(uv.x * 55.0) - .5));
  }
  var q = p;
  q.sky *= mix(1.0, p.col.a, $own);
  return @end(@lit(c, p.nrm, soft * .3, 0.0, soft * .4, mix(.35, 1.0, p.extra.x), p.sun * mix(1.0, p.extra.w, $own), 0.0, q, z), 1.0, p.nrm, p, z);
}`,
});

/** Under the mound: stone lit by its own flames, already worked out for each point (the room: world/barrow.ts). aData: flame light, glow. */
export const cave = shader({
  name: 'cave', textures: ['noise'], extra: ['aData'], params: { laid: 0 },
  code: /* wgsl */ `
fn surface_cave(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let n = p.nrm;
  let b = ws_tex(m, $noise, p.pos.xz * .31 + p.pos.y * .23, p.ddx_pos.xz * .31, p.ddy_pos.xz * .31).g * .6 + ws_tex(m, $noise, p.pos.zy * .37 + p.pos.x * .19, p.ddx_pos.zy * .37, p.ddy_pos.zy * .37).b * .4;
  var c = p.col.rgb * (1.0 + (smoothstep(.3, .7, b) - .5) * .22);
  let flat = step(.7, abs(n.y));
  let side = select(p.pos.x, p.pos.z, abs(n.x) > abs(n.z));
  let row = floor(p.pos.y * 2.0);
  let cr = ws_hash2(vec2f(row, floor(side * .5)));
  let uv = mix(vec2f((side + cr * 7.0) / mix(.7, 1.5, fract(cr * 17.3)), p.pos.y * 2.0), p.pos.xz, flat);
  let f = abs(fract(uv) - .5);
  let own = ws_hash2(floor(uv));
  let joint = smoothstep(.45 - own * .015, .49, max(f.x, f.y)) * (1.0 - smoothstep(16.0, 38.0, p.dist));
  let old = mix(p.pos.xy + p.pos.zy, p.pos.xz, flat) * .045;
  let stain = ws_tex(m, $noise, old, p.ddx_pos.xz * .045, p.ddy_pos.xz * .045).r;
  c *= mix(1.0, (.84 + own * .3 - step(.86, fract(own * 7.31)) * .16) * (1.0 - joint * .55) * mix(.74, 1.08, smoothstep(.3, .7, stain)) * (1.0 + (fract(uv.y) - .5) * .2 * (1.0 - flat) * (1.0 - smoothstep(10.0, 26.0, p.dist))), $laid);
  let ph = floor(p.pos.x * .21) + floor(p.pos.z * .17) * 7.0;
  let fl = .88 + .08 * sin(p.time * 7.3 + ph) + .06 * sin(p.time * 13.1 + ph * 1.7);
  let deep = smoothstep(-9.5, -22.0, p.pos.y);
  // You carry a small warm lamp, and the dark gathers where walls meet the floor you stand on.
  let foot = p.pos.y - (p.pos.y + p.view.y * p.dist - 1.7);
  let seat = mix(mix(.42, 1.0, select(smoothstep(0.0, 1.6, -foot), smoothstep(0.0, 1.2, foot), foot >= 0.0)), 1.0, flat);
  let facing = max(dot(n, p.view), 0.0);
  let lamp = vec3f(1.0, .72, .46) * (.38 / (1.0 + p.dist * p.dist * .16) * (.35 + .65 * facing));
  let light = lamp + mix(vec3f(.045, .032, .06), vec3f(.046, .06, .125), n.y * .5 + .5) + vec3f(1.75, .84, .33) * (pow(max(p.extra.x, 0.0), 1.9) * 1.5 * fl) + vec3f(.05, .3, .34) * (deep * (.4 + .6 * max(-n.y, 0.0) + .5 * b));
  let gilt = step(.05, p.extra.y) * step(p.extra.y, 1.4);
  let grain = ws_tex(m, $noise, p.pos.xz * 2.7 + p.pos.y * 1.9 + p.view.xz * .6, p.ddx_pos.xz * 2.7, p.ddy_pos.xz * 2.7).r;
  c = c * light * seat + vec3f(1.6, 1.15, .5) * (gilt * (pow(facing, 24.0) * .9 + smoothstep(.78, .9, grain) * 1.5 * (.4 + p.extra.x))) + p.col.rgb * (p.extra.y * select(1.0, fl, p.extra.y > 1.5));
  return Surface(mix(c, mix(vec3f(.02, .018, .04), vec3f(.02, .09, .11), deep), (1.0 - exp(-min(p.dist, 60.0) * .013)) * .94), 1.0, n, .9, vec3f(0.0), 0.0, 1.0);
}`,
});
void hex;
