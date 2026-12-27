// What is printed: wanted posters, handbills, notices, a newspaper, crate stencils, bottle and tin
// labels, playing cards. Every one is set in the game's own type and drawn here; the likenesses on
// the posters are cut like a wood engraving, all of them people of this game and of nowhere else.
import { portrait } from './portraits.ts';
import { set } from './letters.ts';
import type { Face } from './letters.ts';

type Ctx = CanvasRenderingContext2D;
type R = () => number;

export interface Painter {
  /** Width over height, and the width in metres it is drawn for. */
  shape: number;
  w: number;
  /** Points against the page's usual for paper (a card held in the hand is finer). */
  fine?: number;
  paint: (c: Ctx, W: number, H: number, r: R) => void;
}

const INK = '#2a1a12';
const RED = '#8a2418';

// ------------------------------------------------------------ paper
/** A sheet: its colour uneven, foxed, creased where it was folded, its edge torn. */
export function sheet(c: Ctx, W: number, H: number, r: R, tone = '#e2d3ab', torn = 1): void {
  c.beginPath();
  const n = 14;
  const j = () => (r() < 0.16 * torn ? r() * W * 0.045 : r() * W * 0.009) * torn;
  for (let i = 0; i <= n; i++) c.lineTo((i / n) * W, j());
  for (let i = 1; i <= n; i++) c.lineTo(W - j(), (i / n) * H);
  for (let i = n - 1; i >= 0; i--) c.lineTo((i / n) * W, H - j());
  for (let i = n - 1; i > 0; i--) c.lineTo(j(), (i / n) * H);
  c.closePath();
  c.clip();
  c.fillStyle = tone;
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 26; i++) {
    const x = r() * W;
    const y = r() * H;
    const s = W * (0.05 + r() * 0.3);
    const g = c.createRadialGradient(x, y, 0, x, y, s);
    const a = 0.05 + r() * 0.1;
    g.addColorStop(0, r() < 0.6 ? `rgba(150,96,44,${a})` : `rgba(255,246,220,${a * 1.6})`);
    g.addColorStop(1, 'rgba(150,96,44,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
  }
  // burnt by the sun round the edge
  const e = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.36, W / 2, H / 2, Math.hypot(W, H) * 0.54);
  e.addColorStop(0, 'rgba(110,60,20,0)');
  e.addColorStop(1, 'rgba(110,60,20,0.42)');
  c.fillStyle = e;
  c.fillRect(0, 0, W, H);
  // folded once each way
  for (const [x, y, w, h] of [
    [0, H * (0.48 + r() * 0.04), W, 1],
    [W * (0.48 + r() * 0.04), 0, 1, H],
  ] as const) {
    c.fillStyle = 'rgba(70,40,16,0.22)';
    c.fillRect(x, y, w === 1 ? 1.2 : w, h === 1 ? 1.2 : h);
    c.fillStyle = 'rgba(255,248,226,0.3)';
    c.fillRect(x + (w === 1 ? 1.2 : 0), y + (h === 1 ? 1.2 : 0), w === 1 ? 1.2 : w, h === 1 ? 1.2 : h);
  }
}

/** Ink that did not take everywhere. */
export function dry(c: Ctx, W: number, H: number, r: R, paper = 'rgba(226,211,171,0.55)', much = 1): void {
  c.fillStyle = paper;
  for (let i = 0; i < W * 0.5 * much; i++) c.fillRect(r() * W, r() * H, 0.6 + r() * 1.6, 0.6 + r());
}

/** A line across. */
const type = (c: Ctx, t: string, W: number, y: number, h: number, face: Face = 'slab', ink = INK, wide = 0.86, gap = 0.12, squeeze = 1) =>
  set(c, t, { x: W / 2, y, h, max: W * wide, face, ink, gap, squeeze });

/** Set to fill the measure, as a jobbing printer did: a short line comes out in big letters. */
function full(c: Ctx, t: string, W: number, y: number, h: number, face: Face, ink = INK, wide = 0.86): void {
  set(c, t, { x: W / 2, y, h, max: W * wide, face, ink, gap: 0.1, squeeze: 1.5 });
}

const rule = (c: Ctx, W: number, y: number, t: number, wide = 0.86, ink = INK) => {
  c.fillStyle = ink;
  c.fillRect((W * (1 - wide)) / 2, y, W * wide, t);
};
const fancy = (c: Ctx, W: number, y: number, s: number, wide = 0.7, ink = INK) => {
  rule(c, W, y - s * 0.09, s * 0.18, wide, ink);
  c.fillStyle = ink;
  for (const [x, k] of [[0.5, 1], [0.42, 0.6], [0.58, 0.6]] as const) {
    c.beginPath();
    c.moveTo(W * x, y - s * k);
    c.lineTo(W * x + s * 1.5 * k, y);
    c.lineTo(W * x, y + s * k);
    c.lineTo(W * x - s * 1.5 * k, y);
    c.fill();
  }
};
/** Small print nobody reads: words as dashes. */
function small(c: Ctx, x: number, y: number, w: number, lines: number, lead: number, r: R, ink = 'rgba(42,26,18,0.72)'): void {
  c.fillStyle = ink;
  for (let i = 0; i < lines; i++) {
    let q = x + (i === 0 ? lead : 0);
    const end = x + (i === lines - 1 ? w * (0.4 + r() * 0.4) : w);
    while (q < end - lead * 0.6) {
      const k = Math.min(end - q, lead * (0.5 + r() * 1.7));
      c.fillRect(q, y + i * lead, k, lead * 0.46);
      q += k + lead * 0.42;
    }
  }
}

// ------------------------------------------------------------ likenesses
interface Face_ {
  hat: 'flat' | 'high' | 'wide' | 'bowler' | 'none';
  hair?: 'long' | 'short' | 'braid' | 'bald';
  tash?: 'thick' | 'thin' | 'drooped';
  beard?: 'full' | 'chin' | 'stubble';
  patch?: boolean;
  scarf?: boolean;
  collar?: 'priest' | 'tie' | 'open';
  wide?: number;
}

/** Head and shoulders, cut in wood: black shapes, and lines close or far apart for the greys between. */
function likeness(c: Ctx, x: number, y: number, w: number, h: number, o: Face_, r: R, paper = '#d9c79b'): void {
  c.save();
  c.beginPath();
  c.rect(x, y, w, h);
  c.clip();
  c.fillStyle = paper;
  c.fillRect(x, y, w, h);
  const u = h / 88;
  const cx = x + w / 2;
  const Y = (q: number) => y + q * u;
  const X = (q: number) => cx + q * u;
  const lines = (a: number, step: number, t: number, box: [number, number, number, number], ink = INK) => {
    c.save();
    c.strokeStyle = ink;
    c.lineWidth = t * u;
    const [x0, y0, x1, y1] = box;
    const L = Math.hypot(x1 - x0, y1 - y0);
    c.beginPath();
    c.rect(X(x0), Y(y0), (x1 - x0) * u, (y1 - y0) * u);
    c.clip();
    c.translate(X((x0 + x1) / 2), Y((y0 + y1) / 2));
    c.rotate(a);
    c.beginPath();
    for (let q = -L / 2; q < L / 2; q += step) {
      c.moveTo((-L / 2) * u, q * u);
      c.lineTo((L / 2) * u, q * u);
    }
    c.stroke();
    c.restore();
  };
  const shape = (p: number[], fill?: string, line = 0) => {
    c.beginPath();
    for (let i = 0; i < p.length; i += 2) c.lineTo(X(p[i]!), Y(p[i + 1]!));
    c.closePath();
    if (fill) {
      c.fillStyle = fill;
      c.fill();
    }
    if (line) {
      c.strokeStyle = INK;
      c.lineWidth = line * u;
      c.stroke();
    }
  };
  const inside = (draw: () => void) => {
    c.save();
    c.clip();
    draw();
    c.restore();
  };
  // the ground: ruled lines, closer round the head
  const half = (w / u) / 2;
  lines(0, 3.6, 1.3, [-half, 0, half, 100], 'rgba(42,26,18,0.75)');
  const g = c.createRadialGradient(cx, Y(45), 20 * u, cx, Y(45), 62 * u);
  g.addColorStop(0, paper);
  g.addColorStop(1, 'rgba(217,199,155,0)');
  c.fillStyle = g;
  c.fillRect(x, y, w, h);
  const k = o.wide ?? 1;
  // hair behind
  if (o.hair === 'long') shape([-19 * k, 30, -24 * k, 62, -22 * k, 84, -8, 80, 8, 80, 22 * k, 84, 24 * k, 62, 19 * k, 30], INK);
  if (o.hair === 'braid') shape([12, 34, 20, 48, 22, 74, 27, 92, 20, 95, 15, 76, 12, 56], INK);
  // coat
  shape([-46, 104, -40, 84, -14, 73, 0, 79, 14, 73, 40, 84, 46, 104], INK);
  c.save();
  shape([-46, 104, -40, 84, -14, 73, 0, 79, 14, 73, 40, 84, 46, 104]);
  inside(() => lines(-0.9, 4.6, 0.8, [-46, 70, -4, 104], paper));
  c.restore();
  if (o.collar === 'priest') {
    shape([-9, 74, 9, 74, 8, 81, -8, 81], '#efe4c6', 0.8);
    shape([-9, 74, -3, 74, -4, 81, -8, 81], INK);
    shape([9, 74, 3, 74, 4, 81, 8, 81], INK);
  } else {
    shape([-11, 72, 0, 84, 11, 72, 13, 78, 3, 96, -3, 96, -13, 78], '#e6d8b2', 0.9);
    if (o.collar === 'tie') shape([-9, 79, 0, 83, 9, 79, 9, 87, 0, 83.5, -9, 87], INK);
  }
  // neck, then face
  shape([-9 * k, 58, -10 * k, 76, 0, 82, 10 * k, 76, 9 * k, 58], '#d2bc8c');
  shape([-9 * k, 62, -10 * k, 76, 0, 82, 10 * k, 76, 9 * k, 62]);
  inside(() => lines(0.3, 2.3, 1.1, [-12, 60, 12, 84]));
  const head = [-15 * k, 34, -16 * k, 48, -13 * k, 61, -6 * k, 70, 0, 71.5, 6 * k, 70, 13 * k, 61, 16 * k, 48, 15 * k, 34, 9, 24, -9, 24];
  shape(head, '#efe2bd', 1.3);
  shape(head);
  inside(() => {
    // lit from the left: the far cheek, the jaw and what is under the brow in lines
    lines(-0.75, 2.5, 1.1, [5 * k, 26, 20 * k, 74]);
    lines(-0.75, 5, 0.7, [1, 50, 5 * k, 74]);
    if (o.hat !== 'none') {
      lines(0, 1.9, 0.9, [-20, 30, 20, 39.5]);
    }
  });
  if (o.hair && o.hair !== 'bald' && o.hair !== 'braid') {
    shape([-16.5 * k, 32, -17 * k, 47, -13.5 * k, 44, -13 * k, 34], INK);
    shape([16.5 * k, 32, 17 * k, 47, 13.5 * k, 44, 13 * k, 34], INK);
  }
  // brows, eyes, nose, mouth
  for (const s of [-1, 1]) {
    if (o.patch && s > 0) {
      shape([1.5, 41, 11.5, 40, 11, 49, 6, 51, 2.5, 48], INK);
      shape([-15 * k, 31, -14 * k, 29.5, 9, 41, 8, 43], INK);
      shape([10, 41, 15.5 * k, 37.5, 15.5 * k, 39.5, 11, 43], INK);
      continue;
    }
    shape([s * 2.5, 41.5, s * 6, 39, s * 11.5, 40.5, s * 11.5, 42.5, s * 6, 41.6, s * 3, 43.5], INK);
    shape([s * 3.6, 46, s * 6.8, 44.4, s * 10.4, 46.4, s * 7, 48], '#fff6dc', 0.7);
    c.fillStyle = INK;
    c.beginPath();
    c.arc(X(s * 6.8), Y(46.1), 1.7 * u, 0, 7);
    c.fill();
    // the bags under them
    shape([s * 4, 50, s * 7, 51, s * 10, 50, s * 7, 50.4], INK);
  }
  shape([1, 45, 3.6, 55, 0.5, 57.6, -3, 56.6, 0.6, 55.6], INK);
  shape([-4.6, 63.6, 0, 62.8, 4.6, 63.6, 0, 65], INK);
  if (o.beard === 'full') {
    shape([-15.5 * k, 47, -14 * k, 63, -7, 78, 0, 82, 7, 78, 14 * k, 63, 15.5 * k, 47, 11, 58, 5.5, 60, 0, 59, -5.5, 60, -11, 58], INK);
    shape([-15.5 * k, 47, -14 * k, 63, -7, 78, 0, 82, 7, 78, 14 * k, 63, 15.5 * k, 47, 11, 58, 5.5, 60, 0, 59, -5.5, 60, -11, 58]);
    inside(() => lines(1.35, 3.2, 0.7, [-16, 48, 4, 84], '#cbb88a'));
    shape([-4, 64.4, 0, 63.6, 4, 64.4, 0, 65.8], '#cbb88a');
  } else if (o.beard === 'chin') shape([-5, 66, 0, 65.4, 5, 66, 3.6, 76, 0, 80, -3.6, 76], INK);
  else if (o.beard === 'stubble') {
    c.fillStyle = 'rgba(42,26,18,0.8)';
    for (let i = 0; i < 90; i++) {
      const a = r() * Math.PI;
      const q = 0.62 + r() * 0.38;
      c.fillRect(X(Math.cos(a) * 14 * k * q), Y(54 + Math.sin(a) * 16 * q), 0.9 * u, 1.3 * u);
    }
  }
  if (o.tash === 'thick') shape([-10, 62.6, -5, 58.6, 0, 60, 5, 58.6, 10, 62.6, 5.6, 63.6, 0, 61.8, -5.6, 63.6], INK);
  if (o.tash === 'thin') shape([-9.5, 60, -5, 60.6, 0, 59.6, 5, 60.6, 9.5, 60, 5, 62, 0, 60.8, -5, 62], INK);
  if (o.tash === 'drooped') shape([-11, 71, -9.6, 62, -4, 58.8, 0, 60, 4, 58.8, 9.6, 62, 11, 71, 8, 70, 6, 63.6, 0, 62, -6, 63.6, -8, 70], INK);
  if (o.scarf) {
    shape([-16, 72, 0, 78, 16, 72, 17, 80, 4, 86, 7, 96, -2, 95, -4, 86, -17, 80], INK);
    c.fillStyle = paper;
    for (let i = 0; i < 26; i++) c.fillRect(X(-14 + r() * 28), Y(75 + r() * 8), 1.2 * u, 1.2 * u);
  }
  // the hat, its band pale
  const brim = (b: number, droop: number, t: number) => {
    c.fillStyle = INK;
    c.beginPath();
    c.moveTo(X(-b), Y(31 + droop));
    c.quadraticCurveTo(X(0), Y(23 + droop * 0.4), X(b), Y(31 + droop));
    c.quadraticCurveTo(X(b * 0.96), Y(33.5 + droop), X(b * 0.7), Y(33.4 + t));
    c.quadraticCurveTo(X(0), Y(37 + t), X(-b * 0.7), Y(33.4 + t));
    c.quadraticCurveTo(X(-b * 0.96), Y(33.5 + droop), X(-b), Y(31 + droop));
    c.fill();
  };
  if (o.hat !== 'none') {
    const crown = o.hat === 'high' ? [-16, 31, -14, 4, -6, 1, 0, 4, 6, 1, 14, 4, 16, 31] : o.hat === 'bowler' ? [-16, 31, -15.6, 17, -11, 9, -4, 6, 4, 6, 11, 9, 15.6, 17, 16, 31] : o.hat === 'flat' ? [-17, 31, -16, 13, 16, 13, 17, 31] : [-16, 31, -14, 12, -8, 7, 0, 10, 8, 7, 14, 12, 16, 31];
    shape(crown, INK);
    shape(crown);
    inside(() => {
      lines(1.25, 3.6, 0.9, [-17, 2, -2, 30], '#bba878');
      c.fillStyle = '#cbb88a';
      c.fillRect(X(-18), Y(24.4), 36 * u, 1 * u);
      c.fillRect(X(-18), Y(28), 36 * u, 0.8 * u);
    });
    brim(o.hat === 'wide' ? 36 : o.hat === 'bowler' ? 21 : o.hat === 'flat' ? 30 : 29, o.hat === 'wide' ? 2.5 : o.hat === 'bowler' ? -2 : 0, 0);
  } else if (o.hair === 'short' || o.hair === 'long') shape([-16.5 * k, 38, -17 * k, 26, -9, 17, 3, 16, 13, 20, 17 * k, 30, 16.5 * k, 38, 12, 28, 2, 26, -10, 29], INK);
  else if (o.hair === 'braid') shape([-16, 38, -16, 26, -8, 18, 6, 18, 15, 26, 16, 40, 8, 27, -8, 28], INK);
  c.restore();
  c.strokeStyle = INK;
  c.lineWidth = Math.max(1, u * 1.6);
  c.strokeRect(x, y, w, h);
}

const wanted = (i: number, name: string, pay: string, crime: string, face: Face_, tone: string, dead = true): Painter => ({
  shape: 0.76,
  w: i >= 13 ? 0.32 : 0.43,
  paint: (c, W, H, r) => {
    sheet(c, W, H, r, tone);
    full(c, 'Wanted', W, H * 0.05, H * 0.155, 'slab', INK, 0.88);
    type(c, dead ? 'Dead or Alive' : 'Alive', W, H * 0.225, H * 0.05, 'tuscan', RED, 0.8, 0.16);
    if (!portrait(c, i, W, H)) likeness(c, W * 0.17, H * 0.295, W * 0.66, H * 0.385, face, r);
    full(c, name, W, H * 0.7, H * 0.066, 'slab', INK, 0.84);
    type(c, crime, W, H * 0.782, H * 0.028, 'gothic', INK, 0.84, 0.2);
    full(c, pay, W, H * 0.825, H * 0.095, 'tuscan', RED, 0.6);
    type(c, i >= 13 ? 'At the sheriff’s' : 'Reward', W, H * 0.93, H * 0.036, 'slab', INK, 0.5, 0.3);
    dry(c, W, H, r);
  },
});

/** A printed bill: lines one under another, each [text, share of the height, face, red?]. */
const bill = (rows: [string, number, Face, boolean?][], shape: number, w: number, tone = '#e4d6b2', body = 0, mark?: (c: Ctx, W: number, H: number, y: number, h: number, r: R) => void, markH = 0): Painter => ({
  shape,
  w,
  paint: (c, W, H, r) => {
    sheet(c, W, H, r, tone);
    c.strokeStyle = INK;
    c.lineWidth = Math.max(1, W * 0.008);
    c.strokeRect(W * 0.05, H * 0.035, W * 0.9, H * 0.93);
    const sum = rows.reduce((s, q) => s + q[1], 0) + body + markH;
    const gap = (0.88 - sum) / (rows.length + 1);
    let y = 0.06 + gap * 0.5;
    rows.forEach(([t, h, face, red], i) => {
      if (t === '—') fancy(c, W, H * (y + h / 2), H * h * 0.4);
      else full(c, t, W, H * y, H * h, face, red ? RED : INK, 0.8);
      y += h + gap;
      if (i === 0 && mark) {
        mark(c, W, H, H * y, H * markH, r);
        y += markH;
      }
    });
    if (body) small(c, W * 0.13, H * y, W * 0.74, Math.max(2, Math.round((body * H) / Math.max(4, H * 0.026))), Math.max(4, H * 0.026), r);
    dry(c, W, H, r);
  },
});

// a few cuts a jobbing printer kept in a drawer
const steam: NonNullable<Parameters<typeof bill>[5]> = (c, W, _H, y, h) => {
  // a coach and two horses would be a smudge at this size: a wheel reads
  c.strokeStyle = INK;
  for (const [x, k] of [[0.3, 0.8], [0.68, 1]] as const) {
    const R = h * 0.42 * k;
    const cy = y + h - R;
    c.lineWidth = h * 0.06;
    c.beginPath();
    c.arc(W * x, cy, R, 0, 7);
    c.stroke();
    c.lineWidth = h * 0.03;
    c.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI;
      c.moveTo(W * x - Math.cos(a) * R, cy - Math.sin(a) * R);
      c.lineTo(W * x + Math.cos(a) * R, cy + Math.sin(a) * R);
    }
    c.stroke();
  }
  c.fillStyle = INK;
  c.beginPath();
  c.moveTo(W * 0.24, y);
  c.lineTo(W * 0.76, y);
  c.lineTo(W * 0.78, y + h * 0.16);
  c.lineTo(W * 0.72, y + h * 0.62);
  c.lineTo(W * 0.3, y + h * 0.62);
  c.lineTo(W * 0.22, y + h * 0.16);
  c.fill();
  c.fillStyle = '#e4d6b2';
  for (const x of [0.33, 0.47, 0.61]) c.fillRect(W * x, y + h * 0.17, W * 0.08, h * 0.2);
};
const pick: typeof steam = (c, W, _H, y, h) => {
  c.save();
  c.translate(W / 2, y + h / 2);
  for (const s of [-1, 1]) {
    c.save();
    c.scale(s, 1);
    c.rotate(0.75);
    c.fillStyle = INK;
    c.fillRect(-h * 0.035, -h * 0.5, h * 0.07, h);
    c.beginPath();
    c.moveTo(-h * 0.44, -h * 0.3);
    c.quadraticCurveTo(0, -h * 0.66, h * 0.44, -h * 0.3);
    c.quadraticCurveTo(0, -h * 0.5, -h * 0.44, -h * 0.3);
    c.fill();
    c.restore();
  }
  c.restore();
};
const horse: typeof steam = (c, W, _H, y, h) => {
  // a mare standing, in one cut
  const k = h / 60;
  c.save();
  c.translate(W / 2 - 38 * k, y);
  c.scale(k, k);
  c.fillStyle = INK;
  c.fill(new Path2D('M8 22C4 28 4 40 6 46L9 46C8 38 9 32 13 28C15 32 15 36 14 42L15 59L19 59L20 43L25 36C34 38 42 38 48 36L52 44L51 59L55 59L57 43L58 34C61 28 62 22 64 18L70 22L75 20L74 16L66 8L66 3L62 6C56 8 52 14 48 17C36 20 22 16 14 18C10 18 6 20 3 26L2 38L5 40C5 32 6 26 8 22Z'));
  c.restore();
};

/** Words sprayed or brushed through a cut plate on a crate: ink and nothing else. */
const stencil = (rows: string[], shape: number, w: number, ink = '#3a2416', mark?: 'arrow' | 'ring' | 'cross'): Painter => ({
  shape,
  w,
  fine: 0.7,
  paint: (c, W, H, r) => {
    const top = mark ? 0.3 : 0;
    if (mark === 'arrow') {
      c.fillStyle = ink;
      for (const x of [0.3, 0.7]) {
        c.beginPath();
        c.moveTo(W * x, 0);
        c.lineTo(W * x + H * 0.13, H * 0.13);
        c.lineTo(W * x + H * 0.045, H * 0.13);
        c.lineTo(W * x + H * 0.045, H * 0.27);
        c.lineTo(W * x - H * 0.045, H * 0.27);
        c.lineTo(W * x - H * 0.045, H * 0.13);
        c.lineTo(W * x - H * 0.13, H * 0.13);
        c.fill();
      }
    }
    const h = (1 - top) / rows.length;
    rows.forEach((t, i) => set(c, t, { x: W / 2, y: H * (top + h * i + h * 0.1), h: H * h * 0.8, max: W * 0.98, face: 'stencil', ink, gap: 0.16, squeeze: 1.3 }));
    // the bridges that held the plate together, and where the brush ran dry
    c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < rows.length; i++) {
      const y = H * (top + h * i + h * 0.5);
      for (let x = r() * 9; x < W; x += H * h * (0.36 + r() * 0.1)) c.fillRect(x, y - H * h * 0.5, Math.max(1.2, H * h * 0.035), H * h);
    }
    c.fillStyle = '#000';
    for (let i = 0; i < W * 0.5; i++) c.fillRect(r() * W, r() * H, 0.8 + r() * 1.6, 0.8 + r() * 1.4);
    c.globalCompositeOperation = 'source-over';
  },
});

/** A bottle's or a tin's paper: a band of colour, a name, a line under it. */
const label = (name: string, sub: string, bg: string, ink: string, band: string, shape = 0.8, w = 0.09, face: Face = 'tuscan'): Painter => ({
  shape,
  w,
  fine: 1.7,
  paint: (c, W, H, r) => {
    c.fillStyle = bg;
    c.fillRect(0, 0, W, H);
    c.fillStyle = band;
    c.fillRect(0, 0, W, H * 0.13);
    c.fillRect(0, H * 0.87, W, H * 0.13);
    c.strokeStyle = ink;
    c.lineWidth = Math.max(1, W * 0.02);
    c.strokeRect(W * 0.06, H * 0.17, W * 0.88, H * 0.66);
    set(c, name, { x: W / 2, y: H * 0.27, h: H * 0.24, max: W * 0.8, face, ink, gap: 0.1, squeeze: 1.4 });
    c.fillStyle = band;
    c.beginPath();
    c.arc(W / 2, H * 0.615, H * 0.07, 0, 7);
    c.fill();
    set(c, sub, { x: W / 2, y: H * 0.71, h: H * 0.075, max: W * 0.76, face: 'gothic', ink, gap: 0.2 });
    c.fillStyle = 'rgba(120,70,26,0.14)';
    for (let i = 0; i < 12; i++) c.fillRect(r() * W, r() * H, W * 0.2 * r(), H * 0.1 * r());
  },
});

// ------------------------------------------------------------ cards
const SUITS: Record<string, string> = {
  spade: 'M50 0C62 22 96 36 92 62C89 80 66 80 56 68C56 84 62 92 70 100L30 100C38 92 44 84 44 68C34 80 11 80 8 62C4 36 38 22 50 0Z',
  heart: 'M50 98C36 74 4 58 4 28C4 4 38 0 50 24C62 0 96 4 96 28C96 58 64 74 50 98Z',
  club: 'M50 0C70 0 80 20 68 38C88 30 102 46 96 64C90 80 66 82 56 66C56 84 62 92 70 100L30 100C38 92 44 84 44 66C34 82 10 80 4 64C-2 46 12 30 32 38C20 20 30 0 50 0Z',
  diamond: 'M50 0C62 22 74 36 90 50C74 64 62 78 50 100C38 78 26 64 10 50C26 36 38 22 50 0Z',
};
const card = (rank: string, suit: keyof typeof SUITS): Painter => ({
  shape: 0.7,
  w: 0.064,
  fine: 1.5,
  paint: (c, W, H) => {
    c.fillStyle = '#efe5cb';
    c.fillRect(0, 0, W, H);
    const ink = suit === 'heart' || suit === 'diamond' ? '#9a2018' : '#1c1614';
    c.strokeStyle = 'rgba(60,40,20,0.4)';
    c.lineWidth = 1;
    c.strokeRect(0.5, 0.5, W - 1, H - 1);
    const pip = (x: number, y: number, s: number) => {
      c.save();
      c.translate(x - s / 2, y - s / 2);
      c.scale(s / 100, s / 100);
      c.fillStyle = ink;
      c.fill(new Path2D(SUITS[suit]!));
      c.restore();
    };
    set(c, rank, { x: W * 0.17, y: H * 0.05, h: H * 0.15, max: W * 0.26, face: 'slab', ink });
    pip(W * 0.17, H * 0.27, W * 0.17);
    if (/[KQJ]/.test(rank)) {
      c.fillStyle = ink === '#1c1614' ? '#3a5a78' : '#b8862c';
      c.fillRect(W * 0.32, H * 0.12, W * 0.5, H * 0.76);
      c.fillStyle = '#9a2018';
      c.fillRect(W * 0.36, H * 0.46, W * 0.42, H * 0.08);
      c.fillStyle = '#efe5cb';
      c.beginPath();
      c.arc(W * 0.57, H * 0.3, W * 0.11, 0, 7);
      c.arc(W * 0.57, H * 0.7, W * 0.11, 0, 7);
      c.fill();
      pip(W * 0.45, H * 0.2, W * 0.12);
      pip(W * 0.69, H * 0.8, W * 0.12);
    } else pip(W * 0.58, H * 0.54, W * 0.46);
  },
});

/** What hangs in the place of Dandy Jim's poster until there is a murder to want him for (extras/index.ts). */
export const FARO_BILL = bill([['Faro', 0.2, 'tuscan', true], ['Nightly', 0.1, 'slab'], ['—', 0.04, 'slab'], ["On Mags's porch", 0.065, 'gothic'], ['J. Pettibone', 0.085, 'slab'], ['deals', 0.06, 'gothic'], ['All wagers', 0.08, 'tuscan']], 0.76, 0.43, '#e2d3ab');

export const PRINTS: Record<string, Painter> = {
  // the board outside the sheriff's: the bounties of data/quests.ts, by name and price
  'wanted-malone': wanted(13, 'Mule-Kick Malone', 'Enquire', 'Powder Boss', { hat: 'wide', hair: 'short', beard: 'full', collar: 'open' }, '#dec698', false),
  'wanted-voss': wanted(14, 'Iron Sergeant Voss', 'Enquire', 'Crowe’s Own', { hat: 'high', hair: 'short', collar: 'open' }, '#e6d8b4', false),
  'wanted-marshal': wanted(15, 'The Tin Marshal', 'Enquire', 'Tin Hand', { hat: 'flat', hair: 'short', collar: 'open' }, '#dfd0a8', false),
  'wanted-jim': wanted(0, 'Dandy Jim', '$40', 'Murder of Dep. A. Clay', { hat: 'bowler', hair: 'short', tash: 'thin', collar: 'tie' }, '#e2d3ab'),
  'wanted-kate': wanted(1, 'Coyote Kate', '$55', 'Graves, horses, one knife', { hat: 'wide', hair: 'braid', scarf: true, collar: 'open', wide: 0.92 }, '#dccba2'),
  'wanted-deacon': wanted(2, 'The Deacon', '$75', 'Trafficking in souls', { hat: 'flat', hair: 'long', beard: 'chin', collar: 'priest', wide: 0.95 }, '#e8dcbc'),
  'wanted-ezra': wanted(3, 'One-Eyed Ezra', '$90', 'Four stage drivers, unseen', { hat: 'none', hair: 'bald', patch: true, beard: 'full', collar: 'open', wide: 1.08 }, '#e6d8b4'),
  'wanted-hale': wanted(4, 'Three-Finger Hale', '$55', 'Tin Hand · shoots with the left', { hat: 'high', hair: 'short', tash: 'drooped', beard: 'stubble', collar: 'open' }, '#dfd0a8'),

  'bill-dance': bill([['The Brass Bell', 0.1, 'tuscan', true], ['Dance', 0.2, 'slab'], ['Saturday night', 0.075, 'slab'], ['—', 0.04, 'slab'], ['Fiddle & piano', 0.06, 'gothic'], ['Ladies free', 0.085, 'tuscan', true], ['Guns at the bar', 0.055, 'gothic']], 0.72, 0.4),
  'bill-stage': bill([['Overland Stage', 0.1, 'slab'], ['Fort Mercy', 0.12, 'tuscan', true], ['Daily at six', 0.08, 'slab'], ['Fare $4', 0.12, 'slab'], ['Walk the bad hills', 0.05, 'gothic']], 0.72, 0.4, '#e6dab8', 0, steam, 0.2),
  'bill-men': bill([['Men wanted', 0.16, 'slab'], ['Consolidated No. 1', 0.07, 'gothic'], ['$3 a day', 0.15, 'tuscan', true], ['Bring a lamp', 0.07, 'slab']], 0.72, 0.4, '#e0cfa4', 0.06, pick, 0.22),
  'bill-mare': bill([['Lost', 0.18, 'slab', true], ['Bay mare', 0.12, 'slab'], ['White off hind', 0.055, 'gothic'], ['$10', 0.13, 'tuscan', true], ['Ask at Reed’s', 0.06, 'slab']], 0.76, 0.34, '#e8ddc0', 0, horse, 0.22),
  'bill-notice': bill([['Notice', 0.17, 'slab'], ['—', 0.04, 'slab'], ['No shooting', 0.1, 'slab', true], ['on Main Street', 0.06, 'gothic'], ['before noon', 0.08, 'tuscan']], 0.78, 0.34, '#efe4c4', 0.2),
  'bill-auction': bill([['Auction', 0.17, 'tuscan', true], ['12 mules', 0.13, 'slab'], ['Sound of wind', 0.055, 'gothic'], ['1 blind', 0.09, 'slab'], ['Noon at the pens', 0.07, 'slab']], 0.72, 0.36, '#dfcda0', 0.12),
  'bill-tonic': bill([['Tonic', 0.2, 'tuscan', true], ['Restores the blood', 0.06, 'slab'], ['—', 0.04, 'slab'], ['Cures most', 0.11, 'slab'], ['50¢ a bottle', 0.09, 'tuscan']], 0.7, 0.32, '#dcd6b4', 0.18),
  'bill-land': bill([['Land', 0.2, 'slab'], ['640 acres', 0.1, 'tuscan', true], ['Some of it flat', 0.06, 'gothic'], ['See Whitcomb', 0.07, 'slab']], 0.8, 0.32, '#e8dcba', 0.24),
  scrap: {
    shape: 1.5,
    w: 0.24,
    paint: (c, W, H, r) => {
      // what is left when a bill is torn down
      c.beginPath();
      for (let i = 0; i <= 9; i++) c.lineTo((i / 9) * W, r() * H * 0.1);
      for (let i = 9; i >= 0; i--) c.lineTo((i / 9) * W, H * (0.45 + r() * 0.5));
      c.closePath();
      c.clip();
      sheet(c, W, H, r, '#d8c79c', 0.3);
      full(c, 'Reward', W, H * 0.14, H * 0.42, 'slab');
    },
  },
  news: {
    shape: 0.72,
    w: 0.36,
    paint: (c, W, H, r) => {
      sheet(c, W, H, r, '#e6dcc0', 0.2);
      full(c, 'Brasscap Bugle', W, H * 0.04, H * 0.085, 'tuscan', INK, 0.9);
      rule(c, W, H * 0.142, H * 0.005, 0.9);
      type(c, 'Friday · 5¢ · All that is fit and some that is not', W, H * 0.152, H * 0.018, 'gothic', INK, 0.86, 0.2);
      rule(c, W, H * 0.178, H * 0.003, 0.9);
      full(c, 'Shaft bell rings', W, H * 0.2, H * 0.06, 'slab', INK, 0.88);
      type(c, 'No man near the rope', W, H * 0.27, H * 0.028, 'gothic', INK, 0.8, 0.2);
      for (let i = 0; i < 3; i++) small(c, W * (0.06 + i * 0.3), H * (i === 1 ? 0.62 : 0.32), W * 0.27, i === 1 ? 14 : 26, H * 0.024, r);
      pick(c, W, H, H * 0.36, H * 0.2, r);
    },
  },
  // crates
  'st-merc': stencil(['Brasscap', 'Merc. Co.'], 1.7, 0.42),
  'st-fragile': stencil(['Glass', 'This side up'], 1.35, 0.4, '#3a2416', 'arrow'),
  'st-ammo': stencil(['.44 Cal.', '1000'], 1.7, 0.34),
  'st-dynamite': stencil(['Danger', 'Dynamite'], 1.8, 0.42, '#7a1c12'),
  'st-peaches': stencil(['Peaches', '4 doz'], 1.8, 0.4),
  'st-mercy': stencil(['Fort Mercy', 'U.S.'], 1.6, 0.42),
  'st-mine': stencil(['Consolidated', 'No. 1'], 2.0, 0.44),
  'st-flour': stencil(['Mesa Mills', '100 lb'], 1.25, 0.26, '#2c4a5a'),
  'st-nails': stencil(['Nails', '10 D'], 1.4, 0.24),
  'st-rail': stencil(['B. & S. R.R.'], 4.6, 0.5),
  'st-coffee': stencil(['Coffee', 'Fresh roast'], 1.5, 0.3, '#4a2412'),
  // bottles and tins
  'lb-rye': label('Rye', 'Six years old', '#e6d6a8', '#2a160e', '#7a1c14'),
  'lb-whiskey': label('Old Drift', 'Whiskey', '#1e1814', '#e0b45a', '#b8862c'),
  'lb-bitters': label('Bitters', 'For the stomach', '#dcd0a4', '#1e3a2c', '#2c5a40'),
  'lb-gin': label('Gin', 'Clear as day', '#e8e2cc', '#1c3650', '#3a6a8c'),
  'lb-peaches': label('Peaches', 'In syrup', '#e8c878', '#7a2414', '#c8622c', 1.5, 0.12, 'slab'),
  'lb-beans': label('Beans', 'With pork', '#b8301c', '#f4e4b4', '#e0b45a', 1.5, 0.12, 'slab'),
  'lb-coffee': label('Coffee', 'Ground', '#5a2c18', '#f0d8a0', '#2c1810', 1.4, 0.13, 'slab'),
  'lb-tomato': label('Tomatoes', 'Solid pack', '#e6dcbc', '#8a1c14', '#3c6a34', 1.5, 0.12, 'slab'),
  'lb-powder': label('Powder', 'Keep dry', '#1c1a18', '#e8dcb8', '#8a2418', 1.4, 0.13, 'slab'),
  // a hand somebody left
  'card-as': card('A', 'spade'),
  'card-ac': card('A', 'club'),
  'card-8s': card('8', 'spade'),
  'card-8c': card('8', 'club'),
  'card-qh': card('Q', 'heart'),
  'card-kd': card('K', 'diamond'),
  'card-7h': card('7', 'heart'),
  'card-jd': card('J', 'diamond'),
  'card-back': {
    shape: 0.7,
    w: 0.064,
    fine: 1.5,
    paint: (c, W, H) => {
      c.fillStyle = '#efe5cb';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#8a2018';
      c.fillRect(W * 0.08, H * 0.06, W * 0.84, H * 0.88);
      c.strokeStyle = '#efd9b0';
      c.lineWidth = Math.max(0.7, W * 0.02);
      c.beginPath();
      for (let i = -8; i < 16; i++) {
        c.moveTo(W * (0.08 + i * 0.12), H * 0.06);
        c.lineTo(W * (0.08 + i * 0.12) + H * 0.88, H * 0.94);
        c.moveTo(W * (0.08 + i * 0.12), H * 0.94);
        c.lineTo(W * (0.08 + i * 0.12) + H * 0.88, H * 0.06);
      }
      c.stroke();
    },
  },
  clock: {
    shape: 1,
    w: 0.3,
    paint: (c, W, H) => {
      c.beginPath();
      c.arc(W / 2, H / 2, W * 0.49, 0, 7);
      c.fillStyle = '#ece0c0';
      c.fill();
      c.strokeStyle = INK;
      c.lineWidth = W * 0.02;
      c.stroke();
      for (let i = 0; i < 12; i++) {
        c.save();
        c.translate(W / 2, H / 2);
        c.rotate((i / 12) * Math.PI * 2);
        c.fillStyle = INK;
        c.fillRect(-W * (i % 3 ? 0.01 : 0.022), -W * 0.45, W * (i % 3 ? 0.02 : 0.044), W * (i % 3 ? 0.08 : 0.11));
        c.restore();
      }
      // it stopped at seven minutes to six
      for (const [a, l, w] of [[5.88 / 12, 0.26, 0.035], [53 / 60, 0.37, 0.022]] as const) {
        c.save();
        c.translate(W / 2, H / 2);
        c.rotate(a * Math.PI * 2);
        c.fillStyle = INK;
        c.beginPath();
        c.moveTo(-W * w, W * 0.05);
        c.lineTo(0, -W * l);
        c.lineTo(W * w, W * 0.05);
        c.fill();
        c.restore();
      }
    },
  },
};

/** Replaces the original Bugle cell at both copies in town. */
export function frontPage(text: { headline: string; left: string; right: string }, cut: CanvasImageSource): Painter['paint'] {
  return (c, W, H, r) => {
    sheet(c, W, H, r, '#e6dcc0', 0.2);
    full(c, 'Brasscap Bugle', W, H * 0.045, H * 0.086, 'tuscan', INK, 0.9);
    rule(c, W, H * 0.151, H * 0.006, 0.9);
    full(c, text.headline, W, H * 0.176, H * 0.054, 'slab', INK, 0.9);
    c.save();
    c.globalCompositeOperation = 'multiply';
    c.drawImage(cut, W * 0.05, H * 0.26, W * 0.9, W * 0.6);
    c.restore();
    rule(c, W, H * 0.708, H * 0.004, 0.9);
    [text.left, text.right].forEach((column, i) => {
      let line = '', y = H * 0.735;
      const put = () => {
        set(c, line, { x: W * (0.27 + 0.46 * i), y, h: H * 0.032, max: W * 0.42, face: 'slab', ink: INK, gap: 0.05 });
        y += H * 0.051;
      };
      for (const word of column.split(' ')) {
        if (line && line.length + word.length >= 13) { put(); line = ''; }
        line += (line ? ' ' : '') + word;
      }
      if (line) put();
    });
  };
}
