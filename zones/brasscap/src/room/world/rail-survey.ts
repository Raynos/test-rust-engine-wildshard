// The track builder and the offline opening split need the same tunnel
// mouths, even after a change to the baked land. No renderer or physics here.
import { trackPath } from './layout.ts';
import type { RailKind, RailSpan } from './rail.ts';

const P: [number, number, number] = [0, 0, 0];
const T: [number, number, number] = [0, 0, 0];

export function frame(s: number): { x: number; y: number; z: number; tx: number; tz: number; nx: number; nz: number; yaw: number } {
  const path = trackPath();
  path.at(s, P);
  path.tangent(s, T);
  const l = Math.hypot(T[0], T[2]) || 1;
  const tx = T[0] / l;
  const tz = T[2] / l;
  return { x: P[0], y: P[1], z: P[2], tx, tz, nx: -tz, nz: tx, yaw: Math.atan2(tx, tz) };
}

export function surveyRail(g: { heightAt(x: number, z: number): number }) {
  const L = trackPath().length;
  // ---------------------------------------------------------------- survey
  const STEP = 1;
  const n = Math.floor(L / STEP);
  const kinds: RailKind[] = [];
  for (let i = 0; i < n; i++) {
    const f = frame(i * STEP);
    const h = Math.max(g.heightAt(f.x, f.z), g.heightAt(f.x + f.nx * 2, f.z + f.nz * 2), g.heightAt(f.x - f.nx * 2, f.z - f.nz * 2));
    const lo = Math.min(g.heightAt(f.x, f.z), g.heightAt(f.x + f.nx * 1.5, f.z + f.nz * 1.5), g.heightAt(f.x - f.nx * 1.5, f.z - f.nz * 1.5));
    kinds.push(h > f.y + 5 ? 'tunnel' : lo < f.y - 1.3 ? 'trestle' : 'grade');
  }
  // close one-sample gaps and grow trestles a little onto the banks
  for (let pass = 0; pass < 3; pass++) {
    const src = kinds.slice();
    for (let i = 0; i < n; i++) {
      if (src[i] !== 'grade') continue;
      if (src[(i + 1) % n] === 'trestle' || src[(i - 1 + n) % n] === 'trestle') kinds[i] = 'trestle';
    }
  }
  const spans: RailSpan[] = [];
  let start = 0;
  while (kinds[start] === kinds[(start - 1 + n) % n] && start < n) start++;
  for (let k = 0, i = start; k < n; ) {
    const kind = kinds[i % n]!;
    let len = 0;
    while (len < n - k && kinds[(i + len) % n] === kind) len++;
    spans.push({ kind, s0: i * STEP, s1: (i + len) * STEP });
    i += len;
    k += len;
  }
  return { kinds, spans };
}
