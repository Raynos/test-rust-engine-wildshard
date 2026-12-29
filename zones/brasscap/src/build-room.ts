// Builds the room's world as the room does, with nobody in it, at the end of its story.
import './node-world.ts';
import { Group, ShaderMaterial, type Mesh } from 'three';
import { Physics } from './cuts/solids.ts';
import { rng } from './chance.ts';
import { contests } from './contests.ts';
import type { StagePlace } from './room/game/data/town-stages.ts';
import { litBase, lights, makeLit } from './room/render/lit.ts';
import { loadCuts } from './room/world/props/jobs.ts';
import { loadPacks } from './room/world/props/packs.ts';
import { loadPortraits } from './room/world/props/portraits.ts';
import { SUMP_DROP, SUMP_MOVERS } from './room/world/place-data.ts';
import { smallBase } from './room/world/small.ts';
import { Terrain, terrainBase } from './room/world/terrain.ts';
import { buildWorld } from './room/world/world.ts';

/** Main Street is whole again, the Halt and the hill are kept up, the houses are lived in and the mission is free. */
const LAST = 4;
export async function buildRoom() {
  // The room's only loose chance is the wood grain on its painted boards.
  const chance = Math.random; Math.random = rng('brasscap');
  const quiet = console.info; console.info = () => {};
  // The room's stand-in material forgets the picture a sign is lettered with, so it is kept beside it.
  const keep = (opts: any): any => { litBase.make = null; const m = makeLit(opts); litBase.make = keep; m.userData.map = opts.map; return m; }; litBase.make = keep;
  // The ground's own shader is in shaders/land.ts; here it only holds the picture of the roads.
  terrainBase.make = () => new ShaderMaterial({ uniforms: { tRoads: { value: null } } });
  smallBase.per = 960;   // a desk's: signs at their full size
  try {
    await loadPacks();
    // The room inks its bills once more when their woodcuts have come. Here they are there from the start.
    if (!await loadPortraits() || !await loadCuts()) throw new Error('brasscap: the woodcuts of its bills are missing in assets/');
    const physics = new Physics(), terrain = new Terrain(); await terrain.load();
    const world = buildWorld(terrain, physics as any, () => {}), scene = new Group();
    for (const place of Object.keys(world.dresser.stages) as StagePlace[]) world.stage(place, LAST, physics as any);
    // Its boards of other times are left out of its page of prints, as its own frame does (props/field.ts). What stands on a
    // thing is always there, but for the crates one can push: a label can't go with them yet.
    const prints = world.dresser.packs.prints; prints.show((o) => { const p = world.dresser.packs.placed[o]; return p.name !== 'ms_tincrate' && (!p.when || world.dresser.now(p.when)); }, (w) => world.dresser.now(w));
    { const g = prints.mesh!.geometry, n = g.drawRange.count; g.setIndex([...g.index!.array].slice(0, n)); g.setDrawRange(0, Infinity); }
    // The pumps run by then: the Sump is dry, its boat on its keel and what floated on the floor.
    world.dresser.movers.get('sump_water')!.visible = false;
    for (const p of SUMP_MOVERS) world.dresser.movers.get(p.name)!.position.y = -Math.min(p.drop, SUMP_DROP);
    scene.add(terrain.group, world.group, contests((x, z) => terrain.heightAt(x, z), physics)); scene.updateMatrixWorld(true);
    /** The rock's pieces, and the banks the room lays where a road meets the river. */
    const chunks = [...terrain.chunks, ...world.dresser.aprons.map((a) => ({ positions: a.pos, indices: a.index, mesh: scene.getObjectByProperty('geometry', scene.children.flatMap((g) => g.children).map((o: any) => o.geometry).find((g) => g?.attributes.position?.array === a.pos)) as Mesh }))];
    return { chunks, scene, terrain, world, physics, lamps: lights.lights, placed: world.dresser.packs.placed.filter((p) => !p.when || world.dresser.now(p.when)) };
  } finally { litBase.make = null; Math.random = chance; console.info = quiet; }
}
export type Room = Awaited<ReturnType<typeof buildRoom>>;
/** What stands there at the end of the story, and what the picture shows. */
export const there = (o: Mesh): boolean => { for (let p: any = o; p; p = p.parent) if (!p.visible) return false; return true; };
