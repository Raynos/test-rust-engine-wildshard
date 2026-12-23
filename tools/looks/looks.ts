// Does a zone's own look match the painted one? See README.md.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { loadavg } from "node:os";
import { parseArgs } from "node:util";
import { Chrome, SHARP, sleep } from "../flight/src/chrome.ts";
import { ownServer } from "../flight/src/own.ts";
import { decodePng, type Picture } from "../flight/src/picture.ts";
import { takeTurn } from "../flight/src/steps.ts";
import { Sums, type Place, type World, change_over, report } from "./sums.ts";

const USAGE = "node looks.ts <page's folder> --data <folder with the zones> (--zone <name> | --world <name>) [--packs <folder>] [--most 8] [--rows 1080,1504,1964] [--detail 1] [--server <program>] [--out <folder>]";
const { values: v, positionals } = parseArgs({ allowPositionals: true, options: {
  data: { type: "string" }, zone: { type: "string" }, world: { type: "string" }, packs: { type: "string" }, server: { type: "string" }, out: { type: "string" },
  most: { type: "string", default: "8" }, rows: { type: "string", default: "1080,1504,1964" }, detail: { type: "string", default: "1" },
} });
const build = positionals[0];
if (!build || !v.data || !v.zone === !v.world) { console.error(USAGE); process.exit(2); }

/** How far the own look reaches goes with the rows of the picture: 240 m needs this many. */
const WIDTH = 3456, HEIGHT = 1964;
const ROOT = resolve(import.meta.dirname, "../.."), out = v.out ?? join(ROOT, "out/looks");
const world: World | null = v.world ? JSON.parse(readFileSync(join(v.data, `${v.world}.json`), "utf8")) : null;

/** From above the corners and sides of a cell, towards its middle. */
const AROUND = [[1, 1, 65, -0.25], [-1, 1, 30, -0.08], [-1, -1, 65, -0.25], [1, -1, 30, -0.08]]
  .map(([x, z, y, tilt]) => ({ x: x * 130, y, z: z * 130, turn: Math.atan2(x, z), tilt }))
  .concat([{ x: 0, y: 45, z: 170, turn: 0, tilt: -0.15 }, { x: 170, y: 45, z: 0, turn: Math.PI / 2, tilt: -0.15 }]);

function places(): Place[] {
  if (!world) return AROUND.map((p, k) => ({ name: `${v.zone}-${k}`, cell: [0, 0], ...p }));
  // Of each kind the cell nearest to the middle of the world.
  const { half } = world, wide = half * 2 + 1, nearest = new Map<string, [number, number]>();
  for (let r = 0; r <= half && nearest.size < world.shards.length; r++) {
    for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) {
      const kind = world.shards[world.cells[(z + half) * wide + x + half].shard].replace(".wshard", "");
      if (!nearest.has(kind)) nearest.set(kind, [x, z]);
    }
  }
  return [...nearest].flatMap(([kind, cell]) => AROUND.map((p, k) => ({ name: `${kind}-${k}`, cell, ...p })));
}

const own = await ownServer({ build, data: v.data, worlds: v.world ? [v.world] : [], server: v.server });
const running = join(ROOT, "out/flight/running");
for (let said = false, busy = takeTurn(running); busy; busy = takeTurn(running)) {
  if (!said) console.log(`waiting for the card (process ${busy.other.slice(0, 60)})`);
  said = true;
  await sleep(2000);
}
mkdirSync(out, { recursive: true });
const chrome = await Chrome.start({ headed: false, width: WIDTH / 2, height: HEIGHT / 2, flags: [SHARP, "--force-color-profile=srgb"] });
const bands = v.rows.split(",").map(Number).map((rows) => ({ title: `${rows} rows`, sums: new Sums(world, v.zone ?? null, ...change_over(rows, Number(v.detail))) }));
try {
  await chrome.exactSize(WIDTH, HEIGHT);
  // `own=1`: as far as the shapes allow, further than in the game. Without glow and soft edges a pixel is one surface.
  await chrome.goto(`${own.url}?menu=0&${v.world ? `world=${v.world}` : `zone=${v.zone}`}&own=1&live=240&ms=0&aa=1&bloom=0&w=${WIDTH}&h=${HEIGHT}`);
  const state = await chrome.waitFor<string>("['running', 'error'].find((s) => s === window.engine2?.state())", 180_000);
  if (state !== "running") throw new Error(`the page doesn't run: ${state}`);
  await chrome.evaluate("engine2.overlay(false)");
  const stream = () => chrome.evaluate<any>("engine2.results(true).stream");
  const mode = (m: object) => chrome.evaluate(`void engine2.testMode(${JSON.stringify(m)})`);
  const take = async (name: string, m: object): Promise<Picture> => {
    await mode({ still: true, ...m });
    await sleep(250);
    const png = await chrome.screenshot();
    writeFileSync(join(out, `${name}.png`), png);
    return decodePng(png);
  };
  for (const p of places()) {
    await mode({});
    await chrome.evaluate(`void engine2.pose(${JSON.stringify([0, ...p.cell, p.x, p.y, p.z, p.turn, p.tilt])})`);
    for (let calm = 0, k = 0; calm < 3 && k < 75; k++) {
      await sleep(400);
      const { brain } = await stream();
      calm = brain.queued + brain.in_flight + brain.easing < 5 ? calm + 1 : 0;
    }
    const near = await take(`${p.name}-own`, { live: 240 });
    const painted = await take(`${p.name}-painted`, { live: 1 });
    const names = await take(`${p.name}-names`, { live: 240, surfaces: true });
    const behind = await take(`${p.name}-behind`, { live: 1, surfaces: true });
    const { detail, copy_detail } = await stream();
    for (const { sums } of bands) sums.add(p, near, painted, names, behind, Math.min(1, detail, copy_detail));
  }
} finally { await chrome.close(); own.close(); }
const packs = v.packs ?? join(ROOT, "out");
const { text, over } = report(bands, Number(v.most), (zone) => [`${zone}.travel.wspack`, `${zone}.wspack`].map((f) => join(packs, f)).find((f) => existsSync(f)) ?? null);
writeFileSync(join(out, "looks.txt"), text);
console.log(`${text}\npictures in ${out}; load ${loadavg()[0].toFixed(0)}`);
process.exitCode = over ? 1 : 0;
