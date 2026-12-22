// The sky, and the cloud sea under the islands. The room marches a ray through three 3D textures,
// 51 steps each. A zone's sky may read no textures and loop 16 times at most, so here:
//   high cloud   two layers of stretched noise, as in the room
//   far towers   three painted rings of cumulus at real distances, so they slide as you fly
//   cloud sea    soft billows on a rolling height, met from the eye's true place
import { shader } from './common.ts';

export const sky = shader({
  name: 'sky', uses: ['haze', 'grade'],
  code: /* wgsl */ `
fn @puffs(q: vec2f) -> f32 {
  let warp = vec2f(ws_noise2(q * .5 + 3.1), ws_noise2(q * .5 + 41.7)) - .5;
  let a = abs(ws_noise2(q + warp) * 2.0 - 1.0);
  let b = abs(ws_noise2(q * 2.17 + 9.2 + warp) * 2.0 - 1.0);
  let c = abs(ws_noise2(q * 4.7 + 23.0) * 2.0 - 1.0);
  let e = ws_noise2(q * 10.3 + 7.0);
  return 1.0 - a * .55 - b * .28 - c * .13 - e * .08;
}
fn @bank(at: vec2f, k: f32) -> f32 {
  let swell = ws_noise2(vec2f(at.x * .0031 + k * 19.0, k)) * .8 + ws_noise2(vec2f(at.x * .0083 + k * 7.0, 3.0)) * .2;
  let top = 40.0 + 640.0 * smoothstep(.3, .7, swell) * (.6 + .4 * k);
  return (top - at.y) * .0062 + (@puffs(at * vec2f(.0052, .0066) + k * 13.0) - .5) * 1.9;
}
fn @lamp(sun: f32, top: f32, sa: f32, edge: f32, day: vec3f) -> vec3f {
  let heart = mix(vec3f(.052, .031, .122), vec3f(.213, .157, .328), top);
  let ambient = mix(heart, vec3f(.368, .306, .551), .74 * top);
  let deep = vec3f(.54, .195, .208) * (.11 + sa * sa * .46);
  let key = mix(vec3f(2.08, 1.096, .541), vec3f(2.36, .98, .313), sa * sa);
  let rim = pow(sa, 8.0) * edge * .4;
  return mix(ambient, deep + ambient * .84, .76 * sa) + vec3f(.17, .09, .062) * sqrt(sun) + key * (sun * (.5 + top * .79))
    + vec3f(.146, .127, .125) * top + day * (rim * (.148 + 3.88 * sun) + pow(sa, 40.0) * (.03 + .16 * edge) * (.25 + .84 * sun));
}
// How thick the sea of cloud is at a place, 0 to 1: soft heaps with gaps between them.
fn @sea(q: vec2f) -> f32 {
  let w = vec2f(ws_noise2(q * .014 + 7.0), ws_noise2(q * .014 + 31.0)) - .5;
  let a = ws_noise2(q * .0095 + w * .5);
  let b = ws_noise2(q * .027 + w * .7);
  let c = ws_noise2(q * .071 + 3.0);
  return a * .46 + b * .33 + c * .21;
}
fn surface_sky(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let d = p.nrm;
  let eye = p.pos + vec3f(0.0, 250.0, 0.0);
  let day = z.sun_col.rgb / 3.14159;
  let sa = max(0.0, dot(d, z.sun_dir.xyz));
  let h = max(0.0, d.y);
  let haze = @haze(sa);
  var col = mix(haze, mix(vec3f(.627, .402, .553), vec3f(1.23, .574, .214), pow(sa, 1.22)), smoothstep(0.0, .12, h));
  col = mix(col, vec3f(.054, .151, .418), smoothstep(.11, .83, h) * (.99 - .37 * sa * sa));
  col += vec3f(.162, .14, .104) * (1.0 - smoothstep(.01, .19, h));
  let along = normalize(z.sun_dir.xz);
  let turned = vec2f(dot(d.xz, along), dot(d.xz, vec2f(-along.y, along.x)));
  if (h > .008) {
    let q = turned / (h + .13) * vec2f(.95, 1.85) - vec2f(.011, .0023) * p.time;
    let warp = ws_noise2(q * .7 + 5.0);
    let n = ws_noise2(q + warp * .8) * .59 + ws_noise2(q * vec2f(2.8, 4.2) + warp) * .29 + ws_noise2(q * vec2f(8.4, 16.6)) * .12;
    let thick = max(0.0, ws_noise2(q + vec2f(.66, 0.0) + warp * .8) - .45);
    let light = exp(-thick * 4.6);
    let high = mix(vec3f(.53, .375, .58), vec3f(1.18, .70, .43), light) + day * (sa * sa * (.16 + .26 * light));
    col = mix(col, high, smoothstep(.5, .78, n) * .77 * smoothstep(.04, .28, h));
    col += vec3f(.31, .18, .15) * (smoothstep(.56, .84, ws_noise2(q * vec2f(3.0, 21.0) + warp * 2.0)) * smoothstep(.14, .5, h) * .6);
  }
  col += day * (.07 * pow(sa, 3.6) + .13 * pow(sa, 17.0) + .34 * pow(sa, 91.0));
  let mist = haze + vec3f(.149, .101, .117) + day * (pow(sa, 7.0) * .28);
  col = mix(col, mist, smoothstep(0.0, .095, -d.y));
  let flat = max(length(d.xz), .02);
  let way = d.xz / flat;
  if (d.y < -.004) {
    let drift = vec2f(.96, .41) * p.time;
    var h0 = 12.0;
    for (var i = 0; i < 3; i++) { let q = eye.xz + d.xz * max(0.0, (h0 - eye.y) / d.y); h0 = mix(h0, @sea(q - drift) * 30.0 - 3.0, .7); }
    let t = max(0.0, (h0 - eye.y) / d.y);
    let q = eye.xz + d.xz * t - drift;
    let near = exp(-t * .0036);
    let fine = (ws_noise2(q * .19) - .5) * near * .15 + (ws_noise2(q * .47 + 9.0) - .5) * near * near * .1;
    let y = @sea(q) + fine;
    let sun = clamp(.5 + (y - @sea(q + along * 13.0) - fine * .4) * 2.6, 0.0, 1.0);
    let top = smoothstep(.36, .62, y);
    let c = mix(vec3f(.34, .275, .52), mix(vec3f(.62, .47, .66), vec3f(1.12, .76, .60), .35 + .65 * sun), top)
      + mix(vec3f(0.0), vec3f(.42, .17, .03), sa * sa) * top + day * (pow(sa, 9.0) * .22 * top);
    col = mix(col, mix(c, mist, min(.81, 1.0 - exp(-.00128 * max(t - 26.0, 0.0)))), smoothstep(.004, .03, -d.y));
  }
  if (d.y < .62 && d.y > -.72) {
    for (var i = 0; i < 3; i++) {
      let k = 1.0 - f32(i) * .5;
      let far = 640.0 + 520.0 * k;
      let b = dot(eye.xz, way);
      let reach = -b + sqrt(max(0.0, b * b - dot(eye.xz, eye.xz) + far * far));
      let spot = eye.xz + way * reach;
      let turn = dot(spot, vec2f(-along.y, along.x)) / far;
      let front = dot(spot, along) / far;
      let round = atan2(turn, front);
      let x = far * (round + 3.1416) + p.time * (.6 + k);
      let at = vec2f(x, eye.y + d.y / flat * reach - 12.0);
      let here = @bank(at, k) - 4.0 * smoothstep(2.6, 3.1, abs(round));     // the banks sink where the ring's ends meet
      let body = smoothstep(-.1, .62, here) * smoothstep(mix(-140.0, 4.0, step(d.y, -.01)), 60.0, at.y) * (1.0 - .8 * smoothstep(.72, .97, sa));
      if (body > .002) {
        let toward = vec2f(select(-1.0, 1.0, turn < 0.0) * min(1.0, abs(turn) * 1.4) * 46.0, 30.0);
        let ahead = @bank(at + toward, k);
        let open = @bank(at + vec2f(0.0, 80.0), k);
        let sun = exp(-1.25 * max(0.0, ahead)) * (.35 + .65 * smoothstep(-.9, .5, here - ahead + .3));
        let top = exp(-.62 * max(0.0, open));
        let c = mix(@lamp(sun, top, sa, 1.0 - smoothstep(.05, .6, here), day), mist, .1 + .2 * k + .25 * (1.0 - smoothstep(0.0, 120.0, at.y)));
        col = mix(col, c, body * .97);
      }
    }
  }
  let disc = smoothstep(.99964, .99977, sa) * 3.0 + .5 * pow(sa, 520.0) + .9 * pow(sa, 2230.0) + 1.3 * smoothstep(.9976, .9996, sa);
  return Surface(@grade(col + vec3f(1.0, .86, .62) * (disc * 2.2)) / z.sun_col.w, 1.0, d, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
