// G.interact: the registry of things the player can use with the `interact` action (F / X /
// touch prompt). Each frame the best one in reach (distance + facing) is picked, `ui:prompt` is
// emitted when it changes, and on the interact press it runs and emits `world:interact`.
//
// Anyone may add objects (props agents, the dungeon, the boss): `add` is an upsert by id, so a
// later add of the same id updates position/prompt/handlers in place.

import { PULPIT_HOIST } from '../world/pulpitHoist.ts';
import { onSinkScreen } from '../world/sinkMouth.ts';
import { G } from '../core/g.ts';
import { raycastWorld } from '../core/physics.ts';

export interface InteractDef {
  id: string;
  /** Free-form kind, sent on `world:interact` (rest / campfire / bed set the respawn point). */
  kind: string;
  x: number;
  /** Height of the object. Omitted = terrain height at (x, z). */
  y?: number;
  z: number;
  /** Reach, metres (horizontal). */
  radius: number;
  prompt: string;
  /** Evaluated only while the player is in reach. */
  enabled?(): boolean;
  /** Put an open required conversation first among usable options. */
  requiredTalk?(): boolean;
  /** Return false to cancel (no `world:interact` is emitted). */
  onUse?(): void | boolean;
  /** Emit `world:interact` on use (default true). */
  emit?: boolean;
  /** Remove after one use. */
  once?: boolean;
  /** Free tag for the owner (e.g. 'npc', 'quest', 'rest'). */
  group?: string;
}

export interface Interactable extends InteractDef {
  /** Resolved ground height (y or terrain). */
  gy: number;
  removed: boolean;
}

/** Vertical tolerance between the player's feet and the object. */
const DY = 2.6;

export class Interactables {
  readonly list: Interactable[] = [];
  private byId = new Map<string, Interactable>();
  /** Best candidate this frame (in reach, enabled, faced). */
  nearest: Interactable | null = null;
  private prompted: Interactable | null = null;
  private promptText: string | null = null;
  /** Set by the owner each frame: when false nothing is picked (dialog open, mounted, dead...). */
  active = true;
  onlyMemory = false;

  add(def: InteractDef): Interactable {
    const cur = this.byId.get(def.id);
    if (cur) {
      Object.assign(cur, def);
      cur.removed = false;
      cur.gy = this.groundY(def);
      if (!this.list.includes(cur)) this.list.push(cur);
      return cur;
    }
    const e: Interactable = { ...def, gy: this.groundY(def), removed: false };
    this.byId.set(def.id, e);
    this.list.push(e);
    return e;
  }

  remove(id: string): boolean {
    const e = this.byId.get(id);
    if (!e) return false;
    e.removed = true;
    this.byId.delete(id);
    const i = this.list.indexOf(e);
    if (i >= 0) this.list.splice(i, 1);
    if (this.nearest === e) this.nearest = null;
    return true;
  }

  get(id: string): Interactable | undefined {
    return this.byId.get(id);
  }

  has(id: string): boolean {
    return this.byId.has(id);
  }

  private groundY(def: InteractDef): number {
    if (def.y !== undefined) return def.y;
    const t = G.terrain;
    return t && typeof t.heightAt === 'function' ? t.heightAt(def.x, def.z) : 0;
  }

  /** Is `e` usable by a player standing at p facing yaw? Returns a score (lower = better) or -1. */
  score(e: Interactable, px: number, py: number, pz: number, fx: number, fz: number): number {
    if (e.removed || (this.onlyMemory && e.group !== 'memory' && e.id !== 'sleeper_crown')) return -1;
    const dx = e.x - px, dz = e.z - pz;
    const d2 = dx * dx + dz * dz;
    const r = e.radius;
    if (d2 > r * r) return -1;
    if (Math.abs(py - e.gy) > Math.max(DY, r * 0.75)) return -1;
    const d = Math.sqrt(d2);
    let cos = 1;
    // Over the screen the latch is underfoot even if we turned as we
    // braked. Keep the usual facing test outside and between the gates.
    const hatch=(e.kind==='dungeon_enter'||e.kind==='dungeon_resume') && onSinkScreen(px,pz);
    // The carriage is also underfoot when a sprint ends facing over the rim.
    // Let a courier working at the axle keep facing an incoming charge.
    const rescue = e.group === 'happening' && (e.kind === 'cut' || e.kind === 'repair');
    if (d > 0.05 && !hatch && !rescue && e.id !== PULPIT_HOIST.useId) cos = (dx * fx + dz * fz) / d;
    // A nearby required speaker can turn to greet you on a narrow approach.
    const required = e.requiredTalk?.() === true;
    if (d > (required ? 1.95 : 1.1) && cos < -0.15) return -1;
    if (e.enabled && !safeBool(e.enabled)) return -1;
    if (e.kind === 'npc' && G.physics && d > 0.25) {
      // A conversation can cross a counter, but the eye line must reach the speaker.
      const dy = e.gy - py;
      const sight = Math.hypot(d, dy);
      if (raycastWorld(px, py + 1.52, pz, dx / sight, dy / sight, dz / sight, sight - 0.17).hit) return -1;
    }
    if (required) return d / r * 0.1;
    if (rescue) return 0.1 + d / r * 0.09;
    return 0.2 + Math.max(0, d / r + (1 - cos) * 0.45 - (e.kind === 'npc' ? 0.18 : 0));
  }

  /** Pick the best interactable around the player. No allocations. */
  pick(): Interactable | null {
    const m = G.motor;
    if (!this.active || !m || !m.pos) {
      this.nearest = null;
      return null;
    }
    const px = m.pos.x, py = m.pos.y, pz = m.pos.z;
    const yaw = m.yaw ?? 0;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let best: Interactable | null = null;
    let bestS = Infinity;
    const list = this.list;
    for (let i = 0; i < list.length; i++) {
      const e = list[i];
      // Cheap reject before the full score.
      const dx = e.x - px, dz = e.z - pz;
      if (dx > e.radius || dx < -e.radius || dz > e.radius || dz < -e.radius) continue;
      const s = this.score(e, px, py, pz, fx, fz);
      if (s >= 0 && s < bestS) {
        bestS = s;
        best = e;
      }
    }
    this.nearest = best;
    return best;
  }

  /** Emit `ui:prompt` when the shown prompt changes. `extra` = a fallback prompt (hold actions). */
  alternatives(): { id: string; prompt: string }[] {
    const m = G.motor;
    if (!this.active || !m?.pos) return [];
    const fx = -Math.sin(m.yaw ?? 0), fz = -Math.cos(m.yaw ?? 0);
    return this.list.flatMap((e) => {
      const score = this.score(e, m.pos.x, m.pos.y, m.pos.z, fx, fz);
      return score < 0 ? [] : [{ id: e.id, prompt: e.prompt, score }];
    }).sort((a, b) => a.score - b.score).map(({ id, prompt }) => ({ id, prompt }));
  }

  /** A menu may have been open while its NPC walked away. Recheck before a chosen use. */
  useNearby(id: string): boolean {
    return this.alternatives().some((item) => item.id === id) && this.use(id);
  }

  /** Emit `ui:prompt` when the shown prompt changes. `extra` = a fallback prompt (hold actions). */
  syncPrompt(extra: string | null = null): void {
    const e = this.nearest;
    const text = e ? e.prompt : extra;
    if (e === this.prompted && text === this.promptText) return;
    const had = this.promptText !== null;
    this.prompted = e;
    this.promptText = text;
    if (text) G.events?.emit('ui:prompt', { text, action: 'interact' });
    else if (had) G.events?.emit('ui:prompt', { text: null });
  }

  /** Use an interactable now (input or scripts). Returns true when it ran. */
  use(idOrEntry: string | Interactable): boolean {
    const e = typeof idOrEntry === 'string' ? this.byId.get(idOrEntry) : idOrEntry;
    if (!e || e.removed) return false;
    let ok: void | boolean = true;
    try {
      ok = e.onUse ? e.onUse() : true;
    } catch (err) {
      console.error(`[worldlogic] interact ${e.id} failed`, err);
      ok = false;
    }
    if (ok === false) return false;
    if (e.emit !== false) G.events?.emit('world:interact', { id: e.id, kind: e.kind });
    if (e.once) this.remove(e.id);
    return true;
  }

  /** Clear any prompt we put up (dialog opened, mounted...). */
  clearPrompt(): void {
    this.nearest = null;
    this.syncPrompt(null);
  }
}

function safeBool(fn: () => boolean): boolean {
  try {
    return !!fn();
  } catch {
    return false;
  }
}
