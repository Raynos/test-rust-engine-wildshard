// The fires in the baskets of the night fishers' rafts (the room: src/districts/river-bank/rafts.ts, 'flames', number for number): a sheet that turns to the eye, and in it three tongues that run upward.
// No shader of its own, for one more is a kind more for the whole world: the steam's takes these lines in (steam.ts), and a card's number says which of the two it is.
import { f } from './common.ts';

/** the number that says a fire; the sheet's width and height (m); how high over the basket its middle hangs */
export const FIRE = 64, SHEET = [1.55, 2.05] as const, OVER = .78;
/** where a corner goes, from the middle, in which the sheet lies folded 1 cm wide */
export const MOVES = /* wgsl */ `
  if (v.extra.x > ${f(FIRE - .5)}) {
    let to = v.eye - v.pos;
    let off = v.uv - .5;
    return normalize(vec3f(to.z, 0.0, -to.x) + vec3f(1e-5, 0.0, 0.0)) * (off.x * ${f(SHEET[0])}) + vec3f(0.0, off.y * ${f(SHEET[1])}, 0.0) - vec3f(off * .01, 0.0);
  }`;
export const TONGUE = /* wgsl */ `
fn @tongue(x: f32, y: f32, wide: f32, high: f32) -> f32 {
  let v = y / high;
  return (1.0 - smoothstep(.25, 1.0, abs(x) / (wide * (min(v * 3.0, 1.0) * .55 + .45) * pow(max(1.0 - v, .001), .75)))) * (1.0 - smoothstep(.8, 1.0, v));
}`;
export const BURNS = /* wgsl */ `
  if (p.extra.x > ${f(FIRE - .5)}) {
    let t = p.time + p.extra.y;
    let y = p.uv.y;
    let x = (p.uv.x - .5) * 2.8 + sin(y * 7.0 - t * 6.1) * y * .2 + sin(y * 15.0 - t * 11.3) * y * .09;
    let body = max(@tongue(x, y, .62, sin(t * 8.7) * .1 + .82), max(@tongue(x - sin(t * 2.3) * .1 + .3, y, .34, sin(t * 10.9 + 1.0) * .13 + .55), @tongue(x - sin(t * 2.9) * .1 - .32, y, .32, sin(t * 9.7 + 2.0) * .13 + .48)));
    let hot = clamp(body * (1.0 - y * 1.05), 0.0, 1.0);
    // (its foot is in the basket, not cut off over it)
    let much = body * smoothstep(0.0, .16, y) * (1.0 - smoothstep(.42, .5, abs(p.uv.x - .5)));
    return Surface(mix(vec3f(1.0, .16, .015), vec3f(1.0, .62, .17), hot) * (hot * 2.2 + .5), much, p.view, 1.0, vec3f(0.0), 0.0, 1.0);
  }`;
