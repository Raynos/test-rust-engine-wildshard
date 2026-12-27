// The trailer's last step (hub/core/post.js, FINISH): linear light, after the exposure, becomes a finished colour from 0 to 1.
// Its bloom, its light sharpen and its grain are not in it. The exposure is that of its look by day, SKIES.day in hub/core/sky.js.
export const EXPOSURE = 0.72;
const CONTRAST = 1.06, SATURATION = 1.06;
/** a film curve on the brightest channel and on each channel, mixed: colours hold their hue, and only the very bright ones pale */
const curve = (x) => (x * (2.43 * x + 0.06)) / (x * (2.36 * x + 0.62) + 0.12), srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
export const develop = (light) => {
  const l = light[0] * 0.2126 + light[1] * 0.7152 + light[2] * 0.0722, c = light.map((v) => (Math.max(0, l + (v - l) * SATURATION) / 0.18) ** CONTRAST * 0.18);
  const p = Math.max(...c, 1e-5), k = curve(p) / p;
  return c.map((v) => srgb(Math.min(1, Math.max(0, v * k * 0.38 + curve(v) * 0.62))));
};
