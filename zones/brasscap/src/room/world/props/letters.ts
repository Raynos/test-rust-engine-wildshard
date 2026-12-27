// The game's own wood type: every capital, figure and mark drawn here from stems, slabs and bowls,
// so a sign, a poster and a crate read the same on every phone and no font is downloaded or owed for.
// A glyph is shapes in a box 100 high, y down, drawn at any width. Four faces off one skeleton:
//   slab     a shop front's Egyptian, square feet
//   tuscan   the show face: split feet and a spur at the waist
//   gothic   no feet: the small lines
//   stencil  a slab cut through with bridges, for crates

export type Face = 'slab' | 'tuscan' | 'gothic' | 'stencil';

export interface Glyph {
  w: number;
  /** Filled even-odd one after another; `s` is stroked that thick instead. */
  d: { p: string; s?: number }[];
}

interface Cut {
  /** Stem, hairline, slab height, how far a slab stands out. */
  T: number;
  t: number;
  s: number;
  o: number;
  face: Face;
}
const CUTS: Record<Face, Cut> = {
  slab: { T: 20, t: 12, s: 12, o: 7, face: 'slab' },
  tuscan: { T: 19, t: 10, s: 12, o: 8, face: 'tuscan' },
  gothic: { T: 16, t: 14, s: 0, o: 0, face: 'gothic' },
  stencil: { T: 20, t: 14, s: 13, o: 6, face: 'stencil' },
};

const f = (n: number) => Math.round(n * 10) / 10;
const poly = (...q: number[]) => {
  let p = `M${f(q[0]!)} ${f(q[1]!)}`;
  for (let i = 2; i < q.length; i += 2) p += `L${f(q[i]!)} ${f(q[i + 1]!)}`;
  return `${p}Z`;
};
const box = (x: number, y: number, w: number, h: number) => poly(x, y, x + w, y, x + w, y + h, x, y + h);

/** One foot of a stem: at height y, growing `dir` (1 down from the top of it, -1 up from its foot). */
function foot(c: Cut, x: number, y: number, dir: 1 | -1, w = c.T, left = c.o, right = c.o): string {
  const { s } = c;
  if (!s) return '';
  const a = x - left;
  const b = x + w + right;
  if (c.face === 'tuscan') {
    const m = x + w / 2;
    return `M${f(a)} ${f(y)}Q${f(m - w * 0.2)} ${f(y + dir * s * 0.2)} ${f(m)} ${f(y + dir * s * 0.75)}Q${f(m + w * 0.2)} ${f(y + dir * s * 0.2)} ${f(b)} ${f(y)}Q${f(x + w)} ${f(y + dir * s * 1.1)} ${f(x + w)} ${f(y + dir * s * 2.3)}L${f(x)} ${f(y + dir * s * 2.3)}Q${f(x)} ${f(y + dir * s * 1.1)} ${f(a)} ${f(y)}Z`;
  }
  const y1 = y + dir * s;
  const y2 = y1 + dir * 5;
  return `M${f(a)} ${f(y)}L${f(b)} ${f(y)}L${f(b)} ${f(y1)}Q${f(x + w)} ${f(y1)} ${f(x + w)} ${f(y2)}L${f(x)} ${f(y2)}Q${f(x)} ${f(y1)} ${f(a)} ${f(y1)}Z`;
}

function make(ch: string, c: Cut): Glyph {
  const { T, t, s, o } = c;
  const d: Glyph['d'] = [];
  const add = (p: string, sw?: number) => p && d.push({ p, s: sw });
  const tuscan = c.face === 'tuscan';
  const stem = (x: number, w = T, top = true, bot = true, y0 = 0, y1 = 100) => {
    const cutT = tuscan && top ? s * 0.8 : 0;
    const cutB = tuscan && bot ? s * 0.8 : 0;
    add(box(x, y0 + cutT, w, y1 - y0 - cutT - cutB));
    if (top) add(foot(c, x, y0, 1, w));
    if (bot) add(foot(c, x, y1, -1, w));
    if (tuscan && w > 12) add(poly(x + 1, 41, x - 6, 50, x + 1, 59, x + w - 1, 59, x + w + 6, 50, x + w - 1, 41));
  };
  /** A bar to the right with a beak on its end. */
  const arm = (x0: number, x1: number, y: number, up: number, down: number, h = t) => {
    add(box(x0, y, x1 - x0, h));
    const b = Math.max(6, t * 0.75);
    if (s && up) add(poly(x1 - b, y + 1, x1 - b * 0.55, y - up, x1, y - up, x1, y + 1));
    if (s && down) add(poly(x1 - b, y + h - 1, x1 - b * 0.55, y + h + down, x1, y + h + down, x1, y + h - 1));
  };
  /** The right half of a bowl from (x0, y0) to (x1, y1), its flat side open. */
  const bowl = (x0: number, x1: number, y0: number, y1: number, th = T, h = t) => {
    const m = (y0 + y1) / 2;
    const rx = Math.min(x1 - x0, (y1 - y0) * 0.62);
    const xm = x1 - rx;
    const k = 0.62;
    const ry = (y1 - y0) / 2;
    const ix = x1 - th;
    const ir = ix - xm;
    const iy = ry - h;
    add(
      `M${f(x0)} ${f(y0)}L${f(xm)} ${f(y0)}C${f(xm + rx * k)} ${f(y0)} ${f(x1)} ${f(m - ry * (1 - k))} ${f(x1)} ${f(m)}C${f(x1)} ${f(m + ry * (1 - k))} ${f(xm + rx * k)} ${f(y1)} ${f(xm)} ${f(y1)}L${f(x0)} ${f(y1)}Z` +
        `M${f(x0)} ${f(y0 + h)}L${f(xm)} ${f(y0 + h)}C${f(xm + ir * k)} ${f(y0 + h)} ${f(ix)} ${f(m - iy * (1 - k))} ${f(ix)} ${f(m)}C${f(ix)} ${f(m + iy * (1 - k))} ${f(xm + ir * k)} ${f(y1 - h)} ${f(xm)} ${f(y1 - h)}L${f(x0)} ${f(y1 - h)}Z`,
    );
  };
  const oval = (x0: number, x1: number, y0: number, y1: number, k: number) => {
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const rx = (x1 - x0) / 2;
    const ry = (y1 - y0) / 2;
    const a = rx * k;
    const b = ry * k;
    return `M${f(cx)} ${f(y0)}C${f(cx + a)} ${f(y0)} ${f(x1)} ${f(cy - b)} ${f(x1)} ${f(cy)}C${f(x1)} ${f(cy + b)} ${f(cx + a)} ${f(y1)} ${f(cx)} ${f(y1)}C${f(cx - a)} ${f(y1)} ${f(x0)} ${f(cy + b)} ${f(x0)} ${f(cy)}C${f(x0)} ${f(cy - b)} ${f(cx - a)} ${f(y0)} ${f(cx)} ${f(y0)}Z`;
  };
  const ring = (x0: number, x1: number, y0 = 0, y1 = 100, th = T, h = t) => add(oval(x0, x1, y0, y1, 0.66) + oval(x0 + th, x1 - th, y0 + h, y1 - h, 0.62));
  const diag = (x0: number, y0: number, x1: number, y1: number, w: number) => add(poly(x0, y0, x0 + w, y0, x1 + w, y1, x1, y1));
  /** A ring open on the right between two heights, for C and G. */
  const open = (x1: number, lo: number, hi: number) => {
    const m = x1 * 0.5;
    add(
      `M${f(m)} 0C${f(m * 0.32)} 0 0 18 0 50C0 82 ${f(m * 0.32)} 100 ${f(m)} 100L${f(m)} ${f(100 - t)}C${f(T + 2)} ${f(100 - t)} ${f(T)} 76 ${f(T)} 50C${f(T)} 24 ${f(T + 2)} ${f(t)} ${f(m)} ${f(t)}Z`,
    );
    const e = x1 - T * 0.82;
    add(`M${f(m)} 0C${f(m + (x1 - m) * 0.62)} 0 ${f(x1)} ${f(lo * 0.42)} ${f(x1)} ${f(lo)}L${f(e)} ${f(lo)}C${f(e)} ${f(lo * 0.6)} ${f(m + (e - m) * 0.7)} ${f(t)} ${f(m)} ${f(t)}Z`);
    if (hi < 100) add(`M${f(m)} 100C${f(m + (x1 - m) * 0.62)} 100 ${f(x1)} ${f(100 - (100 - hi) * 0.42)} ${f(x1)} ${f(hi)}L${f(e)} ${f(hi)}C${f(e)} ${f(100 - (100 - hi) * 0.6)} ${f(m + (e - m) * 0.7)} ${f(100 - t)} ${f(m)} ${f(100 - t)}Z`);
    if (s) add(poly(x1 - 6, 2, x1, 2, x1, lo, x1 - 6, lo));
  };
  const sw = T * 0.84;
  const h0 = sw / 2;
  const ess = (w: number, y0 = 0, y1 = 100) => {
    const l = h0;
    const r = w - h0;
    const y = (q: number) => f(y0 + h0 + ((q - 8) / 84) * (y1 - y0 - sw));
    add(`M${f(r)} ${y(29)}C${f(r)} ${y(15)} ${f(w * 0.74)} ${y(8)} ${f(w / 2)} ${y(8)}C${f(w * 0.24)} ${y(8)} ${f(l)} ${y(15)} ${f(l)} ${y(29)}C${f(l)} ${y(43)} ${f(w * 0.28)} ${y(45)} ${f(w / 2)} ${y(50)}C${f(w * 0.74)} ${y(55)} ${f(r)} ${y(58)} ${f(r)} ${y(72)}C${f(r)} ${y(87)} ${f(w * 0.76)} ${y(92)} ${f(w / 2)} ${y(92)}C${f(w * 0.24)} ${y(92)} ${f(l)} ${y(86)} ${f(l)} ${y(71)}`, sw);
    if (s) {
      add(poly(w - 6, y0 + 1, w, y0 + 1, w, y0 + 31, w - 6, y0 + 31));
      add(poly(0, y1 - 31, 6, y1 - 31, 6, y1 - 1, 0, y1 - 1));
    }
  };
  let w = 60;
  const B = 24; // how far a beak stands
  switch (ch) {
    case 'A': {
      w = 84;
      const m = w / 2;
      diag(m - T * 0.62, 0, o + 2, 100, t * 1.05);
      diag(m - T * 0.5, 0, w - T - o, 100, T * 1.05);
      add(box(o + 16, 62, w - 2 * o - 34, t * 0.9));
      if (s) {
        add(foot(c, o + 1, 100, -1, t * 1.1, o, o));
        add(foot(c, w - T - o, 100, -1, T, o, o));
      }
      break;
    }
    case 'B':
      w = 72;
      stem(o);
      bowl(o + T - 1, w - 3, 0, 52, T, t);
      bowl(o + T - 1, w, 47, 100, T, t);
      break;
    case 'C':
      w = 70;
      open(w, 32, 68);
      break;
    case 'D':
      w = 76;
      stem(o);
      bowl(o + T - 1, w, 0, 100, T, t);
      break;
    case 'E':
      w = 68;
      stem(o);
      arm(o + T - 1, w - 3, 0, 0, B * 0.75);
      arm(o + T - 1, w - 14, 50 - t / 2, B * 0.42, B * 0.42);
      arm(o + T - 1, w, 100 - t, B * 0.85, 0);
      break;
    case 'F':
      w = 64;
      stem(o);
      arm(o + T - 1, w, 0, 0, B * 0.85);
      arm(o + T - 1, w - 12, 50 - t / 2, B * 0.42, B * 0.42);
      break;
    case 'G':
      w = 78;
      open(w - 5, 32, 100);
      add(`M36 100C52 100 60 97 ${f(w - 5 - T)} 88L${f(w - 5)} 100L${f(w - 5)} 54L${f(w - 5 - T)} 54L${f(w - 5 - T)} 80C58 ${f(100 - t)} 48 ${f(100 - t)} 36 ${f(100 - t)}Z`);
      add(box(w - 5 - T - o, 52, T + o + 5, s || t));
      break;
    case 'H':
      w = 84;
      stem(o);
      stem(w - T - o);
      add(box(o + T - 1, 50 - t / 2, w - 2 * T - 2 * o + 2, t));
      break;
    case 'I':
      w = T + 2 * o;
      stem(o);
      break;
    case 'J':
      w = 58;
      stem(w - T - o, T, true, false, 0, 68);
      add(`M${f(w - o)} 66C${f(w - o)} 90 ${f(w * 0.68)} 100 ${f(w * 0.4)} 100C12 100 0 90 0 68L${f(T * 0.8)} 68C${f(T * 0.8)} 82 20 ${f(100 - t)} ${f(w * 0.36)} ${f(100 - t)}C${f(w * 0.52)} ${f(100 - t)} ${f(w - T - o)} 86 ${f(w - T - o)} 66Z`);
      break;
    case 'K':
      w = 82;
      stem(o);
      diag(w - o - t * 1.3 - 4, 0, o + T - 2, 62, t * 1.2);
      diag(o + T + 8, 42, w - T - o - 1, 100, T * 1.05);
      if (s) {
        add(foot(c, w - o - t * 1.3 - 5, 0, 1, t * 1.2, o, o - 2));
        add(foot(c, w - T - o, 100, -1, T, o - 1, o));
      }
      break;
    case 'L':
      w = 64;
      stem(o);
      arm(o + T - 1, w, 100 - t, B, 0);
      break;
    case 'M': {
      w = 104;
      const m = w / 2;
      stem(o, t, true, true);
      stem(w - T - o);
      diag(o + 1, 0, m - T * 0.55, 92, T * 1.05);
      diag(w - o - t - 2, 0, m - t * 0.4, 92, t * 1.05);
      break;
    }
    case 'N':
      w = 84;
      stem(o, t, true, true);
      stem(w - t - o, t, true, false);
      diag(o + 1, 0, w - o - T * 1.12, 100, T * 1.12);
      break;
    case 'O':
    case 'Q':
      w = 78;
      ring(0, w);
      if (ch === 'Q') diag(w * 0.42, 64, w * 0.74, 114, T * 0.95);
      break;
    case 'P':
      w = 70;
      stem(o);
      bowl(o + T - 1, w, 0, 57, T, t);
      break;
    case 'R':
      w = 80;
      stem(o);
      bowl(o + T - 1, w - 8, 0, 54, T, t);
      diag(o + T + 10, 48, w - T - o, 100, T * 1.04);
      if (s) add(foot(c, w - T - o, 100, -1, T, 1, o));
      break;
    case 'S':
      w = 64;
      ess(w);
      break;
    case 'T':
      w = 74;
      stem((w - T) / 2, T, false, true);
      add(box(2, 0, w - 4, t));
      if (s) {
        add(poly(0, 0, 9, 0, 9, t, 5, t + B * 0.8, 0, t + B * 0.8));
        add(poly(w, 0, w - 9, 0, w - 9, t, w - 5, t + B * 0.8, w, t + B * 0.8));
      }
      break;
    case 'U':
      w = 80;
      stem(o, T, true, false, 0, 66);
      stem(w - t - o, t, true, false, 0, 66);
      add(`M${f(o)} 64C${f(o)} 90 ${f(w * 0.3)} 100 ${f(w / 2 + 1)} 100C${f(w * 0.76)} 100 ${f(w - o)} 90 ${f(w - o)} 64L${f(w - o - t)} 64C${f(w - o - t)} 84 ${f(w * 0.68)} ${f(100 - t)} ${f(w / 2 + 3)} ${f(100 - t)}C${f(w * 0.42)} ${f(100 - t)} ${f(o + T)} 84 ${f(o + T)} 64Z`);
      break;
    case 'V':
    case 'W': {
      w = ch === 'V' ? 82 : 116;
      const v = (x: number, m: number, x2: number) => {
        diag(x, 0, m - T * 0.5, 100, T * 1.05);
        diag(x2, 0, m - t * 0.3, 100, t * 1.05);
      };
      if (ch === 'V') v(o, w / 2, w - o - t);
      else {
        v(o, w * 0.33, w * 0.5 - t * 0.2);
        v(w * 0.5 - T * 0.45, w * 0.7, w - o - t);
      }
      if (s) {
        add(foot(c, o, 0, 1, T, o, o));
        add(foot(c, w - o - t, 0, 1, t, o, o));
      }
      break;
    }
    case 'X':
      w = 82;
      diag(o + 1, 0, w - T - o - 1, 100, T * 1.05);
      diag(w - o - t - 5, 0, o + 5, 100, t * 1.1);
      if (s) {
        add(foot(c, o + 1, 0, 1));
        add(foot(c, w - o - t - 5, 0, 1, t));
        add(foot(c, o + 5, 100, -1, t));
        add(foot(c, w - T - o - 1, 100, -1));
      }
      break;
    case 'Y':
      w = 80;
      diag(o, 0, w / 2 - T * 0.5, 56, T * 1.02);
      diag(w - o - t, 0, w / 2 - t * 0.25, 56, t * 1.05);
      stem((w - T) / 2, T, false, true, 50, 100);
      if (s) {
        add(foot(c, o, 0, 1));
        add(foot(c, w - o - t, 0, 1, t));
      }
      break;
    case 'Z':
      w = 68;
      add(box(2, 0, w - 4, t));
      add(box(0, 100 - t, w, t));
      diag(w - 4 - T * 1.15, 0, 1, 100, T * 1.15);
      if (s) {
        add(poly(2, 0, 10, 0, 10, t, 6, t + B * 0.7, 2, t + B * 0.7));
        add(poly(w, 100, w - 9, 100, w - 9, 100 - t, w - 5, 100 - t - B * 0.75, w, 100 - t - B * 0.75));
      }
      break;
    case '0':
      w = 66;
      ring(0, w, 0, 100, T * 0.95, t);
      break;
    case '1':
      w = 46;
      stem(16, T, false, true);
      add(poly(18, 0, 34, 0, 34, 16, 18, 22, 4, 26, 4, 17));
      break;
    case '2':
      w = 64;
      add(`M${f(h0)} 31C${f(h0)} 16 ${f(w * 0.24)} ${f(h0)} ${f(w * 0.48)} ${f(h0)}C${f(w * 0.76)} ${f(h0)} ${f(w - h0)} 14 ${f(w - h0)} 30C${f(w - h0)} 54 ${f(w * 0.3)} 66 ${f(h0 + 3)} ${f(97 - t)}`, sw);
      add(box(0, 98 - t, w, t + 2));
      if (s) add(poly(w, 100, w - 8, 100, w - 8, 98 - t, w - 5, 100 - t - B * 0.7, w, 100 - t - B * 0.7));
      break;
    case '3':
      w = 62;
      add(`M${f(h0)} 25C${f(h0 + 2)} 13 ${f(w * 0.3)} ${f(h0)} ${f(w * 0.48)} ${f(h0)}C${f(w * 0.75)} ${f(h0)} ${f(w - h0 - 3)} 13 ${f(w - h0 - 3)} 28C${f(w - h0 - 3)} 42 ${f(w * 0.7)} 48 ${f(w * 0.4)} 48C${f(w * 0.75)} 48 ${f(w - h0)} 55 ${f(w - h0)} 71C${f(w - h0)} 86 ${f(w * 0.76)} ${f(100 - h0)} ${f(w * 0.47)} ${f(100 - h0)}C${f(w * 0.26)} ${f(100 - h0)} ${f(h0)} 87 ${f(h0)} 74`, sw);
      break;
    case '4':
      w = 68;
      stem(w - T - 12, T, false, true);
      diag(w - T - 14, 0, 0, 66, t * 1.2);
      add(box(0, 62, w, t));
      break;
    case '5':
      w = 62;
      add(box(8, 0, w - 13, t + 2));
      add(box(8, 0, t * 0.95, 50));
      add(`M${f(8 + t * 0.4)} 48C${f(w * 0.3)} 38 ${f(w * 0.42)} 37 ${f(w * 0.5)} 37C${f(w * 0.78)} 37 ${f(w - h0)} 48 ${f(w - h0)} 66C${f(w - h0)} 84 ${f(w * 0.78)} ${f(100 - h0)} ${f(w * 0.47)} ${f(100 - h0)}C${f(w * 0.26)} ${f(100 - h0)} ${f(h0)} 88 ${f(h0)} 76`, sw);
      break;
    case '6':
    case '9': {
      w = 64;
      const y = (q: number) => f(ch === '6' ? q : 100 - q);
      const x = (q: number) => f(ch === '6' ? q : w - q);
      add(ch === '6' ? oval(0, w, 38, 100, 0.62) + oval(T * 0.9, w - T * 0.9, 38 + t, 100 - t, 0.6) : oval(0, w, 0, 62, 0.62) + oval(T * 0.9, w - T * 0.9, t, 62 - t, 0.6));
      add(`M${x(h0)} ${y(68)}C${x(h0)} ${y(30)} ${x(w * 0.24)} ${y(h0)} ${x(w * 0.54)} ${y(h0)}C${x(w * 0.72)} ${y(h0)} ${x(w - h0)} ${y(13)} ${x(w - h0 - 1)} ${y(24)}`, sw);
      break;
    }
    case '7':
      w = 62;
      add(box(0, 0, w, t + 2));
      diag(w - T * 1.1, t, w * 0.22, 100, T * 1.12);
      if (s) add(poly(0, 0, 8, 0, 8, t, 5, t + B * 0.8, 0, t + B * 0.8));
      break;
    case '8':
      w = 64;
      add(oval(3, w - 3, 0, 52, 0.62) + oval(3 + T * 0.86, w - 3 - T * 0.86, t, 52 - t, 0.6));
      add(oval(0, w, 46, 100, 0.62) + oval(T * 0.9, w - T * 0.9, 46 + t, 100 - t, 0.6));
      break;
    case '&':
      w = 82;
      add(`M${f(w - 9)} ${f(100 - h0)}C${f(w * 0.66)} ${f(100 - h0)} ${f(w * 0.34)} 56 ${f(w * 0.26)} 38C${f(w * 0.16)} 18 ${f(w * 0.28)} ${f(h0)} ${f(w * 0.43)} ${f(h0)}C${f(w * 0.62)} ${f(h0)} ${f(w * 0.68)} 28 ${f(w * 0.46)} 42C${f(w * 0.22)} 54 ${f(h0)} 60 ${f(h0)} 76C${f(h0)} 90 ${f(w * 0.2)} ${f(100 - h0)} ${f(w * 0.36)} ${f(100 - h0)}C${f(w * 0.62)} ${f(100 - h0)} ${f(w * 0.78)} 78 ${f(w * 0.8)} 52`, sw * 0.86);
      add(box(w * 0.66, 46, w * 0.32, t * 0.8));
      break;
    case '$':
      w = 64;
      ess(w, 8, 92);
      add(box(w / 2 - 4, -4, 8, 108));
      break;
    case '¢':
      w = 48;
      add(`M${f(w - 7)} 44C${f(w - 9)} 34 34 30 26 30C12 30 8 40 8 54C8 68 14 78 26 78C36 78 40 72 ${f(w - 6)} 64`, 12);
      add(box(w / 2 - 3, 18, 6, 72));
      break;
    case '.':
      w = 18;
      add(box(0, 82, 18, 18));
      break;
    case ',':
      w = 18;
      add(poly(0, 82, 18, 82, 18, 98, 6, 116, 0, 112, 6, 100, 0, 100));
      break;
    case "'":
    case '’':
      w = 17;
      add(poly(0, 0, 17, 0, 17, 16, 6, 36, 0, 32, 5, 18, 0, 18));
      break;
    case '"':
      w = 38;
      add(poly(0, 0, 15, 0, 11, 32, 4, 32));
      add(poly(22, 0, 37, 0, 33, 32, 26, 32));
      break;
    case '-':
      w = 34;
      add(box(0, 46, 34, t));
      break;
    case '—':
    case '–':
      w = 64;
      add(box(0, 47, 64, t * 0.8));
      break;
    case '·':
    case '•':
      w = 20;
      add(poly(10, 40, 20, 50, 10, 60, 0, 50));
      break;
    case ':':
      w = 18;
      add(box(0, 30, 18, 18));
      add(box(0, 80, 18, 18));
      break;
    case '!':
      w = 22;
      add(poly(0, 0, 22, 0, 15, 66, 7, 66));
      add(box(2, 80, 18, 18));
      break;
    case '?':
      w = 56;
      add(`M${f(h0)} 28C${f(h0)} 14 ${f(w * 0.28)} ${f(h0)} ${f(w * 0.5)} ${f(h0)}C${f(w * 0.8)} ${f(h0)} ${f(w - h0)} 14 ${f(w - h0)} 28C${f(w - h0)} 46 ${f(w * 0.5)} 46 ${f(w * 0.5)} 68`, sw);
      add(box(w * 0.5 - 9, 80, 18, 18));
      break;
    case '/':
      w = 44;
      diag(32, 0, 0, 100, 12);
      break;
    case '%':
      w = 90;
      add(oval(0, 36, 0, 46, 0.6) + oval(11, 25, 9, 37, 0.6));
      add(oval(54, 90, 54, 100, 0.6) + oval(65, 79, 63, 91, 0.6));
      diag(66, 0, 14, 100, 10);
      break;
    case '(':
    case ')':
      w = 26;
      add(ch === '(' ? 'M26 0C-8 26 -8 74 26 100L26 92C8 70 8 30 26 8Z' : 'M0 0C34 26 34 74 0 100L0 92C18 70 18 30 0 8Z');
      break;
    case '★':
      w = 80;
      add(Array.from({ length: 10 }, (_, i) => {
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const r = i % 2 ? 17 : 42;
        return `${i ? 'L' : 'M'}${f(40 + Math.cos(a) * r)} ${f(52 + Math.sin(a) * r)}`;
      }).join('') + 'Z');
      break;
    case '☞':
      // a pointing hand, as printers had
      w = 104;
      add('M0 30L22 30L22 84L0 84ZM26 34L46 28C52 14 60 16 58 30L98 30C106 30 106 43 98 43L68 43C76 43 76 55 68 55C74 56 73 67 66 67C70 69 69 79 60 79L40 80L26 80Z');
      break;
    default:
      w = 34;
  }
  return { w, d };
}

const made = new Map<string, Glyph>();
export function glyph(ch: string, face: Face): Glyph {
  const k = face + ch;
  let g = made.get(k);
  if (!g) made.set(k, (g = make(ch, CUTS[face])));
  return g;
}

/** How long a line is, for letters 100 high at `squeeze` of their width, with `gap` between. */
export function lineWidth(text: string, face: Face, gap = 12, squeeze = 1): number {
  let w = 0;
  for (const ch of text) w += glyph(ch, face).w * squeeze + gap;
  return Math.max(0, w - gap);
}

const paths = new Map<string, { p: Path2D; s?: number }[]>();
function drawn(ch: string, face: Face): { p: Path2D; s?: number }[] {
  const k = face + ch;
  let l = paths.get(k);
  if (!l) paths.set(k, (l = glyph(ch, face).d.filter((q) => q.p).map((q) => ({ p: new Path2D(q.p), s: q.s }))));
  return l;
}

export interface Line {
  /** Middle of the line, and its top. */
  x: number;
  y: number;
  /** Letter height. */
  h: number;
  /** Longest it may be: the letters are squeezed to fit, then made smaller. */
  max: number;
  face: Face;
  ink: string;
  /** Between letters, of their height. */
  gap?: number;
  align?: 'middle' | 'left';
  /** Letters wider or narrower than they are cut. */
  squeeze?: number;
  /** Set each letter higher or lower: along an arch, `rise` of its height at the ends. */
  arch?: number;
  /** Draw it this way instead of plain ink (a shade, an outline). */
  shade?: { ink: string; dx: number; dy: number; steps: number };
  outline?: { ink: string; w: number };
  /** Worn: letters lose bits (0..1). */
  jitter?: number;
}

/** Set a line of type. Returns how long it came out. */
export function set(ctx: CanvasRenderingContext2D, text: string, o: Line): number {
  if (typeof Path2D === 'undefined') return 0;
  const T = text.toUpperCase();
  const gap = (o.gap ?? 0.12) * 100;
  let q = o.squeeze ?? 1;
  let h = o.h;
  let w = (lineWidth(T, o.face, gap, q) * h) / 100;
  if (w > o.max) {
    // narrow it a little first, as a printer took a thinner fount, then set it smaller
    q *= Math.max(0.7, o.max / w);
    w = (lineWidth(T, o.face, gap, q) * h) / 100;
    if (w > o.max) {
      h *= o.max / w;
      w = o.max;
    }
  }
  const x0 = o.align === 'left' ? o.x : o.x - w / 2;
  const y0 = o.y + (o.h - h) / 2;
  const k = h / 100;
  const pass = (ink: string, dx: number, dy: number, grow: number) => {
    let x = x0;
    ctx.fillStyle = ink;
    ctx.strokeStyle = ink;
    for (const ch of T) {
      const g = glyph(ch, o.face);
      const gw = g.w * q * k;
      const mid = (x + gw / 2 - (x0 + w / 2)) / (w / 2 || 1);
      const lift = o.arch ? o.arch * h * mid * mid : 0;
      ctx.save();
      ctx.translate(x + dx, y0 + dy + lift);
      if (o.arch) ctx.rotate(Math.atan((2 * o.arch * h * mid) / (w / 2)));
      ctx.scale(k * q, k);
      for (const p of drawn(ch, o.face)) {
        if (p.s) {
          ctx.lineWidth = p.s + (grow * 2) / k;
          ctx.stroke(p.p);
        } else {
          ctx.fill(p.p, 'evenodd');
          if (grow) {
            ctx.lineWidth = (grow * 2) / k;
            ctx.stroke(p.p);
          }
        }
      }
      ctx.restore();
      x += gw + gap * k;
    }
  };
  ctx.lineJoin = 'miter';
  ctx.miterLimit = 3;
  if (o.shade) for (let i = o.shade.steps; i > 0; i--) pass(o.shade.ink, (o.shade.dx * i) / o.shade.steps, (o.shade.dy * i) / o.shade.steps, o.outline?.w ?? 0);
  if (o.outline) pass(o.outline.ink, 0, 0, o.outline.w);
  pass(o.ink, 0, 0, 0);
  return w;
}
