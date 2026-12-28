// Chests, saddlebags, strongboxes and caches left in the world. Each opens
// once per save (DESIGN.md says nothing of refills; `refill` exists for any
// that should) and rolls a loot table through rules/loot-roll.ts, handed over
// with game.pickups.drop so it bursts out and flies to the player.
//
// The table is the band's chest table (data/loot.ts chestTableFor), stepped
// down a band for saddlebags and up one for strongboxes; `table` overrides it
// (the rich strongboxes). y as in spawns: omit on the mesa tops, give it
// below them. containers.test.ts vets every placed row against the bake.
import type { LevelBand } from '../../../cuts/types.ts';
import { chestTableFor } from './loot.ts';

export type ContainerKind = 'chest' | 'saddlebag' | 'strongbox' | 'cache';

export interface ContainerKindDef {
  /** Prompt to open it. */
  label: string;
  /** What the toast calls it once opened. */
  name: string;
  /** Band step for its loot table (-1 = a band poorer). */
  bandShift: number;
  /** 'blast': a strongbox opens to dynamite going off beside it, not by hand. */
  open: 'hand' | 'blast';
}

export const CONTAINER_KINDS: Record<ContainerKind, ContainerKindDef> = {
  chest: { label: 'Open the chest', name: 'Chest', bandShift: 0, open: 'hand' },
  saddlebag: { label: 'Search the saddlebags', name: 'Saddlebags', bandShift: -1, open: 'hand' },
  strongbox: { label: 'Locked strongbox: blow it open', name: 'Strongbox', bandShift: 1, open: 'blast' },
  cache: { label: 'Dig up the cache', name: 'Buried cache', bandShift: 0, open: 'hand' },
};

/** Metres from a strongbox that a blast still pops it. */
export const BLAST_OPEN_RADIUS = 4.5;

export interface ContainerDef {
  id: string;
  kind: ContainerKind;
  band: LevelBand;
  region: string;
  x: number;
  z: number;
  y?: number;
  yaw: number;
  /** Loot table id instead of the band's chest table. */
  table?: string;
  /** Seconds of play before it fills again (none refill today). */
  refill?: number;
  /** Under ground: on a mine's floor, not on the open land. */
  under?: 'mines';
  /** Only there once this flag is in the save. */
  ifFlag?: string;
  /** Shut fast until this flag is in the save. */
  key?: string;
  /** Under a roof of rock: its floor is the density field's, not the open ground. */
  inside?: true;
}

const BANDS: LevelBand[] = ['1-3', '4-6', '7-9', '10-12', '13-15', '16-18', '20'];

/** The loot table a container rolls. */
export function containerTable(c: Pick<ContainerDef, 'kind' | 'band' | 'table'>): string {
  if (c.table) return c.table;
  const i = BANDS.indexOf(c.band) + CONTAINER_KINDS[c.kind].bandShift;
  return chestTableFor(BANDS[Math.max(0, Math.min(BANDS.length - 1, i))]!);
}

const S = 0;
const E = Math.PI / 2;
const W = -Math.PI / 2;
const N = Math.PI;

type Row = [id: string, kind: ContainerKind, band: LevelBand, region: string, x: number, z: number, y: number | undefined, yaw: number, extra?: Partial<ContainerDef>];

const row = ([id, kind, band, region, x, z, y, yaw, extra]: Row): ContainerDef => {
  const c: ContainerDef = { id, kind, band, region, x, z, yaw, ...extra };
  if (y !== undefined) c.y = y;
  return c;
};

export const CONTAINERS: ContainerDef[] = (
  [
    // ---- the Stage Road and Telegraph Hill (1-3)
    ['stage_ditch', 'chest', '1-3', 'stage_road', 232, 12, undefined, E],
    ['stage_drover', 'saddlebag', '1-3', 'stage_road', 290, 30, undefined, W],
    ['telegraph_cairn', 'cache', '1-3', 'telegraph_hill', 63, 70, undefined, S],
    ['pruitt_pasture', 'saddlebag', '1-3', 'telegraph_hill', 130, 60, undefined, N],
    // ---- Brasscap: one cache in the alley behind the undertaker
    ['brasscap_alley', 'cache', '1-3', 'brasscap', 213, 126, undefined, E],
    // ---- the Needles, the Lazy K, Boot Hill (4-6)
    ['needles_camp', 'chest', '4-6', 'needles', 418.5, 69, undefined, S],
    ['needles_coach', 'strongbox', '4-6', 'needles', 365, 40, undefined, E],
    ['lazy_k_bunk', 'chest', '4-6', 'lazy_k', 445, 235, undefined, W],
    ['lazy_k_rim', 'saddlebag', '4-6', 'lazy_k', 415, 280, undefined, N],
    ['boot_hill_shed', 'chest', '4-6', 'boot_hill', 160, 217, undefined, W],
    ['boot_hill_cairn', 'cache', '4-6', 'boot_hill', 30, 230, undefined, E],
    // what the peddler's map was of (roadside.ts): there once somebody has the map
    ['tapley_cache', 'cache', '4-6', 'needles', 303, 92, undefined, S, { ifFlag: 'road:map', table: 'chest_7-9' }],
    // the Mission's alms box, by the padres' water: one of the flock has the key
    ['mission_alms', 'chest', '4-6', 'boot_hill', 91.6, 240.4, 325.5, S, { key: 'road:alms_key', table: 'chest_7-9', inside: true }],
    // ---- Stagecoach Draw, the Gulch, Perdition, the High Rim (7-9)
    ['draw_wreck', 'saddlebag', '7-9', 'draw', 110, 148, 190.3, S],
    ['draw_ledge', 'chest', '7-9', 'draw', 60, 105, 219.8, E],
    ['gulch_payroll', 'strongbox', '7-9', 'gulch', 400, 385, 153.7, W],
    ['perdition_bank', 'chest', '7-9', 'perdition', 192, 268, 124.2, N],
    ['perdition_gallows', 'strongbox', '7-9', 'perdition', 180, 275, 123.4, E],
    ['high_rim_survey', 'strongbox', '7-9', 'high_rim', 329, 435, undefined, S, { table: 'chest_rich' }],
    ['hollis_cache', 'cache', '7-9', 'high_rim', 225, 456, undefined, N],
    // ---- the Sorrow (10-12)
    ['narrows_camp', 'saddlebag', '10-12', 'sorrow', 400, 190, 18.1, W],
    ['widows_bend', 'chest', '10-12', 'sorrow', 255, 268, 16.9, E],
    ['river_wreck', 'strongbox', '10-12', 'sorrow', 311.5, 254.5, 16.7, S, { table: 'chest_rich' }],
    ['gate_rock_camp', 'saddlebag', '10-12', 'sorrow', 150, 360, 18.1, N],
    ['west_flats', 'cache', '10-12', 'sorrow', 60, 420, 18.1, E],
    ['east_flats', 'chest', '10-12', 'sorrow', 470, 175, 18.1, W],
    // ---- the mines (placed when they are dug)
    ['candlewick_store', 'chest', '13-15', 'hollow', 140, 58, 120, S, { under: 'mines' }],
    ['pump_house_payroll', 'strongbox', '13-15', 'consolidated', 300, 62, 60, E, { under: 'mines' }],
    // left dry by the pumps, on the way up from the Sump
    ['mine_drained', 'chest', '13-15', 'hollow', 142.4, 98.4, 31, W, { ifFlag: 'script:pumps:running', under: 'mines' }],
    ['underhalt_mailbag', 'saddlebag', '16-18', 'underhalt', 330, 470, 20.36, W, { under: 'mines' }],
    ['mother_lode_hoard', 'chest', '16-18', 'mother_lode', 386, 427, 6, N, { under: 'mines', table: 'chest_rich' }],
  ] as Row[]
).map(row);

const BY_ID = new Map(CONTAINERS.map((c) => [c.id, c]));

export function getContainer(id: string): ContainerDef | undefined {
  return BY_ID.get(id);
}

/** Flag key holding the play-second a container was opened at. */
export const containerFlag = (id: string) => `box:${id}`;
