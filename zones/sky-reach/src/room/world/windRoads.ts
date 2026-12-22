import { CatmullRomCurve3, Vector3 } from 'three';
import { bus } from '../../cuts/events.ts';
import { KITE_RUN_ARRIVAL } from '../game/data/journey.ts';
import { clamp } from '../util/noise.ts';
import type { River } from './flow.ts';
import { MillstoneJob } from './millstoneJob.ts';
import { isMillstoneRoad, KITEWICK_LANDING, KITEWICK_START, MILLSTONE_FREIGHTWAY, MILLSTONE_FREIGHTWAY_RETURN, MILLSTONE_LANDING, MILLSTONE_OUTBOUND, MILLSTONE_PATHS, MILLSTONE_RETURN, MILLSTONE_START } from './millstoneRoutes.ts';
import type { Way } from './ways.ts';
import type { Zone } from './zone.ts';

export type RoadMode = 'branch' | 'trace';
export type RoadCargo = 'post' | 'freight';
export type RoadLoss = 'slack' | 'landing' | 'clearance' | 'timeout' | 'cancelled';

interface RoadLane {
  readonly id: string;
  readonly cargo: RoadCargo;
  readonly width: number;
  readonly points: readonly Vector3[];
  readonly curve: CatmullRomCurve3;
  readonly line: readonly Vector3[];
  readonly radius: number;
}

export interface RoadDefinition {
  readonly id: string;
  readonly name: string;
  readonly pennant: string;
  readonly from: string;
  readonly to: string;
  readonly start: Vector3;
  readonly end: Vector3;
  readonly lanes: readonly RoadLane[];
}

export interface WindRoad {
  readonly id: string;
  readonly mode: RoadMode;
  readonly lane: string;
  readonly cargo: RoadCargo;
  readonly curve: CatmullRomCurve3;
  readonly points: readonly Vector3[];
  readonly width: number;
  readonly length: number;
}

interface CompletedRoad extends WindRoad {
  river: River;
  way: Way;
  riders: number;
}

export interface RoadDraft {
  readonly definition: RoadDefinition;
  readonly mode: RoadMode;
  readonly points: readonly Vector3[];
  readonly started: boolean;
  readonly progress: number;
  readonly slack: number;
}

interface Draft extends RoadDraft {
  points: Vector3[];
  started: boolean;
  progress: number;
  slack: number;
  elapsed: number;
  previous: Vector3;
  flows: River[];
  seen: Map<RoadLane, { middle: boolean; furthest: number }>;
}

export interface RoadRide {
  readonly serial: number;
  readonly road: WindRoad;
  readonly kind: RoadCargo;
  readonly pos: Vector3;
  readonly direction: Vector3;
  progress: number;
  arrived: boolean;
}

interface Ride extends RoadRide {
  road: CompletedRoad;
  elapsed: number;
  duration: number;
}

export interface SavedWindRoad {
  id: string;
  mode: RoadMode;
  lane: string;
  points: [number, number, number][];
}



const START_RADIUS = 5;
const END_RADIUS = 5.5;
const POINT_GAP = 1.6;
const _point = new Vector3();
const _next = new Vector3();
const _dir = new Vector3();
const _offset = new Vector3();

function nearest(p: Vector3, line: readonly Vector3[], center?: Vector3): { distance: number; along: number } {
  let distance = Infinity;
  let along = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    _dir.subVectors(line[i + 1], a);
    const t = clamp(_offset.subVectors(p, a).dot(_dir) / Math.max(1e-7, _dir.lengthSq()), 0, 1);
    const d = _point.copy(a).addScaledVector(_dir, t).distanceToSquared(p);
    if (d < distance) {
      distance = d;
      along = (i + t) / (line.length - 1);
      center?.copy(_point);
    }
  }
  return { distance: Math.sqrt(distance), along };
}

function makeLane(id: string, cargo: RoadCargo, points: readonly Vector3[], width: number, radius: number): RoadLane {
  const curve = new CatmullRomCurve3([...points]);
  return { id, cargo, points, width, radius, curve, line: curve.getSpacedPoints(Math.ceil(curve.getLength() / 2.4)) };
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

export class WindRoads {
  readonly definitions = new Map<string, RoadDefinition>();
  readonly millstone: MillstoneJob;
  private complete = new Map<string, CompletedRoad>();
  private freightways = new Map<string, CompletedRoad>();
  private inFlight: Ride[] = [];
  private draft: Draft | null = null;
  private serial = 0;
  private practiceLanding = 0;
  private retell = new Map<string, number>();
  private mode: RoadMode = 'trace';

  get active(): RoadDraft | null { return this.draft; }
  get rides(): readonly RoadRide[] { return this.inFlight; }
  get roads(): Iterable<WindRoad> {
    return new Set([
      ...this.complete.values(), ...this.freightways.values(),
      ...this.inFlight.filter((ride) => !ride.arrived).map((ride) => ride.road),
    ]);
  }

  private zone: Zone;
  constructor(zone: Zone) { this.zone = zone; this.millstone = new MillstoneJob(zone, this); }

  build(): void {
    const kiteRun = this.zone.h.flows.river('kite_run');
    if (kiteRun) {
      const pts = kiteRun.curve.points.map((p) => p.clone());
      // The woven line takes a carrier over the pennant's mooring hardware.
      pts[1].y += 2.1;
      const start = pts[0], end = pts[pts.length - 1];
      this.add({
        id: 'practice', name: 'The Kite Run', pennant: 'kite_run_pennant', from: 'kitewick', to: 'windfall', start, end,
        lanes: [makeLane('skyward', 'post', pts, 1.6, 7.8)],
      });
      this.zone.site(KITE_RUN_ARRIVAL, end, 0);
    }

    this.add({
      id: MILLSTONE_OUTBOUND, name: 'Millstone’s sail', pennant: 'millstone_pennant', from: 'millstone', to: 'kitewick',
      start: MILLSTONE_START, end: KITEWICK_LANDING,
      lanes: [
        makeLane('freight', 'freight', MILLSTONE_PATHS.outbound.freight, 2.2, 7.5),
        makeLane('post', 'post', MILLSTONE_PATHS.outbound.post, 1.15, 6.6),
      ],
    });
    this.add({
      id: MILLSTONE_RETURN, name: 'Millstone’s return vane', pennant: 'millstone_return_pennant', from: 'kitewick', to: 'millstone',
      start: KITEWICK_START, end: MILLSTONE_LANDING,
      lanes: [
        makeLane('freight', 'freight', MILLSTONE_PATHS.return.freight, 2.2, 7.5),
        makeLane('post', 'post', MILLSTONE_PATHS.return.post, 1.15, 6.6),
      ],
    });
    this.millstone.build();
  }

  private add(definition: RoadDefinition): void {
    this.definitions.set(definition.id, definition);
    for (const lane of definition.lanes) this.zone.h.world.clearFlyingRocks(lane.line, lane.radius * 0.66);
    const { start, pennant, name, id } = definition;
    const millstone = isMillstoneRoad(id);
    this.zone.site(pennant, start, 0, 0);
    this.zone.h.sites.addInteractable({
      id: pennant, kind: 'object', pos: start, name, verb: millstone ? id === MILLSTONE_RETURN ? 'Turn the return vane' : 'Fan the sail' : 'Take the line', radius: 4.5,
      canUse: () => millstone ? this.millstone.canTurn(id) && (!this.draft || (this.draft.definition.id === id && !this.draft.started))
        : this.canTakeLine(id),
      onUse: () => {
        if (millstone) this.begin(id);
        else this.takeLine(definition);
      },
    });
  }

  setMode(mode: RoadMode): void { this.mode = mode; }

  get(id: string): WindRoad | undefined { return this.complete.get(id); }

  private canTakeLine(id: string): boolean {
    const ctx = this.zone.ctx;
    if (!ctx || !ctx.rpg.unlocked('threaded_line') || !ctx.rpg.unlocked('board')) return false;
    return ctx.player.mode === 'foot' && !ctx.player.launched && (!this.draft ||
      (this.draft.definition.id === id && this.draft.progress < 0.08));
  }

  private takeLine(definition: RoadDefinition): void {
    const ctx = this.zone.ctx;
    if (!ctx || !this.canTakeLine(definition.id)) return;
    const { player, rpg } = ctx;
    const heading = definition.lanes[0].curve.getTangent(0);
    if (!player.mountBoard(Math.atan2(heading.x, heading.z))) return;
    this.begin(definition.id);
    // The pennant already checked the rider's starting position. Its range
    // extends beyond the start sphere used for a rider who mounts separately.
    if (this.draft) this.startDraft(this.draft, player.pos);
    if (!rpg.flag('first_road_drawn')) rpg.core.toast('Let the wind steer. Pull back to slow down.', 'info');
  }

  begin(id: string, mode = this.mode): boolean {
    const definition = this.definitions.get(id);
    if (!definition) return false;
    this.cancel();
    const millstone = isMillstoneRoad(id);
    const flows = definition.lanes.map((lane) => this.zone.h.flows.addRiver(
      `line:${id}:${lane.id}`, [...lane.points], lane.radius * 0.85, 19, true,
      { curve: lane.curve, draft: true, exitSpeed: millstone ? 9.5 : undefined, secondaryMouth: millstone && lane.cargo === 'post' },
    ));
    this.draft = {
      definition, mode, flows, points: [], started: false, progress: 0, elapsed: 0, slack: 0,
      previous: new Vector3(), seen: new Map(definition.lanes.map((lane) => [lane, { middle: false, furthest: 0 }])),
    };
    if (millstone) this.millstone.armed(id);
    bus.emit('windRoad', { id, status: 'armed' });
    return true;
  }

  cancel(reason: RoadLoss = 'cancelled'): void {
    if (!this.draft) return;
    const id = this.draft.definition.id;
    this.clearDraft();
    if (isMillstoneRoad(id)) this.millstone.lost(reason);
    const rpg = this.zone.ctx?.rpg;
    if (id === 'practice' && reason !== 'cancelled' && rpg && !rpg.flag('first_road_drawn')) {
      rpg.core.toast('Line lost. Take the pennant again to retry.', 'info');
    }
    bus.emit('windRoad', { id, status: 'lost', reason });
  }

  private clearDraft(): void {
    for (const flow of this.draft?.flows ?? []) this.zone.h.flows.removeRiver(flow);
    this.draft = null;
  }

  private startDraft(draft: Draft, pos: Vector3): void {
    draft.started = true;
    draft.previous.copy(pos);
    draft.points.push(draft.definition.start.clone());
  }

  sample(pos: Vector3, dt: number, riding = true): void {
    const draft = this.draft;
    if (!draft) return;
    const { definition } = draft;
    draft.elapsed += dt;
    if (draft.elapsed > 32) { this.cancel('timeout'); return; }

    if (!draft.started) {
      if (!riding || pos.distanceToSquared(definition.start) > START_RADIUS * START_RADIUS) return;
      this.startDraft(draft, pos);
    }

    const frameDistance = draft.previous.distanceTo(pos);
    draft.previous.copy(pos);
    if (frameDistance > 3 + dt * 54 || !Number.isFinite(frameDistance)) { this.cancel('slack'); return; }
    let within = false;
    let arrival: RoadLane | null = null;
    let arrivalDistance = Infinity;
    for (const [lane, seen] of draft.seen) {
      const here = nearest(pos, lane.line);
      if (here.distance > lane.radius || !riding) continue;
      within = true;
      if (here.along >= 0.32 && here.along <= 0.67 && here.distance < lane.radius * 0.66) {
        // When branches are close, use the nearer middle gate, not both.
        if (!definition.lanes.some((other) => other !== lane && nearest(pos, other.line).distance + 0.5 < here.distance)) seen.middle = true;
      }
      seen.furthest = Math.max(seen.furthest, here.along);
      draft.progress = Math.max(draft.progress, here.along);
      if (seen.middle && seen.furthest >= 0.89 && here.distance < arrivalDistance) {
        arrival = lane;
        arrivalDistance = here.distance;
      }
    }
    const practice = definition.id === 'practice';
    const rpg = this.zone.ctx?.rpg;
    if (practice && !riding && draft.slack === 0 && rpg && !rpg.flag('first_road_drawn')) {
      rpg.core.toast('Use Board again to catch the line.', 'info');
    }
    draft.slack = within ? Math.max(0, draft.slack - dt * 2) : draft.slack + dt;
    if (draft.slack > (riding ? 0.8 : practice ? 0.95 : 0.48)) { this.cancel(riding ? 'slack' : 'landing'); return; }
    if (within && pos.distanceToSquared(draft.points[draft.points.length - 1]) >= POINT_GAP * POINT_GAP) draft.points.push(pos.clone());
    if (!arrival || pos.distanceToSquared(definition.end) > END_RADIUS * END_RADIUS) return;

    const points = draft.mode === 'branch' ? [...arrival.points] : this.fit(draft, arrival);
    if (!points || !this.commit(definition, draft.mode, arrival, points, true)) { this.cancel('clearance'); return; }
    this.clearDraft();
    if (practice) {
      if (rpg && !rpg.flag('first_road_drawn')) this.practiceLanding = 12;
      bus.emit('questFlag', { flag: 'first_road_drawn' });
    }
    if (isMillstoneRoad(definition.id)) this.millstone.traceWoven(definition.id, arrival.cargo);
    bus.emit('windRoad', { id: definition.id, status: 'woven' });
    this.send(definition.id);
  }

  private fit(draft: Draft, lane: RoadLane): Vector3[] | null {
    const traced = draft.points.filter((p) => nearest(p, lane.line).distance <= lane.radius);
    const points = [draft.definition.start.clone()];
    let along = 0;
    for (const p of traced) {
      const next = nearest(p, lane.line).along;
      if (next < along + 0.007 || p.distanceToSquared(points[points.length - 1]) < 5) continue;
      if (p.distanceToSquared(draft.definition.end) < 5) break;
      points.push(p.clone());
      along = Math.max(along, next);
    }
    if (points.length < 4) return null;
    points.push(draft.definition.end.clone());
    return points;
  }

  private commit(def: RoadDefinition, mode: RoadMode, lane: RoadLane, points: Vector3[], adjust = false): boolean {
    let curve = new CatmullRomCurve3(points);
    let clear = this.hasClearance(curve.getSpacedPoints(Math.ceil(curve.getLength() / 1.3)), lane);
    const center = new Vector3();
    for (let pass = 0; !clear && adjust && mode === 'trace' && pass < 2; pass++) {
      for (const p of points.slice(1, -1)) {
        nearest(p, lane.line, center);
        p.lerp(center, 0.25);
      }
      curve = new CatmullRomCurve3(points);
      clear = this.hasClearance(curve.getSpacedPoints(Math.ceil(curve.getLength() / 1.3)), lane);
    }
    if (!clear) return false;
    const old = this.complete.get(def.id);
    if (old) {
      this.zone.ways.remove(old.way);
      if (old.riders === 0) this.zone.h.flows.removeRiver(old.river);
    }
    this.complete.set(def.id, this.createRoad(def, def.id, mode, lane, points, curve));
    if (def.id === 'practice') this.zone.setWind('kite_run', false);
    if (isMillstoneRoad(def.id)) this.updateFreightway(def, lane.cargo === 'post');
    this.retell.set(def.id, 25);
    return true;
  }

  private createRoad(def: RoadDefinition, id: string, mode: RoadMode, lane: RoadLane, points: Vector3[], curve: CatmullRomCurve3, speed = 23): CompletedRoad {
    const millstone = isMillstoneRoad(def.id);
    const river = this.zone.h.flows.addRiver(`road:${id}`, points, lane.width + 3.7, speed, true,
      { curve, exitSpeed: millstone ? 9.5 : undefined, exitFade: millstone ? 9 : undefined, secondaryMouth: millstone });
    const way = this.zone.ways.add({
      id: `road:${id}`, kind: 'river', needs: 'board', oneWay: true, noun: speed < 23 ? 'Millstone freightway' : 'Woven road',
      from: { place: def.from, pos: def.start }, to: { place: def.to, pos: def.end }, path: river.pts,
      width: river.radius, speed,
    });
    return { id, mode, lane: lane.id, cargo: lane.cargo, width: lane.width, points, curve, length: curve.getLength(), river, way, riders: 0 };
  }

  private updateFreightway(def: RoadDefinition, needed: boolean): void {
    const prior = this.freightways.get(def.id);
    if (needed && !prior) {
      const lane = def.lanes.find((item) => item.cargo === 'freight')!;
      if (!this.hasClearance(lane.line, lane)) return;
      const id = def.id === MILLSTONE_RETURN ? MILLSTONE_FREIGHTWAY_RETURN : MILLSTONE_FREIGHTWAY;
      this.freightways.set(def.id, this.createRoad(def, id, 'branch', lane, [...lane.points], lane.curve, 12));
    }
    if (!needed && prior) {
      this.freightways.delete(def.id);
      this.zone.ways.remove(prior.way);
      if (prior.riders === 0) this.zone.h.flows.removeRiver(prior.river);
    }
  }

  private hasClearance(line: readonly Vector3[], lane: RoadLane): boolean {
    const { physics } = this.zone.h;
    // The first and last few metres are approaches over ground. The carrier's centre is above the line.
    for (let i = 0; i < line.length - 1; i++) {
      if (nearest(line[i], lane.line).distance > lane.radius + 0.3) return false;
      _next.copy(line[i + 1]).sub(line[i]);
      const distance = _next.length();
      if (distance < 1e-5) continue;
      const radius = lane.cargo === 'freight' ? 1.4 : 0.52;
      _point.copy(line[i]).y += radius + 0.35;
      if (physics.insideMesh(_point.x, _point.y, _point.z)) return false;
      if (physics.sweepSphere(_point, _next.multiplyScalar(1 / distance), distance + 0.01, radius) < distance - 0.02) return false;
    }
    return true;
  }

  send(id: string, cargo?: RoadCargo): RoadRide | null {
    const road = this.complete.get(id);
    const kind = cargo ?? road?.cargo;
    if (!road || !kind || (kind === 'freight' && road.cargo !== 'freight')) return null;
    return this.startRide(road, kind);
  }

  sendFreight(id: string): RoadRide | null {
    const freightway = this.freightways.get(id);
    return freightway ? this.startRide(freightway, 'freight') : this.send(id, 'freight');
  }

  private startRide(road: CompletedRoad, kind: RoadCargo): RoadRide | null {
    if (this.inFlight.filter((ride) => !ride.arrived && ride.road.id === road.id).length >= 3) return null;
    const duration = road.length / (kind === 'freight' ? Math.min(road.river.speed, 13.5) : 20.5);
    const ride: Ride = {
      serial: ++this.serial, road, kind, pos: road.curve.getPointAt(0), direction: road.curve.getTangentAt(0),
      progress: 0, arrived: false, elapsed: -0.65, duration,
    };
    road.riders++;
    this.inFlight.push(ride);
    return ride;
  }

  update(dt: number): void {
    this.settlePracticeLanding(dt);
    this.millstone.update(dt);
    for (const ride of this.inFlight) {
      ride.elapsed += dt;
      if (ride.elapsed < 0 || ride.arrived) continue;
      ride.progress = clamp(ride.elapsed / ride.duration, 0, 1);
      ride.road.curve.getPointAt(ride.progress, ride.pos);
      ride.road.curve.getTangentAt(ride.progress, ride.direction);
      if (ride.progress < 1) continue;
      ride.arrived = true;
      const road = ride.road;
      const permanent = road.id === MILLSTONE_FREIGHTWAY ? this.freightways.get(MILLSTONE_OUTBOUND)
        : road.id === MILLSTONE_FREIGHTWAY_RETURN ? this.freightways.get(MILLSTONE_RETURN) : undefined;
      if (--road.riders === 0 && this.complete.get(road.id) !== road && permanent !== road) this.zone.h.flows.removeRiver(road.river);
      if (road.id === 'practice') bus.emit('questFlag', { flag: 'first_road_passenger' });
      this.millstone.arrived(ride);
      bus.emit('windRoad', { id: road.id, status: 'arrived' });
    }
    this.inFlight = this.inFlight.filter((ride) => !ride.arrived || ride.elapsed < ride.duration + 4);
    for (const [id, time] of this.retell) {
      this.retell.set(id, time - dt);
      if (time > 0) continue;
      this.retell.set(id, id === 'practice' ? 24 : 36);
      this.send(id);
      if (this.freightways.has(id)) this.sendFreight(id);
    }
  }

  private settlePracticeLanding(dt: number): void {
    if (this.practiceLanding <= 0) return;
    this.practiceLanding -= dt;
    const ctx = this.zone.ctx;
    if (!ctx || !ctx.player.alive || ctx.player.mode !== 'board') {
      this.practiceLanding = 0;
      return;
    }
    const { player, rpg } = ctx;
    const end = this.definitions.get('practice')!.end;
    const { x, y, z } = player.pos;
    if (player.currentRiver || y > end.y - 2.8 || player.pos.distanceToSquared(end) > 29 ** 2) return;
    const { physics } = this.zone.h;
    const floor = physics.groundY(x, z, y, 1);
    if (floor === null || y - floor > 0.65 || !physics.isOpenGround(player.pos) || !player.holdBoardOnGround(0.28)) return;
    this.practiceLanding = 0;
    rpg.core.toast('Use Board to step off, or move to keep riding.', 'info');
  }

  export(): SavedWindRoad[] {
    return [...this.complete.values()].map((road) => ({
      id: road.id, lane: road.lane, mode: road.mode, points: road.points.map((p) => [p.x, p.y, p.z]),
    }));
  }

  restore(raw: unknown): void {
    this.clearDraft();
    this.practiceLanding = 0;
    this.millstone.reset();
    const prior = new Set([...this.complete.values(), ...this.freightways.values(), ...this.inFlight.map((ride) => ride.road)]);
    for (const road of prior) {
      this.zone.h.flows.removeRiver(road.river);
      this.zone.ways.remove(road.way);
    }
    this.complete.clear();
    this.zone.setWind('kite_run', true);
    this.freightways.clear();
    this.inFlight = [];
    this.retell.clear();
    if (!Array.isArray(raw)) return;
    for (const item of raw.slice(0, this.definitions.size * 2)) {
      if (!item || typeof item !== 'object') continue;
      const { id, mode, lane: laneId, points } = item as Partial<SavedWindRoad>;
      const def = typeof id === 'string' ? this.definitions.get(id) : undefined;
      const lane = def?.lanes.find((l) => l.id === laneId);
      if (!def || !lane || (mode !== 'trace' && mode !== 'branch') || this.complete.has(def.id)) continue;
      if (!Array.isArray(points) || points.length < 2 || points.length > 192) continue;
      if (!points.every((p) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite))) continue;
      const path = points.map(([x, y, z]) => v(x, y, z));
      if (path[0].distanceToSquared(def.start) > 0.25 || path.at(-1)!.distanceToSquared(def.end) > 0.25) continue;
      if (path.some((p) => p.distanceToSquared(def.start) > 300 * 300)) continue;
      if (this.commit(def, mode, lane, path)) this.retell.set(def.id, 2);
    }
  }
}
