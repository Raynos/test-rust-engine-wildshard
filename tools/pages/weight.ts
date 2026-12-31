// What do the new page and the one online now weigh in memory? It only weighs: `worse.ts` says what is too much.
//
//   node tools/pages/weight.ts <new page> <page online now> <shard files> [<shard files of the page online>] [--place=<place>] [--out=<file>]
//
// Both open in turns, old new new old old new, each in a Chrome of its own without a window, on the real graphics card, when nobody
// else has it. All do the same: open the world, stay at the place with the picture's scale held, and are weighed 20 s after
// all is here. The place is `<zone>-<view>` as in tools/world/src/stands.ts, or `start`, where the world begins.
//
// The whole of it can't be judged, since what the card keeps of the triangles' corners swings by hundreds of MB from one run of
// a page to the next. So that lot is told by its size and only shown, and judged by what makes it: the bytes that a corner hands
// on, times the triangles. All else stands still, and is weighed. docs/memory.md has the numbers.
//
// Each page needs a world whose `world.kinds` it takes, the zones which that world was made with, and their tables. It opens others later or never,
// and is lighter than it is:
// then nothing is weighed. If the folder of the new page has none for the one online, give that one a folder of its own.
//
// It keeps to the ten lines of ../still/rules.ts, or weighs nothing (exit 4). MEASURE has to say which builds and worlds these are, and whether it is quiet:
//   MEASURE='build.new=61:1a2b3c4d; world.new=..; build.old=..; world.old=..; quiet=no', from `node tools/still/rules.ts sums <page> <shard files>`.
// The raw numbers of each run lie in a folder of their own, in --raw=<folder> or out/weight of the repo.
//
// macOS only: it reads `footprint`. The place on the card is the one of the repo in REPO, or of the one that this file lies in.
// Ends with 0 if all six weighings are good. With --out the single runs of both pages lie in that file.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { Chrome, SHARP, sleep } from '../flight/src/chrome.ts';
import { takeTurn } from '../flight/src/steps.ts';
import { poseOf } from '../world/src/stands.ts';
import { misfits, strangeKinds, withoutTables } from './fits.ts';
import { lying, madeOf } from './names.ts';
import { plain } from './plain.ts';
import { atRest, type Stream } from '../still/rest.ts';
import { asked, begin, built, fresh, type Measured } from '../still/rules.ts';

/** The graphics memory without corners, the page's own process, and the corners as they are reckoned, all in MB. */
export type Weight = { card: number; page: number; handed: number };

const PAGE = 16384, CORNERS = 32, PICTURE = /^IOSurface/;
/** The graphics process by `footprint -v`, in MB: corners lie in pieces of 0.5 MiB, and Chrome has now one finished picture more, now one less. */
export function lots(text: string): { card: number; corners: number; pictures: number } {
  const lot = { card: 0, corners: 0, pictures: 0 };
  for (const [, pages, dirty, kind] of text.matchAll(/^\s*\S+\s+-\s+\S+ \[\w+\]\s+(\d+)\s+(\d+)\s+\d+\s+\d+\s+(.*)$/gm))
    lot[PICTURE.test(kind!) ? 'pictures' : +pages! === CORNERS && kind!.trim() === 'Owned physical footprint (unmapped)' ? 'corners' : 'card'] += (+dirty! * PAGE) / 1e6;
  return lot;
}
export const ledger = (text: string) => Number(/phys_footprint: (\d+)/.exec(text)?.[1] ?? 0) / 1e6;

/** The bytes that the world's shader hands on for each corner, with its place. 0: this isn't the world's. */
export function handedOn(code: string): number {
  const name = /@vertex\s+fn vs\(@builtin\(vertex_index\) index: u32\) -> (\w+)/.exec(code)?.[1];
  const body = name && new RegExp(`struct ${name} \\{([^}]*)\\}`).exec(code.replace(/\/\/.*$/gm, ''))?.[1];
  if (!body) return 0;
  const halves = /alias Half4 = vec4<f16>/.test(code);
  const size = (type: string): number => type === 'Half4' ? (halves ? 8 : 16) : (/^vec(\d)/.test(type) ? +type[3]! : 1) * (/^(vec\dh|f16|vec\d<f16>)$/.test(type) ? 2 : 4);
  return [...body.matchAll(/\w+\s*:\s*([\w<>]+)\s*(?:,|$)/g)].reduce((sum, [, type]) => sum + size(type!), 0);
}

const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
const footprint = (pid: number) => new Promise<string>((go) => execFile('footprint', ['-v', '-f', 'bytes', '-p', String(pid)], { encoding: 'utf8', timeout: 30_000, maxBuffer: 1 << 28 }, (_, out) => go(out ?? '')));
const HOOKED = "weight.ts's own round createShaderModule, tried 40 times in the worker's first second";
/** Keeps the code of the world's shaders, in the worker that makes them. */
const HOOK = `(() => { const D = self.GPUDevice?.prototype; if (!D || self.__codes) return; const codes = self.__codes = new Set(), make = D.createShaderModule;
  D.createShaderModule = function (d) { if (/@vertex\\s+fn vs\\(@builtin\\(vertex_index\\) index: u32\\)/.test(d.code)) codes.add(d.code.replace(/\\/\\/.*$/gm, '').match(/alias Half4[^;]*|struct \\w+ \\{[^}]*\\}|@vertex\\s+fn vs\\([^{]*/g).join('\\n')); return make.call(this, d); }; })()`;

async function weigh(url: string, pose: number[] | null, m: Measured, what: string): Promise<{ weight: Weight; corners: number; pictures: number; bytes: number; triangles: number }> {
  const chrome = await Chrome.start({ headed: false, width: 1728, height: 1117, flags: [SHARP] });
  try {
    await chrome.exactSize(3456, 2234);
    m.put(HOOKED);
    const { cdp } = chrome, workers: string[] = [];
    const run = async (id: string, expression: string) => (await cdp.send('Runtime.evaluate', { expression, returnByValue: true }, id, 20_000)).result?.value;
    const watch = { autoAttach: true, waitForDebuggerOnStart: true, flatten: true };
    cdp.on('Target.attachedToTarget', (p) => {
      if (!/worker/.test(p.targetInfo.type)) return;
      workers.push(p.sessionId);
      // WebGPU may only be there once the worker runs, so the hook goes in again right after.
      void (async () => {
        await cdp.send('Target.setAutoAttach', watch, p.sessionId).catch(() => {});
        await run(p.sessionId, HOOK).catch(() => {});
        await cdp.send('Runtime.runIfWaitingForDebugger', {}, p.sessionId).catch(() => {});
        for (let i = 0; i < 40; i++) { await run(p.sessionId, HOOK).catch(() => {}); await sleep(25); }
      })();
    });
    await chrome.send('Target.setAutoAttach', watch);
    const settled = () => chrome.evaluate<Stream & { picture: number }>('(({ detail, brain, picture }) => ({ detail, brain, picture }))(engine2.results(true).stream)').then((s) => { m.drawn(s.picture); return s; });
    const { rest, rests, detail } = await m.moves(async () => {
    await chrome.goto(`${url}?menu=0&ms=0&world=world`);
    if (await chrome.waitFor(`["running", "error"].find((s) => s === window.engine2?.state())`, 90_000) !== 'running') throw new Error('the page does not run after 90 s');
    if (!await chrome.waitFor('!window.loadingScreen || !!window.loadingScreen.progress().ready', 120_000)) throw new Error('not all is here after 120 s');
    // Somewhere else than where the world begins, such as in a wood.
    if (pose) await chrome.evaluate(`void engine2.pose(${JSON.stringify(pose)})`);
    m.placed(true);
    // The page's own memory takes its time as well: 20 s at least.
    return { rest: Date.now(), ...await atRest(settled) };
    });
    if (!rests) throw new Error(`it doesn't come to rest: detail ${detail}`);
    while (Date.now() - rest < 20_000) { await settled(); await sleep(500); }
    await chrome.evaluate('void engine2.reset()');           // the triangles are counted from here on
    const all = await chrome.processes(), card = all.find((p) => p.type === 'GPU')!.id, pages = all.filter((p) => p.type === 'renderer').map((p) => p.id);
    const seen: (ReturnType<typeof lots> & { page: number })[] = [];
    m.first(what);
    await m.lists(async () => { for (let i = 0; i < 5; i++) {
      seen.push({ ...lots(await footprint(card)), page: (await Promise.all(pages.map(footprint))).reduce((sum, t) => sum + ledger(t), 0) });
      await sleep(500);
    } });
    const codes: string[] = (await Promise.all(workers.map((w) => run(w, '[...(self.__codes ?? [])]').catch(() => null)))).flatMap((c) => c ?? []);
    const bytes = Math.max(0, ...codes.map(handedOn)), r = await chrome.evaluate<{ triangles: number; bad: number }>('(({ frames, gpu_errors, device_losses }) => ({ triangles: frames.triangles.p50, bad: gpu_errors + device_losses }))(engine2.results(true))');
    const of = (k: 'card' | 'page' | 'corners' | 'pictures') => middle(seen.map((s) => s[k]));
    if (!of('card') || !of('page') || !bytes || !r.triangles || r.bad) throw new Error(`not weighed: card ${of('card')}, page ${of('page')}, ${bytes} bytes a corner, ${r.triangles} triangles, ${r.bad} errors of the card`);
    return { weight: { card: of('card'), page: of('page'), handed: (bytes * 3 * r.triangles) / 1e6 }, corners: of('corners'), pictures: of('pictures'), bytes, triangles: r.triangles };
  } finally { await chrome.close(); }
}

if (import.meta.main) {
  const words = process.argv.slice(2), of = (name: string) => words.find((w) => w.startsWith(`--${name}=`))?.slice(name.length + 3), [now, old, data, before = data] = words.filter((w) => !w.startsWith('--'));
  if (!now || !old || !data) throw new Error('Usage: weight.ts <new page> <page online now> <shard files> [<shard files of the page online>] [--place=<place>] [--out=<file>]');
  // Each page's own world says where the zone stands.
  const place = of('place') ?? 'start', poseIn = (files: string) => (place === 'start' ? null : poseOf(place, readFileSync(lying(files, 'world.wsworld')))), poses = { new: poseIn(data), old: poseIn(before) };
  const sides = { new: [now, data], old: [old, before] } as const, strange = [...new Set(Object.values(sides).flatMap(([page, files]) => [strangeKinds(page, files), ...misfits(files, madeOf(page) || undefined), ...withoutTables(page, files)]))].filter(Boolean);
  if (strange.length) { console.log(`NOT WEIGHED: ${strange.join('\n')}`); process.exit(2); }
  const given = asked(), order = ['old', 'new', 'new', 'old', 'old', 'new'] as const, out = of('out'), root = process.env.REPO ?? join(import.meta.dirname, '../..');
  if (out && existsSync(out) && statSync(out).size) { console.log(`NO NUMBER: ${out} is there already`); process.exit(4); }
  const m = begin({ tool: `weight at ${place}`, builds: [built('old', old, before, given), built('new', now, data, given)], scripts: [HOOKED], switches: '?menu=0&ms=0&world=world: the scale of the picture is held', window: '3456x2234', way: 'hard jump',
    parts: order.map((n, i) => `${i + 1} ${n}`), order: given.order.length ? given.order : [...order], quiet: given.quiet, clock: 'no ms', raw: join(fresh(of('raw') ?? join(root, 'out/weight'), `${place}-`), 'weight.json') });
  for (let said = ''; ;) {
    const first = takeTurn(join(root, 'out/flight/running'), undefined, 'timing');
    if (!first) break;
    if (first.other !== said) console.log(`waiting for the graphics card: ${(said = first.other).slice(0, 100)}`);
    await sleep(1000);
  }
  m.atTheCard();
  const runs = { old: [] as Weight[], new: [] as Weight[] };
  for (const [i, which] of order.entries()) {
    m.turn(which);
    const site = await plain(...sides[which]);
    try {
      const w = await weigh(site.url, poses[which], m, `${i + 1} ${which}`), mb = (n: number) => `${n.toFixed(0)} MB`;
      runs[which].push(w.weight);
      m.ran(`${i + 1} ${which}`);
      m.say(`${which}: graphics without corners ${mb(w.weight.card)}, page ${mb(w.weight.page)}, corners reckoned ${mb(w.weight.handed)} (${w.bytes} bytes, ${(w.triangles / 1e6).toFixed(2)} M triangles); not judged: corners ${mb(w.corners)}, finished pictures ${mb(w.pictures)}; load ${loadavg()[0]!.toFixed(0)}`);
    } catch (e) { m.broke(e); break; } finally { site.close(); }
  }
  m.end(runs);
  if (out) writeFileSync(out, JSON.stringify({ place, ...runs }));
}
