// The lift is behind the station. Seen from the line, the way round is
// to the right. The left end runs to the long stair down into the wash.
import type { MeshBuilder } from '../../chars/build.ts';
import type { Dresser } from '../dress.ts';
import { IRON_DARK, baulk, tbox, wire } from '../props/joinery.ts';
import { lanternBody } from '../props/town.ts';
import { nameBoard } from './boards.ts';

const green = 0x245344;
const gold = 0xeeba5a;

/** A fingerboard in the same livery at both turns. The arrow is painted
 * on a wooden extension so its head survives even at a glancing angle. */
function fingerboard(d: Dresser, m: MeshBuilder, text: string, width: number, dir: -1 | 1) {
  nameBoard(d, m, text, 0, 0, 0, width, 0.49, { bg: '#163e34', ink: '#ffdf8c', border: '#d39b44' });
  const end = dir * (width / 2 + 0.32);
  tbox(m, end, 0, -0.033, 0.55, 0.58, 0.06, green);
  tbox(m, end - dir * 0.09, 0, 0.002, 0.28, 0.09, 0.013, gold);
  const tip = m.vert(end + dir * 0.229, 0, 0.01, gold);
  const a = m.vert(end + dir * 0.008, dir * 0.185, 0.01, gold);
  const b = m.vert(end + dir * 0.008, -dir * 0.185, 0.01, gold);
  m.tri(tip, a, b);
  tbox(m, dir * 0.27, 0.315, -0.036, width + 0.73, 0.06, 0.15, green);
}

/** In the platform frame, with the walking surface at y = 0. Nothing
 * stands in the path. The supports are the porch, notice board and rail. */
export function longDropWay(d: Dresser, m: MeshBuilder) {
  // The first board is above the bench where the drifter wakes.
  m.push().translate(-6.31, 2.32, 3.05).rotate(0, Math.PI / 2, 0);
  fingerboard(d, m, 'LIFT', 1.44, 1);
  for (const x of [-0.55, 1.03]) wire(m, [x, 0.31, 0], [x, 0.31, -0.43], 0.027, IRON_DARK);
  wire(m, [1.61, 0.4, -0.41], [1.61, 0.4, 0.12], 0.023, IRON_DARK);
  lanternBody(m, 1.61, -0.013, 0.1, true, 0.09, 0.95);
  m.pop();

  // Cantilever off the near post of the notice board. Its arrow points
  // into the gap beside the bench, one turn before the luggage trolley.
  const z = -8.34;
  baulk(m, [-7.9, 2.03, z], [-7.9, 3.32, z], 0.145, 0.14, green, { up: [0, 0, 1] });
  baulk(m, [-7.99, 3.16, z], [-3.14, 3.16, z], 0.14, 0.16, green);
  baulk(m, [-7.9, 2.28, z - 0.05], [-6.36, 3.13, z - 0.05], 0.095, 0.13, green);
  m.push().translate(-5.2, 2.67, z + 0.14);
  fingerboard(d, m, 'THE LONG DROP', 2.59, -1);
  for (const x of [-1.53, 1.01]) wire(m, [x, 0.32, -0.037], [x, 0.52, -0.14], 0.022, IRON_DARK);
  m.pop();
  lanternBody(m, -3.44, 2.66, z, true, 0.1, 1.25);
  d.lamps.push({ pos: m.xf(-4.03, 2.35, z + 0.65), color: 0xffae51, radius: 5.7, intensity: 0.72, flicker: 0.08 });

  // Carry the same glass past the gable window and onto the newel.
  wire(m, [-12.96, 2.69, -6.53], [-12.96, 2.69, -7.11], 0.026, IRON_DARK);
  wire(m, [-12.96, 2.4, -6.53], [-12.96, 2.69, -6.96], 0.019, IRON_DARK);
  lanternBody(m, -12.96, 2.23, -7.06, true, 0.09, 1.1);
  // The middle post leaves the name on the landing clear. The lamp on
  // the end post used to shine straight into the eye on the last turn.
  baulk(m, [-15.52, 1.09, -8.81], [-15.52, 2.57, -8.81], 0.128, 0.128, green, { up: [0, 0, 1] });
  tbox(m, -15.52, 2.49, -9.05, 0.108, 0.09, 0.66, green);
  for (const y of [1.23, 1.39, 2.38]) tbox(m, -15.52, y, -8.81, 0.139, 0.054, 0.139, gold);
  lanternBody(m, -15.52, 1.99, -9.28, true, 0.09, 1.14);
  d.lamps.push({ pos: m.xf(-15.16, 1.86, -9.15), color: 0xffae51, radius: 5.9, intensity: 0.68, flicker: 0.08, haloScale: 0.5 });
  // A short piece of painted timber nailed flat to the handrail.
  m.push().translate(-15.46, 0.99, -7.81).rotate(0, Math.PI / 2, 0.012);
  baulk(m, [-0.31, 0, 0], [0.31, 0, 0], 0.055, 0.2, green, { seed: 36, arris: true });
  for (const s of [-1, 1]) {
    tbox(m, 0, s * 0.082, 0.029, 0.57, 0.007, 0.005, 0xb98b43);
    tbox(m, s * 0.268, 0, 0.03, 0.016, 0.016, 0.008, IRON_DARK, 0.3);
  }
  tbox(m, 0.052, 0, 0.029, 0.35, 0.034, 0.005, gold);
  m.tri(m.vert(-0.232, 0, 0.033, gold), m.vert(-0.108, -0.067, 0.033, gold), m.vert(-0.108, 0.067, 0.033, gold));
  m.pop();
}
