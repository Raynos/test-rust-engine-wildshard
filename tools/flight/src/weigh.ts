// What the memory of a page consists of. Four views of the same moment, and what none of them explains:
// the kernel's ledger (what counts), macOS's kinds of memory, Chrome's own bookkeeping (memory-infra), and
// what the engine asked WebGPU for, noted by a hook that is there before the page's own code runs.
import { mkdirSync, writeFileSync } from "node:fs";
import { loadavg } from "node:os";
import { join } from "node:path";
import { Chrome, SHARP, sleep } from "./chrome.ts";
import { kindsOf } from "./memory.ts";
import type { Steps } from "./steps.ts";
import { type Bytes, emptyChrome, less, most, total, usual, WholeMeter } from "./whole.ts";

/** Notes every buffer and texture of WebGPU, and everything written, in the scope it runs in. */
const HOOK = `(() => {
  if (self.__gpu?.on) return;
  const g = self.__gpu = { all: new Map(), written: 0, modules: 0, halves: 0, code: 0, pipelines: 0, copies: 0 }, D = self.GPUDevice?.prototype;
  if (!D) return;
  g.on = true;
  let n = 0;
  const per = (f) => /astc-4x4|bc[2357]|bc6h/.test(f) ? 1 : /bc1|bc4|etc2-rgb8unorm/.test(f) ? 0.5 : /astc/.test(f) ? 16 / f.match(/(\\d+)x(\\d+)/).slice(1).reduce((a, b) => a * b) : /rgba32/.test(f) ? 16 : /rgba16|rg32/.test(f) ? 8 : /depth32float-stencil8/.test(f) ? 5 : /^r8|stencil8$/.test(f) && !/depth24/.test(f) ? 1 : /^r16|^rg8|depth16/.test(f) ? 2 : 4;
  const size = (d) => { const s = Array.isArray(d.size) || d.size[Symbol.iterator] ? [...d.size] : [d.size.width, d.size.height, d.size.depthOrArrayLayers]; let [w, h = 1, l = 1] = s, b = 0;
    for (let m = 0; m < (d.mipLevelCount ?? 1); m++) b += Math.max(1, w >> m) * Math.max(1, h >> m) * l; return b * per(d.format) * (d.sampleCount ?? 1); };
  const note = (name, kind, bytes) => { const make = D[name]; D[name] = function (d) { const o = make.call(this, d), id = ++n, end = o.destroy; g.all.set(id, { kind, label: d.label || "", bytes: bytes(d), about: kind === "texture" ? d.format + " " + JSON.stringify(Array.isArray(d.size) || d.size[Symbol.iterator] ? [...d.size] : Object.values(d.size)) + " x" + (d.sampleCount ?? 1) : "usage " + d.usage });
    o.destroy = function () { g.all.delete(id); return end.call(o); }; return o; }; };
  note("createBuffer", "buffer", (d) => d.size); note("createTexture", "texture", size);
  const module = D.createShaderModule; D.createShaderModule = function (d) { g.modules++; if (/^\\s*enable f16;/.test(d.code)) g.halves++; g.code += d.code.length; return module.call(this, d); };
  for (const p of ["createRenderPipeline", "createRenderPipelineAsync", "createComputePipeline", "createComputePipelineAsync"]) { const make = D[p]; D[p] = function (d) { g.pipelines++; return make.call(this, d); }; }
  const Q = self.GPUQueue.prototype, write = Q.writeBuffer, paint = Q.writeTexture;
  Q.writeBuffer = function (b, o, data, from, size) { g.written += size === undefined ? data.byteLength : size * (data.BYTES_PER_ELEMENT ?? 1); return write.apply(this, arguments); };
  Q.writeTexture = function (t, data) { g.written += data.byteLength; return paint.apply(this, arguments); };
})()`;
const HOOKED = `(() => { const g = self.__gpu; return g ? { ...g, all: [...g.all.values()] } : null; })()`;

interface Made { kind: string; label: string; bytes: number; about: string }
interface Hooked { all: Made[]; written: number; modules: number; /** Shaders that count in half floats. */ halves: number; code: number; pipelines: number }
/** One thread of the page: bytes. */
export interface Thread { name: string; heap: number; wasm: number[]; buffers: number[]; shared: number[]; gpu: Hooked | null }
export interface Weight { url: string; /** The start of the sha256 of its WebAssembly, and what the page calls itself. */ build: string; size: string; chrome: string; load: number; before: Bytes; /** Whether the empty Chrome stood still, and after how many seconds. */ settled: boolean; seconds: number; /** The moment with the most in all, without the empty Chrome. */ peak: Bytes; /** What the engine drew at rest. */ drew: Record<string, number> | null; /** The graphics process at rest, least and most, with the empty Chrome: the driver gives memory back and takes it again. */ swing: [number, number]; rest: Bytes; tidy: Bytes; kinds: { of: string; kinds: Record<string, number> }[]; infra: { of: string; parts: Record<string, number> }[]; threads: Thread[]; engine: Record<string, number> | null }

/** Chrome's bookkeeping: what each root of its list holds, from the sizes nearest to that root. */
export function roots(allocators: Record<string, { attrs?: Record<string, { value: string; units: string }> }>): Record<string, number> {
  const size = new Map<string, number>(), out: Record<string, number> = {};
  for (const [name, a] of Object.entries(allocators)) if (a.attrs?.size) size.set(name, parseInt(a.attrs.size.value, 16));
  for (const [name, bytes] of size) {
    const parts = name.split("/");
    if (parts[0] === "global" || parts.some((_, i) => i > 0 && size.has(parts.slice(0, i).join("/")))) continue;
    out[parts[0]] = (out[parts[0]] ?? 0) + bytes;
  }
  return Object.fromEntries(Object.entries(out).filter(([, b]) => b > 1e6).sort((a, b) => b[1] - a[1]));
}

export async function weigh(o: { url: string; folder: string; steps: Steps; width: number; height: number; limit: number }): Promise<Weight> {
  mkdirSync(o.folder, { recursive: true });
  const chrome = await o.steps.within("starting Chrome", 90, () => Chrome.start({ headed: false, width: Math.round(o.width / 2), height: Math.round(o.height / 2), flags: [SHARP] }));
  try {
    const { cdp } = chrome, sessions: { id: string; name: string }[] = [{ id: chrome.session, name: "page" }];
    const run = async <T>(session: string, expression: string): Promise<T> => (await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, session, 60_000)).result?.value as T;
    await chrome.exactSize(o.width, o.height);
    const meter = new WholeMeter(chrome);
    const { before, settled, seconds } = await o.steps.within("waiting until the empty Chrome's memory stands still", 120, () => emptyChrome(meter));
    cdp.on("Target.attachedToTarget", (p) => {
      if (!/worker/.test(p.targetInfo.type)) return;
      sessions.push({ id: p.sessionId, name: p.targetInfo.title || p.targetInfo.url.split("/").pop() || "worker" });
      // Workers start workers of their own. WebGPU may only be there once the worker runs, so the hook goes in
      // again right after; the engine asks for the card much later.
      void (async () => {
        await cdp.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, p.sessionId).catch(() => {});
        await run(p.sessionId, HOOK).catch(() => {});
        await cdp.send("Runtime.runIfWaitingForDebugger", {}, p.sessionId).catch(() => {});
        for (let i = 0; i < 40; i++) { await run(p.sessionId, HOOK).catch(() => {}); await sleep(25); }
      })();
    });
    await chrome.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    meter.start();
    await o.steps.within(`loading ${o.url}`, o.limit, async () => {
      await chrome.goto(o.url);
      for (;;) {
        const state = await chrome.evaluate<string>(`window.engine2?.state?.() ?? ""`).catch(() => "");
        if (state === "running" || state === "done") return;
        if (state === "error") throw new Error(`the page failed: ${await chrome.evaluate("engine2.results(true).error")}`);
        await sleep(200);
      }
    });
    await sleep(6000);
    await meter.stop();
    const peak = less(most(meter.samples, 0, Infinity)!, before);
    const drew = await chrome.evaluate<Record<string, number>>(`(() => { const r = engine2.results(true), s = r.stream; return { triangles: r.frames.triangles.p50, clusters_seen: s.clusters_seen, clusters_looked_at: s.clusters_looked_at, copies_seen: s.copies_seen, detail: s.detail, copy_detail: s.copy_detail, picture: s.picture, card_ms: r.frames.gpu_ms.p50, errors: r.gpu_errors, lost: r.device_losses }; })()`).catch(() => null);
    const middle = async () => { const from = Date.now(); for (let i = 0; i < 20; i++) { await meter.look(); await sleep(150); } return usual(meter.samples, from, Infinity)!; };
    const from = Date.now(), rest = less(await middle(), before), kinds: Weight["kinds"] = [];
    const card = meter.samples.filter((s) => s.at >= from).map((s) => s.gpu), swing: [number, number] = [Math.min(...card), Math.max(...card)];
    for (const [of, pids] of [["graphics process", meter.pids.gpu], ["page", meter.pids.page]] as const) for (const pid of pids) kinds.push({ of, kinds: await kindsOf(pid) });
    const threads: Thread[] = [];
    for (const s of sessions) {
      const heap = await cdp.send("Runtime.getHeapUsage", {}, s.id, 20_000).then((r) => r.usedSize as number, () => -1);
      if (heap < 0) continue;                    // a worker that has ended
      const list = async (type: string, bytes: string): Promise<number[]> => {
        const proto = (await cdp.send("Runtime.evaluate", { expression: `${type}.prototype`, objectGroup: "weigh" }, s.id, 20_000)).result?.objectId;
        if (!proto) return [];
        const { objects } = await cdp.send("Runtime.queryObjects", { prototypeObjectId: proto, objectGroup: "weigh" }, s.id, 60_000);
        const r = await cdp.send("Runtime.callFunctionOn", { objectId: objects.objectId, functionDeclaration: `function () { return this.map((b) => ${bytes}).filter((n) => n > 1e5).sort((a, b) => b - a); }`, returnByValue: true }, s.id, 20_000);
        return r.result.value ?? [];
      };
      // The memory of WebAssembly shows as a buffer too, so it is taken off that list.
      const wasm = await list("WebAssembly.Memory", "b.buffer.byteLength").catch(() => []), shared = await list("SharedArrayBuffer", "b.byteLength").catch(() => []), buffers = await list("ArrayBuffer", "b.byteLength").catch(() => []);
      for (const w of wasm) for (const l of [shared, buffers]) { const i = l.indexOf(w); if (i >= 0) l.splice(i, 1); }
      threads.push({ name: s.name, heap, wasm, buffers, shared, gpu: await run<Hooked | null>(s.id, HOOKED).catch(() => null) });
      await cdp.send("Runtime.releaseObjectGroup", { objectGroup: "weigh" }, s.id).catch(() => {});
    }
    // Chrome's own list; a deterministic dump tidies every heap first.
    const events: { pid: number; ph: string; args?: any; name?: string }[] = [], off = cdp.on("Tracing.dataCollected", (p) => { for (const e of p.value) if (e.ph === "v") events.push(e); });
    await cdp.send("Tracing.start", { transferMode: "ReportEvents", traceConfig: { recordMode: "recordUntilFull", includedCategories: ["disabled-by-default-memory-infra"], excludedCategories: ["*"], memoryDumpConfig: { triggers: [] } } });
    await o.steps.within("asking Chrome for its own list", 180, () => cdp.send("Tracing.requestMemoryDump", { deterministic: true, levelOfDetail: "detailed" }, undefined, 170_000)).catch((e: Error) => o.steps.say(e.message));
    const done = cdp.once("Tracing.tracingComplete", 120_000);
    await cdp.send("Tracing.end");
    await done;
    off();
    const name = (pid: number) => (meter.pids.gpu.includes(pid) ? "graphics process" : meter.pids.page.includes(pid) ? "page" : ""), infra: Weight["infra"] = [];
    const full = events.filter((e) => e.args?.dumps?.allocators && name(e.pid));
    for (const pid of new Set(full.map((e) => e.pid))) infra.push({ of: name(pid), parts: roots(Object.assign({}, ...full.filter((e) => e.pid === pid).map((e) => e.args.dumps.allocators))) });
    await sleep(2000);
    const tidy = less(await middle(), before);
    const engine = await chrome.evaluate<Record<string, number>>("engine2.results(true).memory").catch(() => null);
    const build = await chrome.evaluate<string>(`(async () => {
      const file = performance.getEntriesByType("resource").map((e) => e.name).find((n) => n.endsWith(".wasm")) ?? "client_bg.wasm";
      return new Uint8Array(await crypto.subtle.digest("SHA-256", await (await fetch(file)).arrayBuffer())).toHex().slice(0, 12) + (window.__build ? " " + window.__build : "");
    })()`).catch(() => "not known");
    const w: Weight = { url: o.url, build, size: `${o.width}x${o.height}`, chrome: chrome.version, load: loadavg()[0], before, settled, seconds, peak, drew, swing, rest, tidy, kinds, infra, threads, engine };
    writeFileSync(join(o.folder, "memory.json"), JSON.stringify(meter.samples));
    writeFileSync(join(o.folder, "weight.json"), JSON.stringify(w, null, 1));
    writeFileSync(join(o.folder, "infra.json"), JSON.stringify(full));
    writeFileSync(join(o.folder, "weight.md"), weightOf(w));
    return w;
  } finally { await o.steps.within("closing Chrome", 15, () => chrome.close(), true); }
}

export function weightOf(w: Weight): string {
  const mb = (b: number) => `${(b / 1e6).toFixed(b < 1e7 ? 1 : 0)}`, sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const list = (r: Record<string, number>, n = 12) => Object.entries(r).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `  - ${k}: ${mb(v)}`);
  const lines = [`# What the memory of ${w.url} consists of`, "", `Build ${w.build}, ${w.size}, ${w.chrome}, headless, load average ${w.load.toFixed(0)}. MB of a million bytes, 6 s after ready. Chrome before the page was opened is taken off the first list, not off the others.`, "",
    `- In all: **${mb(total(w.rest))}** (graphics process ${mb(w.rest.gpu)}, page ${mb(w.rest.page)}, rest of Chrome ${mb(w.rest.rest)})`,
    `- After every heap was tidied: ${mb(total(w.tidy))} (${mb(w.tidy.gpu)}, ${mb(w.tidy.page)}, ${mb(w.tidy.rest)})`, `- Whole, with the empty Chrome in it: **${mb(total(w.rest) + total(w.before))}** (${mb(w.rest.gpu + w.before.gpu)}, ${mb(w.rest.page + w.before.page)}, ${mb(w.rest.rest + w.before.rest)})`,
    `- The graphics process swung between ${mb(w.swing[0])} and ${mb(w.swing[1])} in 3 s of standing still, empty Chrome included`,
    `- At the moment with the most: ${mb(total(w.peak))} (${mb(w.peak.gpu)}, ${mb(w.peak.page)}, ${mb(w.peak.rest)}); whole ${mb(total(w.peak) + total(w.before))} (${mb(w.peak.gpu + w.before.gpu)}, ${mb(w.peak.page + w.before.page)}, ${mb(w.peak.rest + w.before.rest)})`,
    `- Drawn at rest: ${w.drew ? Object.entries(w.drew).map(([k, v]) => `${k} ${typeof v === "number" ? +v.toFixed(3) : v ?? "not measured"}`).join(", ") : "not known"}`,
    `- The empty Chrome: ${mb(total(w.before))} (${mb(w.before.gpu)}, ${mb(w.before.page)}, ${mb(w.before.rest)}), ${w.settled ? `standing still after ${w.seconds.toFixed(0)} s` : `**not standing still after ${w.seconds.toFixed(0)} s, so the numbers without it are uncertain**`}`, "", "## The page's threads", ""];
  for (const t of w.threads) lines.push(`- ${t.name}: heap ${mb(t.heap)}; WebAssembly ${t.wasm.map(mb).join(" + ") || "none"}; buffers ${mb(sum(t.buffers))} in ${t.buffers.length} (largest ${t.buffers.slice(0, 6).map(mb).join(", ") || "-"}); shared ${mb(sum(t.shared))}`);
  for (const t of w.threads) if (t.gpu?.all.length) {
    const g = t.gpu, group = new Map<string, { n: number; bytes: number; about: string }>();
    for (const m of g.all) { const k = `${m.kind} ${m.label || `(${m.about})`}`, x = group.get(k) ?? { n: 0, bytes: 0, about: m.about }; x.n++; x.bytes += m.bytes; group.set(k, x); }
    lines.push("", `## What ${t.name} holds on the card`, "", `In all ${mb(sum(g.all.map((m) => m.bytes)))}: buffers ${mb(sum(g.all.filter((m) => m.kind === "buffer").map((m) => m.bytes)))}, textures ${mb(sum(g.all.filter((m) => m.kind === "texture").map((m) => m.bytes)))}. Written to it so far: ${mb(g.written)}. ${g.modules} shader modules (${g.halves} in half floats) of ${mb(g.code)} text, ${g.pipelines} pipelines.`, "",
      ...[...group].sort((a, b) => b[1].bytes - a[1].bytes).slice(0, 30).map(([k, x]) => `- ${k}: ${mb(x.bytes)}${x.n > 1 ? ` in ${x.n}` : ""}${k.includes(x.about) ? "" : ` (${x.about})`}`));
  }
  for (const [title, what] of [["macOS's kinds of memory", w.kinds.map((k) => ({ of: k.of, r: k.kinds }))], ["Chrome's own list, after tidying", w.infra.map((k) => ({ of: k.of, r: k.parts }))]] as const) {
    lines.push("", `## ${title}`, "");
    for (const { of, r } of what) lines.push(`- ${of}:`, ...list(r));
  }
  if (w.engine) lines.push("", `The engine itself says: ${Object.entries(w.engine).map(([k, v]) => (/bytes/.test(k) ? `${k} ${mb(v)}` : `${k} ${v}`)).join(", ")}.`);
  return lines.join("\n") + "\n";
}
