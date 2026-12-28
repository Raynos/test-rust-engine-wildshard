import { BANDS, KNEE, skies } from '../src/heaven.ts';
// The mean light of the sky below the horizon, by solid angle: what src/heaven.ts, `DEEP`, keeps for afar.
const s = skies(), sum = [0, 0, 0]; let all = 0;
[s.line, s.down].forEach((t, k) => {
  const { data, width: w, height: h } = t.image as { data: Uint8Array; width: number; height: number }, b = BANDS[k]!;
  for (let y = 0; y < h; y++) { const up = b.from + (y + .5) / h * (b.to - b.from); if (up > -.02) continue; const part = Math.cos(up); for (let x = 0; x < w; x += 4) { const c = [0, 1, 2].map((i) => { const v = data[(y * w + x) * 4 + i]! / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }), m = Math.max(...c), light = KNEE / Math.max(1 - m, .05); c.forEach((v, i) => { sum[i]! += v * light * part / w; }); all += part / w; } }
});
console.log(sum.map((v) => +(v / all).toFixed(4)));
