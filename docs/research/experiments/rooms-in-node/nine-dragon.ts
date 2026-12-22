import { DEMOS, clock, fakeBrowser, seedRandom } from './lib';
import { realPixels } from './plug';
const ROOM = `${DEMOS}/nine-dragon-clean-room`, R = `${ROOM}/src`;
fakeBrowser({ publicDir: ROOM }); realPixels(ROOM); seedRandom(); const c = clock();
// 1. the older grey city: 64 m cells made from their id alone
const { PLAN, STORY } = await import(`${R}/city/plan.ts`); const { City } = await import(`${R}/world/generate.ts`); const { CELLS } = await import(`${R}/core/space.ts`);
c.lap('import');
const city = new City(PLAN); c.lap('city plan');
let cells = 0, tris = 0, boxes = 0, colTris = 0;
const half = Math.floor(CELLS / 2);
for (let x = -half - 1; x <= half + 1; x++) for (let y = -1; y <= CELLS + 1; y++) for (let z = -half - 1; z <= half + 1; z++) {
  try { const l = city.live(`${x},${y},${z}`, (STORY as any).netsUp); if (!l.mesh.idx.length) continue; cells++; tris += l.mesh.idx.length / 3; boxes += l.boxes?.length ?? 0; colTris += (l.tris?.idx.length ?? 0) / 3; } catch {}
}
c.lap('all cells');
console.log('grey city', { cells, tris, boxes, colTris }, c.times);
// 2. the current game's hand-built Stack
try {
  const S = await import(`${R}/ground/stack.ts`); const s = new S.StackCity() as any; c.lap('stack');
  console.log('stack', Object.fromEntries(Object.entries(s).map(([k, v]: any) => [k, Array.isArray(v) ? v.length : v?.size ?? typeof v])), c.times);
} catch (e: any) { console.log('stack failed', String(e?.stack ?? e).split('\n').slice(0, 5).join('\n')); }
// 3. its art modules (three/webgpu node materials)
for (const m of ['cityscape/skyline', 'cityscape/structure', 'look/street', 'look/index']) { try { const x = await import(`${R}/${m}.ts`); console.log(m, 'loads:', Object.keys(x).slice(0, 8).join(', ')); } catch (e: any) { console.log(m, 'FAILED', String(e).slice(0, 200)); } }
process.exit(0);
