// How the cook fits a road piece to the lands beside it. Plain numbers in and out, so it can be written again in Rust;
// the tests in test/ say what has to hold. Metres everywhere, y 0 is the road.
//
// A piece is placed in its own space: x across the road, z along it. A land's edge is a line of heights along the side
// of its square, from s = -250 to 250. Three rules:
//   strip  y += verge(s) * slope(|x|)              every point, every field sample, every placed copy past |x| = FLAT
//   round  y += corner * slope(|x|) * slope(|z|)   the same, for each of the four corners
//   cliff  y  = verge(s) + y * (edge(s) - verge(s))   the piece is one metre tall and stands on the land's border
// and `verge` is the land's edge, held to what a bank can climb, level at the gate, and eased into the corners.

export const PITCH = 562.5, SIDE = 250, GAP = 31.25;
/** Level ground reaches this far from the middle of the road. */
export const FLAT = 10;
/** The most a verge climbs or falls. Over 21 m that is 40 degrees at its steepest; what is left is a cliff. */
export const BANK = 12;
/** Where a land ends in the air or in deep water, its edge counts as this. */
export const VOID = -60;

const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0 by the road, 1 at the border of a square. */
export const slope = (u: number): number => smooth(FLAT, GAP, Math.abs(u));

/** Heights along one side of a square, at even steps from s = -250 to 250. null where there is no land. */
export type Edge = readonly (number | null)[];
export function edgeAt(edge: Edge, s: number): number {
  const u = Math.min(1, Math.max(0, (s + SIDE) / (2 * SIDE))) * (edge.length - 1), i = Math.min(edge.length - 2, Math.floor(u)), a = edge[i], b = edge[i + 1];
  if (a === null || b === null) return (u - i < 0.5 ? a : b) ?? VOID;
  return mix(a, b, u - i);
}
/**
 * Reads a land's edge from its solid ground at the border itself, or a metre and a half in where it ends sooner, a sample
 * every 2.5 m. Each sample is the middle one of five heights along the side, so a post or a trunk on the border doesn't count
 * as ground. `ground` gives the top of the ground at a place in the square, or null.
 */
export function readEdge(ground: (x: number, z: number) => number | null, side: 'north' | 'east' | 'south' | 'west'): Edge {
  const from = (D: number, s: number): number | null => { const c = Math.min(D, Math.max(-D, s)); return side === 'north' ? ground(c, -D) : side === 'south' ? ground(c, D) : side === 'west' ? ground(-D, c) : ground(D, c); }, at = (s: number): number | null => from(SIDE - 0.05, s) ?? from(SIDE - 1.5, s);
  return Array.from({ length: 201 }, (_, i) => {
    const five = [-2, -1, 0, 1, 2].map((k) => at(i * 2.5 - SIDE + k * 0.8)).map((y) => y ?? VOID).sort((a, b) => a - b);
    return five[2] <= VOID ? null : five[2];
  });
}
const bank = (y: number): number => Math.min(BANK, Math.max(-BANK, y));
/** The height all pieces share where four squares meet: the middle of the two edges that end at this corner. */
export const cornerOf = (a: Edge, aEnd: -1 | 1, b: Edge, bEnd: -1 | 1): number => (bank(edgeAt(a, aEnd * SIDE)) + bank(edgeAt(b, bEnd * SIDE))) / 2;
/** The height of the verge at the border. `corners`: the heights at s = -250 and at s = 250. */
export function vergeAt(edge: Edge, corners: readonly [number, number], s: number): number {
  const y = bank(edgeAt(edge, s)) * smooth(6, 16, Math.abs(s));               // level at the gate, whatever the land does
  return mix(y, corners[s < 0 ? 0 : 1], smooth(SIDE - 40, SIDE, Math.abs(s)));
}
/** A cliff piece is needed on a side where the verge ends anywhere more than this away from the land. */
export const STEP = 0.4;
export const needsCliff = (edge: Edge, corners: readonly [number, number]): boolean => edge.some((_, i) => { const s = (i / (edge.length - 1)) * 2 * SIDE - SIDE; return Math.abs(edgeAt(edge, s) - vergeAt(edge, corners, s)) > STEP; });

/** The land on each side of a strip: `low` at negative x. */
export interface Beside { edge: Edge; corners: readonly [number, number] }
export const bendStrip = (low: Beside, high: Beside) => (x: number, y: number, z: number): number => { const b = x < 0 ? low : high; return y + vergeAt(b.edge, b.corners, z) * slope(x); };
/** `corner(x, z)` picks one of four heights by the signs of x and z. */
export const bendRound = (corner: (x: number, z: number) => number) => (x: number, y: number, z: number): number => y + corner(x, z) * slope(x) * slope(z);
export const bendCliff = (b: Beside) => (_x: number, y: number, z: number): number => { const foot = vergeAt(b.edge, b.corners, z); return foot + y * (edgeAt(b.edge, z) - foot); };
