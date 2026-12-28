import type { Mesh } from 'three';
import type { MeshBuilder } from '../chars/build.ts';
import { firstCorner } from './blocks.ts';

// Shutters, old flags and signal arms start life in the town's existing
// batches. Hide them permanently without adding a draw or copying a cell.
export class Retire {
  private pending = new WeakMap<MeshBuilder, { key: string; start: number; end: number }[]>();
  private jobs = new Map<string, (() => void)[]>();

  record(key: string, m: MeshBuilder, build: () => void): void {
    const start = m.count;
    build();
    if (m.count === start) return;
    const spans = this.pending.get(m) ?? [];
    spans.push({ key, start, end: m.count });
    this.pending.set(m, spans);
  }

  spans(m: MeshBuilder) {
    return this.pending.get(m);
  }

  bind(m: MeshBuilder, mesh: Mesh): void {
    this.bindSpans(this.spans(m), mesh);
  }

  bindSpans(spans: ReturnType<Retire['spans']>, mesh: Mesh): void {
    if (!spans) return;
    // The far block merge moves all of a piece's corners by the same amount
    // and shares its position buffer with the near piece. Keep no builder.
    for (const { key, start, end } of spans) {
      const jobs = this.jobs.get(key) ?? [];
      jobs.push(() => {
        const g = mesh.geometry;
        const base = firstCorner(g);
        const p = g.getAttribute('position');
        const a = base + start;
        for (let i = a + 1; i < base + end; i++) p.setXYZ(i, p.getX(a), p.getY(a), p.getZ(a));
        p.needsUpdate = true;
      });
      this.jobs.set(key, jobs);
    }
  }

  remove(key: string): void {
    for (const job of this.jobs.get(key) ?? []) job();
    this.jobs.delete(key);
  }
}
