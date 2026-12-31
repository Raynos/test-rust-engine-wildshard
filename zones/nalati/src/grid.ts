// The land's grid.
import type { BufferGeometry } from 'three';

/**
 * Splits every second square of the land the other way, as the room does (world/terrain.ts `buildTerrain`: "so ridgelines do not show a grain"). The points stay where they are, so the
 * zone's edge does too. On a steep bank the middle of a square lies elsewhere with each split, by half a metre at the lake: there our bank hid the outlet and a stone that the room shows.
 * `land` is a square grid as zone.ground() makes it, rows of z.
 */
export function turnSplits(land: BufferGeometry): void {
  const all = land.index!.array, row = Math.sqrt(land.getAttribute('position').count), out: number[] = []; if (all.length !== (row - 1) ** 2 * 6) throw new Error('nalati: the land is not a whole square grid');
  for (let j = 0; j < row - 1; j++) for (let i = 0; i < row - 1; i++) { const a = j * row + i, b = a + 1, c = a + row, d = c + 1; out.push(...((i + j) & 1 ? [a, c, b, b, c, d] : [a, c, d, a, d, b])); }
  land.setIndex(out);
}
