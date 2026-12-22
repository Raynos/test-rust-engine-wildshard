// Lets us hear from a page in a browser we can't control: a small server stands in
// front of the engine's own, adds one script to the page, and collects what it says.
import { createServer, request } from "node:http";
import type { AddressInfo } from "node:net";
import type { Scenario } from "./scenario.ts";

/** What the script in the page reports, once a second. */
export interface Word {
  phase: "opened" | "no hook" | "starting" | "failed" | "flying" | "done";
  agent: string; secure: boolean; isolated: boolean; webgpu: boolean;
  /** Does WebGPU give a graphics chip, on the page and in a worker? */
  adapter: { page: string; worker: string };
  why: string | null;
  progress: { t: number; lap: number; frames: number; wasmBytes: number } | null;
  /** requestAnimationFrame on the page, which proves nothing about the screen. */
  timerHz: number | null;
  results: any;
  errors: string[];
}

function script(scenario: Scenario, seconds: number) {
  return `<script>(() => {
// These browsers have no mute switch, so no sound may start.
for (const C of [self.AudioContext, self.webkitAudioContext]) if (C) C.prototype.resume = () => new Promise(() => {});
HTMLMediaElement.prototype.play = () => new Promise(() => {});
const word = { phase: "opened", agent: navigator.userAgent, secure: isSecureContext, isolated: !!self.crossOriginIsolated, webgpu: !!navigator.gpu, adapter: { page: "not known", worker: "not known" }, why: null, progress: null, timerHz: null, results: null, errors: [] };
const note = (e) => { if (word.errors.length < 20) word.errors.push(String(e).slice(0, 500)); };
addEventListener("error", (e) => note(e.message || (e.target && e.target.src) || "error"), true);
addEventListener("unhandledrejection", (e) => note(e.reason && e.reason.message || e.reason));
const say = () => fetch("/__flight", { method: "POST", body: JSON.stringify(word) }).catch(() => {});
// Asked here and in a worker, since a browser can have WebGPU in one and not the other.
const probe = "(async () => { if (!navigator.gpu) return 'no WebGPU'; try { const a = await navigator.gpu.requestAdapter(); if (!a) return 'no adapter'; await a.requestDevice(); return 'works: ' + [a.info && a.info.vendor, a.info && a.info.architecture].join(' '); } catch (e) { return String(e && e.message || e); } })()";
(0, eval)(probe).then((r) => { word.adapter.page = r; });
try {
  const w = new Worker(URL.createObjectURL(new Blob([probe + ".then((r) => postMessage(r))"], { type: "text/javascript" })));
  w.onmessage = (e) => { word.adapter.worker = e.data; w.terminate(); }; w.onerror = (e) => { word.adapter.worker = String(e.message); };
} catch (e) { word.adapter.worker = String(e); }
let ticks = 0, since = performance.now();
const tick = () => { ticks++; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
setInterval(() => {
  const now = performance.now(); word.timerHz = Math.round(ticks / (now - since) * 1000); ticks = 0; since = now;
  try { if (window.engine2) word.progress = engine2.progress(); } catch (e) { note(e); }
  say();
}, 1000);
(async () => {
  for (let i = 0; i < 150 && !window.engine2; i++) await new Promise((r) => setTimeout(r, 100));
  if (!window.engine2) { word.phase = "no hook"; return say(); }
  word.phase = "starting"; say();
  try { await engine2.ready; } catch (e) { word.phase = "failed"; word.why = String(e && e.message || e); return say(); }
  word.phase = "flying"; say();
  setTimeout(() => engine2.stop(), ${seconds * 1000});
  try { word.results = await engine2.play(${JSON.stringify(scenario).replaceAll("<", "\\u003c")}); word.phase = "done"; }
  catch (e) { word.phase = "failed"; word.why = String(e && e.message || e); }
  say();
})();
})()</script>`;
}

export class Watcher {
  url = "";
  words: Word[] = [];
  close = () => {};

  static async start(target: string, scenario: Scenario, seconds: number): Promise<Watcher> {
    const w = new Watcher(), to = new URL(target), extra = script(scenario, seconds);
    const server = createServer((req, res) => {
      if (req.url === "/__flight") {
        let body = "";
        req.on("data", (d) => { if (body.length < 1e6) body += d; });
        req.on("end", () => {
          try { w.words.push(JSON.parse(body)); } catch { /* cut off as the page closed */ }
          res.writeHead(204).end();
        });
        return;
      }
      const headers = { ...req.headers, host: to.host };
      delete headers["accept-encoding"];           // so that the page can be read and added to
      const up = request({ host: to.hostname, port: to.port || 80, path: req.url, method: req.method, headers }, (from) => {
        if (!/text\/html/.test(from.headers["content-type"] ?? "")) {
          res.writeHead(from.statusCode ?? 502, from.headers);
          from.pipe(res);
          return;
        }
        const parts: Buffer[] = [];
        from.on("data", (d) => parts.push(d));
        from.on("end", () => {
          const html = Buffer.concat(parts).toString(), at = html.search(/<script|<\/head>|<body/i);
          const body = at < 0 ? extra + html : html.slice(0, at) + extra + html.slice(at);
          const { "content-length": _, "transfer-encoding": __, ...keep } = from.headers;
          res.writeHead(from.statusCode ?? 200, keep).end(body);
        });
      });
      up.on("error", (e) => { if (!res.headersSent) res.writeHead(502); res.end(String(e)); });
      req.pipe(up);
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    w.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}${to.pathname}${to.search}`;
    w.close = () => { server.closeAllConnections(); server.close(); };
    return w;
  }
  get last(): Word | null { return this.words.at(-1) ?? null; }
}
