// What was built: stone, wood, and what gives its own light.
import { UP, num, shader } from './common.ts';

/** Stone. aGrain: the way it was laid, its length saying which kind: 1 built in courses, .6 a standing stone, 0 plain. */
export const stone = shader({
  name: 'stone', uses: ['nz', 'lit', 'paint', 'mottle', 'end', 'dark'], textures: ['veins'], extra: ['aGrain'], params: { cave: 0, moss: .75, mottle: .45, cracks: 1, course: 1, boulder: 0, mossy: [.1, .25, .045] },
  code: /* wgsl */ `
fn surface_stone(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let w = p.pos + vec3f(0.0, ${num(UP)}, 0.0);
  let f = @foot(p);
  let n = p.nrm;
  let d = p.dist;
  var c = min(p.col.rgb, vec3f(1.0));
  if ($boulder > .5) {
    let bed = vec2f(dot(w, vec3f(.43, .17, .88)), dot(w, vec3f(-.3, .91, .22)));
    let chips = @nz(m, bed * .39, f * .39).g;
    let g = @nz(m, bed * vec2f(.089, .16), f * .16).r + (chips - .5) * .29;
    c *= mix(vec3f(.47, .61, .88), vec3f(.85, .87, .91), smoothstep(.4, .55, g));
    c *= 1.0 - (1.0 - smoothstep(.026, .079, abs(g - .54))) * smoothstep(.34, .59, chips) * .28;
    c = mix(c, vec3f(.166, .193, .092) * (.63 + .53 * chips), smoothstep(.57, .63, g + .085 * n.y) * smoothstep(.08, .75, n.y) * .67);
  }
  c *= @mottle(m, w, f, $mottle);
  let laid = dot(p.extra.xyz, p.extra.xyz) * $course;
  if (laid > .45 && abs(n.y) < .75) {
    // courses a third of a metre high, their upright joints breaking bond, each block its own tone
    let cu = dot(w, normalize(cross(n, vec3f(0.0, 1.0, 0.0))));
    let cv = (w.y + (@nz(m, vec2f(cu * .045, w.y * .02 + .3), f * .045).r - .5) * .14) / .34;
    let lift = smoothstep(.3, .52, @nz(m, vec2f(cu * .21 + .7, w.y * .33), f * .33).g);
    let row = floor(cv);
    let rf = fract(cv);
    let rh = ws_hash2(vec2f(row, 91.7));
    let bu = cu / mix(.5, 1.15, rh) + rh * 5.0;
    let bf = fract(bu);
    let bh = ws_hash2(vec2f(floor(bu), row));
    let fine = 1.0 - smoothstep(24.0, 64.0, d);
    let joint = max(1.0 - smoothstep(.03, .1, min(rf, 1.0 - rf)), 1.0 - smoothstep(.02, .06, min(bf, 1.0 - bf))) * fine;
    c *= mix(1.0, .86 + bh * .3, fine) * (1.0 - .34 * joint * mix(.35, 1.0, lift));
  }
  let q = w + n * .35;
  let cp = q.xz + q.y * vec2f(.58, .81);
  let near = (1.0 - smoothstep(22.0, 60.0, d)) * $cracks;
  let crack = (1.0 - smoothstep(.004, .018, abs(ws_tex(m, $veins, cp * .11, vec2f(f * .11, 0.0), vec2f(0.0, f * .11)).r - .5))) * smoothstep(.42, .6, @nz(m, cp * .047 + .31, f * .047).b) * near;
  c *= (1.0 + (@nz(m, cp * .9, f * .9).a - .5) * .22 * near) * (1.0 - .55 * crack);
  if (laid > .2 && laid < .45 && d < 80.0) {
    // A standing stone is older than the roads: lichen in pale and ochre crusts, gathered in a few places, and dark runs that the rain leaves down from its head.
    let side = abs(n);
    let lp = select(select(q.xy, q.zy, side.x > side.z), q.xz, side.y > max(side.x, side.z));
    let aged = 1.0 - smoothstep(34.0, 80.0, d);
    let grit = @nz(m, lp * 1.9, f * 1.9).g;
    let crust = smoothstep(.6, .625, @nz(m, lp * .29 + .13, f * .29).r + (grit - .5) * .16) * smoothstep(.4, .62, @nz(m, lp * .07 + .57, f * .07).b);
    let kind = mix(vec3f(.7, .74, .6), vec3f(.8, .66, .32), smoothstep(.52, .56, @nz(m, lp * .11 + .71, f * .11).g));
    c = mix(c, kind * (.84 + .3 * grit), crust * .42 * aged);
    c *= 1.0 - .24 * smoothstep(.55, .68, @nz(m, vec2f(dot(q.xz, vec2f(.8, .6)) * .5, q.y * .03) + .17, f * .5).r) * (1.0 - smoothstep(.3, .6, side.y)) * aged;
  }
  let mn = @nz(m, w.xz * .17 + w.y * .11, f * .17).g;
  let level = max(smoothstep(.93, .99, n.y), step(.2, laid));
  let patches = mix(1.0, smoothstep(.44, .56, @nz(m, w.xz * .061 + .37, f * .061).r * .65 + mn * .35), level);
  c = mix(c, $mossy * (.8 + mn * .45) * mix(1.0, dot(c, vec3f(1.2, 2.3, .5)), $cave), smoothstep(.62, .9, n.y + (mn - .5) * .5) * $moss * patches);
  if ($cave > .5) { return @dark(c, n, m, p); }
  return @end(@paint(c, n, @lit(p), p, z), 1.0, n, p, z);
}`,
});

/** The great wheel of the sunken mill, always in cave light. aRest: the point on the wheel at rest, and whether it is timber. `water`: how high the pool stands. */
export const wheel = shader({
  name: 'wheel', uses: ['nz', 'dark'], extra: ['aRest'], params: { water: 0 },
  code: /* wgsl */ `
fn surface_wheel(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let rest = p.extra.xyz;
  let f = @foot(p);
  let radius = max(.1, length(rest.yz));
  let brush = vec2f(atan2(rest.z, rest.y) * 12.0, radius * .24 + rest.x * .14);
  // round the rim the strokes run with it, on the spokes from the hub outwards
  let spoke = 1.0 - smoothstep(7.65, 8.15, radius);
  let g = mix(vec2f(brush.x * .25, radius * 3.1), brush * vec2f(3.0, .3), spoke);
  let fine = f * mix(3.1, max(36.0 / radius, .1), spoke);
  let streak = @nz(m, g, fine).r;
  let split = smoothstep(.55, .73, streak) * smoothstep(.31, .64, @nz(m, g * .35, fine * .35).g);
  let timber = clamp(p.extra.w, 0.0, 1.0);
  let damp = (1.0 - smoothstep($water + .18, $water + 4.0, p.pos.y + ${num(UP)})) * timber;
  var c = p.col.rgb * mix(1.0, .86 + .23 * streak - .27 * split, timber) * mix(vec3f(1.0), vec3f(.58, .69, .76), damp);
  c += vec3f(.08, .15, .17) * (dot(p.col.rgb, vec3f(.3, .6, .1)) * damp * smoothstep(.52, .76, streak));
  return @dark(c, p.nrm, m, p);
}`,
});

/** Timber and plaster. aGrain: which way the grain runs (nothing for plaster), and for a round part how many metres one strip of its bark is. */
export const wood = shader({
  name: 'wood', uses: ['nz', 'lit', 'paint', 'rim', 'mottle', 'end', 'dark'], extra: ['aGrain'], params: { cave: 0, mottle: .3, rim: 0 },
  code: /* wgsl */ `
fn surface_wood(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let w = p.pos + vec3f(0.0, ${num(UP)}, 0.0);
  let f = @foot(p);
  let n = p.nrm;
  let d = p.dist;
  let hot = max(max(p.col.r, p.col.g), p.col.b);
  var c = p.col.rgb / max(1.0, hot) * @mottle(m, w, f, $mottle);
  let g = p.extra.xyz;
  if (dot(g, g) < .25) {
    let q = vec2f(dot(w.xz, vec2f(.8, .6)), w.y);
    let a = @nz(m, vec2f(.8 * q.x + .6 * q.y, -.6 * q.x + .8 * q.y) * vec2f(.11, .2), f * .2).r;
    let b = @nz(m, vec2f(.47 * q.x - .88 * q.y, .88 * q.x + .47 * q.y) * .43 + .37, f * .43).g;
    c *= 1.0 + ((smoothstep(.38, .62, a) - .5) * .16 + (b - .5) * .1) * mix(1.0, .4, smoothstep(30.0, 80.0, d));
  } else {
    let gd = normalize(g);
    let along = dot(w, gd);
    let round = p.extra.w;
    let bent = step(.0001, round);
    var side = cross(gd, n);
    side = normalize(select(cross(gd, vec3f(.31, .2, .93)), side, dot(side, side) > .01));
    var gu = cross(gd, vec3f(.31, .2, .93));
    gu = normalize(select(cross(gd, vec3f(1.0, 0.0, 0.0)), gu, dot(gu, gu) > .01));
    let turn = atan2(dot(n, cross(gd, gu)), dot(n, gu)) * 2.2282;
    let body = mix(1.0, smoothstep(.012, .05, round), bent);
    // so many boards or strips a metre: by that the pictures below are read as fine as they are drawn, or their streaks fall apart into grains
    let per = select(1.0 / .23, 1.0 / max(round, .001), bent > .5);
    let across = select(dot(w, side) / .23, turn + (@nz(m, vec2f(turn * .05 + .3, along * .07), f * max(.07, per * .05)).r - .5) * .7, bent > .5);
    let bf = fract(across);
    let bh = mix(.5, ws_hash2(vec2f(floor(across), (1.0 - bent) * floor(dot(w, n) * 3.0))), body);
    let fine = 1.0 - smoothstep(26.0, 70.0, d);
    let pen = clamp(.011 / max(round, .0001), .015, .3);
    let e = min(bf, 1.0 - bf);
    var seam = mix(1.0 - smoothstep(.03, .09, e), (1.0 - smoothstep(pen, pen * 2.6, e)) * body, bent) * fine;
    let jf = fract(along / 2.3 + bh * 7.0);
    seam = max(seam, (1.0 - smoothstep(.004, .012, min(jf, 1.0 - jf))) * step(.72, bh) * fine * (1.0 - bent));
    let s1 = @nz(m, vec2f(across * .33 + bh, along * .035), f * per * .33).r;
    let s2 = @nz(m, vec2f(across * 1.3, along * .09 + bh), f * per * 1.3).g;
    c *= (.9 + bh * .2) * (1.0 + ((s1 - .5) * .36 + (s2 - .5) * .2) * mix(.35, 1.0, fine)) * (1.0 - .5 * seam);
  }
  if ($cave > .5) { return @dark(c * max(1.0, hot), n, m, p); }
  return @end(@paint(c, n, @lit(p), p, z) + @rim(n, @lit(p), $rim, p, z) + c * (max(0.0, hot - 1.2) * 1.6), 1.0, n, p, z);
}`,
});

/** The caves' own rock: mineral seams that take its dip, and worn setts where people once laid them. aPaving: 1 where they did. */
export const rock = shader({
  name: 'rock', uses: ['nz', 'mottle', 'dark'], extra: ['aPaving'],
  code: /* wgsl */ `
fn surface_rock(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let w = p.pos + vec3f(0.0, ${num(UP)}, 0.0);
  let f = max(length(p.ddx_pos), length(p.ddy_pos));
  let n = p.nrm;
  let uv = vec2f(dot(w, vec3f(.71, .23, .66)), dot(w, vec3f(-.52, .79, .33)));
  let warp = @nz(m, uv * .038, f * .038).r;
  let mineral = @nz(m, uv * vec2f(.046, .115) + warp * .095, f * .1).g;
  var c = p.col.rgb;
  let l = dot(c, vec3f(.3, .59, .11));
  c = c * mix(vec3f(.79, .85, .91), vec3f(1.13, 1.08, .94), smoothstep(.34, .65, mineral)) + (1.0 - smoothstep(.018, .087, abs(mineral - .52))) * smoothstep(.44, .65, warp) * vec3f(.4, .53, .5) * l;
  var q = vec2f(.91 * w.x + .42 * w.z, -.42 * w.x + .91 * w.z) * vec2f(.68, 1.03) + (@nz(m, w.xz * .071, f * .071).rg - .5) * .18;
  q.x += fract(sin(floor(q.y) * 34.83) * 175.31);
  let e = min(fract(q), 1.0 - fract(q));
  let mortar = (1.0 - smoothstep(.014, .051, min(e.x, e.y))) * (1.0 - smoothstep(20.0, 60.0, p.dist));
  c *= mix(1.0, .84 + ws_hash2(floor(q)) * .3 - mortar * .35, p.extra.x * smoothstep(.7, .91, n.y));
  let sw = @nz(m, w.xz * .013, f * .013).r;
  let sb = @nz(m, vec2f(w.y * .021 + sw * .16, .37 + sw * .05), f * .021).g;
  c *= 1.0 + (smoothstep(.42, .5, sb) * .6 + smoothstep(.62, .66, sb) * .4 - .5) * .36 * (1.0 - smoothstep(.45, .85, abs(n.y)));
  return @dark(c * @mottle(m, w, f, .42), n, m, p);
}`,
});

/** Still water under the hills. The point's colour is the light that falls on it, its alpha the depth, 1 at a metre and a half. */
export const pool = shader({
  name: 'pool', uses: ['nz'],
  code: /* wgsl */ `
fn surface_pool(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let f = max(length(p.ddx_pos), length(p.ddy_pos));
  let w = p.pos.xz;
  let a = @nz(m, w * .11 + p.time * vec2f(.01, .006), f * .11).rgb;
  let b = @nz(m, w * .29 - p.time * vec2f(.013, -.009), f * .29).rgb;
  let rip = (a.rg - .5) * .6 + (b.gb - .5) * .4;
  let calm = 1.0 / (1.0 + p.dist * .04);
  let n = normalize(vec3f(rip.x * .22 * calm, 1.0, rip.y * .22 * calm));
  let light = vec3f(.08, .128, .16) + p.col.rgb * .8;
  let deep = smoothstep(0.0, 1.0, p.col.a);
  let body = mix(vec3f(.16, .5, .48), vec3f(.02, .09, .14), deep) * light * vec3f(.62, 1.28, 1.22);
  let e = 1.0 - clamp(dot(n, p.view), 0.0, 1.0);
  let fres = e * e * e;
  let flow = w * vec2f(.51, .73) + rip * .44;
  let bend = sin(flow.x + sin(flow.y * 1.6 + p.time * .53)) + cos(flow.y + sin(flow.x * .88 - p.time * .42));
  let lace = (1.0 - smoothstep(.035, .115, abs(bend))) * calm;
  var c = mix(body, vec3f(.065, .104, .13) + p.col.rgb * vec3f(.23, .39, .4), fres * .68) + lace * (.1 + light * .62) * mix(.54, .17, deep);
  let foam = 1.0 - smoothstep(.03, .1, p.col.a + (a.r - .5) * .08);
  c = mix(c, vec3f(.15, .285, .255) + light * .3, foam * .7);
  return Surface(mix(c, vec3f(.016, .034, .052), 1.0 - exp(-min(p.dist, 60.0) * .01)), max(mix(.5, .93, deep), max(foam, fres * .8)) * smoothstep(0.0, .02, p.col.a), n, .3, vec3f(0.0), 0.0, 1.0);
}`,
});

/** Lit windows, lanterns, flowers of light. The point colour is the light itself. */
export const glow = shader({
  name: 'glow', uses: ['end'],
  code: /* wgsl */ `
fn surface_glow(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return @end(p.col.rgb, 1.0, p.nrm, p, z); }`,
});

