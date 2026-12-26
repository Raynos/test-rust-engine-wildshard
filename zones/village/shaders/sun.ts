/** Where the sun stands, in degrees, and the way to it. It never moves here, and the shade under the eaves counts on that. */
export const AZIMUTH = 128, ELEVATION = 42;
const a = (AZIMUTH * Math.PI) / 180, e = (ELEVATION * Math.PI) / 180;
export const SUN: readonly [number, number, number] = [Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)];
/** Across the sun's rays, level; and up across them. */
export const ACROSS: readonly [number, number, number] = [SUN[2] / Math.hypot(SUN[0], SUN[2]), 0, -SUN[0] / Math.hypot(SUN[0], SUN[2])];
export const UP: readonly [number, number, number] = [SUN[1] * ACROSS[2] - SUN[2] * ACROSS[1], SUN[2] * ACROSS[0] - SUN[0] * ACROSS[2], SUN[0] * ACROSS[1] - SUN[1] * ACROSS[0]];
