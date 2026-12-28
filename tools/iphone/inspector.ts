// Speaks to the page in an iPhone's Safari as Safari's Web Inspector does, through ios_webkit_debug_proxy: it opens
// an address, runs small scripts in the page and notices when the page's process goes away. No WebDriver session,
// so nobody has to tap "allow", and a page that died is seen as such and not as an error of the tool.
import { spawn, spawnSync } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

/** The page's process ended, or the page was loaded anew. */
export class Gone extends Error {}

/** The one iPhone on the cable. Its number stays out of every file that we write. */
export function phone(): string {
  const ids = [...new Set(spawnSync("idevice_id", ["-l"], { encoding: "utf8" }).stdout.split(/\s+/).filter(Boolean))];
  if (ids.length !== 1) throw new Error(ids.length ? "more than one iPhone on the cable" : "no iPhone on the cable, or it is locked");
  return ids[0]!;
}

/** Ends Safari and opens it at an address: a new process for the page, with nothing of the last run in it. */
export function openSafari(udid: string, url: string) {
  const r = spawnSync("xcrun", ["devicectl", "device", "process", "launch", "--device", udid, "--terminate-existing", "--payload-url", url, "com.apple.mobilesafari"], { encoding: "utf8", timeout: 60_000 });
  if (r.status !== 0) throw new Error(`Safari didn't start: ${(r.stderr || r.stdout).trim().split("\n").at(-1)}`);
}

interface Listed { url: string; webSocketDebuggerUrl?: string }

export async function connect(udid: string, port = 9377) {
  const list = async (): Promise<Listed[]> => (await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(3000) })).json() as Promise<Listed[]>;
  const runs = await list().then(() => true, () => false);
  const proxy = runs ? null : spawn("ios_webkit_debug_proxy", ["-c", `${udid}:${port}`], { stdio: "ignore" });
  let stopped = false;
  proxy?.on("exit", (code, signal) => { if (!stopped) console.log(`ios_webkit_debug_proxy ended by itself: ${signal ?? code}`); });
  return {
    /** The first page whose address starts so. */
    async page(start: string, ms = 30_000) {
      for (const until = Date.now() + ms; ;) {
        const found = (await list().catch(() => [])).find((p) => p.url.startsWith(start) && p.webSocketDebuggerUrl);
        if (found) return attach(found.webSocketDebuggerUrl!);
        if (Date.now() > until) throw new Error("Safari shows no page of ours");
        await sleep(300);
      }
    },
    stop: () => { stopped = true; proxy?.kill(); },
  };
}
export type Page = Awaited<ReturnType<typeof attach>>;

async function attach(address: string) {
  const line = new WebSocket(address);
  await new Promise((ok, no) => { line.onopen = ok; line.onerror = () => no(new Gone("the inspector's line didn't open")); });
  let next = 0, target: string | null = null, gone = "", script = "";
  const waits = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
  const console_: string[] = [];
  const end = (why: string) => {
    gone ||= why;
    for (const w of waits.values()) w.no(new Gone(why));
    waits.clear();
  };
  /** Everything for a page is wrapped into a message to its target. */
  const post = (to: string | null, method: string, params: object) => {
    const inner = { id: ++next, method, params };
    line.send(JSON.stringify(to === null ? inner : { id: ++next, method: "Target.sendMessageToTarget", params: { targetId: to, message: JSON.stringify(inner) } }));
    return inner.id;
  };
  const send = (method: string, params: object = {}, ms = 15_000, to = target) => new Promise<any>((ok, no) => {
    if (gone) return no(new Gone(gone));
    const id = post(to, method, params);
    const timer = setTimeout(() => { if (waits.delete(id)) no(new Error(`${method}: no answer in ${ms / 1000} s`)); }, ms);
    waits.set(id, { ok: (v) => { clearTimeout(timer); ok(v); }, no: (e) => { clearTimeout(timer); no(e); } });
  });
  /** What has to be there before the page's first line runs. */
  const prepare = (to: string, paused: boolean) => {
    const sent = [send("Page.enable", {}, 15_000, to), send("Console.enable", {}, 15_000, to)];
    if (script) sent.push(send("Page.setBootstrapScript", { source: script }, 15_000, to));
    if (paused) post(null, "Target.resume", { targetId: to });
    return Promise.allSettled(sent);
  };
  let first = () => {};
  const seen = new Promise<void>((ok) => { first = ok; });
  line.onclose = () => end("the inspector's line closed");
  line.onmessage = ({ data }) => {
    let m = JSON.parse(String(data));
    if (m.method === "Target.targetCreated" && m.params.targetInfo.type === "page") {
      const t = m.params.targetInfo;
      if (!t.isProvisional) target = t.targetId;
      void prepare(t.targetId, t.isPaused === true);
      return first();
    }
    if (m.method === "Target.didCommitProvisionalTarget") { target = m.params.newTargetId; return; }
    if (m.method === "Target.targetDestroyed" && m.params.targetId === target) return end("the page's process went away");
    if (m.method === "Target.dispatchMessageFromTarget") m = JSON.parse(m.params.message);
    if (m.method === "Console.messageAdded" && ["error", "warning"].includes(m.params.message.level) && console_.length < 60) console_.push(`${m.params.message.level}: ${m.params.message.text}`.slice(0, 400));
    const w = waits.get(m.id);
    if (!w) return;
    waits.delete(m.id);
    if (m.error) w.no(new Error(JSON.stringify(m.error)));
    else w.ok(m.result);
  };
  await Promise.race([seen, sleep(4000)]);

  /** The value of an expression. A promise in it isn't waited for. */
  async function ask<T = any>(expression: string, ms = 15_000): Promise<T> {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true }, ms);
    if (r?.wasThrown) throw new Error(`in the page: ${r.result?.description ?? "an error"}`);
    return r?.result?.value as T;
  }
  return {
    ask,
    /** Warnings and errors of the page's console. */
    console: console_,
    get gone() { return gone; },
    /** Runs before anything of every page that opens from now on. */
    async before(source: string) {
      script = source;
      await send("Page.setBootstrapScript", { source }).catch(() => {});
      await send("Target.setPauseOnStart", { pauseOnStart: true }, 5000, null).catch(() => {});
    },
    /** Opens an address in the same tab, and waits until its document is there. */
    async open(url: string, ms = 30_000) {
      await ask(`location.href = ${JSON.stringify(url)}; true`);
      for (const until = Date.now() + ms; Date.now() < until; await sleep(200)) {
        const there = await ask<boolean>(`location.href === ${JSON.stringify(url)} && document.readyState !== "loading"`, 5000).catch((e) => { if (e instanceof Gone) throw e; return false; });
        if (there) return;
      }
      throw new Error("the page didn't open");
    },
    /** Somebody else knows that the page is dead: whoever waits for an answer hears it now. */
    died: end,
    close: () => { gone ||= "closed"; line.close(); },
  };
}
