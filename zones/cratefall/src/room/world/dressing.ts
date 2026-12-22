import type { Game } from '../../cuts/types.ts';
import { OUTPOST_KEEPOUT } from '../data/outposts.ts';
import { startAmbient } from './dressing/ambient.ts';
import { buildBands } from './dressing/bands.ts';
import { planFinds, startFinds } from './dressing/finds.ts';
import type { FindPlan } from './dressing/finds.ts';
import { Ctx } from './dressing/kit.ts';
import type { DressInfo } from './dressing/kit.ts';
import { buildGround } from './dressing/ground.ts';
import { buildWorks, claimWorks } from './dressing/works.ts';
import { buildMarks } from './dressing/marks.ts';
import { buildWest } from './dressing/west.ts';
import { LOCKS_OUTFALL } from './layout.ts';

/**
 * World dressing: band identities and landmarks for the east, the lake and the west countryside,
 * and everything worth finding (chests, cogs, vistas, secrets) plus cheap ambient life.
 *
 * build() draws static geometry into the world chunks; start() adds the dynamic half.
 */
let info: DressInfo | null = null;
let plan: FindPlan | null = null;

export function build(game: Game) {
  const c = new Ctx(game);
  for (const [x, z, r] of OUTPOST_KEEPOUT) c.reserve(x, z, r);
  // (the works of Rivet Row and the Docks are built last, on ground kept for them from the start)
  claimWorks(c);
  // (and Culvert Nine's headwall and apron, the way down to the Drowned Locks: world/locks-build.ts)
  c.keep(LOCKS_OUTFALL.x, LOCKS_OUTFALL.z + 2.5, 8.5, 6.5, 0);
  const bands = buildBands(c);
  const west = buildWest(c);
  plan = planFinds(c);
  buildMarks(c);
  buildGround(c);
  buildWorks(c);
  c.flushPaint();
  info = c.info;
  // exposed for the dev console and screenshot tooling
  (game as unknown as { dressing: unknown }).dressing = { info, plan, bands, west, ctx: c };
}

export function start(game: Game) {
  if (!info || !plan) return;
  startFinds(game, info, plan);
  startAmbient(game, info);
}
