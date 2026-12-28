// Deals zones of different weight over the world: one alone in the middle, the others as often as their weights say, and nobody beside a copy of itself.
// Which zones, how often and how far apart stands in `tools/world/plan.json`; nothing here knows a zone by name.
import { randomFrom, repeats, touching, type Grid } from './shuffle.ts';

export interface Deal {
  /** Cells each way, odd. */ size: number; seed: number;
  /** Stands in the middle, and nowhere else. */ middle: string;
  /** How often each of the others comes, against each other. */ zones: Readonly<Record<string, number>>;
  /** Who stands where round the middle, as [cells east, cells south]. */ around?: Readonly<Record<string, readonly [number, number]>>;
  /** Play waits for all that stands within `cells` of the middle. So only the middle and those of `around` stand there, and their files have at most `megabytes` together. */
  first?: { readonly cells: number; readonly megabytes: number };
  /** Heavy zones: two of a kind, and one and the middle, are at least so many cells from each other. Everybody else has 2. */ apart?: Readonly<Record<string, number>>;
  /** At most so many kinds in any 3 x 3 with this zone in it. */ company?: Readonly<Record<string, number>>;
}

const NEAR = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const, NINE = [...NEAR, [0, 0]] as const;

/** How many cells each zone gets: the shares rounded so that they add up, the largest rest first. */
export function shares(cells: number, weights: readonly number[]): number[] {
  const all = weights.reduce((s, w) => s + w, 0), exact = weights.map((w) => (cells * w) / all), out = exact.map(Math.floor); let left = cells - out.reduce((s, v) => s + v, 0);
  for (const k of exact.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, i]) => i)) if (left > 0) { out[k]!++; left--; }
  return out;
}

/** The kinds within `reach` cells of the middle, the middle's own among them. */
export function near(d: Deal, g: Pick<Grid, 'cells' | 'names'>, reach: number): string[] {
  const mid = (d.size - 1) / 2, out = new Set<number>(); for (let z = -reach; z <= reach; z++) for (let x = -reach; x <= reach; x++) out.add(g.cells[(mid + z) * d.size + mid + x]!);
  return [...out].map((k) => g.names[k]!).sort();
}

/** The megabytes of zones that Play waits for, and what is wrong with that. `bytes` says how large a zone's file is. */
export function before(d: Deal, g: Pick<Grid, 'cells' | 'names'>, bytes: (zone: string) => number): { megabytes: number; faults: string[] } {
  const megabytes = near(d, g, d.first?.cells ?? 2).reduce((s, n) => s + bytes(n), 0) / 1e6;
  return { megabytes, faults: d.first && megabytes > d.first.megabytes ? [`Play waits for ${megabytes.toFixed(1)} MB, and the plan allows ${d.first.megabytes}`] : [] };
}

/** What is wrong with a finished world, in words. Empty: every rule holds. */
export function wrong(d: Deal, g: Pick<Grid, 'cells' | 'names'>): string[] {
  const { size } = d, { cells, names } = g, mid = (size - 1) / 2, out: string[] = [], where = (k: number): [number, number][] => cells.flatMap((c, i) => (c === k ? [[(i % size) - mid, Math.floor(i / size) - mid] as [number, number]] : []));
  if (cells.length !== size * size || cells.some((c) => !names[c])) return ['cells without a zone'];
  if (cells.filter((c) => names[c] === d.middle).length !== 1 || names[cells[mid * size + mid]!] !== d.middle) out.push(`${d.middle} has to stand once, in the middle`);
  const alike = touching(cells, size), twice = repeats(cells, size); if (alike) out.push(`${alike} pairs of neighbours are the same zone`); if (twice) out.push(`${twice} blocks of 3 x 3 come twice`);
  const kinds = Object.keys(d.zones), want = shares(cells.length - 1, kinds.map((k) => d.zones[k]!));
  for (const [i, k] of kinds.entries()) { const n = cells.filter((c) => names[c] === k).length; if (n !== want[i]) out.push(`${k} stands ${n} times, and its share is ${want[i]}`); }
  for (const [k, [x, z]] of Object.entries(d.around ?? {})) if (names[cells[(mid + z) * size + mid + x]!] !== k) out.push(`${k} isn't at ${x}, ${z}`);
  if (d.first) for (const n of near(d, g, d.first.cells)) if (n !== d.middle && !d.around?.[n]) out.push(`${n} stands within ${d.first.cells} cells of the middle, and Play would wait for it`);
  for (const [k, far] of Object.entries(d.apart ?? {})) { const at = where(names.indexOf(k)); let n = 0; for (const [i, [x, z]] of at.entries()) { if (Math.max(Math.abs(x), Math.abs(z)) < far) n++; for (let j = i + 1; j < at.length; j++) if (Math.max(Math.abs(x - at[j]![0]), Math.abs(z - at[j]![1])) < far) n++; } if (n) out.push(`${k} is ${n} times nearer than ${far} cells to itself or to the middle`); }
  for (const [k, most] of Object.entries(d.company ?? {})) { let n = 0; for (let z = 1; z < size - 1; z++) for (let x = 1; x < size - 1; x++) { const s = new Set(NINE.map(([a, b]) => cells[(z + b) * size + x + a]!)); if (s.has(names.indexOf(k)) && s.size > most) n++; } if (n) out.push(`${n} blocks of 3 x 3 with ${k} have more than ${most} kinds`); }
  return out;
}

export function deal(d: Deal): Grid {
  const { size, seed, middle } = d, kinds = Object.keys(d.zones), mid = (size - 1) / 2;
  if (!Number.isInteger(size) || size < 3 || size % 2 === 0) throw new Error(`The grid must be an odd number of cells wide, and ${size} is not`);
  if (kinds.includes(middle)) throw new Error(`${middle} stands alone in the middle, so it has no share of the rest`);
  for (const k of [...Object.keys(d.around ?? {}), ...Object.keys(d.apart ?? {}), ...Object.keys(d.company ?? {})]) if (!kinds.includes(k)) throw new Error(`${k} is named in a rule and isn't one of the zones`);
  for (let tries = 0; tries < 20; tries++) {
    const cells = attempt(d, kinds, randomFrom(seed + tries * 7919)); if (!cells) continue;
    const names = [middle, ...kinds], notes = wrong(d, { cells, names }); if (notes.length) continue;
    return { size, cells, names, notes, touching: 0, repeats: 0, crowded: 0, seed: seed + tries * 7919 };
  }
  throw new Error(`No world of ${size} x ${size} keeps all of these rules. Seldom enough is possible: at most ${Math.floor(size * size / 9)} cells for a zone that keeps 3 cells apart`);
}

function attempt(d: Deal, kinds: readonly string[], next: () => number): number[] | null {
  const { size } = d, mid = (size - 1) / 2, cells = new Array<number>(size * size).fill(-1), want = [1, ...shares(size * size - 1, kinds.map((k) => d.zones[k]!))], count = want.map(() => 0), fixed = new Set<number>();
  const far = [mid + 1, ...kinds.map((k) => d.apart?.[k] ?? 2)], company = Object.entries(d.company ?? {}).map(([k, n]) => [kinds.indexOf(k) + 1, n] as const);
  const at = (x: number, z: number): number => (x >= 0 && z >= 0 && x < size && z < size ? cells[z * size + x]! : -1);
  const put = (i: number, k: number): void => { if (cells[i]! >= 0) count[cells[i]!]!--; cells[i] = k; count[k]!++; };
  const mixed = <T>(list: T[]): T[] => { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [list[i], list[j]] = [list[j]!, list[i]!]; } return list; };
  /** Those that Play waits for in any case. */
  const early = new Set(Object.keys(d.around ?? {}).map((k) => kinds.indexOf(k) + 1));
  /** What would be wrong with `k` here: 0 is right. */
  const faults = (i: number, k: number): number => {
    const x = i % size, z = (i - x) / size, r = far[k]! - 1; let n = d.first && !early.has(k) && ring(i) <= d.first.cells ? 9 : 0;
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if ((a || b) && (at(x + a, z + b) === k || (r > 1 && at(x + a, z + b) === 0))) n++;
    if (company.length) {
      const was = cells[i]!; cells[i] = k;
      for (const [a, b] of NINE) { const X = x + a, Z = z + b; if (X < 1 || Z < 1 || X > size - 2 || Z > size - 2) continue; const s = new Set(NINE.map(([p, q]) => at(X + p, Z + q))); s.delete(-1); for (const [heavy, most] of company) if (s.has(heavy) && s.size > most) n += s.size - most; }
      cells[i] = was;
    }
    return n;
  };
  put(mid * size + mid, 0); fixed.add(mid * size + mid);
  for (const [k, [x, z]] of Object.entries(d.around ?? {})) { const i = (mid + z) * size + mid + x; put(i, kinds.indexOf(k) + 1); fixed.add(i); }
  // Whoever keeps far from itself goes first, at random wherever it still fits, and stays.
  const heavy = kinds.map((_, i) => i + 1).filter((k) => far[k]! > 2).sort((a, b) => far[b]! - far[a]!);
  for (const k of heavy) { for (const i of mixed(cells.map((_, i) => i))) { if (count[k]! >= want[k]!) break; if (cells[i]! < 0 && !faults(i, k)) { put(i, k); fixed.add(i); } } if (count[k]! < want[k]!) return null; }
  const light = kinds.map((_, i) => i + 1).filter((k) => far[k]! <= 2), free = mixed(cells.map((_, i) => i).filter((i) => !fixed.has(i))).sort((a, b) => ring(a) - ring(b));
  function ring(i: number): number { return Math.max(Math.abs((i % size) - mid), Math.abs(Math.floor(i / size) - mid)); }
  /** The fewest faults, then whoever lacks the largest part of its share. */
  const best = (i: number): number => { let low = Infinity, pick = -1, lacks = -Infinity; for (const k of light) { const f = faults(i, k); if (f > low) continue; const l = (want[k]! - count[k]!) / want[k]! + next() * 0.06; if (f < low || l > lacks) { low = f; pick = k; lacks = l; } } return pick; };
  for (const i of free) put(i, best(i));
  // Mends until nothing is wrong: a cell that stays wrong lets a neighbour move first.
  for (let rounds = 0; rounds < 400; rounds++) {
    const bad = free.filter((i) => faults(i, cells[i]!)); if (!bad.length) break; if (rounds === 399) return null;
    for (const i of bad) { if (!faults(i, cells[i]!)) continue; const k = best(i); if (faults(i, k) && next() < 0.35) { const [a, b] = NEAR[Math.floor(next() * 8)]!, x = (i % size) + a, z = Math.floor(i / size) + b, j = z * size + x; if (at(x, z) >= 0 && !fixed.has(j)) put(j, light[Math.floor(next() * light.length)]!); } else put(i, k); }
  }
  // The shares to the cell: whoever has too many gives one to whoever lacks one, straight or by way of a third.
  for (let rounds = 0; rounds < 60 && light.some((k) => count[k] !== want[k]); rounds++) for (const i of mixed([...free])) {
    const k = cells[i]!; if (count[k]! <= want[k]!) continue;
    const to = mixed(light.filter((q) => count[q]! < want[q]! && !faults(i, q)))[0] ?? (rounds > 10 && next() < 0.05 ? mixed(light.filter((q) => q !== k && !faults(i, q)))[0] : undefined); if (to) put(i, to);
  }
  // No block twice: with so many kinds this hardly ever happens, and then two cells change places in their counts.
  for (let rounds = 0; rounds < 100 && repeats(cells, size); rounds++) {
    const seen = new Set<string>(); let i = -1;
    for (let z = 0; z + 3 <= size && i < 0; z++) for (let x = 0; x + 3 <= size; x++) { const key = [0, 1, 2].map((q) => cells.slice((z + q) * size + x, (z + q) * size + x + 3).join()).join(); if (seen.has(key)) { i = (z + Math.floor(next() * 3)) * size + x + Math.floor(next() * 3); break; } seen.add(key); }
    if (i < 0 || fixed.has(i)) continue; const k = cells[i]!, j = mixed(free.filter((q) => cells[q] !== k && !faults(i, cells[q]!) && !faults(q, k)))[0]; if (j !== undefined) { const q = cells[j]!; put(j, k); put(i, q); }
  }
  return light.every((k) => count[k] === want[k]) ? cells : null;
}
