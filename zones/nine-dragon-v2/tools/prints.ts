// The painted signs that some districts keep on sheets of their own (Hum Street's, two of the drowned market; the night market's lie on tools/signs.ts's sheet, with their glass tubes) and the theatre's name down its corner, 24 m tall: one more sheet, assets/prints.png, and where each hangs, assets/prints.json. src/flat.ts hangs them.
//   node tools/prints.ts <room folder> <import-things' file>
import { readFileSync, writeFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { newest, noted } from '../src/lists.ts';

const [room, file] = process.argv.slice(2) as [string, string], WIDE = 2048, HIGH = 4096, assets = new URL('../assets/', import.meta.url);
const lists = newest('prints', file);
const own = JSON.parse(readFileSync(`${file}.own.json`, 'utf8')) as any[], raw = readFileSync(`${file}.own.bin`), said = JSON.parse(readFileSync(file, 'utf8')) as Record<string, { at: number[] }>;
const sheet = createCanvas(WIDE, HIGH), g = sheet.getContext('2d'); g.imageSmoothingQuality = 'high';
/** where a source lies on the sheet: its corner, and its size there (pixels) */
type Lies = readonly [x: number, y: number, wide: number, high: number];
const HUM: Lies = [0, 1024, 2048, 960], NAME: Lies = [0, 1990, 256, 560], NOODLES: Lies = [260, 1990, 512, 512], RAIN: Lies = [780, 1990, 340, 512];
{ // the page that Hum Street paints for itself, out of its own table
  const code = readFileSync(`${room}/src/districts/hum-street/prints.ts`, 'utf8'), files = new Map([...code.matchAll(/^import (\w+) from '(.*\.webp)';/gm)].map((m) => [m[1]!, `${room}/src/districts/hum-street/${m[2]!}`])), cuts = [...code.matchAll(/\{ url: (\w+), x: (\d+), y: (\d+), w: (\d+), h: (\d+), size:/g)];
  if (cuts.length !== 16) throw new Error(`Hum Street has ${cuts.length} signs in its table, and had 16`);
  for (const [, url, x, y, w, h] of cuts) g.drawImage(await loadImage(files.get(url!)!), HUM[0] + +x!, HUM[1] + +y!, +w!, +h!);
}
const alone = async (path: string, [x, y, w, h]: Lies): Promise<void> => { g.drawImage(await loadImage(`${room}/src/${path}`), x, y, w, h); };
// Signs that are a picture and nothing else. The room loads it only where there is a page, so with the import they came plain white (tools/pack-own.ts leaves those out)
const THEATRE: Lies = [1372, 2564, 672, 166], TERMINUS: Lies = [1372, 2736, 672, 168], DIAL: Lies = [1372, 2910, 320, 320], DANGER: Lies = [1700, 2910, 214, 322], LINES: Lies = [1372, 3240, 320, 212], RUBBER: Lies = [1700, 3240, 320, 212], STATION: Lies = [1372, 3460, 480, 114], WORKS: Lies = [1344, 2170, 500, 260], DUST: Lies = [1344, 2440, 500, 73];
for (const [name, lies] of [['m3-theatre', THEATRE], ['m2-terminus', TERMINUS], ['m5-dial', DIAL], ['m5-danger', DANGER], ['m5-line', LINES], ['m5-rubber', RUBBER], ['m5-plate-first-station', STATION]] as const) await alone(`screens/art/${name}.webp`, lies);
{ // (one/m16/signs.ts letters the steel door's two on a canvas, with the words of the story: these are its numbers)
  const { lines } = (JSON.parse(readFileSync(`${room}/story/lines/m16.json`, 'utf8')) as { scenes: { id: string; lines: { id: string; han?: string; text: string }[] }[] }).scenes.find((s) => s.id === 'cliff')!;
  for (const [ids, [x, y, W, H], ground, ink] of [[['air-works', 'no-flame'], WORKS, '#e7e1d0', '#a3241c'], [['dust'], DUST, '#d8b53a', '#1b1c1e']] as const) {
    const e = W / 1024, rows = ids.flatMap((id) => { const l = lines.find((q) => q.id === id)!; return [...(l.han ? [{ text: l.han, font: '800 #px "PingFang TC", "Noto Sans TC", sans-serif', k: 1.25 }] : []), { text: l.text, font: '700 #px "Avenir Next Condensed", "Arial Narrow", sans-serif', k: .9 }]; }), unit = (H - 70 * e) / rows.reduce((n, r) => n + r.k, 0); let at = y + 35 * e;
    g.fillStyle = ground; g.fillRect(x, y, W, H); g.strokeStyle = g.fillStyle = ink; g.lineWidth = 10 * e; g.strokeRect(x + 16 * e, y + 16 * e, W - 32 * e, H - 32 * e); g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const r of rows) { const size = unit * r.k * .82, font = (px: number): string => r.font.replace('#', String(px)); g.font = font(size); const is = g.measureText(r.text).width || 1; if (is > W - 90 * e) g.font = font(size * (W - 90 * e) / is); g.fillText(r.text, x + W / 2, at + unit * r.k / 2); at += unit * r.k; }
  }
}
await alone('districts/red-door/name-down.webp', NAME); await alone('screens/art/m4-noodles.webp', NOODLES); await alone('screens/art/m4-rain.webp', RAIN);

// What the city itself has painted (tools/the-city.ts): the lit discs and boards of the travel stops, the cable cars' numbers and name, and the papers on the walls along the ways
const { posts, papers } = JSON.parse(readFileSync(`${file}.posts.json`, 'utf8')) as { posts: { at: number[]; turn: number; name: string }[]; papers: { at: number[]; right: number[]; up: number[]; wide: number; tall: number; from: number[]; glow: number; age: number; tint: number[] }[] };
const PAPERS: Lies = [0, 2560, 1365, 1024], CAR3: Lies = [1140, 1990, 160, 160], CAR5: Lies = [1310, 1990, 160, 160], LINE: Lies = [1480, 1990, 444, 120], STOP: Lies = [1140, 2170, 192, 192], BOARD = [192, 78] as const, boards = (i: number): Lies => [(i % 10) * 200 + 4, 3590 + Math.floor(i / 10) * 72, BOARD[0], 68];
await alone('things/papers.webp', PAPERS); await alone('screens/art/sign-car-3.webp', CAR3); await alone('screens/art/sign-car-5.webp', CAR5); await alone('screens/art/sign-cable-car.webp', LINE);
{ // (look/things/stop.ts paints them on a canvas: these are its numbers)
  const [x, y, d] = STOP, c = d / 2; for (const [r, colour] of [[c - 1, '#8c1c12'], [c * .8, '#f3dfb4']] as const) { g.fillStyle = colour; g.beginPath(); g.arc(x + c, y + c, r, 0, 7); g.fill(); } g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#8c1c12'; g.font = `900 ${d * .56}px "Songti TC", "Noto Serif CJK TC", serif`; g.fillText('站', x + c, y + c * 1.02);
  posts.forEach(({ name }, i) => { const [bx, by, w, h] = boards(i), k = w / 512; g.fillStyle = '#1c100c'; g.fillRect(bx, by, w, h); g.strokeStyle = '#b98a42'; g.lineWidth = 5 * k; g.strokeRect(bx + 12 * k, by + 12 * k, w - 24 * k, h - 24 * k); g.fillStyle = '#f3dfb4'; const font = (px: number): string => `700 ${px}px Georgia, "Times New Roman", serif`; g.font = font(78 * k); const long = g.measureText(name).width; if (long > w - 64 * k) g.font = font(78 * k * (w - 64 * k) / long); g.fillText(name, bx + w / 2, by + h / 2); });
}

/** what a mesh is painted with: its place on the sheet, how much of a source's own page that is (0 to 1), and how bright it is by itself */
const FROM: readonly (readonly [RegExp, Lies, high: number, glows: (d: { how?: number[]; u: number; v: number }) => number])[] = [
  [/^hum-street Hum Street signs$/, HUM, 960 / 1024, ({ how }) => (how![1]! > .5 ? 2.6 : 0)],
  [/^skyline the theatre's name$/, NAME, 1, () => 1.6], [/^drowned-market sign m4-noodles$/, NOODLES, 1, () => .8], [/^drowned-market sign m4-rain$/, RAIN, 1, () => 0],
  // (how much of each picture shines by itself is the room's own: the name of the house must be read from the street's foot)
  [/^red-door $/, THEATRE, 1, () => .42], [/^kitchen-line Night Market Terminus$/, TERMINUS, 1, () => .45], [/^first-station sign dial$/, DIAL, 1, () => 0], [/^first-station sign danger$/, DANGER, 1, () => 0], [/^first-station sign line$/, LINES, 1, () => 0], [/^first-station sign rubber$/, RUBBER, 1, () => 0], [/^first-station sign plate-first-station$/, STATION, 1, () => 0],
  [/^steel-door plate air-works$/, WORKS, 1, () => 0], [/^steel-door plate dust$/, DUST, 1, () => 0],
];
const KINDS = { Float32Array, Uint16Array, Uint32Array } as Record<string, any>, read = (q: any[]): number[] => { const K = KINDS[q[2]]; return [...new K(new Uint8Array(raw.subarray(q[3], q[3] + q[4] * K.BYTES_PER_ELEMENT)).buffer)]; }, out: object[] = [], seen = new Set<string>();
for (const o of own) for (const m of o.at as number[][]) {
  const f = FROM.find(([r]) => r.test(`${o.district} ${o.name}`)); if (!f || !o.name && o.triangles !== 2) continue; seen.add(`${o.district} ${o.name}`);
  const [, [x, y, w, h], high, glows] = f, n = o.shape.numbers, p = read(n.position), t = read(n.uv), how = n.aLook ? read(n.aLook) : undefined, wide = 2, zero = said[o.district]?.at ?? [0, 0, 0];
  const at = (i: number): number[] => { const [a, b, c] = [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!]; return [0, 1, 2].map((k) => m[k]! * a + m[4 + k]! * b + m[8 + k]! * c + m[12 + k]! + zero[k]!); };
  for (let i = 0; i < p.length / 3; i += 4) { // (its four corners: a plane counts from the top left one, a sign of their own from the lower left one)
    const k = [0, 1, 2, 3].map((c) => i + c).sort((a, b) => t[a * 2 + 1]! - t[b * 2 + 1]! || t[a * 2]! - t[b * 2]!), [a, b, c] = [at(k[0]!), at(k[1]!), at(k[2]!)], sub = (q: number[]): number[] => q.map((v, e) => v - a![e]!), r = sub(b!), u = sub(c!), wm = Math.hypot(...r), hm = Math.hypot(...u), [u0, v0, u1, v1] = [t[k[0]! * 2]!, t[k[0]! * 2 + 1]!, t[k[1]! * 2]!, t[k[2]! * 2 + 1]!];
    // (uv counts from below there, from above on our sheet)
    const X = (q: number): number => (x + q * w) / WIDE, Y = (q: number): number => (y + (1 - q) / high * h) / HIGH;
    out.push({ district: o.district, at: a!.map((v) => +v.toFixed(4)), right: r.map((v) => +(v / wm).toFixed(5)), up: u.map((v) => +(v / hm).toFixed(5)), wide: +wm.toFixed(4), tall: +hm.toFixed(4), on: [X(u0), Y(v0), X(u1) - X(u0), Y(v1) - Y(v0)].map((v) => +v.toFixed(6)), glow: +glows({ how: how?.slice(i * wide, i * wide + wide), u: u0, v: v0 }).toFixed(2) });
  }
}
{ /* (a sign begins at its lower left corner, and the sheet at its top) */ const on = ([x, y, w, h]: readonly number[]): number[] => [x! / WIDE, (y! + h!) / HIGH, w! / WIDE, -h! / HIGH].map((v) => +v.toFixed(6)), round = (q: number[], n: number): number[] => q.map((v) => +v.toFixed(n)), puts = (at: number[], right: number[], up: number[], wide: number, tall: number, lies: readonly number[], glow: number, dye?: number[]): void => { out.push({ district: 'the-city', at: round(at, 4), right: round(right, 5), up: round(up, 5), wide: +wide.toFixed(4), tall: +tall.toFixed(4), on: on(lies), glow, ...(dye?.some((v) => v < 1) ? { dye: round(dye, 3) } : {}) }); };
  // (both sides of a post: its disc 2.34 m up, its board 1.72)
  posts.forEach(({ at, turn }, i) => { for (const side of [0, 180]) { const a = (turn + side) * Math.PI / 180, r = [Math.cos(a), 0, -Math.sin(a)], n = [Math.sin(a), 0, Math.cos(a)]; for (const [half, high, up, off, lies, glow] of [[.288, .288, 2.34, .056, STOP, 1.2], [.46, .187, 1.72, .054, boards(i), 1]] as const) puts([0, 1, 2].map((e) => at[e]! + n[e]! * off - r[e]! * half + (e === 1 ? up - high : 0)), r, [0, 1, 0], half * 2, high * 2, lies, glow); } });
  // (rides/cable-look.ts: the number at both front ends, the line's name over the windows, on both sides)
  for (const [x, z, no] of [[-8.9, 66.4, CAR3], [8.3, 65, CAR5]] as const) for (const e of [-1, 1]) for (const [y, along, w, h, lies] of [[.38, 6.6 * e, .56, .56, no], [2.44, 0, 1.11, .3, LINE]] as const) puts([x + e * 2.64, 249 + y - h / 2, z + along + e * w / 2], [0, 0, -e], [0, 1, 0], w, h, lies, 0);
  const k = PAPERS[2] / 2048; for (const p of papers) puts(p.at, p.right, p.up, p.wide, p.tall, [PAPERS[0] + p.from[0]! * k, PAPERS[1] + p.from[1]! * k, p.from[2]! * k, p.from[3]! * k], p.glow * 1.6, p.tint);
}
if (seen.size !== FROM.length) throw new Error(`only ${[...seen].join(', ')} came with the import`);
writeFileSync(new URL('prints.png', assets), sheet.toBuffer('image/png')); writeFileSync(new URL('prints.json', assets), `${JSON.stringify(out)}\n`); noted('prints', lists); console.log(out.length, 'signs from', seen.size, 'sheets');
