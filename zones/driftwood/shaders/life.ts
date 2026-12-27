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
