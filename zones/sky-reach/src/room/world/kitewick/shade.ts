import type { BufferAttribute } from 'three';
import type { BoardPatch } from '../../game/data/journey.ts';
import { hexRgb, KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder } from '../../util/meshBuilder.ts';
import { P, PI, ease } from './craft.ts';
import type { Pose } from './craft.ts';

const dye = { orchard: 0x829633, courier: 0xdc3631, gull: 0xfff5d9 };
const { sin, cos, hypot } = Math;

/** Tam keeps the short end of a roll. A length from that same roll
 * turns up sewn into the port wing on the day the market lifts. */
export function workshopLinen(b: MeshBuilder, sewn: number[], chosen: () => BoardPatch | null) {
  function piece(color: number, shade: number, patch = false, patchRows = false): void {
    const [r, g, bl] = hexRgb(color);
    const start = b.vertexCount;
    if (patch) sewn.push(start);
    for (let j = 0; j < 4; j++) {
      b.rawVertex(0, 0, 0, 0, 1, 0, r, g, bl, j < 2 ? shade : 1, KIND.plain, 0, 0, 0.51, undefined, 16);
    }
    const a = patchRows ? 3 : 1, c = patchRows ? 1 : 3;
    b.rawTri(start, start + a, start + 2);
    b.rawTri(start, start + 2, start + c);
  }
  const start = b.vertexCount;
  const width = 42, folds = 8, height = folds + 2;
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    const u = i % 6;
    const body = i < 6 || i >= width - 6 ? P.plum : i < 12 || i >= width - 12 ? P.red : P.sail;
    const selvage = j === folds + 1 ? P.gold : j === 1 || j === 7 ? P.brick : body;
    piece(u === 0 && j < 8 ? P.ivory : selvage, j % 2 ? 0.91 : 0.8);
  }
  const columns = 8, rows = 10;
  for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
    const hem = i === 0 || i === columns - 1 || j === 7;
    const stitch = j >= 6 && j < 9 && i === 1 + (j - 6) * 2;
    piece(hem ? P.oil : stitch ? P.gold : P.sail, 0.8, !hem && !stitch, true);
  }

  const sag = new Float32Array(width + 1);
  const gather = new Float32Array(width + 1);
  const ripple = new Float32Array(width + 1);
  return (pos: Float32Array, nm: Float32Array, col: BufferAttribute): Pose => {
    let last: BoardPatch | null = null;
    return (t, f, wind) => {
      const patch = chosen();
      if (patch !== last) {
        const rgb = patch ? dye[patch] : P.sail;
        for (const offset of sewn) for (let i = offset * 4; i < (offset + 4) * 4; i += 4) {
          col.array[i] = rgb >> 16;
          col.array[i + 1] = (rgb >> 8) & 255;
          col.array[i + 2] = rgb & 255;
        }
        last = patch;
        col.needsUpdate = true;
      }
      // Two pull cords lift the brass hem against the upper rail.
      // As their vertical spacing shrinks, each pleat bows further out.
      let offset = start * 3;
      for (let i = 0; i <= width; i++) {
        const u = i / width;
        const reef = ease(0.081 + u * 0.06, 0.465 + u * 0.038, f);
        sag[i] = 0.277 * (1 - 0.89 * reef) + 0.011 * sin(PI * u);
        gather[i] = Math.sqrt(0.289 ** 2 - sag[i] ** 2);
        ripple[i] = sin(4.9 * t - u * 7.1) * wind * 0.117 * (1 - reef * 0.82);
      }
      for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
        for (let v = 0; v < 4; v++) {
          const x = v === 1 || v === 2 ? i + 1 : i;
          const y = v < 2 ? j : j + 1;
          const scallop = 0.11 + 0.25 * sin(x % 6 * PI / 6);
          const valance = y > folds ? scallop * (y === folds + 1 ? 0.85 : 1) : 0;
          const dx = j >= folds ? 0.04 : (j % 2 ? -1 : 1) * gather[x];
          const dy = j >= folds ? 0.24 : sag[x];
          const len = 1 / hypot(dx, dy);
          pos[offset] = -11.23 + (y < folds ? y % 2 * gather[x] : valance * 0.15) + ripple[x] * y / height;
          pos[offset + 1] = 4.24 - Math.min(y, folds) * sag[x] - valance;
          pos[offset + 2] = -10.87 + 6.32 * x / width;
          nm[offset] = dy * len;
          nm[offset + 1] = dx * len;
          nm[offset + 2] = 0;
          offset += 3;
        }
      }
      // The idle end is pinned on the bench but the fringe is free.
      for (let j = 0; j < rows; j++) for (let i = 0; i < columns; i++) {
        for (let v = 0; v < 4; v++) {
          const x = (v === 1 || v === 2 ? i + 1 : i) / columns;
          const y = v < 2 ? j : j + 1;
          const hang = Math.max(0, y - 6) / 4;
          const wave = sin(7.5 * x + t * 4.7);
          pos[offset] = -16.61 + 0.389 * x + hang * 0.043;
          pos[offset + 1] = 0.998 + 0.006 * cos(11 * x) - hang * (0.324 - 0.036 * sin(PI * x));
          pos[offset + 2] = -5.61 + Math.min(6, y) * 0.089 + hang * (0.056 + wind * 0.044 * wave);
          nm[offset] = -0.12 * wave;
          nm[offset + 1] = y < 6 ? 1 : 0.12;
          nm[offset + 2] = y < 6 ? 0 : 0.99;
          offset += 3;
        }
      }
    };
  };
}
