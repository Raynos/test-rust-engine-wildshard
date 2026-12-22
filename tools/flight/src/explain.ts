// Why a frame was missed, from the page's own diary of every frame. macOS's record says that
// it was; this only looks for the reason, and never changes the count.
import type { FrameWindow } from "./frames.ts";

/** One entry for each frame the page drew; see README. Times are performance.now() in the
 *  worker, on the page's own time origin. */
export interface Diary {
  /** The number painted in the picture. */
  number?: number[]; raf_ms: number[]; start_ms: number[];
  /** When the frame's work was handed to the graphics card, and when the worker heard that it was
   *  done. That word can come late: some frames are on the screen before it. */
  submit_ms?: number[]; done_ms?: number[];
  /** Frames sent and not yet finished. */
  in_flight?: number[];
  cpu_ms?: number[]; gpu_ms?: number[]; flags?: number[];
}
const SKIPPED = 16;              // in flags: not drawn, the graphics card was too far behind

export type Reason = "page's own work" | "worker woke late" | "called late" | "page skipped it" | "no word yet" | "card was slow" | "done, not shown" | "sent on time" | "not known";
export const REASON: Record<Reason, string> = {
  "page's own work": "the page's own code took longer than a refresh",
  "worker woke late": "Chrome's call was on time, but the worker started late",
  "called late": "Chrome let a refresh go by before it called the page",
  "page skipped it": "the page drew nothing, because the graphics card was behind",
  "no word yet": "sent, and when it was due the page had no word yet that it was done; that word can come late, so this names no cause",
  "card was slow": "the graphics card's own time for it was longer than a refresh",
  "done, not shown": "the card had finished it in time, and it was not on the screen",
  "sent on time": "sent on time; the diary doesn't say when the card finished",
  "not known": "the page's diary doesn't cover it",
};
export interface Explained {
  /** One for each miss in the window, in order. */
  reasons: Reason[];
  /** Frames on the screen that the diary has too, begun before they were shown. */
  matched: number; shown: number;
}

const WRAP = 65536;              // the painted number has 16 bits

/** Joins the record to the diary by the painted number. For a miss after frame N the question is
 *  what became of frame N + 1, also when it never appeared. */
export function explain(w: FrameWindow, diary: Diary | null | undefined, offset: number): Explained | null {
  if (!diary?.number?.length || w.firstNumber === undefined) return null;
  const { number, raf_ms, start_ms, submit_ms, done_ms, cpu_ms = [], gpu_ms = [], flags = [] } = diary, r = w.refreshMs;
  const drawn = number.map((_, i) => i).filter((i) => !((flags[i] ?? 0) & SKIPPED));
  const places = new Map<number, number[]>();
  for (const i of drawn) { const k = number[i] % WRAP; if (!places.has(k)) places.set(k, []); places.get(k)!.push(i); }
  /** The newest entry with this number that began before `at` on the page's clock. */
  const find = (n: number, at: number) => places.get(n % WRAP)?.findLast((i) => start_ms[i] < at + 1 && start_ms[i] > at - 1000) ?? -1;
  const place = w.shown.map((s) => find(w.firstNumber! + s.frame, s.at - offset));
  const reasons = w.misses.map((m): Reason => {
    const next = w.shown.findIndex((s) => s.at > m.at - r * 0.5), a = place[next - 1] ?? -1, due = m.at - offset;
    // It may have begun long after it was due, so look as far as the next picture shown.
    const b = a < 0 ? -1 : find(number[a] + 1, w.shown[next].at - offset);
    if (b <= a) return "not known";
    if (start_ms[b] - start_ms[a] > r * 1.5) {
      if (cpu_ms[a] > r) return "page's own work";
      for (let i = a + 1; i < b; i++) if ((flags[i] ?? 0) & SKIPPED) return "page skipped it";
      return raf_ms[b] - raf_ms[a] > r * 1.5 ? "called late" : "worker woke late";
    }
    if (submit_ms && submit_ms[b] - start_ms[b] > r) return "page's own work";
    const word = done_ms?.[b] !== undefined && done_ms[b] > 0;
    if (word && done_ms[b] <= due) return "done, not shown";
    return gpu_ms[b] > r ? "card was slow" : word ? "no word yet" : "sent on time";
  });
  return { reasons, matched: place.filter((i) => i >= 0).length, shown: w.shown.length };
}
