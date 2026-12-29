import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { pixelText } from './props.ts';

// The quarry's section marks share the same raised brass edge from the first
// climbing pitch to the last flight. All fittings face local +Z.
export const steel = { color: 0x293b48, layer: T.METAL, col: 'none' } as const;
export const bronze = { color: 0xd49a4c, layer: T.BRASS, col: 'none' } as const;
export const amber = { color: 0xffba56, emit: 1.25, col: 'none' } as const;

export function ascentMark(g: Geo, w: number) {
  g.box(w, w * 1.46, 0.08, { ...steel, at: [0, 0, 0.04], color: 0x155464 });
  for (const s of [-1, 1]) {
    g.box(w, w * 0.075, 0.1, { ...bronze, at: [0, s * w * 0.68, 0.05] });
    for (const y of [-0.06, 0.31]) g.beam([s * w * 0.36, (y - 0.25) * w, 0.094], [0, y * w, 0.094], 0.04, w * 0.12, { ...amber, emit: 0.8 });
  }
}

/** A deep lintel with a shadow behind the lettering and lit ends. */
export function nameplate(g: Geo, title: string, w: number) {
  g.box(w, 1.02, 0.26, { ...steel, at: [0, 0, 0.13], bevel: 0.045 });
  for (const s of [-1, 1]) {
    g.box(w + 0.14, 0.075, 0.33, { ...bronze, at: [0, s * 0.48, 0.155] });
    g.box(0.1, 0.55, 0.07, { ...amber, at: [s * (w / 2 - 0.22), 0, 0.28] });
  }
  g.push().translate(0, 0, 0.28);
  pixelText(g, title, 0.11, { color: 0xffe2a2, emit: 0.55 });
  g.pop();
}

/** Frosted panes, high sills and a diamond stay on the upper light. */
export function clerestory(g: Geo, w: number, h: number) {
  g.box(w + 0.3, h + 0.38, 0.16, { ...steel, at: [0, 0, 0.08] });
  g.box(w, h, 0.04, { col: 'none', at: [0, 0, 0.175], color: 0x8fcedd, grad: 0.15, emit: 0.42 });
  for (const s of [-1, 1]) {
    g.box(w + 0.54, 0.16, 0.42, { ...steel, at: [0, s * (h / 2 + 0.12), 0.21] });
    g.box(0.085, h, 0.1, { ...steel, at: [s * w * 0.24, 0, 0.23] });
    for (const t of [-1, 1]) g.beam([0, h * (0.25 + t * 0.22), 0.23], [s * w * 0.24, h * 0.25, 0.23], 0.08, 0.085, steel);
  }
  g.box(w, 0.1, 0.12, { ...steel, at: [0, 0, 0.23] });
}

/** Keep the treads visible across the pit. The stringer follows the same slope as the ramp. */
export function stairIron(g: Geo, w: number, rise: number, run: number, count: number) {
  const x = w / 2 + 0.035;
  for (const y of [0.06, 0.59, 1.05]) {
    g.beam([x, y, 0], [x, rise + y, -run], 0.13, y < 0.1 ? 0.36 : 0.105, y > 1 ? bronze : steel);
  }
  for (let i = 0; i <= 4; i++) {
    const y = rise * i / 4, z = -run * i / 4;
    g.box(0.14, 1.08, 0.14, { ...steel, at: [x, y + 0.53, z] });
    g.box(0.18, 0.14, 0.18, { ...amber, at: [x, y + 1.12, z], emit: i % 2 ? 0.36 : 0.78 });
  }
  for (let i = 0; i < count; i++) {
    const y = rise * (i + 1) / count, z = -run * i / count;
    g.box(w - 0.14, 0.048, 0.09, { ...bronze, at: [0, y - 0.016, z], emit: 0.18 });
  }
}
