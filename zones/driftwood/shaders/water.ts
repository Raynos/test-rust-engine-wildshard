// The sea from above and from below, the sheet of water that holds it up over the Dry Deep, and falling water (the room: seaSurface.ts,
// world/sea.ts, water.ts, worldFx.ts). The room's waves are carried over number for number; its paint is the room's with fewer layers.
import { DAY, DEEP, MOOD, SEA, WATER, n, piece, raw, srgb, v3 } from './common.ts';
import { MAELSTROM as M } from '../src/room/world/layout.ts';
import { SWELL_L0, SWELL_N, SWELL_RATIO, SWELL_RIDE, WAVES, swellTab, waveK, waveW } from '../src/room/world/sea.ts';

const mix3 = (a: readonly number[], b: readonly number[], t: number): number[] => a.map((v, i) => v + (b[i] - v) * t);
/** The two short trains of the room's drawn sea, which its boats don't feel, and how much of each stands over the water. */
const SHORT = [.14, .45], LIFT = .35;
/** The highest a wave stands on open water, for the pale crests and the dark hollows. */
const AMP = WAVES.reduce((a, w) => a + w[3], 0) + SWELL_RIDE.reduce((a, r) => a + r[1], 0) * .5;

/** Extra numbers of the sea's points: how much of the long waves reach here, how open it is to the swell, and to the short waves; and the lift of the wash on a beach. */
const MOVE = /* wgsl */ `
/** A gentle sine: its height, and its slope along x and z. */
fn @sine(a: vec4f, q: vec2f, t: f32) -> vec3f {
  let ph = a.z * dot(q, a.xy) - a.w * t;
  return vec3f(sin(ph), cos(ph) * a.z * a.xy);
}
/** One train of cusped waves that lean forward, wander along their crests and come in sets: height and slope. Where its set is calm it stops after two sines. */
fn @train(j: f32, a: vec4f, q: vec2f, t: f32) -> vec3f {
  let al = dot(q, a.xy) * a.z;
  let uk = dot(q, vec2f(-a.y, a.x)) * a.z;
  let wa = al * .13 + j * 1.9;
  let w1 = sin(wa);
  let sa = uk * .37 - 2.0 * w1 + (al - .5 * a.w * t) * .23 + j * 1.3;
  let s = sin(sa);
  if (s <= -.1) { return vec3f(0.0); }
  let pa = uk * .35 + 1.7 * w1 + j * 2.3;
  let pb = uk * .83 + al * .21 + j * 5.1;
  var c = fract((al - a.w * t + 1.6 * sin(pa) + .6 * sin(pb)) * .15915494 + .5) - .5;
  c -= select(0.0, 1.0, c > .34);
  let k = select(-.757576, 1.470588, c > 0.0);
  let r = 1.0 - 2.0 * c * k;
  let w2 = cos(wa) * .13;
  let ca = 1.6 * cos(pa);
  let cb = .6 * cos(pb);
  let u = min((s + .1) / .8, 1.0);
  let sets = u * u * (3.0 - 2.0 * u);
  // (its slope first along the train, then across it)
  let d = 7.5 * u * (1.0 - u) * cos(sa) * (r * r - .3333) * vec2f(.23 - 2.0 * w2, .37)
    - sets * 4.0 * r * k * .15915494 * vec2f(1.0 + 1.7 * ca * w2 + .21 * cb, .35 * ca + .83 * cb);
  return vec3f(sets * (r * r - .3333), (d.x * a.xy + d.y * vec2f(-a.y, a.x)) * a.z);
}
/** The swell's height over the still sea, and its slope along x and z. */
fn @swell(q: vec2f, k: vec4f, t: f32) -> vec3f {
  return (${WAVES.map((w, i) => `${n(w[3])} * @sine(vec4f(${[w[0], w[1], waveK(i), waveW(i)].map(n).join(', ')}), q, t)`).join('\n    + ')}) * k.x
    + (${SWELL_RIDE.map(([j, h]) => `${n(h)} * @train(${n(j)}, vec4f(${swellTab(j).map(n).join(', ')}), q, t)`).join(' + ')}) * k.y
    + (${SHORT.map((h, j) => `${n(h)} * @train(${n(j)}, vec4f(${swellTab(j).map(n).join(', ')}), q, t)`).join(' + ')}) * k.z
    + vec3f(${n(SHORT.reduce((a, h) => a + h, 0) * (LIFT - 2 / 3))} * k.z + k.w, 0.0, 0.0);
}`;
/**
 * The swell as the room paints it: of its ladder of trains, 5 to 570 m long, the two that suit the distance, and near the eye the three that the water
 * stands on. `walk`: one train at a place: cycles from the crest (-.66 behind it to .34 ahead), its set's strength here, radians along the crest, which crest.
 * `crest`: the white water of a breaking one: how much, how far behind its front, how soft the edge is.
 */
const LADDER = /* wgsl */ `
const @SWELLS = array<vec4f, ${SWELL_N}>(${Array.from({ length: SWELL_N }, (_, j) => `vec4f(${swellTab(j).map(n).join(', ')})`).join(', ')});
fn @walk(a: vec4f, fj: f32, q: vec2f, t: f32) -> vec4f {
  let al = dot(q, a.xy) * a.z;
  let uk = dot(q, vec2f(-a.y, a.x)) * a.z;
  let w1 = sin(al * .13 + fj * 1.9);
  let ph = (al - a.w * t + 1.6 * sin(uk * .35 + 1.7 * w1 + fj * 2.3) + .6 * sin(uk * .83 + al * .21 + fj * 5.1)) * .15915494 + .5;
  let c = fract(ph) - .5;
  return vec4f(c - select(0.0, 1.0, c > .34), smoothstep(-.1, .7, sin(uk * .37 - 2.0 * w1 + (al - .5 * a.w * t) * .23 + fj * 1.3)), uk, floor(ph));
}
fn @crest(c: f32, e: f32, g: f32, lobe: f32, tail: f32) -> vec3f {
  let b = -c / max(g, .001);
  return vec3f((1.0 - smoothstep(-e, e, c - lobe * g)) * (1.0 - smoothstep(tail - .06, tail, b)), b, e / max(g, .05));
}`;
const CHOP = /* wgsl */ `
/** Wavelets: three crossing trains with peaked crests. The slope, and the height from 0 to 1. */
fn @chop(q: vec2f, t: f32) -> vec3f {
  let ph = vec3f(2.1 * dot(q, vec2f(.8, .6)) - 2.0 * t, 3.3 * dot(q, vec2f(.94, -.34)) - 2.6 * t + 1.7, 5.3 * dot(q, vec2f(.33, .94)) - 3.2 * t + 4.1);
  let c = .5 + .5 * sin(ph);
  let g = c * cos(ph) * vec3f(.5, .3, .2);
  return vec3f(dot(g, vec3f(.8, .94, .33)), dot(g, vec3f(.6, -.34, .94)), dot(c * c, vec3f(.5, .3, .2)));
}`;
/** How far the Maelstrom's bowl lies under the still sea, and how steeply it falls to the middle. The sheet has its shape (src/sea-mesh.ts). */
const BOWL = /* wgsl */ `
fn @bowl(mr: f32) -> vec2f {
  let k = clamp((${n(M.rOuter)} - mr) / ${n(M.rOuter - M.rWall)}, 0.0, 1.0);
  return vec2f(${n(M.dishDepth)} * pow(k, 2.2), ${n(M.dishDepth * 2.2 / (M.rOuter - M.rWall))} * pow(k, 1.2));
}
/** One of its ridges, a wave that breaks inward on a spiral: c runs -.5 to .5 across it, 0 on its crest; g is its strength, teeth the feathers combed out behind it. */
fn @ridge(c: f32, e: f32, g: f32, teeth: f32) -> f32 {
  let b = -c / max(g, .001);
  let core = 1.0 - smoothstep(.07, .07 + e / max(g, .05), b - (teeth - .5) * .06);
  let thr = mix(.36, .9, clamp((b - .05) / .5, 0.0, 1.0));
  return (1.0 - smoothstep(0.0, e, c)) * max(core, (1.0 - smoothstep(.5, .56, b)) * smoothstep(thr - .05, thr + .05, teeth) * .95) * step(.02, g);
}`;
/** Sunlit sand as it looks from afar through shallow water and through deep. */
const BED = [srgb(0xc4dcb0), srgb(0x2a8fa0)];
const COL = { shore: srgb(0x9ff5e3), shallow: srgb(0x35d9c9), mid: srgb(0x1396c9), deep: srgb(0x0b4fa6) };

export const sea = raw({
  name: 'sea', extra: ['aSea'], textures: ['noise', 'shore', 'foam'], maxOffset: 2,
  code: MOVE + CHOP + BOWL + LADDER + piece('undo') + piece('haze') + /* wgsl */ `
fn move_sea(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(0.0, @swell(v.pos.xz, v.extra, v.time).x, 0.0); }
/** A sheet of wash: x metres out from its front, w how deep its lace runs, line how thick its edge is. */
fn @sheet(x: f32, w: f32, line: f32, px: f32, lace: f32) -> f32 {
  // (holes open behind the edge until threads are left, and the threads go as one, by their own thinning)
  let k = clamp(x / w, 0.0, 1.0);
  let thr = mix(.3, .8, sqrt(k));
  let e = .05 + px * .35;
  return smoothstep(-px, px, x) * max(1.0 - smoothstep(line, line + .03 + px, x), (1.0 - smoothstep(.6, 1.0, k)) * smoothstep(thr - e, thr + e, lace) * .95);
}
fn surface_sea(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos.xz;
  let t = p.time;
  let V = p.view;
  let sun = ${v3(DAY.towards)};
  let vy = max(abs(V.y), .02);
  let gx = p.ddx_pos.xz;
  let gy = p.ddy_pos.xz;
  let px = p.dist * .0014;
  let far = step(300.0, p.dist);

  // how deep the still water is here, how the bed falls away, and what stands in it close by
  let uv = (q + 280.0) / 560.0;
  let sh = ws_tex(m, $shore, uv, vec2f(0.0), vec2f(0.0));
  let depth = sh.r * sh.r * 24.0;
  // metres out from the still waterline, under 0 up the sand; and how steep the beach is
  let off = sh.g * 14.0 - 4.0;
  let fall = p.col.r;
  let run = select(depth, off * fall, off < 0.0);
  let nz = ws_tex(m, $noise, q * .043 + t * vec2f(.011, .007), gx * .043, gy * .043).rgb;
  let big = ws_tex(m, $noise, q * .0037 + t * vec2f(.0011, -.0007), gx * .0037, gy * .0037).rgb;
  // (each of these pictures only where it shows: one look into a picture is a dozen reads)
  var wind = vec2f(0.0);
  if (depth > 2.0 || sh.a > .55) { wind = ws_tex(m, $noise, vec2f(dot(q, vec2f(.8, .6)) * .008 - t * .03, dot(q, vec2f(-.6, .8)) * .06), vec2f(dot(gx, vec2f(.8, .6)) * .008, dot(gx, vec2f(-.6, .8)) * .06), vec2f(dot(gy, vec2f(.8, .6)) * .008, dot(gy, vec2f(-.6, .8)) * .06)).gb; }

  // the Maelstrom: how near its middle, and its bowl's own depth and fall, which are no wave's
  let mp = q - vec2f(${n(M.x)}, ${n(M.z)});
  let mr = max(length(mp), 1.0);
  let bowl = @bowl(mr);
  // the swell as the mesh stands: its height, and the lean of its faces
  let wh = select((p.pos.y + bowl.x - ${n(SEA)} - p.extra.w) / ${n(AMP)}, (nz.g - .5) * .5 + (big.r - .5) * .4, far > .5);
  // (their lean is worked out where it is seen: by the mesh's own triangles near water was blue polygons)
  var lean = vec2f(0.0);
  if (p.dist < 220.0) {
    lean = clamp(@swell(q, p.extra, t).yz, vec2f(-.5), vec2f(.5)) * (1.0 - smoothstep(120.0, 220.0, p.dist));
  }
  let vd = normalize(V.xz + vec2f(1e-5));

  // wavelets sized to the eye: some three metres at the bow, long dashes far off
  let lv = clamp(max(.45 * log2(p.dist / sqrt(vy) * .05) - .7, log2(p.dist * .00107 / vy)), -1.0, 6.0);
  let l0 = floor(lv);
  let sA = exp2(-l0);
  let warp = (ws_tex(m, $noise, q * (sA * .029) + .37, gx * (sA * .029), gy * (sA * .029)).rg - .5) * 1.6;
  let coarser = smoothstep(.3, .7, lv - l0);
  var ch = vec3f(0.0);
  if (coarser < 1.0) { ch += @chop(q * sA + warp, t * sqrt(sA)) * (1.0 - coarser); }
  if (coarser > 0.0) { ch += @chop(q * (sA * .5) + warp, t * sqrt(sA * .5)) * coarser; }

  // the painted swell: its height here, the lean of its faces, the band of lit water under a crest that a low eye sees, and the white water found
  let armK = 1.0 - smoothstep(${n(M.rWall)}, 128.0, mr);
  let low = 1.0 - smoothstep(7.0, 24.0, p.pos.y + V.y * p.dist - ${n(SEA)});
  let gust = wh * .9 + (big.r - .5) * 1.3 + (big.b - .5) * .9 + (nz.r - .5) * .2;
  let cg = smoothstep(.33, .51, gust) * smoothstep(2.0, 9.0, depth) * (1.0 - .4 * smoothstep(40.0, 150.0, p.dist) * smoothstep(.15, .45, vy));
  let swK = smoothstep(.4, 6.0, depth) * smoothstep(${n(M.rOuter * .8)}, ${n(M.rOuter * 1.5)}, mr) * (1.0 - far);
  let nearR = 1.0 - smoothstep(90.0, 150.0, length(V.xz) * p.dist);
  let gR = p.extra.y * nearR * low * (1.0 - armK);
  let tail = mix(.42, .28, low);
  var swH = 0.0;
  var band = 0.0;
  var gr = vec2f(0.0);
  var fm = vec3f(0.0);
  if (swK > 0.0) {
    let sL = clamp(max(log2(p.dist * ${n(.001 * 4.5 / SWELL_L0)} / max(abs(V.y), .004)), .5 * log2(p.dist / 60.0)) * ${n(1 / Math.log2(SWELL_RATIO))}, 0.0, ${n(SWELL_N - 4)});
    let sF = fract(sL);
    var share = .67 * exp2((-sF - 2.0) * ${n(Math.log2(SWELL_RATIO))});
    for (var i = 1; i < 4; i++) {
      share *= ${n(SWELL_RATIO)};
      let j = i32(sL) + i;
      let a = @SWELLS[j];
      // (how much of a wave one pixel spans across its crests: a train too fine to draw is left out)
      let fw = a.z * .15915494 * (abs(dot(a.xy, gx)) + abs(dot(a.xy, gy)));
      let amp = share * clamp(select(select(1.0, 2.0 * sF - 1.0, i == 3), 1.0 - 2.0 * sF, i == 1), 0.0, 1.0) * clamp((.26 - fw) * 8.3, 0.0, 1.0);
      let own = 1.0 - select(0.0, nearR * step(.02, gR), j >= ${SWELL_RIDE[0][0]} && j <= ${SWELL_RIDE[SWELL_RIDE.length - 1][0]});
      if (amp * own <= 0.0) { continue; }
      let s = @walk(a, f32(j), q, t);
      let k = select(.757576, 1.470588, s.x > 0.0);
      let x = s.x * k;
      let r = 1.0 - 2.0 * abs(x);
      swH += amp * s.y * (r * r - .3333) * own;
      gr -= a.xy * (sign(x) * r * k * s.y * amp * own);
      let large = min(amp * 2.6, 1.0);
      let side = dot(a.xy, vd);
      let bx = x * sign(side);
      band = max(band, smoothstep(.01, .04, bx) * (1.0 - smoothstep(.07, .19, bx)) * smoothstep(.3, .8, s.y) * smoothstep(.1, .5, abs(side)) * (1.0 - smoothstep(.03, .07, fw)) * large);
      // (a crest breaks in short lengths with whole water between)
      let wob = sin(s.z * .47 + s.w);
      let g = cg * swK * smoothstep(.3, .75, s.y) * large * smoothstep(-.25, .45, abs(fract(s.z * .3 + s.w * .38 + .24 * wob) - .5) * 4.0 - 1.0);
      if (g > .02) {
        let f = @crest(s.x, fw * 1.2, g, .012 + .05 * abs(sin(s.z * 2.6 + s.w * 2.4 + .8 * wob)), tail);
        if (f.x > fm.x) { fm = f; }
      }
    }
    // (near the eye the trains that the water itself stands on break where they are tall, in patches some metres long)
    if (gR > .02 && cg > .02) {
      for (var i = 0; i < ${SWELL_RIDE.length}; i++) {
        let j = i + ${SWELL_RIDE[0][0]};
        let a = @SWELLS[j];
        let s = @walk(a, f32(j), q, t);
        let um = s.z / a.z;
        let wob = sin(um * .11 + s.w);
        let g = cg * .8 * smoothstep(.3, .75, ${`vec3f(${SWELL_RIDE.map(([, h]) => n(h)).join(', ')})`}[i] * s.y * nearR * low) * swK * smoothstep(-.3, .4, abs(fract(um * .085 + s.w * .38 + .3 * wob) - .5) * 4.0 - 1.0 + (nz.g - .5) * .8);
        if (g > .02) {
          let f = @crest(s.x, a.z * .15915494 * (abs(dot(a.xy, gx)) + abs(dot(a.xy, gy))) * 1.2, min(g * 1.3, 1.0), (.15 + .6 * abs(sin(um * .35 + s.w * 2.4 + .8 * wob))) * a.z * .15915494, tail);
          if (f.x > fm.x) { fm = f; }
        }
      }
    }
    swH *= swK;
    gr *= swK;
    band *= swK * low;
  }

  // the colour, by depth
  let d1 = smoothstep(.02, .6, depth);
  let d2 = smoothstep(1.6, 8.0, depth);
  let d3 = smoothstep(7.0, 14.0, depth);
  let shallow = mix(${COL.shallow}, vec3f(.02, .5, .6), .72);
  let deepC = mix(${COL.deep}, vec3f(.006, .125, .55), .7);
  var c = mix(mix(${COL.shore}, shallow, .82), shallow, d1) * (1.0 + .14 * smoothstep(.03, .5, depth) * (1.0 - smoothstep(.9, 4.6, depth)));
  c = mix(mix(c, ${COL.mid}, d2), deepC, d3);

  // the Maelstrom's bowl: dark teal at the rim, lit green at the throat, and seven ridges wound inward with the current
  let maelK = 1.0 - smoothstep(${n(M.rWall)}, ${n(M.rOuter * 1.2)}, mr);
  var mael = 0.0;
  if (armK > 0.0) {
    c = mix(c, mix(vec3f(.004, .15, .2), vec3f(.05, .7, .58), maelK * maelK * maelK * maelK), smoothstep(0.0, .3, maelK));
    let fp = length(abs(gx) + abs(gy));
    let lzg = 1.0 - ws_tex(m, $foam, q * min(sA, 1.0) * .16 + (nz.rg - .5) * .08, gx * min(sA, 1.0) * .16, gy * min(sA, 1.0) * .16).a;
    let lr = log(mr);
    let th = atan2(mp.y, mp.x);
    // the far side leans at the eye and is lit through, the near side leans away and is in its own shade
    let bank = -dot(mp / mr, vd) * pow(clamp((${n(M.rOuter)} - mr) / ${n(M.rOuter - M.rWall)}, 0.0, 1.0), 1.2) + (nz.r - .5) * .08;
    let be = clamp(fp * .03, .006, .1);
    c = mix(c, c * vec3f(.5, .62, .86), (1.0 - smoothstep(-.52 - be, -.52 + be, bank)) * .75);
    c = mix(c, c * vec3f(.72, .82, .95), (1.0 - smoothstep(-.4, -.08, bank)) * .6);
    c = mix(c, vec3f(.02, .5, .36), smoothstep(.1, .5, bank) * .5);
    c = mix(c, vec3f(.12, .8, .52), smoothstep(.58 - be, .58 + be, bank) * .55);
    let sp = (7.0 * th - 14.0 * lr + t * .9 + (nz.r - .5) * .9 + (big.g - .5) * 2.4) * .15915494;
    let nr = floor(sp + .5);
    let cr = sp - nr;
    let hs = fract(sin((nr - 7.0 * floor(nr / 7.0)) * 12.9898 + 1.7) * 43758.5453);
    // each ridge swells and dies along its length, on its own beat
    let g = min((.25 + 1.25 * armK * armK) * smoothstep(0.0, .1, armK) * smoothstep(-.55, .5, sin(th * 2.0 + hs * 6.2832 + lr * 3.0 + t * .25)) * (.75 + .5 * hs), .8);
    // (whole turns of the picture round the circle, and its coarseness by hand: no seam where the angle wraps)
    let turn = th * .15915494 + t * .03;
    let tg = vec2f(fp * 3.1 / mr, 0.0);
    let teeth = ws_tex(m, $noise, vec2f(turn * 3.0 + hs, lr * 4.6), tg, tg.yx).r * .62 + ws_tex(m, $noise, vec2f(turn * 8.0, lr * 13.0 + hs), tg * 2.8, tg.yx * 2.8).g * .5;
    mael = @ridge(cr - ((lzg - .4) * .07 + max(teeth - .6, 0.0) * .16) * g, fp * 2.49 / mr, g, teeth);
    // spray flung inward off the fronts, and threads of foam along the turn between them
    let torn_ = lzg + (nz.b - .5) * .16;
    mael = max(mael, smoothstep(.84, .9, torn_ + (teeth - .5) * .3) * smoothstep(0.0, .012, cr) * (1.0 - smoothstep(.03, .085, cr)) * min(g * 2.0, 1.0) * .92);
    c = mix(c, c * vec3f(.34, .48, .8), smoothstep(0.0, .04, cr) * (1.0 - smoothstep(.1, .36, cr)) * .9 * min(g * 1.4, 1.0));
    c = mix(c, vec3f(.16, .8, .84), (1.0 - smoothstep(0.0, .5, -cr)) * step(cr, 0.0) * .66 * min(g * 1.4, 1.0));
    let thread = ws_tex(m, $noise, vec2f(turn * 5.0 - lr * 1.6, lr * 21.0 + hs * 3.0), tg * 1.4, tg.yx * 1.4).b;
    let te2 = clamp(fp * 30.0 / mr, .01, .12);
    mael = max(mael, smoothstep(.74 - te2, .74 + te2, thread + (teeth - .5) * .2) * smoothstep(.3, .75, armK) * step(cr, 0.0) * (1.0 - smoothstep(.2, .45, -cr)) * min(g * 2.0, 1.0) * .7);
    c = mix(c, vec3f(.42, .92, .9), (1.0 - smoothstep(${n(M.rWall)}, ${n(M.rWall + 5)}, mr)) * (.45 + .4 * smoothstep(.45, .7, teeth)));
    // (behind a front the white water is full of holes; the lip itself is whole)
    mael *= mix(1.0, smoothstep(.22, .3, torn_), smoothstep(.015, .06, -cr) * step(${n(M.rWall + 1.5)}, mr));
    mael = max(mael, (1.0 - smoothstep(${n(M.rWall + .2)}, ${n(M.rWall + 1.1)}, mr + (teeth - .5) * 1.6)) * .95);
  }

  // the surface in flat shapes: crests and faces that look away light, hollows and faces that look here dark
  let tone = (wh * 1.1 + dot(lean, vd) * 2.6 - dot(lean, sun.xz) * 1.2) + swH * mix(2.2, 2.8, low) + dot(gr, vd) * .4 - dot(gr, sun.xz) * .25
    + (dot(ch.xy, vd) - dot(ch.xy, sun.xz) * .45 + (nz.g - .5) * .06) * mix(.55, .42, swK);
  let te = clamp(.03 + p.dist * .0006, .03, .2);
  let hi = smoothstep(.15 - te, .15 + te, tone);
  let hi2 = smoothstep(.38 - te, .38 + te, tone);
  let lo = 1.0 - smoothstep(-.17 - te, -.17 + te, tone);
  let lo2 = 1.0 - smoothstep(-.36 - te, -.36 + te, tone);
  let much = (.3 + .7 * smoothstep(.6, 5.0, depth)) * mix(1.0, .6, smoothstep(60.0, 400.0, p.dist));
  c *= mix(vec3f(1.0), mix(vec3f(.55, .7, .92), vec3f(.4, .55, .86), low), (lo * mix(.6, .5, low) + lo2 * mix(.3, .34, low)) * much);
  c = mix(c, mix(shallow, mix(deepC, ${COL.mid}, .62) * 1.18, d2), (hi * mix(.2, .3, low) + hi2 * mix(.2, .32, low)) * much);
  // light through the high water: under each crest, on the side one sees, a band the sun shines through
  c = mix(c, mix(shallow, vec3f(0.0, .62, .7), .4), band * .78);
  c *= (.9 + .14 * smoothstep(-.35, .35, wh)) * ${v3(mix3([1, 1, 1], DAY.sun, .4))};
  c += smoothstep(.62, .8, wind.x) * smoothstep(.45, .65, big.g) * .06 * smoothstep(6.0, 20.0, depth);

  // the sky lies thinly on it, and each wavelet throws the sun back or doesn't
  let nn = normalize(vec3f(-gr.x * .4 - ch.x * .16 - lean.x * .5, 1.0, -gr.y * .4 - ch.y * .16 - lean.y * .5));
  let f0 = 1.0 - max(dot(nn, V), 0.0);
  let fres = f0 * f0 * f0 * f0;
  let R = reflect(-V, nn);
  c = mix(c, mix(${v3(DAY.seaHorizon)}, ${v3(DAY.seaZenith)}, clamp(R.y * 1.5 + .3, 0.0, 1.0)), fres * (.05 + .24 * hi));
  let glint = dot(reflect(-V, normalize(vec3f(-gr.x * .4 - lean.x - ch.x * .7, 1.0, -gr.y * .4 - lean.y - ch.y * .7))), sun);
  c += ${v3(DAY.sun)} * (smoothstep(.984, .992, glint) * 1.55 * (1.0 - far));

  // the net of light on the bed, seen through clear water
  let bed = q - V.xz / max(V.y, .3) * depth * .7 + ch.xy * .2 + (nz.rg - .5) * 1.1;
  let fine = 1.0 - smoothstep(35.0, 80.0, p.dist);
  let ns = mix(.043, .11, step(.5, fine));
  var nt = vec4f(1.0);
  if (depth > .1 && depth < 8.0) { nt = ws_tex(m, $foam, bed * ns, gx * ns, gy * ns); }
  c += vec3f(.92, 1.0, .9) * ((1.0 - select(smoothstep(.03, .11, nt.b), smoothstep(.012, .055, nt.r), fine > .5)) * mix(.3, .38, step(.5, fine)) * smoothstep(.1, .6, depth) * (1.0 - smoothstep(3.5, 8.0, depth)));

  // foam, each with its cause. Its lace is a net of threads round holes, thinned here and there by a slow field
  let zA = min(sA, 1.0) * .16;
  var lace = 0.0;
  if (fm.x > 0.0 || off < 7.5 || sh.b < .35 || sh.a > .55) { lace = 1.0 - ws_tex(m, $foam, q * zA + (nz.rg - .5) * .08, gx * zA, gy * zA).a + (nz.b - .5) * .16; }
  // whitecaps: a crest that breaks in a gust, solid at its front; behind it holes open until only threads are left
  let core = mix(.012, .02, low);
  let left = mix(mix(.36, .2, low), mix(.84, .74, low), clamp((fm.y - core) / (tail - .07), 0.0, 1.0));
  var foam = fm.x * max(1.0 - smoothstep(core, core + fm.z, fm.y), smoothstep(left - .04, left + .04, lace + (wind.y - .5) * .5 * (1.0 - low)) * .94);
  // three sheets of wash that run up the sand and slide back
  var out = off + (nz.r - .5) * .5;
  if (off < 7.5) { out -= ws_tex(m, $foam, q * .033 + vec2f(t * .004, 0.0), gx * .033, gy * .033).r * .75; }
  let reach = min(.12 / fall, 2.6);
  let tau = t * .8 + big.r * 12.0 + nz.g * 3.0;
  let f1 = -reach * (.05 + .68 * (.5 + .5 * sin(tau))) + .2 * (nz.g - .5);
  let f2 = f1 + 1.0 + .45 * reach + .5 * sin(tau - 1.3);
  let f3 = f2 + 1.3 + .7 * sin(tau * .83 - 2.6);
  let near = (1.0 - smoothstep(6.0, 9.5, out)) * step(run, 3.4);
  if (off < 7.5 && near > 0.0) { foam = max(foam, near * max(max(@sheet(out - f1, 1.25, max(.11, px * 3.0), px, lace), @sheet(out - f2, .8, max(.055, px * 2.2), px, lace + .06) * .92), @sheet(out - f3, .5, max(.04, px * 1.6), px, lace + .12) * .85)); }
  // a collar of foam on what stands in the sea, deepest where the swell strikes it, and lace in its lee
  let cd = sh.b * 12.0;
  let hit = smoothstep(.04, .5, 1.0 - sh.a * 2.0);
  let beat = clamp(.45 + wh * 1.5 + .3 * sin(t * 1.3 + big.r * 9.0), 0.0, 1.0);
  let e0 = .04 + hit * (.2 + .5 * beat) * (.45 + 1.1 * lace) + px;
  let e1 = e0 + .3 + hit * (.7 + beat);
  let thr = mix(.2, .78, clamp((cd - e0) / (e1 - e0), 0.0, 1.0));
  let lee = max(sh.a * 2.0 - 1.0, 0.0) * (1.0 - smoothstep(.55, .9, sh.b));
  foam = max(foam, smoothstep(.05, .3, depth) * max(max(1.0 - smoothstep(e0, e0 + .06 + px, cd), (1.0 - smoothstep(e1 - .15, e1, cd)) * smoothstep(thr - .04, thr + .04, lace) * .95), smoothstep(.14, .26, lee * (.4 + 1.2 * wind.y)) * smoothstep(.5, .6, lace) * .8));
  foam = max(foam, mael);
  c = mix(c, ${v3(mix3([.93, .98, 1], DAY.sun, .25).map((v) => v * 1.05))}, foam);

  // clear over the shoals, the bed showing through; closing with depth, for good from 300 m on, where the bed under deep water is left out; wet sand above the wash
  let wet = (1.0 - smoothstep(f1 - .06 - px, f1, out)) * (1.0 - smoothstep(.2, .5, fall)) * (1.0 - foam);
  c = mix(c, vec3f(.2, .17, .16), wet);
  var a = mix(.1 + .52 * smoothstep(.02, 1.0, depth) + .28 * smoothstep(.9, 4.6, depth), .97 + .03 * far, d3);
  a = max(mix(max(a, fres * .8), .42 * smoothstep(-.14, -.06, run), wet), foam) * smoothstep(-.13, -.08, run);
  // far away nothing shows through any more: the bed is left out there, and the water wears its colour
  let shut = smoothstep(220.0, 370.0, p.dist) * step(-.08, run);
  c = mix(c, mix(mix(${BED[0]}, ${BED[1]}, smoothstep(.6, 5.0, depth)), c, clamp(a, 0.0, 1.0)), shut);
  a = mix(a, 1.0, shut);
  return Surface(@undo(@haze(c, p.air, p), c, p, z), a, nn, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** The same surface from below: a window onto the sky overhead, deep water mirrored round it, wavelets as bright dashes. */
export const under = raw({
  name: 'under', extra: ['aSea'], textures: ['noise'], maxOffset: 2,
  code: MOVE + CHOP + piece('undo') + piece('haze') + piece('veil_sea') + /* wgsl */ `
fn move_under(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(0.0, @swell(v.pos.xz, v.extra, v.time).x, 0.0); }
fn surface_under(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let q = p.pos.xz;
  let vy = max(abs(p.view.y), .02);
  let lv = clamp(max(.45 * log2(p.dist / sqrt(vy) * .05) - .7, log2(p.dist * .00107 / vy)), -1.0, 6.0);
  let sA = exp2(-floor(lv));
  let warp = ws_tex(m, $noise, q * (sA * .029) + .37, p.ddx_pos.xz * (sA * .029), p.ddy_pos.xz * (sA * .029)).rg - .5;
  let ch = @chop(q * sA + warp * 1.6, p.time * sqrt(sA));
  let nz = ws_tex(m, $noise, q * .043 + p.time * vec2f(.011, .007), p.ddx_pos.xz * .043, p.ddy_pos.xz * .043).rg;
  let nn = normalize(vec3f(-ch.x * .3, 1.0, -ch.y * .3));
  let c = max(-dot(p.view, nn), 0.0);
  let sky = ${v3(mix3(DAY.seaHorizon, DAY.seaZenith, .5).map((v) => v * 1.25))};
  var o = mix(${v3(mix3(WATER.deep.map((v) => v * 1.6), WATER.shallow, .22))}, mix(${v3(WATER.shallow.map((v) => v * 1.1))}, sky, .25), smoothstep(.65, .73, c) * .7);
  let h = ch.z * .7 + .12 + (nz.r - .5) * .6 + (nz.g - .5) * .4 + warp.x * .5;
  // the sun through the water: a pool of light round where it stands
  let s1 = max(dot(normalize(-p.view * .75 + vec3f(0.0, .3, 0.0)), ${v3(DAY.towards)}), 0.0);
  let s2 = s1 * s1 * s1 * s1;
  let pool = s2 * s2 * s2;
  o = mix(o, mix(${v3(WATER.shallow.map((v) => v * 1.2))}, sky, .2), smoothstep(.36, .48, h) * .45) + ${v3(DAY.sun)} * (.35 * smoothstep(.15, .7, pool));
  o = mix(o, mix(vec3f(.8, .97, 1.0), vec3f(1.0), pool), smoothstep(.54, .66, h) * (.62 + .38 * pool));
  return Surface(@veil(o, vec3f(0.0), p, z), 1.0, vec3f(0.0, -1.0, 0.0), 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/**
 * The Maelstrom's throat: a wall of standing water, pale at the lip and deep below, in three flat values by how it faces the eye, wound with strokes
 * of white water that the spin drags round and down (the room: makeWaterWall). Its inner side stands in the open air, its outer side in the sea and in the Dry Deep.
 * uv: once round, and 0 at the lip to 1 at the foot. It is drawn from both sides and cut to the one its place looks at, so that it shares a group with
 * the leaves: the zone's eight groups are full.
 */
export const throat = raw({
  name: 'throat', textures: ['noise', 'mood'], maxOffset: .5, params: { place: 0 },
  code: piece('undo') + piece('haze') + piece('veil_sea').replaceAll('@veil(', '@veil_sea(') + piece('mood') + piece('veil_deep').replaceAll('@veil(', '@veil_deep(') + /* wgsl */ `
fn move_throat(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let d = v.pos.xz - vec2f(${n(M.x)}, ${n(M.z)});
  return vec3f(d.x, 0.0, d.y) * (.012 * sin(v.uv.x * 31.415927 + v.time * 1.7 + v.uv.y * 9.0) * step(.02, v.uv.y) * step(v.uv.y, 1.0));
}
fn @h1(k: f32) -> f32 { return fract(sin(k * 127.1 + 3.7) * 43758.5453); }
/** Strokes on so many helices: pitch turns of winding down the wall, len strokes along it, w half the width of one. */
fn @strokes(uv: vec2f, px: f32, t: f32, lanes: f32, pitch: f32, len: f32, w: f32, speed: f32, tear: f32) -> f32 {
  let h = uv.x * lanes + (uv.y * pitch - t * speed) * lanes;
  let l = floor(h);
  // (counted round, so no seam shows where the turn begins)
  let lane = l - lanes * floor(l / lanes);
  let r = @h1(lane + lanes * 3.0);
  let v = uv.y * len * (.7 + .6 * r) - t * speed * (1.0 + r) * 2.0 + r * 9.0;
  let k = floor(v);
  let u = v - k;
  let r2 = @h1(lane * 7.3 + k * 13.7);
  let wid = w * smoothstep(0.0, .08, u) * pow(1.0 - u, 1.1) * step(r2, .62) * (.5 + r2 * 1.4) * (.55 + .9 * tear);
  let e = clamp(px * lanes * .8, .004, .2);
  return 1.0 - smoothstep(wid - e, wid + e, abs(h - l - .5 + (r - .5) * .4));
}
fn surface_throat(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = p.time;
  let eye = p.pos + p.view * p.dist;
  let over = step(${n(SEA - M.dishDepth)}, eye.y);
  // the turn from the place itself, and how much of it a pixel spans: across the picture's own seam nothing jumps
  let mid = p.pos.xz - vec2f(${n(M.x)}, ${n(M.z)});
  let r = max(length(mid), 1.0);
  let uv = vec2f(atan2(mid.y, mid.x) * .15915494 + .5, p.uv.y);
  let px = (length(p.ddx_pos.xz) + length(p.ddy_pos.xz)) / r * .15915494;
  let py = (abs(p.ddx_pos.y) + abs(p.ddy_pos.y)) * ${n(1 / (SEA - M.dishDepth - M.floorY))};
  let nn = ws_tex(m, $noise, vec2f(uv.x * 6.0 + uv.y * 2.0, uv.y * 9.0 - t * .2), vec2f(px * 6.0, 0.0), vec2f(0.0, py * 9.0)).r;
  let depth = ${n(SEA)} - p.pos.y;
  var base = mix(mix(vec3f(.07, .66, .74), vec3f(.14, .78, .82), over), vec3f(.02, .3, .66), smoothstep(10.0, mix(40.0, 62.0, over), depth));
  base = mix(base, vec3f(.01, .1, .34), smoothstep(40.0, 95.0, depth));
  let face = abs(dot(mid / r, normalize(eye.xz - vec2f(${n(M.x)}, ${n(M.z)}) + vec2f(1e-3)))) + (nn - .5) * .16;
  let fe = clamp(px * 8.0, .01, .1);
  var c = base * (.74 + .16 * smoothstep(.42 - fe, .42 + fe, face) + .14 * smoothstep(.82 - fe, .82 + fe, face));
  c = mix(c, mix(base, vec3f(.3, .9, .92), .5), @strokes(uv, px, t, 9.0, .42, 3.2, .34, .05, nn) * .6);
  let white = max(@strokes(uv, px, t, 9.0, .42, 3.2, .2, .05, nn), max(@strokes(uv, px, t, 17.0, .55, 4.6, .19, .07, nn), @strokes(uv, px, t, 29.0, .3, 6.4, .15, .09, 1.0 - nn)));
  // bands of broken water round it, closer set the deeper they go
  let cb = log2(depth + 6.0) * 5.0 + uv.x * 2.0 - t * .35 + (nn - .5) * .7;
  let ce = clamp(py * ${n((SEA - M.dishDepth - M.floorY) * 7.2)} / (depth + 6.0) + px * 2.4, .02, .3);
  let churn = (1.0 - smoothstep(.1 - ce, .1 + ce, abs(fract(cb) - .5) - .37)) * smoothstep(8.0, 20.0, depth) * smoothstep(.5, .66, nn + .25 * sin(uv.x * 37.699112 + cb * 2.0));
  c = mix(mix(c, vec3f(.92, .99, 1.0), white), mix(vec3f(.55, .92, .95), vec3f(.92, .99, 1.0), smoothstep(.55, .75, nn)), churn * .7);
  c = mix(c, vec3f(.95, 1.0, 1.0), (1.0 - smoothstep(.004, .014 + nn * .02, uv.y)) * .85);
  let place = $place;
  let outer = step(.5, place);
  var o = vec3f(0.0);
  if (place < .5) { o = @undo(@haze(c, p.air, p), c, p, z); } else if (place < 1.5) { o = @veil_sea(c, vec3f(0.0), p, z); } else { o = @veil_deep(m, c, vec3f(0.0), p, z); }
  // (the dark floor under it has no other side)
  let here = select(step(0.0, dot(mid, eye.xz - p.pos.xz) * (outer * 2.0 - 1.0)), 1.0, uv.y > .999);
  return Surface(o, here, vec3f(mid / r * (outer * 2.0 - 1.0), 0.0).xzy, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** The sea's floor where it has none: the held-up sheet as a swimmer sees it far below. One swims through it, down into the Dry Deep. */
export const abyss = raw({
  name: 'abyss', code: piece('undo') + piece('haze') + piece('veil_sea') + /* wgsl */ `
fn surface_abyss(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  return Surface(@veil(mix(${v3(WATER.deep)}, vec3f(.3, .8, .85), .2 + .25 * smoothstep(.5, .75, ws_noise2(p.pos.xz * .09 + p.time * .1))), vec3f(0.0), p, z), 1.0, vec3f(0.0, 1.0, 0.0), 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

const RIPPLE = `vec3f(0.0, .9 * sin(v.pos.x * .071 + v.time * .5) * cos(v.pos.z * .063 - v.time * .37) + .5 * sin((v.pos.x + v.pos.z) * .13 + v.time * .8), 0.0)`;
/** What the far points of the Deep's ceiling are painted with: its mean, one colour all over, so that `far_ceiling` can put the whole drawing in its place. */
const CEILING = [.02, .5, .7];
/**
 * The Dry Deep's sky: the sea's underside, held up in long folds with pale seams, and a second net that crosses them. It hangs a hundred metres over
 * the Deep's floor and most of it is seen from further away than a zone's own shaders reach, so it wears the same drawing there (`far`).
 */
export const ceiling = raw({
  name: 'ceiling', textures: ['noise', 'caustic', 'mood'], maxOffset: 1.5,
  code: piece('mood') + /* wgsl */ `
fn move_ceiling(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return ${RIPPLE}; }
fn @N(m: MaterialRow, p: PixelIn, s: f32, o: vec2f) -> vec3f { return ws_tex(m, $noise, p.pos.xz * s + o, p.ddx_pos.xz * s, p.ddy_pos.xz * s).rgb; }
// The air of the place the eye is in, however far away the ceiling is (\`@mood\` takes the place of the surface from 300 m on, for the bake).
fn @air(m: MaterialRow, at: vec2f) -> vec4f {
  let q = clamp((at + ${n(MOOD.half)}) / ${n(MOOD.half * 2)}, vec2f(${n(.5 / MOOD.across)}), vec2f(${n(1 - .5 / MOOD.across)}));
  let t = ws_tex(m, $mood, vec2f((${MOOD.air}.0 + q.x) / ${MOOD.count}.0, q.y), vec2f(0.0), vec2f(0.0));
  return vec4f(t.rgb * t.rgb * ${n(MOOD.most)}, t.a * ${n(MOOD.thick)});
}
// The drawing as it has to reach the eye, less what the engine's haze will add to it.
fn @under(p: PixelIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let q = p.pos.xz;
  let t = p.time;
  let eye = p.pos + p.view * p.dist;
  let cd = min(length(q - eye.xz), 600.0);
  let rec = smoothstep(90.0, 480.0, cd);
  let fq = q + (@N(m, p, .0041, vec2f(t * .0016, 0.0)).rg - .5) * 24.0;
  let fl = vec2f(dot(fq, vec2f(.89, .45)), dot(fq, vec2f(.45, -.89)));
  var u = vec2f(fl.x, fl.y * .5) * .135 - 1.7;
  let w = t * .42;
  u += .9 * vec2f(sin(u.y * .9 + w * .9), cos(u.x * .8 - w * .7));
  u += .5 * vec2f(sin(u.y * 2.1 - w * 1.3), cos(u.x * 1.9 + w * 1.1));
  let cf = 1.0 - min(abs(sin(u.x * 1.2)) * abs(sin(u.y * 1.2)), abs(sin((u.x + u.y) * .85 + w * .4)) * abs(sin((u.x - u.y) * .85)));
  let e = clamp(length(abs(p.ddx_pos) + abs(p.ddy_pos)) * .06, .008, .2);
  let s1 = smoothstep(.58 - e, .58 + e, cf + (@N(m, p, .019, vec2f(.3)).b - .5) * .1);
  let gat = smoothstep(.54, .72, @N(m, p, .0047, vec2f(.63, .18)).b);
  let s3 = smoothstep(.925, .965, cf) * gat;
  let core = smoothstep(mix(.972, .978, rec) - e, mix(.981, .987, rec) + e, cf) * mix(1.0, .4, rec);
  let xq = vec2f(fl.y, fl.x) / vec2f(150.0, 64.0) + .21 + t * vec2f(.0005, -.0008);
  let gx = vec2f(dot(p.ddx_pos.xz, vec2f(.45, -.89)), dot(p.ddx_pos.xz, vec2f(.89, .45))) / vec2f(150.0, 64.0);
  let gy = vec2f(dot(p.ddy_pos.xz, vec2f(.45, -.89)), dot(p.ddy_pos.xz, vec2f(.89, .45))) / vec2f(150.0, 64.0);
  let nx = ws_tex(m, $caustic, xq, gx, gy).r;
  let line = smoothstep(.36, .62, nx) * (1.0 - smoothstep(110.0, 360.0, cd));
  let knot = smoothstep(.82, .97, nx) * max(s1, .4) * (1.0 - rec);
  var c = mix(vec3f(0.0, .4, .68), vec3f(.01, .52, .76), smoothstep(.3, .7, @N(m, p, .0035, vec2f(t * .002, 0.0)).r));
  c = mix(c, vec3f(.03, .66, .84), s1 * mix(1.0, .7, rec));
  c = mix(c, vec3f(.1, .78, .9), smoothstep(.66, .94, cf) * mix(.55, 1.0, gat) * mix(1.0, .6, rec));
  c = mix(c, vec3f(.5, .96, .97), s3 * .7 * mix(1.0, .5, rec));
  c = mix(c, vec3f(.42, .92, .96), line * .8);
  let glow = exp(-length(q - eye.xz - ${`vec2f(${n(DEEP.towards[0] / DEEP.towards[1])}, ${n(DEEP.towards[2] / DEEP.towards[1])})`} * max(p.pos.y - eye.y, 0.0)) * .012);
  c += vec3f(.55, .95, .95) * (core * .8 * mix(.16, .3, gat) + glow * .4) + vec3f(.92, 1.0, 1.0) * (core * mix(.06, .42, gat) + knot * mix(.3, .6, gat) + line * s1 * .25);
  // the sky over a place takes some of that place's own air, its seams still the lightest thing; and a belly has weight, darker to its lowest point
  let f = @air(m, eye.xz);
  let below = smoothstep(2.0, 30.0, p.pos.y - eye.y);
  c = mix(c, f.rgb * (.55 + 1.5 * dot(c, vec3f(.3, .5, .2))), .42 * below);
  c = mix(c, vec3f(.004, .03, .15) + c * vec3f(.1, .16, .3), min(1.0, @sag(q) * 1.5) * .94);
  // the room lets a quarter of its air lie over it
  let air = mix(f.rgb * vec3f(.88, .58, 1.08), f.rgb, smoothstep(-45.0, 12.0, -p.view.y * p.dist));
  c = mix(c, mix(air, c, exp(-p.air * f.a)), .25);
  let k = z.fog.w * max(0.0, p.air - z.sun_dir.w);
  let keep = max(exp(-k * k), z.amb_up.w);
  return (c - z.fog.rgb * (1.0 - keep)) / keep;
}
fn surface_ceiling(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  var c = ${v3(CEILING)};
  if (p.dist <= 300.0) { c = @under(p, m, z); }   // from further away only the bake asks
  return Surface(c, 1.0, vec3f(0.0, -1.0, 0.0), 1.0, vec3f(0.0), 0.0, 1.0);
}
fn far_ceiling(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far { return Far(vec3f(0.0), @under(p, m, z) / ${v3(CEILING)}, 0.0); }`,
});

/**
 * Falling water, rising bubbles and hot air on a tube, and the splash at a fall's foot, which the room codes in uv.y: 2 to 3 the rings on the
 * pool, 4 to 5 the mist, 6 to 7 the crown of spray. Extra: how long the tube is in its own widths, and which way it runs (-1 falls, 1 rises, 2 burns).
 */
export const column = raw({
  name: 'column', extra: ['aLong', 'aWay'], textures: ['noise'],
  code: /* wgsl */ `
fn @n(m: MaterialRow, p: PixelIn, s: vec2f, o: vec2f) -> vec3f { return ws_tex(m, $noise, p.uv * s + o, p.ddx_uv * s, p.ddy_uv * s).rgb; }
fn @foot(p: PixelIn, m: MaterialRow, face: f32) -> vec2f {
  let t = fract(p.uv.y);
  if (p.uv.y < 3.5) {
    let rn = @n(m, p, vec2f(3.0, .5), vec2f(0.0, -p.time * .04)).r;
    let w = fract(t * 2.6 - p.time * .42 + rn * .4);
    let ring = smoothstep(0.0, .1, w) * (1.0 - smoothstep(.2, .36, w)) * (1.0 - t) * smoothstep(.3, .55, rn + .25 * (1.0 - t));
    let churn = (1.0 - smoothstep(0.0, .26 + rn * .2, t)) * smoothstep(.3, .6, rn + .2);
    return vec2f(max(ring * .6, churn * .7) * smoothstep(0.0, .08, t) * (1.0 - smoothstep(.7, 1.0, t)), 1.0);
  }
  if (p.uv.y > 5.5) {
    let tn = ws_tex(m, $noise, vec2f(p.uv.x * 5.0, p.time * .035), vec2f(0.0), vec2f(0.0)).r;
    let tn2 = @n(m, p, vec2f(13.0, .3), vec2f(.4, -p.time * .11)).g;
    let top = .3 + .7 * smoothstep(.3, .72, tn + .12 * sin(p.time * 1.9 + p.uv.x * 40.0));
    return vec2f((1.0 - smoothstep(top * .72, top, t + (tn2 - .5) * .24)) * smoothstep(0.0, .06, t) * (.92 - .35 * t) * smoothstep(.1, .6, face), 1.0 - .18 * t);
  }
  let mn = @n(m, p, vec2f(2.0, .45), vec2f(p.time * .008, -p.time * .05)).r;
  return vec2f(smoothstep(.34, .7, mn + (.5 - t) * .3) * smoothstep(0.0, .1, t) * (1.0 - smoothstep(.2, .9, t)) * smoothstep(.25, .8, face) * .7, .9);
}
fn surface_column(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let way = p.extra.y;
  let falls = step(way, 0.0);
  let burns = step(1.5, way);
  // an eye in a fall sees through what is next to it, or the spray round it would be one white frame
  let clear = mix(1.0, smoothstep(4.0, 17.0, p.dist), falls);
  let white_ = mix(vec3f(.92, 1.0, 1.0), vec3f(1.0, .745, .254), burns);
  let face = abs(dot(normalize(p.nrm.xz + vec2f(1e-4)), normalize(p.view.xz + vec2f(1e-4))));
  if (p.uv.y > 1.5) {
    let f = @foot(p, m, face);
    return Surface(mix(p.col.rgb, white_, f.y), f.x * .95 * clear, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
  }
  let down = select(p.uv.y, 1.0 - p.uv.y, way < 0.0);
  let k = select(select(2.0, 3.0, falls > .5), 1.0, burns > .5);
  let len = p.extra.x;
  let run = min(way, 1.0) * p.time * (1.0 + .6 * burns);
  let n1 = @n(m, p, vec2f(k, len / 22.0), vec2f(0.0, -run * .045)).r;
  let n2 = @n(m, p, vec2f(k * 2.0, len / 13.0), vec2f(.37, -run * .077)).g;
  let e = clamp((abs(p.ddx_uv.x) + abs(p.ddy_uv.x)) * k * 3.0, .004, .05);
  let th = mix(.4, .57, down);
  // four lenses of clear water round the column, and the crossing streams that bound them
  let ba = p.uv.x * 4.0 + (n1 - .5) * 1.1;
  let bv = p.uv.y * len * mix(1.15, .95, falls) - run * .7 + (n2 - .5) * mix(1.5, .7, falls);
  let la = abs(fract(ba + bv) - .5);
  let lb = abs(fract(ba - bv) - .5);
  let ca = floor(ba + bv + .5);
  let cb = floor(ba - bv + .5);
  let bw = clamp(length(abs(p.ddx_uv) + abs(p.ddy_uv)) * max(4.0, len) * 1.2, .02, .2);
  let few = mix(.62, .14, falls);
  let row = floor(bv * .5);
  let strand = max((1.0 - smoothstep(.03, .03 + bw, la)) * step(few, fract(ca * .37 + row * .61)), (1.0 - smoothstep(.03, .03 + bw, lb)) * step(few, fract(cb * .43 + row * .29)));
  let cell = floor(fract(sin(dot(vec2f(ca, cb), vec2f(12.99, 78.23))) * 43758.5) * 3.0) * .5;
  let torn = mix(1.0, smoothstep(.02, .12, down), falls);
  let foot = falls * smoothstep(.9, .96, down + (n2 - .5) * .22) * .7;
  let lens = min(la, lb);
  let fallen = mix(mix(cell, .3, 1.0 - torn) * .35 + .3 * smoothstep(.18, .4, lens), .95, (1.0 - smoothstep(.03, .1, lens)) * torn);
  let flame = smoothstep(th - e, th + e, n1);
  let light = mix(mix(cell * .55, fallen, falls), flame, burns);
  let braid = max(foot, strand * torn * mix(.41 + .34 * smoothstep(.35, .6, n2), .75 + .25 * smoothstep(.35, .6, n2), falls));
  let white = mix(braid, max(smoothstep(th + .075 - e, th + .075 + e, n1), smoothstep(.6 - e, .6 + e, n2) * (1.0 - .6 * down)), burns);
  let rag = @n(m, p, vec2f(k * 3.0, len * .07), vec2f(0.0, -run * .02)).b - .5;
  // (both walls are in the shape; the normal says which one this is)
  let near = dot(p.nrm, p.view) > 0.0;
  let whole = smoothstep(0.0, .62, face + rag * .5) * select(.45, 1.0, near);
  let thin = smoothstep(.08, .95, face + rag * .9) * select(.3, 1.0, near) * (1.0 - .8 * smoothstep(.1, .9, down)) * smoothstep(2.0, 16.0, p.dist);
  let body = select(whole, thin, way > .5 && way < 1.5);
  let rise = (1.0 - falls) * (1.0 - smoothstep(0.0, .07, down));
  let base = 1.0 - falls * smoothstep(.965, 1.0, down);
  let c = mix(mix(mix(p.col.rgb, mix(p.col.rgb, white_, .55), light), white_, white), white_, rise * .5);
  let sheet = mix(mix(.2, .56, falls), .3, burns);
  let a = (sheet * (1.0 - .45 * down) + light * .2 + white * .46 + rise * .3) * smoothstep(0.0, .05, p.uv.y) * smoothstep(1.0, .9, p.uv.y) * body * base * p.col.a * (.12 + .88 * clear);
  return Surface(c * (1.0 + .4 * burns), a, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** Emberpeak's molten seam: a channel of fire down the rock, crust riding it, cracks off its banks and a glow on the stone. Extra: how whole it is at its ends. */
export const seam = raw({
  name: 'seam', extra: ['aEnd'], textures: ['noise'],
  code: piece('undo') + piece('haze') + piece('veil_air') + /* wgsl */ `
fn @n(m: MaterialRow, p: PixelIn, s: vec2f, o: vec2f) -> vec3f { return ws_tex(m, $noise, p.uv * s + o, p.ddx_uv * s, p.ddy_uv * s).rgb; }
fn surface_seam(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let whole = p.extra.x;
  let d = abs(p.uv.x - (@n(m, p, vec2f(0.0, .011), vec2f(.13, 0.0)).r - .5) * .7);
  let wd = (.2 + .2 * @n(m, p, vec2f(0.0, .027), vec2f(.61, 0.0)).g) * (.45 + .55 * whole);
  let ch = 1.0 - smoothstep(wd - .05, wd, d);
  let core = 1.0 - smoothstep(wd * .2, wd * .62, d);
  let bn = @n(m, p, vec2f(.16, .019), vec2f(.4, 0.0)).b;
  let bn2 = @n(m, p, vec2f(.11, .031), vec2f(.9, .5)).r;
  // (a crack thinner than a pixel fades to its share of it)
  let px = clamp(length(abs(p.ddx_uv) + abs(p.ddy_uv)) * .02, 0.0, .06);
  let br = max(1.0 - smoothstep(.008, .024 + px, abs(bn - .5)), (1.0 - smoothstep(.006, .018 + px, abs(bn2 - .47))) * .8) * (.016 / (.016 + px)) * (1.0 - smoothstep(wd + .1, wd + .75, d)) * whole;
  let drift = vec2f(0.0, -p.time * .016);
  let crust = smoothstep(.5, .55, @n(m, p, vec2f(.55, .05), vec2f(.2, 0.0) + drift).r * .7 + @n(m, p, vec2f(1.4, .13), drift).g * .3 + (d / max(wd, .01) - .6) * .22) * ch;
  let halo_ = 1.0 - smoothstep(wd, wd + .8, d);
  let halo = halo_ * halo_ * whole;
  let hot = mix(vec3f(1.0, .2, .015), vec3f(1.0, .6, .1), core) * (2.3 * (.9 + .1 * sin(p.time * 1.3 + p.uv.y * .21)) * (1.0 - crust));
  let add = (vec3f(1.0, .36, .04) * br * 1.5 + vec3f(1.0, .24, .02) * halo * .5) * (1.0 - ch);
  // light laid on the rock, as cover: as thick as it is bright
  let a = max(ch, min(1.0, max(add.r, add.g)));
  return Surface(@veil((vec3f(.07, .03, .025) * crust * ch + add) / max(a, .01), hot * ch / max(a, .01), p, z), a, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
