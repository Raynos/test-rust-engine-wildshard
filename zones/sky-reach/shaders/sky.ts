// The sky, and the cloud sea under the islands. The room marches a ray through three 3D textures,
// 51 steps each. A zone's sky may read no textures and loop 16 times at most, so here:
//   high cloud   two layers of stretched noise, as in the room
//   far towers   three painted rings of cumulus at real distances, so they slide as you fly
//   cloud sea    a rolling height field found by a short march from the eye's true place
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
  let swell = ws_noise2(vec2f(at.x * .0031 + k * 19.0, k)) * .72 + ws_noise2(vec2f(at.x * .0104 + k * 7.0, 3.0)) * .28;
  let top = 20.0 + 560.0 * smoothstep(.36, .88, swell) * (.6 + .4 * k);
  return (top - at.y) * .0062 + (@puffs(at * vec2f(.0052, .0066) + k * 13.0) - .5) * 1.9;
}
fn @lamp(sun: f32, top: f32, sa: f32, edge: f32, day: vec3f) -> vec3f {
  let heart = mix(vec3f(.052, .031, .122), vec3f(.213, .157, .328), top);
  let ambient = mix(heart, vec3f(.368, .306, .551), .74 * top);
  let deep = vec3f(.54, .195, .208) * (.11 + sa * sa * .46);
  let key = mix(vec3f(2.08, 1.096, .541), vec3f(2.36, .98, .313), sa * sa);
  let rim = pow(sa, 8.0) * edge;
  return mix(ambient, deep + ambient * .84, .76 * sa) + vec3f(.17, .09, .062) * sqrt(sun) + key * (sun * (.5 + top * .79))
    + vec3f(.146, .127, .125) * top + day * (rim * (.148 + 3.88 * sun) + pow(sa, 40.0) * (.03 + .16 * edge) * (.25 + .84 * sun));
}
fn @sea(q: vec2f) -> f32 {
  let w = ws_noise2(q * .011) * 1.7;
  let a = abs(ws_noise2(q * vec2f(.0125, .019) + w) * 2.0 - 1.0);
  let b = abs(ws_noise2(q * vec2f(.036, .047) + w) * 2.0 - 1.0);
  let c = ws_noise2(q * .115);
  return 22.0 - a * 19.0 - b * 7.5 - c * 3.2;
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
  col += day * (.135 * pow(sa, 3.6) + .21 * pow(sa, 17.0) + .44 * pow(sa, 91.0));
  let mist = haze + vec3f(.149, .101, .117) + day * (pow(sa, 7.0) * .28);
  col = mix(col, mist, smoothstep(0.0, .095, -d.y));
  var clear = 1.0;
  let flat = max(length(d.xz), .02);
  let way = d.xz / flat;
  if (d.y < .62 && d.y > -.3) {
    for (var i = 0; i < 3; i++) {
      let k = 1.0 - f32(i) * .5;
      let far = 640.0 + 520.0 * k;
      let b = dot(eye.xz, way);
      let reach = -b + sqrt(max(0.0, b * b - dot(eye.xz, eye.xz) + far * far));
      let spot = eye.xz + way * reach;
      let turn = dot(spot, vec2f(-along.y, along.x)) / far;
      let front = dot(spot, along) / far;
      let x = far * (atan2(turn, front) + 3.1416) + p.time * (.6 + k);
      let at = vec2f(x, eye.y + d.y / flat * reach - 12.0);
      let here = @bank(at, k);
      let body = smoothstep(0.0, .34, here) * smoothstep(-140.0, 30.0, at.y);
      if (body > .002) {
        let toward = vec2f(select(-1.0, 1.0, turn < 0.0) * min(1.0, abs(turn) * 1.4) * 46.0, 30.0);
        let ahead = @bank(at + toward, k);
        let open = @bank(at + vec2f(0.0, 80.0), k);
        let sun = exp(-1.25 * max(0.0, ahead)) * (.35 + .65 * smoothstep(-.9, .5, here - ahead + .3));
        let top = exp(-.62 * max(0.0, open));
        let c = mix(@lamp(sun, top, sa, 1.0 - smoothstep(.05, .5, here), day), mist, .16 + .34 * k + .25 * (1.0 - smoothstep(0.0, 120.0, at.y)));
        col = mix(col, c, body * .97);
      }
    }
  }
  if (d.y < -.004) {
    let t0 = max(0.0, (24.0 - eye.y) / d.y);
    let step0 = min(26.0 / -d.y, 260.0 + t0 * .4) / 12.0;
    let drift = vec2f(.96, .41) * p.time;
    var t = t0;
    var above = 0.0;
    var hit = 0.0;
    for (var i = 0; i < 12; i++) {
      let q = eye + d * t;
      let gap = q.y - @sea(q.xz - drift);
      if (gap < 0.0) { t += step0 * gap / max(.001, above - gap); hit = 1.0; break; }
      above = gap;
      t += step0;
    }
    let q = eye + d * t;
    let spot = q.xz - drift;
    let wide = 4.0 + t * .006;
    let y = @sea(spot);
    let ahead = @sea(spot + along * wide);
    let further = @sea(spot + along * wide * 3.6);
    let sun = clamp(.62 + (y - ahead) / wide * 1.15 + min(0.0, y + 3.0 - further) * .06, 0.0, 1.0);
    let top = smoothstep(-6.0, 21.0, y);
    let c = @lamp(sun * (.35 + .65 * top), .25 + .75 * top, sa, (1.0 - top) * .3, day);
    col = mix(col, mix(c, mist, 1.0 - exp(-.00128 * max(t - 26.0, 0.0))), max(hit, .85) * smoothstep(.004, .03, -d.y));
  } else {
    col += day * (smoothstep(.99964, .99977, sa) * 8.1 + 1.64 * pow(sa, 520.0) + 1.34 * pow(sa, 2230.0)) * clear;
  }
  return Surface(@grade(col) / z.sun_col.w, 1.0, d, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
