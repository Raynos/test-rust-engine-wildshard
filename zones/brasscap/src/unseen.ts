// What stands inside other things or lies pressed against them: a board's end in a post, a crate's floor on the boards below. Nobody can see it, and it is left out.

/** One shape: nine numbers a face, corner after corner, in the room's metres. `stays`: it never goes by distance. `trim`: its own faces are asked about too. */
export interface Thing { faces: ArrayLike<number>; stays: boolean; trim: boolean }
/** Metres a side of the cubes the faces are sorted into; how close is pressed against; and how far a look goes until it counts as open. */
const CUBE = 1, CLOSE = .005, FAR = 12;
/** A look starts so far off its own face, in metres. */
const OFF = 2e-4;
/** Looks go so many ways from a point, evenly over the ball, and never two neighbours one after the other: most faces are seen at the first or second. */
const N = 160, WAYS = Array.from({ length: N }, (_, k) => { const i = k * 67 % N, y = 1 - (2 * i + 1) / N, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
/** So near the zone's edge nothing is left out, in metres, as in buried.ts. */
const LINE = 16, WIDE = 500;

/**
 * Which faces of each thing nobody can ever see, by their numbers. From 15 points of such a face every way out ends at the back of another face within
 * 12 m, so it is inside something; or all 15 have a face less than 5 mm before them. Only its own shape may cover a face, or one that never goes: what
 * leaves at another distance would lay it bare. `houses`, two corners each: where one can walk in, nothing is left out.
 */
export function unseen(things: readonly Thing[], houses: readonly (readonly number[])[] = []): Set<number>[] {
  const total = things.reduce((n, t) => n + t.faces.length / 9, 0), T = new Float64Array(total * 9), owner = new Uint16Array(total), first: number[] = [], cubes = new Map<number, number[]>(), key = (x: number, y: number, z: number): number => ((x + 512) * 2048 + y + 512) * 2048 + z + 512;
  let n = 0; things.forEach((t, k) => { first.push(n); T.set(t.faces, n * 9); owner.fill(k, n, n += t.faces.length / 9); });
  for (let t = 0; t < total; t++) {
    const o = t * 9, [a, b] = [Math.min, Math.max].map((f) => [0, 1, 2].map((r) => Math.floor(f(T[o + r], T[o + 3 + r], T[o + 6 + r]) / CUBE)));
    for (let x = a[0]; x <= b[0]; x++) for (let y = a[1]; y <= b[1]; y++) for (let z = a[2]; z <= b[2]; z++) { const at = key(x, y, z), list = cubes.get(at); if (list) list.push(t); else cubes.set(at, [t]); }
  }
  /** The first face on the way, up to `far` metres: 1 for its front, -1 for its back, 0 for none. */
  const met = (px: number, py: number, pz: number, [dx, dy, dz]: readonly number[], far: number, self: number): number => {
    const cell = [px, py, pz].map((v) => Math.floor(v / CUBE)), d = [dx, dy, dz], next = [px, py, pz].map((v, r) => d[r] ? ((cell[r] + (d[r] > 0 ? 1 : 0)) * CUBE - v) / d[r] : Infinity); let best = far, side = 0;
    for (;;) {
      for (const t of cubes.get(key(cell[0], cell[1], cell[2])) ?? []) {
        if (t === self || owner[t] !== owner[self] && !things[owner[t]].stays) continue;
        const o = t * 9, ax = T[o], ay = T[o + 1], az = T[o + 2], ux = T[o + 3] - ax, uy = T[o + 4] - ay, uz = T[o + 5] - az, vx = T[o + 6] - ax, vy = T[o + 7] - ay, vz = T[o + 8] - az;
        const qx = dy * vz - dz * vy, qy = dz * vx - dx * vz, qz = dx * vy - dy * vx, det = ux * qx + uy * qy + uz * qz; if (Math.abs(det) < 1e-12) continue;
        const wx = px - ax, wy = py - ay, wz = pz - az, u = (wx * qx + wy * qy + wz * qz) / det; if (u < 0 || u > 1) continue;
        const rx = wy * uz - wz * uy, ry = wz * ux - wx * uz, rz = wx * uy - wy * ux, v = (dx * rx + dy * ry + dz * rz) / det; if (v < 0 || u + v > 1) continue;
        const l = (vx * rx + vy * ry + vz * rz) / det; if (l > 0 && l < best) { best = l; side = det > 0 ? 1 : -1; }
      }
      const m = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2; if (next[m] > best) return side; cell[m] += d[m] > 0 ? 1 : -1; next[m] += CUBE / Math.abs(d[m]);
    }
  };
  return things.map((thing, k) => {
    const out = new Set<number>(); if (!thing.trim) return out;
    for (let t = first[k], i = 0; i < thing.faces.length / 9; i++, t++) {
      const o = t * 9; if ([0, 2, 3, 5, 6, 8].some((c) => T[o + c] < LINE || T[o + c] > WIDE - LINE) || houses.some((h) => [0, 3, 6].some((c) => [0, 1, 2].every((r) => T[o + c + r] > h[r] && T[o + c + r] < h[r + 3])))) continue;
      const u = [0, 1, 2].map((r) => T[o + 3 + r] - T[o + r]), v = [0, 1, 2].map((r) => T[o + 6 + r] - T[o + r]), up = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], long = Math.hypot(...up); if (long < 1e-9) continue;
      const w = up.map((c) => c / long), points: number[][] = []; for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4 - a; b++) points.push([0, 1, 2].map((r) => T[o + r] + u[r] * (.02 + .235 * a) + v[r] * (.02 + .235 * b) + w[r] * OFF));
      if (points.every(([x, y, z]) => met(x, y, z, w, CLOSE, t) !== 0) || points.every(([x, y, z]) => WAYS.every((d) => d[0] * w[0] + d[1] * w[1] + d[2] * w[2] < .02 || met(x, y, z, d, FAR, t) < 0))) out.add(i);
    }
    return out;
  });
}
