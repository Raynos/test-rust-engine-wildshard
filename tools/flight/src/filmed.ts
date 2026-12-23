// Films a flight in fixed steps, and searches the film for pops when the card is free again: at a whole screen the
// search takes many times longer than the flight.
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { loadavg } from "node:os";
import { join } from "node:path";
import { openFilm } from "./film.ts";
import { decodePng, encodePng, type Picture } from "./picture.ts";
import { closeUp, counted, type Page, poseAt } from "./popfly.ts";
import { Comparers, Finder, type Look, type Pop, type Work } from "./pops.ts";
import type { Leg } from "./ride.ts";
import type { Pose, Scenario } from "./scenario.ts";
import type { Steps } from "./steps.ts";
import type { Delivery } from "./stepper.ts";

/** Pictures kept before and after each part, because the finder can't judge the first and last few. */
const ROUND = 6;
interface Shot { t: number; pose: Pose; stream: Record<string, unknown> }
interface Part { name: string; first: number; pictures: number; file: string; width: number; height: number }
export interface Filmed { url: string; build: string; scenario: string; size: string; perSecond: number; delivery: Delivery | null; seconds: number; load: [number, number]; said: string; shots: Shot[]; parts: Part[] }

/** Half as wide and high, each pixel the mean of four, without the fourth byte. */
export function half({ width, height, rgba }: Picture): Uint8Array {
  const w = width >> 1, h = height >> 1, out = new Uint8Array(w * h * 3);
  for (let y = 0, to = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = (2 * y * width + 2 * x) * 4, b = a + width * 4;
    for (let c = 0; c < 3; c++) out[to++] = (rgba[a + c] + rgba[a + 4 + c] + rgba[b + c] + rgba[b + 4 + c] + 2) >> 2;
  }
  return out;
}
/** The picture without its fourth byte. */
const bare = ({ width, height, rgba }: Picture): Uint8Array => { const out = new Uint8Array(width * height * 3); for (let i = 0, j = 0; i < out.length; i += 3, j += 4) { out[i] = rgba[j]; out[i + 1] = rgba[j + 1]; out[i + 2] = rgba[j + 2]; } return out; };
const LAYERS = [["all", "{}"], ["no-land", "{ hide: 1 }"], ["no-copies", "{ hide: 2 }"]] as const;
/** Which layer a box of the picture belongs to: the one without which most of it looks different. */
export function layerOf(box: Pop["box"], all: Picture, noLand: Picture, noCopies: Picture): string {
  const share = (other: Picture) => {
    let n = 0, of = 0;
    for (let y = Math.max(0, box[1]); y < Math.min(all.height, box[3]); y++) for (let x = Math.max(0, box[0]); x < Math.min(all.width, box[2]); x++) { const i = (y * all.width + x) * 4; of++; if (Math.max(...[0, 1, 2].map((c) => Math.abs(all.rgba[i + c] - other.rgba[i + c]))) > 12) n++; }
    return n / Math.max(1, of);
  };
  const land = share(noLand), copies = share(noCopies);
  return Math.max(land, copies) < 0.02 ? "neither" : `${land >= copies ? "land" : "copies"} (land ${(100 * land).toFixed(0)}%, copies ${(100 * copies).toFixed(0)}% of the box)`;
}
export function whole(rgb: Uint8Array, width: number, height: number): Picture {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0, j = 0; j < rgba.length; i += 3, j += 4) { rgba[j] = rgb[i]; rgba[j + 1] = rgb[i + 1]; rgba[j + 2] = rgb[i + 2]; rgba[j + 3] = 255; }
  return { width, height, rgba };
}

export async function flyFilm(page: Page, o: { scenario: Scenario; legs: Leg[]; perSecond: number; seconds: number | null; folder: string; steps: Steps; delivery: Delivery | null; /** Copy and film every pixel: it takes some four times as long. */ whole?: boolean }): Promise<Filmed> {
  const { steps, scenario: s } = o, load0 = loadavg()[0], [width, height] = page.size.split("x").map(Number), length = Math.min(o.seconds ?? Infinity, s.lapSeconds), pictures = Math.round(length * o.perSecond) + 1;
  page.scenario = s; page.moving = false;
  mkdirSync(o.folder, { recursive: true });
  const parts: Part[] = o.legs.filter((l) => l.look && l.from < length).map((l, i) => {
    const first = Math.max(0, Math.round(l.from * o.perSecond) - ROUND), last = Math.min(pictures - 1, Math.round(l.to * o.perSecond) + ROUND);
    return { name: l.name, first, pictures: last - first + 1, file: `part-${i + 1}.rgb`, width: width >> 1, height: height >> 1 };
  });
  const files = parts.map((p) => openSync(join(o.folder, p.file), "w")), shots: Shot[] = [], part = o.whole ? 1 : 2, film = openFilm(join(o.folder, `${s.name}.mp4`), Math.floor(width / part), Math.floor(height / part), o.perSecond);
  try {
    await page.steps.release();
    await page.mode("{}");
    await steps.within("loading the first view", 125, () => page.settle(0));
    await page.steps.delivery(o.delivery);
    steps.say(`filming ${s.name}: ${pictures} pictures of ${page.size}`);
    let told = Date.now();
    const began = told;
    for (let i = 0; i < pictures; i++) {
      // Between the parts it only flies: copying a whole screen takes most of the time.
      const pose = poseAt(s, i / o.perSecond), mine = parts.flatMap((p, k) => (i >= p.first && i < p.first + p.pictures ? [files[k]] : []));
      await page.steps.pose(pose);
      if (mine.length) {
        const picture = await page.steps.step(1000 / o.perSecond, true, part), small = part === 1 ? half(picture) : bare(picture);
        await film.add(picture);
        for (const f of mine) writeSync(f, small);
      } else await page.steps.step(1000 / o.perSecond, false);
      shots[i] = { t: i / o.perSecond, pose, stream: await page.stream() };
      if (Date.now() - told > 30_000) { told = Date.now(); steps.say(`picture ${i + 1} of ${pictures}, ${((told - began) / 1000 / (i + 1)).toFixed(2)} s each, load ${loadavg()[0].toFixed(0)}`); }
    }
    const report: Filmed = { url: page.url, build: page.build, scenario: s.name, size: page.size, perSecond: o.perSecond, delivery: o.delivery, seconds: length, load: [load0, loadavg()[0]], said: await film.end(), shots, parts };
    writeFileSync(join(o.folder, "film.json"), JSON.stringify(report));
    // What stands where: the last view of each part with a layer of it left out.
    for (const [i, p] of parts.entries()) {
      await steps.within(`${p.name}: a picture without each layer`, 200, async () => {
        await page.steps.delivery(null);
        await page.settle(shots[p.first + p.pictures - 1 - ROUND].t);
        for (const [name, mode] of LAYERS) {
          await page.steps.deliver(() => page.chrome.evaluate(`void ${page.call(mode)}`));
          await page.steps.step(1000 / 60, false);
          writeFileSync(join(o.folder, `layer-${i + 1}-${name}.png`), encodePng(await page.steps.step(1000 / 60, true, 2)));
        }
        await page.steps.deliver(() => page.chrome.evaluate(`void ${page.call("{}")}`));
      });
    }
    return report;
  } finally { film.stop(); for (const f of files) closeSync(f); }
}

export interface Looked { folder: string; film: Omit<Filmed, "shots">; full: number; leftOut: number; legs: { name: string; pops: number; flashes: number; unsteady: number; hidden: number; noise: number; detail: [number, number]; copies: [number, number]; worst: { t: number; kind: string; strength: number; patches: number; box: Pop["box"]; picture: string; /** Land or copies; missing in films without those pictures. */ layer?: string }[] }[] }
/** Searches the kept parts of a film, and deletes them when all went well. */
export async function lookAt(folder: string, say: (what: string) => void, work?: Work, keep = false): Promise<Looked> {
  const { shots, ...film }: Filmed = JSON.parse(readFileSync(join(folder, "film.json"), "utf8")), threads = work ? null : new Comparers(), room = counted(shots.map((s) => s.stream));
  const out: Looked = { folder, film, full: room.full, leftOut: room.leftOut, legs: [] };
  try {
    for (const [n, p] of film.parts.entries()) {
      const bytes = p.width * p.height * 3, f = openSync(join(folder, p.file), "r"), finder = new Finder(work ?? threads!), found: { p: Pop; a: Look; b: Look }[] = [], kinds = { step: 0, flash: 0, unsteady: 0 };
      try {
        if (fstatSync(f).size !== bytes * p.pictures) throw new Error(`${p.file} doesn't have its ${p.pictures} pictures`);
        const keepOne = (q: Pop, a: Look, b: Look) => { kinds[q.kind]++; found.push({ p: q, a, b }); if (found.length > 24) { found.sort((x, y) => y.p.score - x.p.score); found.length = 6; } };
        for (let i = 0; i < p.pictures; i++) {
          const rgb = new Uint8Array(bytes);
          for (let at = 0; at < bytes;) at += readSync(f, rgb, at, bytes - at, i * bytes + at);
          await finder.add({ pose: shots[p.first + i].pose, picture: whole(rgb, p.width, p.height) }, keepOne);
          if (i % 100 === 99) say(`${p.name}: picture ${i + 1} of ${p.pictures}, ${kinds.step} pops`);
        }
        await finder.end(keepOne);
      } finally { closeSync(f); }
      const span = (k: string): [number, number] => [shots[p.first].stream[k] as number, shots[p.first + p.pictures - 1].stream[k] as number];
      const layer = (name: string) => decodePng(readFileSync(join(folder, `layer-${n + 1}-${name}.png`))), layers = existsSync(join(folder, `layer-${n + 1}-all.png`)) ? [layer("all"), layer("no-land"), layer("no-copies")] as const : null;
      const worst = found.sort((x, y) => y.p.score - x.p.score).slice(0, 6).map(({ p: q, a, b }, i) => {
        const picture = `pop-${n + 1}-${i + 1}.png`;
        writeFileSync(join(folder, picture), encodePng(closeUp(a.picture, b.picture, q.box)));
        return { t: shots[p.first + q.frame].t, kind: q.kind, strength: q.most, patches: q.patches.length, box: q.box, picture, ...(layers ? { layer: layerOf(q.box, ...layers) } : {}) };
      });
      out.legs.push({ name: p.name, pops: kinds.step, flashes: kinds.flash, unsteady: kinds.unsteady, hidden: finder.hidden, noise: finder.noise.reduce((x, y) => x + (y ?? 0), 0) / p.pictures, detail: span("detail"), copies: span("copy_detail"), worst });
    }
  } finally { threads?.close(); }
  writeFileSync(join(folder, "look.json"), JSON.stringify(out));
  writeFileSync(join(folder, "look.md"), toldLook(out));
  if (!keep) for (const p of film.parts) rmSync(join(folder, p.file), { force: true });
  return out;
}

export function toldLook(r: Looked): string {
  const row = (...c: (string | number)[]) => `| ${c.map((x, i) => (i ? String(x).padStart(11) : String(x).padEnd(13))).join(" | ")} |`, two = ([a, b]: [number, number]) => `${a.toFixed(2)}-${b.toFixed(2)}`;
  return [`# Pops in a film of ${r.film.scenario}`, "", `${r.film.url}, build ${r.film.build}, ${r.film.size}, ${r.film.perSecond} pictures a second${r.film.delivery ? `, files at ${r.film.delivery.wire / 1e6} MB/s` : ""}. Searched at half size, in patches of 32 pixels of the screen.`, "",
    r.full ? `**Lists were full in ${r.full} pictures, up to ${r.leftOut} things left out.**` : "Nothing was left out for want of room.", "",
    row("Part", "Land", "Copies", "Stay", "Flicker", "Unsteady"), `|${"-".repeat(15)}|${Array(5).fill("-".repeat(13)).join("|")}|`,
    ...r.legs.map((l) => row(l.name, two(l.detail), two(l.copies), l.pops, l.flashes, l.unsteady)), "",
    ...r.legs.flatMap((l) => l.worst.map((w) => `- ${l.name}: ${w.kind} at ${w.t.toFixed(2)} s, strength ${w.strength.toFixed(0)} of 255, ${w.patches} patches at ${w.box.join(",")} of the half picture${w.layer ? `, in ${w.layer}` : ""}: ${w.picture}`))].join("\n") + "\n";
}
