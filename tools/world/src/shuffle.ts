// Which kind of zone stands in which cell. No kind may touch itself, corners included, and no 3 x 3 block may come twice.
// Both are possible with enough kinds; `make` says plainly what it couldn't keep.

/** The trailer's own map, north at the top. The rest of the world goes round it. */
export const TRAILER = [
  ['cratefall', 'pine-hollow', 'mossgate'],
  ['signal-dunes', 'village', 'nalati'],
  ['brasscap', 'sky-reach', 'driftwood'],
] as const;

export interface Wish { size: number; seed: number; middle: string; kinds: readonly string[]; /** Put the trailer's eight round the middle. */ trailer: boolean;
  /** How many shaders of its own a kind has, as `cook check` says. Where four zones meet they share `CORNER`, and a world that asks for more anywhere is refused. */ own?: Readonly<Record<string, number>> }
export interface Grid { size: number; /** Row by row from the north-west; numbers into `names`. */ cells: number[]; names: string[]; notes: string[]; touching: number; repeats: number; /** Corners whose zones have more shaders of their own than fit. */ crowded: number; seed: number }
/** So many shaders of zones' own have room where four zones meet: `most_of(SHADERS)` in crates/format/src/limits.rs. */
export const CORNER = 76;

/** Numbers from 0 to 1 that are the same on every machine. */
export function randomFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const AROUND = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]] as const;
/** How many pairs of neighbours are the same kind. */
export function touching(cells: readonly number[], size: number): number {
  let n = 0;
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) for (const [dx, dz] of [[1, 0], [-1, 1], [0, 1], [1, 1]]) { const X = x + dx, Z = z + dz; if (X >= 0 && X < size && Z < size && cells[z * size + x] === cells[Z * size + X]) n++; }
  return n;
}
/** How many 3 x 3 blocks, at any place, have come before. `also` tells apart cells of one kind, such as by their turn. */
export function repeats(cells: readonly number[], size: number): number {
  const seen = new Set<string>(); let n = 0;
  for (let z = 0; z + 3 <= size; z++) for (let x = 0; x + 3 <= size; x++) { const key = [0, 1, 2].map((k) => cells.slice((z + k) * size + x, (z + k) * size + x + 3).join()).join(); if (seen.has(key)) n++; else seen.add(key); }
  return n;
}

/** How many corners ask for more than `CORNER`. `own` by kind. */
export function crowded(cells: readonly number[], size: number, own: readonly number[]): number {
  let n = 0;
  for (let z = 0; z + 1 < size; z++) for (let x = 0; x + 1 < size; x++) { const i = z * size + x; if (sum([cells[i]!, cells[i + 1]!, cells[i + size]!, cells[i + size + 1]!], own) > CORNER) n++; }
  return n;
}
/** What these kinds have together. Each counts once, and a cell that is still empty has none. */
const sum = (kinds: readonly number[], own: readonly number[]): number => [...new Set(kinds)].reduce((s, k) => s + (own[k] ?? 0), 0);

/** Rings outwards from what is fixed, the tightest cell first, the least used kind first. null if it gets stuck. */
function grow(size: number, fixed: ReadonlyMap<number, number>, kinds: readonly number[], next: () => number, own: readonly number[]): number[] | null {
  const mid = (size - 1) / 2, cells = new Array<number>(size * size).fill(-1), count = new Map(kinds.map((k) => [k, 0]));
  for (const [i, k] of fixed) { cells[i] = k; if (count.has(k)) count.set(k, count.get(k)! + 1); }
  // Of the four corners round a cell each has three others beside it.
  const fits = (i: number, k: number): boolean => { if (!own[k]) return true; const x = i % size, z = (i - x) / size, at = (X: number, Z: number): number => (X >= 0 && X < size && Z >= 0 && Z < size ? cells[Z * size + X]! : -1); return [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([dx, dz]) => sum([k, at(x + dx!, z), at(x, z + dz!), at(x + dx!, z + dz!)], own) <= CORNER); };
  const free = (i: number): number[] => { const x = i % size, z = (i - x) / size, used = new Set<number>(); for (const [dx, dz] of AROUND) { const X = x + dx, Z = z + dz; if (X >= 0 && X < size && Z >= 0 && Z < size) used.add(cells[Z * size + X]); } return kinds.filter((k) => !used.has(k) && fits(i, k)); };
  for (let r = 0; r <= mid; r++) {
    const left = new Set<number>();
    for (let z = mid - r; z <= mid + r; z++) for (let x = mid - r; x <= mid + r; x++) if (Math.max(Math.abs(x - mid), Math.abs(z - mid)) === r && cells[z * size + x] < 0) left.add(z * size + x);
    while (left.size) {
      let best: number[] = [], at: number[] = [], fewest = Infinity;
      for (const i of left) { const f = free(i); if (f.length < fewest) { fewest = f.length; at = [i]; best = f; } else if (f.length === fewest) at.push(i); }
      if (fewest === 0) return null;
      const i = at[Math.floor(next() * at.length)]; best = free(i);
      const low = Math.min(...best.map((k) => count.get(k)!)), pick = best.filter((k) => count.get(k)! <= low + 1), kind = pick[Math.floor(next() * pick.length)];
      cells[i] = kind; count.set(kind, count.get(kind)! + 1); left.delete(i);
    }
  }
  return cells;
}

/** With exactly four kinds only one pattern works: rows of two kinds, or columns, each starting with either. */
function four(size: number, middle: number, kinds: readonly number[], next: () => number): number[] {
  const mid = (size - 1) / 2, rest = kinds.filter((k) => k !== middle), across = next() < 0.5;
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  const pairs = [[middle, rest[0]], [rest[1], rest[2]]], flip = Array.from({ length: size }, (_, i) => (i === mid ? 0 : Math.floor(next() * 2)));
  return Array.from({ length: size * size }, (_, i) => { const x = i % size, z = (i - x) / size, [row, at] = across ? [z, x] : [x, z]; return pairs[Math.abs(row - mid) % 2][(Math.abs(at - mid) + flip[row]) % 2]; });
}

/** Too few kinds: whatever has the fewest neighbours of its own kind. */
function few(size: number, middle: number, kinds: readonly number[], next: () => number): number[] {
  const mid = (size - 1) / 2, cells = new Array<number>(size * size).fill(-1), count = new Map(kinds.map((k) => [k, 0])); cells[mid * size + mid] = middle;
  for (let i = 0; i < cells.length; i++) {
    if (cells[i] >= 0) continue;
    const x = i % size, z = (i - x) / size, alike = (k: number): number => AROUND.filter(([dx, dz]) => x + dx >= 0 && x + dx < size && z + dz >= 0 && z + dz < size && cells[(z + dz) * size + x + dx] === k).length;
    const order = kinds.map((k) => ({ k, bad: alike(k), used: count.get(k)!, r: next() })).sort((a, b) => a.bad - b.bad || a.used - b.used || a.r - b.r);
    cells[i] = order[0].k; count.set(order[0].k, count.get(order[0].k)! + 1);
  }
  return cells;
}

export function make({ size, seed, middle, kinds, trailer, own: wish = {} }: Wish): Grid {
  if (!Number.isInteger(size) || size < 1 || size % 2 === 0 || size > 1001) throw new Error(`The grid must be an odd number of cells wide, and ${size} is not`);
  if (kinds.length === 0 || new Set(kinds).size !== kinds.length) throw new Error('Name each kind of zone once, and at least one');
  const names = [middle, ...kinds.filter((k) => k !== middle)], pool = kinds.map((k) => names.indexOf(k)), mid = (size - 1) / 2, notes: string[] = [], fixed = new Map([[mid * size + mid, 0]]), own = names.map((n) => wish[n] ?? 0);
  if (trailer && size >= 3) {
    const missing: string[] = [];
    TRAILER.forEach((row, z) => row.forEach((name, x) => { if (x === 1 && z === 1) return; const k = names.indexOf(name); if (k < 0) missing.push(name); else fixed.set((mid + z - 1) * size + mid + x - 1, k); }));
    if (missing.length) notes.push(`The trailer's map is not complete: ${missing.join(', ')} ${missing.length > 1 ? 'are' : 'is'} not in the list. Shuffled zones stand there.`);
  }
  let best: { cells: number[]; full: number; bad: number; again: number; seed: number } | undefined;
  const take = (cells: number[], at: number): boolean => { const full = crowded(cells, size, own), bad = touching(cells, size), again = repeats(cells, size); if (!best || full < best.full || (full === best.full && (bad < best.bad || (bad === best.bad && again < best.again)))) best = { cells, full, bad, again, seed: at }; return full === 0 && bad === 0 && again === 0; };
  if (pool.length > 4) {
    const tries = size > 27 ? 60 : 400;
    for (let i = 0; i < tries; i++) { const cells = grow(size, fixed, pool, randomFrom(seed + i * 7919), own); if (cells && take(cells, seed + i * 7919)) break; }
  }
  // The middle may be one of the four, or stand apart from them: then its own cell is the only odd one out.
  if (!best && pool.length >= 4) {
    const base = pool.includes(0) ? pool.slice(0, 4).includes(0) ? pool.slice(0, 4) : [0, ...pool.slice(0, 3)] : pool.slice(0, 4);
    for (let i = 0; i < 40; i++) { const at = seed + i * 7919, next = randomFrom(at), cells = four(size, base.includes(0) ? 0 : base[Math.floor(next() * 4)], base, next); cells[mid * size + mid] = 0; if (take(cells, at)) break; }
    if (fixed.size > 1) notes.push('With so few kinds the trailer\'s places could not be kept as well.');
    if (base.length < pool.length) notes.push(`Only four of the ${pool.length} kinds are used: no way to fit them all was found.`);
  }
  if (!best) for (let i = 0; i < 20; i++) if (take(few(size, 0, pool, randomFrom(seed + i * 7919)), seed + i * 7919)) break;
  const { cells, full, bad, again, seed: used } = best!;
  if (full) notes.push(`At ${full} corners the zones have more than ${CORNER} shaders of their own together, and the world would be refused: ${names.map((n, k) => [n, own[k]!] as const).filter(([, n]) => n > CORNER / 4).sort((a, b) => b[1] - a[1]).map(([n, k]) => `${n} ${k}`).join(', ')}. Four of ${Math.floor(CORNER / 4)} always fit.`);
  if (bad) notes.push(`${bad} pairs of neighbours are the same kind. ${pool.length < 4 ? `At least four kinds are needed to keep them apart, and there ${pool.length === 1 ? 'is one' : `are ${pool.length}`}.` : 'No better fit was found.'}`);
  if (again) notes.push(`${again} of the ${(size - 2) ** 2} blocks of 3 x 3 have come before. ${pool.length} kinds are too few to avoid it at this size.`);
  return { size, cells, names, notes, touching: bad, repeats: again, crowded: full, seed: used };
}
