// The land behind the rim as the room paints it (its world/vista/beyond.ts, landMaterial). Nothing in the zone wears it: it is run while the zone is
// built, for the picture of that land in the sky (src/beyond.ts). What the room draws only within 400 m of the eye, its joints, is left out.
// extra: how much is upland, how much the northern scarp, whether the sun gets there, and how much of the sky the land round it hides.
import { shader } from './common.ts';

export const land = shader({
  name: 'beyond', textures: ['rock', 'reef', 'noise'], extra: ['aLies'],
  params: { fogSun: [1, 1, 1], even: 0, fog: [1, 1, 1], thick: 0, deep: [1, 1, 1], fall: .05, rate: 0 },
  code: `
fn @n(m: MaterialRow, p: PixelIn, q: vec2f, s: f32) -> vec4f { return ws_tex(m, $noise, q, vec2f(s * length(p.ddx_pos), 0.0), vec2f(0.0, s * length(p.ddy_pos))); }
fn surface_beyond(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let wp = p.pos;
  let wn = p.nrm;
  let up = p.extra.x;
  let scarp = p.extra.y;
  let an = abs(wn);
  let bx = smoothstep(.35, .65, an.x / (an.x + an.z + 1e-4));
  let rk = mix(ws_tex(m, $rock, wp.xy * .022, p.ddx_pos.xy * .022, p.ddy_pos.xy * .022).rgb, ws_tex(m, $rock, wp.zy * .022, p.ddx_pos.zy * .022, p.ddy_pos.zy * .022).rgb, bx);
  let macro_ = @n(m, p, wp.xz * .0037, .0037).r;
  let macro2 = @n(m, p, wp.xz * .021 + .4, .021).g;
  let fold = (macro2 - .5) * 9.0 + (macro_ - .5) * 30.0;
  let bed = @n(m, p, vec2f((wp.y + fold) * .0105, .37), .0105).rg;
  let bed2 = @n(m, p, vec2f((wp.y + fold) * .043, .71), .043).rg;
  let bedT = smoothstep(.36, .64, bed.x) * .7 + smoothstep(.4, .6, bed2.x) * .3;
  var alb = rk * 1.25 * mix(.7, 1.2, bedT) * mix(vec3f(1.0), vec3f(1.16, .97, .82), smoothstep(.56, .7, bed.y));
  alb *= .84 + .34 * macro_;
  let upland = up * smoothstep(14.0, 58.0, wp.y);
  var stone = mix(p.col.rgb * alb, vec3f(.55, .515, .43) * (.35 + rk * .85) * ((.84 + .32 * bedT) * (.86 + .25 * macro2)), upland * .88);
  let wall = smoothstep(.3, .5, 1.0 - wn.y) * (1.0 - scarp) * (1.0 - smoothstep(110.0, 210.0, max(abs(wp.x), abs(wp.z)) - 250.0));
  stone *= .78 + .44 * @n(m, p, vec2f(wp.x + wp.z * .6, wp.y * 1.6) * .0063, .0063).r;
  var shelf = (wp.y - 2.6 * sin(wp.x * .021 + wp.z * .013) - 3.1 * sin(wp.z * .017 - wp.x * .009) - .13 * wp.z + .08 * wp.x) / 11.0;
  shelf += (@n(m, p, wp.xz * .019 + wp.y * .004, .019).r - .5) * .3 + (@n(m, p, wp.xz * .083, .083).g - .5) * .12;
  let part = fract(shelf);
  let on = smoothstep(.36, .46, @n(m, p, vec2f(dot(wp.xz, vec2f(.0087, .0061)), floor(shelf) * .173 + .31), .0087).g) * wall;
  let lip = smoothstep(.875, .89, part);
  stone *= 1.0 - on * .42 * smoothstep(.3, .875, part) * (1.0 - lip);
  stone = mix(stone, stone * vec3f(1.46, 1.38, 1.22) + .02, on * lip);
  let across = mix(wp.z, wp.x, smoothstep(-.25, .25, an.z - an.x));
  let wet = smoothstep(.55, .72, @n(m, p, vec2f(across * .021, wp.y * .0023 + .2), .021).r) * (.5 + .5 * smoothstep(.3, .7, @n(m, p, vec2f(across * .11, wp.y * .012), .11).g));
  let lime = smoothstep(.6, .77, @n(m, p, vec2f(across * .017 + .63, wp.y * .0019 + .71), .017).g) * (1.0 - wet);
  stone *= mix(vec3f(1.0), vec3f(.6, .62, .68), wall * wet * .8);
  stone = mix(stone, stone * vec3f(1.36, 1.31, 1.2), wall * lime * .6);
  let warp = @n(m, p, vec2f(across, wp.y) * .0041, .0041).g * 2.2;
  let fa = (across + wp.y * .42) / 27.0 + warp;
  let fb = (across - wp.y * .31) / 41.0 - warp * .7;
  let gap = min(min(fract(fa), 1.0 - fract(fa)) * 27.0, min(fract(fb), 1.0 - fract(fb)) * 41.0);
  let tone = ws_tex(m, $noise, vec2f(floor(fa) * .317 + .11, floor(fb) * .229 + .57), vec2f(0.0), vec2f(0.0)).r;
  stone *= 1.0 + wall * ((tone - .5) * .5 - .5 * (1.0 - smoothstep(.25, 1.5, gap)));
  let bench = smoothstep(.48, .86, wn.y + (macro2 - .5) * .14);
  let turf = bench * (1.0 - smoothstep(91.0, 135.0, wp.y + (macro2 - .5) * 22.0));
  let grass = mix(vec3f(.12, .19, .086), vec3f(.34, .36, .17), macro_);
  var col = mix(stone, grass * (.82 + .33 * macro2), turf * up * .86);
  let line = 100.0 + wn.z * 9.0 + (macro_ - .5) * 19.0;
  let snow = up * smoothstep(line, line + 16.0, wp.y) * smoothstep(.46, .84, wn.y) * smoothstep(.32, .63, macro2 + .15 * (1.0 - bedT));
  col = mix(col, vec3f(.79, .84, .89), snow);
  // The northern scarp has a measured picture of its own: which way its rock leans, and where soil lies.
  let ru = vec2f(1.0 / 221.0, 1.0 / 419.0);
  let reef = ws_tex(m, $reef, clamp(vec2f((-wp.z - 259.0) * ru.x, (wp.x + 349.0) * ru.y), vec2f(.001), vec2f(.999)), vec2f(-p.ddx_pos.z, p.ddx_pos.x) * ru, vec2f(-p.ddy_pos.z, p.ddy_pos.x) * ru);
  let lean = reef.rg * 2.0 - 1.0;
  let rn = normalize(vec3f(lean.x, sqrt(max(.005, 1.0 - dot(lean, lean))), lean.y));
  let datum = wp.y - .024 * wp.x + 2.4 * sin(wp.x * .023) + 1.6 * macro2;
  let recess = 1.0 - smoothstep(.055, .22, fract((datum + 1.45 * sin(wp.x * .15 + wp.z * .08)) / 9.7));
  let joints = abs(fract((wp.x + .22 * wp.z) / 15.0 + .24 * macro2 + floor(datum / 8.8) * .38) - .5);
  let fissure = smoothstep(.31, .68, ws_tex(m, $rock, wp.xy * vec2f(.027, .055) + macro2 * .06, p.ddx_pos.xy * .04, p.ddy_pos.xy * .04).g);
  var bedrock = mix(vec3f(.075, .087, .085), vec3f(.33, .29, .215), fissure) * mix(.63, 1.2, smoothstep(.23, .71, macro_));
  bedrock *= (.68 + .55 * macro2) * (1.0 - .27 * recess) * mix(1.0, 1.0 - .25 * (1.0 - smoothstep(.015, .085, joints)), smoothstep(.3, .58, macro_));
  bedrock *= clamp(.96 + (reef.a - .71) * 3.8, .57, 1.52);
  let soil = clamp(smoothstep(.49, .8, rn.y + (macro2 - .5) * .09) * (.64 + .47 * reef.b) + .42 * reef.b, 0.0, 1.0);
  col = mix(col, mix(bedrock, mix(vec3f(.026, .062, .024), vec3f(.117, .166, .059), macro_) * (.7 + .48 * reef.a), soil), scarp);
  // Rock broken smaller than the mesh.
  let c1 = @n(m, p, wp.xz * .011 + wp.y * .006, .011).rg - .5;
  let c2 = @n(m, p, vec2f(wp.x + wp.z, wp.y * 1.7) * .027 + .3, .027).rg - .5;
  let nn = normalize(mix(wn, rn, .83 * scarp) + vec3f(c1.x * 1.1 + c2.x * .7, 0.0, c1.y * 1.1 + c2.y * .7) * mix(.9, .28, scarp));
  let L = z.sun_dir.xyz;
  let sun = max(dot(nn, L), 0.0) * mix(1.0, .19 + .81 * p.extra.z, scarp);
  var c = col * (z.sun_col.rgb * sun + mix(z.amb_down.rgb, z.amb_up.rgb, nn.y * .5 + .5) * (1.0 - .23 * p.extra.w)) * .3183099;
  // The room's clear air out there: distance alone, less of it on faces in the sun, and bluer in the north.
  let toward = pow(max(-dot(p.view, L), 0.0), 10.0);
  let colour = mix(mix($fog, $deep, 1.0 - exp(-p.dist * $rate)), $fogSun, toward);
  let eye_y = wp.y + p.view.y * p.dist;
  let run = -$fall * p.view.y * p.dist;
  let mist = $thick * exp(-$fall * clamp(eye_y + 2.0, -40.0, 400.0)) * p.dist * select(1.0, (1.0 - exp(-run)) / run, abs(run) > 1e-3);
  let all = min(1.0 - exp(-mist - $even * p.dist), .97);
  let air = 1.0 - exp(-$even * 1.6 * p.dist);
  var f = mix(air, max(air, all), .2);
  f = mix(f, max(f, 1.0 - exp(-p.dist * .00086)), scarp);
  let sunlit = smoothstep(0.0, .45, dot(wn, L)) * smoothstep(0.0, .15, L.y);
  let clear = (1.0 - smoothstep(.44, .82, f)) * smoothstep(.04, .38, L.y) * scarp;
  let light = mix(colour, colour * vec3f(.56, .77, 1.1), clear * .76);
  let through = f * mix(1.0, .5, sunlit * (1.0 - smoothstep(.45, .8, f)));
  return Surface(mix(c, light, through * (1.0 - clear * .22)), 1.0, nn, 1.0, vec3f(0.0), 0.0, 1.0);
}` });
