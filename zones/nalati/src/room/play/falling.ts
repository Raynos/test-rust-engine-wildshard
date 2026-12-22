import { either } from '../../travel.ts';
// Falling (order 5.12; V2-PLAN P6, "Levels and reward"): a fall costs a minute, never ten. The rider wakes at the
// nearest fire with his horse beside him: the camp's, or one of the herders' fires out in the valley, so nowhere in
// the valley is more than a short ride from where he fell. Pure: the game (game.ts) asks it where to wake.

/** The herders' fires out in the valley (each has a herder's yurt-tent and a pot; their look is the Fable lane's). */
export const HERDER_FIRES: ReadonlyArray<{ id: string; name: string; x: number; z: number }> = [
  { id: 'fire_north', name: 'the Panlong herders\' fire', x: either(22, 37), z: either(-150, -152) },   // travel: off the wide road
  { id: 'fire_northwest', name: 'the lotus herders\' fire', x: -130, z: -95 },
  { id: 'fire_west', name: 'the Wolf Road fire', x: -165, z: 22 },
  { id: 'fire_southwest', name: 'the meadow fire', x: -150, z: 150 },
  { id: 'fire_east', name: 'the Kings Road fire', x: 160, z: 20 },
  { id: 'fire_northeast', name: 'the high pasture fire', x: 160, z: -130 },
  { id: 'fire_southeast', name: 'the mounds\' fire', x: 150, z: 150 },
  { id: 'fire_far_north', name: 'the pass fire', x: -60, z: -215 },
];

/** What a fall costs, s: the fall's own seconds (game.ts deadT) and the ride back at a canter. */
export const FALL = { downS: 3.6, canter: 8.6 } as const;

export interface WakeSpot { x: number; z: number; name: string }

/**
 * Where a rider who fell at (x, z) wakes: before he has come to the camp, on the road in; after, at the nearest of
 * the camp's fire and the herders' fires.
 */
export function wakeAt(x: number, z: number, camp: { x: number; z: number }, road: { x: number; z: number }, arrived: boolean): WakeSpot {
  if (!arrived) return { x: road.x, z: road.z, name: 'the road in' };
  let best: WakeSpot = { x: camp.x, z: camp.z, name: 'the fire' };
  let bd = Math.hypot(camp.x - x, camp.z - z);
  for (const f of HERDER_FIRES) {
    const d = Math.hypot(f.x - x, f.z - z);
    if (d < bd) {
      bd = d;
      best = { x: f.x, z: f.z, name: f.name };
    }
  }
  return best;
}

/** The seconds a fall at (x, z) costs a rider who has come to the camp: down, then back to where he fell. */
export function fallCost(x: number, z: number, camp: { x: number; z: number }): number {
  const w = wakeAt(x, z, camp, camp, true);
  return FALL.downS + Math.hypot(w.x - x, w.z - z) / FALL.canter;
}

/** A fall at a boss's arena (Gate 4, boss-captain): he wakes this far outside its ring, m, if he fell within `near` of it. */
export const ARENA_WAKE = { out: 3, near: 40 } as const;

/**
 * Where a rider who fell fighting at an arena (a step whose mark is the arena: the Captain's circle) wakes: at its
 * edge, on the side furthest from where the valley's foes gather (`foes`: the spawn groups' places, the arena's own
 * left out), not at the nearest fire 45 m off with the balbals' field between him and the circle. Null when he fell
 * away from it.
 */
export function arenaWake(
  x: number, z: number, arena: { x: number; z: number; r: number; name: string }, foes: ReadonlyArray<{ x: number; z: number }>,
): WakeSpot | null {
  if (Math.hypot(x - arena.x, z - arena.z) > arena.r + ARENA_WAKE.near) return null;
  const R = arena.r + ARENA_WAKE.out;
  const n = arena.name;
  const name = n.startsWith('The ') ? 'the ' + n.slice(4) : /^\S+'s /.test(n) ? n : 'the ' + n;
  let best: WakeSpot | null = null;
  let bd = -1;
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    const px = arena.x + Math.sin(a) * R;
    const pz = arena.z + Math.cos(a) * R;
    let d = Infinity;
    for (const f of foes) d = Math.min(d, Math.hypot(f.x - px, f.z - pz));
    if (d > bd) {
      bd = d;
      best = { x: px, z: pz, name };
    }
  }
  return best;
}
