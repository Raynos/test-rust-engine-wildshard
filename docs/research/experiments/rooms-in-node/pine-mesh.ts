// Pine Hollow's cave mesher alone: time with workers and without
import { DEMOS, clock, fakeBrowser } from './lib';
import { realPixels } from './plug';
const ROOM = `${DEMOS}/pine-hollow-clean-room`, R = `${ROOM}/src`;
fakeBrowser({ publicDir: `${ROOM}/public` }); realPixels(`${ROOM}/public`);
const mode = process.argv[2] ?? 'main';
if (mode === 'main') (globalThis as any).Worker = undefined;
const c = clock();
const cm = await import(`${R}/world/cavemesh.ts`); const { CELL, plan } = await import(`${R}/world/mineplan.ts`);
c.lap('import');
const field = plan().s.build(); c.lap('field');
const chunks = await cm.meshField(field, { cell: CELL, chunk: 24, ao: true, budgetMs: mode === 'main' ? 1e9 : 6 }); c.lap('mines ' + mode);
console.log(mode, c.times, cm.lastMeshStats, chunks.length);
process.exit(0);
