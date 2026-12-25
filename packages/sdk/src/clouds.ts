// Heaped clouds for a zone's own sky: fat and white on the sun's side, with a flat grey belly. They are marched through once, while the zone
// is built, and painted into one picture of the sky all round. The zone's sky shader lays that picture over its own sky and lets it drift, so
// on screen they cost one look at a picture, on a phone as well. A zone that wants none leaves this out; the engine knows nothing of it.
import type { Texture } from 'three';
import { PER, heaps, march, noiseBox } from './clouds-march.ts';
import type { Vec3 } from './pack.ts';
import { pixels } from './texture.ts';

export interface CloudOptions {
  /** The sun as in `zone.sun`: degrees from north, clockwise, and degrees up. */
  sun: { azimuth: number; elevation: number };
  /** The colour of a cloud in full sun and of its belly, linear light. */
  lit: Vec3; shade: Vec3;
  /** The colour of far air in a direction, which far clouds take on. */
  air: (d: Vec3) => Vec3;
  /** Turns finished light into what the zone's sky shader returns. As it is, if left out. */
  grade?: (light: Vec3) => Vec3;
  /** 0 to 1: how much of the sky they fill. Half, if left out. */
  cover?: number;
  /** Other words, other clouds. */
  seed?: string;
  /** Where the clouds are seen from, in metres, and how far they lie further along. */
  eye?: Vec3; shift?: readonly [number, number];
  /** Degrees by which all of them stand further to the right. The light on them stays the sun's. */
  turn?: number;
  /** Metres a second along x and z. They are some 7 km away. */
  wind?: readonly [number, number];
  /** Seconds until the same clouds come by again. Half way they thin out and others come. */
  round?: number;
  /** The picture's size. Its rows lie closest at the horizon. */
  wide?: number; high?: number;
}
export interface Clouds {
  /** Marches through the clouds, which takes some ten seconds, and gives the picture that the sky shader calls `clouds`. */
  paint: () => Texture;
  /** WGSL for a sky shader called `name` with a picture called `clouds`: `name_clouds(p, m, under) -> vec3f` lays them over the sky's colour. */
  code: (name: string) => string;
  /** The same for the SDK's preview picture: the clouds as they stand at the start, over the sky's colour in a direction. */
  over: (d: Vec3, under: Vec3) => Vec3;
}

/** Rows from the horizon to straight up: at the horizon as close as `1 / EVEN` times as many even ones, overhead half as close as there. */
const EVEN = 0.6, BOW = 1 - EVEN, TOP = Math.PI / 2, AWAY = 7000;
/** The picture keeps the root of a cloud's light, from the darkest belly to the brightest top: the smaller that range, the finer the greys. */
const root = (v: number): number => Math.sqrt(Math.max(0, v)),  f = (v: number): string => (Number.isInteger(v) ? v.toFixed(1) : String(+v.toPrecision(7)));

export function clouds(o: CloudOptions): Clouds {
  const { cover = 0.5, seed = 'heaps', eye = [0, 2, 0], shift = [0, 0], turn = 0, wind = [2.5, 0.9], round = 1200, wide = 4096, high = 640, grade = (c: Vec3): Vec3 => c } = o;
  const a = (o.sun.azimuth * Math.PI) / 180, e = (o.sun.elevation * Math.PI) / 180, sun: Vec3 = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
  const heights = Array.from({ length: high }, (_, j) => { const v = (j + 0.5) / high; return v * (EVEN + BOW * v) * TOP; });
  // A belly gets at least half its shade colour, haze and thin cloud lie in between, and no top gets more than its light and shade together.
  const ends = [grade(o.shade.map((v) => v * 0.45) as unknown as Vec3), grade(o.lit.map((v, k) => v * 1.05 + o.shade[k]! * 0.6) as unknown as Vec3)], low = root(Math.min(...ends[0]!)), span = root(Math.max(...ends[1]!)) - low;
  let made: Texture | undefined;
  const paint = (): Texture => {
    if (made) return made;
    const seen = march({ sun, eye, cover, seed, shift, turn: (turn * Math.PI) / 180, wide, heights }, noiseBox(), heaps(seed, cover), 0, high), data = new Uint8Array(wide * high * 4);
    for (let j = 0, p = 0, q = 0; j < high; j++) for (let i = 0; i < wide; i++, p += PER, q += 4) {
      const lit = seen[p]!, shade = seen[p + 1]!, far = seen[p + 2]!, left = seen[p + 3]!, ice = seen[p + 4]!, cloud = 1 - left, all = 1 - left * (1 - ice);
      const az = ((i + 0.5) / wide - 0.5) * Math.PI * 2, el = heights[j]!, air = o.air([Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)]), haze = far > 0 ? 1 - Math.exp(-Math.max(far - 2500, 0) / 26000) : 0;
      // Where there is no cloud, the picture has the colour of one, so that no dark rim comes in between two pixels.
      const thin = (k: number): number => o.lit[k]! * 0.42 + o.shade[k]! * 0.5, own = [0, 1, 2].map((k) => {
        if (all < 0.004) return thin(k);
        const heap = o.lit[k]! * lit + o.shade[k]! * shade; return (heap + (air[k]! * cloud - heap) * haze + left * ice * thin(k)) / all;
      }) as unknown as Vec3, c = grade(own);
      for (let k = 0; k < 3; k++) data[q + k] = Math.round(Math.min(1, Math.max(0, (root(c[k]!) - low) / span)) * 255);
      data[q + 3] = Math.round(all * 255);
    }
    made = pixels(data, wide, high, { srgb: false, name: 'clouds' }); made.flipY = false;     // the first row is the horizon, where v is 0
    return made;
  };
  const about = Math.atan2(sun[2], sun[0]) / Math.PI / 2 + 0.5;
  // The same picture serves twice, the second time turned over at the sun: the light on it stays right, and the clouds are others.
  const code = (name: string): string => /* wgsl */ `
fn ${name}_heaps(m: MaterialRow, d: vec3f, s: f32, along: f32, turned: bool) -> vec4f {
  let flat = max(length(d.xz), 1e-4);
  let at = d.xz / flat * ${f(AWAY)} - vec2f(${f(wind[0])}, ${f(wind[1])}) * along;     // they stand on a ring that far away, which moves past the eye
  let up = clamp(atan(d.y / flat * ${f(AWAY)} / max(length(at), 1.0)) / ${f(TOP)}, 0.0, 1.0);
  let bow = sqrt(${f(EVEN * EVEN)} + ${f(4 * BOW)} * up);
  let u = atan2(at.y, at.x) * 0.15915494 + 0.5;
  let uv = vec2f(select(u, ${f(2 * about)} - u, turned), clamp((bow - ${f(EVEN)}) / ${f(2 * BOW)}, ${f(1 / high)}, ${f(1 - 1 / high)}));
  let k = ws_tex(m, $clouds, uv,
    vec2f(s * 0.079577 / max(flat, 0.05), 0.0), vec2f(0.0, s * ${f(0.5 / TOP)} / bow));
  // A grain that stands still on the cloud, as fine as the picture: without it a smooth grey belly shows the squares it was packed in.
  let light = ${f(low)} + ${f(span)} * k.rgb + (ws_noise2(uv * vec2f(${f(wide * 0.8)}, ${f(high * 0.8)})) - 0.5) * 0.03;
  return vec4f(light * light, k.a);
}
fn ${name}_clouds(p: PixelIn, m: MaterialRow, under: vec3f) -> vec3f {
  let d = normalize(p.nrm); if (d.y <= 0.012) { return under; }
  // One set of clouds at a time, so there is one look at the picture and never two: it drifts past, thins out, and the other one comes.
  let round = fract(p.time / ${f(round)} + 0.5); let turned = abs(round - 0.5) > 0.25; let at = select(round, fract(round + 0.5), turned) - 0.5;
  let there = 1.0 - smoothstep(0.215, 0.248, abs(at)); if (there <= 0.0) { return under; }
  let k = ${name}_heaps(m, d, length(p.ddx_pos) + length(p.ddy_pos), at * ${f(round)}, turned);
  return mix(under, k.rgb, k.a * there);
}`;
  const over = (d: Vec3, under: Vec3): Vec3 => {
    const l = Math.hypot(...d), y = d[1] / l; if (y <= 0.012) return under;
    const { data } = paint().image as { data: Uint8Array }, up = Math.asin(y) / TOP, v = (Math.sqrt(EVEN * EVEN + 4 * BOW * up) - EVEN) / 2 / BOW, u = Math.atan2(d[2], d[0]) / Math.PI / 2 + 0.5;
    const X = u * wide - 0.5, Y = Math.min(high - 1.001, Math.max(0, v * high - 0.5)), i = Math.floor(X), j = Math.floor(Y), x = X - i, z = Y - j;
    const at = (a: number, b: number, k: number): number => data[(b * wide + ((a + wide) % wide)) * 4 + k]! / 255, k4 = [0, 1, 2, 3].map((k) => (at(i, j, k) * (1 - x) + at(i + 1, j, k) * x) * (1 - z) + (at(i, j + 1, k) * (1 - x) + at(i + 1, j + 1, k) * x) * z);
    return under.map((c, k) => c + ((low + span * k4[k]!) ** 2 - c) * k4[3]!) as unknown as Vec3;
  };
  return { paint, code, over };
}
