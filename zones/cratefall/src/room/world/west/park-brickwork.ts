import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Raw, face } from '../props.ts';

type Point = [number, number, number];
const tau = 2 * Math.PI;
const fired = [0xac8065, 0xa47a60, 0xa87e64, 0xb08669, 0xa77a5e, 0xad8166];
const smoked = [0x897665, 0x83715f, 0x897465, 0x8d7967, 0x897565, 0x877363];

export function brickColour(row: number, col: number, height: number) {
  const pick = Math.abs(Math.imul(row + 1, 1747) ^ Math.imul(col + 3, 31469)) % fired.length;
  const a = fired[pick], b = smoked[pick], smoke = Math.min(1, Math.max(0, (height - 6.8) / 5.7));
  const channel = (shift: number) => {
    const warm = (a >> shift) & 255, dark = (b >> shift) & 255;
    return Math.round(warm + (dark - warm) * smoke) << shift;
  };
  return channel(16) | channel(8) | channel(0);
}

/** Short wedges laid on continuous horizontal beds. Half-bonded end courses
 * meet the stoke opening; the shoulder contracts by the depth of each bed. */
export function kilnBrickwork(g: Geo, y0: number, y1: number, r0: number, r1: number, open: number) {
  const raw = new Raw(g), span = tau - 2 * open;
  const rows = Math.max(1, Math.round((y1 - y0) / 0.192)), rise = (y1 - y0) / rows;
  const radius = (y: number) => r0 + (r1 - r0) * (y - y0) / (y1 - y0);
  const point = (a: number, r: number, y: number): Point => [Math.sin(a) * r, y, Math.cos(a) * r];
  const previousTrim = g.trim;
  g.trim = true; // The shell casts the continuous chimney shadow.
  for (let j = 0; j < rows; j++) {
    const bottom = y0 + rise * j + 0.009, top = y0 + rise * (j + 1) - 0.009;
    const row = Math.round(y0 / 0.192) + j, mid = radius((bottom + top) / 2);
    const count = Math.max(14, 2 * Math.round(mid * span / 1.03));
    const step = span / count, offset = row % 2 ? 0.5 : 0;
    for (let i = 0; i < count + (open && offset ? 1 : 0); i++) {
      const start = open + (i - offset) * step, end = start + step;
      const a = (open ? Math.max(open, start) : start) + 0.008 / mid;
      const b = (open ? Math.min(tau - open, end) : end) - 0.008 / mid;
      if (b - a < 0.02) continue;
      const pride = 0.034 + ((i * 5 + row * 3) % 7) * 0.0014;
      const rb = radius(bottom) + pride, rt = radius(top) + pride;
      const loA = point(a, rb, bottom), loB = point(b, rb, bottom);
      const hiA = point(a, rt, top), hiB = point(b, rt, top);
      raw.mat(brickColour(row, i, top), T.FREESTONE);
      const u = ((i * 37 + row * 5) % 67) / 67, v = ((i * 11 + row) % 31) / 31;
      g.group(() => {
        face(raw, [loA, loB, hiB, hiA], 1.09, 1, u, v);
        // Exposed beds change from ledges to shadows as the chimney tapers.
        face(raw, [hiA, hiB, point(b, rt - 0.047, top + 0.005), point(a, rt - 0.047, top + 0.005)], 1.09, 0.87, u, v);
        face(raw, [loA, hiA, point(a, rt - 0.047, top), point(a, rb - 0.047, bottom)], 1.09, 0.80, u, v);
      });
    }
  }
  g.trim = previousTrim;
}

/** The spandrels sit on the extrados of the mouth. Clip the bottom of each
 * brick to that curve, including the small pieces cut against the keystone. */
export function stokeSpandrels(g: Geo, rx: number, ry: number, spring: number) {
  const raw = new Raw(g), head = 3.45;
  const arch = (x: number) => spring + ry * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
  for (let row = 0; row < 9; row++) {
    const y = head - (row + 1) * 0.188, high = y + 0.177;
    let x = -rx;
    for (let i = 0; x < rx - 0.01; i++) {
      const end = Math.min(rx, x + (i === 0 && row % 2 ? 0.22 : 0.445));
      const left = x + 0.008, right = end - 0.008;
      raw.mat(brickColour(row, i, 2), T.FREESTONE);
      for (let k = 0; k < 3; k++) {
        const a = left + (right - left) * k / 3, b = left + (right - left) * (k + 1) / 3;
        const ya = Math.max(y, arch(a)), yb = Math.max(y, arch(b));
        if (Math.min(ya, yb) < high)
          face(raw, [[a, Math.min(ya, high - 0.001), 0.396], [b, Math.min(yb, high - 0.001), 0.396],
            [b, high, 0.396], [a, high, 0.396]], 1.12, 0.97, (i + k / 3) * 0.49, row * 0.26);
      }
      x = end;
    }
  }
}
