// Builds the ORIGINAL room in Node, from its own folder, and writes its manifest. This is the yardstick; nothing in the zone reads it.
// Run: node --import ../../docs/research/experiments/rooms-in-node/node-hooks.mjs tools/room-manifest.ts out.json
import { writeFileSync } from 'node:fs';
import { manifest } from './manifest.ts';
const { fakeBrowser, seedRandom, DEMOS } = await import('../../../docs/research/experiments/rooms-in-node/lib.ts');
fakeBrowser(); seedRandom(1);
const R = `${DEMOS}/sky-reach-clean-room/src`;
const THREE = await import((globalThis as any).Bun.resolveSync('three', R));
const { Physics } = await import(`${R}/core/physics.ts`), { buildWorld } = await import(`${R}/game/buildWorld.ts`);
const { Flows } = await import(`${R}/world/flow.ts`), { Sites } = await import(`${R}/world/sites.ts`), { ZONE } = await import(`${R}/world/layout.ts`);
const physics = await Physics.create(ZONE.cloudY), scene = new THREE.Scene(), sites = new Sites();
buildWorld({ scene, physics, sites, flows: new Flows(), grassDensity: 1 });
const kinds: Record<string, number> = {}; physics.world.colliders.forEach((c: any) => { kinds[c.shapeType()] = (kinds[c.shapeType()] ?? 0) + 1; });
writeFileSync(process.argv[2], JSON.stringify({ rows: manifest(scene), kinds, sites: [...sites.byId?.values?.() ?? []].map((s: any) => [s.id, ...s.pos.toArray()]) }));
process.exit(0);
