// Typed global event bus. Systems talk to each other through this, never by reaching into
// each other's internals. Add new events to `GameEvents` (keep it alphabetical per section).

import type { MusicState } from '../../cuts/types.ts';
import type { SurfaceKind } from '../world/height.ts';

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/** Minimal shape of anything that can hit / be hit. Full type lives in entities/actor.ts. */
export interface ActorRef {
  id: number;
  kind: string;
  name: string;
  pos: Vec3Like;
  level: number;
}

export type DamageKind = 'slash' | 'pierce' | 'blunt' | 'whip' | 'arrow' | 'bullet' | 'fire' | 'shock' | 'crush' | 'fall';

export interface GameEvents {
  // --- lifecycle ---------------------------------------------------------------------------
  'game:ready': {};
  'game:pause': { paused: boolean };
  'game:saved': {};
  'game:resize': { w: number; h: number; portrait: boolean };

  // --- input -------------------------------------------------------------------------------
  'input:device': { device: 'touch' | 'kbm' | 'gamepad' };

  // --- player movement ---------------------------------------------------------------------
  'player:jump': { double?: boolean };
  'player:land': { impact: number; surface: SurfaceKind };
  'player:footstep': { foot: 0 | 1; surface: SurfaceKind; speed: number; x: number; y: number; z: number };
  'player:dodge': { dirX: number; dirZ: number };
  'player:slide': { active: boolean };
  /** Left the ground at speed off a crest while sliding. */
  'player:launch': { speed: number };
  /** A fresh wake has accelerated the slide. A hop can spend the lift. */
  'player:wakeCatch': { gain: number };
  'player:died': { killer?: ActorRef };
  'player:respawn': {};
  'player:area': { biome: string; name: string };
  'player:grapple': { phase: 'throw' | 'latch' | 'pull' | 'release'; x: number; y: number; z: number };

  // --- camera ------------------------------------------------------------------------------
  'camera:mode': { mode: 'third' | 'first' | 'mount' | 'cinematic' };
  'camera:shake': { amount: number; duration?: number; x?: number; y?: number; z?: number };

  // --- combat ------------------------------------------------------------------------------
  'combat:swing': { attacker: ActorRef; weapon: string; combo: number; heavy?: boolean };
  'combat:shoot': { attacker: ActorRef; weapon: string; charged?: number };
  'combat:hit': {
    attacker: ActorRef | null; target: ActorRef; amount: number; crit: boolean; kind: DamageKind;
    x: number; y: number; z: number; killed: boolean; weak?: boolean; blocked?: boolean;
  };
  'combat:miss': { attacker: ActorRef; x: number; y: number; z: number; surface?: SurfaceKind };
  /** A committed hostile hit that passed through the courier during a dodge. */
  'combat:evaded': { attacker: ActorRef };
  'combat:state': { inCombat: boolean };
  'actor:spawned': { actor: ActorRef };
  'actor:died': { actor: ActorRef; killer: ActorRef | null; xp: number };
  'actor:aggro': { actor: ActorRef };

  // --- rpg ---------------------------------------------------------------------------------
  'rpg:xp': { amount: number; total: number; toNext: number };
  'rpg:levelup': { level: number };
  'rpg:loot': { itemId: string; count: number; rarity: string; name: string };
  'rpg:gold': { amount: number; total: number };
  'rpg:equip': { slot: string; itemId: string | null };
  'rpg:weapon': { itemId: string | null; holstered: boolean; ranged: boolean };
  'rpg:stats': {};
  'rpg:inventory': {};

  // --- quests ------------------------------------------------------------------------------
  'quest:started': { id: string; title: string; kind: 'main' | 'side' | 'bounty' | 'happening' };
  'quest:progress': { id: string; objective: number; have: number; need: number; text: string };
  'quest:step': { id: string; step: number; title: string };
  'quest:completed': { id: string; title: string; kind: 'main' | 'side' | 'bounty' | 'happening' };
  'quest:failed': { id: string; title: string };
  'quest:tracker': {};
  /** Generic story flag set (quests, world scripts and cutscenes key off these). */
  'story:flag': { flag: string; value: number | boolean | string };
  /** A scripted moment the world/cinematics layer should play (e.g. 'sleeper_wakes', 'spire_ignite:spire_erg'). */
  'story:cue': { id: string; arg?: string };
  'story:music': { state: MusicState };
  /** Instant jump finished applying the actions of all skipped chapters. */
  'story:jump': {};

  // --- world -------------------------------------------------------------------------------
  'world:interact': { id: string; kind: string };
  'world:discover': { poi: string; name: string; kind: string; xp: number };
  'world:collect': { id: string; kind: string; have: number; total: number };
  'world:spire': { id: string; lit: boolean };
  'world:happening': { id: string; phase: 'start' | 'end' | 'fail'; name: string };
  'world:weather': { kind: 'clear' | 'wind' | 'storm' | 'lightning'; intensity: number };
  'world:timeOfDay': { mood: string };
  'npc:talk': { npc: string };
  'dialog:open': { npc: string; node: string };
  'dialog:close': { npc: string };
  'shop:open': { shop: string };
  'shop:close': { shop: string };

  // --- mounts ------------------------------------------------------------------------------
  'camel:step': { x:number; y:number; z:number; surface:SurfaceKind; foot:number; yaw:number; strength:number; skid:boolean };
  'mount:on': { kind: 'camel' | 'singer' | 'boss'; id: number };
  'mount:off': { kind: 'camel' | 'singer' | 'boss'; id: number; thrown?: boolean };
  'singer:breach': { x: number; y: number; z: number; size: number };
  'singer:hook': { phase: 'call' | 'hooked' | 'climb' | 'riding' | 'lost' };

  // --- boss --------------------------------------------------------------------------------
  'boss:phase': { phase: number; name: string };
  'boss:stomp': { x: number; y: number; z: number; power: number };
  'boss:core': { id: string; broken: boolean; remaining: number };
  'boss:defeated': {};
  /**
   * Cinematic camera cue (wake, phase changes, death): look from (x,y,z) at (tx,ty,tz) for `dur`
   * seconds, blending in/out over `blend`. `id` names the shot ('wake_wide', 'wake_rear', ...).
   */
  'boss:cine': {
    id: string; dur: number; x: number; y: number; z: number; tx: number; ty: number; tz: number;
    fov?: number; blend?: number;
  };
  /** Boss signal beam on/off and where it runs this frame (origin -> ground point), width w. */
  'boss:beam': { on: boolean; x: number; y: number; z: number; tx: number; ty: number; tz: number; w: number };

  // --- ui ----------------------------------------------------------------------------------
  // ---- effects requested by gameplay; drawn by render/vfx ----
  /**
   * One-shot effect. Kinds: 'sand_puff', 'sand_burst' (big), 'dust_ring', 'spark', 'blood',
   * 'chitin', 'glass_shards', 'stone_chips', 'slash' (arc; needs yaw), 'muzzle', 'tracer'
   * (needs tx,ty,tz), 'arrow_trail', 'heal', 'levelup', 'pickup', 'shock' (ground shockwave),
   * 'signal' (blue-white signal energy), 'ember', 'breach' (the Singer surfacing), 'explosion'.
   */
  'fx:spawn': {
    kind: string; x: number; y: number; z: number;
    /** Direction (unit) for directional effects. */
    dx?: number; dy?: number; dz?: number;
    /** Target point for beams / tracers. */
    tx?: number; ty?: number; tz?: number;
    /** Optional moving origin of a discharge. The grounded end stays fixed. */
    conductor?: Readonly<Vec3Like>;
    yaw?: number; scale?: number; color?: number;
  };
  /**
   * Ground warning for an incoming attack; fills over `dur` seconds then vanishes.
   * circle: r. cone: r + arc (radians, total) + yaw. line: r = length, w = width, + yaw.
   */
  'fx:telegraph': {
    shape: 'circle' | 'cone' | 'line'; x: number; z: number; r: number; dur: number;
    yaw?: number; arc?: number; w?: number; hostile?: boolean;
    pass?: { tx: number; tz: number; bend: number };
    wake?: number;
    sound?: { reverse: boolean; floor?: number };
  };
  'fx:cutInterrupted': { id: number };
  /** A projectile in flight (arrows, bolts, spines, glass shards). The renderer draws it until `fx:projectileEnd`. */
  'fx:projectile': { id: number; kind: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; gravity: number; hostile: boolean };
  'fx:projectileEnd': { id: number; x: number; y: number; z: number; hit: 'actor' | 'world' | 'none' };

  'ui:toast': { text: string; kind?: 'info' | 'warn' | 'loot' | 'quest' | 'xp'; icon?: string };
  'ui:banner': { title: string; sub?: string; kind?: 'area' | 'quest' | 'level' | 'boss' | 'discover' };
  'ui:prompt': { text: string | null; action?: string };
  'ui:open': { panel: 'inventory' | 'map' | 'quests' | 'shop' | 'dialog' | 'pause' | 'bounties' | 'character' | null };
  'ui:damageNumber': { x: number; y: number; z: number; amount: number; crit: boolean; kind: 'dealt' | 'taken' | 'heal' | 'xp' };
  /** Screen fade request (dungeon transitions): ease to `to` (1 = black, 0 = clear) over `dur` s. */
  'ui:fade': { to: number; dur: number };
}

type Handler<T> = (payload: T) => void;

export class Events {
  private map = new Map<string, Set<Handler<any>>>();

  on<K extends keyof GameEvents>(type: K, fn: Handler<GameEvents[K]>): () => void {
    let set = this.map.get(type);
    if (!set) this.map.set(type, (set = new Set()));
    set.add(fn);
    return () => set!.delete(fn);
  }

  once<K extends keyof GameEvents>(type: K, fn: Handler<GameEvents[K]>): () => void {
    const off = this.on(type, (p) => {
      off();
      fn(p);
    });
    return off;
  }

  emit<K extends keyof GameEvents>(type: K, payload: GameEvents[K]): void {
    const set = this.map.get(type);
    if (!set) return;
    for (const fn of [...set]) {
      try {
        fn(payload);
      } catch (err) {
        console.error(`[events] handler for ${type} threw`, err);
      }
    }
  }
}
