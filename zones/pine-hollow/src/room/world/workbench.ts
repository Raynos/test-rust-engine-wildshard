// The hunter's workbench (src/game/hobby: crafting happens at one). A joiner's bench with a leg vise, a shelf
// under it and a till of hung tools behind, dressed for the trade of the place: gun and bow work at the lodge,
// a bench anvil and tongs at the forge. Local +z is the side you stand at; x runs along the bench.
import { kitHold } from './kit.ts';
import type { Kit, MatId } from './kit.ts';

type P3 = [number, number, number];

export function workbench(k: Kit, x: number, y: number, z: number, yaw: number, o: { len?: number; smith?: boolean; lamp?: boolean } = {}): void {
  const L = o.len ?? 2.0, D = 0.68, H = 0.9, c = Math.cos(yaw), s = Math.sin(yaw), zb = -D / 2;
  const P = (lx: number, ly: number, lz: number): P3 => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
  const box = (mat: MatId, lx: number, ly: number, lz: number, sx: number, sy: number, sz: number, r: { yaw?: number; pitch?: number; roll?: number } = {}): void => { const p = P(lx, ly, lz); k.box(mat, p[0], p[1], p[2], sx, sy, sz, { yaw: yaw + (r.yaw ?? 0), pitch: r.pitch, roll: r.roll, solid: false }); };
  const beam = (mat: MatId, a: P3, b: P3, w: number, h = w): void => { k.beam(mat, ...P(...a), ...P(...b), w, h, { solid: false }); };
  const log = (mat: MatId, a: P3, b: P3, r: number, oo: { r2?: number; seg?: number } = {}): void => { k.log(mat, ...P(...a), ...P(...b), r, { solid: false, seg: 8, ...oo }); };
  kitHold(() => {
    // the top: three thick planks, aprons front and back
    for (const i of [-1, 0, 1]) box('planks', 0, H - 0.045, i * 0.226, L, 0.09, 0.218);
    for (const sz of [-1, 1]) box('old', 0, H - 0.16, sz * (D / 2 - 0.035), L - 0.2, 0.14, 0.04);
    // legs a little splayed, end stretchers, a shelf on them
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) beam('logs', [sx * (L / 2 - 0.12), 0, sz * (D / 2 - 0.06)], [sx * (L / 2 - 0.17), H - 0.09, sz * (D / 2 - 0.09)], 0.1, 0.1);
    for (const sx of [-1, 1]) beam('old', [sx * (L / 2 - 0.15), 0.21, zb + 0.08], [sx * (L / 2 - 0.15), 0.21, D / 2 - 0.08], 0.06, 0.08);
    box('old', 0, 0.265, 0, L - 0.3, 0.035, D - 0.18);
    // under it: a box of offcuts, a coil of rope, a small keg
    box('planks', -L * 0.25, 0.4, 0.0, 0.52, 0.24, 0.38); box('dark', -L * 0.25, 0.53, 0.0, 0.46, 0.02, 0.32);
    for (let i = 0; i < 4; i++) log('pale', [-L * 0.25 - 0.18 + i * 0.11, 0.5, -0.1 + (i % 2) * 0.12], [-L * 0.25 - 0.14 + i * 0.1, 0.64 + (i % 3) * 0.05, -0.02 + (i % 2) * 0.06], 0.025, { seg: 5 });
    for (let i = 0; i < 3; i++) log('rope', [0.06, 0.283 + i * 0.04, 0.02], [0.06, 0.323 + i * 0.04, 0.02], 0.17 - i * 0.012, { seg: 12 });
    log('planks', [L * 0.3, 0.283, 0.0], [L * 0.3, 0.6, 0.0], 0.15, { seg: 12, r2: 0.15 });
    for (const yy of [0.34, 0.54]) log('rust', [L * 0.3, yy, 0.0], [L * 0.3, yy + 0.025, 0.0], 0.156, { seg: 12 });
    // the leg vise at the left end: a wide jaw, its screw and bar
    beam('dark', [-L / 2 + 0.24, 0.05, D / 2 + 0.04], [-L / 2 + 0.24, H + 0.03, D / 2 + 0.04], 0.17, 0.05);
    log('steel', [-L / 2 + 0.24, H - 0.27, D / 2 - 0.06], [-L / 2 + 0.24, H - 0.27, D / 2 + 0.2], 0.022);
    log('black', [-L / 2 + 0.24, H - 0.27, D / 2 + 0.065], [-L / 2 + 0.24, H - 0.27, D / 2 + 0.095], 0.05);
    log('steel', [-L / 2 + 0.07, H - 0.3, D / 2 + 0.185], [-L / 2 + 0.41, H - 0.24, D / 2 + 0.185], 0.011, { seg: 6 });
    // the till behind: two uprights, a back board, a shelf on top
    for (const sx of [-1, 1]) beam('logs', [sx * (L / 2 - 0.05), H, zb + 0.05], [sx * (L / 2 - 0.05), H + 0.98, zb + 0.05], 0.07, 0.07);
    box('old', 0, H + 0.5, zb + 0.035, L - 0.1, 0.66, 0.025);
    box('planks', 0, H + 0.985, zb + 0.11, L + 0.08, 0.035, 0.22);
    const zt = zb + 0.065;   // the face tools hang on
    // a handsaw
    box('steel', -L * 0.27, H + 0.58, zt, 0.52, 0.1, 0.006, { roll: 0.1 }); box('dark', -L * 0.27 - 0.31, H + 0.555, zt + 0.004, 0.12, 0.15, 0.024, { roll: 0.1 });
    // a hammer and a mallet, heads up on pegs
    beam('pale', [-0.02, H + 0.24, zt], [-0.02, H + 0.62, zt], 0.026); box('steel', -0.02, H + 0.64, zt + 0.005, 0.15, 0.05, 0.05);
    beam('pale', [0.2, H + 0.22, zt], [0.2, H + 0.6, zt], 0.03); log('logs', [0.09, H + 0.64, zt + 0.02], [0.31, H + 0.64, zt + 0.02], 0.06, { seg: 8 });
    // a rack of chisels and files
    box('old', L * 0.33, H + 0.47, zt + 0.02, 0.44, 0.03, 0.06);
    for (let i = 0; i < 4; i++) { const cx = L * 0.33 - 0.15 + i * 0.1; log(i % 2 ? 'dark' : 'pale', [cx, H + 0.485, zt + 0.02], [cx, H + 0.6, zt + 0.02], 0.017, { seg: 6 }); beam('steel', [cx, H + 0.27 + (i % 3) * 0.03, zt + 0.02], [cx, H + 0.47, zt + 0.02], 0.02, 0.005); }
    // on the till's shelf: tins and a jar of oil
    const mats: MatId[] = ['steel', 'rust', 'bronze', 'steel'];
    for (let i = 0; i < 4; i++) log(mats[i], [-L * 0.36 + i * 0.16, H + 1.003, zb + 0.1 + (i % 2) * 0.03], [-L * 0.36 + i * 0.16, H + 1.09 + (i % 3) * 0.03, zb + 0.1 + (i % 2) * 0.03], 0.045 + (i % 2) * 0.012, { seg: 9 });
    box('planks', L * 0.18, H + 1.06, zb + 0.11, 0.26, 0.12, 0.16);
    if (o.lamp !== false) k.lantern(...P(L / 2 - 0.16, H + 1.16, zb + 0.11), { intensity: 5, dist: 6, size: 0.15 });
    // the work in hand
    if (o.smith) {
      // a bench anvil on its block, tongs, a bar still hot, two ingots
      box('logs', L * 0.2, H + 0.08, 0.0, 0.3, 0.16, 0.26);
      box('black', L * 0.2, H + 0.185, 0.0, 0.2, 0.05, 0.14); box('black', L * 0.2, H + 0.235, 0.0, 0.1, 0.06, 0.09); box('black', L * 0.2, H + 0.295, 0.0, 0.3, 0.07, 0.13);
      log('black', [L * 0.2 + 0.15, H + 0.3, 0.0], [L * 0.2 + 0.32, H + 0.32, 0.0], 0.055, { r2: 0.012 });
      for (const sd of [-1, 1]) beam('black', [-0.32, H + 0.012, 0.12 + sd * 0.012], [0.02, H + 0.012, 0.03 + sd * 0.035], 0.016, 0.012);
      beam('coals', [L * 0.2 - 0.12, H + 0.345, -0.02], [L * 0.2 + 0.1, H + 0.345, 0.03], 0.03, 0.022);
      for (let i = 0; i < 2; i++) box('bronze', -L * 0.3 + i * 0.05, H + 0.03 + i * 0.05, -0.12, 0.2, 0.05, 0.08, { yaw: 0.3 - i * 0.5 });
    } else {
      // arrow shafts in a bundle, a strip of hide, a whetstone, a loading tin, shavings from the stock on the vise
      for (let i = 0; i < 6; i++) log('pale', [-0.1 + (i % 3) * 0.022, H + 0.012 + Math.floor(i / 3) * 0.02, -0.18 + (i % 2) * 0.01], [0.62 + (i % 3) * 0.022, H + 0.012 + Math.floor(i / 3) * 0.02, -0.1 + (i % 2) * 0.01], 0.01, { seg: 5 });
      box('hide', L * 0.3, H + 0.008, 0.12, 0.34, 0.012, 0.2, { yaw: 0.3 });
      box('stone', L * 0.12, H + 0.02, 0.2, 0.2, 0.04, 0.07, { yaw: -0.4 });
      log('bronze', [-0.28, H, 0.18], [-0.28, H + 0.07, 0.18], 0.04, { seg: 9 });
      beam('dark', [-L / 2 + 0.05, H + 0.045, 0.05], [-L / 2 + 0.75, H + 0.07, -0.02], 0.05, 0.075);   // a stock blank, roughed out
      for (let i = 0; i < 7; i++) box('pale', -L / 2 + 0.2 + i * 0.09, H + 0.012, 0.16 + Math.sin(i * 2.1) * 0.07, 0.05, 0.012, 0.022, { yaw: i * 1.3, roll: 0.4 });
    }
  });
  const m = P(0, H / 2, 0); k.collider(m[0], m[1], m[2], L, H, D, 'wood', yaw);
  const t = P(0, H + 0.5, zb + 0.06); k.collider(t[0], t[1], t[2], L, 1.0, 0.14, 'wood', yaw);
}
