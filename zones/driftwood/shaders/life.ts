// What swims in the sea that is the Deep's sky, as the flat dark shape that one sees of it from the ground (the room: render/deep/skyLife.ts).
import { piece, raw } from './common.ts';

/** `uv` is the place on the animal, its head at y 1, and the normal points to its side. `bend`: how far its body swings, how long a wave is, where
 * it is still, how fast it beats. `flap`: how far its wings draw in, and how fast. `dark`: how much of the lit water it hides. */
export const life = raw({
  name: 'life', textures: ['mood'], maxOffset: 1.8, params: { bend: [0, 0, 0, 0], flap: [0, 0], dark: .8 },
  code: piece('undo') + piece('mood') + piece('veil_deep') + /* wgsl */ `
fn move_life(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let size = length(v.pos - v.origin) / max(length(v.uv), .001);
  let own = v.seed * 126.0;
  let swing = $bend.x * sin(v.time * $bend.w + own - v.uv.y * $bend.y) * ($bend.z - v.uv.y);
  let fold = v.uv.x * $flap.x * (sin(v.time * $flap.y + own) - 1.4);
  return normalize(v.nrm) * (swing + fold) * size;
}
fn surface_life(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let c = @veil(m, mix(vec3f(.02, .5, .72), vec3f(.004, .1, .3), $dark), vec3f(0.0), p, z);
  return Surface(c, 1.0, vec3f(0.0, -1.0, 0.0), 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});

/** Seven flat bands of light, as a bow is drawn, violet inside and red outside. `uv`: across the band, and the angle along it in radians. Whoever walks up to it finds nothing there. */
export const bow = raw({
  name: 'bow', code: /* wgsl */ `
fn surface_bow(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let t = clamp(p.uv.x, 0.0, 1.0);
  let s = (1.0 - t) * 6.0;
  let h = (floor(s) + smoothstep(.55, 1.0, fract(s))) / 6.0 * .76;
  let hue = clamp(abs(fract(h + vec3f(0.0, .6667, .3333)) * 6.0 - 3.0) - 1.0, vec3f(0.0), vec3f(1.0));
  let a = smoothstep(0.0, .06, t) * (1.0 - smoothstep(.94, 1.0, t)) * smoothstep(-.12, .3, sin(p.uv.y) * (.8 + .2 * t)) * (.86 + .14 * sin(p.uv.y * 9.0 + p.time * .35));
  return Surface(hue * (a * .4 * smoothstep(9.0, 34.0, p.dist)), 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0);
}`,
});
