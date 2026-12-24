// Runs the room's own world code, in the order its src/game.ts and src/content.ts do, and gives back the finished scene.
// Left behind: people, robots, quests, menus, particles and sound. The game object is a small one that answers "nothing" to the rest.
import { missing, nothing, useFiles, waiting } from './cuts/browser.ts';
import { PerspectiveCamera, SRGBColorSpace, Scene, Vector3 } from 'three';
import { rng } from './chance.ts';
import { lightOf } from './light.ts';
import { Physics } from './room/core/physics.ts';
import { ensureDecals } from './room/gfx/decals.ts';
import { ensureFoliage } from './room/gfx/foliage.ts';
import { FX } from './room/gfx/fx.ts';
import { GU, installFog } from './room/gfx/material.ts';
import { loadModels } from './room/gfx/models.ts';
import { PaintLoader, refinePaint } from './room/gfx/paint-stream.ts';
import { buildNoiseTexture, buildTextureArrays, loadPaintedArrays, type TexArrays } from './room/gfx/textures.ts';
import { makeHoverboard } from './room/entities/humanoid/mounts.ts';
import { travel } from './travel.ts';
import { Movers } from './room/systems/world.ts';
import { Chunks } from './room/world/chunks.ts';
import { Environment } from './room/world/environment.ts';
import { placeEscarpments, loadCliffs } from './room/world/escarpment.ts';
import { loadFieldstone } from './room/world/fieldstone.ts';
import { FLORA_KEEPOUT, scatterFlora } from './room/world/flora.ts';
import { loadPieces } from './room/world/pieces.ts';
import { Terrain } from './room/world/terrain.ts';
import { VAULT } from './room/world/layout.ts';
import { buildRoads } from './room/world/roads.ts';
import { buildTown } from './room/world/town.ts';
import * as east from './room/world/east.ts';
import * as ways from './ways.ts';
import * as vault from './room/world/vault.ts';
import * as workings from './room/world/workings.ts';
import * as locks from './room/world/locks.ts';
import * as arena from './room/world/arena.ts';
import * as dressing from './room/world/dressing.ts';
import * as outposts from './room/world/outposts.ts';
import * as vista from './room/world/vista.ts';
import * as strata from './room/world/strata.ts';
import * as encounters from './room/world/encounters.ts';
import * as climb from './room/world/west/climb.ts';
import * as hooks from './room/world/west/grapple-hooks.ts';
import * as grapple from './room/world/west/grapple.ts';
import * as hover from './room/world/west/hover.ts';
import * as moversrun from './room/world/west/moversrun.ts';
import * as nightlights from './room/world/west/nightlights.ts';
import * as parkPaint from './room/world/west/park-paint.ts';
import * as yard from './room/world/west/physics.ts';
import * as range from './room/world/west/range.ts';
import * as riding from './room/world/west/riding.ts';
import * as rock from './room/world/west/rock.ts';
import * as yardBacks from './room/world/west/yard-backs.ts';
import * as yardPaint from './room/world/west/yard-paint.ts';

interface Part { build?(g: any): unknown; start?(g: any): unknown }
const world: [string, Part][] = [['vault', vault], ['workings', workings], ['locks', locks], ['arena', arena], ['dressing', dressing], ['outposts', outposts], ['vista', vista], ['strata', strata], ['encounters', encounters]];
const west: [string, Part][] = [['climb', climb], ['grapple-hooks', hooks], ['grapple', grapple], ['hover', hover], ['moversrun', moversrun], ['nightlights', nightlights], ['park-paint', parkPaint], ['physics', yard], ['range', range], ['riding', riding], ['rock', rock], ['yard-backs', yardBacks], ['yard-paint', yardPaint]];
/** What startSystems starts, in its order. */
const starts: [string, Part][] = [...world.filter(([n]) => !['outposts', 'strata', 'encounters'].includes(n)), ['outposts', outposts], ...west];

/** How far a visitor has come in the travel version: the lock is worked and the doors to the last halls stand open. The room sets both places out by these. */
const FAR_IN: Record<string, number> = { dl_stage: 2, dl_bilge: 3, hw_stage: 2, hw_benches: 15 };

/** (The Crown's crane follows a visitor about with its load. Nobody is here, so it waits at the wall, clear of the hall's name.) */

/** The one hour it always is here. */
export const HOUR = Number(process.env.CRATEFALL_HOUR ?? 8.2);

export async function buildRoom() {
  const chance = Math.random, back = useFiles(), trouble: string[] = [], quiet = { log: console.log, info: console.info, warn: console.warn };
  Math.random = rng('cratefall');
  console.log = console.info = () => {};
  console.warn = (...a: unknown[]) => { trouble.push(a.map((v) => (v instanceof Error ? v.stack?.split('\n').slice(0, 3).join(' ') : String(v))).join(' ')); };
  try {
    const tufts = new PaintLoader().load('tex/meadow-stems.webp'); tufts.colorSpace = SRGBColorSpace;
    installFog(); ensureDecals(); ensureFoliage();
    const painted = buildTextureArrays(4); let tex: TexArrays = painted;
    GU.uTexA.value = tex.albedo; GU.uTexN.value = tex.normal; GU.uNoise.value = buildNoiseTexture();
    await loadPaintedArrays(painted, 512, (t) => { tex = t; GU.uTexA.value = t.albedo; GU.uTexN.value = t.normal; }, undefined, false);
    await Promise.all([loadModels(['board'], 1), loadPieces(), loadFieldstone(), loadCliffs()]);
    const saved = { flags: {}, pbs: {}, found: {}, quests: {}, inv: {}, kills: {}, contracts: {}, trophies: [], titles: [], upgrades: {}, weapons: [], loadout: [null, null], settings: { quality: 'high' }, hour: HOUR, level: 1 };
    const state = answering({ d: saved, flag: (k: string) => (travel.on ? FAR_IN[k] ?? 0 : 0), setFlag() {}, up: () => 0, world: 'built' });
    const parts: Record<string, any> = {
      scene: new Scene(), camera: new PerspectiveCamera(60, 16 / 9, .3, 840), state, systems: [] as { update(dt: number, rdt: number): void }[], floors: [], climbs: [], pois: [], safeSpots: [], plateFns: [], interior: null, started: true, time: 0, simTime: 0,
      activeCourse: null, cratefall: null, audio: null, dev: false, zoneName: '', hooks: {}, travelling: false, paused: false,
      player: answering({ pos: new Vector3(-30, 0, 6), vel: new Vector3(), yaw: 0, mode: null, dead: false, controllable: true, radius: .36 }),
      mobs: answering({ list: [], camps: [], inCombat: 0 }), renderer: answering({ frame: answering({ water: new Scene() }), quality: { name: 'high', shadowDist: 120, shadowSize: 2048, shadowFarEvery: 1, grass: 1 } }),
    };
    const game = answering(parts);
    // Asked to go indoors, the room says how that place is lit, and sets it out as a visitor finds it. The vault's doors stay shut: they are switches.
    const looks: Record<string, any> = {};
    parts.travel = (o: { interior: string | null; look?: unknown; onArrive?: () => void }) => { if (!o.interior || !o.look) return; looks[o.interior] = o.look; if (o.interior !== 'vault') run(`arrive in the ${o.interior}`, o.onArrive); };
    parts.addSystem = (s: unknown) => { parts.systems.push(s); return s; };
    parts.groundY = (x: number, z: number, y: number) => { for (const f of parts.floors) { const h = f(x, z, y); if (h !== null) return h; } return parts.terrain.h(x, z); };
    const physics = (parts.physics = await Physics.init()), terrain = (parts.terrain = new Terrain());
    terrain.build(); parts.scene.add(terrain.group);
    const chunks = (parts.chunks = new Chunks((x: number, z: number) => terrain.h(x, z), nothing));
    parts.env = new Environment(parts.scene); parts.env.hour = parts.env.forcedHour = HOUR;
    parts.fx = new FX(terrain); parts.movers = new Movers(physics);
    parts.triggers = { list: [], add: (t: object) => ({ inside: false, enabled: true, ...t }), remove() {} };
    const run = (what: string, f?: () => unknown): void => { try { f?.(); } catch (e) { trouble.push(`${what}: ${(e as Error).stack?.split('\n').slice(0, 4).join(' ')}`); } };

    buildRoads(chunks, terrain, physics); chunks.flush();
    parts.town = buildTown(chunks, terrain); chunks.flush();
    east.buildEast(game); chunks.flush();
    for (const [name, p] of [...world, ...west]) { run(`build ${name}`, () => p.build?.(game)); chunks.flush(); }
    for (const k of [[92, -11, 13], [46, 152, 11], [206, 174, 13], [166, 14, 24], [205, -126, 24], [56, -160, 17], [-148, 25, 10], [-104, -156, 7], [22, -38, 5]] as [number, number, number][]) FLORA_KEEPOUT.push(k);
    scatterFlora(chunks, terrain); chunks.flush(); const ours = chunks.parts.length; run('build the ways down', () => ways.build(game)); chunks.flush();
    if (travel.on) (chunks as any).parts = chunks.parts.filter((p: any, i: number) => i >= ours || p.name || !p.st || !ways.inWay(p.st.P[p.st.I[p.from] * 3], p.st.P[p.st.I[p.from] * 3 + 2]) || p.size > 5);     // (nothing of the yard's stands over a shaft)
    // The bake lights the vault from one floor, the lowest thing laid there. The shafts down to the arena go far below it, and its lamps would hang 30 m high.
    (chunks as any).floorY[1] = VAULT.y;
    chunks.build(physics); parts.scene.add(chunks.group);
    await placeEscarpments(game);
    run('start east', () => { parts.east = new east.East(game); });
    for (const [name, p] of starts) run(`start ${name}`, () => p.start?.(game));
    for (const s of parts.systems) if (typeof s.enter === 'function') { if (s.group && !s.group.visible) s.group.userData.indoors = true; run('look indoors', () => s.enter()); if (travel.on && s.group && typeof s.update === 'function' && (s.stage === 'dockWait' || s.stage === 'bossWait')) run('set out the solved rooms', () => { parts.interior = Object.keys(looks).at(-1); const at = parts.player.pos.clone(); parts.player.pos.set(0, 0, 60); s.update(1e-3, 1e-3); parts.player.pos.copy(at); s.pontoon?.position.set(s.pontoon.position.x, -60 + s.deckY(), s.lk.pz); parts.interior = null; if (s.poseCrown) { s.cx = -12.5; s.cz = 20; s.poseCrown(); } }); if (s.group) s.group.visible = true; }
    await refinePaint(); for (let n = -1; n !== waiting.length;) { n = waiting.length; await Promise.all(waiting); }
    // the range's targets lie flat until somebody comes: here they stand, as you find them
    parts.scene.traverse((o: any) => { if (o.isMesh && o.rotation.order === 'YXZ' && Math.abs(o.rotation.x + Math.PI / 2) < 1e-6 && o.position.z < -98 && o.position.z > -120 && o.position.x < -50) o.rotation.x = 0; });
    const board = travel.on ? makeHoverboard().root : null;
    physics.step(1e-4); parts.scene.updateMatrixWorld(true);
    return { game: parts, board, water: parts.renderer.frame.water as Scene, scene: parts.scene as Scene, terrain, chunks, physics, movers: parts.movers as Movers, tex, tufts, trouble, missing: [...missing], light: lightOf(parts, looks) };
  } finally { Math.random = chance; back(); Object.assign(console, quiet); }
}

/** An object that has what it is given, and answers "nothing" for whatever else the room asks of it. */
function answering<T extends object>(has: T): any { return new Proxy(has, { get: (t, k) => (k in t ? (t as any)[k] : k === 'then' ? undefined : nothing), set: (t, k, v) => { (t as any)[k] = v; return true; } }); }
