// What a reading says beside the card's own milliseconds: how long from one picture to the next, how many pictures were under way at the card when
// one began, how soon after its beat a picture went out, how long until it was done, and for how much of the time the card was awake.

export interface Beside { awake: number; under: number[]; gap: number[]; late: number; sent: number[]; done: number[]; between: number[]; raw: Record<string, number[]> }

const at = (v: number[], p: number) => { const x = v.filter(Number.isFinite).sort((a, b) => a - b); return x.length ? x[Math.min(x.length - 1, Math.floor(p * x.length))]! : NaN; };
const three = (v: number[]) => [at(v, .5), at(v, .95), at(v, 1)], n = (x: number, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : '-');

/** `r`: the page's results with their series. `awake`: the share of the time that the card was awake, from its clock. */
export function beside(r: { series?: Record<string, number[]> }, awake: number): Beside {
  const s = r.series ?? {}, pick = (k: string) => (s[k] ?? []).map((x) => +x.toFixed(3)), raf = pick('raf_ms'), start = pick('start_ms'), sent = pick('submit_ms'), done = pick('done_ms'), under = pick('in_flight');
  const steps = (v: number[]) => { const x = v.filter((t) => t > 0); return x.slice(1).map((t, i) => t - x[i]!); };
  const gap = steps(start), usual = at(gap, .5), both = (a: number[], b: number[]) => a.flatMap((x, i) => (x > 0 && b[i]! > 0 ? [x - b[i]!] : []));
  return {
    awake, under: [0, 1, 2, 3, 4].map((k) => under.filter((x) => x === k).length), gap: three(gap), late: gap.filter((g) => g > 1.5 * usual).length,
    sent: three(both(sent, start)), done: three(both(done, sent)), between: three(steps(done)), raw: { raf, start, sent, done, under, cpu: pick('cpu_ms') },
  };
}

/** One line of it. */
export function said(b: Beside): string {
  const l = (v: number[]) => v.map((x) => n(x)).join('/');
  return `   beside: card awake ${n(100 * b.awake, 1)} %, under way at the start 0 1 2 3 4: ${b.under.join(' ')}, start to start p50/p95/most ${l(b.gap)} ms, ${b.late} late, start to sent ${l(b.sent)}, sent to done ${l(b.done)}, done to done ${l(b.between)}`;
}
