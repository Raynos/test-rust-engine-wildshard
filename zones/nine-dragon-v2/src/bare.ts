// Drawn floors that no solid box of the room's lies under: roofs and ledges where its hero never comes. Here people fly, and land on them.
import { BufferAttribute, BufferGeometry } from 'three';

type P = readonly [number, number, number];
/** Metres between the points that are looked at, and square metres from which a floor counts. */
const GRID = .5, LEAST = 3;
const up = (a: P, b: P, c: P): number => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const, w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const, n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]] as const, l = Math.hypot(...n); return l > 1e-9 ? n[1] / l : 0; };
function footing(a: P, b: P, c: P, each: (x: number, z: number, y: number) => void): void {
  if (up(a, b, c) <= .64) return; const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2], n = uz * wx - ux * wz;
  for (let x = Math.ceil(Math.min(a[0], b[0], c[0]) / GRID); x <= Math.floor(Math.max(a[0], b[0], c[0]) / GRID); x++) for (let z = Math.ceil(Math.min(a[2], b[2], c[2]) / GRID); z <= Math.floor(Math.max(a[2], b[2], c[2]) / GRID); z++) {
    const px = x * GRID - a[0], pz = z * GRID - a[2], s = (pz * wx - px * wz) / n, t = (px * uz - pz * ux) / n; if (s >= 0 && t >= 0 && s + t <= 1) each(x, z, a[1] + s * uy + t * wy);
  }
}
export function triangles(g: BufferGeometry, dy: number, each: (a: P, b: P, c: P) => void): void {
  const p = g.getAttribute('position').array, ix = g.index!.array, at = (i: number): P => [p[ix[i]! * 3]!, p[ix[i]! * 3 + 1]! + dy, p[ix[i]! * 3 + 2]!]; for (let i = 0; i < ix.length; i += 3) each(at(i), at(i + 1), at(i + 2));
}
const key = (x: number, z: number): number => (x + 2048) * 4096 + z + 2048, cell = (x: number, z: number, y: number): number => key(x, z) * 4096 + Math.round(y * 2) + 256;

/** `held`: what is solid. `drawn`: what isn't. Out come the drawn triangles of floors of 3 m2 and more, a metre wide, with nothing solid from half a metre under them to a man's height above. */
export function bare(held: readonly BufferGeometry[], drawn: readonly BufferGeometry[]): { geometry: BufferGeometry | null; m2: number } {
  const tops = new Map<number, number[]>(), open = new Map<number, [number, number, number]>(), kept = new Set<number>(), pos: number[] = []; let m2 = 0;
  for (const g of held) triangles(g, 0, (a, b, c) => footing(a, b, c, (x, z, y) => { const k = key(x, z), l = tops.get(k); if (l) l.push(y); else tops.set(k, [y]); }));
  for (const g of drawn) triangles(g, 0, (a, b, c) => footing(a, b, c, (x, z, y) => { if (!tops.get(key(x, z))?.some((t) => t > y - .5 && t < y + 2.2)) open.set(cell(x, z, y), [x, z, y]); }));
  const left = new Set(open.keys());
  for (const first of left) {
    left.delete(first); const patch = [first]; let [x0, z0] = open.get(first)!, x1 = x0, z1 = z0;
    for (let i = 0; i < patch.length; i++) { const [x, z, y] = open.get(patch[i]!)!; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) for (const h of [-.5, 0, .5]) { const k = cell(x + dx, z + dz, y + h); if (left.delete(k)) patch.push(k); } }
    if (patch.length * GRID * GRID < LEAST || Math.min(x1 - x0, z1 - z0) * GRID < 1) continue; m2 += patch.length * GRID * GRID;
    // (with a rim, for the little triangles between the points)
    for (const k of patch) { const [x, z, y] = open.get(k)!; for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const h of [-.5, 0, .5]) kept.add(cell(x + dx, z + dz, y + h)); }
  }
  for (const g of drawn) triangles(g, 0, (a, b, c) => {
    if (up(a, b, c) <= .64) return; let on = kept.has(cell(Math.round((a[0] + b[0] + c[0]) / 3 / GRID), Math.round((a[2] + b[2] + c[2]) / 3 / GRID), (a[1] + b[1] + c[1]) / 3)); if (!on) footing(a, b, c, (x, z, y) => { on ||= kept.has(cell(x, z, y)); });
    if (on) pos.push(...a, ...b, ...c);
  });
  if (!pos.length) return { geometry: null, m2 }; const geometry = new BufferGeometry(); geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); geometry.setIndex([...Array(pos.length / 3).keys()]); geometry.computeVertexNormals(); return { geometry, m2 };
}
