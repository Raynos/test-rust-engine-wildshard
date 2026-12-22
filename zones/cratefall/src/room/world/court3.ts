import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import { cloth, pixelText } from './props.ts';

/**
 * Court III's own masonry. Both pieces are built in a frame on a wall line: x runs along the wall,
 * z points out of the wall toward the viewer, and y = 0.6 is the court floor.
 *
 * `court3Threshold` faces Court II on the door between the courts: the way in to the final wave.
 * `court3Backdrop` stands on the far west wall, the first thing seen through that door.
 */
const FLOOR = 0.6, WALL_TOP = 6.6;
const STONE = { color: 0xc9bea6, layer: T.FREESTONE, uvScale: 0.42 } as const;
const STONE_D = { color: 0xa99f89, layer: T.FREESTONE, uvScale: 0.42 } as const;
const IRON = { color: 0x3f4039, layer: T.METAL, col: 'none' } as const;
const BRASS = { color: 0xb0905a, layer: T.BRASS, col: 'none' } as const;
const CRIMSON = 0x7a3328, GOLD = 0xc1a16c;

/** A round arch of separate voussoirs in the XY plane, centred on (0, y), `depth` thick about z. */
function voussoirs(g: Geo, y: number, r0: number, r1: number, n: number, depth: number, z: number, key = 0.35) {
  for (let i = 0; i < n; i++) {
    const a = (i + 0.02) * Math.PI / n, b = (i + 0.98) * Math.PI / n, mid = i === (n - 1) / 2;
    const p = (t: number, r: number): [number, number] => [Math.cos(t) * r, y + Math.sin(t) * r];
    const out = mid ? r1 + key : r1;
    g.extrude([p(a, r0), p(a, out), p(b, out), p(b, r0)], mid ? depth + 0.16 : depth, { at: [0, 0, z], ...(i % 2 ? STONE_D : STONE), col: 'none' });
  }
}

/** A pier of coursed ashlar on a plinth with a moulded cap. */
function pier(g: Geo, x: number, z: number, w: number, d: number, top: number) {
  g.box(w + 0.3, 0.5, d + 0.3, { at: [x, FLOOR + 0.25, z], ...STONE_D, bevel: 0.05, col: 'none' });
  const n = Math.round((top - FLOOR - 0.5) / 0.74), h = (top - FLOOR - 0.5) / n;
  for (let i = 0; i < n; i++) g.box(w - (i % 2 ? 0.05 : 0), h - 0.03, d - (i % 2 ? 0.05 : 0), { at: [x, FLOOR + 0.5 + h * (i + 0.5), z], ...(i % 2 ? STONE_D : STONE), bevel: 0.03, col: 'none' });
  g.box(w + 0.26, 0.26, d + 0.26, { at: [x, top + 0.13, z], ...STONE, bevel: 0.05, col: 'none' });
  g.colBox(w, top - FLOOR, d, { at: [x, (top + FLOOR) / 2, z] });
}

/** An iron fire basket on three legs: upright bars in two hoops, and a bed of coal with a few live embers low inside it. */
export function fireBasket(g: Geo, x: number, y: number, z: number, r = 0.4) {
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + 0.5; g.tube([[x + Math.cos(a) * r * 0.95, y, z + Math.sin(a) * r * 0.95], [x + Math.cos(a) * r * 0.6, y + 0.9, z + Math.sin(a) * r * 0.6]], 0.035, 4, { curve: false, div: 1, ...IRON }); }
  g.cyl(r * 0.62, r * 0.5, 0.06, 10, { at: [x, y + 0.9, z], ...IRON });
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; g.tube([[x + Math.cos(a) * r * 0.6, y + 0.9, z + Math.sin(a) * r * 0.6], [x + Math.cos(a) * r, y + 1.42, z + Math.sin(a) * r]], 0.022, 4, { curve: false, div: 1, ...IRON }); }
  g.torus(r * 0.8, 0.028, 4, 12, { at: [x, y + 1.16, z], rot: [Math.PI / 2, 0, 0], ...IRON });
  g.torus(r, 0.035, 4, 12, { at: [x, y + 1.42, z], rot: [Math.PI / 2, 0, 0], ...IRON });
  // coal: dark lumps heaped in the basket, the live ones buried among them
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, d = (i % 3) * r * 0.24, live = i % 4 === 1;
    g.ico(r * (live ? 0.2 : 0.27), 0, { at: [x + Math.cos(a) * d, y + 1.02 + (i % 4) * 0.075 - (live ? 0.03 : 0), z + Math.sin(a) * d], lump: 0.35, seed: i + 3, flat: true,
      color: live ? 0xd8662a : 0x1c1b19, emit: live ? 0.7 : 0, col: 'none' });
  }
}

/** The gateway into the final court: ashlar piers, a keyed arch over the portcullis, banners and a brass sill. */
export function court3Threshold(g: Geo) {
  const half = 2.5, px = half + 0.95, z = 1.02;
  for (const s of [-1, 1]) {
    pier(g, s * px, z, 1.2, 1.0, WALL_TOP);
    // impost block the arch springs from, and the banner hung on the pier's face
    g.box(1.34, 0.4, 1.14, { at: [s * px, WALL_TOP + 0.46, z], ...STONE_D, bevel: 0.04, col: 'none' });
    g.box(0.9, 0.07, 0.07, { at: [s * px, 5.72, z + 0.6], ...IRON });
    g.at(s * px, 5.68, z + 0.6, 0, () => cloth(g, 3.1, 0.8, CRIMSON, 'banner', 0.08, GOLD));
  }
  voussoirs(g, WALL_TOP + 0.66, half + 0.34, half + 1.5, 11, 0.9, z);
  // the court's number cut in brass on the keystone
  g.box(1.3, 0.62, 0.06, { at: [0, WALL_TOP + 0.66 + half + 1.12, z + 0.56], ...BRASS, bevel: 0.02 });
  g.push().translate(0, WALL_TOP + 0.66 + half + 0.99, z + 0.6); pixelText(g, 'III', 0.085, { color: 0x2c2a22 }); g.pop();
  // threshold: a stone step the full width of the gateway and a studded brass sill under the portcullis
  g.box(2 * px + 1.5, 0.12, 1.9, { at: [0, FLOOR + 0.12, z - 0.1], ...STONE_D, bevel: 0.03, col: 'none' });
  g.box(2 * half, 0.05, 0.5, { at: [0, FLOOR + 0.2, 0.25], ...BRASS });
  for (let i = 0; i < 9; i++) g.cyl(0.06, 0.06, 0.03, 6, { at: [-half + 0.3 + i * (2 * half - 0.6) / 8, FLOOR + 0.24, 0.25], ...IRON });
}

/** The west wall's frontispiece: a great blind arch holding the furnace door, raised above the wall between banners and braziers. */
export function court3Backdrop(g: Geo) {
  const half = 3.1, spring = 6.9, z = 0.95;
  // the stage it stands on, and the gable that carries the arch above the wall head
  g.box(15.6, 0.9, 1.5, { at: [0, FLOOR + 0.45, z - 0.2], ...STONE_D, bevel: 0.05, col: true });
  g.box(11.4, 0.16, 1.66, { at: [0, FLOOR + 0.98, z - 0.2], ...STONE, bevel: 0.03, col: 'none' });
  g.box(10.4, 5.6, 0.7, { at: [0, WALL_TOP + 2.6, 0.2], ...STONE_D, col: 'none' });
  // the cap: a cornice, a pediment with a sunk tympanum and raking mouldings, ball finials, and the two furnace flues behind
  const eave = WALL_TOP + 5.4, rise = 2.3, hw = 5.75, rake = Math.atan2(rise, hw), run = Math.hypot(rise, hw);
  g.box(2 * hw + 0.3, 0.3, 1.1, { at: [0, eave + 0.15, 0.25], ...STONE, bevel: 0.05, col: 'none' });
  g.box(2 * hw - 0.2, 0.16, 0.95, { at: [0, eave - 0.1, 0.22], ...STONE_D, bevel: 0.03, col: 'none' });
  g.extrude([[-hw, eave + 0.3], [hw, eave + 0.3], [0, eave + 0.3 + rise]], 0.6, { at: [0, 0, 0.15], ...STONE_D, col: 'none' });
  g.extrude([[-hw + 1.5, eave + 0.62], [hw - 1.5, eave + 0.62], [0, eave + rise - 0.3]], 0.2, { at: [0, 0, 0.42], color: 0x8f8673, layer: T.FREESTONE, uvScale: 0.42, col: 'none' });
  for (const s of [-1, 1]) {
    g.box(run + 0.5, 0.3, 1.05, { at: [s * hw / 2, eave + 0.42 + rise / 2, 0.25], rot: [0, 0, -s * rake], ...STONE, bevel: 0.05, col: 'none' });
    g.box(0.7, 0.5, 0.9, { at: [s * (hw + 0.05), eave + 0.55, 0.25], ...STONE_D, bevel: 0.04, col: 'none' });
    g.sphere(0.34, 10, 7, { at: [s * (hw + 0.05), eave + 1.12, 0.25], ...STONE, col: 'none' });
    // a riveted iron flue from the furnace behind, banded, with a rain cap
    const fx = s * 3.3, base = eave + 0.9;
    g.cylUp(0.42, 0.52, 3.4, 10, { at: [fx, base, -0.75], color: 0x4a4740, layer: T.PLATE, uvScale: 0.5, col: 'none' });
    for (const dy of [0.5, 1.7, 3.1]) g.cyl(0.52 - dy * 0.025, 0.52 - dy * 0.025, 0.12, 10, { at: [fx, base + dy, -0.75], ...IRON });
    for (let k = 0; k < 4; k++) g.box(0.05, 0.36, 0.05, { at: [fx + Math.cos(k * Math.PI / 2 + 0.7) * 0.36, base + 3.56, -0.75 + Math.sin(k * Math.PI / 2 + 0.7) * 0.36], ...IRON });
    g.cone(0.66, 0.34, 10, { at: [fx, base + 3.9, -0.75], ...IRON });
  }
  g.box(0.62, 0.42, 0.9, { at: [0, eave + 0.4 + rise + 0.05, 0.25], ...STONE_D, bevel: 0.04, col: 'none' });
  g.sphere(0.4, 10, 7, { at: [0, eave + 1.0 + rise, 0.25], ...STONE, col: 'none' });
  for (const s of [-1, 1]) {
    pier(g, s * (half + 0.75), z, 1.3, 1.1, spring - 0.3);
    g.box(1.46, 0.4, 1.26, { at: [s * (half + 0.75), spring - 0.1, z], ...STONE_D, bevel: 0.04, col: 'none' });
    // long shift banners outside the piers, and a brazier at each end of the stage
    g.box(1.5, 0.08, 0.08, { at: [s * 6.05, 9.3, 0.74], ...IRON });
    g.at(s * 6.05, 9.26, 0.74, 0, () => cloth(g, 5.6, 1.3, CRIMSON, 'banner', 0.1, GOLD));
    fireBasket(g, s * 7.1, FLOOR + 0.9, z - 0.1);
  }
  voussoirs(g, spring + 0.1, half + 0.1, half + 1.45, 13, 1.0, z, 0.45);
  // the furnace door: two riveted iron leaves in a stone reveal, strap hinges, a bar across both
  g.box(2 * half + 0.2, spring - FLOOR - 0.9, 0.3, { at: [0, (spring + FLOOR + 0.9) / 2 + 0.05, 0.62], color: 0x2a2b27, layer: T.METAL, col: 'none' });
  for (const s of [-1, 1]) {
    g.box(half - 0.08, spring - FLOOR - 1.1, 0.14, { at: [s * (half / 2 + 0.02), (spring + FLOOR + 0.9) / 2 + 0.05, 0.8], color: 0x4a4a42, layer: T.PLATE, uvScale: 0.5, col: 'none', bevel: 0.03 });
    for (const y of [2.6, 4.3, 6.0]) {
      g.box(half - 0.5, 0.2, 0.05, { at: [s * (half / 2 + 0.22), y, 0.9], ...IRON });
      for (let k = 0; k < 4; k++) g.cyl(0.05, 0.05, 0.05, 6, { at: [s * (0.5 + k * 0.62), y, 0.94], rot: [Math.PI / 2, 0, 0], color: 0x8b8572, layer: T.METAL, col: 'none' });
    }
  }
  g.box(2 * half - 0.5, 0.26, 0.2, { at: [0, 3.45, 1.0], color: 0x5b4a38, layer: T.TIMBER, col: 'none', bevel: 0.02 });
  for (const s of [-1, 1]) g.box(0.2, 0.5, 0.26, { at: [s * (half - 0.5), 3.45, 0.98], ...IRON });
  // the fanlight, set back in two orders: the outer arch, an inner ring of darker stone, then the glazing 0.9 m behind
  // the wall face. Sixteen leaded panes of furnace glass, no two alike, sooted from the top down, between deep iron bars.
  const cy = spring + 0.1, R = half + 0.08, GZ = 0.58;
  voussoirs(g, cy, half - 0.42, half + 0.12, 15, 0.5, 0.86, 0);
  g.box(2 * R, R + 0.2, 0.06, { at: [0, cy + R / 2, GZ - 0.06], color: 0x16130f, col: 'none' });
  const wedge = (a0: number, a1: number, r0: number, r1: number): Array<[number, number]> => {
    const pts: Array<[number, number]> = [];
    for (let k = 0; k <= 3; k++) { const a = a0 + (a1 - a0) * k / 3; pts.push([Math.cos(a) * r1, cy + Math.sin(a) * r1]); }
    for (let k = 3; k >= 0; k--) { const a = a0 + (a1 - a0) * k / 3; pts.push([Math.cos(a) * r0, cy + Math.sin(a) * r0]); }
    return pts;
  };
  const GLASS = [0xb86a2c, 0x9c5424, 0xc47a34, 0x7e4a22, 0xa8602a, 0x8c4f25];
  for (let ring = 0; ring < 2; ring++) for (let i = 0; i < 8; i++) {
    const a0 = i * Math.PI / 8 + 0.012, a1 = (i + 1) * Math.PI / 8 - 0.012, r0 = ring ? 1.2 : 0.46, r1 = ring ? R - 0.42 : 1.1;
    const k = (i * 5 + ring * 3) % 6, up = Math.sin((a0 + a1) / 2), soot = ring ? 0.25 + 0.6 * up : 0.1 + 0.25 * up, dull = (i * 7 + ring) % 5 === 0;
    const c = GLASS[k], sh = 1 - soot * 0.72;
    const col = ((((c >> 16) & 255) * sh) << 16) | ((((c >> 8) & 255) * sh) << 8) | ((c & 255) * sh * 0.9);
    // each pane sits at its own slight depth in the leading; the dull ones are replaced plate, unlit
    g.extrude(wedge(a0, a1, r0, r1), 0.03, { at: [0, 0, GZ + ((i + ring) % 3) * 0.012], color: dull ? 0x3a3128 : col, emit: dull ? 0 : 0.3 * (1 - soot) + 0.05, col: 'none' });
    // soot runs: dark streaks down from the upper lead of the outer panes
    if (ring && !dull) for (let j = 0; j < 2; j++) {
      const a = a0 + (a1 - a0) * (0.3 + j * 0.4), rr = r1 - 0.2 - j * 0.1;
      g.box(0.07 + j * 0.03, 0.5 - j * 0.14, 0.012, { at: [Math.cos(a) * rr, cy + Math.sin(a) * rr - 0.06, GZ + 0.045], color: 0x1b1612, col: 'none' });
    }
  }
  // glazing bars: radial bars 0.2 deep so they shade the glass beside them, two rings, and the hub
  for (let i = 0; i <= 8; i++) { const a = i * Math.PI / 8; g.box(R - 0.4, 0.09, 0.2, { at: [Math.cos(a) * (R - 0.4) / 2, cy + Math.sin(a) * (R - 0.4) / 2, GZ + 0.1], rot: [0, 0, a], ...IRON }); }
  for (const r of [1.15, R - 0.4]) g.torus(r, 0.055, 4, 24, { at: [0, cy, GZ + 0.14], ...IRON, arc: Math.PI });
  g.torus(0.46, 0.07, 4, 12, { at: [0, cy, GZ + 0.16], ...IRON, arc: Math.PI });
  g.box(2 * half + 0.3, 0.3, 0.34, { at: [0, spring + 0.02, 0.8], ...STONE, bevel: 0.03, col: 'none' });
  g.cyl(0.4, 0.4, 0.12, 12, { at: [0, spring + 0.3, 0.9], rot: [Math.PI / 2, 0, 0], ...BRASS });
}
