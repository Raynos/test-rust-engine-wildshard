import type { BufferAttribute } from 'three';
import { hexRgb } from '../../util/meshBuilder.ts';
import { P, PI } from './craft.ts';
import type { ZoneCtx } from '../zone.ts';

export type Seam = 'whole' | 'torn' | 'darned' | 'saved' | 'woven';

export function awningState(rpg?: ZoneCtx['rpg']): Seam {
  if (!rpg) return 'whole';
  if (rpg.flag('ferry_sail_torn')) return 'torn';
  if (rpg.flag('service:cloth_commission')) return 'woven';
  if (rpg.flag('ferry_sail_repaired')) return 'darned';
  return rpg.flag('ferry_cargo_saved') ? 'saved' : 'whole';
}

type Face = (a: number, c: number, d: number, e: number, color: number, sss: number) => void;

type Stitch = { at: number; tone: number; original: number };
const tape = {
  torn: [0xc56346, P.brick, 0xa94437, P.ivory, 0xe4bb82],
  darned: [P.gold, P.brick, P.plum, P.ivory, 0xf0ae4c],
  saved: [P.ivory, P.amber, P.red, 0xfff8bf, 0xb9563c],
  woven: [P.gold, 0x4b7180, 0x423858, 0xffedb8, 0xe3b150],
};

/** The two edges are coincident when sewn up. Each knot below lives
 * on one of the original cells, including the creases of the folded awning.
 * No new transparent draws or alternate sail meshes for the damage. */
export function mending(read: () => Seam) {
  const stitches: Stitch[] = [];
  const cut: { at: number; u: number; strength: number; phase: number; fray: number }[] = [];
  let last: Seam = 'whole';

  function seam(cell: number, isAft: boolean, column: number, row: number, rows: number, original: number,
    knot: (cell: number, u: number, v: number) => number, vertex: () => number, face: Face): void {
    const side = column === 14 ? -1 : 1;
    const subdivisions = 3;
    let prev: number[] = [];
    for (let j = 0; j <= subdivisions; j++) {
      const line = row * subdivisions + j;
      const v = j / subdivisions;
      const stitch = line % 3 === 1;
      const path = [0, 0.168, 0.244, 0.327, 1];
      const points = path.map((d) => {
        const id = knot(cell, side > 0 ? d : 1 - d, v);
        if (d < 1) {
          const t = (row + v) / rows;
          const envelope = Math.sin(PI * t) ** 0.547;
          const phase = t * 7.62 + 0.364 * side + (isAft ? 0 : 1.83);
          const depth = 0.846 + 0.154 * Math.sin(2.363 * line);
          cut.push({ at: id * 3, u: side, strength: envelope * (1 - d) ** 1.7 * depth,
            phase, fray: d === 0 ? 0.14 * Math.sin(5.187 * line) * envelope : 0 });
        }
        return id;
      });
      if (j) for (let edge = 0; edge < path.length - 1; edge++) {
        const l = side > 0 ? edge : edge + 1;
        const r = side > 0 ? edge + 1 : edge;
        if (edge < 3) {
          const tone = stitch && edge < 2 ? 3 : edge === 2 ? 0 : edge === 1 ? 1 : line % 9 === 0 ? 4 : 2;
          stitches.push({ at: vertex(), tone, original });
        }
        face(prev[l], prev[r], points[r], points[l], original, edge < 2 ? 0.563 : 0.794);
      }
      prev = points;
    }
  }

  function dress(points: Float32Array, colors: BufferAttribute, time: number, f: number, wind: number): void {
    const state = read();
    if (state !== last) {
      for (const stitch of stitches) {
        const tint = state === 'whole' ? stitch.original : tape[state][stitch.tone];
        const [r, g, b] = hexRgb(tint);
        for (let i = 0; i < 4; i++) colors.setXYZ(stitch.at + i, r, g, b);
      }
      colors.needsUpdate = true;
      last = state;
    }
    if (state !== 'torn') return;
    for (const e of cut) {
      const gust = Math.sin(e.phase - 3.681 * time) * wind;
      const rag = (0.086 + 0.489 * f) * (1 + 0.169 * gust);
      const sag = e.u < 0 ? 0.589 + 0.163 * gust : -0.136 + 0.094 * gust;
      points[e.at] += rag * e.u * (e.strength + e.fray);
      points[e.at + 1] -= (sag * e.strength + e.fray) * (1 + f);
      points[e.at + 2] += (0.118 + 0.053 * gust) * e.strength;
    }
  }
  return { seam, dress };
}
