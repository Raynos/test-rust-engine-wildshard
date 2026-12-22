import { emit } from './emit';
import { DEMOS, clock, fakeBrowser, report, seedRandom, tally } from './lib';
import { imagesRead, realPixels, sink } from './plug';
const ROOM = `${DEMOS}/pine-hollow-clean-room`, R = `${ROOM}/src`;
fakeBrowser({ publicDir: `${ROOM}/public` }); realPixels(`${ROOM}/public`); const rnd = seedRandom(Number(process.env.SEED ?? 1)); const c = clock();
(globalThis as any).Worker = undefined; // Bun's module workers never answer the cave mesher; its own main-thread path does
const THREE = await import(Bun.resolveSync('three', R)); (globalThis as any).__T = THREE;
const { World } = await import(`${R}/world/world.ts`);
const { Physics } = await import(`${R}/core/physics.ts`);
c.lap('import');
const physics = await Physics.create(); c.lap('physics');
const scene = new THREE.Scene();
const gfx = { quality: { phone: false }, fog: sink(), scene, renderer: sink(), sun: sink(), camera: new THREE.PerspectiveCamera(), height: 720, pixelRatio: 1 } as any;
const world = new World(gfx, physics); c.lap('new World');
await world.build(); c.lap('build');
Object.assign(c.times, (globalThis as any).__load ? { stages: JSON.stringify((globalThis as any).__load) as any } : {});
const t = tally(scene); c.lap('count');
let colliders = 0; (physics as any).world?.colliders?.forEach?.(() => colliders++);
// the forest and the ground cover as lists, not as what is near the camera
const f: any = world.forest, sp = { near: 0, mid: 0, trees: 0, giants: 0 };
const tri = (g: any) => (g.index ? g.index.count : g.attributes.position.count) / 3;
for (const tr of f.all) { if (tr.sp >= 3) { sp.giants++; continue; } const k = f.kinds[tr.sp * 2 + (tr.variant % 2)]; sp.trees++; sp.near += tri(k.model[0].bark) + tri(k.model[0].leaf); sp.mid += tri(k.model[1].bark) + tri(k.model[1].leaf); }
const sc: any = world.scatter; let items = 0, coverTris = 0; for (const k of sc.kinds ?? []) { const n = k.items.length / 16; items += n; coverTris += n * tri(k.mesh.geometry); }
const emitted = process.env.EMIT ? emit('pine-hollow', scene, (physics as any).world) : null; c.lap('emit');
report('pine-hollow', t, c.times, { emitted, randomCalls: rnd(), colliders, forest: sp, coverKinds: sc.kinds?.length, coverItems: items, coverTris, lamps: world.lamps.lamps?.length, spinners: world.spinners.length, images: imagesRead.length });
process.exit(0);
