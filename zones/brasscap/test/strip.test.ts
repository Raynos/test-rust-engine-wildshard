import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MeshBuilder } from '../src/room/chars/build.ts';
import { stationEquipment } from '../src/room/world/props/rolling-stops.ts';
import { nearestTrackS } from '../src/room/world/rail.ts';
import type { Dresser } from '../src/room/world/dress.ts';
import { isSoft } from '../src/cuts/soft.ts';

/** What a station puts beside the line, in the zone's metres: each triangle, and whether people go through it. */
function station(x: number, z: number, side: -1 | 1): { corners: [number, number, number][]; soft: boolean }[] {
  const m = new MeshBuilder(), nothing = (): void => {};
  const d = {
    place: (px: number, pz: number, yaw: number, fn: (m: MeshBuilder, y: number) => void, y = 0) => { m.push().translate(px, y, pz).rotate(0, yaw, 0); fn(m, y); m.pop(); },
    far: (_: number, fn: () => void) => fn(), solid: nothing, post: nothing, aprons: [], physics: { addTrimesh: nothing }, ground: { heightAt: () => 0 },
  } as unknown as Dresser;
  stationEquipment(d, nearestTrackS(x, z), side);
  const all = [];
  for (let t = 0; t < m.idx.length; t += 3) {
    const corners = [0, 1, 2].map((k) => { const i = m.idx[t + k]! * 3; return [m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!].map(Math.fround) as [number, number, number]; });
    all.push({ corners, soft: isSoft(corners) });
  }
  return all;
}

for (const [name, x, z, side] of [['Brasscap Halt', 264, 206, -1], ['Underhalt', 317, 478, 1]] as const) test(`${name}: nobody bumps into the trim along the platform, and what stands on it still holds them`, () => {
  const all = station(x, z, side), soft = all.filter((t) => t.soft);
  // 4 pieces of the trim at least, each with 7 boxes or more
  assert.ok(soft.length >= 4 * (7 * 12), `${soft.length} triangles of the trim`);
  const top = Math.max(...soft.flatMap((t) => t.corners.map((c) => c[1]))), over = all.filter((t) => t.corners.every((c) => c[1] > top + .01));
  assert.ok(over.length > 200); assert.ok(over.every((t) => !t.soft));
});
