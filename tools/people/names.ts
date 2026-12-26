// The name over somebody's head, between two real tabs: there at 5 m and whole at 40 m, gone at 46 m and behind a wall, and there again when they
// step out. `two-tabs.ts` calls this with its two tabs (ONLY=names).
//
// The page doesn't tell of names, so this looks at the picture. Whoever is looked at is called by one name and then by another, twice each: what is
// different in both pictures of the one from both of the other, in the box where the name belongs, is the name. Where no name shows, nothing
// is. That also says that it is the name they chose, and nobody else's.
//
// Break check, one fault each: `same` (they keep one name, so nothing may be found), `nowall` (they stand beside the wall when they should be behind
// it) and `near` (at 40 m when they should be at 46). Each has to end in WRONG.
//
// The places were found by `crates/physics/examples/sights.rs` in release 40's files; all are the eyes of whoever stands there.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

type V = [number, number, number];
/** What this needs of a tab. */
interface Tab {
  name: string; size: { width: number; height: number };
  send(method: string, params?: object): Promise<any>;
  ev(js: string): Promise<any>;
  pose(cell: number[], at: V, yaw: number, pitch?: number, wait?: number): Promise<void>;
  lands(step?: number): Promise<void>;
  now(): Promise<{ at: V; cell: [number, number]; way: number; others: number }>;
  shot(zone: string, text: string): Promise<string>;
}
/** Of each up to four, the next one if somebody can't stand at the first. Glowfen has no wall of that size. */
export interface Sights { open: V[][]; wall: V[][] }

export const SIGHTS: Record<string, Sights> = JSON.parse(readFileSync(new URL('./names.places.json', import.meta.url), 'utf8'));
const EYES = 1.7, OVER = 2.05, NAMES = ['Marigold Vex', 'Tobit Quill'] as const;
/** Pixels round where the name's lower edge is: to each side, over it and under it. */
const BOX = { side: 150, over: 42, under: 6 };
/** So much lighter or darker counts, and from so many pixels on it is a name: at 40 m one has some 500, and a windmill turning behind made 105. */
const STEP = 40, SEEN = 250, NOTHING = 12;
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const picture = async (t: Tab, keep = ''): Promise<Uint8Array> => {
  const png = Buffer.from((await t.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'), w = 2 * BOX.side, h = BOX.over + BOX.under;
  const crop = `${w}x${h}+${t.size.width / 2 - BOX.side}+${t.size.height / 2 - BOX.over}`;
  if (keep) { writeFileSync(`${keep}.png`, png); spawnSync('magick', [`${keep}.png`, '-crop', crop, '+repage', '-filter', 'point', '-resize', '400%', `${keep}-name.png`]); }
  const r = spawnSync('magick', ['png:-', '-crop', crop, '+repage', '-colorspace', 'Gray', '-depth', '8', 'gray:-'], { input: png, maxBuffer: 1 << 26 });
  if (r.stdout.length !== w * h) throw new Error(`${r.stdout.length} pixels instead of ${w * h}: ${r.stderr}`);
  return r.stdout;
};

/** How many pixels are the name's, how high it is, and how many differ between two pictures of the same. */
export function reads(one: Uint8Array[], other: Uint8Array[]): { pixels: number; high: number; noise: number } {
  const w = 2 * BOX.side; let pixels = 0, noise = 0, top = Infinity, low = -1;
  for (let i = 0; i < one[0]!.length; i++) {
    const by = one.flatMap((p) => other.map((q) => p[i]! - q[i]!));
    if (by.every((d) => d > STEP) || by.every((d) => d < -STEP)) { pixels++; const y = Math.floor(i / w); top = Math.min(top, y); low = Math.max(low, y); }
    if ([one, other].some(([p, q]) => Math.abs(p![i]! - q![i]!) > STEP)) noise++;
  }
  return { pixels, high: low < 0 ? 0 : low - top + 1, noise };
}

export async function names(zone: string, cell: [number, number], a: Tab, b: Tab, sights: Sights, out: string, fault: string,
  say: (...x: unknown[]) => void, is: (zone: string, what: string, good: boolean | null, more?: unknown) => void): Promise<void> {
  const call = async (t: Tab, name: string): Promise<void> => { const got = await t.ev(`engine2.callMe(${JSON.stringify(name)})`); if (got !== name) throw new Error(`${t.name} is called ${got}, not ${name}`); await sleep(900); };
  const yaw = (from: V, to: V): number => Math.atan2(from[0] - to[0], from[2] - to[2]);
  /** One goes to a place and stands; says where their eyes are. */
  const stands = async (t: Tab, at: V, to: V): Promise<V> => {
    await t.pose(cell, at, yaw(at, to), 0, 5000); await t.lands(0); const n = await t.now(), off = Math.hypot(n.at[0] - at[0], n.at[2] - at[2]);
    if (n.way !== 2 || off > .8 || Math.abs(n.at[1] - at[1]) > 1) throw new Error(`${t.name} doesn't stand at ${at}: ${JSON.stringify(n)}`); return n.at;
  };
  /** From where one flies to where the other stands, with the name's lower edge in the middle of the picture. */
  const looks = async (what: string, who: Tab, from: V, other: Tab, at: V, there: boolean): Promise<void> => {
    const head = at[1] - EYES + OVER, far = Math.hypot(at[0] - from[0], at[2] - from[2]);
    await who.pose(cell, from, yaw(from, at), Math.atan2(head - from[1], far), 6000); await sleep(500);
    const own = [[], []] as Uint8Array[][], keep = `${out}/${zone}-${who.name}-${what.replace(/\W+/g, '-')}`;
    for (const k of [0, 1]) { await call(other, NAMES[fault === 'same' ? 0 : k]!); for (const n of [0, 1]) { own[k]!.push(await picture(who, n ? '' : `${keep}-${k}`)); await sleep(150); } }
    await who.shot(zone, `${what}, ${far.toFixed(1)} m`); const got = reads(own[0]!, own[1]!), apart = Math.hypot(far, head - from[1]);
    is(zone, `${who.name}: ${there ? 'a name' : 'no name'} ${what}`, there ? got.pixels >= SEEN && got.high >= 8 : got.pixels <= NOTHING, { metres: +apart.toFixed(1), ...got, others: (await who.now()).others });
  };
  /** The first of these places where both can stand. */
  const first = async (all: V[][], tries: (p: V[]) => Promise<V>): Promise<[V[], V] | null> => { for (const p of all) try { return [p, await tries(p)]; } catch (e) { say(`${zone}: another place, ${String(e).slice(0, 160)}`); } return null; };
  const open = await first(sights.open, async (p) => { await stands(b, p[2]!, p[0]!); await stands(b, p[3]!, p[0]!); await stands(a, p[0]!, p[2]!); return stands(b, p[1]!, p[0]!); });
  if (!open) is(zone, 'a name in the open', sights.open.length ? false : null, 'nowhere to stand');
  else {
    const [eye, , far, gone] = open[0] as [V, V, V, V]; let at = open[1]; await looks('in the open, near', a, eye, b, at, true);
    at = await stands(b, far, eye); await looks('in the open, at 40 m', a, eye, b, at, true);
    // The other way round: the one who looked now stands, and is looked at.
    const back = await stands(a, eye, far); await looks('in the open, at 40 m', b, far, a, back, true);
    at = await stands(b, fault === 'near' ? far : gone, eye); await looks('in the open, at 46 m', a, eye, b, at, false);
  }
  const wall = await first(sights.wall, async (p) => { await stands(b, p[2]!, p[0]!); return stands(b, p[fault === 'nowall' ? 2 : 1]!, p[0]!); });
  if (!wall) is(zone, 'a name behind a wall', sights.wall.length ? false : null, 'nowhere to stand');
  else {
    const [from, , beside] = wall[0] as [V, V, V]; await looks('behind a wall', a, from, b, wall[1], false);
    await looks('stepped out from behind it', a, from, b, await stands(b, beside, from), true);
  }
  say(`${zone}: names looked at; the pictures are in ${out}`);
}
