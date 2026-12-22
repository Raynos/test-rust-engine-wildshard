// Fixed transport lines shared by the world builder and the runtime: the Rail City monorail loop,
// the Throat cable car, and the server pagoda that hangs under the Crown.
import { floorY } from '../core/constants.ts';

// ---- monorail: a rounded rectangle on level 7, through the four megapillars at (+-92, +-92)
export const RAIL = { level: 7, hx: 150, hz: 92, r: 36, y: 14, deckW: 2.8 };
const SX = RAIL.hx - RAIL.r, SZ = RAIL.hz - RAIL.r, ARC = (Math.PI * RAIL.r) / 2;
const SEG = [SX, ARC, SZ * 2, ARC, SX * 2, ARC, SZ * 2, ARC, SX];
export const RAIL_LEN = SEG.reduce((a, b) => a + b, 0);
/** distance along the loop of the two stations (south: 0) */
export const RAIL_STATIONS = [0, SX + ARC + SZ * 2 + ARC + SX];

export interface RailPt { x: number; z: number; tx: number; tz: number; }

/** point and tangent at distance s along the loop (starts over the south avenue, heading east) */
export function railAt(s: number, out: RailPt): RailPt {
  s = ((s % RAIL_LEN) + RAIL_LEN) % RAIL_LEN;
  const { hx, hz, r } = RAIL;
  const arc = (cx: number, cz: number, a0: number, d: number) => {
    const a = a0 - d / r; // clockwise seen with +z down the screen
    out.x = cx + Math.cos(a) * r; out.z = cz + Math.sin(a) * r;
    out.tx = Math.sin(a); out.tz = -Math.cos(a);
  };
  let i = 0;
  while (s > SEG[i] && i < SEG.length - 1) s -= SEG[i++];
  switch (i) {
    case 0: out.x = s; out.z = hz; out.tx = 1; out.tz = 0; break;
    case 1: arc(SX, SZ, Math.PI / 2, s); break;
    case 2: out.x = hx; out.z = SZ - s; out.tx = 0; out.tz = -1; break;
    case 3: arc(SX, -SZ, 0, s); break;
    case 4: out.x = SX - s; out.z = -hz; out.tx = -1; out.tz = 0; break;
    case 5: arc(-SX, -SZ, -Math.PI / 2, s); break;
    case 6: out.x = -hx; out.z = -SZ + s; out.tx = 0; out.tz = 1; break;
    case 7: arc(-SX, SZ, Math.PI, s); break;
    default: out.x = -SX + s; out.z = hz; out.tx = 1; out.tz = 0; break;
  }
  return out;
}

// ---- cable car: from the Teahouse Terraces rim (6) down through the Throat to the Lantern Market (4)
export const CABLE = {
  a: { x: 2, y: floorY(6) + 4.2, z: 38, level: 6 },
  b: { x: -42, y: floorY(4) + 4.2, z: -6, level: 4 },
};

// ---- the server pagoda: hung in the Throat under the Crown. Tier floors, top to bottom.
export const PAGODA = {
  r: 14,
  hubY: floorY(9),
  tiers: [floorY(9) - 10, floorY(9) - 20, floorY(9) - 30, floorY(9) - 40],
  /** door angle of each tier (the hub's gate is doors[0]); the outside ramp runs door to door */
  doors: [Math.PI / 2, Math.PI / 2 + 2.1, Math.PI / 2 + 4.2, Math.PI / 2 + 6.3, Math.PI / 2 + 8.4],
  crownY: floorY(9) + 34,
  crownR: 19,
  /** where the final fight respawns the Courier: on the hub, inside its rim (it was 14.1 m out, past the 14 m hub: no ground) */
  respawn: { x: 9.3, z: -7.6 },
};

/**
 * Where each ride sets the Courier down (feet, at the exact height it teleports to; core/rides.ts). The
 * runtime still passes them through open ground (Game.placeOpen); tests/world-safety.test.ts holds them open.
 */
export const RIDE_EXITS = {
  /** the cable car's level-6 landing (the car's end a, stepped 2.6 m out) */
  cableA: { level: CABLE.a.level, x: CABLE.a.x, y: floorY(CABLE.a.level) + 0.3, z: CABLE.a.z + 2.6 },
  /** the cable car's level-4 landing */
  cableB: { level: CABLE.b.level, x: CABLE.b.x - 2.6, y: floorY(CABLE.b.level) + 0.3, z: CABLE.b.z },
  /** the vein lift on the pagoda hub, and at the Crown */
  liftHub: { level: 9, x: 10.9, y: PAGODA.hubY + 0.2, z: -6.3 },
  liftCrown: { level: 9, x: 10.9, y: PAGODA.crownY + 0.2, z: -6.3 },
} as const;
