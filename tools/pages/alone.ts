// Does every zone open alone (?zone=...) as well as in the whole world, and stay without an error wherever one stands?
//
//   node tools/pages/alone.ts <built page> <shard files> [zone ...] [--at-once 1] [--pictures <folder>]
//
// The real engine in Chrome without a window, on the real graphics card, when nobody else has it. In each zone the
// camera is set to five places: over the zone, both sides of its north gate, its middle, and inside the gate across.
// The jumps are long on purpose, since the page's workers tell each other where the camera is and how fast it flies.
// At the end of each zone the engine has to run, and the page and all its workers have to have said no error.
// Opening a zone alone takes the longest, since its whole file is read, so on a quiet Mac a few browsers may do that side by side.
// Release 37 fails it: alone, the camera's message was read as a question for pages, and Glowfen stopped at its gate.
//
// A zone's plainer file for phones, `lean_<zone>.wshard`, is no zone of its own. The page opens its zone as on a phone, alone and in the world, and must
// ask for that file, with its own tables, and never for the whole one.
//
// The place on the card is the one of the repo in REPO, or of the one that this file lies in.
// The page is a built one or what `prepare.ts` leaves in <out>/site. Ends with 0 if all is well.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadavg } from 'node:os';
import { zstdDecompressSync } from 'node:zlib';
import { Chrome, sleep } from '../flight/src/chrome.ts';
import { takeTurn } from '../flight/src/steps.ts';
import { AS_PHONE, askedWrongly, visited } from './lean.ts';
import { lying } from './names.ts';
import { plain } from './plain.ts';

const words = process.argv.slice(2);
const option = (name: string) => { const at = words.indexOf(name); return at < 0 ? '' : words.splice(at, 2)[1] ?? ''; };
const pictures = option('--pictures'), atOnce = Math.max(1, Number(option('--at-once')) || 1);
const [page, data, ...only] = words;
if (!page || !data) throw new Error('Usage: alone.ts <built page> <shard files> [zone ...] [--at-once 1] [--pictures <folder>]');
if (pictures) mkdirSync(pictures, { recursive: true });

const CELL = 562.5, EDGE = CELL / 2;
/** x, y, z in the zone's own metres, and where one looks: x, y, z. */
const PLACES: [string, number[], number[]][] = [
  ['over it', [130, 65, 130], [0, 0, 0]],
  ['outside its north gate', [6, 22, -EDGE - 16], [0, 4, -90]],
  ['inside its south gate', [6, 22, EDGE - 40], [0, 4, 90]],
  ['inside its north gate', [6, 22, -EDGE + 49], [0, 4, -90]],
  ['its middle', [55, 14, -45], [0, 4, 10]],
];
const STAY = 700; // milliseconds: the camera's message goes out every 500
/** As `engine2.pose` takes it, for a zone in the cell `x`, `z`. */
const pose = ([x, z]: number[], [, from, to]: (typeof PLACES)[number]) => {
  const d = from.map((v, i) => to[i]! - v), out = Math.round(from[2]! / CELL);
  return [0, x, z! + out, from[0], from[1], from[2]! - out * CELL, Math.atan2(-d[0]!, -d[2]!), Math.atan2(d[1]!, Math.hypot(d[0]!, d[2]!))];
};

/** The world's zones by name, and the cell nearest its middle where each one stands. */
function cells(sent: Buffer): Map<string, number[]> {
  // As it goes online the world file is packed; its first four bytes say so.
  const file = sent.readUInt32LE(0) === 0xfd2fb528 ? zstdDecompressSync(sent) : sent;
  const table = (name: string) => {
    for (let i = 128; i < file.readUInt32LE(12); i += 32) if (file.toString('latin1', i, i + 4) === name) return [4, 8, 12].map((k) => file.readUInt32LE(i + k));
    throw new Error(`the world file has no ${name}`);
  };
  const [stride, from, rows] = table('SHRD') as [number, number, number], [step, first, count] = table('CELL') as [number, number, number];
  const names = [...Array(rows)].map((_, i) => file.toString('utf8', from + i * stride + 40, from + i * stride + 80).replace(/\0.*$/s, ''));
  const side = Math.round(Math.sqrt(count)), half = (side - 1) / 2, found = new Map<string, number[]>(), far = ([x, z]: number[]) => Math.hypot(x!, z!);
  for (let i = 0; i < count; i++) {
    const name = names[file.readUInt32LE(first + i * step)], cell = [(i % side) - half, Math.floor(i / side) - half];
    if (name && !(far(found.get(name) ?? [1e9, 0]) <= far(cell))) found.set(name, cell);
  }
  return found;
}

const site = await plain(page, data), base = site.url;

const world = lying(data, 'world.wsworld'), places = existsSync(world) ? cells(readFileSync(world)) : null;
const zones = visited(readdirSync(data), only);
if (!zones.length) throw new Error(`${data} has none of these zones`);

for (let said = ''; ;) {
  const before = takeTurn(join(process.env.REPO ?? join(import.meta.dirname, '../..'), 'out/flight/running'), undefined, 'picture');
  if (!before) break;
  if (before.other !== said) console.log(`waiting for the graphics card: ${(said = before.other).slice(0, 100)}`);
  await sleep(1000);
}

const began = Date.now(), seconds = (since: number) => ((Date.now() - since) / 1000).toFixed(1);
let bad = 0;
function tell(what: string, wrong: string[], since: number) {
  if (wrong.length) bad++;
  const more = wrong.length > 6 ? `\n      and ${wrong.length - 6} more` : '';
  console.log(`${wrong.length ? 'WRONG' : 'good '} ${what}, ${seconds(since)} s${wrong.slice(0, 6).map((w) => `\n      ${w}`).join('')}${more}`);
}

/** All that was said since the last time and is an error. A file that one can do without may be missing. */
function errors(chrome: Chrome): string[] {
  const said = chrome.console.splice(0).filter((l) => l.level !== 'warning' && !/Failed to load resource/.test(l.text));
  return [...new Set(said.map((l) => l.text.split('\n').slice(0, 2).join(' ').slice(0, 300)))];
}
async function open(chrome: Chrome, options: string): Promise<string[]> {
  errors(chrome);
  await chrome.goto(`${base}?menu=0&ms=0&${options}`);
  const state = await chrome.waitFor<string>(`["running", "error"].find((s) => s === window.engine2?.state())`, 90_000);
  return state === 'running' ? [] : [state ? 'it stopped at the start' : 'it did not open in 90 s', ...errors(chrome)];
}
async function visit(chrome: Chrome, name: string, cell: number[]): Promise<string[]> {
  const wrong: string[] = [];
  for (const [i, place] of PLACES.entries()) {
    await chrome.evaluate(`void engine2.pose(${JSON.stringify(pose(cell, place))})`);
    await sleep(STAY);
    if (pictures) writeFileSync(join(pictures, `${name}-${i}.png`), await chrome.screenshot());
    wrong.push(...errors(chrome).map((e) => `${place[0]}: ${e}`));
    const state = await chrome.evaluate<string>('engine2.state()');
    if (state !== 'running') { wrong.push(`${place[0]}: the engine's state is "${state}"`); break; }
  }
  const r = await chrome.evaluate<{ gpu: number; lost: number; numbers: number }>('(({ gpu_errors, device_losses, stream }) => ({ gpu: gpu_errors, lost: device_losses, numbers: stream.numbers_lost }))(engine2.results(true))');
  if (r.gpu || r.lost) wrong.push(`${r.gpu} errors of the graphics card, lost ${r.lost} times`);
  // A smaller picture stands in for the missing tile, and in one of numbers that is a wrong number. Nothing else says so.
  if (r.numbers !== 0) wrong.push(`${r.numbers} tiles of exact pictures found no place on the card`);
  return chrome.crashed ? [...wrong, chrome.crashed] : wrong;
}

/** What was asked for from here on, if browsers come one after another. Side by side nobody knows who asked. */
const asks = () => { const from = site.asked.length; return (zone: string) => (atOnce > 1 ? [] : askedWrongly(site.asked.slice(from), zone)); };
const jobs = zones.map(({ zone, name, phone, query }) => async (chrome: Chrome) => {
  const since = Date.now(), asked = asks(), wrong = await open(chrome, `zone=${zone}${query}`), opened = seconds(since);
  const seen = wrong.length ? wrong : await visit(chrome, `${name}-alone`, [0, 0]);
  tell(`${zone}, alone${phone ? ', as on a phone' : ''}, open after ${opened} s`, [...seen, ...(phone ? asked(zone) : [])], since);
});
// The world takes the longest of all, so it goes first.
if (places) for (const phone of zones.some((z) => z.phone) ? [true, false] : [false]) jobs.unshift(async (chrome) => {
  const since = Date.now(), as = phone ? ', as on a phone' : '', asked = asks(), wrong = await open(chrome, `world=world${phone ? AS_PHONE : ''}`);
  tell(`the world opens${as}`, [...wrong, ...errors(chrome)], since);
  for (const { zone, name } of wrong.length ? [] : zones.filter((z) => z.phone === phone && places.has(z.zone))) {
    const from = Date.now(), seen = await visit(chrome, `${name}-world`, places.get(zone)!);
    tell(`${zone}, in the world${as}`, [...seen, ...(phone ? asked(zone) : [])], from);
  }
});
await Promise.all([...Array(Math.min(atOnce, jobs.length))].map(async () => {
  const chrome = await Chrome.start({ headed: false });
  try {
    await chrome.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    for (let job; (job = jobs.shift());) await job(chrome);
  } finally { await chrome.close(); }
}));
site.close();
console.log(`${bad ? `${bad} visits went wrong` : 'every zone is well, alone and in the world'}, ${seconds(began)} s, ${atOnce} at once, load ${loadavg()[0]!.toFixed(0)}`);
process.exit(bad ? 1 : 0);
