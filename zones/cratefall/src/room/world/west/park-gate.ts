import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { pixelText, slab, wallLantern } from '../props.ts';
import { stoneArch } from './millwork.ts';

const pi = Math.PI;
type Point = [number, number, number];
const lime = { color: 0xb1a790, layer: T.FREESTONE, uvScale: 0.76, col: false };
const shoe = { ...lime, color: 0x8e8c79 };
const iron = { color: 0x545d54, layer: T.METAL, col: false };
const metal = { ...iron, color: 0x9a886c, layer: T.BRASS };
const faces = [0xa8a18e, 0xb2a58c, 0xa9a08b, 0xada38d, 0xb6ab94];

/** Bonded gate piers widen away from the ten-metre opening. The impost
 * carries both the arch ring and the adjoining spandrel courses. */
function pier(g: Geo, side: number, half: number) {
  const x = side * (half + 0.65);
  g.box(1.35, 0.42, 1.94, { ...shoe, at: [x + side * 0.06, 0.19, 0], col: true, bevel: 0.037 });
  for (let row = 0; row < 10; row++) {
    const width = 1.26 - Math.min(row, 4) * 0.068;
    const depth = 1.75 - Math.min(row, 5) * 0.055;
    const y = 0.592 + row * 0.391;
    const cx = x + side * (width / 2 - 0.53);
    g.colBox(width, 0.391, depth, { at: [cx, y, 0] });
    if (row % 3 === 1) {
      for (const s of [-1, 1]) g.box(width * 0.5 - 0.011, 0.377, depth, {
        ...lime, at: [cx + s * width / 4, y, 0], color: faces[(row + s + 3) % 5], bevel: 0.017,
      });
    } else {
      for (const s of [-1, 1]) g.box(width, 0.377, depth * 0.5 - 0.012, {
        ...lime, at: [cx, y, s * depth / 4], color: faces[(row + s + 5) % 5], bevel: 0.020,
      });
    }
  }
  for (const [y, w, h, d] of [[4.21, 1.24, 0.17, 1.69], [4.37, 1.44, 0.16, 1.82]])
    g.box(w, h, d, { ...lime, at: [x, y, 0], col: true, bevel: 0.031 });
  for (let row = 0; row < 5; row++)
    g.box(1.06, 0.374, 1.40, { ...lime, at: [x, 4.64 + row * 0.388, 0], color: faces[row], col: true, bevel: 0.018 });
  g.box(1.39, 0.22, 1.73, { ...lime, at: [x, 6.53, 0], col: true, bevel: 0.039 });
  g.box(1.17, 0.15, 1.51, { ...shoe, at: [x, 6.70, 0], bevel: 0.035 });
  for (const s of [-1, 1]) {
    g.at(x, 2.85, s * 0.755, s > 0 ? 0 : pi, () => wallLantern(g, 0xe6c18d, 0.79));
    // The old axle guards keep wagon hubs off the masonry foot.
    g.beam([x - side * 0.39, 0.19, s * 0.93], [x - side * 0.49, 0.93, s * 0.80], 0.14, 0.13, iron);
  }
}

export function cartwayArch(g: Geo, half: number) {
  const spring = 4.40, rise = 1.86, ring = 0.52;
  for (const side of [-1, 1]) pier(g, side, half);
  stoneArch(g, half, rise, spring, ring, 1.30, 23);
  // The haunches rise in real beds. Each bottom is cut where it meets the ring.
  const rx = half + ring, ry = rise + ring;
  const arc = (x: number) => spring + ry * Math.sqrt(Math.max(0, 1 - (x / rx) ** 2));
  const stepTop = (x: number) => Math.abs(x) < 4.02 ? 7.19 : Math.abs(x) < 4.91 ? 6.99 : 6.56;
  for (let row = 0; row < 8; row++) {
    const y = 4.39 + row * 0.36, high = y + 0.347;
    let x = -rx;
    for (let i = 0; x < rx - 0.015; i++) {
      const nx = Math.min(rx, x + (i === 0 && row % 2 ? 0.45 : 0.95 + (row % 3) * 0.060));
      const a = x + 0.011, b = nx - 0.011;
      const top = Math.min(high, stepTop((a + b) / 2));
      for (let k = 0; k < 3; k++) {
        const l = a + (b - a) * k / 3, r = a + (b - a) * (k + 1) / 3;
        const loL = Math.max(arc(l) - 0.07, y), loR = Math.max(arc(r) - 0.07, y);
        if (Math.min(loL, loR) >= top) continue;
        const z = 0.54 + (i % 3) * 0.006;
        const q: Point[] = [[l, Math.min(top - 0.002, loL), z], [r, Math.min(top - 0.002, loR), z], [r, top, z], [l, top, z]];
        slab(g, q, [0, 0, -2 * z], { ...lime, color: faces[(row * 2 + i) % 5] }, lime);
      }
      x = nx;
    }
  }
  // Each stone has a contact on its soffit. The clear span is the old cartway.
  for (let i = 0; i < 22; i++) {
    const a = pi * i / 22, b = pi * (i + 1) / 22;
    const x0 = (half + 0.22) * Math.cos(a), x1 = (half + 0.22) * Math.cos(b);
    const y0 = spring + (rise + 0.22) * Math.sin(a), y1 = spring + (rise + 0.22) * Math.sin(b);
    g.colBox(Math.hypot(x1 - x0, y1 - y0), 0.43, 1.27, { at: [(x0 + x1) / 2, (y0 + y1) / 2, 0], rot: [0, 0, Math.atan2(y1 - y0, x1 - x0)] });
  }
  for (const side of [-1, 1]) {
    for (const [x, y, width] of [[4.46, 7.02, 0.98], [5.09, 6.60, 0.54]])
      g.box(width, 0.16, 1.35, { ...lime, at: [side * x, y, 0], bevel: 0.024 });
  }
  // Stone letter bed above the key. The cast plate fixes to its face at six
  // points and returns into a saddle coping; no signboard spans empty sky.
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 1.14;
    g.box(1.13, 0.82, 1.11, { ...lime, at: [x, 7.48, 0], color: faces[i % 5], col: true, bevel: 0.020 });
    g.box(1.14, 0.16, 1.34, { ...lime, at: [x, 7.95, 0], bevel: 0.027 });
  }
  for (const s of [-1, 1]) g.at(0, 7.46, s * 0.572, s > 0 ? 0 : pi, () => {
    g.box(7.69, 0.70, 0.077, { ...iron, color: 0x515e53, bevel: 0.045 });
    for (const y of [-0.30, 0.30])
      g.box(7.47, 0.031, 0.032, { ...metal, at: [0, y, 0.049] });
    for (const x of [-3.67, 0, 3.67]) for (const y of [-0.25, 0.25])
      g.cyl(0.022, 0.025, 0.031, 6, { ...metal, at: [x, y, 0.052], rot: [pi / 2, 0, 0] });
    g.push().translate(0, 0, 0.057);
    pixelText(g, s < 0 ? 'HOVERBOARD PARK' : 'HIGHLAND TILE WORKS', s < 0 ? 0.094 : 0.073, { color: 0xe5d6ae, depth: 0.019 });
    g.pop();
  });
}
