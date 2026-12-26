// Does a new page still load the same files on a first visit? One world on two pages, up to the moment one can fly:
// the old page, the old page again, the new page.
//
//   PLAYWRIGHT=/path/to/playwright-core node tools/flight/first.ts <old page> <new page> <world's folder> [world]
//
// Chrome draws in software here, so it needs no turn at the graphics card. It is muted and has no window. A visit takes
// some minutes. It passes if the old page agrees with itself and the new one fetches the same files, each at most 1 % apart and
// all together at most 0.5 %. The page's own files are only counted: two pages differ there. Both pages have to be
// built here, and the world needs .tables that fit both, or the new page refuses it. The page runs with tiny pools, the only ones
// that software drawing can hold: compare two pages with it, and never quote its MB as those of a real visit. FIRST_OUT names a file for the lists.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { loadavg, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { openLine } from "./src/line.ts";
import { ownServer } from "./src/own.ts";

type Files = Map<string, number>;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const say = (...a: unknown[]) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const mb = (n: number) => `${(n / 1e6).toFixed(1)} MB`;
const SOFTWARE = ["--use-webgpu-adapter=swiftshader", "--enable-unsafe-webgpu", "--use-angle=swiftshader"];
const QUIET = ["--mute-audio", "--use-mock-keychain", "--password-store=basic", "--disable-renderer-backgrounding"];

/** The page asks its worker whether it's awake when no picture came for 2.5 s, and loads itself again if it is (asleep.rs). Software
 *  draws that slowly on a busy Mac, so here the question never arrives. */
const PATIENT = `(() => { const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, ...rest) { if (m && m.awake === true && Object.keys(m).length === 1) return; return post.call(this, m, ...rest); }; })()`;

/** One first visit: each file and how much of it came before one could fly. */
async function visit(name: string, build: string, data: string, world: string): Promise<Files> {
  const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT ?? "playwright-core");
  const own = await ownServer({ build, data, worlds: [world], server: process.env.SERVER || undefined });
  const line = (await openLine(own.url, { mbit: null, latency: 0, keep: 600 }))!;
  const profile = mkdtempSync(join(tmpdir(), "first-"));
  const chrome = await chromium.launchPersistentContext(profile, { headless: true, channel: "chrome", args: [...QUIET, ...SOFTWARE], viewport: { width: 480, height: 300 } });
  try {
    await chrome.addInitScript(PATIENT);
    const page = await chrome.newPage(), url = new URL(line.url), from = Date.now();
    const small = { world, pools: "tiny", w: "320", h: "180", aa: "1", hiding: "0", live: "60", hero: "spirit" };
    for (const [k, v] of Object.entries(small)) url.searchParams.set(k, v);
    await page.goto(url.href, { waitUntil: "commit" });
    const adapter = await page.evaluate('navigator.gpu.requestAdapter().then((a) => a?.info?.architecture ?? "")');
    if (!/swiftshader/i.test(adapter)) throw new Error(`this isn't the software adapter: ${adapter}`);
    let state = "";
    while (Date.now() < from + 900_000 && !["running", "done", "error"].includes(state)) {
      await sleep(200);
      state = await page.evaluate('window.engine2?.state?.() ?? ""').catch(() => "");
    }
    const files: Files = new Map(line.files());
    say(`${name}, ${basename(build)}: ${state} after ${((Date.now() - from) / 1000).toFixed(0)} s, load ${loadavg()[0]!.toFixed(0)}: ${mb(line.bytes())} from ${files.size} files`);
    if (state !== "running") {
      const why = await page.evaluate('(() => { const r = window.engine2?.results?.(true) ?? {}; return [r.error, r.device_lost, document.body.innerText].filter(Boolean).join(" | ").slice(0, 900); })()').catch(String);
      throw new Error(`${name} never got ready, ${state}: ${why}`);
    }
    return files;
  } finally {
    await Promise.race([chrome.close().catch(() => {}), sleep(15_000)]);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
    line.close();
    own.close();
  }
}

/** What is wrong between two visits, or null. */
export function apart(a: Files, b: Files): { files: string[]; wrong: boolean } {
  const sum = (f: Files) => [...f.values()].reduce((x, y) => x + y, 0);
  const files = [...new Set([...a.keys(), ...b.keys()])].sort().filter((n) => {
    const x = a.get(n) ?? 0, y = b.get(n) ?? 0;
    return Math.abs(x - y) > 0.01 * Math.max(x, y);
  });
  return { files: files.map((n) => `${n} ${mb(a.get(n) ?? 0)} > ${mb(b.get(n) ?? 0)}`), wrong: files.length > 0 || Math.abs(sum(a) - sum(b)) > 0.005 * sum(a) };
}

if (import.meta.main) {
  const [old, young, data, world = "world"] = process.argv.slice(2);
  if (!old || !young || !data) throw new Error("Usage: node tools/flight/first.ts <old page> <new page> <world's folder> [world]");
  const seen = [await visit("old", old, data, world), await visit("old again", old, data, world), await visit("new", young, data, world)] as const;
  if (process.env.FIRST_OUT) writeFileSync(process.env.FIRST_OUT, JSON.stringify(seen.map((f) => Object.fromEntries([...f].sort())), null, 1));
  const ours = (f: Files): Files => new Map([...f].filter(([n]) => n.startsWith("/data/")));
  let wrong = 0;
  for (const [name, f] of [["old again", seen[1]], ["new", seen[2]]] as const) {
    const d = apart(ours(seen[0]), ours(f));
    wrong += Number(d.wrong);
    say(`${d.wrong ? "WRONG" : "right"}: ${name} against old, ${ours(seen[0]).size} and ${ours(f).size} files, ${d.files.length} differ`, d.files.join(", "));
  }
  process.exit(wrong ? 1 : 0);
}
