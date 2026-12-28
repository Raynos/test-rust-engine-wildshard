// The painted skins of many bodies in one picture. Each skin is a handful of pieces with nothing between them, so only the
// pieces are laid side by side.
import type { Pixels } from '@engine2/sdk/life';

/** A piece of a skin: where it is there and where it lies in the picture, in pixels. */
interface Piece { skin: number; x: number; y: number; w: number; h: number; to: [number, number] }
/** Corners that hang together by triangles, and the box round each lot, as parts of the skin. */
export interface Skin { pixels: Pixels; uv: Float32Array; lists: readonly Uint32Array[] }

const GAP = 3;
export function together(skins: readonly Skin[], width: number): { picture: Pixels; uv: Float32Array[]; used: number } {
  const pieces: Piece[] = [], whose: Int32Array[] = [];
  skins.forEach(({ pixels: { width: W, height: H }, uv, lists }, skin) => {
    const n = uv.length / 2, up = Int32Array.from({ length: n }, (_, i) => i), top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
    for (const l of lists) for (let i = 0; i < l.length; i += 3) { up[top(l[i + 1]!)] = top(l[i]!); up[top(l[i + 2]!)] = top(l[i]!); }
    const used = new Set<number>(lists.flatMap((l) => [...l])), boxes = new Map<number, number[]>();
    for (const v of used) { const k = top(v), u = uv[v * 2]! * W, w = uv[v * 2 + 1]! * H, b = boxes.get(k); if (b) { b[0] = Math.min(b[0]!, u); b[1] = Math.min(b[1]!, w); b[2] = Math.max(b[2]!, u); b[3] = Math.max(b[3]!, w); } else boxes.set(k, [u, w, u, w]); }
    // Boxes that lie over each other are one piece.
    const all = [...boxes].map(([k, b]) => ({ of: [k], b: [Math.floor(b[0]!), Math.floor(b[1]!), Math.ceil(b[2]!), Math.ceil(b[3]!)] }));
    for (let again = true; again;) {
      again = false;
      for (let i = 0; i < all.length; i++) for (let j = all.length - 1; j > i; j--) {
        const [a, c] = [all[i]!.b, all[j]!.b]; if (a[0]! >= c[2]! || c[0]! >= a[2]! || a[1]! >= c[3]! || c[1]! >= a[3]!) continue;
        const b = [Math.min(a[0]!, c[0]!), Math.min(a[1]!, c[1]!), Math.max(a[2]!, c[2]!), Math.max(a[3]!, c[3]!)]; all[i] = { of: [...all[i]!.of, ...all[j]!.of], b }; all.splice(j, 1); again = true;
      }
    }
    const of = new Map<number, number>(); for (const { of: ks, b } of all) { for (const k of ks) of.set(k, pieces.length); pieces.push({ skin, x: b[0]!, y: b[1]!, w: Math.max(1, b[2]! - b[0]!), h: Math.max(1, b[3]! - b[1]!), to: [0, 0] }); }
    whose.push(Int32Array.from({ length: n }, (_, v) => (used.has(v) ? of.get(top(v))! : -1)));
  });
  // The tallest first, each as low as it goes, from the left.
  const sky = new Int32Array(width);
  for (const p of [...pieces].sort((a, b) => b.h - a.h || b.w - a.w)) {
    const w = p.w + GAP * 2, h = p.h + GAP * 2; let best = Infinity, at = 0;
    for (let x = 0; x + w <= width; x += 4) { let y = 0; for (let i = x; i < x + w; i++) y = Math.max(y, sky[i]!); if (y < best) { best = y; at = x; } }
    if (best === Infinity) throw new Error(`A piece of ${p.w} pixels is wider than the picture`);
    p.to = [at + GAP, best + GAP]; sky.fill(best + h, at, at + w);
  }
  const height = Math.ceil(Math.max(...sky) / 64) * 64, picture: Pixels = { data: new Uint8Array(width * height * 4).fill(255), width, height };
  for (const p of pieces) {
    const from = skins[p.skin]!.pixels, clamp = (v: number, n: number): number => Math.max(0, Math.min(n - 1, v));
    for (let j = -GAP; j < p.h + GAP; j++) for (let i = -GAP; i < p.w + GAP; i++) { const a = (clamp(p.y + clamp(j, p.h), from.height) * from.width + clamp(p.x + clamp(i, p.w), from.width)) * 4; picture.data.set(from.data.subarray(a, a + 3), ((p.to[1] + j) * width + p.to[0] + i) * 4); }
  }
  const uv = skins.map((s, k) => { const out = new Float32Array(s.uv.length); whose[k]!.forEach((n, v) => { if (n < 0) return; const p = pieces[n]!; out[v * 2] = (s.uv[v * 2]! * s.pixels.width - p.x + p.to[0]) / width; out[v * 2 + 1] = (s.uv[v * 2 + 1]! * s.pixels.height - p.y + p.to[1]) / height; }); return out; });
  return { picture, uv, used: pieces.reduce((n, p) => n + p.w * p.h, 0) / (width * height) };
}
