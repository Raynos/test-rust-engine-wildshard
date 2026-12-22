// Flies the engine one fixed step at a time, and takes the exact picture of each step.
//
// The page has no such mode, so this reaches into its drawing worker over DevTools: it takes over
// the worker's requestAnimationFrame and performance.now. The engine then sees a clock that moves
// by one step for each picture and stands still between them. How busy the Mac is no longer
// matters, and a picture is copied in the same task that drew it, so it can't be another frame's.
import { sleep, type Chrome } from "./chrome.ts";
import type { Picture } from "./picture.ts";

// Runs in every worker of the page. Only the one that asks for frames is taken over.
const HOOK = `(() => {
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
  s.hold = () => { s.clock = performance.now(); s.held = true; };
  // The engine's clock goes on from where it stood; it never sees the time in between.
  s.release = () => { s.off = s.clock - now(); s.held = false; kick(); };
  s.step = (ms, picture) => new Promise((done, fail) => real(() => {
    try {
      const f = s.app;
      if (!f) throw new Error("the engine asked for no frame");
      s.app = null; s.clock += ms;
      f(s.clock);
      if (!picture) return done("");
      const c = s.canvas, copy = s.copy ??= new OffscreenCanvas(c.width, c.height);
      const two = s.two ??= copy.getContext("2d", { willReadFrequently: true });
      two.drawImage(c, 0, 0);
      const p = two.getImageData(0, 0, c.width, c.height).data;
      done(c.width + " " + c.height + " " + new Uint8Array(p.buffer).toBase64());
    } catch (e) { fail(e); }
  }));
})()`;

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

  async hold() { await run(this.#chrome, this.#worker, "self.__steps.hold()"); }

  /** The engine flies by its own clock again, as after `attach`. */
  async release() { await run(this.#chrome, this.#worker, "self.__steps.release()"); }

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

  /** One step of the clock and one frame. */
  async step(ms: number, picture: true): Promise<Picture>;
  async step(ms: number, picture?: false): Promise<null>;
  async step(ms: number, picture = false): Promise<Picture | null> {
    const text = await run<string>(this.#chrome, this.#worker, `self.__steps.step(${ms}, ${picture})`);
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
