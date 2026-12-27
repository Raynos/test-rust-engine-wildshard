// What is left of Marin's cabin in the Marigold (STORY.md quest 4): one wall of it still up, where the ship's back
// broke, with her coat on its hook and her mug on its shelf. The only tidy thing in the wreck.
//
// Drawn into the wreck's own site: no draw of its own. The coat's pocket is `COAT_POCKET` (storyProps.ts puts the
// crown piece in it until Kit has it).
import * as THREE from 'three';
import { T, mixc } from '../geo.ts';
import { glowc } from '../models/flora.ts';
import type { Site } from '../models/kit.ts';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
/** The wall's foot on the hold's floor, in the wreck's own chart spot, turned to the sea chest; its +z faces the hold. */
export const CABIN = { x: -174.6, y: -2.62, z: 49.4, yaw: 0.78 };
/** in the wall's space */
export const COAT_POCKET = { x: -0.42, y: 1.02, z: 0.36 };
export const cabinMatrix = (): THREE.Matrix4 => T(CABIN.x, CABIN.y, CABIN.z, 0, CABIN.yaw, 0);

const OIL = 0xf2b03a, OIL_DK = 0xc87a2a, LINE = 0xc8463a, PAINT = 0x5aa09a;

/** Marin's coat: a deckhand's yellow oilskin, hung by its collar, arms down, open enough to show its red lining. */
function coat(s: Site, M: THREE.Matrix4): void {
  const N = 12, R = 9, rows: THREE.Vector3[][] = [];
  for (let j = 0; j <= R; j++) {
    const v = j / R, w = 0.1 + 0.2 * Math.min(1, v * 4.2) + 0.13 * v, y = 1.86 - 1.24 * v;
    rows.push([]);
    for (let i = 0; i <= N; i++) { const u = (i / N) * 2 - 1, a = u * 1.36; rows[j].push(V(Math.sin(a) * w, y - 0.07 * (1 - Math.cos(a)) * (1 - v), 0.09 + (0.06 + 0.12 * v) * Math.cos(a) + Math.sin(u * 11) * 0.02 * v).applyMatrix4(M)); }
  }
  for (let j = 0; j < R; j++) for (let i = 0; i < N; i++) {
    const mid = i === N / 2 || i === N / 2 - 1, open = mid && j > 1;
    s.b.quad(rows[j][i], rows[j + 1][i], rows[j + 1][i + 1], rows[j][i + 1], open ? LINE : j === R - 1 ? OIL_DK : mixc(OIL, OIL_DK, 0.5 * Math.max(0, Math.sin((i / N) * 22))));
  }
  const P = (x: number, y: number, z: number): THREE.Vector3 => V(x, y, z).applyMatrix4(M);
  // the turned-up collar, the arms, their cuffs, the pockets, the buttons
  s.b.tube([P(-0.05, 1.7, 0.16), P(-0.11, 1.83, 0.12), P(-0.07, 1.9, 0.04), P(0.07, 1.9, 0.04), P(0.11, 1.83, 0.12), P(0.05, 1.7, 0.16)], 0.032, 0.032, 6, LINE, { jitter: 0.02 });
  for (const q of [1, -1]) {
    s.b.tube([P(q * 0.26, 1.7, 0.1), P(q * 0.37, 1.45, 0.12), P(q * 0.4, 1.16, 0.15), P(q * 0.41, 0.98, 0.17)], 0.085, 0.075, 7, OIL, { jitter: 0.03 });
    s.b.tube([P(q * 0.4, 1.07, 0.16), P(q * 0.412, 0.97, 0.17)], 0.092, 0.092, 7, OIL_DK, { jitter: 0.02 });
    s.b.box(0.17, 0.14, 0.03, OIL_DK, M.clone().multiply(T(q * 0.22, 1.0, 0.245, -0.1, q * 0.55, 0)), { jitter: 0.02 });
  }
  for (let i = 0; i < 4; i++) s.b.ico(0.021, 1, 0xf6e6c0, M.clone().multiply(T(0.085, 1.55 - i * 0.2, 0.185 + i * 0.023)), { jitter: 0 });
}

export function marinsCabin(s: Site): void {
  const M = cabinMatrix(), m = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.Matrix4 => M.clone().multiply(T(x, y, z, rx, ry, rz));
  // the wall: painted planks between two posts, its top torn; a strip of the deck it stood on
  s.b.box(4.0, 0.16, 1.5, 0x8a6844, m(0, 0.06, 0.5), { jitter: 0.05 });
  for (let i = 0; i < 9; i++) { const h = 2.42 + [0.1, 0.32, 0.2, 0.42, 0.36, 0.5, 0.16, -0.24, -0.62][i]; s.b.box(0.4, h, 0.1, mixc(PAINT, i % 2 ? 0xffffff : 0x2a4a5a, 0.1), m((i - 4) * 0.42, h / 2, 0, 0, 0, (i % 3 - 1) * 0.008), { jitter: 0.04 }); }
  for (const q of [1, -1]) s.b.box(0.2, q > 0 ? 2.3 : 3.0, 0.22, 0x6a4a30, m(q * 1.95, q > 0 ? 1.15 : 1.5, 0), { jitter: 0.05 });
  s.b.box(3.8, 0.12, 0.08, 0x7a5636, m(0, 1.9, 0.07), { jitter: 0.04 }).box(3.8, 0.2, 0.08, 0x7a5636, m(0, 0.24, 0.07), { jitter: 0.04 });
  s.solid(4.1, 2.8, 0.3, m(0, 1.4, 0));
  // the hook, and her coat on it
  s.b.tube([V(-0.62, 1.95, 0.1), V(-0.62, 1.93, 0.2), V(-0.62, 1.99, 0.23)].map((p) => p.applyMatrix4(M)), 0.022, 0.018, 5, 0xe8b850, { jitter: 0 });
  s.plain(() => coat(s, m(-0.62, 0, 0.05)));
  // the shelf: her mug, three books, a bottle with a flower that dried
  s.b.box(1.3, 0.06, 0.32, 0xb98a58, m(0.72, 1.3, 0.2), { jitter: 0.03 }).box(0.06, 0.2, 0.22, 0x7a5636, m(0.25, 1.19, 0.16)).box(0.06, 0.2, 0.22, 0x7a5636, m(1.2, 1.19, 0.16));
  s.b.lathe([[0.001, 0.012], [0.075, 0.0], [0.085, 0.03], [0.085, 0.2], [0.093, 0.212], [0.076, 0.212], [0.07, 0.17], [0.001, 0.16]], 14, (p) => (p.y > V(0, 1.33 + 0.198, 0).applyMatrix4(M).y ? 0x2f6fd0 : 0xf8f4ea), m(0.5, 1.33, 0.24), { jitter: 0.01 });
  s.b.tube([V(0.585, 1.49, 0.24), V(0.65, 1.47, 0.25), V(0.65, 1.4, 0.25), V(0.585, 1.375, 0.24)].map((p) => p.applyMatrix4(M)), 0.014, 0.014, 5, 0xf8f4ea, { jitter: 0 });
  s.b.box(0.05, 0.05, 0.012, 0xe8483a, m(0.5, 1.44, 0.327, 0, 0, 0.785), { jitter: 0 }); // (a red diamond: her neckerchief's own)
  for (const [i, c, h] of [[0, 0xc8463a, 0.26], [1, 0x3a6ab0, 0.3], [2, 0xe0b050, 0.24]] as const) s.b.box(0.06, h, 0.2, c, m(0.86 + i * 0.07, 1.33 + h / 2, 0.19, 0, 0, i === 2 ? -0.16 : 0), { jitter: 0.02 });
  s.b.lathe([[0.05, 0], [0.055, 0.12], [0.02, 0.17], [0.024, 0.22]], 8, 0x7ac8b0, m(1.2, 1.33, 0.2), { jitter: 0.02 }).tube([V(1.2, 1.5, 0.2), V(1.22, 1.68, 0.2), V(1.27, 1.78, 0.22)].map((p) => p.applyMatrix4(M)), 0.008, 0.006, 4, 0x8a9a4a, { jitter: 0 }).ico(0.045, 1, 0xf6a0b0, m(1.28, 1.79, 0.225, 0, 0, 0), { jitter: 0.05 });
  // a child's drawing, pinned: two people in a boat, one of them small
  s.b.box(0.46, 0.36, 0.012, 0xfaf2dc, m(0.72, 2.2, 0.065, 0, 0, 0.05), { jitter: 0 }).box(0.3, 0.05, 0.012, 0x3a78c8, m(0.72, 2.09, 0.075, 0, 0, 0.05), { jitter: 0 }).box(0.2, 0.05, 0.012, 0xb0703a, m(0.72, 2.14, 0.08, 0, 0, 0.05), { jitter: 0 });
  s.b.box(0.035, 0.14, 0.012, 0x1f7a80, m(0.69, 2.22, 0.08), { jitter: 0 }).box(0.035, 0.09, 0.012, 0xe8483a, m(0.77, 2.2, 0.08), { jitter: 0 }).ico(0.028, 1, 0xefb688, m(0.69, 2.31, 0.08), { jitter: 0 }).ico(0.026, 1, 0xefb688, m(0.77, 2.27, 0.08), { jitter: 0 });
  // her sea-boots, side by side, and a lamp that is still going
  for (const q of [0, 1]) s.b.cyl(0.085, 0.08, 0.36, 8, 0x5a3a2c, m(0.52 + q * 0.23, 0.32, 0.32), { jitter: 0.03 }).box(0.15, 0.11, 0.28, 0x5a3a2c, m(0.52 + q * 0.23, 0.2, 0.41), { jitter: 0.03 });
  s.b.tube([V(-1.62, 2.4, 0.08), V(-1.62, 2.42, 0.3)].map((p) => p.applyMatrix4(M)), 0.02, 0.02, 5, 0x3a3a48).box(0.2, 0.05, 0.2, 0x3a3a48, m(-1.62, 2.36, 0.3)).ico(0.1, 1, glowc(0xffd08a, 0.8), m(-1.62, 2.23, 0.3), { jitter: 0 }).box(0.2, 0.05, 0.2, 0x3a3a48, m(-1.62, 2.1, 0.3));
  const l = V(-0.7, 2.1, 1.1).applyMatrix4(M);
  s.light(l.x, l.y, l.z, 0xffc878, 8, true);
}
