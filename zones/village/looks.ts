// Stand-ins for the village's shaders in the SDK's preview picture. The game never loads this file.
import type { Look } from '@engine2/sdk/picture';
import type { Vec3 } from '@engine2/sdk/pack';
import { fbm, fbm3, noise, noise3 } from './trailer/noise.js';
import { map, mix3, smooth } from './parts/land.ts';
import { AIR, LAWN, SKY, STRAW_MOST, TALL } from './shaders/index.ts';

const SUN = [0.5856, 0.6691, 0.4575], POWER = [5, 4.5, 3.7];
const plant = (air: readonly number[]): Look => ({ keepNormals: true, shade: (p) => {
    const f = smooth(AIR.from, AIR.to, p.dist); p.r *= 1 + (air[0] - 1) * f; p.g *= 1 + (air[1] - 1) * f; p.b *= 1 + (air[2] - 1) * f;
    const through = 0.35 + 0.65 * Math.min(1, Math.max(0, -(p.vx * SUN[0] + p.vy * SUN[1] + p.vz * SUN[2]) * 0.5 + 0.5)) ** 3, k = 0.3183 * 0.55, up = [0.37, 0.66, 1.39], g = (c: number, i: number, w: number): number => Math.max(0, c) ** 0.8 * w * (POWER[i] * p.sun * through + up[i] * p.sky * 0.25) * k;
    p.glowR = g(p.r, 0, 1.3); p.glowG = g(p.g, 1, 1.1); p.glowB = g(p.b, 2, 0.5);
    if (p.dist > 0) { p.ny += 0.6; const l = Math.hypot(p.nx, p.ny, p.nz) || 1; p.nx /= l; p.ny /= l; p.nz /= l; }
  } });
export const looks: Record<string, Look> = {
  village_ground: { shade: (p) => {
    const near = 1 - smooth(20, 90, p.dist), grit = noise(p.x * 7, p.z * 7) * 0.4 + noise(p.x * 23, p.z * 23) * 0.35 + 0.125, high = map('grows', 3, p.x, p.z) * 1.2, wheat = map('grows', 0, p.x, p.z), crop = wheat + 0.5 * map('grows', 1, p.x, p.z) * (1 - wheat);
    const cover = smooth(0.02, 0.11, high) * smooth(-0.6, 0.7, map('lie', 2, p.x, p.z)) * (1 - crop), short = 1 - smooth(0.16, 0.26, high), air = smooth(AIR.from, AIR.to, p.dist), shut = smooth(LAWN.from, LAWN.to, p.dist), far = smooth(TALL.from, TALL.to, p.dist);
    const e = cover * short * (1 - shut) * smooth(0.35, 0.75, noise(p.x * 1.9, p.z * 1.9)) * LAWN.much, k = 1 + (grit - 0.5) * near;
    let [r, g, b] = [p.r, p.g, p.b].map((v, i) => {
      const lawn = LAWN.under + (LAWN.tone[i] - LAWN.under) * shut, tall = TALL.under + (TALL.tone[i] - TALL.under) * far, own = tall + (lawn - tall) * short;
      return (v + (LAWN.earth[i] - v) * e) * k * (1 + (own + (AIR.grass[i] - own) * air - 1) * cover) * (1 + (AIR.corn[i] - 1) * air * crop);
    });
    const way = (1 - smooth(-0.6, 0.7, map('lie', 2, p.x, p.z))) * (1 - crop) + (grit - 0.5) * 0.5, rim = smooth(0.12, 0.4, way) * (1 - smooth(0.55, 0.95, way)) * near * 0.75;
    const feet = cover * (1 - smooth(5, 15, p.dist)), streak = (a: number, b: number): number => noise(a * 3.8, b * 44) * 0.4 + noise(a * 12.5, b * 103) * 0.35 + 0.125, s = smooth(0.4, 0.62, Math.max(streak(p.x * 0.9 - p.z * 0.42, p.x * 0.42 + p.z * 0.9), streak(p.x * 0.36 - p.z * 0.93, p.x * 0.93 + p.z * 0.36)));
    r *= 1 + (0.55 + 1.15 * s - 1) * feet; g *= 1 + (0.58 + 0.97 * s - 1) * feet; b *= 1 + (0.55 + 0.55 * s - 1) * feet;
    p.r = r + (LAWN.soil[0] * (0.5 + grit) - r) * rim; p.g = g + (LAWN.soil[1] * (0.5 + grit) - g) * rim; p.b = b + (LAWN.soil[2] * (0.5 + grit) - b) * rim;
    const core = smooth(0.6, 0.97, map('grows', 2, p.x, p.z)) * smooth(0.45, 0.9, p.ny) * (0.35 + 0.65 * noise(p.x * 0.22, p.z * 0.22));
    p.glowR = 0.75 * core; p.glowG = 1.75 * core; p.glowB = 1.6 * core;
  } },
  village_matter: { shade: (p) => { const k = p.dist > 150 ? 0.95 : 0.64 + 0.4 * fbm3(p.x * 2, p.y * 2, p.z * 2) + (p.dist < 60 ? 0.25 * noise3(p.x * 23, p.y * 7, p.z * 23) : 0.125); p.r *= k; p.g *= k; p.b *= k; } },
  village_thatch: { shade: (p) => { p.r *= STRAW_MOST; p.g *= STRAW_MOST; p.b *= STRAW_MOST; } },
  village_plant: plant([1, 1, 1]), lawn: plant(AIR.grass), grass: plant(AIR.grass), stalk: plant(AIR.grass), corn: plant(AIR.corn),
};
export function sky(x: number, y: number, z: number): Vec3 {
  const sd = Math.max(0, x * SUN[0] + y * SUN[1] + z * SUN[2]), sl = Math.hypot(SUN[0], SUN[2]), hl = Math.hypot(x, z) + 1e-5, az = ((x * SUN[0] + z * SUN[2]) / (sl * hl)) * 0.5 + 0.5;
  let c = mix3(mix3(SKY.horizon, SKY.warm, az ** 6), SKY.zenith, 1 - (1 - Math.min(1, Math.max(0, y))) ** 2.6);
  c = mix3(c, SKY.below, smooth(0, -0.35, y));
  if (y > 0.01) {
    const u = (x / (y + 0.06)) * 0.95 + 3.1, v = (z / (y + 0.06)) * 0.95 + 1.7, thick = fbm(u, v, 5), lee = fbm(u + (SUN[0] / sl) * 0.22, v + (SUN[2] / sl) * 0.22, 4), cover = smooth(0.53, 0.68, thick) * smooth(0.02, 0.12, y);
    const lit = Math.min(1, Math.max(0, 0.75 + (thick - lee) * 3.2 - smooth(0.62, 0.85, thick) * 0.35)), w = 1 + 0.5 * sd ** 8, cloud = mix3(SKY.cloudShade, SKY.cloudLit, lit).map((q) => q * w);
    c = mix3(c, mix3(cloud, c, 0.55 * (1 - smooth(0.05, 0.35, y))), cover * 0.92);
  }
  const g = sd ** 9 * 0.22 + sd ** 90 * 0.5 + sd ** 1400 * 2.2;
  return [c[0] + SKY.glow[0] * g, c[1] + SKY.glow[1] * g, c[2] + SKY.glow[2] * g];
}
