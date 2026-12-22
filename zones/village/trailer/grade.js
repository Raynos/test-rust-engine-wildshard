// The film was developed with its own curve, the engine has another, which pales strong colours. This finds the colour
// that comes out of the engine's curve in sunlight as the trailer's colour came out of the film's (hub/core/post.js).
const EXPOSURE = 0.8, SUNLIT = 1.18, SATURATION = 1.06, CONTRAST = 1.06;
const IN = [0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777], OUT = [1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602];
const invert = ([a, b, c, d, e, f, g, h, i]) => { const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, k = 1 / (a * A + b * B + c * C); return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v * k); };
const by = (m, v) => [0, 3, 6].map((r) => m[r] * v[0] + m[r + 1] * v[1] + m[r + 2] * v[2]), INI = invert(IN), OUTI = invert(OUT);
const curve = (x) => (x * (2.43 * x + 0.06)) / (x * (2.36 * x + 0.62) + 0.12);
function film(rgb) {
  let c = rgb.map((v) => v * EXPOSURE); const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  c = c.map((v) => (Math.max(0, l + (v - l) * SATURATION) / 0.18) ** CONTRAST * 0.18);
  const p = Math.max(...c, 1e-5), k = curve(p) / p;
  return c.map((v) => Math.min(0.97, v * k * 0.38 + curve(v) * 0.62));
}
/** y = (v (v + a) - b) / (v (c v + d) + e), solved for v */
const back = (y) => { const q = 1 - 0.983729 * y, r = 0.0245786 - 0.432951 * y, s = -0.000090537 - 0.238081 * y; return (-r + Math.sqrt(Math.max(0, r * r - 4 * q * s))) / (2 * q); };
/** finished light: a sky, a glow */
export const gradeLight = (rgb) => by(INI, by(OUTI, film(rgb)).map((y) => back(Math.min(0.985, Math.max(0, y))))).map((v) => Math.max(0, v * 0.6));
/** the colour of a thing, linear */
export const grade = (rgb) => gradeLight(rgb.map((v) => v * SUNLIT)).map((v) => v / SUNLIT);
