// Far blocks: the static world is built in small pieces (50 m cells of
// props, one instanced batch per scatter kind per cell, the terrain's baked
// chunks) so that what is near can be culled piece by piece. Far off that
// buys nothing and costs a draw a piece, on every pass that draws the world.
// So the pieces are also gathered by block, and a block wholly far enough
// from the camera is drawn as one piece: the same triangles, the same
// material, one draw. Two sizes: 100 m blocks past 75 m, and 200 m blocks
// of them past 150 m. Nothing about the picture changes; only how many calls
// it takes. (A third size, 600 m blocks past 350 m, saved few draws and drew
// far more triangles, since a whole block is drawn even where most of it is
// off screen: it was taken out.) What a builder says is not drawn far
// (`Reach`) leaves a piece, or a whole, by its own distance.

import { storey } from './cull-logic.ts';

/** The sizes of block, biggest first: side in metres, and how far all of it must be to draw whole. */
export const LEVELS: readonly { size: number; near: number }[] = [
  { size: 200, near: 150 },
  { size: 100, near: 75 },
];
/** The nearest a block is ever drawn whole. */
export const NEAR = 75;

/** The block a piece belongs to at one size, by its centre (and its storey, cull-logic.ts, given its height). */
export function blockKey(x: number, z: number, size: number, y?: number): string {
  return `${Math.floor(x / size)},${Math.floor(z / size)}${y === undefined ? '' : storey(y)}`;
}

/** What one piece of a block would show on its own this frame. */
export interface PieceWant {
  /** Drawn at all (its own cull: distance, the rock). */
  want: boolean;
  /** Seen by the camera (layer 0); false still casts (a mesa top from the mines). */
  sees: boolean;
}

/**
 * A far level for what a piece holds (dress.ts `far`): small things, a guard's
 * rail or a line of stones, that need not be drawn past some distance. A piece
 * (and a whole made of such pieces) keeps them at the end of its triangles:
 * first the `base`, then bands, the one that reaches furthest first, each
 * ending `end` indices in. A band is drawn while it is within its `far` of the
 * camera and in the view of the pass that draws it (blocks.ts); the base is
 * drawn as it would be without them. What is not drawn costs nothing.
 */
export interface Band {
  far: number;
  end: number;
}
export interface Reach<B extends Band = Band> {
  base: number;
  bands: readonly B[];
}

/**
 * The one range of its indices (from, to) a piece or whole with `reach` draws,
 * given whether its base is wanted and which bands are: from the first wanted
 * to the end of the last (a band between two wanted ones comes along).
 */
export function drawnRange<B extends Band>(reach: Reach<B>, base: boolean, wanted: (b: B) => boolean): [number, number] {
  let lo = base ? 0 : Infinity;
  let hi = base ? reach.base : 0;
  let from = reach.base;
  for (const b of reach.bands) {
    if (wanted(b)) {
      if (lo === Infinity) lo = from;
      hi = b.end;
    }
    from = b.end;
  }
  return lo === Infinity ? [0, 0] : [lo, hi];
}

/**
 * Draw a block whole, or look inside it? Whole only when it is far enough
 * (`dist` from the camera to the nearest of it, past `near`) and every
 * piece agrees, so the whole shows exactly what the pieces would: 'whole'
 * (all drawn), 'none' (none drawn), or 'inside'.
 */
export function settle(dist: number, near: number, pieces: readonly PieceWant[]): 'whole' | 'none' | 'inside' {
  return dist <= near ? 'inside' : agreed(pieces);
}

/** The same, of a block already known to be far enough. */
export function agreed(pieces: readonly PieceWant[]): 'whole' | 'none' | 'inside' {
  if (pieces.length === 0) return 'inside';
  const a = pieces[0]!;
  // (counted, not `for of`: asked of every block twice a frame, and each loop's iterator was thrown away)
  for (let i = 1; i < pieces.length; i++) if (pieces[i]!.want !== a.want || (a.want && pieces[i]!.sees !== a.sees)) return 'inside';
  return a.want ? 'whole' : 'none';
}
