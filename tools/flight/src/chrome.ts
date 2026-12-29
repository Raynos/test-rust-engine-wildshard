// Starts the installed Google Chrome with a fresh profile and drives one page.
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Cdp, type Params } from "./cdp.ts";
import { heldBack, mustBeOpen, stayInside } from "./inside.ts";
import { temporary } from "./temp.ts";

/** CHROME names another one, such as tools/shaders/soft-chrome.sh, which keeps off the graphics card. Ask the page which adapter it got before drawing without a turn on the card. */
const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface ChromeOptions {
  headed: boolean; /** Full screen without any of Chrome's bars, and it stays so from page to page. */ kiosk?: boolean;
  /** Window size in CSS pixels. */
  width?: number;
  height?: number;
  flags?: string[];
}

export interface ConsoleLine { level: string; text: string }

export const SHARP = "--force-device-scale-factor=2";

/** Nothing of ours may show up on this Mac's screen unless its owner has agreed to it this time. */
let windows = false;
export const allowWindows = () => { windows = true; };
export const NO_WINDOWS = "windows are not allowed on this Mac: everything runs headless. Only with the owner's word for this very run, add --jake-agreed";
export const needWindows = () => { if (!windows) throw new Error(NO_WINDOWS); };

const open = new Set<Chrome>();
// Whatever happens to this process, no browser is left on the user's screen.
process.on("exit", () => { for (const c of open) c.killNow(); });
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, () => process.exit(130));

export class Chrome {
  #process: ChildProcess;
  #profile: string;
  cdp!: Cdp;
  session!: string;
  version = "";
  /** Errors and warnings from the page and its workers. */
  console: ConsoleLine[] = [];
  #workers = new Set<string>();
  /** Addresses outside that the page or a worker asked for and didn't get, each once. */
  outside: string[] = [];
  /** Set when the page's or the GPU's process dies. */
  crashed: string | null = null;

  private constructor(process: ChildProcess, profile: string) {
    this.#process = process;
    this.#profile = profile;
  }

  static async start(options: ChromeOptions): Promise<Chrome> {
    if (options.headed) needWindows();
    const profile = temporary("flight-chrome-");
    // Chrome's own hidden-window and covered-window handling stays ON: a run whose
    // window can't be seen has to show up as such, not be papered over.
    const args = [
      `--user-data-dir=${profile}`, "--remote-debugging-port=0",
      "--mute-audio", "--use-mock-keychain", "--password-store=basic", ...stayInside(),
      "--no-first-run", "--no-default-browser-check", "--disable-search-engine-choice-screen",
      "--disable-sync", "--disable-component-update", "--disable-extensions",
      // Without the first, a page that was left stays alive in memory, and its worker goes on drawing.
      "--disable-features=BackForwardCache,Translate,MediaRouter,OptimizationHints",
      `--window-size=${options.width ?? 1280},${options.height ?? 800}`, "--window-position=60,60",
      ...(options.headed ? [] : ["--headless=new"]), ...(options.kiosk ? ["--kiosk"] : []),
      ...(options.flags ?? []),
      "about:blank",
    ];
    const child = spawn(CHROME, args, { stdio: "ignore" });
    const chrome = new Chrome(child, profile);
    open.add(chrome);
    try {
      const url = await chrome.#endpoint();
      chrome.cdp = await Cdp.connect(url);
      chrome.version = (await chrome.cdp.send("Browser.getVersion")).product;
      const { targetInfos } = await chrome.cdp.send("Target.getTargets");
      const page = targetInfos.find((t: any) => t.type === "page");
      if (!page) throw new Error("Chrome opened no page");
      chrome.session = (await chrome.cdp.send("Target.attachToTarget", { targetId: page.targetId, flatten: true })).sessionId;
      chrome.#listen();
      await chrome.send("Page.enable");
      await chrome.send("Runtime.enable");
      await chrome.send("Log.enable");
      await chrome.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
      return chrome;
    } catch (e) {
      await chrome.close();
      throw e;
    }
  }

  async #endpoint(): Promise<string> {
    const until = Date.now() + 60_000;
    while (Date.now() < until) {
      if (this.#process.exitCode !== null) throw new Error(`Chrome quit with code ${this.#process.exitCode}`);
      try {
        const [port, path] = readFileSync(join(this.#profile, "DevToolsActivePort"), "utf8").trim().split("\n");
        if (port && path) return `ws://127.0.0.1:${port}${path}`;
      } catch { /* not written yet */ }
      await sleep(50);
    }
    throw new Error("Chrome did not open its debugging port in 60 s");
  }

  #listen() {
    const keep = (level: string, text: string) => { if (this.console.length < 200) this.console.push({ level, text: text.slice(0, 1000) }); };
    this.cdp.on("Runtime.consoleAPICalled", (p) => {
      if (p.type === "error" || p.type === "warning" || p.type === "assert") {
        keep(p.type, p.args.map((a: any) => a.value ?? a.description ?? a.type).join(" "));
      }
    });
    this.cdp.on("Runtime.exceptionThrown", (p) => {
      keep("exception", p.exceptionDetails.exception?.description ?? p.exceptionDetails.text);
    });
    this.cdp.on("Log.entryAdded", (p) => {
      const there = heldBack(p.entry);
      if (there && !this.outside.includes(there)) {
        this.outside.push(there);
        console.error(`HELD BACK: the page asked for ${there}, and the browsers of our tools reach only this computer. If it's meant to: MAY_GO_OUT=1`);
      }
      if (p.entry.level === "error" || p.entry.level === "warning") keep(p.entry.level, `${p.entry.text} ${p.entry.url ?? ""}`);
    });
    this.cdp.on("Target.attachedToTarget", (p) => {
      if (!/worker/.test(p.targetInfo.type)) return;
      this.#workers.add(p.sessionId);
      void this.cdp.send("Runtime.enable", {}, p.sessionId).catch(() => {});
      void this.cdp.send("Log.enable", {}, p.sessionId).catch(() => {});
    });
    this.cdp.on("Target.detachedFromTarget", (p) => { this.#workers.delete(p.sessionId); });
    this.cdp.on("Inspector.targetCrashed", () => { this.crashed = "the page crashed"; });
  }

  send(method: string, params: Params = {}, timeoutMs?: number) {
    return this.cdp.send(method, params, this.session, timeoutMs);
  }

  /** Draws at exactly this many pixels, two for each of the page's, as on a laptop's own screen.
   *  Start Chrome with SHARP for it: a scale set from here never reaches the canvas. */
  async exactSize(width: number, height: number) {
    await this.send("Emulation.setDeviceMetricsOverride", { width: Math.round(width / 2), height: Math.round(height / 2), deviceScaleFactor: 0, mobile: false });
  }

  async goto(url: string) {
    mustBeOpen(url);
    const loaded = this.cdp.once("Page.loadEventFired", 60_000);
    loaded.catch(() => {});
    const r = await this.send("Page.navigate", { url });
    if (r.errorText) throw new Error(`cannot open ${url}: ${r.errorText}`);
    await loaded;
  }

  /** Runs an expression in the page and returns its (JSON) value. Waits for promises. */
  async evaluate<T = unknown>(expression: string, timeoutMs?: number, userGesture = false): Promise<T> {
    const r = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture }, timeoutMs).catch(async (e: Error) => {
      if (/no answer in/.test(e.message)) {     // is it the page, or all of Chrome?
        const chrome = await this.cdp.send("Browser.getVersion", {}, undefined, 5000).then(() => "Chrome itself still answers", () => "Chrome itself doesn't answer either");
        e.message = `the page gave ${e.message.replace("Runtime.evaluate: ", "")} to ${expression.replace(/\s+/g, " ").slice(0, 60)}; ${chrome}`;
      }
      throw e;
    });
    if (r.exceptionDetails) throw new Error(`page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
    return r.result.value;
  }

  /** Waits until an expression is truthy; returns its value, or null when time is up. */
  async waitFor<T = unknown>(expression: string, timeoutMs: number, everyMs = 100): Promise<T | null> {
    const until = Date.now() + timeoutMs;
    for (;;) {
      const v = await this.evaluate<T>(expression);
      if (v) return v;
      if (Date.now() > until) return null;
      await sleep(everyMs);
    }
  }

  /** The folder with everything this Chrome keeps on disk. */
  get profile(): string { return this.#profile; }

  /** The sessions of the workers, for running something inside one. */
  get workers(): string[] { return [...this.#workers]; }

  /** JS heap in use, page and workers together. */
  async jsHeap(): Promise<number | null> {
    const all = await Promise.all([this.session, ...this.#workers].map((s) =>
      this.cdp.send("Runtime.getHeapUsage", {}, s, 5000).then((r) => r.usedSize as number, () => null)));
    return all[0] === null ? null : all.reduce<number>((a, b) => a + (b ?? 0), 0);
  }

  async screenshot(): Promise<Buffer> {
    return Buffer.from((await this.send("Page.captureScreenshot", { format: "png" })).data, "base64");
  }

  get pid(): number { return this.#process.pid ?? 0; }

  async processes(): Promise<{ type: string; id: number; cpuTime: number }[]> {
    return (await this.cdp.send("SystemInfo.getProcessInfo")).processInfo;
  }

  killNow() {
    open.delete(this);
    this.#process.kill("SIGKILL");
    try { rmSync(this.#profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* a helper of it still wrote: `temporary` tries again at the end */ }
  }

  async close() {
    const gone = new Promise<void>((r) => { if (this.#process.exitCode !== null) r(); else this.#process.once("exit", () => r()); });
    try { if (this.cdp && !this.cdp.closed) await this.cdp.send("Browser.close", {}, undefined, 3000); } catch { /* killed below */ }
    await Promise.race([gone, sleep(3000)]);
    this.killNow();
  }
}
