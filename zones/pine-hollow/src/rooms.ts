// Which rooms of the mines see which rock, so that a phone has all of a room while someone is in it, and none of it elsewhere. A list of copies is asked for by the cube round its ball, at any detail inside it.
// The cook puts into one list what ends at the same metres: so each room's things get an end of their own (ends.ts), and after the cook the list's ball is widened to hold the room (`rooms.txt`, tools/rooms.ts).
// On 29 December a phone's small store lacked walls at 71 of 94 places down here, and 96,000 triangles of the mines were loaded at the watermill above them.
type Box = readonly [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
/** `walk`: where one can stand, from the floor to a good head above it, by the room's own plan (room/world/mineplan.ts). `up`: how far above that its rock reaches. `sees`: more than what lies round it. */
export interface Room { walk: Box; up?: number; sees?: readonly Box[] }
/** Metres round a room in which what stands belongs to it. */
export const ROUND = 16;
export const ROOMS: Readonly<Record<string, Room>> = {
  hall: { walk: [88, -34, -128, 136, -31, -32], up: 30, sees: [[80, -60, -24, 130, -40, 10]] },
  stair: { walk: [104, -58, -50, 120, -32, -6], up: 30 },
  market: { walk: [20, -58, -52, 126, -48, 16], up: 30, sees: [[90, -30, -115, 134, -20, -80], [0, -84, -4, 44, -58, 34]] },
  lift: { walk: [14, -84, 20, 53, -80, 63], sees: [[-60, -145, 20, 55, -50, 90]] },
  forge: { walk: [-52, -84, 34, -8, -80, 70], sees: [[-68, -90, 20, 56, -68, 70]] },
  foundry: { walk: [-6, -86, 93, 42, -82, 139], sees: [[-30, -92, 30, 24, -68, 92]] },
  gallery: { walk: [4, -168, 24, 48, -164, 58], up: 52 },
  stope: { walk: [36, -196, -30, 84, -174, 18], up: 30 },
  arena: { walk: [-28, -222, -28, 28, -218, 28], up: 34 },
  glimmer: { walk: [-126, -104, -96, -54, -92, -28], up: 30 },
  batroost: { walk: [-184, -78, -40, -126, -70, 10], up: 60, sees: [[-155, -90, 25, -140, -70, 40]] },
  tarn: { walk: [-162, -92, 64, -94, -86, 128] },
  nest: { walk: [-76, -66, -192, -5, -60, -146], up: 36 },
};
/** The boxes in which the middle of a thing lies that the room sees. */
export const seen = ({ walk: [x0, y0, z0, x1, y1, z1], up = ROUND + 6, sees = [] }: Room): Box[] => [[x0 - ROUND, y0 - ROUND, z0 - ROUND, x1 + ROUND, y1 + up, z1 + ROUND], ...sees];
export const holds = (b: Box, x: number, y: number, z: number): boolean => x >= b[0] && y >= b[1] && z >= b[2] && x <= b[3] && y <= b[4] && z <= b[5];
/** The rooms that see what has its middle here, by name; none for what hangs in the shafts between. */
export const roomsOf = (x: number, y: number, z: number): string => Object.keys(ROOMS).filter((n) => seen(ROOMS[n]).some((b) => holds(b, x, y, z))).join('+');

/** What tools/balls reads after the cook. The places are only for the cost it writes down. */
export function roomsText(): string {
  const out = ['# Made by tools/rooms.ts from src/rooms.ts: change that one. Walkable boxes of the mines, and in which boxes the things have their middle that one sees from there.'];
  for (const [n, r] of Object.entries(ROOMS)) out.push(`room ${n} = ${r.walk.join(',')}`);
  for (const [n, r] of Object.entries(ROOMS)) for (const b of seen(r)) out.push(`${n} : mines.* @ ${b.join(',')}`);
  for (const [n, at] of Object.entries({ camp: [60, 12.28, 204], mill: [130.8, 8.4, 28.4], falls: [144, 9.5, -146], plaza: [-14, 132.2, 21], greathall: [107.95, -32.2, -105.06], track: [106.3, -50.2, 10.1] })) out.push(`place ${n} = ${at.join(',')}`);
  return out.join('\n') + '\n';
}
