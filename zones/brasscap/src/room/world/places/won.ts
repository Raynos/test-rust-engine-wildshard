// The two strongholds once the story has won them (game/data/town-stages.ts, places `houses` and `mission`): the
// railway's cloths where the Tin Hand's rags and the flock's banners hung, long enough to be known from the far side
// of the canyon and from Main Street; paper lanterns; washing out; a fire with a pot on it; the gate's bell back in its
// niche. Still pieces, but for two campfires. The people are in game/data/town-people.ts.
import type { MeshBuilder } from '../../chars/build.ts';
import type { Dresser } from '../dress.ts';
import { HOUSES } from '../houses.ts';
import { MISSION } from '../mission.ts';
import { MISSION_TOP } from '../place-data.ts';
import { drop, flag, flowerTub, lanterns, pennants, washing, RAIL_GOLD, RAIL_GREEN } from '../props/bunting.ts';
import { baulk } from '../props/joinery.ts';
import { WOOD, barrel, campfire, crate } from '../props/town.ts';
import { brassBell } from './furniture.ts';
import { CLOTH, hoarding } from './street-stages.ts';
import { plankBench } from './used.ts';

const E = Math.PI / 2;
const POLE = 0x805033;
const pole = (m: MeshBuilder, x: number, y: number, z: number, h: number): void => baulk(m, [x, y - 0.3, z], [x, y + h, z], 0.09, 0.09, POLE, { caps: 2, seed: x + z });

/** `lipZ`: where the alcove's floor ends; `hung`: the houses on the face, where the face is behind each, and the room under its front edge. */
export function housesWon(d: Dresser, lipZ: (x: number) => number, hung: readonly { x: number; y: number; z: number; room: number }[]): void {
  const g = (x: number, z: number): number => d.ground.heightAt(x, z);
  const floor = HOUSES.floor;
  d.staged('houses-won', () => {
    // ---- the rim, where the ledge leaves the mesa: the notice says something else, and there is a pot on
    d.place(102.2, 277.6, 0.75, (m) => hoarding(d, m, 'Come on down', 'Mind the fourth rung', 2.6, 1.0, 1.1, CLOTH));
    d.place(108, 272.3, 0, (m) => campfire(d, m, 0, 0));
    d.place(106.2, 270.6, 0.8, (m) => plankBench(m, 1.7, 0.44));
    d.place(110.3, 270.9, 0.3, (m) => {
      crate(m, 0, 0, 0, 0.7, 0, WOOD.ochre);
      crate(m, 0.1, 0.85, 0, 0.55, 0.4, WOOD.green);
    });
    d.solid(110.3, 270.9, 0.3, g(110.3, 270.9), 0, 0.4, 0.4, 0.4, 0.45, 0.8);
    // (at the brink, where the road along the river and the hill's yard both see it)
    d.place(98.4, 278.9, -0.5, (m) => {
      m.scale(2.3);
      flag(m, 0, 0, 3.9, 0);
    });
    d.post(98.4, g(98.4, 278.9), 278.9, 0.16, 8);
    // the ledge to the crack, lit
    d.place(0, 0, 0, (m) => {
      const at = ([[102.6, 279.2], [95.2, 279.3], [88.4, 278.9]] as const).map(([x, z]) => {
        pole(m, x, g(x, z), z, 2.7);
        return [x, g(x, z) + 2.7, z] as [number, number, number];
      });
      for (let i = 0; i < 2; i++) lanterns(m, at[i]!, at[i + 1]!, 0.5, 1.5, 1.2);
    }, 0);

    // ---- the alcove: cloths down the face from its lip, and lanterns along it
    for (const [x, h] of [[83.6, 9.5], [90.4, 8], [110.4, 9]] as const) d.place(x, lipZ(x) + 0.42, 0, (m) => drop(m, 2.5, h, x), floor + 0.5);
    d.place(0, 0, 0, (m) => {
      const lip = (x: number): [number, number, number] => [x, floor + 3.1, lipZ(x) - 0.95];
      for (const x of [80, 87.6, 95.4, 107.2, 113.2]) pole(m, ...lip(x).map((v, i) => (i === 1 ? floor : v)) as [number, number, number], 3.1);
      for (const [a, b] of [[80, 87.6], [87.6, 95.4], [107.2, 113.2]] as const) lanterns(m, lip(a), lip(b), 0.6, 1.3, 1.6);
      washing(m, [88.6, floor + 2.15, 279.1], [94.8, floor + 2.15, 279.3], 4);
    }, 0);
    d.place(91.6, 280.6, 0, (m) => campfire(d, m, 0, 0, 0, 0.85), floor);
    d.place(94.1, 280.9, -1.2, (m) => plankBench(m, 1.5, 0.44), floor);
    d.place(0, 0, 0, (m) => {
      flowerTub(m, 95.6, floor, 279.2, 2);
      flowerTub(m, 88.2, floor, 281.3, 5);
    }, 0);

    // ---- down the Walk: a string on every deck
    const W = HOUSES.walk;
    for (const y of W.ys)
      d.place(0, 0, 0, (m) => {
        const a: [number, number, number] = [W.x0 + 0.15, y + 3.0, W.z1 - 0.12];
        const b: [number, number, number] = [W.x1 - 0.15, y + 3.0, W.z1 - 0.12];
        for (const [x, , z] of [a, b]) pole(m, x, y, z, 3.0);
        lanterns(m, a, b, 0.55, 1.7, 1.6);
      }, 0);
    // and washing out on the houses that hang beside it
    hung.forEach(({ x, y, z }, i) => {
      if (i % 2) return;
      d.place(0, 0, 0, (m) => washing(m, [x - 2.2, y + 2.15, z + 3.2], [x + 2.2, y + 2.15, z + 3.2], 20 + i), 0);
    });

    // the face itself, for whoever goes by on the river or the line: great cloths off the lower houses' front edges, and
    // lanterns as big as a door from house to house (clear of the hoist's way down)
    for (const i of [2, 6, 8, 9, 10, 11]) {
      const { x, y, z, room } = hung[i]!;
      if (room > 5) d.place(x, z + 3.55, 0, (m) => drop(m, 4.4, room - 1, i), y - 0.1);
    }
    d.place(0, 0, 0, (m) => {
      const edge = (i: number, side: number): [number, number, number] => [hung[i]!.x + side * 2.6, hung[i]!.y + 0.6, hung[i]!.z + 3.7];
      for (const [a, b, side] of [[2, 3, -1], [8, 10, -1], [6, 7, 1], [9, 11, 1]] as const) lanterns(m, edge(a, side), edge(b, side), 1.2, 3.4, 3.4);
    }, 0);

    // ---- the Landing: the mast has another flag, and the river may tie up
    const L = HOUSES.wharf;
    d.place(L.x0 + 3.6, L.z0 + 3.2, 0.4, (m) => {
      m.translate(0, 2.6, 0).scale(2);
      flag(m, 0, 0, 2.2, 0);
    }, L.y);
    d.place(86.2, 328.7, Math.PI, (m) => hoarding(d, m, 'The Landing', 'No powder. Tie up free.', 2.8, 1.0, 1.2, CLOTH), L.y);
    d.solid(86.2, 328.7, 0, L.y, 0, 1.2, 0.07, 1.45, 1.2, 0.1);
    d.place(0, 0, 0, (m) => {
      const Y = L.y + 3.1;
      pennants(m, [L.x0 + 0.4, Y, L.z1 - 0.4], [L.x1 - 1.6, Y + 1.8, L.z1 - 1.8], 0.7, [RAIL_GREEN, RAIL_GOLD, 0xe6dcc6], 0.8, 0.55);
      lanterns(m, [L.x0 + 0.4, Y, L.z1 - 0.4], [L.x0 + 0.4, Y, L.z0 + 3.4], 0.6, 1.7, 1.2);
      barrel(m, 90.6, 338.4, L.y, WOOD.ochre);
      barrel(m, 91.3, 338.9, L.y);
      crate(m, 89.6, 338.9, L.y, 0.7, 0.2, WOOD.green);
    }, 0);
    d.solid(90.5, 338.7, 0, L.y, 0, 0.45, 0, 1.3, 0.45, 0.5);
  });
}

export function missionWon(d: Dresser): void {
  const y = MISSION.top;
  const T = MISSION_TOP.tower;
  d.staged('mission-won', () => {
    // ---- the gate over Boot Hill: cloths on its piers, lamps by the arch, and a bell in the niche again
    d.place(126.5, 238, E, (m) => {
      for (const s of [-1, 1]) {
        m.push().translate(s * 2.75, 6.1, 0.2);
        drop(m, 1.15, 3.4, s + 3);
        m.pop();
        flowerTub(m, s * 3.4, 0.02, 0.65, 4 + s);
      }
      m.push().translate(0, 7.55, 0.42);
      brassBell(m, 0.3);
      m.pop();
      lanterns(m, [-3.6, 5.9, 0.6], [3.6, 5.9, 0.6], 0.55, 1.1);
      d.sign(m, 'The Mission', -2.75, 2.05, 0.09, 1.66, 0.54, { ...CLOTH, sub: 'Open · Wipe your boots' });
    }, d.ground.heightAt(126.6, 238) + 0.05);

    // ---- the tower: a cloth down every face of it, and strings of lanterns from the belfry to the edge of the rock
    for (let f = 0; f < 4; f++)
      d.place(T.x, T.z, f * E, (m) => {
        m.translate(0, 13.8, T.half + 0.12);
        drop(m, 2.3, 8.2, f + 1);
      }, y);
    d.place(0, 0, 0, (m) => {
      const from = (dx: number, dz: number): [number, number, number] => [T.x + dx * 2.4, y + 18.1, T.z + dz * 2.4];
      lanterns(m, from(-1, 0), [86.2, y + 11.6, T.z], 1.6, 2.1, 2.2);
      for (const [x, z, dx, dz] of [[112.5, 232.5, 1, 1], [106.8, 243.5, 0, 1]] as const) {
        pole(m, x, y, z, 3.4);
        lanterns(m, from(dx, dz), [x, y + 3.4, z], 1.4, 2.1, 2.2);
      }
      // the east walk of the cloister is where the washing dries
      washing(m, [100.4, y + 2.15, 230.4], [100.4, y + 2.15, 236.6], 6);
      for (const s of [-1, 1]) flowerTub(m, 84.5, y, T.z + s * 2.5, 6 + s);
    }, 0);
    for (const [x, z] of [[112.5, 232.5], [106.8, 243.5]] as const) d.post(x, y, z, 0.12, 3.4);
  });
}
