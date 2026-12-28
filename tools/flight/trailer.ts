// The Village beside the trailer's own village, from the same places (trailer.json).
//   node trailer.ts film <hub> <folder>                 draws the trailer's village with the trailer's own code. <hub>: see "Short names" in docs/research/village.md
//   node trailer.ts page <build> <data> <name> <folder> draws our page from the same places
//   node trailer.ts sheet <folder> film <name> ...      lays them side by side in <folder>/sheet.png and says light, colour and share of brown for each box
//   node trailer.ts flicker <build> <data> <name> <folder> [way]   five seconds at the tall meadow, or four on the trailer's way: which pixels go up and down again
// The trailer's pictures aren't ours to give away: <folder> has to lie outside the repo or in out/, which git ignores.
// SIZES=3456x2234,1920x1080 says how large the pictures get, 2560x1440 if left out, PLACES=bed70,f0 which of them are taken. Every size has the same 60 degrees up and
// down, in the trailer's pictures and in ours, so a wider picture shows more at the sides and nothing is cut or stretched. Pictures of a named size carry it in their names.
// film, page and flicker wait for their turn at the card (out/flight/running, or the file in CARD_LINE) and end after 280 s. DRY=1 checks everything up to the browser and opens none.
// WORK=<folder>: the packed files of page stay there, so a DRY=1 run beforehand spares the turn half a minute.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Chrome, SHARP, sleep } from "./src/chrome.ts";
import { Flick } from "./src/flick.ts";
import { ownServer } from "./src/own.ts";
import { decodePng, encodePng, type Picture } from "./src/picture.ts";
import { heldByParent, Steps, takeTurn } from "./src/steps.ts";

type Place = [x: number, y: number, z: number, yaw: number, pitch: number];
const { places: all, boxes } = JSON.parse(readFileSync(join(import.meta.dirname, "trailer.json"), "utf8")) as { places: Record<string, Place>; boxes: [string, string, number, number, number, number][] };
const chosen = process.env.PLACES?.split(","), places = Object.fromEntries((chosen ?? Object.keys(all)).map((n) => { if (!all[n]) throw new Error(`${n} isn't in trailer.json`); return [n, all[n]]; }));
/** `tail` goes behind the place in a picture's name. */
const SIZES = (process.env.SIZES?.split(",") ?? [""]).map((s) => { const [w, h] = (s || "2560x1440").split("x").map(Number); if (!(w > 0 && h > 0 && w % 2 === 0 && h % 2 === 0)) throw new Error(`SIZES: ${s} is no pair of even numbers`); return { w, h, tail: s && `-${s}` }; });
const [mode, ...rest] = process.argv.slice(2), dry = process.env.DRY === "1", LINE = process.env.CARD_LINE ?? join(import.meta.dirname, "../../out/flight/running");
const need = (value: string | undefined, what: string) => { if (!value) throw new Error(`${what} is missing: see the first lines of trailer.ts`); return value; };

/** The folder for the pictures, if git wouldn't take what lies in it. */
function folder(given: string | undefined): string {
  const out = resolve(need(given, "the folder for the pictures"));
  mkdirSync(out, { recursive: true });
  let inRepo = true;
  try { execFileSync("git", ["-C", out, "rev-parse", "--show-toplevel"], { stdio: "ignore" }); } catch { inRepo = false; }
  if (inRepo) try { execFileSync("git", ["-C", out, "check-ignore", "-q", join(out, "film-f0.png")]); } catch { throw new Error(`${out} is in the repo, and git doesn't ignore it. The trailer's pictures must not get in there`); }
  return out;
}
async function turn(): Promise<void> {
  if (!heldByParent(LINE)) for (let said = ""; ; await sleep(1000)) { const o = takeTurn(LINE); if (!o) break; if (o.other !== said) console.log(`waiting for ${(said = o.other).slice(0, 90)}`); }
  setTimeout(() => { console.log("no time left"); process.exit(1); }, 280_000).unref();
}

async function film(): Promise<void> {
  const hub = need(rest[0], "the trailer's hub folder"), out = folder(rest[1]), three = [join(hub, "../../../../node_modules/three")].find(existsSync);
  if (!three) throw new Error(`no three.js beside ${hub}`);
  const app = readFileSync(join(hub, "core/app.js"), "utf8"), modules = readdirSync(join(hub, "modules")).filter((n) => existsSync(join(hub, "modules", n, "index.js")));
  // What Vite made of these two lines: lists of the modules and of the shots.
  const plain = app.replace("import.meta.glob('../modules/*/index.js')", `({${modules.map((n) => `"../modules/${n}/index.js": () => import("../modules/${n}/index.js")`).join(",")}})`)
    .replace("import.meta.glob('../shots/*.js')", '({ "../shots/beside.js": () => import("../shots/beside.js") })');
  if (plain.includes("import.meta.glob")) throw new Error("the trailer's app.js loads its modules in another way than this knows");
  // The village by day as the trailer's shot `walk-in` shows it, without its actors.
  const shot = "import { VILLAGE } from '../core/sets.js'; export default { modules: [...VILLAGE], frames: 180, sun: 'day', sky: { base: 'day', haze: [0.0007, 1 / 60, 30, 0.9] }, shutter: 0, near: 0.05, far: 9000, shadow: { near: 40, far: 400 } };";
  const names = Object.keys(places), frames = names.map((n) => { const [x, y, z, yaw, pitch] = places[n], a = Math.sin(yaw / 2), b = Math.cos(yaw / 2), c = Math.sin(pitch / 2), d = Math.cos(pitch / 2); return { p: [x, y, z], q: [b * c, a * d, -a * c, b * d], fov: 60 }; });
  const jobOf = (width: number, height: number) => ({ shot: "beside", list: names.map((_, i) => i), width, height, pass: "beauty", camera: { frames }, samples: 16, alpha: false, black: false, jpeg: false, keep: null, sky_off: false, hide: null, haze: true, bloom: true, nolens: true, shutter: 0, timeline: { start: 594, frames: 180 } });
  const TYPES: Record<string, string> = { ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json", ".webp": "image/webp", ".wasm": "application/wasm" };
  let made = 0, size = SIZES[0], over: (why: string) => void = () => {};
  const server = createServer((q, r) => void (async () => {
    const [raw, way] = String(q.url).split("?"), path = normalize(decodeURIComponent(raw)), send = (type: string, body: string | Buffer) => void r.writeHead(200, { "content-type": type }).end(body);
    if (path.includes("..")) return void r.writeHead(404).end();
    if (path === "/") return send("text/html", '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script><script type="module" src="./core/app.js"></script>');
    if (path === "/core/app.js") return send("text/javascript", plain);
    if (path === "/shots/beside.js") return send("text/javascript", shot);
    if (path.startsWith("/__hub/")) {
      const parts: Buffer[] = [], what = path.slice(7);
      for await (const b of q) parts.push(b as Buffer);
      const all = Buffer.concat(parts);
      if (what === "job") return send("application/json", JSON.stringify(jobOf(size.w, size.h)));
      if (what === "frame") { const n = names[Number(new URLSearchParams(way).get("i") ?? made)]; writeFileSync(join(out, `film-${n}${size.tail}.png`), encodePng({ width: size.w, height: size.h, rgba: all })); made++; console.log(`film ${n}${size.tail}`); }
      else if (what === "done") over(""); else if (what === "fail") over(String(all).slice(0, 900));
      return void r.end("ok");
    }
    const file = path.startsWith("/three/") ? join(three, path.slice(7)) : join(hub, path);
    if (!existsSync(file)) return void r.writeHead(404).end();
    // The bundler lets a script import a .json or a .glsl; a browser wants a module.
    if (q.headers["sec-fetch-dest"] === "script" && /\.(json|glsl)$/.test(path)) { const text = readFileSync(file, "utf8"); return send("text/javascript", `export default ${way === "url" ? JSON.stringify(path) : way === "raw" ? JSON.stringify(text) : text}`); }
    send(TYPES[extname(file)] ?? "application/octet-stream", readFileSync(file));
  })().catch((e) => { console.log(String(e)); r.end(); })).listen(0, "127.0.0.1");
  await new Promise((up) => server.once("listening", up));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;
  // Every script that the village by day can come to by imports, asked for as the browser would.
  if (dry) {
    const { VILLAGE } = await import(pathToFileURL(join(hub, "core/sets.js")).href) as { VILLAGE: string[] }, seen = new Set(["", "core/app.js", "shots/beside.js"].map((p) => url + p)), gone: string[] = [];
    for (const one of seen) {
      const a = await fetch(one, { headers: { "sec-fetch-dest": one === url ? "document" : "script" } }), text = await a.text();
      if (!a.ok) { gone.push(`${one.slice(url.length)}: ${a.status}`); continue; }
      for (const [, name] of text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["']([^"'\s]+)["']/g)) if (!name.startsWith("node:") && !(one.endsWith("/core/app.js") && /^\.\.\/modules\//.test(name) && !VILLAGE.includes(name.split("/")[2])) && !one.includes("/three/examples/")) seen.add(name === "three" ? `${url}three/build/three.module.js` : name.startsWith("three/addons/") ? `${url}three/examples/jsm/${name.slice(13)}` : new URL(name, one).href);
    }
    console.log(`dry: ${modules.length} modules, ${names.length} places, ${seen.size} files asked for, ${gone.length ? `NOT THERE: ${gone.join(", ")}` : "all are served"}`);
    server.close(); if (gone.length) throw new Error("the trailer's code isn't whole"); return;
  }
  await turn();
  const chrome = await Chrome.start({ width: 1280, height: 720, flags: ["--use-angle=metal", "--hide-scrollbars"] });
  let why = "";
  try { for (size of SIZES) { const done = new Promise<string>((ok) => { over = ok; }); made = 0; await chrome.goto(url); why = await done; if (why || made !== names.length) break; } if (why) console.log(JSON.stringify(chrome.console.slice(0, 4))); } finally { await chrome.close(); server.close(); }
  if (why || made !== names.length) throw new Error(`${made} of ${names.length} pictures: ${why}`);
}

async function page(): Promise<void> {
  const [build, data, name] = rest, out = folder(rest[3]), keep = process.env.WORK, work = keep ?? mkdtempSync(join(tmpdir(), "trailer-")), clear = () => { if (!keep) rmSync(work, { recursive: true, force: true }); };
  need(name, "a name for the pictures");
  const { serve } = await import("../pages/line.ts"), site = await serve(need(build, "the build"), need(data, "the data"), work);
  site.line(null, 0);
  if (dry) { console.log(`dry: served at ${site.url}`); site.close(); return clear(); }
  await turn();
  const chrome = await Chrome.start({ width: 1280, height: 720, flags: [site.trust, SHARP, "--hide-scrollbars"] });
  let tired = 0;
  try {
    const till = async (what: string, ms: number) => { for (const end = Date.now() + ms; ; await sleep(200)) { if (await chrome.evaluate(`!!(${what})`, 8000).catch(() => false)) return; if (Date.now() > end) throw new Error(`after ${ms / 1000} s still not: ${what}`); } };
    await chrome.exactSize(SIZES[0].w, SIZES[0].h);
    await chrome.goto(`${site.url}?menu=1`);     // a page that a tool drives makes no menu unless it is asked for: web/menu.js, navigator.webdriver
    const button = '[...document.querySelectorAll("#menu .play")].find((b) => b.checkVisibility() && !b.disabled && loadingScreen.progress().ready)';
    await till(button, 240_000).catch(async (e) => { throw new Error(`${e.message}\n${await chrome.evaluate('document.getElementById("menu")?.innerText + " | " + document.body.innerText.slice(0, 600)', 8000).catch((x) => x)}`); });
    await chrome.evaluate(`${button}.click(), 0`, 8000, true);
    await till('document.getElementById("menu").dataset.mode === "flying" && engine2.canFly()', 150_000);
    // Nothing but the picture.
    await chrome.evaluate(`(() => { const s = document.createElement("style"); s.textContent = "body *:not(canvas#view):not(:has(canvas#view)) { visibility: hidden !important } canvas#view { visibility: visible !important }"; document.head.append(s); engine2.overlay(false); void engine2.testMode({ size: 1, still: true }); return 0; })()`, 8000);
    for (const { w, h, tail } of SIZES) { await chrome.exactSize(w, h); await sleep(500); for (const [n, p] of Object.entries(places)) {
      await chrome.evaluate(`void engine2.pose(${JSON.stringify([0, 0, 0, ...p])})`, 8000);
      // At rest: for three seconds nothing on its way that would change more than half a pixel, and for five the same neighbours have seats for their shaders and tables.
      let calm = 0, seats = "", since = Date.now();
      for (const from = Date.now(); Date.now() - from < 40_000 && calm < 12; await sleep(250)) { const b = await chrome.evaluate("(() => { const b = engine2.results(true)?.stream?.brain; return engine2.canFly() ? [b?.near_px ?? 9, b?.seen_px ?? 9] : [9, 9]; })()", 8000), now = await chrome.evaluate("(() => { const s = engine2.results(true)?.stream; return JSON.stringify([s?.seats_shaders ?? null, s?.seats_tables ?? null]); })()", 8000); if (now !== seats) { seats = now; since = Date.now(); } calm = b[0] < .5 && b[1] < .5 && Date.now() - from > 3000 && Date.now() - since > 2000 ? calm + 1 : 0; }
      if (calm < 12) tired++;
      const { data: shot } = await chrome.send("Page.captureScreenshot", { format: "png" });
      writeFileSync(join(out, `${name}-${n}${tail}.png`), Buffer.from(shot, "base64"));
      console.log(`${name} ${n}${tail}: ${calm < 12 ? "NOT AT REST after 40 s" : "at rest"}, detail ${await chrome.evaluate("engine2.results(true)?.stream?.detail", 8000)}, seats for shaders and tables ${seats}`);
      // Whether all plants found room. Without these numbers nobody can say later why a meadow looks thin. `full`: how much the lists of this page hold.
      const told = ["plant_blocks", "plant_blocks_lost", "left_out", "lists_full", "copies_seen", "copies_hidden", "copies_to", "copy_portions", "full"];
      console.log("   plants:", await chrome.evaluate(`JSON.stringify(Object.fromEntries(${JSON.stringify(told)}.map((k) => [k, engine2.results(true)?.stream?.[k]])))`, 8000));
    } }
    const wrong = chrome.console.filter((l) => l.level !== "warning").slice(0, 5);
    if (wrong.length) console.log("the page said", JSON.stringify(wrong));
  } finally { await chrome.close(); site.close(); clear(); }
  if (tired) throw new Error(`${tired} pictures were taken before everything had come`);
}

/** Smaller by taking the mean of whole blocks of pixels, as light. */
const LIGHT = Float32Array.from({ length: 256 }, (_, v) => (v / 255 < .04045 ? v / 255 / 12.92 : ((v / 255 + .055) / 1.055) ** 2.4)), back = (l: number) => Math.round(255 * (l < .0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - .055));
function small(p: Picture, width: number, height: number): Float32Array {
  const out = new Float32Array(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const x0 = Math.floor(x * p.width / width), x1 = Math.max(x0 + 1, Math.floor((x + 1) * p.width / width)), y0 = Math.floor(y * p.height / height), y1 = Math.max(y0 + 1, Math.floor((y + 1) * p.height / height)), n = (x1 - x0) * (y1 - y0);
    for (let c = 0; c < 3; c++) { let s = 0; for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) s += LIGHT[p.rgba[(v * p.width + u) * 4 + c]]; out[(y * width + x) * 3 + c] = s / n; }
  }
  return out;
}
function sheet(): void {
  const out = folder(rest[0]), names = rest.slice(1), rows = Object.keys(places), { w, h, tail } = SIZES[0], W = 800, H = Math.round(W * h / w), wide = names.length * W;
  if (names.length < 2) throw new Error("name at least two sets of pictures, such as: film 45 46");
  const all = new Uint8Array(wide * H * rows.length * 4).fill(255), said = new Map<string, string[]>();
  rows.forEach((n, r) => names.forEach((name, c) => {
    const p = decodePng(readFileSync(join(out, `${name}-${n}${tail}.png`))), s = small(p, W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) all[((r * H + y) * wide + c * W + x) * 4 + k] = back(s[(y * W + x) * 3 + k]);
    const across = Math.round(1080 * w / h), big = small(p, across, 1080), shift = Math.round((across - 1920) / 2);
    for (const [place, what, x0, y0, x1, y1] of boxes) if (place === n) {
      let red = 0, green = 0, blue = 0, brown = 0;
      for (let y = y0; y < y1; y++) for (let x = Math.max(0, x0 + shift); x < Math.min(across, x1 + shift); x++) { const i = (y * across + x) * 3; red += big[i]; green += big[i + 1]; blue += big[i + 2]; if (big[i] > big[i + 1] * 1.08) brown++; }
      const px = (Math.min(across, x1 + shift) - Math.max(0, x0 + shift)) * (y1 - y0), key = `${place}, ${what}`;
      said.set(key, [...said.get(key) ?? [], `${((.2126 * red + .7152 * green + .0722 * blue) / px).toFixed(3)} ${(red / green).toFixed(2)} ${(blue / green).toFixed(2)} ${(brown / px * 100).toFixed(0).padStart(3)} %`]);
    }
  }));
  writeFileSync(join(out, `sheet${tail}.png`), encodePng({ width: wide, height: H * rows.length, rgba: all }));
  console.log(`${join(out, `sheet${tail}.png`)}: ${names.join(" | ")}, from the top: ${rows.join(", ")}\nlight, red/green, blue/green, brown pixels\n${"".padEnd(38)}${names.map((n) => n.padEnd(24)).join("")}`);
  for (const [what, list] of said) console.log(what.padEnd(38) + list.map((l) => l.padEnd(24)).join(""));
}

async function flicker(): Promise<void> {
  const [build, data, name] = rest, out = folder(rest[3]), walks = rest[4] === "way", W = 1920, H = 1080, count = walks ? 120 : 150;
  need(name, "a name");
  const { height } = await import("../../zones/village/parts/land.ts"), { Page } = await import("./src/popfly.ts"), a = all.f0, b = all.f300, up = a[1] - height(a[0], a[2]);
  const at = (i: number): number[] => { if (!walks) return [0, 0, 0, ...all.bed70]; const f = i / 300, mix = (k: number) => a[k] + (b[k] - a[k]) * f; return [0, 0, 0, mix(0), height(mix(0), mix(2)) + up, mix(2), mix(3), mix(4)]; };
  const own = await ownServer({ build: need(build, "the build"), data: need(data, "the data"), worlds: ["world"], server: process.env.SERVER });
  if (dry) { console.log(`dry: served at ${own.url}, from ${at(0).slice(3, 6)} to ${at(count - 1).slice(3, 6)}`); return own.close(); }
  await turn();
  const steps = new Steps(), view = await Page.open(`${own.url.replace(/\/$/, "")}/?menu=0&world=world&hero=spirit`, `${W}x${H}`, steps);
  try {
    view.scenario = { name: "trailer", about: "", laps: 1, lapSeconds: 1, loop: false, poses: [at(0), [1, ...at(0).slice(1)]] } as any;
    view.moving = true;
    await view.steps.release(); await view.mode("{}"); await view.settle(0);
    const flick = new Flick(W * H);
    for (let i = 0; i < 20; i++) { await view.steps.pose(at(0) as any); await view.steps.step(1000 / 30); }
    for (let i = 0; i < count; i++) { await view.steps.pose(at(i) as any); flick.add((await view.steps.step(1000 / 30, true))!.rgba); }
    for (const [from, to, what] of [[0, 480, "sky and far zones"], [480, 560, "houses, far meadow"], [560, 640, "meadow, far"], [640, 760, "meadow, middle"], [760, 900, "meadow, near"], [900, 1080, "at one's feet"]] as const) {
      let sum = 0, often = 0;
      for (let p = from * W; p < to * W; p++) { sum += flick.turns[p]; if (flick.turns[p] >= 5) often++; }
      const n = (to - from) * W;
      console.log(`${name} ${what.padEnd(20)} a picture ${(sum / (count - 2) / n * 100).toFixed(3)} %, five times or more ${(often / n * 100).toFixed(2)} %`);
    }
    const map = new Uint8Array(W * H * 4).fill(255);
    flick.turns.forEach((t, p) => { map.fill(Math.min(255, t * 12), p * 4, p * 4 + 3); });
    writeFileSync(join(out, `${name}-flicker${walks ? "-way" : ""}.png`), encodePng({ width: W, height: H, rgba: map }));
  } finally { await view.close(); own.close(); }
}

const modes: Record<string, () => void | Promise<void>> = { film, page, sheet, flicker };
if (!mode || !modes[mode]) throw new Error(`${Object.keys(modes).join(", ")}: see the first lines of trailer.ts`);
await modes[mode]();
process.exit(0);
