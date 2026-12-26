// flick.ts : counts the pixels whose light goes up and down again, or down and up, from one picture to the next.
export const OVER = 8;
export class Flick {
  turns: Uint16Array; size: number; n = 0; #a: Float32Array | null = null; #b: Float32Array | null = null;
  constructor(size: number) { this.size = size; this.turns = new Uint16Array(size); }
  add(rgba: Uint8Array): void {
    const c = Float32Array.from({ length: this.size }, (_, i) => 0.2126 * rgba[i * 4]! + 0.7152 * rgba[i * 4 + 1]! + 0.0722 * rgba[i * 4 + 2]!), a = this.#a, b = this.#b;
    if (a && b) for (let p = 0; p < this.size; p++) { const d = b[p]! - a[p]!, e = c[p]! - b[p]!; if ((d > OVER && e < -OVER) || (d < -OVER && e > OVER)) this.turns[p]!++; }
    this.#a = b; this.#b = c; this.n++;
  }
}
