// Sets the two frame records side by side, frame by frame. macOS's record says what was on
// the screen. Chrome's trace guesses, and its guess is right or one refresh late (measured).
// So it calls frames lost that were shown, and now and then the other way round.
import type { FrameWindow } from "./frames.ts";

export interface Rulers {
  same: number; late: number;    // frames in both: the trace gives the same refresh, or one later
  odd: number;                   // frames in both, but further apart: then the trace is no use at all
  invented: number;              // macOS showed it, the trace says it was lost
  overlooked: number;            // the trace says it was shown, macOS never showed it
}

/** Both number the frames in order, but start at different ones; the best fit joins them. */
export function compareRulers(screen: FrameWindow, traces: FrameWindow[]): Rulers | null {
  const total: Rulers = { same: 0, late: 0, odd: 0, invented: 0, overlooked: 0 };
  const r = screen.refreshMs, at = new Map(screen.shown.map((s) => [s.frame, s.at]));
  let joined = false;
  for (const trace of traces) {
    const mine = trace.shown.filter((t) => t.at >= screen.from + r * 2 && t.at <= screen.to - r * 2);
    if (mine.length < 10) continue;
    const middle = mine[mine.length >> 1];
    const near = screen.shown.reduce((a, b) => (Math.abs(b.at - middle.at) < Math.abs(a.at - middle.at) ? b : a));
    let best = { shift: 0, hits: -1 };
    for (let shift = near.frame - middle.frame - 4; shift <= near.frame - middle.frame + 4; shift++) {
      // A right join has every frame at 0 or +1 refreshes; a wrong one is off by one more.
      const hits = mine.filter((t) => { const s = at.get(t.frame + shift); return s !== undefined && t.at - s > -r * 0.5 && t.at - s < r * 1.5; }).length;
      if (hits > best.hits) best = { shift, hits };
    }
    joined = true;
    const inTrace = new Set(mine.map((t) => t.frame + best.shift));
    for (const t of mine) {
      const s = at.get(t.frame + best.shift);
      if (s === undefined) { total.overlooked++; continue; }
      const off = Math.round((t.at - s) / r);
      if (off === 0) total.same++; else if (off === 1) total.late++; else total.odd++;
    }
    const [first, last] = [mine[0].frame + best.shift, mine.at(-1)!.frame + best.shift];
    total.invented += screen.shown.filter((s) => s.frame >= first && s.frame <= last && !inTrace.has(s.frame)).length;
  }
  return joined ? total : null;
}
