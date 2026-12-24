// A thread of its own, where `travel` stays off: the room's land as the chart has it, and what each spot of it is painted as (paint-check.ts).
import './node-world.ts';
import { parentPort, workerData } from 'node:worker_threads';
import { Color } from 'three';
import { SEA } from '../shaders/common.ts';
import { paintOf } from '../shaders/land.ts';
import type { Spots } from './paint-check.ts';
import { upperColor } from './room/render/terrainMesh.ts';
import { ISLES, ISLE_LIST } from './room/world/layout.ts';
import { Terrain } from './room/world/terrain.ts';

const T = new Terrain(), n = T.n, c = new Color(), around: number = workerData.around;
const out: Spots = { isles: ISLE_LIST.map((i) => i.id), isle: [], at: [], paint: [] };
for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
  const k = j * n + i, h = T.upper[k], isle = T.isle[k]; if (isle < 0 || h < SEA) continue;
  const x = T.origin + i * T.cell, z = T.origin + j * T.cell;
  const up = 1 / Math.hypot(1, (T.upper[k + 1] - T.upper[k - 1]) / (2 * T.cell), (T.upper[k + n] - T.upper[k - n]) / (2 * T.cell));
  upperColor(x, z, h, up, isle, c); out.isle.push(isle); out.at.push(x, h, z, up);
  out.paint.push(paintOf(c.r, c.g, c.b, h - SEA, Math.hypot(x - ISLES.port.x, z - ISLES.port.z) < around));
}
parentPort!.postMessage(out);
