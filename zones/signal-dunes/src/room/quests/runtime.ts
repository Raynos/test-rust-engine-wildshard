// Shared plumbing for the quest-side systems: guarded access to the RPG layer, positions,
// area tests, declarative event matching, condition evaluation and the action runner.
// Everything here tolerates missing systems so quests run headless and before other slices land.

import { G } from '../core/g.ts';
import { NPC, enemyBase, ENEMY, ELITES, BOSSES } from '../world/cast.ts';
import { POI, BIOMES, DUNGEON, MASSIFS, SPIRE_IDS } from '../world/zone.ts';
import { SIGNAL_BURST } from '../rpg/moves.ts';
import type { Action, Area, Cond, FieldMatch, ItemGrant, Rewards, SpawnAction, Spot } from '../../cuts/types.ts';

// ---------------------------------------------------------------------------------------------
// RPG access (G.rpg is written by another agent; fall back to a local bag so we run standalone)
// ---------------------------------------------------------------------------------------------

const bag = new Map<string, number>();

export const inv = {
  count(id: string): number {
    const r = G.rpg;
    if (r && typeof r.countItem === 'function') return Number(r.countItem(id)) || 0;
    return bag.get(id) ?? 0;
  },
  has(id: string, n = 1): boolean {
    return inv.count(id) >= n;
  },
  give(id: string, n = 1, earned = false): void {
    const r = G.rpg;
    if (earned && typeof r?.rewardItem === 'function') r.rewardItem(id, n);
    else if (r && typeof r.addItem === 'function') r.addItem(id, n);
    else bag.set(id, (bag.get(id) ?? 0) + n);
  },
  take(id: string, n = 1): void {
    const r = G.rpg;
    if (r && typeof r.removeItem === 'function') r.removeItem(id, n);
    else bag.set(id, Math.max(0, (bag.get(id) ?? 0) - n));
  },
};

export function playerLevel(): number {
  return Number(G.rpg?.level) || 1;
}

export function grantXp(amount: number, source?: string): void {
  if (amount > 0) G.rpg?.grantXp?.(Math.round(amount), source);
}

export function addGold(n: number): void {
  if (n) G.rpg?.addGold?.(Math.round(n));
}

export function emit<K extends keyof import('../core/events.ts').GameEvents>(
  type: K, payload: import('../core/events.ts').GameEvents[K],
): void {
  G.events?.emit(type, payload);
}

export function toast(text: string, kind: 'info' | 'warn' | 'loot' | 'quest' | 'xp' = 'quest'): void {
  emit('ui:toast', { text, kind });
}

export function grantItems(items: ItemGrant[] | undefined): void {
  if (!items) return;
  for (const it of items) {
    const [id, n] = typeof it === 'string' ? [it, 1] : it;
    inv.give(id, n, true);
  }
}

export function grantRewards(r: Rewards | undefined, source: string): void {
  if (!r) return;
  if (r.xp) grantXp(r.xp, source);
  if (r.gold) addGold(r.gold);
  grantItems(r.items);
  if (r.flags) for (const [k, v] of Object.entries(r.flags)) G.story?.set(k, v);
  if (r.text) toast(r.text, 'loot');
}

// ---------------------------------------------------------------------------------------------
// Positions
// ---------------------------------------------------------------------------------------------

export function playerPos(): { x: number; y: number; z: number } | null {
  const p = G.motor?.pos;
  if (!p || !Number.isFinite(p.x)) return null;
  return p;
}

/** NPCs that move during the story. The world builder reads the same flags to relocate them. */
export const NPC_MOVES: Record<string, { flag: string; x: number; z: number; yaw: number }> = {
  imra: { flag: 'imra_at_lastwater', x: -2, z: 26, yaw: 2.2 },
};

export function npcHome(id: string): { x: number; z: number; y?: number } | null {
  const actor = G.npcs?.get?.(id);
  if (actor) return { x: actor.pos.x, y: actor.pos.y, z: actor.pos.z };
  const mv = NPC_MOVES[id];
  if (mv && G.story?.has(mv.flag)) return { x: mv.x, z: mv.z };
  const n = NPC[id];
  return n ? { x: n.x, z: n.z } : null;
}

/**
 * Height threshold for "standing on top of massif <id>": its plateau minus a margin. Derived from
 * zone.ts so quests keep working when the world builder retunes heights.
 */
export function onTop(id: string, margin = 6): number {
  const m = MASSIFS.find((q) => q.id === id);
  if (!m) {
    console.warn(`[quests] unknown massif ${id}`);
    return -Infinity;
  }
  return m.top - margin;
}

export function spotOf(m: Spot | { poi: string; r?: number } | { npc: string }): (Spot & { r: number }) | null {
  if ('npc' in m) {
    const h = npcHome(m.npc);
    return h ? { x: h.x, z: h.z, r: 4 } : null;
  }
  if ('poi' in m) {
    const p = POI[m.poi];
    return p ? { x: p.x, z: p.z, r: m.r ?? p.r } : null;
  }
  return { x: m.x, z: m.z, y: m.y, r: m.r ?? 10 };
}

export function inArea(area: Area | undefined, x: number, y: number, z: number): boolean {
  if (!area) return true;
  if ('box' in area) {
    const { min, max } = area.box;
    return x >= min.x && x <= max.x && y >= min.y && y <= max.y && z >= min.z && z <= max.z;
  }
  if ('biome' in area) {
    const t = G.terrain;
    if (t && typeof t.biomeAt === 'function') {
      const b = t.biomeAt(x, z);
      if (b === area.biome) return true;
    }
    const def = (BIOMES as Record<string, { x: number; z: number; r: number }>)[area.biome];
    return !!def && Math.hypot(x - def.x, z - def.z) <= def.r;
  }
  if ('poi' in area) {
    const p = POI[area.poi];
    return !!p && Math.hypot(x - p.x, z - p.z) <= (area.r ?? p.r * 2);
  }
  if (area.minY !== undefined && y < area.minY) return false;
  if (area.maxY !== undefined && y > area.maxY) return false;
  return Math.hypot(x - area.x, z - area.z) <= area.r;
}

export const DUNGEON_AREA: Area = { box: { min: DUNGEON.min, max: DUNGEON.max } };

export function inDungeon(): boolean {
  const p = playerPos();
  return !!p && inArea(DUNGEON_AREA, p.x, p.y, p.z);
}

// ---------------------------------------------------------------------------------------------
// Enemy identity. Actor payloads only promise ActorRef; spawner-made enemies also carry
// `enemyId` / `eliteId` / `tag` / `rank`. Read defensively and fall back to the display name.
// ---------------------------------------------------------------------------------------------

const NAME_TO_ID = new Map<string, string>();
for (const e of ENEMY ? Object.values(ENEMY) : []) {
  NAME_TO_ID.set(e.name, e.id);
  NAME_TO_ID.set(e.rare.name, e.rare.id);
}
for (const e of ELITES) NAME_TO_ID.set(e.name, e.id);
for (const b of Object.values(BOSSES)) NAME_TO_ID.set(b.name, b.id);

export function actorIds(a: any): string[] {
  const out: string[] = [];
  for (const k of ['enemyId', 'eliteId', 'bossId', 'defId', 'baseId']) {
    const v = a?.[k];
    if (typeof v === 'string' && v) out.push(v);
  }
  const byName = typeof a?.name === 'string' ? NAME_TO_ID.get(a.name) : undefined;
  if (byName) out.push(byName);
  if (typeof a?.kind === 'string' && (ENEMY[a.kind] || (BOSSES as any)[a.kind])) out.push(a.kind);
  return out;
}

const NON_ENEMY_KINDS = new Set(['player', 'npc', 'camel', 'mount', 'singer', 'villager', 'critter']);

export function isEnemy(a: any): boolean {
  if (!a) return false;
  if (typeof a.kind === 'string' && NON_ENEMY_KINDS.has(a.kind)) return false;
  if (a.faction === 'player' || a.faction === 'friendly') return false;
  return true;
}

/** Does actor `a` count as `target`? Base ids match their rares and elites built on them. */
export function actorIs(a: any, target: string): boolean {
  const ids = actorIds(a);
  if (ids.includes(target)) return true;
  if (ENEMY[target]) return ids.some((id) => enemyBase(id)?.id === target);
  return false;
}

export function actorArchetype(a: any): string | undefined {
  for (const id of actorIds(a)) {
    const b = enemyBase(id);
    if (b) return b.archetype;
  }
  return undefined;
}

// ---------------------------------------------------------------------------------------------
// Declarative matching
// ---------------------------------------------------------------------------------------------

function getPath(obj: any, path: string): any {
  let cur = obj;
  for (const k of path.split('.')) {
    if (cur == null) return undefined;
    cur = cur[k];
  }
  return cur;
}

export function fieldOk(v: any, m: FieldMatch): boolean {
  if (typeof m !== 'object' || m === null) return v === m;
  if (m.gte !== undefined && !(typeof v === 'number' && v >= m.gte)) return false;
  if (m.lte !== undefined && !(typeof v === 'number' && v <= m.lte)) return false;
  if (m.prefix !== undefined && !(typeof v === 'string' && v.startsWith(m.prefix))) return false;
  if (m.oneOf !== undefined && !m.oneOf.includes(v)) return false;
  return true;
}

export function payloadMatches(payload: any, match: Record<string, FieldMatch> | undefined): boolean {
  if (!match) return true;
  for (const [k, m] of Object.entries(match)) if (!fieldOk(getPath(payload, k), m)) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------
// Conditions
// ---------------------------------------------------------------------------------------------

const arr = (v: string | string[] | undefined): string[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

export function evalCond(c: Cond | undefined): boolean {
  if (!c) return true;
  const q = G.quests;
  const s = G.story;
  const status = (id: string): string => (q ? q.status(id) : 'none');
  for (const id of arr(c.done)) if (status(id) !== 'done') return false;
  for (const id of arr(c.notDone)) if (status(id) === 'done') return false;
  for (const id of arr(c.active)) if (status(id) !== 'active') return false;
  for (const id of arr(c.notActive)) if (status(id) === 'active') return false;
  if (c.atStep) {
    if (status(c.atStep.quest) !== 'active') return false;
    if ((q?.stepIndex(c.atStep.quest) ?? -1) < (q?.stepIndexOf(c.atStep.quest, c.atStep.step) ?? 0)) return false;
  }
  if (c.beforeStep) {
    if (status(c.beforeStep.quest) !== 'active') return false;
    if ((q?.stepIndex(c.beforeStep.quest) ?? 0) >= (q?.stepIndexOf(c.beforeStep.quest, c.beforeStep.step) ?? 0)) return false;
  }
  for (const f of arr(c.flag)) if (!s?.has(f)) return false;
  for (const f of arr(c.noFlag)) if (s?.has(f)) return false;
  if (c.flagIs) for (const [k, v] of Object.entries(c.flagIs)) if (s?.get(k) !== v) return false;
  if (c.flagMin) for (const [k, v] of Object.entries(c.flagMin)) if ((Number(s?.get(k)) || 0) < (v as number)) return false;
  if (c.level !== undefined && playerLevel() < c.level) return false;
  if (c.maxLevel !== undefined && playerLevel() > c.maxLevel) return false;
  if (c.item !== undefined && !inv.has(c.item)) return false;
  if (c.noItem !== undefined && inv.has(c.noItem)) return false;
  if (c.any && !c.any.some(evalCond)) return false;
  if (c.not && evalCond(c.not)) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------------------------

export interface ActionCtx {
  source: string;
  /** Called for every spawn (deferred or not) so the owner can despawn the tag on fail. */
  onSpawn?: (a: SpawnAction) => void;
  /** Deferred spawns (`near`) are handed here instead of being spawned now. */
  defer?: (a: SpawnAction) => void;
}

export function doSpawn(a: SpawnAction): number[] {
  const sp = G.spawner;
  if (!sp || typeof sp.spawnGroup !== 'function') return [];
  try {
    return sp.spawnGroup(a.enemy, a.count, a.x, a.z, a.r, {
      level: a.level, tag: a.tag, aggro: a.aggro ?? true, rank: a.rank, y: a.y,
    }) ?? [];
  } catch (err) {
    console.warn('[quests] spawnGroup failed', a, err);
    return [];
  }
}

export function despawnTag(tag: string): void {
  try {
    G.spawner?.despawnTag?.(tag);
  } catch (err) {
    console.warn('[quests] despawnTag failed', tag, err);
  }
}

export function runActions(list: Action[] | undefined, ctx: ActionCtx): void {
  if (!list) return;
  for (const a of list) runAction(a, ctx);
}

export function runAction(a: Action, ctx: ActionCtx): void {
  const s = G.story;
  switch (a.do) {
    case 'flag': s?.set(a.flag, a.value ?? true); break;
    case 'inc': s?.inc(a.flag, a.n ?? 1); break;
    case 'cue': emit('story:cue', a.arg !== undefined ? { id: a.id, arg: a.arg } : { id: a.id }); break;
    case 'give':
      if (a.once && inv.has(a.item)) break;
      inv.give(a.item, a.count ?? 1, true);
      break;
    case 'take': {
      const n = a.count ?? 1;
      const have = inv.count(a.item);
      if (have > 0) inv.take(a.item, n < 0 ? have : Math.min(n, have));
      break;
    }
    case 'xp': grantXp(a.amount, ctx.source); break;
    case 'gold': addGold(a.amount); break;
    case 'spawn':
      ctx.onSpawn?.(a);
      // Defer until the player is near, or until a spawner exists at all (quests can start at boot).
      if ((a.near || !G.spawner) && ctx.defer) ctx.defer(a);
      else doSpawn(a);
      break;
    case 'despawn': despawnTag(a.tag); break;
    case 'banner': emit('ui:banner', { title: a.title, sub: a.sub, kind: a.kind ?? 'quest' }); break;
    case 'toast': toast(a.text, a.kind ?? 'quest'); break;
    case 'unlock':
      s?.set(`unlock:${a.id}`, true);
      if (a.text) toast(a.text, 'loot');
      break;
    case 'weather':
      if (G.weather && (ctx.source?.startsWith('quest:hap_') || ctx.source?.startsWith('happening:'))) {
        G.weather.setEvent(a.kind, a.intensity);
      } else {
        emit('world:weather', { kind: a.kind, intensity: a.intensity });
        s?.set('weather', a.kind);
      }
      break;
    case 'mood': emit('world:timeOfDay', { mood: a.mood }); s?.set('mood', a.mood); break;
    case 'music': emit('story:music', { state: a.state }); break;
    case 'start': G.quests?.start(a.quest); break;
    case 'shop': emit('shop:open', { shop: a.shop }); break;
    case 'ui': emit('ui:open', { panel: a.panel }); break;
    case 'spire':
      if (s?.has(`spire_lit:${a.id}`)) break;
      s?.set(`spire_lit:${a.id}`, true);
      // Short alias the shops read (e.g. 'spire_glass_lit').
      s?.set(`${a.id}_lit`, true);
      s?.inc('voices_lit', 1);
      if (s && SPIRE_IDS.some(id => id === a.id) && !s.has(SIGNAL_BURST.unlockFlag)) {
        s.set(SIGNAL_BURST.unlockFlag, true);
        emit('story:cue', { id: 'signal_burst_learned' });
      }
      emit('world:spire', { id: a.id, lit: true });
      emit('story:cue', { id: `spire_ignite:${a.id}`, arg: a.id });
      break;
  }
}

/** Speaker display name for dialogue pages. */
export function speakerName(s: string): string {
  if (s === 'you') return 'You';
  return NPC[s]?.name ?? s;
}
