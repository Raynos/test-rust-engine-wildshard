/**
 * The ways across: every rope bridge, glow bridge, wind river, updraft, gust
 * vent, ferry and moving deck the zone builds, recorded as data by the
 * builders themselves (Zone.bridge / glow / river / updraft / vent / ventAt /
 * roadOut and the movers), plus the places they join and the route search the
 * quest waypoint uses. Headless: points and rules only, nothing is drawn.
 *
 *   const leg = zone.ways.route(here, zone.ways.targetPlaces(goal), { board: true })?.[0];
 *   leg && zone.ways.label(leg); // "Glow bridge to Anchorhold (needs your board)"
 *
 * Places are islands (their top), floors (ground the builders make that is
 * not an island: the Rootvault's galleries) and movers (Old Mossback, the
 * Cinder Gull). Two kinds of way are derived, not built: a board glide down
 * to a lower place, and riding the wind from the map to an attuned shrine.
 * The route search prefers anything built; those two are the fallbacks.
 */
import { Vector3 } from 'three';
import { PLACE_NAMES } from './names.ts';

export type WayKind =
  | 'rope' | 'glow' | 'river' | 'updraft' | 'vent' | 'ferry' | 'mover' | 'skiff' | 'road'
  /** Derived: a board glide down to a lower place. */
  | 'glide'
  /** Derived: fast travel from the map to an attuned wind shrine. */
  | 'shrine';

export type PlaceKind = 'island' | 'floor' | 'mover';

export interface WayEnd {
  /** Place this end is on: an island id, a floor or a mover; null = open sky / beyond the zone. */
  place: string | null;
  /** World point (live for an end on a mover). */
  readonly pos: Vector3;
}

export interface Way {
  readonly id: string;
  readonly kind: WayKind;
  readonly from: WayEnd;
  readonly to: WayEnd;
  /** On foot works, or only the hoverboard (the `board` unlock) will do. */
  readonly needs: 'foot' | 'board';
  /** Rivers, vents and updrafts only go one way. */
  readonly oneWay: boolean;
  /** What opens it, if the story gates it (an unlock id, or `quest:<id>`). */
  readonly gate: string | null;
  /** Rough line from `from` to `to` (a bot can follow it). */
  readonly path: readonly Vector3[];
  /** Noun for labels when the kind's own does not fit ("Blowhole"). */
  readonly noun: string | null;
  /** The whole label, when "<noun> to <place>" does not read. */
  readonly label: string | null;
  /** Typical speed along it (m/s), for the route cost. */
  readonly speed: number;
  /** How far either side of `path` counts as on it (a bridge's half-width, a wind's radius). */
  readonly width: number;
  /** Open right now (winds switched on, ships shown). */
  open(): boolean;
}

export const GLOW_APPROACH_DISTANCE = 6;

/** Width of the landing fan measured from the centre line. Wide enough
 * for a diagonal step on the bank, narrow between the physical posts. */
export function glowHalfWidth(along: number): number {
  const t = Math.min(1, Math.max(0, (-along - 1.55) / 3.2));
  return 1.42 + 1.23 * t * t * (3 - 2 * t);
}

/** The level run-in behind a glow bridge mouth. Sample terrain for its final elevation. */
export function glowBridgeApproach(way: Way, reversed = false, out = new Vector3()): Vector3 {
  const entry = reversed ? way.to.pos : way.from.pos;
  const next = way.path.at(reversed ? -2 : 1) ?? (reversed ? way.from.pos : way.to.pos);
  return out.copy(next).sub(entry).setY(0).normalize().multiplyScalar(-GLOW_APPROACH_DISTANCE).add(entry);
}

/** One step of a route: a way taken in a direction. */
export interface Leg {
  readonly way: Way;
  readonly kind: WayKind;
  /** Where the leg starts (the entry the waypoint points at). */
  readonly from: WayEnd;
  /** Where it comes out. */
  readonly to: WayEnd;
  /** Taken from `to` to `from` (a two-way way walked backwards). */
  readonly reversed: boolean;
  /** Estimated seconds. */
  readonly cost: number;
}

export interface Place {
  readonly id: string;
  readonly kind: PlaceKind;
  readonly name: string;
  /** A point on it (its centre on top; live for a mover). */
  readonly pos: Vector3;
}

export interface RouteOpts {
  /** The hoverboard is unlocked. */
  board: boolean;
  /** Attuned wind shrines (site ids), for riding the wind from the map; omit to leave fast travel out. */
  shrines?: readonly string[];
  /** In a fight: the wind will not carry you from the map. */
  inCombat?: boolean;
  /** The rider's current point on the starting place, for a choice of departures. */
  origin?: Vector3;
}

/** The slice of an island the ways need (the real Island satisfies it). */
export interface IslandLike {
  readonly def: { readonly id: string; readonly name?: string; readonly x: number; readonly y: number; readonly z: number; readonly r: number };
  topY(x: number, z: number): number | null;
}

export interface WaySpec {
  id: string;
  kind: WayKind;
  /** Place of each end; leave out to find it from the end's position once the zone is built. */
  from: { place?: string | null; pos: Vector3 };
  to: { place?: string | null; pos: Vector3 };
  needs?: 'foot' | 'board';
  oneWay?: boolean;
  gate?: string | null;
  path?: Vector3[];
  noun?: string;
  label?: string;
  speed?: number;
  /** Half-width of the span (default by kind). */
  width?: number;
  open?: () => boolean;
}

/** How far either side of its line a way of each kind reaches, unless the builder says. */
const WIDTH: Record<WayKind, number> = {
  rope: 1.6, glow: 2.2, river: 7, updraft: 7, vent: 2.5, ferry: 8, mover: 6, skiff: 4, road: 3, glide: 0, shrine: 0,
};

interface PlaceRt extends Place {
  readonly r: number;
  /** Floors: walkable half-height band; movers: their trigger site. */
  readonly halfHeight: number;
  readonly island: IslandLike | null;
  /** Movers: false while hidden (the Cinder Gull before the Stormwall thins). */
  present(): boolean;
  /** Movers: live points you set off from on a board (a ship's rail each side); none = its centre. */
  readonly off?: readonly Vector3[];
  /** Precise local deck test for moving objectives over a fixed floor. */
  readonly contains?: (p: Vector3) => boolean;
}

interface ShrineRec {
  site: string;
  place: string | null;
  pos: Vector3;
}

/** Per-kind label noun. */
const NOUN: Record<WayKind, string> = {
  rope: 'Rope bridge',
  glow: 'Glow bridge',
  river: 'Wind river',
  updraft: 'Updraft',
  vent: 'Gust vent',
  ferry: 'Ferry',
  mover: 'Ride',
  skiff: 'Windskiff',
  road: 'Road',
  glide: 'Glide down',
  shrine: 'Ride the wind',
};
/** Kinds that drop you through the sky without the board. */
const WARN_BOARD = new Set<WayKind>(['glow', 'glide']);
/** Seconds added to every leg (getting to it, lining up). */
const LEG_OVERHEAD = 8;
/** Board glides: at most this many metres out per metre down (the board does ~9 at speed), and only a real drop. */
export const GLIDE_RATIO = 4;
export const GLIDE_MIN_DROP = 6;
/** Derived ways cost extra so anything built wins when there is one. */
const GLIDE_PENALTY = 45;
const SHRINE_COST = 150;

const ALWAYS = () => true;

/** "The Windfall" reads "the Windfall" mid-sentence. */
function mid(name: string): string {
  return name.startsWith('The ') ? `the ${name.slice(4)}` : name;
}

function pathLength(path: readonly Vector3[]): number {
  let n = 0;
  for (let i = 1; i < path.length; i++) n += path[i].distanceTo(path[i - 1]);
  return n;
}

export class Ways {
  readonly ways: Way[] = [];
  private readonly places = new Map<string, PlaceRt>();
  private readonly islandPlaces: PlaceRt[] = [];
  private readonly floorPlaces: PlaceRt[] = [];
  private readonly landingFloors: PlaceRt[] = [];
  private readonly moverPlaces: PlaceRt[] = [];
  private readonly shrineRecs: ShrineRec[] = [];
  /** Ends whose place is found once everything is built. */
  private pending: { place: string | null; readonly pos: Vector3 }[] = [];

  constructor(islands: readonly IslandLike[]) {
    for (const isl of islands) {
      const d = isl.def;
      // its middle, or (an island with a shaft through it) the nearest ground east of the middle
      const pos = new Vector3(d.x, d.y, d.z);
      for (let s = 0; s < d.r; s += 1) {
        const t = isl.topY(d.x + s, d.z);
        if (t === null) continue;
        pos.set(d.x + s, t, d.z);
        break;
      }
      const p: PlaceRt = {
        id: d.id,
        kind: 'island',
        name: PLACE_NAMES[d.id]?.name ?? d.name ?? 'a nameless isle',
        pos,
        r: d.r,
        halfHeight: 0,
        island: isl,
        present: ALWAYS,
      };
      this.places.set(d.id, p);
      this.islandPlaces.push(p);
    }
  }

  // ───────────────────────── recording (the builders) ─────────────────────────

  /** Ground that is not an island: a flat round floor (`r` covers its walkable edge). */
  addFloor(id: string, name: string, center: Vector3, r: number, { airLanding = false } = {}): void {
    const p: PlaceRt = { id, kind: 'floor', name, pos: center.clone(), r, halfHeight: 3.5, island: null, present: ALWAYS };
    this.places.set(id, p);
    this.floorPlaces.push(p);
    if (airLanding) this.landingFloors.push(p);
  }

  /**
   * A moving place (a leviathan's back, a ship). `site` is its live trigger
   * (centre, radius, half-height): a point inside it is on board.
   */
  addMover(
    id: string,
    name: string,
    site: { pos: Vector3; radius: number; halfHeight: number },
    present: () => boolean = ALWAYS,
    off: readonly Vector3[] = [],
    contains?: (p: Vector3) => boolean,
  ): void {
    const p: PlaceRt = { id, kind: 'mover', name, pos: site.pos, r: site.radius, halfHeight: site.halfHeight, island: null, present, off, contains };
    this.places.set(id, p);
    this.moverPlaces.push(p);
  }

  /** A wind shrine you can ride the wind back to once attuned (`pos` = where you wake). */
  addShrine(site: string, pos: Vector3, place?: string | null): void {
    const rec: ShrineRec = { site, place: place === undefined ? null : place, pos };
    if (place === undefined) this.pending.push(rec);
    this.shrineRecs.push(rec);
  }

  add(s: WaySpec): Way {
    const from: WayEnd = { place: s.from.place ?? null, pos: s.from.pos };
    const to: WayEnd = { place: s.to.place ?? null, pos: s.to.pos };
    if (s.from.place === undefined) this.pending.push(from);
    if (s.to.place === undefined) this.pending.push(to);
    const path = s.path && s.path.length >= 2 ? s.path : [s.from.pos, s.to.pos];
    const w: Way = {
      id: s.id,
      kind: s.kind,
      from,
      to,
      needs: s.needs ?? 'foot',
      oneWay: s.oneWay ?? false,
      gate: s.gate ?? null,
      path,
      noun: s.noun ?? null,
      label: s.label ?? null,
      speed: s.speed ?? 6,
      width: s.width ?? WIDTH[s.kind],
      open: s.open ?? ALWAYS,
    };
    this.ways.push(w);
    return w;
  }

  remove(way: Way): void {
    const i = this.ways.indexOf(way);
    if (i === -1) return;
    this.ways.splice(i, 1);
    this.pending = this.pending.filter((end) => end !== way.from && end !== way.to);
  }

  /** Find the place of every end the builders left open (call once the zone is built; queries do it too). */
  resolve(): void {
    if (!this.pending.length) return;
    for (const e of this.pending) e.place = this.nearestPlace(e.pos, false);
    this.pending = [];
  }

  // ───────────────────────── places ─────────────────────────

  place(id: string): Place | undefined {
    return this.places.get(id);
  }

  get allPlaces(): readonly Place[] {
    return [...this.places.values()];
  }

  /** Display name of a place ("the Windfall" mid-sentence via `label`). */
  placeName(id: string | null): string {
    if (!id) return 'open sky';
    return this.places.get(id)?.name ?? PLACE_NAMES[id]?.name ?? id;
  }

  /**
   * The place someone at `p` stands on, strictly: the deck they ride
   * (`platform`), a floor, or an island's top under their feet. Null in the
   * air, on a bridge, in a wind.
   */
  placeOf(p: Vector3, platform?: string | null): string | null {
    if (platform) {
      const m = this.places.get(platform);
      if (m && m.kind === 'mover') return m.id;
    }
    for (const f of this.floorPlaces) {
      if (Math.hypot(p.x - f.pos.x, p.z - f.pos.z) <= f.r && p.y >= f.pos.y - 1.5 && p.y <= f.pos.y + f.halfHeight) return f.id;
    }
    let best: string | null = null;
    let bd = Infinity;
    for (const i of this.islandPlaces) {
      const d = i.island!.def;
      if (Math.abs(p.x - d.x) > d.r * 1.7 || Math.abs(p.z - d.z) > d.r * 1.7) continue;
      const t = i.island!.topY(p.x, p.z);
      // up to 5 m over the ground: she may stand on a shrine's plinth, a step or a low roof on it
      if (t === null || p.y < t - 2.5 || p.y > t + 5) continue;
      const dy = Math.abs(p.y - t);
      if (dy < bd) {
        bd = dy;
        best = i.id;
      }
    }
    return best;
  }

  /**
   * Like `placeOf`, but forgiving: a point on a pier, on a structure or a
   * little off an island's edge belongs to the island it stands by. With
   * `movers`, a point on a moving deck belongs to it, and a point in the air
   * within 30 m of a way's end belongs to the place that end joins.
   */
  nearestPlace(p: Vector3, movers: boolean): string | null {
    if (movers) {
      const deck = this.moverPlaces.find((m) => m.present() && m.contains?.(p));
      if (deck) return deck.id;
    }
    const strict = this.placeOf(p);
    if (strict) return strict;
    if (movers) {
      for (const m of this.moverPlaces) {
        if (!m.present() || m.contains) continue;
        if (Math.hypot(p.x - m.pos.x, p.z - m.pos.z) <= m.r && Math.abs(p.y - m.pos.y) <= m.halfHeight) return m.id;
      }
      // a point in the air by a way's end (the top of an updraft, a river's mouth) is where that end joins
      let near: string | null = null;
      let nd = 30;
      for (const w of this.ways) {
        for (const e of [w.to, w.from]) {
          const d = e.pos.distanceTo(p);
          if (e.place && d < nd) {
            nd = d;
            near = e.place;
          }
        }
      }
      if (near) return near;
    }
    let best: string | null = null;
    let bd = Infinity;
    for (const f of this.floorPlaces) {
      const d = Math.hypot(p.x - f.pos.x, p.z - f.pos.z) - f.r;
      if (d < 12 && p.y > f.pos.y - 4 && p.y < f.pos.y + 12 && d < bd) {
        bd = d;
        best = f.id;
      }
    }
    // march toward each nearby island's centre until there is ground near this height
    const _q = new Vector3();
    for (const i of this.islandPlaces) {
      const d = i.island!.def;
      const h = Math.hypot(p.x - d.x, p.z - d.z);
      if (h > d.r * 1.7 + 22) continue;
      for (let s = 0; s <= 22 && s < bd; s += 1.5) {
        const k = h > 1e-3 ? Math.min(s, h) / h : 0;
        _q.set(p.x + (d.x - p.x) * k, p.y, p.z + (d.z - p.z) * k);
        const t = i.island!.topY(_q.x, _q.z);
        if (t !== null && Math.abs(p.y - t) <= 12) {
          bd = s;
          best = i.id;
          break;
        }
      }
    }
    return best;
  }

  /**
   * The places a goal at `p` can be done from (see `nearestPlace`). Empty when
   * nothing fits: the waypoint then points straight at it.
   */
  targetPlaces(p: Vector3): string[] {
    this.resolve();
    const here = this.nearestPlace(p, true);
    return here ? [here] : [];
  }

  // ───────────────────────── routes ─────────────────────────

  /** Every way leaving `from` right now (built ones, then the derived glide and shrine ways). */
  legsFrom(from: string, o: RouteOpts): Leg[] {
    this.resolve();
    const out: Leg[] = [];
    for (const w of this.ways) {
      if (!w.from.place || !w.to.place || w.from.place === w.to.place) continue;
      if (w.needs === 'board' && !o.board) continue;
      const fwd = w.from.place === from;
      const back = !w.oneWay && w.to.place === from;
      if (!fwd && !back) continue;
      if (!w.open()) continue;
      const base = LEG_OVERHEAD + pathLength(w.path) / Math.max(1, w.speed);
      if (fwd) out.push({ way: w, kind: w.kind, from: w.from, to: w.to, reversed: false, cost: base });
      if (back) out.push({ way: w, kind: w.kind, from: w.to, to: w.from, reversed: true, cost: base });
    }
    const src = this.places.get(from);
    if (src && o.board) {
      for (const dst of [...this.islandPlaces, ...this.moverPlaces]) {
        if (dst.id === from || !dst.present()) continue;
        const drop = src.pos.y - dst.pos.y;
        if (drop < GLIDE_MIN_DROP) continue;
        const gap = Math.max(0, Math.hypot(src.pos.x - dst.pos.x, src.pos.z - dst.pos.z) - (src.r + dst.r) * 0.8);
        if (gap > drop * GLIDE_RATIO + 20) continue;
        out.push(this.derived('glide', src, dst, GLIDE_PENALTY + (gap + drop) / 14));
      }
    }
    if (src && o.shrines && !o.inCombat) {
      for (const s of this.shrineRecs) {
        if (!s.place || s.place === from || !o.shrines.includes(s.site)) continue;
        const dst = this.places.get(s.place);
        if (dst && dst.present()) out.push(this.derived('shrine', src, dst, SHRINE_COST, s.pos));
      }
    }
    return out;
  }

  private readonly derivedCache = new Map<string, Way>();
  private derived(kind: 'glide' | 'shrine', src: PlaceRt, dst: PlaceRt, cost: number, at?: Vector3): Leg {
    const key = `${kind}:${src.id}>${dst.id}`;
    let w = this.derivedCache.get(key);
    if (!w) {
      // a glide sets off from the source's edge toward the landing; a shrine ride lands at the shrine
      const land = at ?? dst.pos;
      w = {
        id: key,
        kind,
        // (a shrine ride starts from the map: its entry is the shrine it lands at)
        from: kind === 'shrine' ? { place: src.id, pos: land } : this.glideEntry(src, land),
        to: { place: dst.id, pos: land },
        needs: kind === 'glide' ? 'board' : 'foot',
        oneWay: true,
        gate: null,
        path: [src.pos, land],
        noun: null,
        label: null,
        speed: 14,
        width: 0,
        open: ALWAYS,
      };
      this.derivedCache.set(key, w);
    }
    // a mover turns as it goes: the glide sets off from whichever of its leaving points faces the landing now
    if (kind === 'glide' && src.off?.length) (w.from as { pos: Vector3 }).pos = this.edgeToward(src, w.to.pos);
    return { way: w, kind, from: w.from, to: w.to, reversed: false, cost };
  }

  private glideEntry(src: PlaceRt, land: Vector3): WayEnd {
    if (!src.island) return { place: src.id, pos: this.edgeToward(src, land) };
    // Airborne searches can rank many glides without reading their entries.
    // Keep the landing's original bearing even when the destination moves.
    const destination = land.clone();
    const measure = () => this.edgeToward(src, destination);
    let edge: Vector3 | undefined;
    return { place: src.id, get pos() { return edge ??= measure(); } };
  }

  /** A point on a place's walkable edge facing `toward` (a mover: its nearest leaving point, else its centre). */
  private edgeToward(p: PlaceRt, toward: Vector3): Vector3 {
    const isl = p.island;
    if (!isl) {
      let best = p.pos;
      let bd = Infinity;
      for (const o of p.off ?? []) {
        const d = Math.hypot(o.x - toward.x, o.z - toward.z);
        if (d < bd) {
          bd = d;
          best = o;
        }
      }
      return best;
    }
    const d = isl.def;
    const dx = toward.x - d.x;
    const dz = toward.z - d.z;
    const l = Math.hypot(dx, dz) || 1;
    let best = 0;
    let y = p.pos.y;
    for (let s = 0; s < d.r * 2; s += 0.5) {
      const t = isl.topY(d.x + (dx / l) * s, d.z + (dz / l) * s);
      // (the outermost ground, not the first gap: Anchorhold has a hole through its middle)
      if (t === null) continue;
      best = s;
      y = t;
    }
    best *= 0.92;
    const x = d.x + (dx / l) * best;
    const z = d.z + (dz / l) * best;
    return new Vector3(x, isl.topY(x, z) ?? y, z);
  }

  /**
   * Cheapest open route from place `from` to any of `to` (legs in order), [] if
   * already there, null if nothing open joins them.
   */
  route(from: string, to: readonly string[], o: RouteOpts): Leg[] | null {
    if (to.includes(from)) return [];
    return this.search(new Map([[from, 0]]), to, o, from)?.legs ?? null;
  }

  /** An authored lift to a higher landmark on the same island. */
  localLift(place: string, origin: Vector3, target: Vector3): Leg | null {
    if (target.y - origin.y < 5) return null;
    const way = this.ways.find((w) => w.kind === 'updraft' && w.from.place === place && w.to.place === place && w.open()
      && target.y > w.from.pos.y + 4 && target.y < w.to.pos.y - 3
      && Math.hypot(target.x - w.to.pos.x, target.z - w.to.pos.z) < 16);
    return way ? { way, kind: 'updraft', from: way.from, to: way.to, reversed: false, cost: pathLength(way.path) / way.speed } : null;
  }

  /**
   * On a board in the air at `p`: the place to come down on (any the board can still reach, by the
   * glide rule taken from a point) and the legs on from it to any of `to` ([] when it is one of
   * them). Null if nothing in reach joins them.
   */
  routeFromAir(p: Vector3, to: readonly string[], o: RouteOpts): { land: Place; legs: Leg[] } | null {
    this.resolve();
    const seeds = new Map<string, number>();
    for (const dst of [...this.islandPlaces, ...this.moverPlaces, ...this.landingFloors]) {
      if (!dst.present()) continue;
      const drop = p.y - dst.pos.y;
      if (drop < (dst.kind === 'floor' ? 0 : -3)) continue;
      const gap = Math.max(0, Math.hypot(p.x - dst.pos.x, p.z - dst.pos.z) - dst.r * 0.8);
      if (gap > Math.max(0, drop) * GLIDE_RATIO) continue;
      seeds.set(dst.id, (gap + Math.max(0, drop)) / 14);
    }
    const r = seeds.size ? this.search(seeds, to, o) : null;
    return r && { land: this.places.get(r.from)!, legs: r.legs };
  }

  /** What the marker reads over a place to come down on from the air. */
  landLabel(place: Place): string {
    return `${NOUN.glide} to ${mid(place.name)}`;
  }

  /** Cheapest open route from any of `seeds` (place, head start in seconds) to any of `to`, and the seed it leaves. */
  private search(seeds: Map<string, number>, to: readonly string[], o: RouteOpts, origin?: string): { from: string; legs: Leg[] } | null {
    const dist = new Map(seeds);
    const via = new Map<string, Leg>();
    const done = new Set<string>();
    for (;;) {
      let u: string | null = null;
      let ud = Infinity;
      for (const [k, d] of dist) {
        if (!done.has(k) && d < ud) {
          ud = d;
          u = k;
        }
      }
      if (u === null) return null;
      if (to.includes(u)) {
        const legs: Leg[] = [];
        let at = u;
        for (let l = via.get(at); l; l = via.get(at)) {
          legs.unshift(l);
          at = l.from.place!;
        }
        return { from: at, legs };
      }
      done.add(u);
      for (const l of this.legsFrom(u, o)) {
        const v = l.to.place!;
        if (done.has(v)) continue;
        const approach = u === origin && o.origin && l.kind !== 'shrine'
          ? Math.hypot(l.from.pos.x - o.origin.x, l.from.pos.z - o.origin.z) / (o.board ? 9 : 6)
          : 0;
        const nd = ud + l.cost + approach;
        if (nd < (dist.get(v) ?? Infinity)) {
          dist.set(v, nd);
          via.set(v, l);
        }
      }
    }
  }

  /**
   * She is out on `leg`'s way, not merely beside it: on a bridge's planks
   * between its ends, inside a wind, thrown by a vent (`s.launched`), or on
   * the board for a glide. Standing on a rim near the entry is not on it.
   */
  onSpan(leg: Leg, p: Vector3, s: { mode?: string; launched?: boolean } = {}): boolean {
    const w = leg.way;
    if (w.kind === 'shrine' || w.kind === 'road' || w.kind === 'mover') return false;
    if (w.kind === 'glide') return s.mode === 'board' || s.mode === 'dive';
    if (w.kind === 'vent' && s.launched !== undefined) return s.launched;
    const bridge = w.kind === 'rope' || w.kind === 'glow';
    const pts = w.path;
    let best = Infinity;
    let past = false;
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      // a bridge is judged across the ground (its line sags); a wind in the round
      const len2 = bridge ? dx * dx + dz * dz : dx * dx + dy * dy + dz * dz;
      const raw = len2 > 1e-6 ? ((p.x - a.x) * dx + (bridge ? 0 : (p.y - a.y) * dy) + (p.z - a.z) * dz) / len2 : 0;
      const t = Math.max(0, Math.min(1, raw));
      const cx = a.x + dx * t - p.x;
      const cy = a.y + dy * t - p.y;
      const cz = a.z + dz * t - p.z;
      const d = bridge ? Math.hypot(cx, cz) : Math.hypot(cx, cy, cz);
      if (bridge && (cy > 4 || cy < -3)) continue;
      if (d < best) {
        best = d;
        // beyond the first or last end by more than a step: off it, not on it
        const len = Math.sqrt(len2);
        past = (i === 0 && raw * len < -1) || (i + 2 === pts.length && (raw - 1) * len > 1);
      }
    }
    return best <= w.width && !past;
  }

  /** "Rope bridge to Kitewick", "Wind river to the Windfall", "Glow bridge to Anchorhold (needs your board)". */
  label(l: Leg): string {
    const where = mid(this.placeName(l.to.place));
    if (l.kind === 'shrine') return `Ride the wind to ${where} (from the map)`;
    // The island and the moving town share a place name. Name the
    // actual stairs and destination on both the HUD and the map.
    if (l.way.id === 'kitewick:gangway' || l.way.id === 'kitewick:gangway_west') {
      const side = l.way.id === 'kitewick:gangway' ? 'east' : 'west';
      return l.to.place === 'kitewick_deck'
        ? `Climb the ${side} stairs to the market`
        : `Descend the ${side} stairs to the wharf`;
    }
    if (l.way.label && !l.reversed) return l.way.label;
    const noun = l.way.noun ?? NOUN[l.kind];
    return `${noun} to ${where}${WARN_BOARD.has(l.kind) ? ' (needs your board)' : ''}`;
  }

  /** The line of a leg in the direction it is taken. */
  pathOf(l: Leg): Vector3[] {
    const p = [...l.way.path];
    return l.reversed ? p.reverse() : p;
  }
}
