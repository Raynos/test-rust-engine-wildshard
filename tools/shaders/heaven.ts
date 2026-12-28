// The clouds of the world's one sky: the village's heaps, marched through once and kept without any colour, so that the light of every hour can
// fall on them. `node tools/shaders/heaven.ts FOLDER` writes heaven.pgm and heaven-low.pgm, and says how to pack them for crates/gpu/src/heaven.
// Four pictures lie in each, one below the other: the root of the sun's light, of the sky's, of the haze before the cloud, and of its cover.
import { writeFileSync } from 'node:fs';
import { PER, heaps, march, noiseBox } from '../../packages/sdk/src/clouds-march.ts';

/** As in packages/sdk/src/clouds.ts and zones/village/shaders/index.ts, `heaped`. */
const EVEN = 0.6, BOW = 1 - EVEN, TOP = Math.PI / 2, AZIMUTH = (128 * Math.PI) / 180, UP = (42 * Math.PI) / 180, COVER = 0.5, SEED = 'heaps';
/** What a byte of 255 stands for, in crates/gpu/src/wgsl/heaven.wgsl too. */
const MOST = [1.6, 1.6, 1, 1];
const wide = 4096, high = 640, folder = process.argv[2]!;
const heights = Array.from({ length: high }, (_, j) => { const v = (j + 0.5) / high; return v * (EVEN + BOW * v) * TOP; });
const sun = [Math.sin(AZIMUTH) * Math.cos(UP), Math.sin(UP), -Math.cos(AZIMUTH) * Math.cos(UP)] as const;
const seen = march({ sun, eye: [-74, -400, 88], cover: COVER, seed: SEED, shift: [-277.2, -97], turn: (17 * Math.PI) / 180, wide, heights }, noiseBox(), heaps(SEED, COVER), 0, high);
const parts = new Float32Array(wide * high * 4), most = [0, 0, 0, 0];
for (let i = 0, p = 0, q = 0; i < wide * high; i++, p += PER, q += 4) {
  const lit = seen[p]!, shade = seen[p + 1]!, far = seen[p + 2]!, left = seen[p + 3]!, ice = seen[p + 4]!, cloud = 1 - left, all = 1 - left * (1 - ice), haze = far > 0 ? 1 - Math.exp(-Math.max(far - 2500, 0) / 26000) : 0;
  // Where there is no cloud stands the light of a thin one, so that no dark rim comes in between two pixels.
  const own = all < 0.004 ? [0.42, 0.5, 0, all] : [(lit * (1 - haze) + left * ice * 0.42) / all, (shade * (1 - haze) + left * ice * 0.5) / all, (cloud * haze) / all, all];
  own.forEach((v, k) => { parts[q + k] = v; most[k] = Math.max(most[k]!, v); });
}
console.log('greatest', most.map((v) => v.toFixed(3)).join(' '));
for (const [name, by] of [['heaven', 1], ['heaven-low', 2]] as const) {
  const w = wide / by, h = high / by, grey = new Uint8Array(w * h * 4);
  for (let k = 0; k < 4; k++) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let sum = 0; for (let b = 0; b < by; b++) for (let a = 0; a < by; a++) sum += parts[((j * by + b) * wide + i * by + a) * 4 + k]!;
    grey[(k * h + j) * w + i] = Math.round(Math.sqrt(Math.min(1, sum / by / by / MOST[k]!)) * 255);
  }
  writeFileSync(`${folder}/${name}.pgm`, Buffer.concat([Buffer.from(`P5\n${w} ${h * 4}\n255\n`), grey]));
  console.log(`cwebp -q 75 -m 6 ${folder}/${name}.pgm -o crates/gpu/src/heaven/${name}.webp`);
}
