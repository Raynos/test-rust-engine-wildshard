// What changes on the screen when only detail moves. The camera stands still, and the point that
// detail is picked from (testMode's detailFrom) goes past it, one step a picture. So two pictures
// after each other differ by detail alone, and every swap shows exactly where it is.
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { loadavg } from "node:os";
import { join } from "node:path";
import { encodePng, type Picture } from "./picture.ts";
import { closeUp, counted, type Page } from "./popfly.ts";
import { CELL, type Pose, type Scenario } from "./scenario.ts";
import type { Steps } from "./steps.ts";

export interface Spot { name: string; /** The camera, in metres of the world. */ x: number; y: number; z: number; yaw: number; pitch: number;
  /** Detail is picked from so many metres behind the camera up to as many ahead of it, along the way it looks. */ sweep: number; steps: number }
const PATCH = 16;
/** A patch counts from this mean change on, 0 to 255. */
const LEAST = 3;
export interface Swap { spot: string; step: number; /** Where detail was picked from: metres ahead of the camera. */ from: number; box: [number, number, number, number]; patches: number; strength: number; score: number; /** From the camera, metres; null when it could not be told. */ metres: number | null; picture?: string }

export const poseOf = (x: number, y: number, z: number, yaw: number, pitch: number): Pose => { const cx = Math.round(x / CELL), cz = Math.round(z / CELL); return [0, cx, cz, x - cx * CELL, y, z - cz * CELL, yaw, pitch]; };

/** Patches that differ, joined with their neighbours. */
export function changes(a: Picture, b: Picture): { box: Swap["box"]; patches: number; strength: number; score: number }[] {
  const nx = Math.floor(a.width / PATCH), ny = Math.floor(a.height / PATCH), v = new Float32Array(nx * ny);
  for (let py = 0; py < ny; py++) for (let px = 0; px < nx; px++) {
    let sum = 0;
    for (let y = py * PATCH; y < (py + 1) * PATCH; y++) for (let x = px * PATCH; x < (px + 1) * PATCH; x++) {
      const i = (y * a.width + x) * 4;
      sum += Math.abs(a.rgba[i] - b.rgba[i]) + Math.abs(a.rgba[i + 1] - b.rgba[i + 1]) + Math.abs(a.rgba[i + 2] - b.rgba[i + 2]);
    }
    v[py * nx + px] = sum / (3 * PATCH * PATCH);
  }
  const out: ReturnType<typeof changes> = [], seen = new Uint8Array(nx * ny);
  for (let s = 0; s < v.length; s++) {
    if (seen[s] || v[s] < LEAST) continue;
    const todo = [s]; seen[s] = 1;
    let x0 = nx, x1 = 0, y0 = ny, y1 = 0, n = 0, most = 0, score = 0;
    while (todo.length) {
      const p = todo.pop()!, x = p % nx, y = (p - x) / nx;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); n++; most = Math.max(most, v[p]); score += v[p] * v[p];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, q = Y * nx + X;
        if (X >= 0 && Y >= 0 && X < nx && Y < ny && !seen[q] && v[q] >= LEAST) { seen[q] = 1; todo.push(q); }
      }
    }
    out.push({ box: [x0 * PATCH, y0 * PATCH, x1 * PATCH, y1 * PATCH], patches: n, strength: most, score });
  }
  return out;
}

/** How far off the things in a box are: the middle of what most of its pixels say. `side` is the same view from
 *  `apart` metres to the right, both painted with names (testMode's names), so equal colours are one thing. */
export function distance(names: Picture, side: Picture, box: Swap["box"], apart: number): number | null {
  const f = names.height / 2 / Math.tan(Math.PI / 6), found: number[] = [], at = (p: Picture, x: number, y: number) => { const i = (y * p.width + x) * 4; return p.rgba[i] << 16 | p.rgba[i + 1] << 8 | p.rgba[i + 2]; };
  for (let y = box[1]; y < box[3]; y += 2) {
    // Where each colour begins and ends in this row of both pictures; whole runs only.
    const runs = (p: Picture, from: number, to: number) => { const out = new Map<number, [number, number] | null>(); for (let x = from; x < to; x++) { const c = at(p, x, y); if (!c) continue; const r = out.get(c); if (r === undefined) out.set(c, [x, x]); else if (r && x === r[1] + 1) r[1] = x; else out.set(c, null); } return out; };
    const a = runs(names, 0, names.width), b = runs(side, 0, side.width);
    for (const [c, r] of a) {
      const q = b.get(c);
      if (!r || !q || r[1] < box[0] || r[0] >= box[2] || r[0] === 0 || q[0] === 0 || r[1] === names.width - 1 || q[1] === names.width - 1) continue;
      const shift = (r[0] + r[1] - q[0] - q[1]) / 2;
      if (shift > 0.4) for (let n = 0; n <= r[1] - r[0]; n++) found.push(f * apart / shift);
    }
  }
  found.sort((p, q) => p - q);
  return found.length < 8 ? null : found[found.length >> 1];
}

/** Whether what changed is mostly green: leaves and grass, which have their own work going on. */
export function leafy(a: Picture, b: Picture, box: Swap["box"]): boolean {
  let green = 0, all = 0;
  for (let y = box[1]; y < box[3]; y++) for (let x = box[0]; x < box[2]; x++) {
    const i = (y * a.width + x) * 4;
    if (Math.abs(a.rgba[i] - b.rgba[i]) + Math.abs(a.rgba[i + 1] - b.rgba[i + 1]) + Math.abs(a.rgba[i + 2] - b.rgba[i + 2]) < 24) continue;
    all++;
    if ([a, b].some((p) => p.rgba[i + 1] > 1.06 * Math.max(p.rgba[i], p.rgba[i + 2]))) green++;
  }
  return all > 0 && green > 0.5 * all;
}

/** Two boxes that share more than half of the smaller one. */
const same = (a: Swap["box"], b: Swap["box"]) => {
  const area = (r: Swap["box"]) => (r[2] - r[0]) * (r[3] - r[1]), w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  return w > 0 && h > 0 && w * h > 0.5 * Math.min(area(a), area(b));
};

export interface SwapReport { url: string; build: string; size: string; load: number; spots: { name: string; swaps: number; full: number; leftOut: number; detail: number | null; copies: number | null; /** What changed before anything moved. */ late: Swap[] }[]; swaps: Swap[] }

export async function flySwaps(page: Page, spots: Spot[], o: { folder: string; steps: Steps; worst: number; mode: string; leaves: boolean }): Promise<SwapReport> {
  mkdirSync(o.folder, { recursive: true });
  const report: SwapReport = { url: page.url, build: page.build, size: page.size, load: loadavg()[0], spots: [], swaps: [] };
  let kept: (Swap & { a: Picture; b: Picture; camera: Pose })[] = [];
  const bare = o.mode ? `${o.mode}, ` : "";
  for (const s of spots) {
    const camera = poseOf(s.x, s.y, s.z, s.yaw, s.pitch), dx = -Math.sin(s.yaw), dz = -Math.cos(s.yaw);
    const along = (k: number) => s.sweep * (2 * k / s.steps - 1), eye = (k: number) => `detailFrom: ${JSON.stringify(poseOf(s.x + dx * along(k), s.y, s.z + dz * along(k), s.yaw, s.pitch))}`;
    page.scenario = { name: s.name, about: "", laps: 1, lapSeconds: 1, loop: false, poses: [camera, [1, ...camera.slice(1)] as Pose] } as Scenario;
    await o.steps.within(`${s.name}: loading`, 125, async () => { await page.steps.release(); await page.steps.delivery(null); await page.mode(`{ ${bare}${eye(0)} }`); await page.settle(0); await page.steps.delivery({ wire: 1e12, unpack: 1e12 }); });
    const film = join(o.folder, "film"), streams: Record<string, unknown>[] = [];
    mkdirSync(film, { recursive: true });
    let before: Picture | null = null, found = 0;
    // The page has said that it is settled. What still changes now, with nothing moving, came late; it is no swap.
    const late: Swap[] = [];
    let first: Picture | null = null;
    for (let k = 0; k < 30; k++) {
      if (k % 10 && k < 29) { await page.steps.step(1000 / 60, false); continue; }
      const now = await page.steps.step(1000 / 60, true);
      if (first) for (const c of changes(first, now)) { late.push({ spot: s.name, step: k, from: along(0), metres: null, ...c }); writeFileSync(join(o.folder, `late-${s.name.replaceAll(/[^a-z0-9]+/gi, "-")}-${late.length}.png`), encodePng(closeUp(first, now, c.box))); }
      first = now;
    }
    for (let k = 0; k <= s.steps; k++) {
      await page.steps.deliver(() => page.chrome.evaluate(`void ${page.call(`{ ${bare}${eye(k)} }`)}`));
      const now = await page.steps.step(1000 / 60, true);
      streams.push(await page.stream());
      writeFileSync(join(film, `${String(k).padStart(4, "0")}.png`), encodePng(now));
      if (before) for (const c of changes(before, now)) {
        if (!o.leaves && leafy(before, now, c.box)) continue;
        found++;
        const swap = { spot: s.name, step: k, from: along(k), metres: null, ...c };
        report.swaps.push(swap); kept.push({ ...swap, a: before, b: now, camera });
      }
      // Of each spot some, so that one bad place doesn't hide all the others.
      // One thing often takes several steps: its strongest stands for them.
      const mine: typeof kept = [];
      for (const x of kept.filter((x) => x.spot === s.name).sort((x, y) => y.score - x.score)) if (mine.length < o.worst && !mine.some((y) => same(x.box, y.box))) mine.push(x);
      kept = [...kept.filter((x) => x.spot !== s.name), ...mine];
      before = now;
    }
    // Names tell how far off each of them is.
    const names = async (right: number) => {
      await page.steps.pose(poseOf(s.x - dz * right, s.y, s.z + dx * right, s.yaw, s.pitch));
      await page.steps.deliver(() => page.chrome.evaluate(`void ${page.call(`{ ${bare}names: true, ${eye(s.steps / 2)} }`)}`));
      await page.steps.step(1000 / 60, false);
      return page.steps.step(1000 / 60, true);
    };
    const apart = s.y > 200 ? 10 : s.y > 30 ? 3 : 1, here = await names(0), side = await names(apart);
    for (const x of kept) if (x.spot === s.name) x.metres = distance(here, side, x.box, apart);
    const c = counted(streams), of = (n: string) => streams.map((x) => x[n]).filter((x) => typeof x === "number") as number[];
    report.spots.push({ name: s.name, swaps: found, full: c.full, leftOut: c.leftOut, detail: Math.min(...of("detail")), copies: Math.min(...of("copy_detail")), late });
    const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "30", "-i", join(film, "%04d.png"), "-threads", "2", "-vf", "pad=ceil(iw/2)*2:ceil(ih/2)*2", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", join(o.folder, `${s.name.replaceAll(/[^a-z0-9]+/gi, "-")}.mp4`)], { encoding: "utf8" });
    if (r.status) o.steps.say(`no movie: ${r.stderr.slice(0, 200)}`);
    rmSync(film, { recursive: true, force: true });
    o.steps.say(`${s.name}: ${found} changes, lists full in ${c.full} pictures`);
  }
  kept.sort((x, y) => y.score - x.score);
  const lines = ["# What changes when only detail moves", "", `\`${page.url}\`, build ${page.build}, ${page.size}. The camera stands still in each view.${o.mode ? ` testMode: ${o.mode}.` : ""}${o.leaves ? "" : " Changes that are mostly green are left out."} Strength is the mean change of the worst patch of 16 x 16 pixels, 0 to 255.`, "",
    ...report.spots.flatMap((s) => s.late.map((x) => `- **Late** in ${s.name}: box ${x.box.join(",")}, strength ${x.strength.toFixed(0)}, by picture ${x.step} after the page said it was settled, with nothing moving.`)), ""];
  for (const [i, { a, b, camera, ...x }] of kept.entries()) {
    const file = `swap-${String(i + 1).padStart(2, "0")}.png`;
    writeFileSync(join(o.folder, file), encodePng(closeUp(a, b, x.box)));
    x.picture = file;
    lines.push(`## ${i + 1}. ${x.spot}`, "", `${x.metres === null ? "distance not known" : `about ${x.metres.toFixed(0)} m away`}, box ${x.box.join(",")}, ${x.patches} patches, strength ${x.strength.toFixed(0)}, detail picked ${x.from.toFixed(1)} m ahead of the camera; camera \`${JSON.stringify(camera.map((v) => +v.toFixed(3)))}\``, "", `![](${file})`, "");
    const own = report.swaps.find((y) => y.spot === x.spot && y.step === x.step && y.box.join() === x.box.join());
    if (own) { own.metres = x.metres; own.picture = file; }
  }
  writeFileSync(join(o.folder, "swaps.md"), lines.join("\n"));
  writeFileSync(join(o.folder, "swaps.json"), JSON.stringify(report));
  return report;
}

/** In 81-four: each kind from the road, from 60 m and from 400 m. */
export function spots(): Spot[] {
  const kinds: [string, number, number][] = [["village", 0, 0], ["glowfen", -1, 0], ["brasscap", 0, 1], ["nalati", -1, 1]], out: Spot[] = [];
  for (const [name, cx, cz] of kinds) {
    const x = cx * CELL, z = cz * CELL, yaw = -2.35;       // from the north-west corner towards the middle: to +x and +z
    out.push({ name: `${name} from the road`, x: x - 281, y: 2, z: z - 150, yaw: -1.9, pitch: 0.02, sweep: 30, steps: 60 });
    // Nalati's mountain stands in that corner, and at 60 m the camera would be inside it: there from the opposite one.
    const far = name === "nalati" ? -1 : 1;
    out.push({ name: `${name} from 60 m`, x: x - 200 * far, y: 60, z: z - 200 * far, yaw: far < 0 ? yaw + Math.PI : yaw, pitch: -0.25, sweep: 60, steps: 60 });
    out.push({ name: `${name} from 400 m`, x: x - 450, y: 400, z: z - 450, yaw, pitch: -0.5, sweep: 150, steps: 75 });
  }
  return out;
}
