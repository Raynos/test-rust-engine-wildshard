// Finds pops: patches of the picture that change between two frames by more than the camera's own
// movement explains. No depth is needed. The camera's two poses are known, so a patch can only
// have come from one line in the earlier picture, one point of it for each distance the thing
// there could have. We try them all and keep the best. What still differs is change that no
// movement could cause: another shape, another picture, another light.
//
// Leaves against the sky, and things that hide each other, never match perfectly. That happens in
// every frame, so a pop must also stand out from the frames just before and after it, at the same
// thing, wherever that has moved to on the screen. What changes again and again there is called
// unsteady: two surfaces that fight for the same place, or many small steps of detail in a row.
import { availableParallelism } from "node:os";
import { Worker } from "node:worker_threads";
import type { Picture } from "./picture.ts";
import { worldX, worldZ, type Pose } from "./scenario.ts";

/** Patches from the edge inwards that the glow of a lamp outside the picture can reach. */
const STRIP = 6;
/** Side of a patch in pixels. */
export const PATCH = 16;
const FOV = Math.PI / 3;
/** Nothing we fly past is nearer than this, in metres. */
const NEAREST = 1.2;

export interface Look { pose: Pose; picture: Picture }
/** A picture made ready for comparing: smoothed over 3 x 3 pixels, three colours each. */
export interface Ready { pose: Pose; width: number; height: number; rgb: Uint8Array }

/** An eye doesn't see one pixel of a bush change; it does see a clump of them. */
export function ready({ pose, picture: { width: w, height: h, rgba } }: Look): Ready {
  const rgb = new Uint8Array(new SharedArrayBuffer(w * h * 3)), row = new Uint16Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = (y * w + Math.max(0, x - 1)) * 4, b = (y * w + x) * 4, c = (y * w + Math.min(w - 1, x + 1)) * 4, to = (y * w + x) * 3;
    for (let i = 0; i < 3; i++) row[to + i] = rgba[a + i] + rgba[b + i] + rgba[c + i];
  }
  const line = w * 3;
  for (let y = 0; y < h; y++) {
    const a = Math.max(0, y - 1) * line, b = y * line, c = Math.min(h - 1, y + 1) * line;
    for (let i = 0; i < line; i++) rgb[b + i] = (row[a + i] + row[b + i] + row[c + i] + 4) / 9;
  }
  return { pose, width: w, height: h, rgb };
}

type V = [number, number, number];
/** The camera's three axes in the world: right, up, back. It looks along -Z, yaw to the left. */
function axes(p: Pose): [V, V, V] {
  const [cy, sy, cp, sp] = [Math.cos(p[6]), Math.sin(p[6]), Math.cos(p[7]), Math.sin(p[7])];
  return [[cy, 0, -sy], [sy * sp, cp, cy * sp], [sy * cp, -sp, cy * cp]];
}
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** What the last pair of pictures taught about each patch: saves most of the search for the next pair. */
export interface Hints { w: Float32Array; level: Uint8Array }

export interface Row {
  /** How far each patch is from the best that movement can make of the earlier picture: 0 to 255, or
   *  -1 where most of it was outside that picture. */
  left: Float32Array;
  /** How far the patch has moved since then, in pixels: x and y of each. */
  moved: Float32Array;
}

export function residual(a: Ready, b: Ready, only?: ArrayLike<number>, hints?: Hints): Row {
  const { width: W, height: H } = b, f = H / 2 / Math.tan(FOV / 2);
  if (a.width !== W || a.height !== H) throw new Error("the pictures differ in size");
  const A = axes(a.pose), B = axes(b.pose);
  const move: V = [worldX(b.pose) - worldX(a.pose), b.pose[4] - a.pose[4], worldZ(b.pose) - worldZ(a.pose)];
  // A pixel (x, y) of b at a distance of 1/w along the view lies in a's camera at M (x, y, 1) + w t.
  const t = A.map((r) => dot(r, move)) as V;
  const M = A.flatMap((r) => {
    const [i, j, k] = [dot(r, B[0]) / f, -dot(r, B[1]) / f, -dot(r, B[2])];
    return [i, j, k - i * (W - 1) / 2 - j * (H - 1) / 2];
  });
  // How steeply the ray of a pixel goes up or down: for a level floor, w goes along with it.
  const [ux, uy] = [B[0][1] / f, -B[1][1] / f], u0 = -B[2][1] - ux * (W - 1) / 2 - uy * (H - 1) / 2;
  const nx = Math.floor(W / PATCH), ny = Math.floor(H / PATCH), out = new Float32Array(nx * ny).fill(-1), moved = new Float32Array(nx * ny * 2);
  const still = Math.hypot(...move) < 1e-6;

  /** Mean difference over a patch, for a wall (level 0) or a floor (1) at 1/w metres at its middle. */
  const cost = (px: number, py: number, w: number, level: number, every: number): number => {
    const mx = px + (PATCH - 1) / 2, my = py + (PATCH - 1) / 2, um = ux * mx + uy * my + u0;
    let sum = 0, n = 0, all = 0;
    for (let y = py + (every >> 1); y < py + PATCH; y += every) for (let x = px + (every >> 1); x < px + PATCH; x += every) {
      all++;
      const v = level ? Math.max(0, w * (ux * x + uy * y + u0) / um) : w;
      const back = M[6] * x + M[7] * y + M[8] + v * t[2];
      if (back >= -1e-6) continue;
      const sx = (W - 1) / 2 - f * (M[0] * x + M[1] * y + M[2] + v * t[0]) / back;
      const sy = (H - 1) / 2 + f * (M[3] * x + M[4] * y + M[5] + v * t[1]) / back;
      if (!(sx >= 0 && sy >= 0 && sx <= W - 1 && sy <= H - 1)) continue;
      const ix = Math.min(W - 2, sx | 0), iy = Math.min(H - 2, sy | 0), fx = sx - ix, fy = sy - iy;
      const at = (iy * W + ix) * 3, to = (y * W + x) * 3, down = W * 3;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      if (every > 1) {                                       // green alone is enough to search by
        sum += Math.abs(a.rgb[at + 1] * w00 + a.rgb[at + 4] * w10 + a.rgb[at + down + 1] * w01 + a.rgb[at + down + 4] * w11 - b.rgb[to + 1]);
        n++;
        continue;
      }
      let most = 0;
      for (let c = 0; c < 3; c++) {
        const s = a.rgb[at + c] * w00 + a.rgb[at + 3 + c] * w10 + a.rgb[at + down + c] * w01 + a.rgb[at + down + 3 + c] * w11;
        const d = Math.abs(s - b.rgb[to + c]);
        if (d > most) most = d;
      }
      sum += most; n++;
    }
    return n * 2 > all ? sum / n : Infinity;
  };
  /** Where the middle of a patch was, in pixels of a. */
  const spot = (mx: number, my: number, w: number): [number, number] => {
    const back = Math.min(-1e-3, M[6] * mx + M[7] * my + M[8] + w * t[2]);
    return [-f * (M[0] * mx + M[1] * my + M[2] + w * t[0]) / back, f * (M[3] * mx + M[4] * my + M[5] + w * t[1]) / back];
  };

  /** Closes in on the best distance near `w`. */
  const refine = (px: number, py: number, w: number, k: number, step: number): [number, number] => {
    const mx = px + (PATCH - 1) / 2, my = py + (PATCH - 1) / 2;
    let here = cost(px, py, w, k, 2);
    for (step /= 2; ; step /= 2) {
      for (const v of [w - step, w + step]) if (v > 0) {
        const c = cost(px, py, v, k, 2);
        if (c < here) { here = c; w = v; }
      }
      const p = spot(mx, my, w), q = spot(mx, my, w + step);
      if (Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.1 || step < 1e-7) return [cost(px, py, w, k, 1), w];
    }
  };

  const patch = (i: number) => {
    const px = (i % nx) * PATCH, py = Math.floor(i / nx) * PATCH;
    let best = cost(px, py, 0, 0, 1);
    const at = (w: number) => { const [x, y] = spot(px + (PATCH - 1) / 2, py + (PATCH - 1) / 2, w); moved[i * 2] = px + (PATCH - W) / 2 - x; moved[i * 2 + 1] = py + (PATCH - H) / 2 - y; };
    at(0);
    if (still || best < 0.5) return best;
    if (hints?.w[i]) {
      const same = cost(px, py, hints.w[i], hints.level[i], 1);
      if (same < 1.5) { at(hints.w[i]); return same; }
      const [c, w] = refine(px, py, hints.w[i], hints.level[i], hints.w[i] * 0.03);
      if (c < 1.5) { hints.w[i] = w; at(w); return c; }
    }
    const mx = px + (PATCH - 1) / 2, my = py + (PATCH - 1) / 2;
    // Distances for which the patch moves on by a pixel each time.
    const tries: number[] = [];
    for (let w = 0, n = 0; w < 1 / NEAREST && n < 160; n++) {
      const p = spot(mx, my, w), e = Math.max(1e-5, w * 1e-3), q = spot(mx, my, w + e);
      const rate = Math.hypot(q[0] - p[0], q[1] - p[1]) / e;
      w += Math.max(1e-5, Math.min(1 / Math.max(rate, 1e-6), 0.05 + w));
      tries.push(w);
    }
    const level = Math.abs(ux * mx + uy * my + u0) > 0.02 ? 1 : 0;
    const good: [number, number, number, number][] = [];         // rough cost, w, kind, step
    for (let k = 0; k <= level; k++) for (let j = 0; j < tries.length; j++) {
      const c = cost(px, py, tries[j], k, 4);
      if (good.length < 4 || c < good[3][0]) {
        good.push([c, tries[j], k, tries[j] - (tries[j - 1] ?? 0)]);
        good.sort((p, q) => p[0] - q[0]).splice(4);
      }
    }
    for (const [, from, k, step] of good) {
      const [c, w] = refine(px, py, from, k, step);
      if (c < best) { best = c; at(w); if (hints) { hints.w[i] = w; hints.level[i] = k; } }
    }
    return best;
  };
  if (only) for (let j = 0; j < only.length; j++) out[only[j]] = finite(patch(only[j]));
  else for (let i = 0; i < out.length; i++) out[i] = finite(patch(i));
  return { left: out, moved };
}
const finite = (x: number) => (Number.isFinite(x) ? x : -1);

export interface Marks {
  /** The least change that counts, 0 to 255 over a patch. */
  least: number;
  /** ... and it must be so many times what the patch shows in the frames around it. */
  times: number;
}
export const MARKS: Marks = { least: 4, times: 2.5 };
/** Frames before and after that a change is held against, leaving out the ones beside it. */
export const AROUND = 5;

export interface Pop {
  /** The frame that shows it first. */
  frame: number;
  /** left, top, right, bottom in pixels */
  box: [number, number, number, number];
  patches: number[];
  /** The greatest change of a patch beyond what is usual there, 0 to 255. */
  most: number;
  /** The sum over its patches: size and strength together. This is what ranks pops. */
  score: number;
  /** "step": it changed and stayed so. "flash": it went back in the next frame. "unsteady": this thing
   *  changed several times within a few frames. */
  kind: "step" | "flash" | "unsteady";
  /** It lies in a strip along the edge of the picture, where the glow of a lamp comes and goes with the lamp. */
  edge: boolean;
}

/** `rows[k]` is the residual of frame k against frame k - 1 (rows[0] is unused). Pops of one frame. */
export function popsAt(rows: (Row | undefined)[], k: number, nx: number, marks = MARKS): Pop[] {
  const row = rows[k];
  if (!row) return [];
  const now = row.left, ny = now.length / nx, others: number[] = [];
  for (let j = k - AROUND; j <= k + AROUND; j++) if (j !== k && rows[j]) others.push(j);
  const extra = new Float32Array(now.length), shaky = new Uint8Array(now.length);
  for (let i = 0; i < now.length; i++) {
    if (now[i] < marks.least) continue;
    // The same thing in the other frames, with the patches round it, going by how it moves now.
    const usual = others.map((j) => {
      const u = i % nx + (j - k) * row.moved[i * 2] / PATCH, v = Math.floor(i / nx) + (j - k) * row.moved[i * 2 + 1] / PATCH;
      const cx = Math.min(nx - 1, Math.max(0, Math.round(u))), cy = Math.min(ny - 1, Math.max(0, Math.round(v)));
      let most = 0;
      for (let y = Math.max(0, cy - 1); y <= Math.min(ny - 1, cy + 1); y++)
        for (let x = Math.max(0, cx - 1); x <= Math.min(nx - 1, cx + 1); x++) most = Math.max(most, rows[j]!.left[y * nx + x]);
      return most;
    }).sort((p, q) => p - q);
    const stands = (usually: number) => now[i] >= marks.times * usually && now[i] - usually >= marks.least;
    const middle = usual.length ? usual[usual.length >> 1] : 0;
    if (!stands(middle)) continue;
    extra[i] = now[i] - middle;
    // One other change nearby is allowed: a flicker has two.
    shaky[i] = usual.length > 1 && !stands(usual.at(-2)!) ? 1 : 0;
  }
  const pops: Pop[] = [], seen = new Uint8Array(now.length);
  for (let i = 0; i < now.length; i++) {
    if (!extra[i] || seen[i]) continue;
    const patches = [i];
    seen[i] = 1;
    for (let n = 0; n < patches.length; n++) {
      const x = patches[n] % nx, y = Math.floor(patches[n] / nx);
      for (let v = Math.max(0, y - 1); v <= Math.min(ny - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(nx - 1, x + 1); u++) {
        const j = v * nx + u;
        if (extra[j] && !seen[j]) { seen[j] = 1; patches.push(j); }
      }
    }
    const xs = patches.map((p) => p % nx), ys = patches.map((p) => Math.floor(p / nx));
    pops.push({
      kind: patches.reduce((n, p) => n + shaky[p], 0) * 2 >= patches.length ? "unsteady" : "step",
      frame: k, patches, most: Math.max(...patches.map((p) => extra[p])), score: patches.reduce((s, p) => s + extra[p], 0),
      edge: [xs, xs.map((x) => nx - 1 - x), ys, ys.map((y) => ny - 1 - y)].some((d) => Math.min(...d) === 0 && Math.max(...d) < STRIP),
      box: [Math.min(...xs) * PATCH, Math.min(...ys) * PATCH, (Math.max(...xs) + 1) * PATCH, (Math.max(...ys) + 1) * PATCH],
    });
  }
  return pops.sort((p, q) => q.score - p.score);
}

type Compare = (a: Ready, b: Ready) => Promise<Row>;
/** Pairs of pictures compared at the same time, each on a thread of its own. */
const THREADS = Math.min(2, availableParallelism());

/** Compares on other threads. Close it at the end, or the program never does. */
export class Comparers {
  #workers = Array.from({ length: THREADS }, () => new Worker(new URL("./popthread.ts", import.meta.url)));
  #next = 0;
  #waiting = new Map<number, { done: (r: Row) => void; fail: (e: Error) => void }>();
  constructor() {
    for (const w of this.#workers) {
      w.on("message", ({ id, row }) => { this.#waiting.get(id)?.done(row); this.#waiting.delete(id); });
      w.on("error", (e) => { for (const x of this.#waiting.values()) x.fail(e as Error); });
    }
  }
  readonly compare: Compare = (a, b) => new Promise((done, fail) => {
    const id = this.#next++;
    this.#waiting.set(id, { done, fail });
    this.#workers[id % THREADS].postMessage({ id, a, b });
  });
  close() { for (const w of this.#workers) void w.terminate(); }
}

/** Takes frames one by one and says which pops it found. A pop is known some frames later. */
export class Finder {
  #marks: Marks;
  #compare: Compare;
  #coming: Promise<void>[] = [];
  #looks: Look[] = [];
  #ready: (Ready | undefined)[] = [];
  #rows: (Row | undefined)[] = [];
  #count = 0;
  /** Mean of the residual over the picture, one a frame: how hard the pictures were to match. */
  noise: number[] = [];
  /** Patches that nobody could judge, since they came in from outside the picture. */
  unseen = 0;
  constructor(compare: Compare = async (a, b) => residual(a, b), marks = MARKS) { this.#compare = compare; this.#marks = marks; }

  /** `found` gets each pop with the frame before it and the first frame that has it. */
  async add(look: Look, found: (p: Pop, before: Look, after: Look) => void) {
    const k = this.#count++, r = ready(look);
    this.#looks[k] = look; this.#ready[k] = r;
    if (k) this.#coming[k] = this.#compare(this.#ready[k - 1]!, r).then((row) => {
      this.#rows[k] = row;
      let sum = 0, n = 0;
      for (const v of row.left) if (v >= 0) { sum += v; n++; } else this.unseen++;
      this.noise[k] = n ? sum / n : 0;
    });
    await this.#coming[k - THREADS];
    this.#judge(k - THREADS - AROUND, found);
  }

  async end(found: (p: Pop, before: Look, after: Look) => void) {
    await Promise.all(this.#coming);
    for (let k = Math.max(1, this.#count - THREADS - AROUND); k < this.#count; k++) this.#judge(k, found);
  }

  #judge(k: number, found: (p: Pop, before: Look, after: Look) => void) {
    if (k < 1) return;
    const nx = Math.floor(this.#looks[k].picture.width / PATCH);
    for (const p of popsAt(this.#rows, k, nx, this.#marks)) {
      const next = this.#ready[k + 1];
      if (next && p.kind === "step") {
        const back = residual(this.#ready[k - 1]!, next, p.patches).left;
        let was = 0, is = 0, n = 0;
        // What has left the picture says nothing.
        for (const i of p.patches) if (back[i] >= 0) { was += this.#rows[k]!.left[i]; is += back[i]; n++; }
        if (n * 2 > p.patches.length && is < was / 2) p.kind = "flash";
      }
      found(p, this.#looks[k - 1], this.#looks[k]);
    }
    // Later frames need the residuals of these, but no longer the pictures.
    delete this.#looks[k - 1]; delete this.#ready[k - 1];
    delete this.#rows[k - AROUND];
  }
}
