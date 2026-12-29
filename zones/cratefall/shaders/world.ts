// What is built and what stands about, one shader for each kind of paint (the room: gfx/material.ts with gfx/surface.ts).
// uv is the picture's own; extra: glow, metres to the foot, metres to what hangs over it, and a number of the kind's own.
import { high } from '@engine2/sdk';
import { shader, type Piece } from './common.ts';

/** Wall and floor co-ordinates in metres, and how much is close enough for small wear. */
const PLACE = `
  let foot = p.extra.y;
  let eave = p.extra.z;
  let upright = abs(p.nrm.y) < .5;
  let along = normalize(vec2f(-p.nrm.z, p.nrm.x) + vec2f(1e-5, 0.0));
  let q = select(p.pos.xz, vec2f(dot(p.pos.xz, along), p.pos.y), upright);
  let dx = select(p.ddx_pos.xz, vec2f(dot(p.ddx_pos.xz, along), p.ddx_pos.y), upright);
  let dy = select(p.ddy_pos.xz, vec2f(dot(p.ddy_pos.xz, along), p.ddy_pos.y), upright);
  let fine = abs(dx) + abs(dy);
  let near = 1.0 - smoothstep(18.0, 32.0, p.dist);
  let vc = max(p.col.rgb, vec3f(.02));`;
const FALL = `
fn @fall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }`;
const NZ = (at: string, scale: string, off = 'vec2f(0.0)'): string => `@n(m, ${at}, ${scale}, ${off}, dx, dy)`;
const one = (s: number): string => `vec2f(${s})`;

/**
 * Floors in the halls are hosed down (the room: gfx/lighting.ts): darker and smoother, with puddles standing in patches, and the lamps
 * lie on them as streaks. `gloss` is how wet a place is.
 */
const WET = `
  var mirrored = vec3f(0.0);
  let gl = $gloss * smoothstep(.6, .92, p.nrm.y);
  if (gl > 0.0) {
    let fx = p.ddx_pos.xz;
    let fy = p.ddy_pos.xz;
    let still = @n(m, p.pos.xz, vec2f(.043), vec2f(0.0), fx, fy).r * .62 + @n(m, p.pos.xz, vec2f(.131), vec2f(.31), fx, fy).g * .38;
    let pud = smoothstep(.642, .67, still) * smoothstep(.955, .992, p.nrm.y) * step(.5, gl);
    ta.a = mix(max(ta.a * mix(1.0, .42, gl), .08), .1, pud);
    alb *= (1.0 - .56 * gl) * mix(1.0, .52, pud);
    nn = normalize(mix(nn, vec3f(0.0, 1.0, 0.0), pud * .94));
    let broken = .25 + 1.25 * smoothstep(.3, .62, @n(m, p.pos.xz, vec2f(.27), vec2f(.13), fx, fy).g);
    mirrored = @streaks(m, p, nn) * (gl * mix(.25 + .75 * smoothstep(.55, .14, ta.a), 1.0, pud) * mix(1.0, open, .7) * mix(broken, 1.15, pud));
  }`;
/**
 * The slag yard as somebody in it sees it (the room: gfx/lighting.ts, YARD[16]): whatever faces up is smoother and darker, but what lies on the ground
 * itself is dull with grit. By place here and not by who stands where, like the yard's lamps. `$slag` is 0 in the halls.
 */
const YARD = `
  let tops = select(0.0, @slag(p.pos) * smoothstep(.6, .92, nn.y), $slag > 0.0);
  if (tops > 0.0) {
    let grit = smoothstep(120.0, 125.0, p.pos.x) * (1.0 - smoothstep(74.0, 80.0, abs(p.pos.z))) * @fall(.15, .48, foot);
    let sheen = .8 * tops * (1.0 - grit);
    ta.a = max(mix(ta.a, max(.9, ta.a), grit) * mix(1.0, .42, sheen), .08);
    alb *= 1.0 - .56 * sheen;
  }`;
/** What a lamp's light does on something that doesn't shine. */
const MATT = 'alb * (1.0 - .75 * tn.b) * @lamps(m, p, nn, lit, $under) * .3183099';
/** `paint` may change the picture (ta: colour and roughness; tn: tilt and metal), lean the surface (tilt) or shade it. `matt`: lamps don't shine back in it. */
const layer = (name: string, paint = '', more: { uses?: Piece[]; textures?: string[]; code?: string; params?: Record<string, any>; alpha?: string; wet?: boolean; sun?: string; matt?: true } = {}) => shader({
  name, uses: ['noise', 'clouds', 'bump', 'lit', 'lamps', ...(more.matt ? [] : ['shone' as const]), 'corners', 'end', ...(more.wet ? ['streaks' as const] : []), ...(more.uses ?? [])], textures: ['base', 'detail', ...(more.textures ?? [])], extra: ['aGlow', 'aFoot', 'aEave', 'aKind'],
  params: { lamps: .44, slag: 0, glow: .95, under: -12, stray: 0, ...(more.wet ? { gloss: 0, grid: [0, 0, 1, 1], low: 0 } : {}), ...more.params },
  code: `${FALL}${more.code ?? ''}
fn surface_@me(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var ta = ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv);
  var tn = ws_tex(m, $detail, p.uv, p.ddx_uv, p.ddy_uv);
  var tilt = vec3f(0.0);
  var shade = 1.0;
${PLACE}
${paint}
  let mv = @n(m, p.uv, vec2f(.037), vec2f(0.0), p.ddx_uv, p.ddy_uv).rg;
  var alb = p.col.rgb * ta.rgb * ((.78 + .44 * mv.x) * mix(vec3f(1.05, 1.0, .94), vec3f(.95, 1.0, 1.07), mv.y));
  ${more.wet ? 'var' : 'let'} nn = normalize(@bump(p.nrm, tn.xy * 2.0 - 1.0, p, p.ddx_uv, p.ddy_uv) + tilt);
  let open = @corners(nn, foot, eave) * shade;${more.wet ? WET : ''}${YARD}
  var c = @lit(alb, nn, ta.a, tn.b, open, ${more.sun ?? 'max(p.sun, $stray)'} * @clouds(p, m, z), p, z);
  let lit = $lamps + $slag * @slag(p.pos);
  c += ${more.matt ? MATT : high('@shone(m, p, nn, lit, $under, alb, tn.b, ta.a)', MATT)} * mix(1.0, open, .6);${more.wet ? '\n  c += mirrored;' : ''}
  return @end(c + p.col.rgb * ta.rgb * (max(p.extra.x, 0.0) * $glow), ${more.alpha ?? '1.0'}, nn, p, z);
}`,
});

export const plain = layer('plain');

/**
 * Three paints that cover little, in one shader, since a zone has room for only so many. 0, render: the sandy coat shows where
 * water lifts the lime, damp climbs from the foot, rain runs from the eaves. 1, hazard paint, chipped through to the grey
 * beneath. 2, roofs, green where they are sheltered.
 */
export const worn = layer('worn', `
  if ($kind < .5 && upright) {
    let n1 = ${NZ('q', one(.13))}.r;
    let n2 = ${NZ('q', one(.41), 'vec2f(.3)')}.g;
    let grit = ${NZ('q', one(2.31), 'vec2f(.18, .61)')}.g;
    let wet = max(@fall(.15, 1.5, foot), @fall(.1, 1.1, eave) * .67);
    let pm = n1 * .51 + n2 * .35 + grit * .14 + wet * .21 - .745;
    let aa = max((fine.x + fine.y) * .3, .008);
    let peel = smoothstep(-aa, aa, pm);
    let lip = @fall(aa, aa * 2.8, abs(pm)) * near;
    ta = vec4f(mix(ta.rgb, ta.rgb * mix(vec3f(.6, .52, .43), vec3f(.78, .72, .62), grit), peel) * (1.0 - .075 * lip), mix(ta.a, .97, peel));
    let dh = foot + (n2 - .5) * .55;
    let keep = 1.0 - peel;
    let streak = @fall(.3, 2.4, eave) * smoothstep(.5, .72, ${NZ('q', 'vec2f(1.1, .05)')}.g);
    let crack = @fall(0.0, .006, abs(${NZ('q', one(.23), 'vec2f(.71)')}.r - .5)) * smoothstep(.6, .7, ${NZ('q', one(.05), 'vec2f(.2)')}.g) * near;
    ta = vec4f(ta.rgb * mix(vec3f(1.0), vec3f(.8, .77, .72), @fall(.45, .85, dh) * keep) * (1.0 - .1 * @fall(0.0, .1, abs(dh - .83)) * keep)
      * mix(vec3f(1.0), vec3f(.82, .78, .72), streak * keep) * (1.0 - crack * .45 * keep), ta.a);
  }
  if ($kind > .5 && $kind < 1.5) {
    let c1 = ${NZ('q', one(.9), 'vec2f(.13)')}.a;
    let cm = c1 * .55 + ${NZ('q', one(.21))}.r * .45 + @fall(0.0, 1.0, foot) * .18 - .66;
    let chip = smoothstep(0.0, .01, cm) * near;
    let edge = smoothstep(-.02, 0.0, cm) * (1.0 - chip) * near;
    ta = vec4f(mix(ta.rgb, vec3f(.25, .25, .27) * (.8 + .3 * c1) / vc, chip) * (1.0 - edge * .35), mix(ta.a, .85, chip));
  }
  if ($kind > 1.5) {
    let shelter = smoothstep(.38, .66, ${NZ('q', one(.18))}.g);
    ta = vec4f(ta.rgb * mix(vec3f(1.0), vec3f(.86, .89, .78), shelter * smoothstep(.04, .18, length(tn.xy - .5))), ta.a);
  }`, { params: { kind: 0 }, matt: true });

/** Concrete: formwork panels 2.4 by 1.2 m, their joints and tie holes, and what weeps from them. */
export const concrete = layer('concrete', `
  if (upright) {
    let size = vec2f(2.4, 1.2);
    let pc = q / size;
    let pf = fract(pc);
    let id = floor(pc);
    let jm = min(pf, 1.0 - pf) * size;
    let jw = .018 + fine.x * .5;
    let joint = @fall(jw, jw * 2.0, min(jm.x, jm.y)) * @fall(25.0, 40.0, p.dist);
    let lp = (pf - .5) * size;
    let hq = abs(lp) - vec2f(.75, .3);
    let hd = length(hq);
    let ring = smoothstep(.035, .045, hd) * @fall(.045, .075, hd);
    let run = @fall(.018, .04, abs(hq.x)) * step(lp.y, 0.0) * step(-.5, hq.y) * smoothstep(-.55, -.05, hq.y + (${NZ('q', 'vec2f(2.0, .2)')}.r - .5) * .3);
    let rusty = step(.55, ws_hash2(id + floor(lp * 2.0)));
    let board = smoothstep(.42, .5, abs(fract(q.y / .2) - .5)) * .05 * near;
    let wn = ${NZ('q', 'vec2f(.35, .08)')}.r;
    let wet = clamp(smoothstep(.45, .75, wn) * @fall(.4, 4.5, eave) + @fall(.1, .7, foot + (wn - .5) * .4) * .8, 0.0, 1.0);
    let rust = @fall(.05, 1.6, eave) * smoothstep(.58, .75, ${NZ('q', 'vec2f(2.2, .12)', 'vec2f(.5)')}.g);
    ta = vec4f(ta.rgb * ((.9 + .2 * ws_hash2(id + 3.1)) * (1.0 - joint * .4) * (1.0 - @fall(.035, .05, hd) * .6 * near) * (1.0 + ring * .12 * near) * (1.0 - board))
      * mix(vec3f(1.0), mix(vec3f(.74, .73, .72), vec3f(.84, .6, .44), rusty), run * near) * mix(vec3f(1.0), vec3f(.74, .74, .76), wet) * mix(vec3f(1.0), vec3f(.95, .68, .48), rust), ta.a);
  }`, { matt: true });

/** Plates 2.4 by 1.5 m, a row of rivets either side of each seam, rust weeping down a wall. */
export const plate = layer('plate', `
  let close = @fall(30.0, 48.0, p.dist);
  if (close > 0.0) {
    let size = vec2f(2.4, 1.5);
    let pf = fract(q / size);
    let jm = min(pf, 1.0 - pf) * size;
    let sw = .02 + fine.x * .5;
    let seam = @fall(sw, sw * 2.0, min(jm.x, jm.y));
    let rq = jm - .09;
    let rd = length(vec2f(min(abs(rq.x), abs(rq.y)), (fract(select(q.x, q.y, jm.x < jm.y) / .2) - .5) * .2));
    let rv = @fall(.024, .036, rd) * step(min(rq.x, rq.y), .03);
    let weep = select(0.0, smoothstep(.6, .8, ${NZ('q', 'vec2f(3.0, .2)')}.g) * @fall(0.0, .7, jm.y - .09) * step(.5, pf.y), upright);
    ta = vec4f(ta.rgb * mix(1.0, 1.0 - seam * .5, close) * (1.0 + rv * .35 * close) * mix(vec3f(1.0), vec3f(.95, .62, .42), weep * close), ta.a);
    tn = tn + vec4f(0.0, .25 * rv * close, 0.0, 0.0);
  }`);

/** Girders: rivets every 0.6 m, rust under some. */
export const metal = layer('metal', `
  if (upright && near > 0.0) {
    let ry = (fract(q.y / .6) - .5) * .6;
    let rx = (fract(q.x / .14) - .5) * .14;
    let rv = @fall(.014, .022, length(vec2f(rx, ry)));
    let under = step(ry, 0.0) * @fall(0.0, .3, -ry) * @fall(.004, .014, abs(rx)) * step(.7, ws_hash2(floor(q / vec2f(.14, .6))));
    ta = vec4f(ta.rgb * (1.0 + rv * .3 * near) * mix(vec3f(1.0), vec3f(.9, .6, .4), under * near), ta.a);
    tn = tn + vec4f(0.0, .3 * rv * near, 0.0, 0.0);
  }`);

/** Brass: cast beads round what stands upright, green where rain sits. */
export const brass = layer('brass', `
  let wave = abs(fract(p.pos.y / .22) - .5);
  let bead = select(0.0, smoothstep(.35, .5, wave), upright) * @fall(40.0, 80.0, p.dist);
  let pn = ${NZ('q', one(.6))}.r;
  let pat = smoothstep(.15, .5, clamp(@fall(.4, .7, dot(ta.rgb, vec3f(.3, .55, .15))) * .7 + max(p.nrm.y, 0.0) * .2 + (pn - .5) * .7 - .45, 0.0, 1.0)) * .6;
  ta = vec4f(mix(ta.rgb * (1.0 - bead * .3), vec3f(.1764, .4356, .3136) * (.8 + .4 * pn) / vc, pat * .85), mix(ta.a, .8, pat));
  tn = vec4f(tn.x, tn.y + .35 * bead * @fall(.42, .5, wave), tn.b * (1.0 - pat * .9), tn.a);`, { matt: true });

/** Rock: a lit top on every ledge, darker beds across the faces. */
export const rock = layer('rock', `
  let top = smoothstep(.55, .75, p.nrm.y);
  let sv = (p.pos.y + (@n(m, p.pos.xz, vec2f(.03), vec2f(0.0), p.ddx_pos.xz, p.ddy_pos.xz).r - .5) * 2.5) / 1.6;
  let strata = smoothstep(.38, .42, abs(fract(sv) - .5)) * (1.0 - top);
  let band = step(.5, ws_hash2(vec2f(floor(sv), 1.3)));
  let c0 = ta.rgb * (mix(1.0, .82, band * (1.0 - top)) * (1.0 - strata * .35));
  ta = vec4f(mix(c0, c0 * vec3f(1.32, 1.24, 1.1) + .03, top), ta.a);`, { matt: true, code: `
/** From afar the same beds and bands; its picture lies by uv, which a far point hasn't. .846 is the mean of a face. */
fn far_rock(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far {
  let side = 1.0 - smoothstep(.55, .75, p.nrm.y);
  let sv = (p.pos.y + (@n(m, p.pos.xz, vec2f(.03), vec2f(0.0), p.ddx_pos.xz, p.ddy_pos.xz).r - .5) * 2.5) / 1.6;
  let w = max(abs(p.ddx_pos.y), abs(p.ddy_pos.y)) / 1.6;
  let strata = smoothstep(.38 - w, .42 + w, abs(fract(sv) - .5));
  let band = step(.5, ws_hash2(vec2f(floor(sv), 1.3)));
  return Far(vec3f(0.0), vec3f(mix(1.0, mix(1.0, .82, band) * (1.0 - strata * .35) / .846, side * (1.0 - smoothstep(.3, .8, w)))), 0.0);
}` });

/** What has happened on the ground: oil, scorch and wheel ruts (the room: world/stories.ts). Shared with the land.
 * `track` holds the wheel lines in rgb and the contact shade of what stands on the ground in a. */
export const STORY = `
fn @story(st: vec4f, a: vec4f, ruts: f32, p: PixelIn, m: MaterialRow, tilt: ptr<function, vec3f>) -> vec4f {
  let at = p.pos.xz;
  let gx = p.ddx_pos.xz;
  let gy = p.ddy_pos.xz;
  var alb = a.rgb;
  var rough = a.a;
  // how far the next wheel track is; a clean place away from it needs no noise
  var tr = vec4f(0.0);
  var d = 9.0;
  if (ruts > 0.0 && p.dist < 70.0) {
    tr = ws_tex(m, $track, (at + 250.0) * .002, gx * .002, gy * .002);
    d = 3.0 * sqrt(tr.r * 1.00394);
  }
  if (st.g <= .01 && st.b <= .01 && d >= 2.7) { return a; }
  let n1 = @n(m, at, vec2f(.21), vec2f(0.0), gx, gy);
  let n2 = @n(m, at, vec2f(.9), vec2f(.37), gx, gy);
  if (st.g > .01) {
    let s = st.g + (n1.r - .5) * .55 + (n2.g - .5) * .18;
    let pool = smoothstep(.5, .56, s);
    let halo = smoothstep(.3, .5, s) * (1.0 - pool);
    let rim = pool * (1.0 - smoothstep(.56, .66, s));
    let cool = smoothstep(.62, .7, @n(m, at, vec2f(.013), vec2f(.5), gx, gy).g);
    alb = mix(alb, alb * vec3f(.62, .54, .46), halo * .85);
    alb = mix(alb, mix(vec3f(.045, .036, .03), vec3f(.03, .075, .065), cool) * ((.8 + .4 * n2.b) * (1.0 - rim * .35)), pool * .92);
    rough = mix(rough, .75, pool);
  }
  if (st.b > .01) {
    let s = st.b + (n1.g - .5) * .5 + (n2.r - .5) * .22;
    let burn = smoothstep(.42, .62, s);
    alb = mix(alb, alb * vec3f(.62, .5, .4), smoothstep(.18, .42, s) * .85);
    alb = mix(alb, vec3f(.035, .032, .032) + .03 * n2.b, burn * .9) + vec3f(.12, .115, .11) * (burn * smoothstep(.72, .8, n2.a));
    rough = mix(rough, 1.0, burn);
  }
  if (d < 2.7) {
    let e = abs(d - .85);
    let worn = mix(.38, 1.0, smoothstep(.24, .62, @n(m, at, vec2f(.045), vec2f(.13), gx, gy).r + (n1.b - .5) * .3));
    let fw = length(gx) + length(gy);
    let vis = ruts * worn * (1.0 - smoothstep(.16, .45, fw)) * (1.0 - smoothstep(45.0, 70.0, p.dist));
    let rut = (1.0 - smoothstep(.09, .22, e + (n2.r - .5) * .2)) * mix(.5, 1.0, n2.a);
    let lip = smoothstep(.15, .2, e) * (1.0 - smoothstep(.22, .4, e));
    let gr = vec2f(3.0 * sqrt(ws_tex(m, $track, (at + vec2f(.25, 0.0) + 250.0) * .002, gx * .002, gy * .002).r * 1.00394) - d, 3.0 * sqrt(ws_tex(m, $track, (at + vec2f(0.0, .25) + 250.0) * .002, gx * .002, gy * .002).r * 1.00394) - d);
    let across = gr / max(length(gr), .001);
    let ph = tr.gb * 2.0 - 1.0;
    let groove = cos(atan2(ph.y, ph.x + 1e-6) * 22.0 + 6.28318 * (e * .88 + (n2.g - .5) * .15));
    let shoe = smoothstep(-.16, .54, groove) * vis * (1.0 - smoothstep(12.0, 32.0, p.dist));
    let crust = alb;
    alb = mix(crust, dot(crust, vec3f(.27, .56, .17)) * vec3f(.49, .32, .21), rut * vis) * (1.0 - .39 * shoe * rut);
    let spoil = lip * vis * smoothstep(.16, .72, n2.g + .24 * (n1.r - .5));
    alb = mix(alb, crust * vec3f(1.16, .98, .75), spoil);
    rough = mix(rough, max(.47, rough - .14), rut * vis);
    let wall = smoothstep(.06, .17, e) * (1.0 - smoothstep(.17, .24, e));
    let lean = across * (sign(d - .85) * (spoil * .37 - wall * .65) * vis);
    *tilt = vec3f(lean.x, 0.0, lean.y);
  }
  return vec4f(alb, rough);
}`;
/** Paving and laid ground: in the open contact shade from what stands on it and what has happened there, in the halls wet. */
export const paving = layer('paving', `
  if ($gloss == 0.0 && p.nrm.y > .5 && foot < .7) {
    let flat_ = clamp(p.nrm.y * 2.0 - .6, 0.0, 1.0) * @fall(.2, .7, foot);
    let mu = (p.pos.xz + 250.0) * .002;
    shade = mix(1.0, ws_tex(m, $track, mu, p.ddx_pos.xz * .002, p.ddy_pos.xz * .002).a, flat_);
    if (p.nrm.y > .8 && foot < .3) {
      let st = ws_tex(m, $story, mu, p.ddx_pos.xz * .002, p.ddy_pos.xz * .002);
      let a = @story(st, vec4f(vc * ta.rgb, ta.a), $ruts, p, m, &tilt);
      ta = vec4f(a.rgb / vc, a.a);
    }
  }`, { matt: true, textures: ['story', 'track'], params: { ruts: 0 }, uses: ['daylight'], code: STORY, wet: true, sun: 'select(p.sun, @daylight(p.pos), $stray > 0.0)' });

/** Painted marks, cut from one sheet, and drifts of fallen leaves. */
// The room stops drawing marks 95 m away. Here they thin out from 70 to 95 m. Small phones let go of them at 107 m, and by then nothing may be left to see.
const marks = (name: string, picture: string) => shader({
  name, uses: ['clouds', 'lit', 'end'], textures: ['base', 'noise'], extra: ['aGlow', 'aFoot', 'aEave', 'aKind'], params: { glow: .95 },
  code: `
fn surface_@me(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let far = smoothstep(70.0, 95.0, p.dist);
${picture}
  let alb = p.col.rgb * t.rgb;
  let c = @lit(alb, p.nrm, .88, 0.0, 1.0, p.sun * @clouds(p, m, z), p, z);
  return @end(c + alb * (max(p.extra.x, 0.0) * $glow), t.a, p.nrm, p, z);
}` });
export const decal = marks('decal', `
  let k = ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv);
  let t = vec4f(k.rgb, select(k.a, 0.0, ws_tex(m, $noise, p.uv * 2.3 + p.origin.xz * .13, p.ddx_uv * 2.3, p.ddy_uv * 2.3).r < far * 1.3 - .15));`);
export const litter = marks('litter', `
  let di = p.extra.w;
  let lc = p.uv - .5;
  let a = di * 1.7;
  let ca = cos(a);
  let sa = sin(a);
  let l = ws_tex(m, $base, vec2f(ca * lc.x + sa * lc.y, ca * lc.y - sa * lc.x) * 2.6 + di * .37, p.ddx_uv * 2.6, p.ddy_uv * 2.6);
  let rim = length(lc) * 2.0 + (ws_tex(m, $noise, p.uv * .9 + (di + 16.0) * .21, p.ddx_uv * .9, p.ddy_uv * .9).r - .5) * .7;
  let leafy = max(l.r, l.g) - l.b * .5 - mix(.3, .75, smoothstep(.25, 1.0, rim));
  let t = vec4f(l.rgb * 1.15, select(clamp(.5 + leafy * 6.0, 0.0, 1.0), 0.0, rim > 1.0 - 1.4 * far));`);

/** Leaves on cards, and what sways with them. Light comes through a leaf. extra.w is how far it sways. */
export const leaf = shader({
  name: 'leaf', uses: ['noise', 'clouds', 'lit', 'end', 'wind'], textures: ['base'], extra: ['aGlow', 'aFoot', 'aEave', 'aKind'], maxOffset: 1.4,
  code: `
fn move_leaf(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return @wind(v.pos, v.pos - v.origin, v.extra.w, v.time); }
fn surface_leaf(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv);
  let mv = @n(m, p.uv, vec2f(.037), vec2f(0.0), p.ddx_uv, p.ddy_uv).rg;
  let alb = p.col.rgb * t.rgb * ((.78 + .44 * mv.x) * mix(vec3f(1.05, 1.0, .94), vec3f(.95, 1.0, 1.07), mv.y));
  let sun = p.sun * @clouds(p, m, z);
  let nn = select(-p.nrm, p.nrm, p.front);
  let c = @lit(alb, nn, .82, 0.0, 1.0, sun, p, z);
  let back = max(-dot(nn, z.sun_dir.xyz), 0.0);
  let to = max(-dot(p.view, z.sun_dir.xyz), 0.0);
  let thin = select(.58, 1.0, p.uv.y < .5) * (.15 + .48 * to * to) * back * .3183099;
  return @end(c + alb * vec3f(1.0, .82, .45) * z.sun_col.rgb * (thin * sun), t.a, nn, p, z);
}` });
/** Boughs, stems and the dark core of a crown. */
export const bough = shader({
  name: 'bough', uses: ['noise', 'clouds', 'bump', 'lit', 'corners', 'end', 'wind'], textures: ['base', 'detail'], extra: ['aGlow', 'aFoot', 'aEave', 'aKind'], maxOffset: 1.4, params: { glow: .95 },
  code: `
fn move_bough(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return @wind(v.pos, v.pos - v.origin, v.extra.w, v.time); }
fn surface_bough(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let ta = ws_tex(m, $base, p.uv, p.ddx_uv, p.ddy_uv);
  let tn = ws_tex(m, $detail, p.uv, p.ddx_uv, p.ddy_uv);
  let mv = @n(m, p.uv, vec2f(.037), vec2f(0.0), p.ddx_uv, p.ddy_uv).rg;
  let alb = p.col.rgb * ta.rgb * ((.78 + .44 * mv.x) * mix(vec3f(1.05, 1.0, .94), vec3f(.95, 1.0, 1.07), mv.y));
  let nn = @bump(p.nrm, tn.xy * 2.0 - 1.0, p, p.ddx_uv, p.ddy_uv);
  let c = @lit(alb, nn, ta.a, tn.b, @corners(nn, p.extra.y, p.extra.z), p.sun * @clouds(p, m, z), p, z);
  return @end(c + alb * (max(p.extra.x, 0.0) * $glow), 1.0, nn, p, z);
}` });
