import { ROAD_SAMPLES, ROADS } from './layout.ts';

/** Catch basins on the haul road. Offset and length are measured along its surveyed cross-section. */
const road = ROAD_SAMPLES[1];
export const SLAG_SUMPS = [
  [135, 1, 3.2], [145, -1, 3.7], [156, 1, 4.3], [174, -1, 3.4], [195, 1, 3.6], [211, -1, 3.0],
].map(([station, side, length]) => {
  const i = road.findIndex(([x]) => x >= station);
  const dx = road[i + 1][0] - road[i - 1][0], dz = road[i + 1][1] - road[i - 1][1];
  const run = Math.hypot(dx, dz), tx = dx / run, tz = dz / run;
  const offset = side * (ROADS[1].w - 0.52);
  return { x: road[i][0] + tz * offset, z: road[i][1] - tx * offset, tx, tz, length };
});
