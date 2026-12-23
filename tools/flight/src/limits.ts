// What holds detail down: how full each pool and list of the streamer is while a ride goes on, and which of them
// was at its limit. The page says how full they are; the rules are those of crates/stream/src/steer.rs. Time isn't
// among them: a slow frame makes the picture smaller, and never the shapes coarser.

/** Pools hold what is loaded. The two lists hold what the card may look at and draw in one picture. */
export const POOLS = { pages: "page slots", nodes: "nodes", entries: "entries", finer: "finer lists", textures: "textures" } as const;
export const LISTS = { clusters: "clusters", triangles: "triangles", /** The fuller of the two as the streamer reckons it, which is what it steers by. The card counts less: see `fills`. */ view: "card lists" } as const;
export type Limit = keyof typeof POOLS | keyof typeof LISTS;
export const NAMES: Record<Limit, string> = { ...POOLS, ...LISTS };
/** One frame: shares of each limit, 1 is full; null where the page doesn't say. */
export interface Fill { t: number; detail: number; copies: number; full: Partial<Record<Limit, number | null>> }

/** The streamer takes detail back only while everything is below this, so above it a limit is at work. */
const AT_WORK = 0.84;
/** For the lists the land goes down to 0.6 and no further. Whatever is below that, a pool did. */
const LADDER = 0.6;

/** The limit that is at work in a frame, or null: then detail is full, or still low from a limit before. It comes
 *  back by about 3% a second, copies and land in turn, and only while the camera moves (`slide_quality`). */
export function atWork(f: Fill): Limit | null {
  if (f.detail > 0.995 && f.copies > 0.995) return null;
  const names = [...Object.keys(POOLS), ...(f.detail < LADDER * 0.99 ? [] : Object.keys(LISTS))] as Limit[];
  const [most] = names.map((name) => ({ name, share: f.full[name] ?? 0 })).sort((a, b) => b.share - a.share);
  return most && most.share >= AT_WORK ? most.name : null;
}

export interface Held { /** What held detail down longest in this part, or before it. */ by: Limit | null; /** Share of the frames in which it was at work, and in which detail was low with nothing at work. */ share: number; after: number; /** The highest of each limit. */ most: Partial<Record<Limit, number>> }
/** `before`: the last limit at work before these frames. */
export function heldBy(frames: Fill[], before: Limit | null = null): Held & { last: Limit | null } {
  const n = new Map<Limit, number>(), most: Held["most"] = {};
  let last = before, after = 0;
  for (const f of frames) {
    for (const [k, v] of Object.entries(f.full) as [Limit, number | null][]) if (v !== null) most[k] = Math.max(most[k] ?? 0, v);
    const now = atWork(f);
    if (now) { n.set(now, (n.get(now) ?? 0) + 1); last = now; } else if (f.detail <= 0.995 || f.copies <= 0.995) after++;
  }
  const [by, count] = [...n].sort((a, b) => b[1] - a[1])[0] ?? [after ? before : null, 0];
  return { by, share: count / Math.max(1, frames.length), after: after / Math.max(1, frames.length), most, last };
}
