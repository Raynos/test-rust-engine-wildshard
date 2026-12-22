// What was built: stone, wood, and what gives its own light.
import { UP, hex, num, shader, v3 } from './common.ts';

/** Stone. aGrain: the way it was laid, its length saying which kind: 1 built in courses, .6 a standing stone, 0 plain. */
export const stone = shader({
  name: 'stone', uses: ['nz', 'paint', 'mottle', 'end'], extra: ['aGrain'], params: { moss: .75, mottle: .45, cracks: 1, course: 1, boulder: 0, mossy: [.1, .25, .045] },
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
  let crack = (1.0 - smoothstep(.004, .018, abs(@nz(m, cp * .11, f * .11).r - .5))) * smoothstep(.42, .6, @nz(m, cp * .047 + .31, f * .047).b) * near;
  c *= (1.0 + (@nz(m, cp * .9, f * .9).a - .5) * .22 * near) * (1.0 - .55 * crack);
  let mn = @nz(m, w.xz * .17 + w.y * .11, f * .17).g;
  let level = max(smoothstep(.93, .99, n.y), step(.2, laid));
  let patches = mix(1.0, smoothstep(.44, .56, @nz(m, w.xz * .061 + .37, f * .061).r * .65 + mn * .35), level);
  c = mix(c, $mossy * (.8 + mn * .45), smoothstep(.62, .9, n.y + (mn - .5) * .5) * $moss * patches);
  return @end(@paint(c, n, p.sun, p, z), 1.0, n, p, z);
}`,
});

/** Timber and plaster. aGrain: which way the grain runs (nothing for plaster), and for a round part how many metres one strip of its bark is. */
export const wood = shader({
  name: 'wood', uses: ['nz', 'paint', 'rim', 'mottle', 'end'], extra: ['aGrain'], params: { mottle: .3, rim: 0 },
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
    let across = select(dot(w, side) / .23, turn + (@nz(m, vec2f(turn * .05 + .3, along * .07), f * .07).r - .5) * .7, bent > .5);
    let bf = fract(across);
    let bh = mix(.5, ws_hash2(vec2f(floor(across), (1.0 - bent) * floor(dot(w, n) * 3.0))), body);
    let fine = 1.0 - smoothstep(26.0, 70.0, d);
    let pen = clamp(.011 / max(round, .0001), .015, .3);
    let e = min(bf, 1.0 - bf);
    var seam = mix(1.0 - smoothstep(.03, .09, e), (1.0 - smoothstep(pen, pen * 2.6, e)) * body, bent) * fine;
    let jf = fract(along / 2.3 + bh * 7.0);
    seam = max(seam, (1.0 - smoothstep(.004, .012, min(jf, 1.0 - jf))) * step(.72, bh) * fine * (1.0 - bent));
    let s1 = @nz(m, vec2f(across * .33 + bh, along * .035), f * .5).r;
    let s2 = @nz(m, vec2f(across * 1.3, along * .09 + bh), f * 1.5).g;
    c *= (.9 + bh * .2) * (1.0 + ((s1 - .5) * .36 + (s2 - .5) * .2) * mix(.35, 1.0, fine)) * (1.0 - .5 * seam);
  }
  return @end(@paint(c, n, p.sun, p, z) + @rim(n, p.sun, $rim, p, z) + c * (max(0.0, hot - 1.2) * 1.6), 1.0, n, p, z);
}`,
});

/** Lit windows, lanterns, flowers of light. The point colour is the light itself. */
export const glow = shader({
  name: 'glow', uses: ['end'],
  code: /* wgsl */ `
fn surface_glow(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return @end(p.col.rgb, 1.0, p.nrm, p, z); }`,
});
void hex; void v3;
