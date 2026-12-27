// When the train is where on its round. In the room it runs at 12.8 m/s and eases to 5.2 past the Halt, so that a body can step aboard from the
// platform (its game/train.ts, `update`): the same rule, run once round here and written down.

/** Metres a second, on the line and past the platform; metres a second squared, setting off and braking. */
export const CRUISE = 12.8, EASY = 5.2, PULL = 1.6, BRAKE = 2.6;
const TAU = 2 * Math.PI, STEP = 2.5, DT = 1 / 240;

export interface Timetable { /** Seconds for the round. */ seconds: number; /** The share of the round's time at which the head of the train has gone k even steps of the way. */ at: number[]; /** Metres gone by then, at any share of the time. */ gone: (t: number) => number; /** The slowest it gets. */ least: number }

export function timetable(o: { /** Metres round, and of train. */ round: number; train: number; /** Metres along the way: where the head stands at time 0, and the Halt. */ start: number; halt: number }): Timetable {
  const { round } = o, wrap = (s: number): number => ((s % round) + round) % round, steps = Math.round(round / STEP), times: number[] = [0];
  let s = 0, v = CRUISE, time = 0, least = v;
  while (times.length <= steps) {
    const to = wrap(o.halt + 30 - o.start - s), near = Math.min(to, round - to + o.train / 2), k = Math.min(1, Math.max(0, (near - 30) / 110));
    const want = to < 140 || round - to < o.train + 20 ? EASY + (CRUISE - EASY) * k * k * (3 - 2 * k) : CRUISE, by = (want > v ? PULL : BRAKE) * DT;
    v += Math.min(by, Math.max(-by, want - v)); least = Math.min(least, v);
    const next = s + v * DT; while (times.length <= steps && next >= times.length * round / steps - 1e-9) times.push(time + (times.length * round / steps - s) / v);
    s = next; time += DT;
  }
  if (Math.abs(v - CRUISE) > 1e-6) throw new Error(`the train ends its round at ${v} m/s and begins it at ${CRUISE}`);
  const seconds = times[steps]!, at = times.map((t) => t / seconds); at[steps] = 1;
  const gone = (t: number): number => { let a = 0, b = steps; while (b - a > 1) { const m = (a + b) >> 1; if (at[m]! <= t) a = m; else b = m; } return (a + (t - at[a]!) / (at[b]! - at[a]!)) * round / steps; };
  return { seconds, at, gone, least };
}

/** A wheel `r` metres high at its hub that rolls by this timetable: it spins as fast as the train runs on the line, and its keys turn it back where the train is slower. */
export function rolling(way: Timetable, r: number): { spin: { axis: [number, number, number]; turns: number }; keys: { at: number; rotation: [number, number, number] }[] } {
  const round = way.gone(1), whole = Math.round(round / r / TAU), turns = Math.round(CRUISE * way.seconds / r / TAU), off = (t: number): number => way.gone(t) / round * whole * TAU - turns * TAU * t;
  const keys: { at: number; rotation: [number, number, number] }[] = [], put = (t: number): void => { keys.push({ at: t, rotation: [off(t) % TAU, 0, 0] }); }, n = Math.round(way.seconds * 50);
  let last = 0; put(0);
  // A key wherever it has turned back by a third of a turn, or the straight line from the last key would miss by a twentieth of one.
  for (let i = 1; i < n; i++) { const t = i / n, m = (last + t) / 2; if (Math.abs(off(t) - off(last)) > TAU / 3.2 || Math.abs(off(m) - (off(last) + off(t)) / 2) > TAU / 40) { last = (i - 1) / n > last ? (i - 1) / n : t; put(last); } }
  put(1); return { spin: { axis: [1, 0, 0], turns }, keys };
}
