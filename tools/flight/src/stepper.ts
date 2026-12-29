// Flies the engine one fixed step at a time, and takes the exact picture of each step.
//
// The page has no such mode, so this reaches into its drawing worker over DevTools: it takes over
// the worker's requestAnimationFrame and performance.now. The engine then sees a clock that moves
// by one step for each picture and stands still between them. How busy the Mac is no longer
// matters, and a picture is copied in the same task that drew it, so it can't be another frame's.
import { sleep, type Chrome } from "./chrome.ts";
import type { Picture } from "./picture.ts";

/** How fast files come in and are unpacked, in bytes a second. One line for all loaders, since the first of them downloads for the
 *  others, and what is wanted most goes first. */
export interface Delivery { wire: number; unpack: number }
/** A piece of a zone that came in: what was asked for, and when, by the engine's clock in milliseconds. */
export interface Piece { kind: number; what: number; tiles: number; near: number; bytes: number; asked: number; came: number }
// The shares of a page and of a texture tile that go over the line, and the answer time of the server, as
// crates/stream's own simulation has them (Net::local in sim/host.rs).
const PAGE_WIRE = 0.41, TILE_WIRE = 0.6, LATENCY_MS = 4;
const ANSWERS_MS = 4000;

// Runs in every worker of the page. Only the one that asks for frames is taken over.
export const HOOK = `(() => {
  if (self.__steps) return;
  const s = self.__steps = { app: null, clock: 0, held: false, canvas: null, off: 0, got: 0 };
  const real = self.requestAnimationFrame?.bind(self), now = performance.now.bind(performance);
  if (!real) return;
  const kick = () => real((t) => { const f = s.app; if (s.held || !f) return; s.app = null; f(t + s.off); });
  self.requestAnimationFrame = (f) => { s.app = f; if (!s.held) kick(); return 1; };
  performance.now = () => (s.held ? s.clock : now() + s.off);
  // The engine's own listener came first, so what is counted here has been dealt with.
  self.addEventListener("message", () => { s.got++; s.wake?.(); });
  s.after = (n) => new Promise((done) => { s.wake = () => { if (s.got > n) done(s.got); }; s.wake(); });
  const texture = GPUCanvasContext.prototype.getCurrentTexture;
  GPUCanvasContext.prototype.getCurrentTexture = function () { s.canvas = this.canvas; return texture.call(this); };
  s.hold = () => { s.clock = performance.now(); s.held = true; s.wireFree = s.unpackFree = s.clock; };
  // The loaders' answers. While the clock is held and a delivery is set, each waits until a line of that speed, and then the
  // unpacking, would have been done with it.
  s.asks = []; s.came = []; s.delivery = null; s.wireFree = s.unpackFree = 0; s.slow = 0;
  // A loader that starts again is asked first, and only then gets the engine's own listener. That one stays behind this hook.
  const native = Object.getOwnPropertyDescriptor(Worker.prototype, "onmessage"), key = (m) => m[0] + "/" + m[1];
  Object.defineProperty(Worker.prototype, "onmessage", {
    configurable: true, enumerable: true,
    get() { return this.__held ? this.__own : native.get.call(this); },
    set(f) { hear(this); this.__own = f; },
  });
  // The loaders share their work, so any of them may answer: turn and ticket say to which question, as in the engine's own book.
  const hear = (w) => {
    if (w.__held) return;
    w.__own = native.get.call(w); w.__held = true;
    native.set.call(w, (e) => {
      const its = Array.isArray(e.data) ? s.asks.filter((a) => a.key === key(e.data)) : [], a = its.find((a) => !a.e);
      // Two loaders may have been asked. The engine takes the first answer, and that one is still held back here.
      if (!a) return its.length ? undefined : w.__own?.call(w, e);
      a.e = e; a.of = w; a.bytes = e.data[2]?.byteLength ?? 0;
      if (!s.held || !s.delivery) hand(a);
      s.got1?.();
    });
  };
  const hand = (a) => { s.asks.splice(s.asks.indexOf(a), 1); a.of.__own?.call(a.of, a.e); };
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (m, ...rest) {
    hear(this);
    // Turn and ticket come first in all of them. With nothing else a question is given up, with one part more it only has another
    // rank, and whatever is longer is a question. test/stepper.test.ts reads that in the engine's source.
    if (Array.isArray(m) && m.length >= 2) {
      const old = s.asks.find((a) => !a.e && a.key === key(m));
      if (m.length === 2) { if (old) { s.asks.splice(s.asks.indexOf(old), 1); s.got1?.(); } }
      else if (m.length === 3) { if (old) old.rank = m[2]; }
      else {
        // Asked anew, since its loader rests or has died: only the last one counts.
        if (old) s.asks.splice(s.asks.indexOf(old), 1);
        s.asks.push({ of: this, key: key(m), kind: m[2], what: m[3], tiles: m[4], near: m[5], rank: m[6] ?? 0, asked: performance.now(), e: null });
      }
    }
    return post.call(this, m, ...rest);
  };
  // Nothing may depend on how long the loaders really took: wait until they have answered everything. Some they keep until a zone
  // opens. Those are counted after ${ANSWERS_MS / 1000} s without an answer, and come when they come.
  const answered = () => new Promise((done) => {
    const over = () => { clearTimeout(late); s.got1 = null; done(); };
    const late = setTimeout(() => { for (const a of s.asks) if (!a.e && !a.slow) { a.slow = true; s.slow++; } over(); }, ${ANSWERS_MS});
    s.got1 = () => { if (s.asks.every((a) => a.e || a.slow)) over(); };
    s.got1();
  });
  s.deliver = async (until) => {
    if (!s.delivery) return;
    await answered();
    const d = s.delivery;
    for (;;) {
      const open = s.asks.filter((a) => a.e && a.due === undefined), from = Math.max(s.wireFree, Math.min(...open.map((a) => a.asked)) + ${LATENCY_MS});
      if (!open.length || from > until) break;
      const a = open.filter((a) => a.asked + ${LATENCY_MS} <= from).sort((a, b) => a.rank - b.rank)[0];
      s.wireFree = from + a.bytes * (a.tiles ? ${TILE_WIRE} : ${PAGE_WIRE}) / d.wire * 1000;
      s.unpackFree = Math.max(s.unpackFree, s.wireFree) + a.bytes / d.unpack * 1000;
      a.due = s.unpackFree;
    }
    for (const a of s.asks.filter((a) => a.due <= until).sort((a, b) => a.due - b.due)) {
      const { e, key, of, due, rank, ...piece } = a;
      s.came.push({ ...piece, came: due });
      hand(a);
    }
  };
  // The engine's clock goes on from where it stood; it never sees the time in between.
  s.release = () => {
    s.off = s.clock - now(); s.held = false;
    for (const a of s.asks.filter((a) => a.e)) hand(a);
    kick();
  };
  // Of the picture only one part, grey, and another as a small file: much less to hand over than all of it.
  s.cut = async ({ grey: [x, y, w, h], film }) => {
    const c = s.canvas, one = s.greys ??= new OffscreenCanvas(w, h), two = one.getContext("2d", { willReadFrequently: true }); two.drawImage(c, x, y, w, h, 0, 0, w, h);
    let shown = null; if (film) { shown = s.shown ??= new OffscreenCanvas(film[2], film[3]); shown.getContext("2d").drawImage(c, ...film, 0, 0, film[2], film[3]); }
    const p = two.getImageData(0, 0, w, h).data, all = new Uint8Array(w * h);
    for (let o = 0, a = 0; o < all.length; o++, a += 4) all[o] = (p[a] * 54 + p[a + 1] * 183 + p[a + 2] * 19) >> 8;
    const file = shown ? new Uint8Array(await (await shown.convertToBlob({ type: "image/jpeg", quality: 0.95 })).arrayBuffer()).toBase64() : "";
    return c.width + " " + c.height + " " + all.toBase64() + " " + file;
  };
  s.step = async (ms, picture, part) => { await s.deliver(s.clock + ms); return s.draw(ms, picture, part); };
  s.draw = (ms, picture, part = 1) => new Promise((done, fail) => real(() => {
    try {
      const f = s.app;
      if (!f) throw new Error("the engine asked for no frame");
      s.app = null; s.clock += ms;
      f(s.clock);
      if (!picture) return done("");
      if (picture !== true) return s.cut(picture).then(done, fail);
      const c = s.canvas, w = c.width / part | 0, h = c.height / part | 0;
      if (s.copy?.width !== w || s.copy.height !== h) { s.copy = new OffscreenCanvas(w, h); s.two = null; }
      const copy = s.copy;
      const two = s.two ??= copy.getContext("2d", { willReadFrequently: true });
      two.drawImage(c, 0, 0, w * part, h * part, 0, 0, w, h);
      const p = two.getImageData(0, 0, w, h).data;
      done(w + " " + h + " " + new Uint8Array(p.buffer).toBase64());
    } catch (e) { fail(e); }
  }));
})()`;

// The page looks whether pictures come (crates/client/src/asleep.rs): after 3 s without one it asks for one more, after 20 s it loads itself
// anew. On a busy Mac a step takes that long. A hidden page is left alone, so it counts as hidden while the clock is held. It only looks that
// up; without an event nothing else changes.
export const QUIET = `void Object.defineProperty(document, "hidden", { configurable: true, get: () => true })`;
export const LOUD = `void delete document.hidden`;

export class Stepper {
  #chrome: Chrome;
  #worker: string;
  private constructor(chrome: Chrome, worker: string) { this.#chrome = chrome; this.#worker = worker; }

  /** Call it once the page is ready. The engine goes on by its own clock until `hold`. */
  static async attach(chrome: Chrome): Promise<Stepper> {
    for (const w of chrome.workers) await run(chrome, w, HOOK);
    for (let i = 0; i < 100; i++) {
      for (const w of chrome.workers) if (await run(chrome, w, "!!(self.__steps?.app && self.__steps.canvas)")) return new Stepper(chrome, w);
      await sleep(100);
    }
    throw new Error("no worker of this page draws frames");
  }

  /** Null: files come as fast as the Mac gives them, which in fixed steps is at once. */
  async delivery(d: Delivery | null) { await run(this.#chrome, this.#worker, `void (self.__steps.delivery = ${JSON.stringify(d)})`); }

  /** The pieces that came in by a delivery since the last call, how many bytes are still on their way, and how many questions so far
   *  had no answer in time, so that they didn't go by the delivery. */
  async pieces(): Promise<{ came: Piece[]; coming: number; clock: number; slow: number }> {
    return run(this.#chrome, this.#worker, "(() => { const s = self.__steps, came = s.came; s.came = []; return { came, coming: s.asks.reduce((n, a) => n + (a.bytes ?? 0), 0), clock: s.clock, slow: s.slow }; })()");
  }

  async hold() {
    await this.#chrome.evaluate(QUIET);
    await run(this.#chrome, this.#worker, "self.__steps.hold()");
  }

  /** The engine flies by its own clock again, as after `attach`. */
  async release() {
    await run(this.#chrome, this.#worker, "self.__steps.release()");
    await this.#chrome.evaluate(LOUD);
  }

  /** Sends the engine a message, and waits until it has it: a step goes another way, and could overtake it. */
  async deliver(send: () => Promise<unknown>) {
    const got = await run<number>(this.#chrome, this.#worker, "self.__steps.got");
    await send();
    await run(this.#chrome, this.#worker, `self.__steps.after(${got})`);
  }

  /** As the page's own pose(), but straight to the worker, so that the next step has it. Nobody hears an answer. */
  async pose(pose: number[]) {
    await run(this.#chrome, this.#worker, `void self.onmessage(new MessageEvent("message", { data: { id: 4e9, poses: new Float64Array(${JSON.stringify(pose)}) } }))`);
  }

  /** A frame at each of these poses, in one message. */
  async along(poses: number[][], ms: number) {
    await run(this.#chrome, this.#worker, `(async () => { for (const p of ${JSON.stringify(poses)}) { self.onmessage(new MessageEvent("message", { data: { id: 4e9, poses: new Float64Array(p) } })); await self.__steps.step(${ms}, false); } return ""; })()`);
  }

  /** One step and one frame, of which only `grey` comes back (x, y, width, height; a byte a dot), and `film` as a JPEG. */
  async cut(ms: number, grey: number[], film: number[] | null): Promise<{ width: number; height: number; grey: Buffer; film: Buffer }> {
    const [w, h, a, b] = (await run<string>(this.#chrome, this.#worker, `self.__steps.step(${ms}, ${JSON.stringify({ grey, film })})`)).split(" ") as [string, string, string, string];
    return { width: +w, height: +h, grey: Buffer.from(a, "base64"), film: Buffer.from(b, "base64") };
  }
  /** One step of the clock and one frame. */
  /** `part` 2: the picture at half its width and height, for a quarter of the copying. */
  async step(ms: number, picture: true, part?: number): Promise<Picture>;
  async step(ms: number, picture?: false): Promise<null>;
  async step(ms: number, picture = false, part = 1): Promise<Picture | null> {
    const text = await run<string>(this.#chrome, this.#worker, `self.__steps.step(${ms}, ${picture}, ${part})`);
    if (!picture) return null;
    const [w, h, data] = text.split(" ");
    return { width: +w, height: +h, rgba: Buffer.from(data, "base64") };
  }
}

async function run<T>(chrome: Chrome, session: string, expression: string): Promise<T> {
  const r = await chrome.cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, session, 60_000);
  if (r.exceptionDetails) throw new Error(`the page's worker: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result.value;
}
