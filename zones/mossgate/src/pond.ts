// Where a pond meets a stream that runs lower: it ends at the stream's edge and runs down to it over the last metre, instead of hanging over it as a second sheet.

/** A stream as it is drawn: `COLS + 1` points across, step after step. */
export interface Ribbon { pos: readonly number[]; index: readonly number[]; cols: number }

/** Metres over which a pond runs down to the stream. */
const RUN = 1.2, UNDER = .02;

/** The stream's water at a place: its height if it is there, else how far off its nearest edge is and how high that is. */
export function streamAt({ pos, index, cols }: Ribbon): (x: number, z: number) => { on: boolean; far: number; y: number } {
  const X = (i: number): number => pos[i * 3], Y = (i: number): number => pos[i * 3 + 1], Z = (i: number): number => pos[i * 3 + 2], rows = pos.length / 3 / (cols + 1);
  return (x, z) => {
    let on = -Infinity;
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t], index[t + 1], index[t + 2]], ux = X(b) - X(a), uz = Z(b) - Z(a), wx = X(c) - X(a), wz = Z(c) - Z(a), d = ux * wz - uz * wx; if (Math.abs(d) < 1e-9) continue;
      const qx = x - X(a), qz = z - Z(a), s = (qx * wz - qz * wx) / d, r = (qz * ux - qx * uz) / d;
      if (s >= -1e-6 && r >= -1e-6 && s + r <= 1 + 1e-6) on = Math.max(on, Y(a) + s * (Y(b) - Y(a)) + r * (Y(c) - Y(a)));
    }
    if (on > -Infinity) return { on: true, far: 0, y: on };
    let far = Infinity, y = 0;
    for (let k = 0; k + 1 < rows; k++) for (const c of [0, cols]) {
      const a = k * (cols + 1) + c, b = a + cols + 1, ux = X(b) - X(a), uz = Z(b) - Z(a), s = Math.min(1, Math.max(0, ((x - X(a)) * ux + (z - Z(a)) * uz) / Math.max(1e-9, ux * ux + uz * uz))), d = Math.hypot(X(a) + ux * s - x, Z(a) + uz * s - z);
      if (d < far) { far = d; y = Y(a) + (Y(b) - Y(a)) * s; }
    }
    return { on: false, far, y };
  };
}

/**
 * The pond's water at a place beside the stream: `level` further off. Where a bank stands higher than the way down, the water goes on under it, and the shore
 * is where the two meet. Laid on the land there, point by point, it came through between the points and the shore ran in teeth.
 */
export function runsDown(at: ReturnType<typeof streamAt>, level: number): (x: number, z: number) => { y: number; gone: boolean; near: boolean } {
  return (x, z) => {
    const s = at(x, z); if (s.on) return { y: Math.min(level, s.y - UNDER), gone: true, near: true };
    const t = Math.min(1, s.far / RUN), low = Math.min(level, s.y - UNDER);
    return { y: low + (level - low) * t * t * (3 - 2 * t), gone: false, near: s.far < RUN };
  };
}
