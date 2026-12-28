// Is the new page heavier in memory than the one online now?
//
//   node tools/pages/weight.ts <new page> <page online now> <shard files> [<shard files of the page online>] [--heavier '<MB> <why, in words>']
//
// Both open in turns, old new new old, each in a Chrome of its own without a window, on the real graphics card, when nobody
// else has it. All do the same: open the world, stay where it begins with the picture's scale held, and are weighed 20 s after
// all is here.
//
// The whole of it can't be judged, since what the card keeps of the triangles' corners swings by hundreds of MB from one run of
// a page to the next. So that lot is told by its size and only shown, and judged by what makes it: the bytes that a corner hands
// on, times the triangles. All else stands still, and is weighed. docs/memory.md has the numbers.
//
// Each page needs a world whose `world.kinds` it takes, the zones which that world was made with, and their tables. It opens others later or never,
// and is lighter than it is:
// then nothing is weighed. If the folder of the new page has none for the one online, give that one a folder of its own.
//
// POSE='[0,0,-1,150,50,150,0.785,-0.15]' weighs both at that pose instead of where the world begins; that one is Pine Hollow's wood.
//
// macOS only: it reads `footprint`. The place on the card is the one of the repo in REPO, or of the one that this file lies in.
// Ends with 0 if the new page isn't heavier, or by no more than --heavier allows. That says how much and why, and both are printed.
import { execFile } from 'node:child_process';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { Chrome, SHARP, sleep } from '../flight/src/chrome.ts';
import { takeTurn } from '../flight/src/steps.ts';
import { misfits, strangeKinds, withoutTables } from './fits.ts';
import { madeOf } from './names.ts';
import { plain } from './plain.ts';

/** What is judged, how much more of it is too much, and in what. */
export const PARTS = {
  card: { name: 'graphics memory without corners', most: 40, unit: 'MB' },
  page: { name: 'the page itself', most: 70, unit: 'MB' },
  handed: { name: 'corners, reckoned', most: 60, unit: 'MB' },
} as const;
export type Weight = Record<keyof typeof PARTS, number>;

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

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
/** What is heavier than it may be, and by how many MB. */
export function heavier(old: Weight[], now: Weight[]): { by: number; words: string }[] {
  return (Object.keys(PARTS) as (keyof Weight)[]).flatMap((k) => {
    const [was, is] = [old, now].map((runs) => mean(runs.map((r) => r[k]))) as [number, number], { name, most, unit } = PARTS[k];
    return is - was > most ? [{ by: is - was, words: `${name}: ${is.toFixed(0)} ${unit} and not ${was.toFixed(0)}, ${(is - was).toFixed(0)} more; ${most} may be chance` }] : [];
  });
}

/** `150 a second sun picture for the harbour`: so many MB more are meant, and why. */
export function meant(said: string): { most: number; why: string } {
  const [, most, why] = /^(\d+)\s+(.*)$/s.exec(said.trim()) ?? [];
  if (!Number(most) || why!.split(/\s+/).filter((w) => /\p{L}{2}/u.test(w)).length < 3) throw new Error(`--heavier wants the megabytes and then the reason in words, not "${said}"`);
  return { most: Number(most), why: why! };
}

const middle = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1]!;
const footprint = (pid: number) => new Promise<string>((go) => execFile('footprint', ['-v', '-f', 'bytes', '-p', String(pid)], { encoding: 'utf8', timeout: 30_000, maxBuffer: 1 << 28 }, (_, out) => go(out ?? '')));
/** Keeps the code of the world's shaders, in the worker that makes them. */
const HOOK = `(() => { const D = self.GPUDevice?.prototype; if (!D || self.__codes) return; const codes = self.__codes = new Set(), make = D.createShaderModule;
  D.createShaderModule = function (d) { if (/@vertex\\s+fn vs\\(@builtin\\(vertex_index\\) index: u32\\)/.test(d.code)) codes.add(d.code.replace(/\\/\\/.*$/gm, '').match(/alias Half4[^;]*|struct \\w+ \\{[^}]*\\}|@vertex\\s+fn vs\\([^{]*/g).join('\\n')); return make.call(this, d); }; })()`;

async function weigh(url: string): Promise<{ weight: Weight; corners: number; pictures: number; bytes: number; triangles: number }> {
  const chrome = await Chrome.start({ headed: false, width: 1728, height: 1117, flags: [SHARP] });
  try {
    await chrome.exactSize(3456, 2234);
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
    await chrome.goto(`${url}?menu=0&ms=0&world=world`);
    if (await chrome.waitFor(`["running", "error"].find((s) => s === window.engine2?.state())`, 90_000) !== 'running') throw new Error('the page does not run after 90 s');
    if (!await chrome.waitFor('!window.loadingScreen || !!window.loadingScreen.progress().ready', 120_000)) throw new Error('not all is here after 120 s');
    // Somewhere else than where the world begins, such as in a wood.
    if (process.env.POSE) await chrome.evaluate(`void engine2.pose(${process.env.POSE})`);
    await sleep(20_000);
    const all = await chrome.processes(), card = all.find((p) => p.type === 'GPU')!.id, pages = all.filter((p) => p.type === 'renderer').map((p) => p.id);
    const seen: (ReturnType<typeof lots> & { page: number })[] = [];
    for (let i = 0; i < 5; i++) {
      seen.push({ ...lots(await footprint(card)), page: (await Promise.all(pages.map(footprint))).reduce((sum, t) => sum + ledger(t), 0) });
      await sleep(500);
    }
    const codes: string[] = (await Promise.all(workers.map((w) => run(w, '[...(self.__codes ?? [])]').catch(() => null)))).flatMap((c) => c ?? []);
    const bytes = Math.max(0, ...codes.map(handedOn)), r = await chrome.evaluate<{ triangles: number; bad: number }>('(({ frames, gpu_errors, device_losses }) => ({ triangles: frames.triangles.p50, bad: gpu_errors + device_losses }))(engine2.results(true))');
    const of = (k: 'card' | 'page' | 'corners' | 'pictures') => middle(seen.map((s) => s[k]));
    if (!of('card') || !of('page') || !bytes || !r.triangles || r.bad) throw new Error(`not weighed: card ${of('card')}, page ${of('page')}, ${bytes} bytes a corner, ${r.triangles} triangles, ${r.bad} errors of the card`);
    return { weight: { card: of('card'), page: of('page'), handed: (bytes * 3 * r.triangles) / 1e6 }, corners: of('corners'), pictures: of('pictures'), bytes, triangles: r.triangles };
  } finally { await chrome.close(); }
}

if (import.meta.main) {
  const words = process.argv.slice(2), at = words.indexOf('--heavier'), may = at < 0 ? null : meant(words.splice(at, 2)[1] ?? ''), [now, old, data, before = data] = words;
  if (!now || !old || !data) throw new Error("Usage: weight.ts <new page> <page online now> <shard files> [<shard files of the page online>] [--heavier '<MB> <why>']");
  const sides = { new: [now, data], old: [old, before] } as const, strange = [...new Set(Object.values(sides).flatMap(([page, files]) => [strangeKinds(page, files), ...misfits(files, madeOf(page) || undefined), ...withoutTables(page, files)]))].filter(Boolean);
  if (strange.length) { console.log(`NOT WEIGHED: ${strange.join('\n')}`); process.exit(2); }
  for (let said = ''; ;) {
    const first = takeTurn(join(process.env.REPO ?? join(import.meta.dirname, '../..'), 'out/flight/running'), undefined, 'timing');
    if (!first) break;
    if (first.other !== said) console.log(`waiting for the graphics card: ${(said = first.other).slice(0, 100)}`);
    await sleep(1000);
  }
  const runs = { old: [] as Weight[], new: [] as Weight[] };
  for (const which of ['old', 'new', 'new', 'old'] as const) {
    const site = await plain(...sides[which]);
    try {
      const w = await weigh(site.url), mb = (n: number) => `${n.toFixed(0)} MB`;
      runs[which].push(w.weight);
      console.log(`${which}: graphics without corners ${mb(w.weight.card)}, page ${mb(w.weight.page)}, corners reckoned ${mb(w.weight.handed)} (${w.bytes} bytes, ${(w.triangles / 1e6).toFixed(2)} M triangles); not judged: corners ${mb(w.corners)}, finished pictures ${mb(w.pictures)}; load ${loadavg()[0]!.toFixed(0)}`);
    } finally { site.close(); }
  }
  const wrong = heavier(runs.old, runs.new);
  const by = wrong.reduce((sum, w) => sum + w.by, 0);
  console.log(wrong.length ? wrong.map((w) => `HEAVIER ${w.words}`).join('\n') : 'the new page is not heavier than the one online');
  if (may) console.log(`ON PURPOSE: up to ${may.most} MB more are allowed. Why: ${may.why}. It is ${by.toFixed(0)} MB more${by > may.most ? ', and that is too much' : ''}.`);
  process.exit(by > (may?.most ?? 0) ? 1 : 0);
}
