/** Seeded chance. The same seed and name always give the same numbers, and one name never disturbs another. */
export class Random {
  #s: number;
  constructor(seed: number, name: string) {
    let h = 2166136261 ^ seed;
    for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
    this.#s = h >>> 0;
  }
  /** 0 up to, not including, 1. */
  next(): number {
    let t = (this.#s = (this.#s + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(min: number, max: number): number { return min + (max - min) * this.next(); }
  /** A whole number from min to max, both included. */
  int(min: number, max: number): number { return min + Math.floor(this.next() * (max - min + 1)); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(list: readonly T[]): T {
    if (list.length === 0) throw new Error('Random.pick: the list is empty');
    return list[Math.floor(this.next() * list.length)];
  }
}

/** Smooth noise on a plane, 0 to 1, about one bump per metre. Scale the inputs for bigger bumps. */
export class Noise {
  #p = new Uint16Array(512);
  constructor(seed: number, name: string) {
    const random = new Random(seed, `noise/${name}`), p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = random.int(0, i); [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) this.#p[i] = p[i & 255];
  }
  at(x: number, z: number): number {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const h = (i: number, j: number): number => this.#p[this.#p[(xi + i) & 255] + ((zi + j) & 255)] / 255;
    const a = h(0, 0), b = h(1, 0), c = h(0, 1), d = h(1, 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  /** Several sizes added together, still 0 to 1. */
  fbm(x: number, z: number, octaves = 4): number {
    let sum = 0, size = 0.5, total = 0;
    for (let i = 0, f = 1; i < octaves; i++, f *= 2.03, size *= 0.5) { sum += size * this.at(x * f, z * f); total += size; }
    return sum / total;
  }
}
