// The room's fair-weather sky at this hour: its dome, high ice cloud, far painted ranges and its heaped clouds (the room: gfx/sky.ts).
// The room draws 28 cloud cards over the dome; here the sky looks each up from a picture of them (src/cards.ts), so they cost one read.
import { aroundWgsl } from '@engine2/sdk';
import { num, shader, v3 } from './common.ts';

export interface SkyRow { sunDir: readonly number[]; zenith: readonly number[]; horizon: readonly number[]; haze: readonly number[]; sunColor: readonly number[]; sunset: number; ridge: readonly number[]; cirrus: number; cloudLit: readonly number[] }
/** Read from the room's own code by src/light.ts at 9.3; zone.ts stops the build if the two part. */
export const SKY: SkyRow = {
  sunDir: [.599, .6713, .4365], zenith: [.056, .1744, .366], horizon: [.5825, .6252, .6364], haze: [.6624, .6317, .5718], sunColor: [1, .7507, .4986], sunset: .1653, ridge: [.1786, .2317, .3018], cirrus: .3, cloudLit: [1, .9559, .8824],
};
const S = SKY, warm = Math.min(1, Math.max(0, (S.horizon[0] - S.horizon[2]) * 2.2)), l = S.horizon[0] * .3 + S.horizon[1] * .5 + S.horizon[2] * .2, mid = [.86, .95, 1.12].map((k, i) => (S.zenith[i] + l * k) / 2);
const mix = (a: readonly number[], b: readonly number[], t: number): number[] => a.map((v, i) => v + (b[i] - v) * t);

export const sky = shader({
  name: 'sky', textures: ['noise', 'cards', 'country'], params: { wall: [0, 0, 1, 1], tall: [0, 1, .01, 0] },
  code: /* wgsl */ `${aroundWgsl('sky', 'country')}
fn surface_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let d = normalize(p.nrm);
  let h = d.y;
  let S = ${v3(S.sunDir)};
  let sunc = ${v3(S.sunColor)};
  let sd = max(dot(d, S), 0.0);
  let toward = (sd * .5 + .5) * (sd * .5 + .5);
  let hz = mix(${v3(mix(S.horizon, S.zenith, .5))}, ${v3(S.horizon)}, toward);
  var c = mix(hz, ${v3(S.zenith)}, pow(smoothstep(-.02, .62, h), .38));
  c = mix(c, mix(mix(hz, ${v3(mid)}, smoothstep(0.0, .2, h)), ${v3(S.zenith)}, smoothstep(.12, .7, h)), ${num(warm)});
  c = mix(c, mix(hz, ${v3(S.horizon)}, .6) * 1.06, exp(-max(h, 0.0) * 16.0) * .55);
  c += sunc * ((1.0 - smoothstep(0.0, .42, abs(h))) * (.25 + .75 * pow(sd, 1.5)) * ${num(S.sunset * .55)});
  c += sunc * (pow(sd, 6.0) * .07 + pow(sd, 48.0) * .28 + pow(sd, 500.0) * 1.6);
  c += sunc * (smoothstep(.99945, .99972, sd) * (20.0 + 8.0 * smoothstep(.9997, 1.0, sd)));
  c += sunc * vec3f(1.0, .72, .5) * (${num(S.sunset * .5)} * pow(sd, 90.0));
  if (h > -.03) {
    let hc = max(h, 0.0);
    let cv0 = d.xz / (hc + .21);
    let cv = vec2f(cv0.x * .8 + cv0.y * .6, cv0.y * .8 - cv0.x * .6);
    let g = max(length(p.ddx_pos), length(p.ddy_pos)) / (hc + .21);
    let gx = vec2f(g, 0.0);
    let gy = vec2f(0.0, g);
    let scroll = vec2f(p.time * .0032, p.time * .0018);
    let pu = cv * .39 + scroll * .4;
    let warp = ws_tex(m, $noise, pu, gx * .39, gy * .39).rg - .5;
    let f = cv * vec2f(.53, 1.75) + vec2f(warp.y * .42, warp.x * 1.16) + scroll;
    let strands = ws_tex(m, $noise, f, gx, gy * 1.75).g * .64 + ws_tex(m, $noise, f * vec2f(1.8, 2.7) + warp.yx * .13, gx * 1.8, gy * 4.7).g * .36;
    let ice = smoothstep(.41, .8, strands) * smoothstep(.49, .74, ws_tex(m, $noise, pu + vec2f(.56, .28), gx * .39, gy * .39).r);
    c = mix(c, ${v3(mix(S.cloudLit, S.sunColor, .44 * S.sunset))}, ice * ${num(S.cirrus * (.12 + .11 * S.sunset))} * smoothstep(.045, .28, h));
  }
  let az = atan2(d.z, d.x) / 6.283185;
  if (h < .19) {
    let side = sign(sin(${num(Math.atan2(S.sunDir[2], S.sunDir[0]))} - az * 6.283185));
    let ga = vec2f(length(p.ddx_pos) * .16, 0.0);
    for (var i = 0; i < 2; i++) {
      let fi = f32(2 - i);
      let f1 = 3.0 + fi * 2.0;
      let pa = vec2f(az * f1 + fi * .37, .2 + fi * .3);
      let pk = 1.0 - abs(ws_tex(m, $noise, pa, ga * f1, ga * 0.0).r * 2.0 - 1.0);
      let pkb = 1.0 - abs(ws_tex(m, $noise, pa + vec2f(.014, 0.0), ga * f1, ga * 0.0).r * 2.0 - 1.0);
      let pk2 = 1.0 - abs(ws_tex(m, $noise, vec2f(az * f1 * 3.3 + fi * .11, .55 + fi * .1), ga * f1 * 3.3, ga * 0.0).r * 2.0 - 1.0);
      let rh = .006 + fi * .014 + (.03 + fi * .036) * (pk * pk * .8 + pk2 * pk * .45) + ws_tex(m, $noise, vec2f(az * 17.0 + fi, .6), ga * 17.0, ga * 0.0).g * .008;
      let on = 1.0 - smoothstep(rh - .0015, rh + .0025, h);
      var r = mix(${v3(S.horizon)}, ${v3(S.ridge)}, .74 - fi * .22);
      let lit = clamp(.5 - side * (pkb - pk) * 5.0, 0.0, 1.0);
      r = mix(r * vec3f(.888, .916, 1.0), r + sunc * .16, lit);
      let snow = fi * .18 * smoothstep(.112, .152, rh) * smoothstep(rh - .018, rh - .005, h) * pk2;
      r = mix(r, ${v3(mix(S.horizon, [1, 1, 1], .6))} * (.78 + .22 * lit), snow);
      r += sunc * (${num(S.sunset * .2)} * sd * sd * sd);
      r = mix(${v3(S.horizon)}, r, .45 + .55 * smoothstep(0.0, rh * .7 + .01, h));
      c = mix(c, r, on * .62 * smoothstep(-.01, .075, h));
    }
  }
  if (h > -.12) {
    let uv = vec2f(az - floor(az), (h + .12) / 1.12);
    let gu = max(length(p.ddx_pos), length(p.ddy_pos));
    let card = ws_tex(m, $cards, uv, vec2f(gu * .16, 0.0), vec2f(0.0, gu * .9));
    c = c * (1.0 - card.a) + card.rgb * 2.0;
  }
  c = mix(c, ${v3(S.haze)}, 1.0 - smoothstep(-.22, 0.0, h));
  // Hills, yard and range behind the rim: the room has them as land, here they are a picture of that land (src/beyond.ts).
  if (h < .8) {
    let far = sky_around(m, p.pos, d, $wall, $tall, max(length(p.ddx_pos), length(p.ddy_pos)));
    c = mix(c, far.rgb, far.a);
  }
  return Surface(c, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}` });
