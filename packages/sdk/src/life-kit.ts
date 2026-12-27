// All that a zone's `people/index.ts` needs to have somebody live there. `wshard life <zone>` runs it.
export * from './life.ts';
export { Ground, groundOf } from './ground.ts';
export * from './walk.ts';
export type { OpenPack } from './read.ts';
export { readWebp, writeWebp } from './hero-kit.ts';
export type { Pixels } from './png.ts';
import type { Ground } from './ground.ts';
import type { Life } from './life.ts';
import type { OpenPack } from './read.ts';

/** How a zone's people come out of its game. */
export interface LifeRecipe {
  /** What of the game's own code is asked for, as TypeScript: it runs in Node. */
  imports: string;
  /** `room` is that code, `folder` the game's, `ground` what one can stand on in the zone's last build, and `pack` that build itself. */
  make(room: any, folder: string, ground: Ground, pack: OpenPack): Promise<Life>;
}
