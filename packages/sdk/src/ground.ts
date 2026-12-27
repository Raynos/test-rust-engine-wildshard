// What one can stand on in a zone, from what is solid in its pack.
import type { OpenPack } from './read.ts';

/** The highest ground below a place, from triangles. */
export class Ground {
  readonly #cells = new Map<number, number[]>(); readonly #p: number[] = [];
  static readonly STEP = 4;
  #key(x: number, z: number): number { return (Math.floor(x / Ground.STEP) + 4096) * 8192 + Math.floor(z / Ground.STEP) + 4096; }
  add(a: readonly number[], b: readonly number[], c: readonly number[]): void {
    const t = this.#p.length / 9; this.#p.push(...a, ...b, ...c);
    const xs = [a[0]!, b[0]!, c[0]!], zs = [a[2]!, b[2]!, c[2]!];
    for (let x = Math.floor(Math.min(...xs) / Ground.STEP); x <= Math.floor(Math.max(...xs) / Ground.STEP); x++) for (let z = Math.floor(Math.min(...zs) / Ground.STEP); z <= Math.floor(Math.max(...zs) / Ground.STEP); z++) {
      const k = this.#key(x * Ground.STEP, z * Ground.STEP), l = this.#cells.get(k); if (l) l.push(t); else this.#cells.set(k, [t]);
    }
  }
  /** The first thing solid below `from` and not more than `drop` under it. */
  under(x: number, z: number, from: number, drop: number): number | undefined {
    let best: number | undefined; const p = this.#p;
    for (const t of this.#cells.get(this.#key(x, z)) ?? []) {
      const o = t * 9, ax = p[o]!, az = p[o + 2]!, bx = p[o + 3]! - ax, bz = p[o + 5]! - az, cx = p[o + 6]! - ax, cz = p[o + 8]! - az, area = bx * cz - bz * cx; if (Math.abs(area) < 1e-9) continue;
      const u = ((x - ax) * cz - (z - az) * cx) / area, v = (bx * (z - az) - bz * (x - ax)) / area; if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = p[o + 1]! + (p[o + 4]! - p[o + 1]!) * u + (p[o + 7]! - p[o + 1]!) * v;
      if (y <= from && y >= from - drop && (best === undefined || y > best)) best = y;
    }
    return best;
  }
}

/** All that is solid and stays where it is. */
export function groundOf(open: OpenPack): Ground {
  const { pack: p } = open, g = new Ground();
  for (const c of p.colliders) {
    if (c.mover !== undefined) continue;
    const m = p.meshes[c.mesh]!, pos = open.f32(m.pos, 3), idx = open.u32(m.idx), xf = c.instances === undefined ? Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]) : open.f32(p.instances[c.instances]!.xf, 12);
    for (let i = 0; i < xf.length; i += 12) {
      const at = (v: number): number[] => [0, 1, 2].map((r) => xf[i + r * 4]! * pos[v * 3]! + xf[i + r * 4 + 1]! * pos[v * 3 + 1]! + xf[i + r * 4 + 2]! * pos[v * 3 + 2]! + xf[i + r * 4 + 3]!);
      for (let t = 0; t < idx.length; t += 3) g.add(at(idx[t]!), at(idx[t + 1]!), at(idx[t + 2]!));
    }
  }
  return g;
}
