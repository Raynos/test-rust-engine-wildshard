import type { Object3D } from 'three';
import { ROOST_LEE_AZIMUTH, ROOST_LEE_DECKS, ROOST_LEE_HALF_DEPTH, ROOST_LEE_HALF_WIDTH, ROOST_LEE_LIP, roostLeePoint } from '../roostDescent.ts';
import { Area, DUST, S } from './kit.ts';
import { lanternBody, PAL } from './furniture.ts';

export function buildRoostDescent(parent: Object3D): void {
  const area = new Area('roost-west-hoist', 1162, DUST.scree, 'tan');
  const b = area.props;
  const width = ROOST_LEE_HALF_WIDTH;
  const depth = ROOST_LEE_HALF_DEPTH;
  const crossX = Math.cos(ROOST_LEE_AZIMUTH), crossZ = -Math.sin(ROOST_LEE_AZIMUTH);
  for (const [i, { x, y, z, run }] of ROOST_LEE_DECKS.entries()) {
    b.frame(x, y, z, ROOST_LEE_AZIMUTH, () => {
      for (let board = 0; board < 13; board++) {
        const a = ((board + 0.5) / 13 * 2 - 1) * width;
        const boardWidth = width * 2 / 13 - 0.018;
        const seam = Math.sin(board * 4.73 + i) * 1.52;
        const finish = { color: (board + i) % 5 === 0 ? PAL.woodPale : PAL.wood, surf: S.WOOD, ground: null, tint: 0.14 };
        b.box(a, -0.106, (-depth + seam) / 2, boardWidth, 0.21, depth + seam - 0.015, finish);
        b.box(a, -0.106, (depth + seam) / 2, boardWidth, 0.21, depth - seam - 0.015, finish);
        for (const end of [-depth + 0.47, depth - 0.45]) {
          b.cyl(a - 0.09, -0.013, end, 0.024, 0.028, 0.019, { seg: 5, color: PAL.iron, surf: S.METAL, ground: null });
          b.cyl(a + 0.09, -0.013, end - 0.026, 0.024, 0.028, 0.019, { seg: 5, color: PAL.iron, surf: S.METAL, ground: null });
        }
      }
      for (const edge of [-1, 1]) {
        const side = edge * (width - 0.14);
        const footing = roostLeePoint(run - depth - 0.35);
        const base = area.h(footing.x + crossX * side, footing.z + crossZ * side) - y - 0.64;
        b.beam(side, -0.28, -depth - 0.62, side, -0.28, depth + 0.18, 0.39, { color: PAL.woodDark, surf: S.WOOD, ground: null });
        b.beam(side, -0.62, depth - 0.18, side, -7.7, -depth - 2.2, 0.48, { color: PAL.woodDark, surf: S.WOOD, ground: null });
        b.beam(side, -0.65, -depth - 0.35, side, base, -depth - 0.35, 0.37, { color: PAL.wood, surf: S.WOOD, ground: null });
        for (const rail of [-depth + 0.26, depth - 0.34]) {
          b.beam(side, -0.3, rail, side, 1.21, rail, 0.14, { color: PAL.woodDark, surf: S.WOOD, ground: null });
          for (let wrap = 0; wrap < 3; wrap++) b.beam(side - 0.10, 0.86 + wrap * 0.06, rail, side + 0.1, 0.87 + wrap * 0.06, rail, 0.06, { color: 0xa88b62, surf: S.CLOTH, ground: null });
        }
        b.beam(side, 0.97, -depth + 0.26, side, 1.04, depth - 0.34, 0.042, { color: 0xb89c6a, surf: S.CLOTH, ground: null });
      }
      for (const beam of [-depth + 0.46, -0.34, depth - 0.46]) {
        b.beam(-width, -0.33, beam, width, -0.33, beam, 0.42, { color: PAL.woodDark, surf: S.WOOD, ground: null });
      }
      b.beam(-width + 0.14, -0.49, -depth - 0.35, width - 0.14, -5.8, -depth - 0.35, 0.22, { color: PAL.woodDark, surf: S.WOOD, ground: null });
      b.beam(width - 0.14, -0.49, -depth - 0.35, -width + 0.14, -5.8, -depth - 0.35, 0.22, { color: PAL.woodDark, surf: S.WOOD, ground: null });
      lanternBody(b, (i % 2 ? 1 : -1) * (width - 0.2), 1.03, depth - 0.36, 0.9);
      // The pennants hang below the deck where they can be seen from the next edge above.
      b.box(0, -0.79, depth - 0.08, 0.92, 1.14, 0.043, { color: PAL.saffron, color2: PAL.cream, surf: S.CLOTH, ground: null, double: true, sway: 0.17 });
    });
    area.solid(x, y - 0.17, z, width, 0.17, depth, ROOST_LEE_AZIMUTH);
  }
  const lip = ROOST_LEE_LIP;
  b.frame(lip.x, lip.y, lip.z, ROOST_LEE_AZIMUTH, () => {
    for (const side of [-1, 1]) {
      const x = side * 1.9;
      b.beam(x, -0.38, 0, x + 0.04, 1.78, 0, 0.13, { color: PAL.woodDark, surf: S.WOOD, ground: null });
      b.box(x + side * 0.26, 1.15, 0, 0.58, 0.62, 0.044, { color: PAL.saffron, color2: PAL.cream, surf: S.CLOTH, ground: null, double: true, sway: 0.28 });
    }
  });
  area.finish(parent);
}
