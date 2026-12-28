// Where the enemies of the zone stand, outdoors, region by region. Mobs of one
// camp wake each other. Rares are rolled at spawn from the common def (see
// Mobs.spawn), so only commons and the named world elites are placed here.
// Mines, tunnels, dungeon interiors, bosses and dungeon elites live elsewhere.
//
// y: mesa tops (and anything higher) omit it and stand on the highest ground.
// Canyon floor, benches, ledges and the side canyons give it explicitly (the
// open-sky surface there, read from the bake), so the spawn streams in only
// when the player is down there too. src/game/data/spawns.test.ts checks every
// point against the baked heightmap.
//
// Yaw: 0 faces south (+z), PI/2 east (+x).
import type { LevelBand } from '../../../cuts/types.ts';
import { guardFlag, siteByCamp } from '../extras/rail-sites.ts';
import type { SpawnDef } from '../../../cuts/types.ts';

/** Named world elites come back slowly. */
const ELITE_RESPAWN = 900;

const N = Math.PI;
const S = 0;
const E = Math.PI / 2;
const W = -Math.PI / 2;
const NE = (3 * Math.PI) / 4;
const NW = (-3 * Math.PI) / 4;
const SE = Math.PI / 4;
const SW = -Math.PI / 4;

interface Opts {
  /** Feet height (canyon, bench, side canyon); omit on the mesa tops. */
  y?: number;
  /** Spread radius in metres. */
  r?: number;
  /** Facing (packs, lines, lone posts). */
  yaw?: number;
  /** Camp members face out from the fire instead of in toward it. */
  out?: boolean;
}

type Member = Omit<SpawnDef, 'id' | 'camp'>;
interface Group {
  name: string;
  members: Member[];
}

/** Stable 0..1 from a name, so layouts do not shuffle between edits. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10007) / 10007;
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const facing = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);

/** A ring round a fire at (x, z), everyone facing the fire (or out, as sentries). */
function camp(name: string, x: number, z: number, defs: string[], o: Opts = {}): Group {
  const r = o.r ?? 4;
  const a0 = hash(name) * Math.PI * 2;
  const members = defs.map((def, i) => {
    const a = a0 + (i / defs.length) * Math.PI * 2;
    const px = x + Math.cos(a) * r;
    const pz = z + Math.sin(a) * r;
    const yaw = facing(px, pz, x, z) + (o.out ? Math.PI : 0);
    return { def, x: r2(px), z: r2(pz), y: o.y, yaw: r2(yaw) };
  });
  return { name, members };
}

/** Fixed firing line, facing the two windows of the west porch. IDs and weapon order survive a reload. */
function siege(name: string, windowZ: number, posts: [number, number][]): Group {
  return { name, members: posts.map(([x, z], i) => ({ def: i % 2 ? GUN : CUT, x, z, yaw: facing(x, z, 448, windowZ) })) };
}

/** A loose bunch of beasts heading one way. */
function pack(name: string, x: number, z: number, defs: string[], o: Opts = {}): Group {
  const r = o.r ?? 5;
  const a0 = hash(name) * Math.PI * 2;
  const heading = o.yaw ?? a0;
  const members = defs.map((def, i) => {
    const a = a0 + i * 2.4;
    const d = defs.length === 1 ? 0 : r * Math.sqrt((i + 0.6) / defs.length);
    return { def, x: r2(x + Math.cos(a) * d), z: r2(z + Math.sin(a) * d), y: o.y, yaw: r2(heading + (hash(name + i) - 0.5) * 0.8) };
  });
  return { name, members };
}

/** Evenly along a segment (a road, the rails, a rim), facing `yaw` or square off the line. */
function line(name: string, ax: number, az: number, bx: number, bz: number, defs: string[], o: Opts = {}): Group {
  const side = Math.atan2(bx - ax, bz - az) + E;
  const members = defs.map((def, i) => {
    const t = defs.length === 1 ? 0.5 : i / (defs.length - 1);
    return { def, x: r2(ax + (bx - ax) * t), z: r2(az + (bz - az) * t), y: o.y, yaw: r2(o.yaw ?? side) };
  });
  return { name, members };
}

/** One enemy standing alone. */
function lone(name: string, x: number, z: number, def: string, o: Opts = {}): Group {
  return { name, members: [{ def, x, z, y: o.y, yaw: r2(o.yaw ?? hash(name) * Math.PI * 2) }] };
}

/** A named world elite with an escort round it facing out (an elite in the escort keeps the slow respawn). */
function named(name: string, x: number, z: number, def: string, escort: string[], o: Opts = {}): Group {
  const ring = camp(name, x, z, escort, { ...o, r: o.r ?? 4, out: true }).members.map((m) =>
    m.def.startsWith('elite_') ? { ...m, respawn: ELITE_RESPAWN } : m,
  );
  const boss: Member = { def, x, z, y: o.y, yaw: r2(o.yaw ?? hash(name) * Math.PI * 2), respawn: ELITE_RESPAWN };
  return { name, members: [boss, ...ring] };
}

export interface SpawnRegion {
  /** Region id from docs/DESIGN.md. */
  id: string;
  band: LevelBand;
  spawns: SpawnDef[];
}

function region(id: string, band: LevelBand, groups: Group[]): SpawnRegion {
  const spawns: SpawnDef[] = [];
  for (const g of groups) {
    const campId = `${id}.${g.name}`;
    g.members.forEach((m, i) => {
      const s: SpawnDef = { id: `${campId}.${i}`, def: m.def, x: m.x, z: m.z, camp: campId };
      if (siteByCamp.has(campId)) s.unlessFlag = guardFlag(s.id);
      if (m.y !== undefined) s.y = m.y;
      if (m.yaw !== undefined) s.yaw = m.yaw;
      if (m.respawn !== undefined) s.respawn = m.respawn;
      spawns.push(s);
    });
  }
  return { id, band, spawns };
}

const COY = 'coyote';
const RAT = 'rattler';
const RUS = 'rustler';
const RGN = 'rustler_gun';
const CUT = 'tin_cutthroat';
const GUN = 'tin_gunhand';
const VUL = 'vulture';
const WYL = 'wyrmling';
const ROB = 'grave_robber';
const RIF = 'tin_rifleman';
const DYN = 'tin_dynamiter';
const COU = 'cougar';
const DWY = 'dust_wyrm';
const SCO = 'scorpion';
const BRU = 'tin_bruiser';
const RID = 'tin_rider';
const SHO = 'tin_shotgunner';
const CWY = 'canyon_wyrm';
const LOO = 'tin_lookout';

/**
 * Camps placed by intent on terrain that was being re-baked: the y=123 bench
 * now on the north wall at Perdition, and the coach ledge down from the Draw
 * mouth. The height check skips them. They pass against the 2026-11-30 bake;
 * REBAKE: verify heights, then empty this list.
 */
export const REBAKE_CAMPS: readonly string[] = [
  'draw.mouth_ledge',
  'perdition.west_end',
  'perdition.bench_wyrms',
  'perdition.gallows_scorpions',
  'perdition.east_riflemen',
  'perdition.ledge_cougar',
];

/** Camps knowingly one band off their region (the test allows ±1 band for these only). */
export const OFF_BAND_CAMPS: Readonly<Record<string, string>> = {
  'sorrow.halt_wyrms': 'the L8 landing at Brasscap Halt (mq06 hunt wyrms): 7-9 dust wyrms on the 10-12 floor',
  'high_rim.rim_vultures': 'vultures (4-6) wheel over the high rim as well as Boot Hill; easy pickings at 7-9',
  'high_rim.fin_vultures': 'vultures (4-6) over the south fin, the high ground nearest Boot Hill',
};

export const SPAWN_REGIONS: SpawnRegion[] = [
  // ======================================================== The Stage Road, 1-3
  // The north mesa round the trailhead and outside Brasscap's 70 m: the first
  // things a drifter off the stage meets. Old Scratch lies up in the rocks to the west.
  region('stage_road', '1-3', [
    pack('trail_coyotes', 282, 22, [COY, COY, COY], { r: 4, yaw: W }),
    lone('trail_rattler', 218, 8, RAT),
    camp('north_rustlers', 312, 12, [RUS, RGN, RUS]),
    pack('west_coyotes', 202, 12, [COY, COY, COY], { yaw: E }),
    // the east flats, off the coyote hunt and off the road to the Longrope: with the ambush
    // on it they made six at once (early-roads.test.ts)
    pack('flats_coyotes', 340, 15, [COY, COY, COY], { r: 4, yaw: W }),
    pack('east_rattlers', 312, 96, [RAT, RAT, RAT], { r: 6 }),
    camp('east_rustlers', 322, 114, [RUS, RGN, RGN]),
    // (in the rocks west of the trailhead: 60 m off every road of the first four quests, past where a drifter
    // roams after the first hunt's quarry, and under 130 m from the trailhead his poster names, or the hunt's
    // mark stays there: early-roads.test.ts, bands.test.ts, marks.ts. On the way to the Lazy K his four made ten)
    named('old_scratch', 127, 6, 'elite_old_scratch', [COY, COY, COY], { r: 3, yaw: E }),
    // the mesa tip south of town, between the Draw and the cliff lift
    camp('lift_rustlers', 206, 160, [RUS, RGN, RUS], { r: 3.5 }),
  ]),

  // ======================================================== Telegraph Hill, 1-3
  // The north-west mesa: Pruitt's fence, the hill, the Chimney, the Draw road.
  region('telegraph_hill', '1-3', [
    pack('corner_coyotes', 26, 10, [COY, COY, COY], { yaw: SE }),
    // (up in the rocks north of the hill road, off the walk to Pruitt's gun lesson)
    named('grandfather', 88, 5, 'elite_grandfather_rattler', [RAT, RAT], { r: 3 }),
    camp('road_rustlers', 108, 68, [RUS, RGN, RUS]),
    pack('draw_rim_coyotes', 94, 86, [COY, COY, COY, COY], { yaw: NE }),
    camp('pruitt_rustlers', 122, 98, [RGN, RUS, RGN]),
    pack('chimney_rattlers', 172, 8, [RAT, RAT, RAT], { r: 6 }),
    // (well off the bottle fence, and out of the line of the shots at it: the misses woke them behind it, and they
    // broke up the shooting match. And off the way Amos walks you home by)
    pack('cellar_rattlers', 136, 104, [RAT, RAT, RAT], { r: 4 }),
  ]),

  // ======================================================== The Needles, 4-6
  // Spires on the north-east mesa; Three-Finger Hale holds the middle.
  region('needles', '4-6', [
    named('three_finger_hale', 400, 15, 'elite_three_finger_hale', [GUN, CUT], { yaw: S }),
    camp('north_camp', 452, 10, [CUT, GUN, CUT]),
    // (both out of sight of the road and the Longrope's foot: the ambush is enough to meet there. On the
    // flat, not on a spire: early-roads.test.ts. The wyrmlings gnaw the wire's poles at (404, 65) and (381, 63))
    camp('rim_camp', 421, 6, [CUT, GUN, GUN], { r: 3 }),
    pack('flat_wyrmlings', 400, 68, [WYL, WYL], { r: 4 }),
    pack('spire_vultures', 425, 62, [VUL, VUL, VUL, VUL], { r: 6 }),
    pack('north_wyrmlings', 362, 6, [WYL, WYL, WYL], { r: 4 }),
    line('road_ambush', 352, 54, 370, 50, [GUN, CUT, GUN], { yaw: S }),
  ]),

  // ======================================================== Lazy K Range, 4-6
  // The east mesa: the Tin Hand siege round the ranch, wyrmlings in the
  // range, vultures over the Sisters.
  region('lazy_k', '4-6', [
    // (eight between the two siege camps: mq03 asks for eight, and nobody should wait on a grave)
    // Pen rail and gate, then the well's trough and the hay wagon on the barn side.
    siege('siege_north', 246.05, [[437.7, 228.65], [438.95, 230.32], [433.8, 229.55], [433.95, 234.15]]),
    siege('siege_south', 251.45, [[434.4, 267.5], [433.95, 264.05], [435.7, 265.65], [432.62, 263.91]]),
    pack('range_wyrmlings', 408, 336, [WYL, WYL], { r: 6 }),
    pack('sisters_vultures', 452, 350, [VUL, VUL, VUL], { r: 6 }),
    camp('south_camp', 456, 400, [GUN, CUT, GUN]),
    pack('south_wyrmlings', 488, 408, [WYL, WYL, WYL], { r: 5 }),
    camp('east_outpost', 490, 370, [GUN, GUN], { r: 3 }),
  ]),

  // ======================================================== Boot Hill, 4-6
  // The west mesa: graves round Mission Butte, vultures over them, the
  // Tin Hand on the open mesa, Coyote Kate's hideout in the north-west.
  region('boot_hill', '4-6', [
    camp('west_graves', 34, 236, [ROB, ROB, ROB, ROB], { r: 5 }),
    camp('north_graves', 95, 180, [ROB, ROB, ROB], { r: 5 }),
    pack('east_vultures', 158, 252, [VUL, VUL, VUL, VUL], { r: 6 }),
    named('coyote_kate', 30, 175, 'elite_coyote_kate', [GUN, CUT]),
    pack('sand_wyrmlings', 25, 125, [WYL, WYL], { r: 6 }),
    camp('north_camp', 16, 98, [CUT, GUN, CUT]),
    camp('mesa_camp', 55, 158, [GUN, CUT, GUN]),
    camp('gate_cutthroats', 164, 226, [CUT, CUT], { r: 3 }),
  ]),

  // ======================================================== Stagecoach Draw, 7-9
  // The side canyon the coach road climbs, mouth (y~134) to head (y~240).
  // One-Eyed Ezra waits under the Coach Bridge.
  region('draw', '7-9', [
    camp('mouth_riflemen', 190, 200, [RIF, RIF, DYN], { y: 144.7 }),
    pack('lower_cougars', 162, 182, [COU, COU], { y: 160, r: 3 }),
    pack('floor_scorpions', 132, 168, [SCO, SCO, SCO], { y: 176.6, r: 3 }),
    named('one_eyed_ezra', 112, 148, 'elite_one_eyed_ezra', [RIF, RIF], { y: 190.5, r: 2.5 }),
    // down on the switchbacks under the Coach Bridge, not up on the mesa in sight of Pruitt's
    pack('bridge_riflemen', 129, 141, [RIF, RIF], { y: 185, r: 1.5, yaw: NE }),
    camp('dynamiters', 86, 124, [DYN, RIF, DYN], { y: 207.3, r: 3 }),
    // at the head of the Staircase itself, out of the homestead's 120 m
    pack('head_cougars', 16, 62, [COU, COU, COU], { y: 237, r: 3 }),
    // REBAKE: verify heights — the coach ledge out of the Draw mouth
    lone('mouth_ledge', 212, 228, RIF, { y: 129, yaw: E }),
  ]),

  // ======================================================== Rattlesnake Gulch, 7-9
  // The south-east side canyon; the Whitlock twins hold the Gulch Bridge.
  region('gulch', '7-9', [
    camp('mouth_dynamiters', 362, 338, [DYN, RIF, DYN], { y: 131 }),
    pack('lower_scorpions', 376, 360, [SCO, SCO, SCO, SCO, SCO], { y: 140, r: 3.5 }),
    named('whitlocks', 394, 384, 'elite_whitlock_cain', ['elite_whitlock_abel', RIF], { y: 153, r: 3 }),
    pack('upper_cougars', 412, 402, [COU, COU], { y: 166, r: 3 }),
    pack('head_wyrms', 427, 415, [DWY, DWY], { y: 176.2 }),
    line('southwest_rim', 348, 384, 352, 392, [RIF, RIF], { yaw: E }),
    line('northeast_rim', 440, 380, 444, 388, [RIF, RIF], { yaw: W }),
  ]),

  // ======================================================== Perdition, 7-9
  // The ghost town on the y~123 bench of the north wall, the coach ledge down
  // to it, and the sand flats under it where Old Jubal hunts dust wyrms.
  // REBAKE: verify heights (bench and ledge groups, see REBAKE_CAMPS).
  region('perdition', '7-9', [
    // The street is one long sight line and a rifle sees 40 m: Jubal, his shop
    // and the hitching post at the east end stay out of every rifle's eye. The
    // Tin Hand hold the pocket behind the chapel and the ledge from the Draw;
    // the street itself belongs to what lives in the ground.
    camp('west_end', 146.5, 275.8, [RIF, DYN, RIF], { y: 125.3, r: 2.2 }),
    // (in the open street by the gallows, where the hunt's waypoint stands: under
    // the chapel floor they came up on its roof, and nobody found them there; three metres on, one lay in the bank)
    pack('bench_wyrms', 180.6, 276.2, [DWY, DWY, DWY], { y: 123.2, r: 2 }),
    pack('gallows_scorpions', 163, 281, [SCO, SCO], { y: 123, r: 2 }),
    line('east_riflemen', 215, 236, 215, 241, [RIF, RIF], { y: 125.5, yaw: N }),
    lone('ledge_cougar', 211, 254, COU, { y: 122.5, yaw: N }),
    pack('flat_wyrms', 124, 302, [DWY, DWY, DWY], { y: 18, r: 5 }),
  ]),

  // ======================================================== The High Rim, 7-9
  // The south mesa: homesteads, the rim and its spires, the south fin.
  region('high_rim', '7-9', [
    camp('homestead_riflemen', 270, 410, [RIF, RIF, DYN]),
    pack('mesa_cougars', 330, 400, [COU, COU]),
    camp('rim_dynamiters', 300, 388, [DYN, RIF, DYN]),
    // (under the crown, not on it: nobody can climb up there, and whatever is seen can be got at)
    pack('rim_vultures', 338, 420, [VUL, VUL, VUL], { r: 6 }),
    pack('rim_cougars', 372, 414, [COU, COU]),
    camp('west_camp', 150, 430, [RIF, DYN, RIF]),
    pack('west_cougars', 110, 450, [COU, COU]),
    pack('west_scorpions', 175, 455, [SCO, SCO, SCO]),
    line('knob_riflemen', 236, 442, 240, 450, [RIF, RIF], { yaw: W }),
    pack('fin_vultures', 120, 456, [VUL, VUL], { r: 5 }),
  ]),

  // ======================================================== The Sorrow, 10-12
  // The canyon floor: Tin Hand camps at the Narrows, Widow's Bend and Gate
  // Rock, guards on the rails and at the portals, riders on the flats, wyrms
  // in the sand, lookouts on the ledges. Lariat Lou rides the flats by the rails.
  region('sorrow', '10-12', [
    // east of the Widow
    camp('narrows', 392, 196, [BRU, SHO, SHO, LOO], { y: 18 }),
    // (the bench below the Narrows, where his poster says: he fights in a ring of fire, and wants 11 m clear round him.
    // He was on a shelf under a cliff; the wyrmlings that were here have that)
    named('lariat_lou', 374, 215, 'elite_lariat_lou', [RID, RID], { y: 18, r: 4 }),
    pack('narrows_wyrms', 319, 233, [CWY, CWY], { y: 17, r: 3 }),
    camp('east_bank', 366, 242, [BRU, SHO, RID], { y: 18, r: 3 }),
    camp('basin_camp', 354, 276, [LOO, SHO, BRU], { y: 18 }),
    // (down river of Rosa's camp, 46 m from the way to the foot of the climbing rope: whoever comes to learn the climb has it to themselves)
    pack('basin_wyrms', 294, 323, [CWY, CWY], { y: 18, r: 3 }),
    camp('east_portal', 470, 165, [SHO, BRU, SHO], { y: 18 }),
    pack('north_bank_wyrms', 432, 160, [CWY, CWY], { y: 18, r: 3 }),
    lone('ne_ledge', 490, 156, LOO, { y: 18, yaw: W }),
    // round Brasscap Halt and Widow's Bend
    pack('halt_wyrms', 326, 160, [DWY, DWY], { y: 18, r: 3 }),
    // (Lou and the rail guards keep HALT_CLEAR off the Halt: the hub stays safe)
    line('rail_guards', 323, 194, 326, 204, [SHO, SHO], { y: 17, yaw: SW }),
    camp('widows_bend', 264, 270, [BRU, SHO, BRU, LOO], { y: 17 }),
    pack('bend_riders', 318, 316, [RID, RID, RID], { y: 17.9 }),
    // west: Gate Rock, the Hanging Houses landing, the west portal
    // (the foot of the Hanging Houses' hoist and Ma Hobb's Landing are the dungeon's: see dungeon-spawns.ts)
    camp('gate_rock', 128, 378, [BRU, SHO, SHO, LOO], { y: 18, r: 3 }),
    camp('gate_east', 192, 368, [BRU, SHO, LOO], { y: 18, r: 3 }),
    pack('gate_riders', 220, 360, [RID, RID], { y: 18 }),
    camp('west_portal', 72, 406, [BRU, SHO, SHO], { y: 18 }),
    pack('west_wyrms', 12, 378, [CWY, CWY], { y: 18, r: 3 }),
    pack('far_west_riders', 48, 420, [RID, RID], { y: 18, r: 4 }),
    camp('far_west_camp', 24, 434, [BRU, SHO, LOO], { y: 18, r: 3 }),
    lone('sw_ledge', 24, 368, LOO, { y: 18, yaw: E }),
  ]),
];

/**
 * The river leaves a level 1 drifter at Brasscap Halt in the opening, with no
 * gun: nothing of the canyon's stands within this of the platform until the
 * Long Drop is their job (its flag, set as mq06 is taken).
 */
const HALT = { x: 264, z: 206, clear: 125, flag: 'lift_long_drop' };

export const SPAWNS: SpawnDef[] = SPAWN_REGIONS.flatMap((r) => r.spawns).map((s) =>
  s.y !== undefined && s.y < 60 && !s.ifFlag && Math.hypot(s.x - HALT.x, s.z - HALT.z) < HALT.clear ? { ...s, ifFlag: HALT.flag } : s,
);
