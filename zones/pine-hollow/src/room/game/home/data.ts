// The lodge as a home (lane Y): the numbers and tables behind the stash, the bed, the trophy wall,
// the daily board and the deeds. Pure data and pure functions; no three.js, no DOM.
import type { LocId, Realm, ZoneId } from '../../../cuts/types.ts';
import { BOSSES, CAMPS, ELITES, ENEMIES, HAPPENINGS, QUESTS, RIDES, ZONES } from '../data/index.ts';
import { CACHES, NODE_KINDS } from '../hobby/data.ts';
import type { NodeKind } from '../hobby/data.ts';
import { DAY_SECONDS, dayOf } from '../../../cuts/shop.ts';

export { DAY_SECONDS, dayOf };

// ------------------------------------------------------------------------------------------------
// The stash: a chest in the lodge's bunk room
/** Slots in the lodge chest (a stack per slot, stacked like the bag). */
export const STASH_SLOTS = 24;

// ------------------------------------------------------------------------------------------------
// The bed
/** Rested: kills that pay extra xp after a night in the lodge bed. */
export const REST_KILLS = 6;
/** Rested: each of those kills pays this share of its xp again. */
export const REST_MULT = 0.5;
/** The bed gives Rested once per in-game day (it always heals and binds the hunter to the lodge). */
export const REST_COOLDOWN = DAY_SECONDS;
/** Where the bed binds the hunter (a settlement with safe ground, src/game/ai/safe.ts). */
export const HOME_LOC: LocId = 'lodge';

// ------------------------------------------------------------------------------------------------
// Trophies: each elite, boss and rare beast, the first time it falls
export type TrophyKind = 'boss' | 'elite' | 'rare';
export interface TrophyDef {
  /** an elite or boss id, or 'rare:<enemy id>' */
  id: string; kind: TrophyKind; name: string;
  /** where it is found: a place (an elite's ground, a boss's arena) or a zone (a rare) */
  loc?: LocId; zone: ZoneId;
}

/** Beasts that can come rare: those of camps with a rare chance. */
const RARE_DEFS = [...new Set(CAMPS.filter((c) => c.rareChance > 0).flatMap((c) => c.enemies.map((e) => e.def)))].filter((id) => ENEMIES[id]);

/** The zone a boss is fought in: the quest that sends the hunter to it, else the Hush (the world bosses). */
const bossZone = (id: string): ZoneId => Object.values(QUESTS).find((q) => q.steps.some((s) => s.objectives.some((o) => o.kind === 'boss' && o.boss === id)))?.zone ?? 'hush';

export const TROPHIES: TrophyDef[] = [
  ...Object.values(BOSSES).map((b): TrophyDef => ({ id: b.id, kind: 'boss', name: b.name, loc: b.arena, zone: bossZone(b.id) })),
  ...Object.values(ELITES).map((e): TrophyDef => ({ id: e.id, kind: 'elite', name: e.name, loc: e.loc, zone: ENEMIES[e.base]?.zone ?? 'stillwater' })),
  ...RARE_DEFS.map((id): TrophyDef => ({ id: 'rare:' + id, kind: 'rare', name: ENEMIES[id].rareName, zone: ENEMIES[id].zone })),
];
export const TROPHY_BY_ID: Record<string, TrophyDef> = Object.fromEntries(TROPHIES.map((t) => [t.id, t]));

/** The trophy a kill or a sighting is worth, or null (a plain beast). */
export function trophyOf(e: { def: string; rare?: boolean; elite?: string; boss?: string }): string | null {
  const id = e.boss ?? e.elite ?? (e.rare ? 'rare:' + e.def : null);
  return id && TROPHY_BY_ID[id] ? id : null;
}

// ------------------------------------------------------------------------------------------------
// The daily board: three contracts a day at the hunting board
export type ContractKind = 'kill' | 'harvest' | 'cache' | 'horn' | 'ride';
export interface Contract {
  kind: ContractKind;
  /** an enemy id (kill), a node kind (harvest), a realm (cache), '' (horn: any), a ride id (ride) */
  target: string;
  need: number;
  coins: number; xp: number;
}
/** Contract pay at level 1 (both scale with levelScale at the level the board was written for). */
export const CONTRACT_COINS = 20;
export const CONTRACT_XP = 10;
/** Pay weight by kind: a horn event or a cache is more of an errand than a few kills. */
export const CONTRACT_WEIGHT: Record<ContractKind, number> = { kill: 1, harvest: 0.8, cache: 1.2, horn: 1.5, ride: 0.6 };
/** The streak: consecutive in-game days with a contract claimed. Its bonus, paid with the day's
 *  first claim, is STREAK_STEP silver (scaled by level) for each day after the first, up to the cap. */
export const STREAK_STEP = 10;
export const STREAK_CAP = 5;
export const streakBonus = (streak: number): number => STREAK_STEP * Math.max(0, Math.min(STREAK_CAP, streak - 1));

/** The band of the zone a hunter of `level` belongs in. */
export function zoneFor(level: number): ZoneId {
  for (const z of Object.values(ZONES)) if (level >= z.levels[0] && level <= z.levels[1]) return z.id;
  return level < 1 ? 'stillwater' : 'hush';
}
/** Where a hunter of `level` is likely to walk. */
export function realmsFor(level: number): Realm[] {
  return level >= 13 ? ['heartwood', 'canopy', 'mines'] : level >= 10 ? ['canopy', 'mines', 'forest'] : level >= 7 ? ['mines', 'forest'] : ['forest'];
}
/** A ride with its way back shares one name: the id that counts for both. */
export const rideBase = (id: string): string => RIDES.find((r) => r.id === id)?.reverseOf ?? id;
export const RIDE_BASES: string[] = RIDES.filter((r) => !r.reverseOf).map((r) => r.id);

const hash = (a: number, b: number): number => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const pick = <T>(xs: T[], day: number, salt: number): T => xs[Math.floor(hash(day * 7919 + 17, salt) * xs.length) % xs.length];

/** What the world allows today (the board offers nothing that cannot be done). */
export interface BoardCan {
  /** a realm still has an unopened cache */
  cache?: (realm: Realm) => boolean;
  /** a ride is open to the hunter */
  ride?: (id: string) => boolean;
}

/** The three contracts of in-game `day` for a hunter of `level`: the same day, level and world always
 *  give the same three. Three different kinds, in an order the day shuffles; a kill is always possible. */
export function contractsFor(day: number, level: number, can: BoardCan = {}): Contract[] {
  const zone = zoneFor(level), realms = realmsFor(level);
  const kinds: ContractKind[] = ['kill', 'harvest', 'cache', 'horn', 'ride'];
  // shuffle the kinds by the day
  for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(hash(day * 31 + 5, i) * (i + 1)); [kinds[i], kinds[j]] = [kinds[j], kinds[i]]; }
  const scale = 1.13 ** (Math.max(1, level) - 1);
  const pay = (kind: ContractKind): { coins: number; xp: number } => ({ coins: Math.round(CONTRACT_COINS * CONTRACT_WEIGHT[kind] * scale), xp: Math.round(CONTRACT_XP * scale) });
  const out: Contract[] = [];
  for (const kind of kinds) {
    if (out.length >= 3) break;
    const c = make(kind);
    if (c) out.push({ ...c, ...pay(kind) });
  }
  return out;

  function make(kind: ContractKind): Omit<Contract, 'coins' | 'xp'> | null {
    switch (kind) {
      case 'kill': {
        const pool = Object.values(ENEMIES).filter((e) => e.zone === zone && e.behavior !== 'boss' && RARE_DEFS.includes(e.id)).map((e) => e.id);
        if (!pool.length) return null;
        return { kind, target: pick(pool, day, 1), need: 5 + Math.floor(hash(day, 2) * 4) };
      }
      case 'harvest': {
        const pool = (Object.keys(NODE_KINDS) as NodeKind[]).filter((k) => realms.includes(NODE_KINDS[k].realm));
        return pool.length ? { kind, target: pick(pool, day, 3), need: 3 + Math.floor(hash(day, 4) * 3) } : null;
      }
      case 'cache': {
        const pool = realms.filter((r) => CACHES.some((c) => c.realm === r) && (can.cache?.(r) ?? true));
        return pool.length ? { kind, target: pick(pool, day, 5), need: 1 } : null;
      }
      case 'horn':
        return HAPPENINGS.some((h) => h.minLevel <= level && !h.scripted) ? { kind, target: '', need: 1 } : null;
      case 'ride': {
        const pool = RIDE_BASES.filter((id) => can.ride?.(id) ?? false);
        return pool.length ? { kind, target: pick(pool, day, 6), need: 1 } : null;
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------
// Deeds: one-time achievements in the notebook
/** A deed pays this at level 1, in xp and in silver (scaled with levelScale at the hunter's level). */
export const DEED_XP = 10;
export const DEED_COINS = 15;
/** Metres. */
export const WALK_GOALS = [5000, 20000];
export const RIDE_GOALS = [5000, 20000];
export const LEVEL_GOALS = [5, 10, 15];
export const LOOKOUT_LOCS: LocId[] = ['lookout_l1', 'lookout_l2', 'lookout_l3', 'lookout_top'];
