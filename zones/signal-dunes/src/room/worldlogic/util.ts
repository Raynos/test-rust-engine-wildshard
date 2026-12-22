// Small terrain helpers for placing world logic objects.

import { G } from '../core/g.ts';

const out = { x: 0, z: 0 };

/**
 * Nearest point within `maxR` of (x, z) whose ground is walkable (slope below `maxSlope`). Used for
 * spots the content put on a cliff face (Kesh, the Pulpit gate). Returns the input when it is fine
 * or nothing better is found. The returned object is reused: copy it.
 */
export function settle(x: number, z: number, maxR: number, maxSlope = 0.4): { x: number; z: number } {
  out.x = x;
  out.z = z;
  const t = G.terrain;
  if (!t || typeof t.slopeAt !== 'function' || maxR <= 0) return out;
  if (t.slopeAt(x, z) <= maxSlope) return out;
  for (let r = 1.5; r <= maxR; r += 1.5) {
    let best = Infinity;
    const n = Math.max(8, Math.round(r * 2));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const sx = x + Math.sin(a) * r, sz = z + Math.cos(a) * r;
      const s = t.slopeAt(sx, sz);
      if (s <= maxSlope && s < best) {
        best = s;
        out.x = sx;
        out.z = sz;
      }
    }
    if (best < Infinity) return out;
  }
  out.x = x;
  out.z = z;
  return out;
}

export function groundY(x: number, z: number): number {
  const t = G.terrain;
  return t && typeof t.heightAt === 'function' ? t.heightAt(x, z) : 0;
}

export function playerLevel(): number {
  return Number(G.rpg?.level) || 1;
}

export function hasItem(id: string): boolean {
  const r = G.rpg;
  if (r && typeof r.countItem === 'function') return r.countItem(id) > 0;
  return true;
}
