import { emit } from './emit';
// Follows the room's own tests/built-world.ts (buildGame), but with Bun imports in place of a Vite server, and real pixels.
import { resolveObjectURL } from 'node:buffer';
import { DEMOS, clock, fakeBrowser, report, seedRandom, tally } from './lib';
import { imagesRead, realPixels, sink } from './plug';
const ROOM = `${DEMOS}/showcase-zone-clean-room`, R = `${ROOM}/src`, g = globalThis as any;
fakeBrowser({ publicDir: `${ROOM}/public` }); realPixels(`${ROOM}/public`); const rnd = seedRandom(Number(process.env.SEED ?? 1)); const c = clock();
{ const docSink = sink(), real = g.document.createElement; g.document = new Proxy({ baseURI: 'http://zone.local/', createElement: (t: string) => (t === 'canvas' || t === 'img' ? real(t) : docSink.createElement(t)), createElementNS: (_n: string, t: string) => (t === 'canvas' || t === 'img' ? real(t) : docSink.createElement(t)) } as any, { get: (t: any, k: string) => (k in t ? t[k] : docSink[k]) }); }
g.MutationObserver = class { observe() {} disconnect() {} };
// three's DRACOLoader decodes in a Worker: run the worker's script in-process
g.Worker = class {
  onmessage: any = null; inner: any = null; ready: Promise<void>;
  constructor(url: string) {
    this.ready = (resolveObjectURL(url) as Blob).text().then((src) => {
      const me = this, self = Object.assign(Object.create(g), { postMessage(m: unknown) { me.onmessage?.({ data: m }); } });
      self.onmessage = new Function('self', 'postMessage', 'process', 'var onmessage;' + src + '\n;return onmessage;')(self, self.postMessage, undefined);
      this.inner = self;
    });
  }
  postMessage(m: unknown) { const d = structuredClone(m); void this.ready.then(() => this.inner.onmessage({ data: d })); }
  addEventListener(t: string, f: any) { if (t === 'message') this.onmessage = f; }
  terminate() {}
};
const I = (p: string) => import(`${R}/${p}.ts`);
g.__T = await import(Bun.resolveSync('three', R));
const failed: string[] = []; const warn = console.warn; console.warn = (...a: any[]) => { if (/failed/.test(String(a[0]))) failed.push(a.map((x) => (x?.message ?? '') + ' ' + x?.stack?.split('\n').slice(0, 2).join(' ') ?? String(x)).join(' ')); };
const M = await I('gfx/models'); const { Game } = await I('game'); const { Physics } = await I('core/physics'); const { Terrain } = await I('world/terrain'); const { Chunks } = await I('world/chunks');
const saveguard = await I('systems/saveguard'); const { scatterFlora } = await I('world/flora'); const content = await I('content'); const T = await I('gfx/textures'); const { GU } = await I('gfx/material');
c.lap('import');
await M.loadModels(M.BOOT_MODELS, 1); c.lap('models');
const tex = T.buildTextureArrays(8); GU.uTexA.value = tex.albedo; GU.uTexN.value = tex.normal; GU.uNoise.value = T.buildNoiseTexture(); c.lap('paint');
const game = new Game() as any; game.renderer = sink();
game.physics = await Physics.init(); game.terrain = new Terrain(); game.terrain.build(); c.lap('terrain');
game.scene.add(game.terrain.group);
const tm = game.terrain.trimesh(); const sheet = game.physics.addTrimesh(tm.vertices, tm.indices);
game.ground = new saveguard.OpenGround(game.physics.world, (x: number, z: number) => game.terrain.h(x, z), null, sheet);
game.chunks = new Chunks((x: number, z: number) => game.terrain.h(x, z), game.rain.cover);
const parts: [string, string, string, () => unknown[]][] = [
  ['env', 'world/environment', 'Environment', () => [game.scene]], ['input', 'core/input', 'Input', () => [sink()]], ['cameraRig', 'core/camera', 'CameraRig', () => [game.camera, game.physics]],
  ['fx', 'gfx/fx', 'FX', () => [game.terrain]], ['player', 'entities/player', 'Player', () => [game]], ['hud', '', '', () => []], ['combat', 'systems/combat', 'Combat', () => [game]],
  ['engage', 'systems/engage', 'Engagement', () => [game]], ['view', 'systems/view', 'ViewSystem', () => [game]], ['mobs', 'systems/mobs', 'Mobs', () => [game]], ['loot', 'systems/loot', 'Loot', () => [game]],
  ['interact', 'systems/interact', 'Interact', () => [game]], ['quests', 'systems/quests', 'Quests', () => [game]], ['grind', 'systems/grind', 'Grind', () => [game]], ['movers', 'systems/world', 'Movers', () => [game.physics]], ['triggers', 'systems/world', 'Triggers', () => [game]],
];
const sunk: string[] = [];
for (const [field, path, cls, args] of parts) {
  try { game[field] = path ? new (await I(path))[cls](...args()) : sink(); } catch (e: any) { sunk.push(`${field}: ${String(e).slice(0, 90)}`); game[field] = sink(); }
  if (field === 'player') { game.player.setRig((await I('entities/placeholder')).placeholderHumanoid()); game.ground.self = game.player.collider; game.stuck = new saveguard.StuckWatch(game.ground, () => game.respawnSpot()); }
}
game.env.hour = 12; c.lap('systems');
await content.buildWorld(game, () => {}); c.lap('buildWorld');
scatterFlora(game.chunks, game.terrain); game.chunks.build(game.physics); game.scene.add(game.chunks.group); c.lap('flora+chunks');
const worldOnly = tally(game.scene); c.lap('count world');
let started = 'yes'; try { await content.startSystems(game); game.physics.step(1e-4); } catch (e) { started = String(e); } c.lap('startSystems');
console.warn = warn;
const t = tally(game.scene); c.lap('count');
let colliders = 0; game.physics.world?.colliders?.forEach?.(() => colliders++);
const emitted = process.env.EMIT ? emit('cratefall', game.scene, game.physics.world) : null; c.lap('emit');
report('cratefall', t, c.times, { emitted, failed, sunk, started, randomCalls: rnd(), colliders, chunks: tally(game.chunks.group).placedTris, terrain: tally(game.terrain.group).placedTris, beforeSystems: { meshes: worldOnly.meshes, unique: worldOnly.uniqueTris, placed: worldOnly.placedTris, hash: worldOnly.hash }, movers: game.movers?.list?.length ?? game.movers?.items?.length, images: imagesRead.length });
process.exit(0);
