// The engine's own ws_noise2, so colour worked out here lines up with what the ground shader paints.
const pcg = (v: number): number => {
  const s = (Math.imul(v, 747796405) + 2891336453) >>> 0, w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0;
  return ((w >>> 22) ^ w) >>> 0;
};
const corner = (x: number, y: number): number => (pcg((x + y) >>> 0) >>> 8) * 5.9604644775390625e-8;
export function noise2(x: number, y: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), w = fy * fy * (3 - 2 * fy);
  const a = pcg(iy >>> 0), b = pcg((iy + 1) >>> 0), x0 = ix >>> 0, x1 = (ix + 1) >>> 0;
  const lo = corner(x0, a) + (corner(x1, a) - corner(x0, a)) * u, hi = corner(x0, b) + (corner(x1, b) - corner(x0, b)) * u;
  return lo + (hi - lo) * w;
}
