// Does the loading screen ever stand still? Opens the page over and over in a Chrome without a
// window, looks ten times a second at the words on the screen, and counts the page's frames, until
// one can fly.
//
//   node web/load-flight.ts [address] [--loads 10] [--slow 4] [--film load.mp4] [--json out.json]
//
// It waits until nothing else has the graphics card.
//
// Every other load is the first one of a new Chrome, with no shaders kept; the one after it is
// warm. `--slow 4` makes the page's own thread four times slower. `--film` writes one load down as
// a film, and is no measurement, because taking the pictures costs time.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Chrome, SHARP, sleep } from "../tools/flight/src/chrome.ts";
import { takeTurn } from "../tools/flight/src/steps.ts";

const words = process.argv.slice(2), options = new Map<string, string>(), rest: string[] = [];
while (words.length) { const w = words.shift()!; if (w.startsWith("--")) options.set(w.slice(2), words.shift() ?? ""); else rest.push(w); }
const address = rest[0] ?? "http://127.0.0.1:8200/?world=all";
const loads = Number(options.get("loads") ?? 10), slow = Number(options.get("slow") ?? 1), film = options.get("film");
/** The longest times allowed, in milliseconds. */
const WORDS = 1000, FRAMES = 250;

interface Gap { ms: number; at: number; text: string }
interface Load {
  kind: "cold" | "warm"; /** From when on one can fly. */ fly: number | null; ready: number | null; gone: number | null; error: string | null;
  /** Without any change of the words; the same without looking at the clock; and without a frame. */
  words: Gap; numbers: Gap; frames: Gap; over: number; samples: number;
}

// The clock is the one part that may move alone, so it is judged apart: [data-clock].
const WATCH = `(() => {
  const w = window.__watch = { fly: null, ready: null, gone: null, error: null, samples: 0, over: 0, end: false,
    words: { ms: 0, at: 0, text: "" }, numbers: { ms: 0, at: 0, text: "" }, frames: { ms: 0, at: 0, text: "" } };
  const last = { words: [0, ""], numbers: [0, ""] };
  let frame = 0, had = false, bound = false, now = "";
  const gap = (into, from, to) => { if (to - from > into.ms) { into.ms = to - from; into.at = from; into.text = now; } };
  const step = () => { const t = performance.now(); if (w.end) return; gap(w.frames, frame, t); if (t - frame > ${FRAMES}) w.over++; frame = t; requestAnimationFrame(step); };
  requestAnimationFrame(step);
  const timer = setInterval(() => {
    const t = performance.now(), root = document.getElementById("loading"), seen = root ?? document.getElementById("overlay");
    if (!seen || document.documentElement.className === "bare" && !root) return;
    w.samples++;
    const all = seen.innerText, clock = [...seen.querySelectorAll("[data-clock]")].map((c) => c.innerText);
    const still = clock.reduce((text, c) => text.replace(c, ""), all);
    now = still.replace(/\\s+/g, " ").slice(0, 4000);
    for (const [name, text] of [["words", all], ["numbers", still]]) {
      gap(w[name], last[name][0], t);
      if (text !== last[name][1]) last[name] = [t, text];
    }
    had ||= !!root;
    const e = window.engine2;
    if (e && !bound) { bound = true; e.ready.then(() => { w.ready = performance.now(); }, (x) => { w.error = String(x && x.message || x); }); }
    if (had && !document.getElementById("loading")) w.gone ??= performance.now();
    // From here on the words stand still by design: it waits for the player.
    if (e?.canFly?.()) w.fly = performance.now();
    if (w.error || w.fly || w.ready && (!had || w.gone)) { w.end = true; clearInterval(timer); }
  }, 100);
})()`;

async function load(chrome: Chrome, kind: Load["kind"]): Promise<Load> {
  await chrome.goto(address);
  const seen = await chrome.waitFor<any>("__watch.end && __watch", 240_000, 250);
  if (!seen) throw new Error(`not ready after 240 s: ${await chrome.evaluate("__watch.frames.text")}`);
  return { kind, ...seen };
}

async function open(...more: string[]): Promise<Chrome> {
  const chrome = await Chrome.start({ headed: false, width: 1728, height: 1117, flags: [SHARP, "--force-color-profile=srgb", ...more] });
  await chrome.send("Page.addScriptToEvaluateOnNewDocument", { source: WATCH });
  if (slow > 1) await chrome.send("Emulation.setCPUThrottlingRate", { rate: slow });
  return chrome;
}

const s = (ms: number | null) => (ms === null ? "-" : (ms / 1000).toFixed(2)).padStart(6);

async function measure() {
  const all: Load[] = [];
  let chrome: Chrome | null = null;
  console.log(`${address}, ${loads} loads${slow > 1 ? `, page thread ${slow} times slower` : ""}. Times in seconds.`);
  console.log("load     fly   words  numbers  frames  frames over 0.25");
  try {
    for (let i = 0; i < loads; i++) {
      const cold = i % 2 === 0;
      if (cold) { await chrome?.close(); chrome = await open(); }
      const l = await load(chrome!, cold ? "cold" : "warm");
      all.push(l);
      console.log(`${l.kind} ${s(l.fly ?? l.ready)}  ${s(l.words.ms)}   ${s(l.numbers.ms)}  ${s(l.frames.ms)}  ${l.over}${l.error ? `  error: ${l.error}` : ""}`);
      if (chrome!.crashed) throw new Error(chrome!.crashed);
    }
  } finally { await chrome?.close(); }
  const worst = (name: "words" | "numbers" | "frames") => all.map((l) => l[name]).reduce((a, b) => (b.ms > a.ms ? b : a));
  for (const name of ["words", "numbers", "frames"] as const) {
    const g = worst(name);
    console.log(`\nLongest without ${name === "words" ? "any change" : name === "numbers" ? "a change besides the clock" : "a frame"}: ${s(g.ms).trim()} s, from ${s(g.at).trim()} s on. The screen then said:\n  ${g.text.slice(-700)}`);
  }
  if (options.has("json")) writeFileSync(options.get("json")!, JSON.stringify({ address, slow, loads: all }, null, 1));
  const good = all.every((l) => !l.error) && worst("words").ms < WORDS && worst("frames").ms < FRAMES;
  console.log(good ? "\nGood: it never stood still." : "\nNot good: it stood still.");
  return good ? 0 : 1;
}

/** Chrome's own pictures of the page, each shown for as long as it stood there. */
async function record(file: string) {
  // Not known as a driven Chrome, so that the film has the fade.
  const chrome = await open("--disable-blink-features=AutomationControlled"), folder = mkdtempSync(join(tmpdir(), "loading-film-")), shots: number[] = [];
  try {
    chrome.cdp.on("Page.screencastFrame", (p) => {
      writeFileSync(join(folder, `${shots.length}.jpg`), Buffer.from(p.data, "base64"));
      shots.push(p.metadata.timestamp);
      void chrome.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
    });
    await chrome.send("Page.startScreencast", { format: "jpeg", quality: 88, maxWidth: 1728, maxHeight: 1117, everyNthFrame: 1 });
    await load(chrome, "cold");
    await sleep(2500);
    await chrome.send("Page.stopScreencast");
    const list = shots.map((t, i) => `file '${i}.jpg'\nduration ${Math.max(0.001, (shots[i + 1] ?? t + 0.5) - t).toFixed(4)}`);
    writeFileSync(join(folder, "list.txt"), list.join("\n"));
    const made = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-i", join(folder, "list.txt"), "-vf", "fps=30,scale=trunc(iw/2)*2:-2", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-movflags", "+faststart", file], { encoding: "utf8" });
    if (made.status !== 0) throw new Error(`ffmpeg: ${made.stderr || made.error}`);
    console.log(`${file}: ${shots.length} pictures, ${(shots.at(-1)! - shots[0]).toFixed(1)} s`);
  } finally {
    await chrome.close();
    rmSync(folder, { recursive: true, force: true });
  }
  return 0;
}

// One page on the graphics card at a time, together with tools/flight.
const place = join(options.get("root") ?? join(import.meta.dirname, ".."), "out/flight/running");
for (let other = takeTurn(place, undefined, "timing"), said = false; other; other = takeTurn(place, undefined, "timing")) {
  if (!said) console.log(`waiting for the graphics card: ${other.other}`);
  said = true;
  await sleep(2000);
}

process.exit(film ? await record(film) : await measure());
