// Job printing: the posters, handbills, crate labels and packets printed from the twenty two-ink cuts of
// docs/v3/art/game/print-*.png. The cuts are one sheet (public/cuts.webp, made by tools/packs/cuts.mjs); the words are
// set here in the game's own type, in the room each cut leaves for them (cuts.json). Every name is this game's own.
import { dry, sheet } from './bills.ts';
import type { Painter } from './bills.ts';
import CUTS_JSON from './cuts.json' with { type: 'json' };
import { lineWidth, set } from './letters.ts';
import type { Face } from './letters.ts';

type Ctx = CanvasRenderingContext2D;

export interface Cut {
  /** Where on the sheet, and how big there. */
  at: number[];
  size: number[];
  spot: string;
  /** Room for words: x, y, w, h in the original, which is twice the size. */
  room: number[][];
}
export const CUTS = CUTS_JSON.cuts as Record<string, Cut>;
export type CutName = keyof typeof CUTS_JSON.cuts;

/** A line: the words, how big against the others in its room, its type, and `spot` for the cut's second ink. */
type Row = readonly [text: string, size: number, face: Face, spot?: 'spot'];

interface Job {
  /** Metres wide it is drawn for, and points against the page's usual (a packet in the hand is finer). */
  w: number;
  fine?: number;
  /** Paper pasted up, its edges torn a little and foxed; or a label or a packet, cut clean. */
  stock: 'bill' | 'label';
  tone: string;
  /** Room by room. */
  rows: readonly (readonly Row[])[];
  /** Something set in columns in the last room, in place of rows. */
  table?: readonly (readonly string[])[];
}

const INK = '#1f1612';

export const JOB_LIST: Record<CutName, Job> = {
  // ---- the store
  beans: { w: 0.36, stock: 'label', tone: '#f0e2b8', rows: [[['Quint’s', 0.8, 'tuscan', 'spot'], ['Pork &', 0.8, 'slab'], ['Beans', 1.3, 'slab'], ['Hot enough', 0.4, 'gothic']]] },
  peaches: { w: 0.36, stock: 'label', tone: '#f3e4bc', rows: [[['Fort Mercy', 0.55, 'slab'], ['Peaches', 1.2, 'tuscan', 'spot'], ['In syrup', 0.55, 'slab'], ['Four dozen', 0.4, 'gothic']]] },
  coffee: { w: 0.36, stock: 'label', tone: '#ecdcb0', rows: [[['Trail Coffee', 1.2, 'tuscan', 'spot'], ['On at six · on at seven', 0.45, 'gothic']]] },
  soap: { w: 0.3, stock: 'label', tone: '#f2e8d0', rows: [[['Sorrow River', 0.55, 'slab'], ['Soap', 1.3, 'tuscan', 'spot'], ['Comes up clean', 0.4, 'gothic']]] },
  // (the packet, printed large on card for the doctor's wall)
  'tooth-powder': { w: 0.3, stock: 'label', tone: '#eee8d6', rows: [[['Halloran’s', 0.6, 'slab'], ['Tooth Powder', 1, 'tuscan', 'spot'], ['For those you have left', 0.4, 'gothic']]] },
  sunflower: { w: 0.09, fine: 2, stock: 'label', tone: '#f2e6c2', rows: [[['Sunflower', 1, 'tuscan', 'spot']], [['Pruitt’s seed · 5¢', 1, 'slab']]] },
  radish: { w: 0.09, fine: 2, stock: 'label', tone: '#f1e7cb', rows: [[['Radish', 1, 'tuscan', 'spot']], [['Pruitt’s seed', 0.8, 'slab'], ['5¢ a packet', 0.6, 'gothic']]] },
  // ---- cures
  'horse-liniment': { w: 0.4, stock: 'bill', tone: '#e4d6ae', rows: [[['Reed’s', 0.7, 'slab'], ['Liniment', 1.1, 'tuscan', 'spot']], [['For horse or rider', 0.8, 'slab'], ['Not for the eyes', 0.5, 'gothic']]] },
  'snake-oil': { w: 0.4, stock: 'bill', tone: '#e0d8b2', rows: [[['Genuine', 0.6, 'slab'], ['Snake', 1.2, 'tuscan', 'spot'], ['Oil', 1.4, 'tuscan', 'spot'], ['Ask any snake', 0.55, 'slab'], ['50¢ a bottle', 0.45, 'gothic']]] },
  // ---- trades
  bootmaker: { w: 0.52, stock: 'bill', tone: '#e6d9b2', rows: [[['Boots', 1.4, 'tuscan', 'spot'], ['Made to your foot', 0.6, 'slab'], ['Both of them', 0.45, 'gothic']]] },
  barber: { w: 0.52, stock: 'bill', tone: '#ebe0c0', rows: [[['Barber', 1.2, 'tuscan', 'spot'], ['Shave 10¢ · Bath 25¢', 0.6, 'slab'], ['Teeth by arrangement', 0.4, 'gothic']]] },
  photographer: { w: 0.5, stock: 'bill', tone: '#e6dcbc', rows: [[['Likenesses', 0.9, 'tuscan', 'spot'], ['50¢', 1.3, 'slab'], ['Sit still', 0.7, 'slab'], ['Hats on or off', 0.45, 'gothic']]] },
  // ---- what is on
  theatre: { w: 0.44, stock: 'bill', tone: '#e6d8b0', rows: [[['One night', 0.55, 'gothic'], ['The Miser', 1.1, 'tuscan', 'spot'], ['of Fort Mercy', 0.7, 'slab'], ['In three acts', 0.45, 'gothic'], ['Seats 25¢', 0.8, 'slab'], ['Guns at the door', 0.4, 'gothic']]] },
  'travelling-show': { w: 0.46, stock: 'bill', tone: '#e8d8a8', rows: [[['Travelling Show', 1, 'tuscan', 'spot'], ['Forty horses · one lion', 0.5, 'slab']], [['Fort Mercy', 0.9, 'slab'], ['Saturday, if it is dry', 0.5, 'gothic']]] },
  dance: { w: 0.44, stock: 'bill', tone: '#ecdcb6', rows: [[['Dance', 1.3, 'tuscan', 'spot'], ['at the Last Drop', 0.6, 'slab']], [['Saturday', 0.9, 'slab'], ['Fiddle & piano', 0.55, 'gothic']]] },
  'cattle-sale': { w: 0.44, stock: 'bill', tone: '#e2d2a4', rows: [[['Cattle Sale', 1.1, 'tuscan', 'spot'], ['Lazy K · 200 head', 0.65, 'slab']], [['Friday noon', 0.9, 'slab'], ['See W. Kessler', 0.6, 'slab'], ['Cash', 0.6, 'gothic', 'spot']]] },
  // ---- notices
  'lost-dog': { w: 0.32, stock: 'bill', tone: '#ece2c4', rows: [[['Lost Dog', 1, 'slab', 'spot']], [['Answers to Nickel', 0.7, 'slab'], ['$1 · Ask for Pim', 0.6, 'gothic']]] },
  'mine-safety': { w: 0.42, stock: 'bill', tone: '#e8dec0', rows: [[['Count your lamps', 0.9, 'slab', 'spot'], ['Going down', 0.8, 'slab'], ['Coming up', 0.8, 'slab'], ['The same number', 0.6, 'gothic'], ['A. Thorne · Shift boss', 0.45, 'gothic']]] },
  timetable: {
    w: 0.44, stock: 'bill', tone: '#e9e0c6',
    rows: [[['Brasscap & Sorrow R.R.', 0.5, 'slab', 'spot'], ['Daily', 0.6, 'tuscan']]],
    table: [['Brasscap Halt', '6·10', '2·10'], ['Underhalt', '6·35', '2·35'], ['Brasscap Halt', '7·05', '3·05'], ['Fort Mercy', 'Ask', 'Ask']],
  },
  calendar: {
    w: 0.34, stock: 'bill', tone: '#eee4c8',
    rows: [[['October', 1, 'tuscan', 'spot']]],
    table: [
      ['S', 'M', 'T', 'W', 'T', 'F', 'S'],
      ...Array.from({ length: 5 }, (_, w) => Array.from({ length: 7 }, (_, d) => {
        const n = w * 7 + d - 2; // (the first is a Wednesday)
        return n >= 1 && n <= 31 ? String(n) : '';
      })),
    ],
  },
};

/** A line where it is set: its middle, its top, letters `h` high at `q` of their width, `w` long. */
export interface SetLine {
  text: string;
  face: Face;
  ink: string;
  x: number;
  y: number;
  h: number;
  q: number;
  w: number;
  room: number;
}

const GAP: Record<Face, number> = { slab: 11, tuscan: 11, gothic: 18, stencil: 14 };

/** As big as it may be and no longer than `max`: letters go narrower first, then smaller; a short line goes a little wide. */
function fit(text: string, face: Face, h: number, max: number): { h: number; q: number; w: number } {
  const T = text.toUpperCase();
  const gaps = GAP[face] * Math.max(0, T.length - 1);
  const cut = lineWidth(T, face, 0, 1);
  const q = Math.min(face === 'gothic' ? 1.05 : 1.3, Math.max(0.68, ((max * 100) / h - gaps) / cut));
  const w = ((cut * q + gaps) * h) / 100;
  return w <= max ? { h, q, w } : { h: (h * max) / w, q, w: max };
}

/** Where every word of a job goes on a sheet W by H, `edge` of the width being bare paper round the cut. */
export function layOut(name: CutName, W: number, H: number, edge = 0): SetLine[] {
  const cut = CUTS[name]!;
  const job = JOB_LIST[name];
  const m = W * edge;
  const kx = (W - 2 * m) / (cut.size[0]! * 2);
  const ky = (H - 2 * m) / (cut.size[1]! * 2);
  const out: SetLine[] = [];
  cut.room.forEach((b, room) => {
    const [bx, by, bw] = [m + b[0]! * kx, m + b[1]! * ky, b[2]! * kx];
    let bh = b[3]! * ky;
    const rows = job.rows[room] ?? [];
    const table = room === cut.room.length - 1 ? job.table : undefined;
    let ty = by;
    if (table) {
      // the head takes a quarter, the columns the rest
      bh *= 0.26;
      ty = by + bh;
    }
    const all = rows.reduce((s, r) => s + r[1], 0);
    const lines = rows.map(([text, size, face, spot]) => ({ text, face, ink: spot ? cut.spot : INK, ...fit(text, face, (bh * 0.84 * size) / all, bw * 0.96) }));
    // what is left over goes between them
    const lead = (bh - lines.reduce((s, l) => s + l.h, 0)) / (lines.length + 1);
    let y = by + lead;
    for (const l of lines) {
      out.push({ ...l, x: bx + bw / 2, y, room });
      y += l.h + lead;
    }
    if (!table) return;
    const th = b[3]! * ky - bh;
    const rh = th / table.length;
    const cols = table[0]!.length;
    // seven even columns for a month; a wide first one for a name
    const first = cols === 7 ? 1 / 7 : 0.54;
    const rest = (1 - first) / (cols - 1);
    table.forEach((r, j) =>
      r.forEach((text, i) => {
        if (!text) return;
        const cw = bw * (i ? rest : first);
        const l = fit(text, 'slab', rh * 0.56, cw * (cols === 7 ? 0.7 : 0.9));
        const x = bx + (i ? bw * (first + rest * (i - 1)) : 0) + cw / 2;
        out.push({ text, face: 'slab', ink: cols === 7 ? (j === 0 || i === 0 ? cut.spot : INK) : i ? INK : cut.spot, ...l, q: Math.min(l.q, 1), x, y: ty + rh * j + (rh - l.h) / 2, room });
      }),
    );
  });
  return out;
}

let ink: HTMLImageElement | undefined;
/** Fetch the sheet, late and quietly: until it is here a job is its words on plain paper. */
export async function loadCuts(): Promise<boolean> {
  if (ink) return true;
  const image = new Image();
  image.fetchPriority = 'low';
  image.src = '/' + 'cuts.webp';
  try {
    await image.decode();
  } catch {
    return false;
  }
  ink = image;
  return true;
}

function press(c: Ctx, name: CutName, W: number, H: number, edge: number): void {
  const cut = CUTS[name]!;
  const m = W * edge;
  if (ink) {
    c.save();
    c.globalCompositeOperation = 'multiply';
    c.imageSmoothingQuality = 'high';
    c.drawImage(ink, cut.at[0]!, cut.at[1]!, cut.size[0]!, cut.size[1]!, m, m, W - 2 * m, H - 2 * m);
    c.restore();
  }
  for (const l of layOut(name, W, H, edge)) set(c, l.text, { x: l.x, y: l.y, h: l.h, max: l.w * 1.001, face: l.face, ink: l.ink, gap: GAP[l.face] / 100, squeeze: l.q });
}

/** Bare paper round a bill, so that a torn edge takes none of the cut. */
export const EDGE = 0.035;

export const JOBS: Record<string, Painter> = Object.fromEntries(
  (Object.keys(JOB_LIST) as CutName[]).map((name): [string, Painter] => {
    const job = JOB_LIST[name];
    const cut = CUTS[name]!;
    return [
      `job-${name}`,
      {
        shape: cut.size[0]! / cut.size[1]!,
        w: job.w,
        fine: job.fine,
        paint: (c, W, H, r) => {
          if (job.stock === 'bill') sheet(c, W, H, r, job.tone, 0.45);
          else {
            c.fillStyle = job.tone;
            c.fillRect(0, 0, W, H);
          }
          press(c, name, W, H, job.stock === 'bill' ? EDGE : 0);
          dry(c, W, H, r, 'rgba(232,220,184,0.5)', job.stock === 'bill' ? 0.7 : 0.25);
        },
      },
    ];
  }),
);
