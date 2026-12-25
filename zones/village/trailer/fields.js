// From the trailer: hub/core/fields.js at shard-showcase@65485a9eae81. Changed: 500 m, plain arrays, and the land goes on to the edge of the square, not to a broken rim.
// The square's facts as three maps, so shaders on the card (ground, grass,
// crops) know what the page knows. 1024 x 1024 over 640 m, middle at 0, 0.
//   lie    height, metres in from the rim, metres off a road or path, shade of trees
//   grows  wheat, dug soil, crack, height of grass (metres)
//   wear   flax, short yard grass 0..1, flowers 0..1, dry 0..1
import { FIELDS, HALF, PLACES, fieldDepth, heightAt, longCrack, pathDistance, plate, rimDistance, ridge, roadDistance, troddenDistance } from './ground.js';
import { clamp, fbm, noise2, smooth } from './rng.js';

export const SPAN = 502.5, SIZE = 804;
export const shade = []; // trees and houses add [x, z, radius] here before the maps are made

let made;
export function fields() {
  if (made) return made;
  const n = SIZE * SIZE, lie = new Float32Array(n * 4), grows = new Uint8Array(n * 4), wear = new Uint8Array(n * 4);
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const k = (j * SIZE + i) * 4, x = ((i + 0.5) / SIZE - 0.5) * SPAN, z = ((j + 0.5) / SIZE - 0.5) * SPAN;
    const rim = rimDistance(x, z);
    const calm = smooth(2, 16, HALF - Math.max(Math.abs(x), Math.abs(z)));
    const road = roadDistance(x, z), path = pathDistance(x, z), free0 = Math.min(road, path), way = Math.min(troddenDistance(x, z), path);
    lie[k] = heightAt(x, z); lie[k + 1] = rim; lie[k + 2] = way; lie[k + 3] = 0;
    let wheat = 0, soil = 0, flax = 0, hay = 0, crop = -9;
    for (const f of FIELDS) {
      if (Math.abs(x - f.at[0]) > 45 || Math.abs(z - f.at[1]) > 45) continue;
      const d = fieldDepth(f, x, z); if (d > crop) crop = d;
      const on = smooth(0, 0.7, d) * smooth(0.1, 0.8, free0);
      if (f.kind === 'wheat') wheat = Math.max(wheat, on);
      else if (f.kind === 'flax') flax = Math.max(flax, on);
      else if (f.kind === 'hay') hay = Math.max(hay, on);
      else soil = Math.max(soil, on);
    }
    // cracks: the joints of the plates near the rim, and the long ones
    const near = (1 - smooth(8, 46, rim)) * calm, free = smooth(9, 24, road);
    const strip = x > -24 && x < 40 && z < -30 ? 0 : 1;
    const p = near * free > 0.02 ? plate(x, z, 15).joint : 9, lc = longCrack(x, z);
    const crack = Math.max((1 - smooth(0.05, 0.5, p)) * near * free * strip, (1 - smooth(-0.25, 0.35, lc)) * strip * calm);
    const town = Math.hypot(x, z);
    const yard = 1 - smooth(34, 52, town + 6 * noise2(x / 17, z / 17));
    const wake = 1 - smooth(20, 52, Math.hypot(x - PLACES.waking[0], z - PLACES.waking[1]));
    const level = x > -16 && x < 32 && z < -40 ? 1 : 0;
    let tall = 0.26 + 0.16 * fbm(x / 19 + 8, z / 19, 3) + 0.2 * smooth(0.1, 0.5, fbm(x / 60, z / 60 + 4, 2));
    tall = tall * (1 - yard * 0.5) + wake * 0.42;
    if (level) tall = Math.min(tall, 0.2);
    const green = 1 - smooth(8, 11, Math.hypot(x - PLACES.green.at[0], z - PLACES.green.at[1]));
    tall = tall * (1 - green) + 0.17 * green;
    tall = tall * (1 - hay) + 0.13 * hay;
    tall *= smooth(-0.1, 0.9, way) * (0.5 + 0.5 * smooth(0.4, 3, way));
    tall *= 1 - Math.max(wheat, soil, flax * 0.6); tall *= 1 - crack;
    if (crop > -1.5 && crop < 0.2) tall += 0.18; // the uncut edge of a field
    if (way < 0) tall = Math.max(tall, 0.13 * ridge(x, z, way) * (1 - Math.max(wheat, soil)));
    const verge = smooth(-0.5, 1.5, road); tall = tall * verge + Math.min(tall, 0.13) * (1 - verge); // boards ride over the whole road: short beside its earth
    grows[k] = wheat * 255; grows[k + 1] = soil * 255; grows[k + 2] = crack * 255; grows[k + 3] = clamp(tall / 1.2) * 255;
    const flower = smooth(0.12, 0.42, fbm(x / 27 + 70, z / 27, 3)) * (1 - yard * 0.6) * verge;
    wear[k] = flax * 255; wear[k + 1] = yard * 255; wear[k + 2] = clamp(flower + wake * 0.35) * 255;
    wear[k + 3] = clamp(0.5 + 0.9 * fbm(x / 48 - 20, z / 48, 3) - green * 0.5 + wake * 0.21 + hay * 0.35 + 0.14 * (1 - smooth(4, 30, rim))) * 255;
  }
  for (const [x, z, r] of shade) {
    const i0 = Math.floor(((x - r) / SPAN + 0.5) * SIZE), i1 = Math.ceil(((x + r) / SPAN + 0.5) * SIZE), j0 = Math.floor(((z - r) / SPAN + 0.5) * SIZE), j1 = Math.ceil(((z + r) / SPAN + 0.5) * SIZE);
    for (let j = Math.max(0, j0); j <= Math.min(SIZE - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(SIZE - 1, i1); i++) {
      const d = Math.hypot(((i + 0.5) / SIZE - 0.5) * SPAN - x, ((j + 0.5) / SIZE - 0.5) * SPAN - z) / r;
      const k = (j * SIZE + i) * 4 + 3; lie[k] = Math.max(lie[k], 1 - smooth(0.4, 1, d));
    }
  }
  made = { lie, grows, wear };
  return made;
}

/** read a map smoothly: which = 'grows' | 'wear' | 'lie', channel 0..3 */
export function sampleMap(which, channel, x, z) {
  const a = fields()[which], u = clamp((x / SPAN + 0.5) * SIZE - 0.5, 0, SIZE - 1.001), v = clamp((z / SPAN + 0.5) * SIZE - 0.5, 0, SIZE - 1.001), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = (j * SIZE + i) * 4 + channel, d = SIZE * 4;
  const s = (a[k] * (1 - f) + a[k + 4] * f) * (1 - g) + (a[k + d] * (1 - f) + a[k + d + 4] * f) * g;
  return which === 'lie' ? s : s / 255;
}
