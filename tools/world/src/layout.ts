// The layout file: which zone stands where, and which way round.
import { make, randomFrom, repeats, type Grid, type Wish } from './shuffle.ts';
import { GATE_STEP, SIDES, type Side } from './solid.ts';

export interface Kind { name: string; /** null: nobody could look. */ gates: Record<Side, { height: number | null; open: boolean }> | null }
export interface Plan extends Wish { turn: boolean; shard: (name: string) => string }
export interface World extends Grid { turns: number[]; text: string }

/** A zone may be turned if a road can go in on every side: then its gates line up whichever way it stands. */
export const canTurn = (k: Kind): boolean => k.gates !== null && SIDES.every((s) => k.gates![s].open);
/** The side of a zone that looks to `side` of the world after so many quarter turns anti-clockwise from above. */
export const facing = (side: Side, turn: number): Side => SIDES[(SIDES.indexOf(side) + turn) % 4];

export function build(plan: Plan, kinds: readonly Kind[]): World {
  const grid = make(plan), { size, cells, names } = grid, notes = [...grid.notes], next = randomFrom(grid.seed ^ 0x5bd1e995), mid = (size - 1) / 2, of = new Map(kinds.map((k) => [k.name, k]));
  const turns = cells.map((c, i) => {
    const r = Math.floor(next() * 4), x = i % size, z = (i - x) / size, k = of.get(names[c]);
    return plan.turn && k && canTurn(k) && Math.max(Math.abs(x - mid), Math.abs(z - mid)) > 1 ? r : 0;      // the trailer's own cells stand as they were
  });
  const used = new Set(cells);
  for (const k of kinds) if (k.gates && used.has(names.indexOf(k.name))) for (const s of SIDES) if (!k.gates[s].open) notes.push(`${k.name}: the road doesn't meet its ${s} gate. ${k.gates[s].height === null ? 'There is no ground there.' : `The land is at ${k.gates[s].height!.toFixed(2)} m, and the most is ${GATE_STEP} m.`}`);
  if (plan.turn && grid.repeats) { const left = repeats(cells.map((c, i) => c * 4 + turns[i]), size); notes.push(`Counting which way each zone stands, ${left} blocks of 3 x 3 have come before.`); }
  return { ...grid, notes, turns, text: written(plan.seed, grid, turns, plan.shard) };
}

/** The file that `cook world` reads. One row of the world to a line, so that two can be compared by eye. */
export function written(seed: number, { size, cells, names }: Grid, turns: readonly number[] = [], shard = (name: string): string => `${name}.wshard`): string {
  const rows = Array.from({ length: size }, (_, z) => '    ' + cells.slice(z * size, z * size + size).map((c, x) => { const t = turns[z * size + x]; return t ? `{"shard":${c},"turn":${t}}` : `{"shard":${c}}`; }).join(', '));
  return `{\n  "seed": ${seed},\n  "half": ${(size - 1) / 2},\n  "shards": ${JSON.stringify(names.map(shard))},\n  "cells": [\n${rows.join(',\n')}\n  ]\n}\n`;
}

export function show(w: World): string {
  const count = w.names.map((n, k) => `${n} ${w.cells.filter((c) => c === k).length}`).join(', '), wide = Math.max(...w.names.map((n) => n.length)) + 2;
  const map = w.size > 9 ? '' : '\n' + Array.from({ length: w.size }, (_, z) => '  ' + w.cells.slice(z * w.size, (z + 1) * w.size).map((c, x) => (w.names[c] + '>v<'.charAt(3 - w.turns[z * w.size + x])).padEnd(wide)).join(' ')).join('\n');
  return `${w.size} x ${w.size} cells: ${count}. ${w.touching} neighbours alike, ${w.repeats} blocks of 3 x 3 repeated, ${w.turns.filter(Boolean).length} zones turned.${map}`;
}
