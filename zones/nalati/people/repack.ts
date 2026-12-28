// A smaller picture for the same bodies: only the parts of it that some triangle shows, laid close together. What is drawn at its own size is
// copied dot for dot; a region may be made smaller, and less so in one stretch of it than in the rest, such as a face against the back of its head.
// Knows nothing of this zone. Corners get their new places in the picture; there are no more of them than before.

export interface Dots { data: Uint8Array; width: number; height: number }
/** How long a stretch of the old picture is in the new one: from each place on, so many new dots for an old one. */
export type Stretch = readonly (readonly [from: number, size: number])[];
export interface Region { x0: number; y0: number; x1: number; y1: number; across: Stretch; down: Stretch }

const along = (s: Stretch, v: number): number => { let sum = 0; for (let i = 0; i < s.length; i++) { const [from, size] = s[i]!, to = s[i + 1]?.[0] ?? Infinity; if (v <= from) break; sum += (Math.min(v, to) - from) * size; } return v < s[0]![0] ? (v - s[0]![0]) * s[0]![1] : sum; };
const back = (s: Stretch, v: number): number => { let sum = 0; for (let i = 0; i < s.length; i++) { const [from, size] = s[i]!, to = s[i + 1]?.[0] ?? Infinity, l = (to - from) * size; if (v <= sum + l || i === s.length - 1) return from + (v - sum) / size; sum += l; } return v; };

/** The picture as `wide` times `wide` dots, and `uv` changed in place. `shows` says which corners have a place in the picture. */
export function repack(picture: Dots, uv: Float32Array, shows: (corner: number) => boolean, lists: readonly Uint32Array[], regions: readonly Region[], wide: number): { picture: Dots; said: string } {
  const W = picture.width, H = picture.height, up: number[] = [], top = (a: number): number => { while (up[a] !== a) a = up[a] = up[up[a]!]!; return a; };
  // Triangles that share a point of the picture are one part, whoever's they are.
  const points = new Map<string, number>(), seen = new Set<string>(), all: { P: [number, number][]; at: number }[] = [], dot = (v: number): string => `${Math.round(uv[v * 2]! * W * 16)} ${Math.round(uv[v * 2 + 1]! * H * 16)}`;
  const point = (v: number): number => { const k = dot(v); let n = points.get(k); if (n === undefined) { points.set(k, n = up.length); up.push(n); } return n; };
  for (const l of lists) for (let i = 0; i < l.length; i += 3) {
    const t = [l[i]!, l[i + 1]!, l[i + 2]!]; if (!shows(t[0]!)) continue; const n = t.map(point), key = [...n].sort((a, b) => a - b).join(); if (seen.has(key)) continue; seen.add(key);
    for (const o of n) { const a = top(o), b = top(n[0]!); if (a !== b) up[a] = b; } all.push({ P: t.map((v) => [uv[v * 2]! * W, uv[v * 2 + 1]! * H]), at: n[0]! });
  }
  interface Part { x0: number; y0: number; x1: number; y1: number; region?: Region; w: number; h: number; x: number; y: number; from: [number, number]; mask: Uint8Array; made: [number, number][][] }
  const parts = new Map<number, Part>(); for (const { P, at } of all) {
    const k = top(at), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), x0 = Math.max(0, Math.floor(Math.min(...xs) - 1)), y0 = Math.max(0, Math.floor(Math.min(...ys) - 1)), x1 = Math.min(W, Math.ceil(Math.max(...xs) + 1)), y1 = Math.min(H, Math.ceil(Math.max(...ys) + 1)); let p = parts.get(k);
    if (!p) parts.set(k, p = { x0, y0, x1, y1, w: 0, h: 0, x: 0, y: 0, from: [0, 0], mask: new Uint8Array(), made: [] }); p.x0 = Math.min(p.x0, x0); p.y0 = Math.min(p.y0, y0); p.x1 = Math.max(p.x1, x1); p.y1 = Math.max(p.y1, y1); p.made.push(P);
  }
  // What each shows, and a dot around it.
  for (const p of parts.values()) {
    const w = p.x1 - p.x0; p.mask = new Uint8Array(w * (p.y1 - p.y0)); for (const [a, b, c] of p.made as [[number, number], [number, number], [number, number]][]) {
      const s = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]) < 0 ? -1 : 1, P = [a, b, c], xs = P.map((q) => q[0]), ys = P.map((q) => q[1]);
      for (let y = Math.max(p.y0, Math.floor(Math.min(...ys) - 1)); y < Math.min(p.y1, Math.max(...ys) + 1); y++) for (let x = Math.max(p.x0, Math.floor(Math.min(...xs) - 1)); x < Math.min(p.x1, Math.max(...xs) + 1); x++) {
        let inside = true; for (let k = 0; k < 3 && inside; k++) { const u = P[k]!, v = P[(k + 1) % 3]!, len = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; inside = s * ((v[0] - u[0]) * (y + 0.5 - u[1]) - (v[1] - u[1]) * (x + 0.5 - u[0])) / len > -1; }
        if (inside) p.mask[(y - p.y0) * w + x - p.x0] = 1;
      }
    }
  }
  for (const p of parts.values()) {
    const g = p.region = regions.find((r) => p.x0 >= r.x0 - 1 && p.y0 >= r.y0 - 1 && p.x1 <= r.x1 + 1 && p.y1 <= r.y1 + 1);
    p.from = g ? [along(g.across, p.x0 - g.x0), along(g.down, p.y0 - g.y0)] : [p.x0, p.y0]; p.w = g ? Math.ceil(along(g.across, p.x1 - g.x0) - p.from[0]) : p.x1 - p.x0; p.h = g ? Math.ceil(along(g.down, p.y1 - g.y0) - p.from[1]) : p.y1 - p.y0;
  }
  // The highest first, each as low as it goes.
  const roof = new Int32Array(wide), order = [...parts.values()].sort((a, b) => b.h - a.h || b.w - a.w); let foot = 0;
  for (const p of order) {
    let best = Infinity, at = -1, waste = Infinity; for (let x = 0; x + p.w <= wide; x++) { let y = 0, sum = 0; for (let i = 0; i < p.w; i++) { y = Math.max(y, roof[x + i]!); sum += roof[x + i]!; } const empty = y * p.w - sum; if (y + p.h < best || (y + p.h === best && empty < waste)) { best = y + p.h; at = x; waste = empty; } }
    p.x = at; p.y = best - p.h; foot = Math.max(foot, best); for (let i = 0; i < p.w; i++) roof[at + i] = best;
  }
  const area = order.reduce((n, p) => n + p.w * p.h, 0), said = `${order.length} parts of the picture, ${(area / wide / wide * 100).toFixed(0)} % of ${wide} x ${wide}, down to ${foot}`; if (foot > wide) throw new Error(`The parts don't fit: ${said}`);
  const out = new Uint8Array(wide * wide * 4), whose = new Uint8Array(wide * wide), S = picture.data;
  for (const p of parts.values()) for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    const g = p.region, x0 = g ? g.x0 + back(g.across, p.from[0] + x) : p.x0 + x, x1 = g ? g.x0 + back(g.across, p.from[0] + x + 1) : x0 + 1, y0 = g ? g.y0 + back(g.down, p.from[1] + y) : p.y0 + y, y1 = g ? g.y0 + back(g.down, p.from[1] + y + 1) : y0 + 1, sum = [0, 0, 0, 0]; let full = 0;
    for (let j = Math.floor(y0 + 1e-6); j < y1 - 1e-6; j++) for (let i = Math.floor(x0 + 1e-6); i < x1 - 1e-6; i++) { if (i < p.x0 || j < p.y0 || i >= p.x1 || j >= p.y1 || !p.mask[(j - p.y0) * (p.x1 - p.x0) + i - p.x0]) continue; const w = (Math.min(i + 1, x1) - Math.max(i, x0)) * (Math.min(j + 1, y1) - Math.max(j, y0)); full += w; for (let c = 0; c < 4; c++) sum[c]! += S[(j * W + i) * 4 + c]! * w; }
    if (full > 1e-6) { const o = (p.y + y) * wide + p.x + x; whose[o] = 1; for (let c = 0; c < 4; c++) out[o * 4 + c] = Math.round(sum[c]! / full); }
  }
  // Between the parts the nearest of them goes on, so that nothing dark comes in from beside when the picture is made smaller.
  let edge: number[] = []; for (let o = 0; o < whose.length; o++) if (whose[o]) edge.push(o);
  while (edge.length) { const next: number[] = []; for (const o of edge) { const x = o % wide; for (const n of [x > 0 ? o - 1 : -1, x < wide - 1 ? o + 1 : -1, o - wide, o + wide]) if (n >= 0 && n < whose.length && !whose[n]) { whose[n] = 1; out.copyWithin(n * 4, o * 4, o * 4 + 4); next.push(n); } } edge = next; }
  const done = new Uint8Array(uv.length / 2); for (const l of lists) for (const v of l) if (!done[v] && shows(v)) {
    done[v] = 1; const x = uv[v * 2]! * W, y = uv[v * 2 + 1]! * H, p = parts.get(top(points.get(dot(v))!))!, g = p.region;
    uv[v * 2] = ((g ? along(g.across, x - g.x0) : x) - p.from[0] + p.x) / wide; uv[v * 2 + 1] = ((g ? along(g.down, y - g.y0) : y) - p.from[1] + p.y) / wide;
  }
  return { picture: { data: out, width: wide, height: wide }, said };
}
