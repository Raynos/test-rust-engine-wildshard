// What the room's game hangs in the world as it starts: the falls and risers of the Dry Deep, Emberpeak's vents and molten seam, the root lifts,
// the lines between islands, and the pirate ship on her round. The room: game/traversal.ts, game/setpieces.ts, setpieceFx.ts. All at rest but the ship.
import { CatmullRomCurve3, Group, Matrix4, Vector3, type BufferGeometry, type Mesh, type Object3D } from 'three';
import { CEIL } from '../shaders/common.ts';
import { BoatView } from './room/render/boatView.ts';
import { T } from './room/render/geo.ts';
import { ship } from './room/render/models/ship.ts';
import { Site } from './room/render/models/kit.ts';
import { TraversalFx } from './room/render/traversalFx.ts';
import { WorldFx } from './room/render/worldFx.ts';
import { LIFT_SPOTS, RISER_SPOTS, VENT_SPOTS, ZIP_SPOTS } from './room/sim/quests/content/traversal.ts';
import { MAELSTROM } from './room/world/layout.ts';
import type { GameWorld } from './room/world/world.ts';

const v3 = (p: readonly number[]): Vector3 => new Vector3(p[0], p[1], p[2]);
/** A tube of moving water or hot air: its shape in the world, its two colours in the shader by `way` (-1 falls, 1 rises, 2 burns), and how long it is in its own widths. */
export interface Tube { shape: BufferGeometry; at: Vector3; way: -1 | 1 | 2; long: number }
/** The way out of the Maelstrom's Keep (the room: game/setpieces.ts KEEP_RISER): a strong riser in its courtyard, up through the eye of the whirlpool. */
export const KEEP_RISER = { x: MAELSTROM.x - 11, z: MAELSTROM.z, r: 2.5, y0: MAELSTROM.floorY, y1: 4, speed: 22 } as const;
/** Where the ways go, with the heights of the ground filled in. */
export interface Travels {
  risers: { id: string; x: number; z: number; r: number; speed: number; water?: boolean; floorY: number; topY: number }[];
  lifts: { id: string; path: Vector3[] }[];
  zips: { id: string; speed: number; maxSpeed: number; climb: Vector3[] | null; cable: Vector3[] }[];
  vents: readonly { id: string; x: number; z: number; r: number; y0: number; y1: number; speed: number }[];
}
export interface Ways { travel: Travels; tubes: Tube[]; /** Where the four falls strike, and how thick they are. */ feet: { x: number; y: number; z: number; r: number }[]; seam: BufferGeometry; timber: BufferGeometry; gull: BufferGeometry; boat: Object3D; manta: Object3D }

export function buildWays(world: GameWorld): Ways {
  const land = world.terrain, ends = (path: Vector3[]): number => path.slice(1).reduce((s, p, i) => s + p.distanceTo(path[i]), 0);
  const travel = {
    // (a riser that would run up into an island's root ends under it)
    risers: RISER_SPOTS.map((s) => ({ ...s, floorY: land.lowerAt(s.x, s.z), topY: s.water ? -6 : land.upperRawAt(s.x, s.z) > CEIL + 1 ? CEIL : CEIL + 10 })),
    lifts: LIFT_SPOTS.map((s) => { const path = s.path.map(v3); const a = path[0], b = path[path.length - 1]; a.y = land.lowerAt(a.x, a.z) + .05; b.y = land.upperAt(b.x, b.z) + .05; return { ...s, path, length: ends(path) }; }),
    zips: ZIP_SPOTS.map((s) => { const climb = s.climb ? s.climb.map(v3) : null, cable = s.cable.map(v3); if (climb) climb[0].y = land.upperAt(s.at[0], s.at[1]) + .05; return { ...s, climb, cable, to: cable[cable.length - 1] }; }),
    vents: VENT_SPOTS,
  };
  const scene: any = new Group(), falls = new WorldFx(scene, land, {} as any), rides: any = new TraversalFx(scene, travel as any, world, {} as any, falls, () => null);
  falls.addRisers([KEEP_RISER]);
  const tube = (m: Mesh, way: Tube['way']): Tube => ({ shape: m.geometry, at: m.position.clone(), way, long: (m.material as any).uniforms.uLen.value });
  const tubes = falls.group.children.map((m: any) => tube(m, m.material.uniforms.uDir.value)); let seam!: BufferGeometry;
  for (const m of rides.group.children) if (m.isMesh) { if (m.name === 'ember-seam') seam = m.geometry; else if (m.material.uniforms?.uCols) tubes.push(tube(m, 2)); }

  // the Grinning Gull: the kit's hull and rig, on the room's own timbers
  const site = new Site('gull', 77);
  ship(site, T(), { len: 24, beam: 7, hull: 0x55393c, strake: 0x6e4a36, trim: 0xe2a83a, sail: null, emblem: 0xf4efe0, cannons: true, seed: 19, skin: false } as any);
  site.piece('gull-rig', T(), () => {}); site.piece('gull-hull', T(), () => {});
  const boat = new BoatView({} as any).root; boat.visible = true; boat.updateMatrixWorld(true); rides.manta.visible = true; rides.manta.updateMatrixWorld(true);
  return { travel, tubes, feet: (falls as any).falls, seam, timber: rides.timber, gull: site.build().geometry, boat, manta: rides.manta };
}

/** The Gull's round of the Crown Stones: 428 m at 6 m a second. */
export const ROUND: readonly (readonly [number, number])[] = [[0, -56], [-20, -78], [-42, -100], [-30, -124], [-7, -109], [13, -88], [37, -78], [48, -52], [59, -27], [80, 5], [76, 32], [54, 30], [30, 16], [10, -6], [1, -32]];
/** Where the ship is at `t` (0 to 1) of a lap, lifted, pitched and rolled by the waves under her and heeled by her turns. */
export function sail(world: GameWorld, round = ROUND, speed = 6): { seconds: number; pose: (t: number, o: Object3D) => void } {
  const line = new CatmullRomCurve3(round.map(([x, z]) => new Vector3(x, 0, z)), true, 'catmullrom', .5), length = line.getLength(), seconds = length / speed, sea = world.sea, p = new Vector3(), d = new Vector3();
  const height = (x: number, z: number, s: number): number => { world.env.time = s; const y = sea.surfaceAt(x, z); return Number.isFinite(y) ? y : world.env.tide; };
  // (the waves don't come round with the lap, so over its last eighth the sea of the next lap's start fades in)
  const level = (x: number, z: number, t: number): number => { const k = Math.max(0, (t - .875) * 8), e = k * k * (3 - 2 * k), y = height(x, z, 1000 + t * seconds); return e ? y * (1 - e) + height(x, z, 1000 + (t - 1) * seconds) * e : y; };
  const yaw = (t: number): number => { line.getTangentAt(((t % 1) + 1) % 1, d); return Math.atan2(d.x, d.z); };
  return { seconds, pose: (t, o) => {
    line.getPointAt(t % 1, p); const a = yaw(t), s = Math.sin(a), c = Math.cos(a), turn = Math.atan2(Math.sin(yaw(t + .004) - yaw(t - .004)), Math.cos(yaw(t + .004) - yaw(t - .004))) / (.008 * seconds);
    const bow = level(p.x + s * 9, p.z + c * 9, t % 1), stern = level(p.x - s * 9, p.z - c * 9, t % 1), left = level(p.x + c * 3, p.z - s * 3, t % 1), right = level(p.x - c * 3, p.z + s * 3, t % 1);
    o.position.set(p.x, (bow + stern + left + right) / 4, p.z); o.rotation.set(-Math.atan2(bow - stern, 18) * .7, a, Math.atan2(left - right, 6) * .5 + Math.max(-.1, Math.min(.1, turn * speed * .08)), 'YXZ');
  } };
}
/** One shape of all the meshes under an object, in the object's own space. */
export function flat(root: Object3D): { shape: BufferGeometry; at: Matrix4 }[] {
  const back = new Matrix4().copy(root.matrixWorld).invert(), out: { shape: BufferGeometry; at: Matrix4 }[] = [];
  root.traverse((o: any) => { if (o.isMesh && (o.visible || o === root)) out.push({ shape: o.geometry, at: new Matrix4().multiplyMatrices(back, o.matrixWorld) }); });
  return out;
}
