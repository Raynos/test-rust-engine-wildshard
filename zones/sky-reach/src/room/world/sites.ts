/**
 * Sites: the registry between the built world and the game logic.
 *
 * The world/view layer registers named points, trigger zones, things you can
 * interact with and collectibles as it builds them; the director reads them.
 * Anything may be attached to a moving object (a ship, the leviathan): its
 * `pos` is then refreshed every frame by `Sites.update()`.
 */
import { Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Platform } from '../../cuts/types.ts';

export interface Site {
  id: string;
  /** World position (live: updated each frame for moving sites). */
  pos: Vector3;
  /** Facing for spawns/respawns (yaw: forward = sin, cos). */
  yaw: number;
  /** Trigger radius; 0 = a plain point, never emits `locationReached`. */
  radius: number;
  /** Vertical half-extent of the trigger (defaults to radius). */
  halfHeight: number;
  /** The moving thing this site rides on, if any. */
  platform: Platform | null;
  anchor: Object3D | null;
  local: Vector3 | null;
}

export type InteractKind = 'npc' | 'object' | 'shrine' | 'chest' | 'vehicle' | 'board' | 'bell' | 'door';

export interface Interactable {
  /** NPC id for kind 'npc'; otherwise the id sent with `interacted`. */
  id: string;
  kind: InteractKind;
  pos: Vector3;
  radius: number;
  /** Shown on the prompt: "Talk", "Ring the bell", "Light the shrine"… */
  verb: string;
  /** Display name: "Marshal Oda", "Belfry Bell". */
  name: string;
  enabled: boolean;
  /** Height of the prompt/marker above `pos`. */
  markerY: number;
  anchor: Object3D | null;
  local: Vector3 | null;
  /** View hook: called when used (ring animation, chest lid…). */
  onUse: (() => void) | null;
  /** Optional gate evaluated by the director before offering the prompt. */
  canUse: (() => boolean) | null;
}

export type CollectKind = 'chime' | 'vista' | 'cache';

export interface Collectible {
  id: string;
  kind: CollectKind;
  pos: Vector3;
  /** Pick-up radius. */
  radius: number;
  found: boolean;
  anchor: Object3D | null;
  local: Vector3 | null;
  /** View hook: hide the mesh / play the flourish. */
  onFound: (() => void) | null;
}

const _v = new Vector3();

export class Sites {
  readonly sites = new Map<string, Site>();
  readonly interactables: Interactable[] = [];
  readonly collectibles: Collectible[] = [];
  private moving: { pos: Vector3; anchor: Object3D; local: Vector3 }[] = [];

  /** Register (or move) a named point / trigger zone. */
  set(id: string, pos: Vector3, opts: { radius?: number; halfHeight?: number; yaw?: number; anchor?: Object3D; platform?: Platform } = {}): Site {
    let s = this.sites.get(id);
    if (!s) {
      s = { id, pos: new Vector3(), yaw: 0, radius: 0, halfHeight: 0, platform: null, anchor: null, local: null };
      this.sites.set(id, s);
    }
    s.radius = opts.radius ?? s.radius;
    s.halfHeight = opts.halfHeight ?? (s.radius || 0);
    s.yaw = opts.yaw ?? s.yaw;
    s.platform = opts.platform ?? null;
    if (opts.anchor) {
      // `pos` is given in the anchor's local space
      s.anchor = opts.anchor;
      s.local = pos.clone();
      opts.anchor.updateWorldMatrix(true, false);
      s.pos.copy(pos).applyMatrix4(opts.anchor.matrixWorld);
      this.moving.push({ pos: s.pos, anchor: opts.anchor, local: s.local });
    } else {
      s.pos.copy(pos);
    }
    return s;
  }

  get(id: string): Site | undefined {
    return this.sites.get(id);
  }
  /** World position of a site, or null. */
  pos(id: string): Vector3 | null {
    return this.sites.get(id)?.pos ?? null;
  }

  addInteractable(i: Partial<Interactable> & { id: string; kind: InteractKind; pos: Vector3; name: string }): Interactable {
    const it: Interactable = {
      radius: 2.6,
      verb: i.kind === 'npc' ? 'Talk' : 'Use',
      enabled: true,
      markerY: i.kind === 'npc' ? 2.2 : 1.4,
      anchor: null,
      local: null,
      onUse: null,
      canUse: null,
      ...i,
      pos: i.pos.clone(),
    };
    if (it.anchor) {
      it.local = i.pos.clone();
      it.anchor.updateWorldMatrix(true, false);
      it.pos.copy(it.local).applyMatrix4(it.anchor.matrixWorld);
      this.moving.push({ pos: it.pos, anchor: it.anchor, local: it.local });
    }
    this.interactables.push(it);
    return it;
  }

  interactable(id: string): Interactable | undefined {
    return this.interactables.find((i) => i.id === id);
  }

  addCollectible(c: { id: string; kind: CollectKind; pos: Vector3; radius?: number; anchor?: Object3D; onFound?: () => void }): Collectible {
    const it: Collectible = { id: c.id, kind: c.kind, pos: c.pos.clone(), radius: c.radius ?? (c.kind === 'vista' ? 4 : 1.8), found: false, anchor: c.anchor ?? null, local: null, onFound: c.onFound ?? null };
    if (it.anchor) {
      it.local = c.pos.clone();
      it.anchor.updateWorldMatrix(true, false);
      it.pos.copy(it.local).applyMatrix4(it.anchor.matrixWorld);
      this.moving.push({ pos: it.pos, anchor: it.anchor, local: it.local });
    }
    this.collectibles.push(it);
    return it;
  }

  /** Refresh everything that rides on a moving object. Call once per frame after platforms move. */
  update(): void {
    for (const m of this.moving) {
      _v.copy(m.local).applyMatrix4(m.anchor.matrixWorld);
      m.pos.copy(_v);
    }
  }
}
