// The pressed grass: what passed (docs/V2-PLAN.md section 8, "Show what passed"). Grass lies down under a hoof, a
// foot or a body and comes back slowly, so a flock leaves a road and a wolf leaves a bed.
//
// It is a small map of the ground round the lens, filled on the processor: 128 cells of 0.75 m each way, laid on
// the world so that a cell never moves (the texture repeats, and the window slides over it). Each cell holds how
// far the grass there is pressed (b) and the way the thing that pressed it was going (r, g). The grass reads it in
// its vertex shader and the ground under it in its fragment (src/gfx/hand.ts).

import * as THREE from 'three';
import { G } from '../gfx/globals.ts';

const N = 128;
const CELL = 0.75;
/** Seconds for grass pressed flat to stand again. */
const SPRING = 45;

export class Press {
  readonly tex: THREE.DataTexture;
  private d = new Uint8Array(N * N * 4);
  /** the window's first cell each way */
  private ox = 0;
  private oz = 0;
  private live = 0; // seconds until nothing is pressed any more
  private decayT = 0;
  private upT = 0;
  private dirty = true;

  constructor() {
    for (let i = 0; i < N * N; i++) this.d.set([128, 128, 0, 255], i * 4);
    const t = new THREE.DataTexture(this.d, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    this.tex = t;
    G.uPressTex.value = t;
    G.uPress.value.set(0, 0, 1 / (N * CELL), N * CELL * 0.5 - 1.5);
  }

  /**
   * Something stood or stepped here. r: how wide, metres; dx, dz: the way it was going (need not be unit; 0, 0 when
   * it only stood); k: how hard, 0..1.
   */
  stamp(x: number, z: number, r: number, dx = 0, dz = 0, k = 1): void {
    const d = this.d;
    const dl = Math.hypot(dx, dz);
    const hasDir = dl > 1e-3;
    const dr = hasDir ? Math.round((dx / dl) * 127 + 128) : 128;
    const dg = hasDir ? Math.round((dz / dl) * 127 + 128) : 128;
    const reach = r + CELL * 0.75;
    const i0 = Math.floor((x - reach) / CELL), i1 = Math.floor((x + reach) / CELL);
    const j0 = Math.floor((z - reach) / CELL), j1 = Math.floor((z + reach) / CELL);
    for (let j = j0; j <= j1; j++) {
      if (j < this.oz || j >= this.oz + N) continue;
      for (let i = i0; i <= i1; i++) {
        if (i < this.ox || i >= this.ox + N) continue;
        const q = Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - z) / reach;
        if (q >= 1) continue;
        const a = Math.round(255 * k * (1 - q * q));
        const o = ((((j % N) + N) % N) * N + (((i % N) + N) % N)) * 4;
        if (a > d[o + 2]) {
          d[o + 2] = a;
          this.dirty = true;
        }
        if (hasDir && a > 90) {
          d[o] = dr;
          d[o + 1] = dg;
        }
      }
    }
    this.live = SPRING + 1;
  }

  /** Once a frame: the window follows the lens, the grass springs back, and the map goes to the GPU when it changed. */
  update(dt: number, camX: number, camZ: number): void {
    const d = this.d;
    const nx = Math.floor(camX / CELL) - N / 2;
    const nz = Math.floor(camZ / CELL) - N / 2;
    if (nx !== this.ox || nz !== this.oz) {
      if (this.live > 0) {
        // the cells that left the window are the ones that come in on its other side: they come in unpressed
        const clear = (col: boolean, from: number, to: number): void => {
          if (Math.abs(to - from) >= N) { from = 0; to = N; }
          for (let c = Math.min(from, to); c < Math.max(from, to); c++) {
            const m = ((c % N) + N) % N;
            for (let k = 0; k < N; k++) {
              const o = (col ? k * N + m : m * N + k) * 4;
              d[o] = d[o + 1] = 128;
              d[o + 2] = 0;
            }
          }
        };
        clear(true, this.ox, nx);
        clear(false, this.oz, nz);
        this.dirty = true;
      }
      this.ox = nx;
      this.oz = nz;
    }
    G.uPress.value.x = camX;
    G.uPress.value.y = camZ;
    if (this.live > 0) {
      this.live -= dt;
      this.decayT += dt;
      const step = SPRING / 255;
      if (this.decayT >= step * 4) {
        const n = Math.floor(this.decayT / step);
        this.decayT -= n * step;
        for (let o = 2; o < d.length; o += 4) if (d[o] > 0) d[o] = d[o] > n ? d[o] - n : 0;
        this.dirty = true;
      }
    }
    this.upT += dt;
    if (this.dirty && this.upT >= 0.045) {
      this.upT = 0;
      this.dirty = false;
      this.tex.needsUpdate = true;
    }
  }
}
