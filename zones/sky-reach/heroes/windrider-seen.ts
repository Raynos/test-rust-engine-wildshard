// Which parts of a body anybody ever sees. The windrider wears trousers under their boots, a head under their hair and
// some 1,700 pieces in all, and half of that never comes to light. It is looked at from all round, in many poses.
import type { HeroSurface } from '@engine2/sdk/hero';

/** Metres that one point of a look covers, and by which a corner may lie behind what is in front of it. */
const POINT = 0.002, BEHIND = 0.0015;

export interface Seen {
  /** For each triangle: in how many looks a point of it, or a corner, was in front. */
  often: Uint16Array;
  /** Points seen of it from its front and from its back. */
  front: Uint32Array; back: Uint32Array;
}

/** `poses` are where all corners are, each time. */
export function lookAt(index: Uint32Array, poses: readonly HeroSurface['position'][], ways: number): Seen {
  const many = index.length / 3, seen: Seen = { often: new Uint16Array(many), front: new Uint32Array(many), back: new Uint32Array(many) };
  poses.forEach((at, pose) => {
    const n = at.length / 3, x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n);
    for (let way = 0; way < ways; way++) {
      // Evenly over the sphere, and turned a little for each pose.
      const up = 1 - (2 * way + 1) / ways, turn = way * 2.399963 + pose * 0.7, flat = Math.sqrt(1 - up * up), d = [flat * Math.cos(turn), up, flat * Math.sin(turn)] as const, r = [Math.sin(turn), 0, -Math.cos(turn)] as const, u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]] as const;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const a = at[i * 3]!, b = at[i * 3 + 1]!, c = at[i * 3 + 2]!;
        x[i] = (a * r[0] + b * r[1] + c * r[2]) / POINT; y[i] = (a * u[0] + b * u[1] + c * u[2]) / POINT; z[i] = a * d[0] + b * d[1] + c * d[2];
        x0 = Math.min(x0, x[i]!); x1 = Math.max(x1, x[i]!); y0 = Math.min(y0, y[i]!); y1 = Math.max(y1, y[i]!);
      }
      const w = Math.ceil(x1 - x0) + 3, h = Math.ceil(y1 - y0) + 3, near = new Float32Array(w * h).fill(-Infinity), who = new Int32Array(w * h).fill(-1);
      for (let i = 0; i < n; i++) { x[i]! -= x0 - 1; y[i]! -= y0 - 1; }
      for (let t = 0; t < many; t++) {
        const a = index[t * 3]!, b = index[t * 3 + 1]!, c = index[t * 3 + 2]!, area = (x[b]! - x[a]!) * (y[c]! - y[a]!) - (x[c]! - x[a]!) * (y[b]! - y[a]!);
        if (area === 0) continue;
        const left = Math.ceil(Math.min(x[a]!, x[b]!, x[c]!)), right = Math.floor(Math.max(x[a]!, x[b]!, x[c]!)), low = Math.ceil(Math.min(y[a]!, y[b]!, y[c]!)), top = Math.floor(Math.max(y[a]!, y[b]!, y[c]!));
        for (let q = low; q <= top; q++) for (let p = left; p <= right; p++) {
          const s = ((p - x[a]!) * (y[c]! - y[a]!) - (x[c]! - x[a]!) * (q - y[a]!)) / area, v = ((x[b]! - x[a]!) * (q - y[a]!) - (p - x[a]!) * (y[b]! - y[a]!)) / area;
          if (s < 0 || v < 0 || s + v > 1) continue;
          const far = z[a]! + (z[b]! - z[a]!) * s + (z[c]! - z[a]!) * v, o = q * w + p;
          if (far > near[o]!) { near[o] = far; who[o] = area > 0 ? t : t + many; }
        }
      }
      const now = new Uint8Array(many);
      for (const t of who) if (t >= 0) { const of = t % many; now[of] = 1; if (t < many) seen.front[of]!++; else seen.back[of]!++; }
      // What is smaller than a point can fall between them.
      const open = new Uint8Array(n);
      for (let i = 0; i < n; i++) {
        // Past an outline there is only air, so its neighbours count too.
        const o = Math.round(y[i]!) * w + Math.round(x[i]!), front = Math.max(near[o]!, near[o - 1]!, near[o + 1]!, near[o - w]!, near[o + w]!);
        open[i] = z[i]! > front - BEHIND ? 1 : 0;
      }
      for (let t = 0; t < many; t++) if (now[t] || open[index[t * 3]!] || open[index[t * 3 + 1]!] || open[index[t * 3 + 2]!]) seen.often[t]!++;
    }
  });
  return seen;
}
