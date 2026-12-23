// Films a flight in fixed steps, and searches the film for pops when the card is free again: at a whole screen the
// search takes many times longer than the flight.
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readFileSync, readSync, rmSync, writeFileSync, writeSync } from "node:fs";
import { loadavg } from "node:os";
import { join } from "node:path";
import { openFilm } from "./film.ts";
import { decodePng, encodePng, findHoles, findSlits, isBack, type Holes, type Picture } from "./picture.ts";
import { closeUp, counted, jumped, type Jumped, leapt, type Leapt, type Page, poseAt, toldJumped } from "./popfly.ts";
import { Comparers, Finder, type Look, type Pop, type Work, sizeOf } from "./pops.ts";
import { type Floating, Floats, floorOf, islands, LASTS, skyShare } from "./floats.ts";
import type { Leg } from "./ride.ts";
import type { Pose, Scenario } from "./scenario.ts";
import type { Steps } from "./steps.ts";
import type { Delivery } from "./stepper.ts";

/** Pictures kept before and after each part, because the finder can't judge the first and last few. */
const ROUND = 6;
interface Shot { t: number; pose: Pose; stream: Record<string, unknown>; /** Magenta in the picture as it was copied; missing where nobody looked. */ holes?: Holes; /** Slits thinner than a pixel; missing in older films. */ slits?: Holes; /** Surfaces drawn without their colours; missing in older films. */ backs?: Holes }
interface Part { name: string; first: number; pictures: number; file: string; width: number; height: number; /** Magenta pixels in its last view with the land left out on purpose. None: then holes can't be seen in this film. */ control?: number; /** Pixels marked in the same view with some near pages left out on purpose. None: the page has no such test, or it is broken. */ bared?: number }
export interface Filmed { url: string; build: string; scenario: string; size: string; perSecond: number; /** Frames a second that the engine drew; missing in films where it was perSecond. */ frames?: number; delivery: Delivery | null; seconds: number; load: [number, number]; said: string; shots: Shot[]; parts: Part[] }

/** Half as wide and high, each pixel the mean of four, without the fourth byte. */
export function half({ width, height, rgba }: Picture): Uint8Array {
  const w = width >> 1, h = height >> 1, out = new Uint8Array(w * h * 3);
  for (let y = 0, to = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = (2 * y * width + 2 * x) * 4, b = a + width * 4;
    for (let c = 0; c < 3; c++) out[to++] = (rgba[a + c] + rgba[a + 4 + c] + rgba[b + c] + rgba[b + 4 + c] + 2) >> 2;
  }
  return out;
}
/** What a film says of holes. It never says "none" unless a hole made on purpose was seen in each part. At half size
 *  a pixel is the mean of four, so a hole must be three pixels of the screen wide and high to be seen for sure. */
export function toldHoles(film: Pick<Filmed, "parts" | "shots">): { ok: boolean; text: string } {
  const holes = toldEmpty(film), backs = toldBacks(film);
  return { ok: holes.ok && backs.ok, text: `${holes.text}; ${backs.text}` };
}
/** Near the eye a zone's own shader draws, and needs a near page with the zone's colours. Without one the surface is
 *  there but nearly black: no hole, and no magenta. The page marks such places in cyan. */
function toldBacks({ parts, shots }: Pick<Filmed, "parts" | "shots">): { ok: boolean; text: string } {
  const looked = shots.filter((s) => s?.backs), bad = looked.filter((s) => s.backs!.pixels), blind = parts.filter((p) => !p.bared).map((p) => p.name);
  if (bad.length) return { ok: false, text: `WITHOUT THEIR COLOURS: surfaces in ${bad.length} of ${looked.length} pictures: ${bad.slice(0, 12).map((s) => `${s.t.toFixed(2)} s ${s.backs!.pixels} pixels at ${s.backs!.box!.join(",")}`).join("; ")}` };
  if (blind.length || parts.some((p) => Array.from({ length: p.pictures }, (_, i) => shots[p.first + i]).some((x) => !x?.backs))) return { ok: false, text: `surfaces without their colours: NOT CHECKED${blind.length < parts.length && blind.length ? `, one made on purpose was not seen in ${blind.join("; ")}` : ""}` };
  return { ok: true, text: `every surface with its colours in ${looked.length} pictures (one without, made on purpose, was seen)` };
}
function toldEmpty({ parts, shots }: Pick<Filmed, "parts" | "shots">): { ok: boolean; text: string } {
  const blind = parts.filter((p) => !p.control).map((p) => p.name), looked = shots.filter((s) => s?.holes), bad = looked.filter((s) => s.holes!.pixels);
  // A few tinted pixels may be a flower; a slit has more of them.
  const thin = looked.filter((s) => (s.slits?.pixels ?? 0) >= 8), worst = thin.reduce((m, s) => (s.slits!.pixels > (m?.slits!.pixels ?? 0) ? s : m), thin[0]);
  const slits = thin.length ? `SLITS thinner than a pixel in ${thin.length} of ${looked.length} pictures, ${thin[0].t.toFixed(2)} to ${thin.at(-1)!.t.toFixed(2)} s, most at ${worst.t.toFixed(2)} s: ${worst.slits!.pixels} pixels at ${worst.slits!.box!.join(",")}` : "";
  if (bad.length) return { ok: false, text: `${slits && `${slits}; `}HOLES in ${bad.length} of ${looked.length} pictures: ${bad.slice(0, 12).map((s) => `${s.t.toFixed(2)} s ${s.holes!.pixels} pixels at ${s.holes!.box!.join(",")}`).join("; ")}` };
  if (blind.length || parts.some((p) => Array.from({ length: p.pictures }, (_, i) => shots[p.first + i]).some((x) => !x?.holes))) return { ok: false, text: `holes: NOT CHECKED${blind.length ? `, a hole made on purpose was not seen in ${blind.join("; ")}` : ""}` };
  if (slits) return { ok: false, text: slits };
  if (looked.some((s) => !s.slits)) return { ok: true, text: `no hole in ${looked.length} pictures (a hole made on purpose was seen); slits thinner than a pixel: NOT CHECKED` };
  return { ok: true, text: `no hole and no slit in ${looked.length} pictures (a hole made on purpose was seen)` };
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

export async function flyFilm(page: Page, o: { scenario: Scenario; legs: Leg[]; perSecond: number; seconds: number | null; folder: string; steps: Steps; delivery: Delivery | null; /** Seconds into the flight at which it starts, with everything loaded. */ from?: number; /** Frames a second that the engine draws; one in some of them is filmed. What it may do is reckoned by the frame: at 30 a second detail got far worse than in a real flight. */ frames?: number; /** Leave surfaces without their near colours as anybody sees them, and don't count them. */ unmarked?: boolean; /** Film only the parts with these names; the flight ends after the last. */ only?: string[]; /** Copy and film every pixel: it takes some four times as long. */ whole?: boolean }): Promise<Filmed> {
  const { steps, scenario: s } = o, load0 = loadavg()[0], [width, height] = page.size.split("x").map(Number), looks = o.legs.filter((l) => l.look && (!o.only || o.only.includes(l.name)));
  if (!looks.length) throw new Error(`no part to film; there are: ${o.legs.filter((l) => l.look).map((l) => l.name).join("; ")}`);
  const length = Math.min(o.seconds ?? Infinity, s.lapSeconds, o.only ? Math.max(...looks.map((l) => l.to)) + ROUND / o.perSecond : Infinity), pictures = Math.round(length * o.perSecond) + 1, start = Math.round((o.from ?? 0) * o.perSecond), every = Math.max(1, Math.round((o.frames ?? 120) / o.perSecond));
  page.scenario = s; page.moving = false;
  mkdirSync(o.folder, { recursive: true });
  const parts: Part[] = looks.filter((l) => l.from < length).map((l, i) => {
    const first = Math.max(0, Math.round(l.from * o.perSecond) - ROUND), last = Math.min(pictures - 1, Math.round(l.to * o.perSecond) + ROUND);
    return { name: l.name, first, pictures: last - first + 1, file: `part-${i + 1}.rgb`, width: width >> 1, height: height >> 1 };
  });
  const files = parts.map((p) => openSync(join(o.folder, p.file), "w")), shots: Shot[] = [], part = o.whole ? 1 : 2, film = openFilm(join(o.folder, `${s.name}.mp4`), Math.floor(width / part), Math.floor(height / part), o.perSecond);
  try {
    await page.steps.release();
    await page.mode(o.unmarked ? "{ holes: true }" : "{ holes: true, backs: true }");
    await steps.within("loading the first view", 125, () => page.settle(start / o.perSecond));
    await page.steps.delivery(o.delivery);
    steps.say(`filming ${s.name}: ${pictures - start} pictures of ${page.size}, ${every} frames of the engine to each`);
    let told = Date.now();
    const began = told;
    for (let i = start; i < pictures; i++) {
      // Between the parts it only flies: copying a whole screen takes most of the time.
      const pose = poseAt(s, i / o.perSecond), mine = parts.flatMap((p, k) => (i >= p.first && i < p.first + p.pictures ? [files[k]] : []));
      if (i > start && every > 1) await page.steps.along(Array.from({ length: every - 1 }, (_, k) => poseAt(s, (i - 1 + (k + 1) / every) / o.perSecond)), 1000 / o.perSecond / every);
      await page.steps.pose(pose);
      let holes: Holes | undefined, slits: Holes | undefined, backs: Holes | undefined;
      if (mine.length) {
        const picture = await page.steps.step(1000 / o.perSecond / every, true, part), small = part === 1 ? half(picture) : bare(picture);
        holes = findHoles(picture); slits = findSlits(picture); backs = o.unmarked ? undefined : findHoles(picture, isBack);
        if (backs?.pixels && !shots.some((s) => s?.backs?.pixels)) writeFileSync(join(o.folder, "first-without-colours.png"), encodePng(picture));
        if (holes.pixels && !shots.some((s) => s?.holes?.pixels)) writeFileSync(join(o.folder, "first-hole.png"), encodePng(picture));
        await film.add(picture);
        for (const f of mine) writeSync(f, small);
      } else await page.steps.step(1000 / o.perSecond / every, false);
      shots[i] = { t: i / o.perSecond, pose, stream: await page.stream(), ...(holes ? { holes, slits, ...(backs ? { backs } : {}) } : {}) };
      // Each part can be looked at as soon as it is there.
      if (parts.some((p) => i === p.first + p.pictures - 1)) writeFileSync(join(o.folder, "so-far.json"), JSON.stringify({ size: page.size, scenario: s.name, parts, shots }));
      if (Date.now() - told > 30_000) { told = Date.now(); steps.say(`picture ${i + 1} of ${pictures}, ${((told - began) / 1000 / (i - start + 1)).toFixed(2)} s each, load ${loadavg()[0].toFixed(0)}`); }
    }
    const report: Filmed = { url: page.url, build: page.build, scenario: s.name, size: page.size, perSecond: o.perSecond, frames: every * o.perSecond, delivery: o.delivery, seconds: length, load: [load0, loadavg()[0]], said: await film.end(), shots, parts };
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
        await page.steps.deliver(() => page.chrome.evaluate(`void ${page.call("{ holes: true, hide: 1 }")}`));
        await page.steps.step(1000 / 60, false);
        p.control = findHoles(await page.steps.step(1000 / 60, true, 2)).pixels;
        await page.steps.deliver(() => page.chrome.evaluate(`void ${page.call("{ holes: true, backs: true, gaps: 1 }")}`));
        await page.steps.step(1000 / 60, false);
        p.bared = findHoles(await page.steps.step(1000 / 60, true, 2), isBack).pixels;
        await page.steps.deliver(() => page.chrome.evaluate(`void ${page.call("{}")}`));
      });
    }
    writeFileSync(join(o.folder, "film.json"), JSON.stringify(report));
    return report;
  } finally { film.stop(); for (const f of files) closeSync(f); }
}

export interface Looked { folder: string; film: Omit<Filmed, "shots">; full: number; leftOut: number; /** All that the page says jumped in the flight, also between the parts. */ page: Jumped; /** What toldHoles says; missing in older ones. */ holes?: string; legs: { name: string; pops: number; flashes: number; unsteady: number; hidden: number; noise: number; detail: [number, number]; copies: [number, number]; /** Seconds at which too much of the picture changed for anybody to judge it. */ unjudged: number[]; /** Pieces that hung in front of the sky and touched nothing, the most at once, and how much of the picture above the horizon was sky; missing in older ones. */ floats?: Floating[]; floatsMost?: number; sky?: number; /** Every pop that somebody would see: larger than JUMP.pixels of the screen, and by more than JUMP.change. */ jumps: Jump[]; seconds: number; worst: { t: number; kind: string; strength: number; patches: number; box: Pop["box"]; picture: string; /** Land or copies; missing in films without those pictures. */ layer?: string }[] }[] }
export interface Jump { t: number; kind: Pop["kind"]; /** Longer side, in pixels of the screen. */ size: number; strength: number; box: Pop["box"]; layer?: string; /** What the page says changed at once since the picture before; null if it doesn't count that. */ page: Jumped; places: Leapt[] }
/** At a change of 40 the twigs that a pine lost in online's film at 19.80 s were 22 pixels large, and 72 at 25. */
export const JUMP = { pixels: 24, change: 25 };
/** Searches the kept parts of a film, and deletes them when all went well. */
export async function lookAt(folder: string, say: (what: string) => void, work?: Work, keep = false): Promise<Looked> {
  const { shots, ...film }: Filmed = JSON.parse(readFileSync(join(folder, "film.json"), "utf8")), threads = work ? null : new Comparers(), room = counted(shots.filter(Boolean).map((s) => s.stream));
  const out: Looked = { folder, film, full: room.full, leftOut: room.leftOut, page: room.jumped, holes: toldHoles({ parts: film.parts, shots }).text, legs: [] };
  try {
    for (const [n, p] of film.parts.entries()) {
      const bytes = p.width * p.height * 3, f = openSync(join(folder, p.file), "r"), finder = new Finder(work ?? threads!, undefined, (q, a, b) => sizeOf(q, a.picture, b.picture, JUMP.change) * 2 > JUMP.pixels), found: { p: Pop; a: Look; b: Look }[] = [], jumps: Jump[] = [], floats = new Floats(), skies: number[] = [], kinds = { step: 0, flash: 0, unsteady: 0 };
      try {
        if (fstatSync(f).size !== bytes * p.pictures) throw new Error(`${p.file} doesn't have its ${p.pictures} pictures`);
        const keepOne = (q: Pop, a: Look, b: Look) => {
          kinds[q.kind]++;
          const size = sizeOf(q, a.picture, b.picture, JUMP.change) * 2;
          if (size > JUMP.pixels) jumps.push({ t: shots[p.first + q.frame].t, kind: q.kind, size, strength: q.most, box: q.box, page: jumped(shots[p.first + q.frame - 1].stream, shots[p.first + q.frame].stream), places: leapt(shots[p.first + q.frame - 1].stream, shots[p.first + q.frame].stream) });
          found.push({ p: q, a, b }); if (found.length > 24) { found.sort((x, y) => y.p.score - x.p.score); found.length = 6; } };
        for (let i = 0; i < p.pictures; i++) {
          const rgb = new Uint8Array(bytes);
          for (let at = 0; at < bytes;) at += readSync(f, rgb, at, bytes - at, i * bytes + at);
          const { t, pose } = shots[p.first + i], picture = whole(rgb, p.width, p.height), floor = floorOf(pose, p.height);
          floats.add(t, islands(picture, floor));
          if (i % 10 === 0) skies.push(skyShare(picture, floor));
          await finder.add({ pose, picture }, keepOne);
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
      out.legs.push({ name: p.name, pops: kinds.step, flashes: kinds.flash, unsteady: kinds.unsteady, hidden: finder.hidden, noise: finder.noise.reduce((x, y) => x + (y ?? 0), 0) / p.pictures, detail: span("detail"), copies: span("copy_detail"), unjudged: finder.wide.map((k) => shots[p.first + k].t), floats: floats.end(), floatsMost: floats.most, sky: skies.reduce((x, y) => x + y, 0) / skies.length, jumps: layers ? jumps.map((q) => ({ ...q, layer: layerOf(q.box, ...layers) })) : jumps, seconds: p.pictures / film.perSecond, worst });
    }
  } finally { threads?.close(); }
  writeFileSync(join(folder, "look.json"), JSON.stringify(out));
  writeFileSync(join(folder, "look.md"), toldLook(out));
  if (!keep) for (const p of film.parts) rmSync(join(folder, p.file), { force: true });
  return out;
}

/** At least so much of the picture above the horizon must be a sky that islands are looked for in. */
const SKY = 0.05;
export function toldFloats(l: Pick<Looked["legs"][number], "floats" | "floatsMost" | "sky">): string {
  if (!l.floats || (l.sky ?? 0) < SKY) return `floating pieces: NOT CHECKED${l.floats ? ", too little bright sky" : ""}`;
  if (!l.floats.length) return `no floating piece (longer than ${LASTS} s in front of the sky)`;
  return `${l.floats.length} FLOATING PIECES, up to ${l.floatsMost} at once: ${l.floats.slice(0, 8).map((f) => `${f.from.toFixed(2)}-${f.to.toFixed(2)} s at ${f.box.join(",")}`).join("; ")}`;
}

export function toldLook(r: Looked): string {
  const row = (...c: (string | number)[]) => `| ${c.map((x, i) => (i ? String(x).padStart(11) : String(x).padEnd(13))).join(" | ")} |`, two = ([a, b]: [number, number]) => `${a.toFixed(2)}-${b.toFixed(2)}`;
  return [`# Pops in a film of ${r.film.scenario}`, "", `${r.film.url}, build ${r.film.build}, ${r.film.size}, ${r.film.perSecond} pictures a second${r.film.delivery ? `, files at ${r.film.delivery.wire / 1e6} MB/s` : ""}. Searched at half size, in patches of 32 pixels of the screen.`, "",
    r.full ? `**Lists were full in ${r.full} pictures, up to ${r.leftOut} things left out.**` : "Nothing was left out for want of room.", "",
    row("Part", "Land", "Copies", "Stay", "Flicker", "Unsteady"), `|${"-".repeat(15)}|${Array(5).fill("-".repeat(13)).join("|")}|`,
    ...r.legs.map((l) => row(l.name, two(l.detail), two(l.copies), l.pops, l.flashes, l.unsteady)), "",
    `Jumps that show, over ${JUMP.pixels} pixels of the screen and over ${JUMP.change} of 255:`,
    ...r.legs.map((l) => `- ${l.name}: ${l.jumps.length} in ${l.seconds.toFixed(1)} s, ${(l.jumps.length / l.seconds).toFixed(2)} a second${l.jumps.length ? `; largest ${Math.max(...l.jumps.map((q) => q.size))} pixels` : ""}${l.unjudged.length ? `; NOT judged, as over a tenth of the picture changed: ${l.unjudged.map((t) => t.toFixed(2)).join(", ")} s` : ""}`), "", ...r.legs.flatMap((l) => l.jumps.map((q) => `- ${l.name}, ${q.t.toFixed(2)} s: ${q.size} pixels, strength ${q.strength.toFixed(0)}, at ${q.box.join(",")}${q.layer ? `, in ${q.layer}` : ""}. The page: ${toldJumped(q.page)}${q.places.map((e) => `; ${e.name} ${e.zone}${e.cell ? ` in ${e.cell.join(",")}` : ""}${e.group === undefined ? "" : ` ${e.group}`}`).join("")}`)), "",
    r.holes ?? "holes: NOT CHECKED", "", ...r.legs.map((l) => `- ${l.name}: ${toldFloats(l)}`), "", `The page itself, over the whole flight, says that at once came or went: ${toldJumped(r.page)}.`, "", "The strongest of all:",
    ...r.legs.flatMap((l) => l.worst.map((w) => `- ${l.name}: ${w.kind} at ${w.t.toFixed(2)} s, strength ${w.strength.toFixed(0)} of 255, ${w.patches} patches at ${w.box.join(",")} of the half picture${w.layer ? `, in ${w.layer}` : ""}: ${w.picture}`))].join("\n") + "\n";
}
