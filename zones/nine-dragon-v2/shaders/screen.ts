// The great screens on the blank walls: four films, reckoned by the shader alone (the room: src/moving/screens.ts). They shine by themselves and light nothing.
import { shader } from './common.ts';

export const screen = shader({
  name: 'screen', uses: ['end'], extra: ['aFilm', 'aShape', 'aOwn'],
  code: /* wgsl */ `
fn @dice(seed: f32) -> f32 {
  let s = u32(max(seed, 0.0)) * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return f32((w >> 22u) ^ w) / 4294967296.0;
}
fn @disc(q: vec2f, r: f32) -> f32 { return 1.0 - smoothstep(-.012, .012, length(q) - r); }
fn @band(d: f32, w: f32) -> f32 { return 1.0 - smoothstep(w * .4, w, abs(d)); }
// a carp swims round over rings that spread, and bends as it goes
fn @carp(p: vec2f, t: f32) -> vec3f {
  let r = length(p);
  let way = vec2f(cos(t * .42), sin(t * .42));
  let d = p - way * .22;
  let along = dot(d, vec2f(-way.y, way.x));
  let across = dot(d, -way) + sin(along * 9.0 + t * 3.2) * .028 * (1.0 - smoothstep(-.3, .12, along));
  let wide = (1.0 - smoothstep(.1, .2, along)) * smoothstep(-.24, .02, along) * .075 + (1.0 - smoothstep(-.3, -.15, along)) * .07;
  let body = (1.0 - smoothstep(-.012, .012, abs(across) - wide)) * step(along, .2) * step(-.31, along);
  let scales = step(.55, fract(along * 24.0 + step(.5, fract(across * 22.0)) * .5)) * .35 + .65;
  let rings = @band(fract(r * 4.5 - t * .35) - .5, .16) * (1.0 - smoothstep(.1, .75, r));
  return mix(vec3f(.007, .085, .145) + vec3f(.035, .46, .54) * rings, mix(vec3f(1.5, .16, .03), vec3f(1.6, 1.25, .9), smoothstep(.02, .05, sin(along * 31.0) * .05 + across)) * scales, body);
}
fn @strand(q: vec2f, x: f32, s: f32, t: f32) -> f32 { return @band(q.x - x - sin(q.y * 11.0 - t * 1.7 + s) * .032, .035) * smoothstep(.07, .16, q.y) * (1.0 - smoothstep(.2, .52, q.y)); }
// a red bowl that steams
fn @bowl(p: vec2f, t: f32) -> vec3f {
  let q = p + vec2f(0.0, .16);
  let bowl = @disc(q - vec2f(0.0, .05), .27) * step(q.y, .05);
  let rim = @band(q.y - .055, .02) * step(abs(q.x), .285);
  let steam = @strand(q, -.11, 0.0, t) + @strand(q, .01, 2.1, t) + @strand(q, .13, 4.2, t);
  let stick = @band(q.x * .55 - q.y + .17, .016) * step(.06, q.y) * step(q.x, .36);
  let rays = step(.5, fract(atan2(p.y, p.x) * 1.9098593 + t * .04));
  return mix(mix(vec3f(.16, .035, .004), vec3f(.42, .13, .012), rays), vec3f(1.2, .05, .03), bowl) + vec3f(1.5, 1.2, .8) * (rim + steam * .55) + vec3f(1.1, .75, .25) * stick;
}
// a crane that crosses a red sun
fn @crane(p: vec2f, t: f32) -> vec3f {
  let b = p - vec2f(fract(t * .055) * 1.5 - .75, sin(t * .6) * .05 + .05);
  let arm = abs(b.x);
  let wing = (1.0 - smoothstep(-.012, .012, abs(b.y - arm * sin(t * 2.6) * .55 * smoothstep(0.0, .2, arm)) - (1.0 - smoothstep(0.0, .24, arm)) * .035)) * step(arm, .24);
  let neck = @band(b.y - b.x * .12, .014) * step(0.0, b.x) * step(b.x, .2);
  let hills = 1.0 - smoothstep(-.012, .012, p.y + .3 - sin(p.x * 7.0 + 1.0) * .05 - sin(p.x * 17.0) * .015);
  let sky = mix(vec3f(.02, .05, .12), vec3f(.2, .06, .1), 1.0 - smoothstep(-.4, .4, p.y));
  return mix(mix(mix(sky, vec3f(1.7, .16, .05), @disc(p - vec2f(.02, .06), .26)), vec3f(.006, .012, .02), hills), vec3f(1.5, 1.5, 1.4), min(wing + neck, 1.0));
}
// bars of light that rise and fall in columns
fn @bars(u: vec2f, wide: f32, id: f32, t: f32) -> vec3f {
  let on = u.x * max(wide * 9.0, 6.0);
  let col = floor(on);
  let tail = fract(u.y + fract(@dice(col + id * 31.0) + t * (@dice(col + 7.0) * .14 + .06)));
  let long = @dice(col + 19.0) * .45 + .2;
  return mix(vec3f(.05, .9, .75), vec3f(1.3, .12, .5), @dice(col + 3.0)) * ((1.0 - smoothstep(0.0, long, tail)) * step(tail, long) * step(.16, fract(on))) + vec3f(.01, .008, .03);
}
fn surface_screen(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let id = p.extra.z + .01;
  let t = p.time + id * 13.7;
  let u = vec2f(p.uv.x, p.uv.y);
  let q = (u - .5) * vec2f(max(p.extra.y, 1.0), max(1.0 / p.extra.y, 1.0));
  var c: vec3f;
  if (p.extra.x < .5) { c = @carp(q, t) * .85; } else if (p.extra.x < 1.5) { c = @bowl(q, t); } else if (p.extra.x < 2.5) { c = @crane(q, t); } else { c = @bars(u, p.extra.y, id, t); }
  // (rows of lamps, seen only from near, and a band that runs up it)
  let rows = mix(1.0, sin(u.y * 520.0 / max(p.extra.y, 1.0)) * .22 + .78, 1.0 - smoothstep(12.0, 38.0, p.dist));
  let runs = (1.0 - smoothstep(0.0, .06, abs(fract(u.y - p.time * .09 + id * .3) - .5))) * .12 + 1.0;
  let rim = smoothstep(vec2f(0.0), vec2f(.02), u) * smoothstep(vec2f(0.0), vec2f(.02), 1.0 - u);
  // now and then a tired one stutters, and one in five dies for a while; the two set by hand burn steadily
  let turn = floor(p.time / 7.0);
  let tired = @dice(id * 131.0 + turn) < .24 && fract(p.time / 7.0) < .22 && @dice(id * 57.0 + floor(p.time * 17.0)) < .5;
  let dead = (u32(id) % 5u) == 3u && @dice(id * 211.0 + floor(p.time / 26.0)) < .3;
  let burns = select(select(select(1.0, .15, tired), .04, dead), 1.0, id < 2.0);
  return @end(clamp(c, vec3f(0.0), vec3f(3.0)) * (rows * runs * rim.x * rim.y * burns * 1.5), p.nrm);
}`,
});
