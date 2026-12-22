// Where the cumulus stand in the sky (bible §3.4: ranks of heaps on level bases, receding to the horizon).
// Pure: the atlas's cells in, a list of spots on the dome out, so a script can draw the same sky off line.

import { rng } from '../world/noise.ts';

export type CloudKind = 'heap' | 'bank' | 'tower' | 'puff';
/** one cloud's place in the atlas: its trimmed rectangle in uv, and that rectangle's width over its height */
export interface CloudCell { u0: number; v0: number; u1: number; v1: number; aspect: number; kind: CloudKind }

/** One cloud in the sky: where its base stands on the dome and how big it is drawn. */
export interface CloudSpot {
  cell: number;
  /** bearing and elevation of the middle of its base, radians */
  az: number; el: number;
  /** its height as a tangent (about radians) */
  h: number;
  flip: boolean;
  /** 0 overhead and near, 1 at the horizon and far: far clouds are hazier and drift slower */
  far: number;
  /** drawn only in a storm */
  storm?: boolean;
  /** stands by the low sun: `az` is measured from the sun's bearing, and the cloud is below the horizon while the sun is high */
  sun?: boolean;
}

/**
 * The sky's layout (§3.4 ranks): banks standing along the horizon, cumulus in ranks above them, each rank
 * nearer, higher and bigger, in clusters with open sky between, and a few great heaps overhead. Listed far
 * to near, the order they are drawn.
 */
export function cloudField(cells: CloudCell[]): CloudSpot[] {
  const r = rng(4711);
  const out: CloudSpot[] = [];
  const DEG = Math.PI / 180;
  // the room each cloud is given along its rank. The ten clouds were repainted as rounder billows of other
  // proportions; the ranks keep the spacing they were laid out with, so every view keeps the sky it had
  const PITCH = [1.71804, 2.02988, 1.4641, 2.1867, 4.06631, 0.90214, 3.35039, 2.33465, 1.3123, 1.15773];
  const pitch = (cell: number): number => PITCH[cell] ?? cells[cell].aspect;
  const of = (...kinds: CloudKind[]): number => {
    const ids: number[] = [];
    cells.forEach((c, i) => { for (const k of kinds) if (c.kind === k) ids.push(i); });
    return ids[Math.floor(r() * ids.length)];
  };
  // the horizon: banks and small heaps nearly shoulder to shoulder, with stretches of open sea-line
  for (let az = 0; az < 360;) {
    const cell = of('bank', 'bank', 'puff', 'heap'), h = (1.6 + r() * 2.4) * (cells[cell].kind === 'heap' ? 1.6 : 1);
    const w = h * pitch(cell);
    out.push({ cell, az: (az + w / 2) * DEG, el: (-0.25 + r() * 0.6) * DEG, h: h * DEG, flip: r() < 0.5, far: 1 });
    az += w * (0.55 + r() * 0.6) + (r() < 0.22 ? 8 + r() * 16 : 0);
  }
  // ranks above it: clusters of one to three, each rank nearer
  const rank = (count: number, el0: number, el1: number, h0: number, h1: number, far: number, kinds: CloudKind[]): void => {
    for (let c = 0; c < count; c++) {
      const az = (c + r() * 0.8) * (360 / count), n = 1 + Math.floor(r() * 3), el = el0 + r() * (el1 - el0);
      let w0 = 0;
      for (let i = 0; i < n; i++) {
        const cell = of(...kinds), h = (h0 + r() * (h1 - h0)) * (i === 0 ? 1 : 0.5 + r() * 0.35);
        const w = h * pitch(cell);
        if (i === 0) w0 = w;
        // the lesser heaps stand at the first one's shoulders, a little lower or higher
        const off = i === 0 ? 0 : (i % 2 ? 1 : -1) * (w0 * 0.34 + w * 0.26) * (0.8 + r() * 0.5);
        out.push({ cell, az: (az + off) * DEG, el: (el + (i === 0 ? 0 : (r() - 0.3) * h0 * 0.5)) * DEG, h: h * DEG, flip: r() < 0.5, far });
      }
    }
  };
  // most of the cumulus is banked low: overlapping heaps on the ranks nearest the horizon, great heaps standing
  // up from behind them, and only a few heaps high up, so the upper sky is open for the wisps
  rank(12, 1.4, 4, 3.4, 6.5, 0.8, ['heap', 'puff', 'bank', 'tower']);
  rank(6, 0.8, 3, 11, 17, 0.7, ['heap', 'heap', 'tower']);
  rank(10, 4, 8, 6, 12, 0.55, ['heap', 'heap', 'tower', 'puff']);
  rank(4, 9, 19, 7, 11, 0.3, ['heap', 'heap', 'puff']);
  rank(3, 24, 40, 9, 14, 0.1, ['heap']);
  // cloudlets drifting between the ranks, most of them low
  for (let i = 0; i < 18; i++) {
    const el = 3 + r() * r() * 30;
    out.push({ cell: of('puff'), az: r() * 360 * DEG, el: el * DEG, h: (0.9 + r() * 1.4 + el * 0.04) * DEG, flip: r() < 0.5, far: 1 - el / 40 });
  }
  // a storm's shelf: great dark heaps packed in a ring overhead, shown only while a storm stands over the lens
  for (let i = 0; i < 12; i++) {
    const el = 22 + r() * 26;
    out.push({ cell: of('heap', 'bank'), az: ((i + r() * 0.7) / 12) * 360 * DEG, el: el * DEG, h: (17 + r() * 8) * DEG, flip: r() < 0.5, far: 0.04, storm: true });
  }
  // and its banks: dark billows swelling up from the horizon under the shelf, the next tier down
  for (let i = 0; i < 7; i++) {
    out.push({ cell: of('heap'), az: ((i + r() * 0.6) / 7) * 360 * DEG, el: (0.5 + r() * 3) * DEG, h: (15 + r() * 8) * DEG, flip: r() < 0.5, far: 0.6, storm: true });
  }
  // the low sun's banks (§3.3): great billows standing on the horizon either side of the sun at dawn and dusk, the
  // nearer ones overlapping the farther, each with puffs along its foot, and a gap left for the sun itself
  const SUN: [az: number, el: number, h: number, far: number, kind: CloudKind][] = [
    [-27, 0.6, 15, 0.76, 'heap'], [21, 0.4, 18, 0.76, 'heap'], [-54, 0.5, 13, 0.76, 'heap'], [52, 0.6, 12, 0.76, 'heap'],
    [-11, 0.3, 9, 0.66, 'heap'], [10, 0.2, 8, 0.66, 'heap'], [34, 0.3, 9.5, 0.66, 'heap'], [-40, 0.2, 8, 0.66, 'heap'],
    [-20, 0, 4.2, 0.6, 'puff'], [4, 0, 3.4, 0.6, 'puff'], [24, 0, 4.6, 0.6, 'puff'], [44, 0, 3.6, 0.6, 'puff'], [-33, 0, 3.4, 0.6, 'puff'],
  ];
  for (const [az, el, h, far, kind] of SUN) {
    out.push({ cell: of(kind), az: (az + (r() - 0.5) * 3) * DEG, el: el * DEG, h: h * (0.92 + r() * 0.16) * DEG, flip: r() < 0.5, far, sun: true });
  }
  return out.sort((a, b) => b.far - a.far);
}
