import { Vector3 } from 'three';
import type { CatmullRomCurve3, Group } from 'three';
import { bus } from '../../cuts/events.ts';
import { audio } from '../../cuts/audio.ts';
import type { MovingPlatform } from '../../cuts/types.ts';
import type { Player } from '../../cuts/types.ts';
import { clamp, damp, lerp, smoothstep } from '../util/noise.ts';
import type { River } from './flow.ts';
import type { Solid } from './kit.ts';
import { CREW_VOYAGES, KITEWICK_BERTH, KITEWICK_BROADSIDE, KITEWICK_BROADSIDE_PORT, KITEWICK_HOME, KITEWICK_PATHS, KITEWICK_PILOT_ROUTES } from './kitewickRoutes.ts';
import type { BoardingSide, CrewVoyage, KitewickRoute } from './kitewickRoutes.ts';
import { KITEWICK_RAMP_HALF_WIDTH } from './kitewick/wharf.ts';
import { shrineCrown } from './kitewick/shrine.ts';
import type { Zone } from './zone.ts';
import { skiffMesh } from './zoneExtras.ts';

export type LaunchVariant = 'passenger' | 'pilot' | 'handoff';
export type KitewickPhase = 'moored' | 'unfurling' | 'sailing' | 'berth' | 'broadside' | 'returning';

export interface KitewickState {
  phase: KitewickPhase;
  variant: LaunchVariant;
  route: KitewickRoute;
  side: BoardingSide;
  voyage: CrewVoyage | null;
  /** Fraction of the committed leg completed. */
  progress: number;
  unfurl: number;
  tension: number;
  leading: boolean;
}

export interface KitewickRig {
  node: Group;
  solids: readonly Solid[];
  animate(time: number, unfurl: number, wind?: number): void;
}



// From Tam’s apron, a straight run just north of the fountain reaches the
// brass rails. At the high berth the same bridle is worked from the pier.
export const TAM_LAUNCH = new Vector3(-14.9, .08, -3.9);
export const RUN_TO_PIER = 1.465;
const LAUNCH_AT = new Vector3(20, 0.05, 0);
const LAND_AT = new Vector3(22.8, 0.1, 0);
const WEST_LAND_AT = new Vector3(-23, 0.08, 0);
const BRIDLE = new Vector3(7.5, 5.8, 0);
const TEMP = new Vector3();
const TURN = new Vector3();
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const SIDES: BoardingSide[] = ['starboard', 'port'];
const STARBOARD_WAKE = [v(-85.8, 454, -23), v(-82, 456.4, -23.5), v(-77, 461.4, -26.5), v(-72, 464.2, -32), v(-66, 464.7, -37), v(-60, 462.8, -37)];
const WAKES = { starboard: STARBOARD_WAKE, port: STARBOARD_WAKE.map((p) => v(-215 - p.x, p.y, p.z - 22)) };
const STARBOARD_RETURN = [v(-71.3, 450.3, -21), v(-75.5, 452.8, -21), v(-81.2, 455.1, -21), v(-91.5, 452.1, -21)];
const VICTORY_PAUSE = 2.4;

export class KitewickJourney {
  readonly node: Group;
  readonly platform: MovingPlatform;
  private journey: KitewickState = { phase: 'moored', variant: 'handoff', route: 'high', side: 'starboard', voyage: null, progress: 0, unfurl: 0, tension: 0, leading: false };
  private curve: CatmullRomCurve3 | null = null;
  private destination: KitewickPhase = 'berth';
  private from: KitewickPhase = 'moored';
  private reverse = false;
  private age = 0;
  private crownCurrentAt: number | null = null;
  private settledAt = 0;
  private elapsed = 0;
  private wait = 0;
  private duration = 1;
  private pace = 1;
  private lastArt = 0;
  private routeChosen = false;
  private readonly redirect = new Vector3();
  private handoff = false;
  private pauseHandoff = false;
  private held = false;
  private mooringSettled = true;
  private readonly ferry: Vector3[] = [];
  private ferryStop: Vector3 | null = null;
  private ferryBoat: Group | null = null;
  private ferryMooring: Vector3 | null = null;
  private ferrySailedAt = -10;
  private pilotFlows: River[] = [];
  private echoReturn: River | null = null;
  private gullRide = new Map<BoardingSide, River>();
  private gullBack = new Map<BoardingSide, River>();
  private gullDeparture = new Map<BoardingSide, River>();
  private crownReturn = new Map<BoardingSide, River>();
  private crewWinds = new Map<CrewVoyage, River>();
  private crewDepartures = new Map<CrewVoyage, River>();
  private mailReturnClearance = 0;
  readonly pilotRoutes = KITEWICK_PILOT_ROUTES;
  get broadsideWake(): readonly Vector3[] { return WAKES[this.journey.side]; }

  get state(): Readonly<KitewickState> { return this.journey; }
  get lifting(): boolean {
    return !this.journey.voyage && (this.journey.phase === 'unfurling' || (this.journey.phase === 'sailing' && this.destination === 'berth'));
  }

  get time(): number { return this.age; }
  /** Seconds on the dock knock and Tam's hammer clock, before the ascent. */
  get unfurlAge(): number { return this.journey.phase === 'unfurling' ? this.wait : 0; }

  /** The Gull can prepare while Kitewick is still on the approach. */
  get meetingGull(): boolean {
    const { phase, side, progress } = this.journey;
    return phase === 'broadside' || (phase === 'sailing' && this.destination === 'broadside')
      || (phase === 'returning' && this.from === 'broadside' && side === 'port' && progress < 0.56);
  }

  private zone: Zone;
  private rig: KitewickRig;
  constructor(zone: Zone, rig: KitewickRig) { this.zone = zone; this.rig = rig;
    this.node = rig.node;
    this.node.rotation.order = 'YXZ';
    this.node.position.copy(KITEWICK_HOME);
    if (this.node.parent === null) zone.h.scene.add(this.node);
    this.platform = zone.h.physics.addPlatformBoxes('kitewick_deck', this.node, rig.solids);

    const { sites, physics } = zone.h;
    const town = sites.set('kitewick_deck', new Vector3(), { radius: 30, halfHeight: 13, anchor: this.node, platform: this.platform });
    const landing = sites.set('kitewick_boarding_edge', LAND_AT, { anchor: this.node, platform: this.platform });
    const west = sites.set('kitewick_boarding_west', WEST_LAND_AT, { anchor: this.node, platform: this.platform });
    zone.ways.addMover(town.id, 'Kitewick', town, undefined, [landing.pos, west.pos], (p) => {
      const local = this.node.worldToLocal(TEMP.copy(p));
      return Math.abs(local.x) <= 25.2 && Math.abs(local.z) <= 18.2 && local.y >= -0.22 && local.y <= 31;
    });
    physics.onBeforeStep((dt: number) => this.update(dt));
  }

  launch(variant: LaunchVariant = 'handoff', route: KitewickRoute = 'high', voyage: CrewVoyage | null = null): boolean {
    if (this.journey.phase !== 'moored') return false;
    this.journey.variant = variant;
    this.journey.route = voyage ? CREW_VOYAGES[voyage].route : route;
    this.journey.side = 'starboard';
    this.journey.voyage = voyage;
    this.journey.progress = 0;
    this.wait = 0;
    this.held = variant !== 'pilot';
    if (!voyage) this.addPilotWinds();
    this.setPhase('unfurling');
    return true;
  }

  /** Pull the pilot's line from the air, or let the crew finish the turn. */
  takeLine(route = this.journey.route): boolean {
    if (this.journey.phase !== 'unfurling' && !this.pauseHandoff) return false;
    this.journey.route = route;
    this.held = true;
    this.pauseHandoff = false;
    return true;
  }

  dock(side?: BoardingSide): boolean {
    if (this.journey.phase !== 'berth' || this.journey.voyage) return false;
    this.journey.side = side ?? (this.zone.ctx?.rpg.shrineOrder.at(-1) === 'gale' ? 'port' : 'starboard');
    if (this.journey.side === 'port' && !this.gullReadyAtPort) {
      this.zone.ctx?.rpg.core.toast('Maren: We’ll hold here until the Gull comes round to our west rail.', 'info');
    }
    this.begin(this.journey.side === 'port' ? KITEWICK_PATHS.broadsidePort : KITEWICK_PATHS.broadside, 'broadside', false, 'sailing');
    return true;
  }

  private get gullReadyAtPort(): boolean {
    return (this.zone.h.sites.pos('cinder_gull')?.x ?? Infinity) <= -151;
  }

  sailHome(): boolean {
    if (this.journey.phase === 'broadside') {
      this.begin(this.journey.side === 'port' ? KITEWICK_PATHS.homewardPort : KITEWICK_PATHS.homeward, 'moored', false, 'returning');
      return true;
    }
    if (this.journey.phase === 'berth') {
      this.begin(this.outwardPath, 'moored', true, 'returning');
      return true;
    }
    return false;
  }

  boardingPoint(out: Vector3): Vector3 {
    return out.copy(this.journey.phase === 'broadside' && this.journey.side === 'port' ? WEST_LAND_AT : LAND_AT).applyMatrix4(this.node.matrixWorld);
  }

  lineAnchor(out: Vector3): Vector3 {
    return out.copy(BRIDLE).applyMatrix4(this.node.matrixWorld);
  }

  /** Both hulls drift slowly together while crews hold them side by side. */
  broadsideDrift(out: Vector3): Vector3 {
    const t = this.age - this.settledAt;
    const w = this.journey.phase === 'broadside' ? smoothstep(0, 5, t) : 0;
    return out.set(Math.sin(t * 0.26) * w * 0.7, Math.sin(t * 0.54) * w * 0.18, Math.sin(t * 0.2) * w * 2.2);
  }

  /** Restart the comparison with the same wharf and resident positions. */
  reset(): void {
    this.restore(null);
  }

  export(): KitewickState & { from: KitewickPhase; destination: KitewickPhase } {
    return { ...this.journey, from: this.from, destination: this.destination };
  }

  private get outwardPath(): CatmullRomCurve3 {
    const { voyage, route } = this.journey;
    return voyage ? CREW_VOYAGES[voyage].path : KITEWICK_PATHS[route];
  }

  restore(raw: unknown): void {
    const s = raw && typeof raw === 'object' ? raw as Partial<ReturnType<KitewickJourney['export']>> : {};
    const route = s.route === 'low' ? 'low' : 'high';
    const variant = s.variant === 'passenger' || s.variant === 'pilot' ? s.variant : 'handoff';
    const voyage = s.voyage === 'mail' || s.voyage === 'salvage' || s.voyage === 'song' ? s.voyage : null;
    const side = s.side === 'port' ? 'port' : 'starboard';
    let phase: KitewickPhase = 'moored';
    if (s.phase === 'berth' || s.phase === 'broadside') phase = s.phase;
    else if (s.phase === 'sailing' && (s.destination === 'broadside' || (voyage && Number(s.progress) >= 0.42))) phase = 'berth';
    else if (s.phase === 'returning' && Number(s.progress) < 0.42) phase = s.from === 'broadside' ? 'broadside' : 'berth';
    const airborne = phase !== 'moored';
    this.moveHelm(phase, side);
    this.journey = { phase, route, side, variant, voyage, progress: airborne ? 1 : 0, unfurl: airborne ? 1 : 0, tension: 0, leading: false };
    this.from = this.destination = phase;
    this.curve = null;
    this.pauseHandoff = this.handoff = this.held = false;
    this.wait = this.elapsed = this.age = 0;
    this.crownCurrentAt = this.zone.ctx?.rpg.flag('boss_defeated:vane') ? 0 : null;
    this.settledAt = 0;
    this.lastArt = 0;
    this.pace = 1;
    this.mooringSettled = true;
    this.redirect.set(0, 0, 0);
    this.removePilotWinds();
    this.ferry.length = 0;
    this.ferryStop = null;
    this.ferrySailedAt = -10;
    if (this.ferryBoat) this.ferryBoat.visible = false;
    this.placeAtBerth();
    this.platform.sync(1 / 60, false);
    this.rig.animate(0, this.journey.unfurl, 0.3);
    this.linkWinds();
    this.zone.h.sites.update();
    if (voyage && phase === 'berth') this.crewArrived(voyage);
    if (voyage && s.phase === 'returning' && phase === 'moored') bus.emit('kitewickVoyageReturned', { voyage });
    if (!voyage && s.phase === 'returning' && s.from === 'broadside' && phase === 'moored') bus.emit('questFlag', { flag: 'kitewick_home' });
  }

  /** Join the town to landings and ship stages after every island and hull exists. */
  finishBuild(): void {
    const { sites } = this.zone.h;
    const mark = TAM_LAUNCH;
    // The dock's shrine stays on land. The belfry carries its own
    // windglass and a clear patch of the market for returning riders.
    const flame = new Vector3(0, 0, -9.14);
    const bell = sites.set('kitewick_bell', new Vector3(0, .07, -5.43), {
      anchor: this.node, platform: this.platform, yaw: 1.29, radius: 4, halfHeight: 3,
    });
    this.zone.ways.addShrine(bell.id, bell.pos, 'kitewick_deck');
    shrineCrown(this.zone, this.node, flame, bell.id);
    sites.addInteractable({
      id: 'windshrine_kitewick_bell', kind: 'shrine', name: 'Kitewick Bell Shrine',
      pos: flame.clone().setY(1), anchor: this.node, verb: 'Attune', radius: 3.15, markerY: 2.36,
    });
    sites.set('kitewick_helm', mark, { anchor: this.node, platform: this.platform });
    sites.addInteractable({
      id: 'kitewick_helm', kind: 'object', pos: mark, anchor: this.node, name: 'Kitewick’s bridle', verb: 'Take the line',
      radius: 3.5, canUse: () => {
        const { phase, voyage } = this.journey;
        const rpg = this.zone.ctx?.rpg;
        const free = rpg?.quests.isComplete('mq10');
        return (phase === 'moored' && !!(rpg?.flag('kitewick_launch_ready') || free))
          || (phase === 'berth' && (voyage ? this.crewReadyToReturn : !!(rpg?.flag('heights_shrines_lit') || free)))
          || (phase === 'broadside' && !!(rpg?.flag('boss_defeated:vane') || free));
      },
      onUse: () => {
        if (this.journey.phase === 'berth' && this.journey.voyage) this.sailHome();
        else if (this.journey.phase === 'berth') this.dock();
        else if (this.journey.phase === 'broadside') this.sailHome();
        else {
          const voyage = this.crewDeparture;
          this.launch(voyage ? 'passenger' : 'handoff', 'high', voyage);
        }
      },
    });
    const wharf = sites.get('kitewick_return') ?? sites.get('kitewick_dock');
    if (!wharf) return;
    const edge = sites.get('kitewick_boarding_edge')!;
    const west = sites.get('kitewick_boarding_west')!;
    const westWharf = this.zone.pt('kitewick', -39, 0, 0.14);
    this.zone.ways.add({ id: 'kitewick:gangway_west', kind: 'rope', noun: 'Gangway', width: KITEWICK_RAMP_HALF_WIDTH, from: { place: 'kitewick', pos: westWharf }, to: { place: 'kitewick_deck', pos: west.pos }, open: () => this.state.phase === 'moored' });
    this.zone.ways.add({ id: 'kitewick:gangway', kind: 'rope', noun: 'Gangway', width: KITEWICK_RAMP_HALF_WIDTH, from: { place: 'kitewick', pos: wharf.pos }, to: { place: 'kitewick_deck', pos: edge.pos }, open: () => this.state.phase === 'moored' });
    this.zone.ways.add({ id: 'kitewick:skiff', kind: 'skiff', oneWay: true, from: { place: 'kitewick', pos: wharf.pos }, to: { place: 'kitewick_deck', pos: edge.pos }, open: () => this.canFerry });
    this.ferryMooring = wharf.pos.clone().add(v(2.4, -0.74, -4.8));
    this.ferryBoat = this.zone.piece(skiffMesh);
    this.ferryBoat.name = 'Kitewick return skiff';
    this.ferryBoat.visible = false;
    this.zone.ticks.push((dt, ctx) => this.updateFerryBoat(dt, ctx.player));
    sites.addInteractable({
      id: 'kitewick_skiff', kind: 'vehicle', pos: wharf.pos, name: 'Kitewick return skiff', verb: 'Ride to town',
      radius: 4, canUse: () => this.canFerry, onUse: () => this.ferryToTown(wharf.pos),
    });
    const echo = sites.get('shrine_echo');
    if (echo) {
      const lip = this.zone.rim('shrine_echo', KITEWICK_BERTH.x, KITEWICK_BERTH.z, 0.82);
      lip.y += 0.8;
      this.zone.ways.add({
        id: 'kitewick:echo', kind: 'glide', needs: 'board', oneWay: true,
        from: { place: 'kitewick_deck', pos: edge.pos }, to: { place: 'shrine_echo', pos: lip }, open: () => this.state.phase === 'berth' && !this.state.voyage,
      });
      const approach = KITEWICK_BERTH.clone().add(LAND_AT);
      const entry = this.zone.rim('shrine_echo', KITEWICK_BERTH.x, KITEWICK_BERTH.z, 0.70);
      entry.y += 0.45;
      const pickup = lip.clone().lerp(approach, 0.28).setY(lip.y + 1.3);
      // Start over walkable rock so the current has the board before the climb.
      const pts = [entry, lip, pickup, approach.clone().add(v(5, 2.4, 0)), approach.clone().add(v(-7, 0.75, 0))];
      const river = this.zone.h.flows.addRiver('kitewick_echo_return', pts, 5.8, 17, this.state.phase === 'berth', {
        draft: true, exitSpeed: 8.5, alignedEntry: true,
      });
      this.echoReturn = river;
      this.zone.h.world.clearFlyingRocks(river.pts, 4.5);
      this.zone.ways.add({
        id: river.id, kind: 'river', needs: 'board', oneWay: true, noun: 'Return current',
        from: { place: 'shrine_echo', pos: entry }, to: { place: 'kitewick_deck', pos: edge.pos }, path: river.pts,
        width: river.radius, speed: river.speed, open: () => river.active,
      });
    }
    const rigging = sites.get('gull_rigging');
    const galeLanding = this.zone.pt('shrine_gale', -3, 9, 1.1);
    for (const side of SIDES) {
      const gull = sites.get(`gull_off_${side}`);
      if (!gull || !rigging) continue;
      const stage = side === 'port' ? west : edge;
      const suffix = side === 'port' ? '_port' : '';
      const from = { place: 'kitewick_deck', pos: stage.pos };
      const river = this.zone.h.flows.addRiver(`kitewick_gull_wake${suffix}`, WAKES[side], 6.8, 17, false, {
        draft: true, alignedEntry: true, exitSpeed: 7,
      });
      this.gullRide.set(side, river);
      this.zone.ways.add({
        id: `kitewick:gull${suffix}`, kind: 'mover', needs: 'board', noun: 'Jump', speed: 5,
        from, to: { place: 'cinder_gull', pos: gull.pos }, open: () => river.active,
      });
      this.zone.ways.add({
        id: river.id, kind: 'river', needs: 'board', oneWay: true, noun: 'Gull’s wake',
        from, to: { place: 'cinder_gull', pos: rigging.pos }, path: river.pts,
        speed: river.speed, width: river.radius, open: () => river.active,
      });
      // The town’s lip is higher than the Gull’s jump stage. A short
      // return wake picks up quiet riders as well as a boosted jump.
      const backId = `kitewick_gull_wake_return${suffix}`;
      const backPath = side === 'port' ? STARBOARD_RETURN.map((p) => v(-215 - p.x, p.y, p.z - 22)) : STARBOARD_RETURN;
      this.zone.river(backId, backPath, 5.15, 17, false, { local: true });
      const back = this.zone.h.flows.river(backId)!;
      back.alignedEntry = true;
      back.draft = true;
      back.exitSpeed = 7.5;
      back.exitFade = 5;
      this.gullBack.set(side, back);
      this.zone.ways.add({
        id: backId, kind: 'river', needs: 'board', oneWay: true, noun: 'Return wake',
        from: { place: 'cinder_gull', pos: gull.pos }, to: { place: 'kitewick_deck', pos: stage.pos },
        path: back.pts, speed: back.speed, width: back.radius, open: () => back.active,
      });
      // Use the western stage on either alignment, with the port berth routing behind Kitewick.
      const jump = sites.get('gull_off_starboard')!;
      const path = side === 'port'
        ? [v(-166, 451.1, -43), v(-182, 453, -46), v(-164, 443, -88), v(-118, 424, -98), v(-95, 407, -82)]
        : [v(-72, 451.1, -21), v(-79, 455, -26), v(-76, 453, -45), v(-86, 420, -65), v(-94, 407, -74)];
      const departure = this.zone.h.flows.addRiver(`gull_departure${suffix}`, [...path, galeLanding], 5.2, 19, false, { draft: true, exitSpeed: 8 });
      this.gullDeparture.set(side, departure);
      this.zone.h.world.clearFlyingRocks(departure.pts, 5.2);
      this.zone.ways.add({
        id: departure.id, kind: 'river', needs: 'board', oneWay: true, noun: 'Departing gale',
        from: { place: 'cinder_gull', pos: jump.pos }, to: { place: 'shrine_gale', pos: galeLanding }, path: departure.pts,
        speed: departure.speed, width: departure.radius, open: () => departure.active,
      });
    }
    const crown = sites.get('storm_crown');
    if (crown) {
      const lip = this.zone.pt('storm_crown', -18, 16, 1.5);
      for (const side of SIDES) {
        const points = side === 'port'
          ? [lip, v(-32, 470, 10), v(-48, 477, 1), v(-64, 476, -15), v(-84, 463, -31), v(-94, 454, -43)]
          : [lip, v(-32, 470, 10), v(-48, 477, 5), v(-64, 476, 1), v(-84, 463, -13), v(-94, 454, -20)];
        const suffix = side === 'port' ? '_port' : '';
        const river = this.zone.h.flows.addRiver(`kitewick_crown_return${suffix}`, points, 5.5, 23, false, { exitSpeed: 9 });
        this.crownReturn.set(side, river);
        this.zone.ways.add({
          id: river.id, kind: 'river', needs: 'board', oneWay: true, noun: 'Homeward current',
          from: { place: 'storm_crown', pos: lip }, to: { place: 'kitewick_deck', pos: edge.pos }, path: river.pts,
          speed: river.speed, width: river.radius, open: () => river.active,
        });
      }
    }
    for (const voyage of Object.keys(CREW_VOYAGES) as CrewVoyage[]) this.buildCrewBerth(voyage);
  }

  private get crewDeparture(): CrewVoyage | null {
    return this.zone.ctx?.rpg.crewVoyage ?? null;
  }

  private get crewReadyToReturn(): boolean {
    return this.zone.ctx?.rpg.crewVoyageReady ?? false;
  }

  private buildCrewBerth(voyage: CrewVoyage): void {
    const { berth, island } = CREW_VOYAGES[voyage];
    const id = `kitewick_voyage_${voyage}`;
    const edge = this.zone.h.sites.set(id, LAND_AT, { anchor: this.node, platform: this.platform });
    const lip = this.zone.rim(island, berth.x, berth.z, 0.78);
    lip.y += 0.8;
    const shore = voyage === 'song' ? this.zone.pt(island, -4, 10, 0.4)
      : voyage === 'mail' ? this.zone.pt(island, -7.5, -1.6, 2.1) : lip;
    const returnLocal = voyage === 'song' ? v(18.2, 0.1, -6.7) : LAND_AT;
    const returnEdge = voyage === 'song'
      ? this.zone.h.sites.set(`${id}_gangway`, returnLocal, { anchor: this.node, platform: this.platform }) : edge;
    const returnTo = berth.clone().add(returnLocal);
    const approach = returnTo.clone().add(v(4.2, 2.5, 0));
    const mid = lip.clone().lerp(approach, 0.48);
    mid.y += 2.9;
    const returnPath = voyage === 'mail'
      ? [lip, returnTo.clone().add(v(2, -21, -2)), returnTo.clone().add(v(14, -15, -1)),
        returnTo.clone().add(v(16, 0, 0)), returnTo.clone().add(v(10, 5, 0)),
        returnTo.clone().add(v(0, 4, 0)), returnTo.clone().add(v(-7.5, 2.2, 0))]
      : voyage === 'salvage'
        ? [lip, mid, approach, returnTo.clone().add(v(-4.3, 1.5, 0)), returnTo.clone().add(v(-9, 0.85, 0))]
        : [lip, mid, approach, returnTo.clone().add(v(-0.9, 1.1, 0))];
    const river = this.zone.h.flows.addRiver(`${id}:return`, returnPath, 5.8, 17, false, { exitSpeed: 8.5 });
    this.crewWinds.set(voyage, river);
    this.zone.h.world.clearFlyingRocks(river.pts, 4.5);
    const from = { place: 'kitewick_deck', pos: edge.pos };
    const to = { place: island, pos: shore };
    if (voyage === 'mail') {
      const origin = berth.clone().add(LAND_AT).add(v(0.6, 0.8, 0));
      const path = [origin, v(-129, 150.2, 72.2), v(-123.8, 143.2, 63), v(-126.1, 132.4, 57.8), shore];
      const outbound = this.zone.h.flows.addRiver(id, path, 5.6, 16, false, { draft: true, exitSpeed: 5.8 });
      this.crewDepartures.set(voyage, outbound);
      this.zone.h.world.clearFlyingRocks(outbound.pts, 4.5);
      this.zone.ways.add({ id, kind: 'river', needs: 'board', oneWay: true, noun: 'Mail descent', from, to,
        path: outbound.pts, speed: outbound.speed, width: outbound.radius, open: () => outbound.active });
    } else if (voyage === 'song') {
      const path = [v(-113.2, 434.2, 108), v(-105, 433, 109), v(-94, 426, 111), v(-85, 422, 111), shore];
      const outbound = this.zone.h.flows.addRiver(`${id}:outbound`, path, 5.4, 16, false, { draft: true, exitSpeed: 8.5 });
      this.crewDepartures.set(voyage, outbound);
      this.zone.h.world.clearFlyingRocks(outbound.pts, 4.5);
      this.zone.ways.add({
        id: outbound.id, kind: 'river', needs: 'board', oneWay: true, noun: 'Listening pipe current', from, to,
        path: outbound.pts, speed: outbound.speed, width: outbound.radius, open: () => outbound.active,
      });
    } else {
      this.zone.ways.add({ id, kind: 'glide', needs: 'board', oneWay: true, from, to, open: () => river.active });
    }
    this.zone.ways.add({
      id: river.id, kind: 'river', needs: 'board', oneWay: true, noun: 'Return current',
      from: { place: island, pos: lip }, to: { place: 'kitewick_deck', pos: returnEdge.pos }, path: river.pts,
      speed: river.speed, width: river.radius, open: () => river.active,
    });
  }

  private get canFerry(): boolean {
    return this.journey.phase === 'berth' || this.journey.phase === 'broadside';
  }

  private ferryToTown(from: Vector3): void {
    if (!this.canFerry || this.ferry.length || this.ferryStop) return;
    const end = this.node.localToWorld(LAND_AT.clone());
    const outer = Math.max(from.x, end.x + 9);
    if (end.y < from.y) this.ferry.push(v(-112, 278, 55), v(-152, 272, 85), v(-163, 221, 87), v(-159, 166, 81));
    else this.ferry.push(v(outer, lerp(from.y, end.y, 0.35), from.z), v(outer, lerp(from.y, end.y, 0.72), (from.z + end.z) / 2));
    this.ferry.push(v(end.x + 7, end.y + 3, end.z), end);
    audio.play('ferry_horn', { power: 0.58 });
  }

  private updateFerryBoat(dt: number, player: Player): void {
    const boat = this.ferryBoat!;
    if (this.ferryStop && player.ridingSkiff) {
      this.ferrySailedAt = this.age;
      boat.position.copy(player.pos).y -= 0.34;
      boat.rotation.y = player.yaw;
      boat.rotation.x = clamp(-player.vel.y / 100, -0.2, 0.2);
      boat.visible = true;
    } else if (this.age - this.ferrySailedAt < 2.8) {
      boat.position.x += Math.sin(boat.rotation.y) * dt * 9;
      boat.position.z += Math.cos(boat.rotation.y) * dt * 9;
      boat.position.y -= dt * 2;
    } else if (this.canFerry && this.ferryMooring) {
      boat.position.copy(this.ferryMooring).y += Math.sin(this.age * 0.7) * 0.1;
      boat.rotation.set(0, Math.PI, 0);
      boat.visible = true;
    } else {
      boat.visible = false;
    }
  }

  private moveHelm(phase: KitewickPhase, side = this.journey.side) {
    const sites = this.zone.h.sites;
    const bell = sites.get('kitewick_bell');
    if (bell) {
      const stage = phase === 'broadside' && side === 'port' ? WEST_LAND_AT : LAND_AT;
      bell.yaw = Math.atan2(stage.x, stage.z - bell.local!.z);
    }
    const mark = phase === 'moored' || phase === 'unfurling' ? TAM_LAUNCH : sites.get('kitewick_launch')?.local ?? LAUNCH_AT;
    sites.get('kitewick_helm')?.local?.copy(mark);
    sites.interactable('kitewick_helm')?.local?.copy(mark);
  }

  private setPhase(phase: KitewickPhase): void {
    this.moveHelm(phase);
    this.journey.phase = phase;
    this.settledAt = this.age;
    this.linkWinds();
    if (!this.journey.voyage && (phase === 'berth' || phase === 'broadside')) {
      this.zone.ctx?.rpg.unlockShrine('kitewick_bell');
    }
    if (phase === 'berth') {
      this.journey.leading = false;
      if (!this.journey.voyage) bus.emit('questFlag', { flag: 'kitewick_launched' });
    }
    if (phase === 'broadside') bus.emit('questFlag', { flag: 'kitewick_broadside' });
    if (phase === 'moored') {
      this.mooringSettled = false;
      const voyage = this.journey.voyage;
      if (voyage) bus.emit('kitewickVoyageReturned', { voyage });
      else bus.emit('questFlag', { flag: 'kitewick_home' });
    }
    bus.emit('kitewickPhase', this.export());
  }

  private crewArrived(voyage: CrewVoyage): void {
    bus.emit('kitewickVoyageArrived', { voyage, berth: `kitewick_voyage_${voyage}` });
  }

  private linkWinds(): void {
    const { phase, side, voyage } = this.journey;
    if (this.echoReturn) this.echoReturn.active = phase === 'berth' && !this.journey.voyage;
    const cleared = this.crownCurrentAt !== null && this.age >= this.crownCurrentAt;
    const chimes = this.zone.ctx?.rpg.quests.isComplete('mq09');
    for (const [berth, river] of this.gullRide) river.active = phase === 'broadside' && side === berth;
    for (const [berth, river] of this.gullBack) {
      // After the Chime, the same jump stage opens onto the departing gale.
      const open = phase === 'broadside' && side === berth && !chimes;
      if (river.active !== open) this.zone.setWind(river.id, open);
    }
    for (const [berth, river] of this.gullDeparture) river.active = phase === 'broadside' && side === berth && !!chimes;
    for (const [berth, river] of this.crownReturn) river.active = phase === 'broadside' && side === berth && cleared;
    for (const [leg, river] of this.crewWinds) river.active = phase === 'berth' && voyage === leg;
    for (const [leg, river] of this.crewDepartures) {
      river.active = phase === 'berth' && voyage === leg && (leg !== 'mail' ||
        (!this.zone.ctx?.rpg.crewVoyageReady && this.mailReturnClearance === 0));
    }
  }

  private begin(curve: CatmullRomCurve3, destination: KitewickPhase, reverse: boolean, phase: KitewickPhase): void {
    this.curve = curve;
    this.reverse = reverse;
    this.from = this.journey.phase;
    this.destination = destination;
    this.duration = curve.getLength() / 9 + 5;
    this.elapsed = this.wait = 0;
    this.pace = 1;
    this.routeChosen = false;
    this.redirect.set(0, 0, 0);
    this.journey.progress = 0;
    this.setPhase(phase);
  }

  private addPilotWinds(): void {
    if (this.pilotFlows.length) return;
    const { flows } = this.zone.h;
    this.pilotFlows = Object.entries(this.pilotRoutes).map(([id, points]) => flows.addRiver(`kitewick_pilot_${id}`, [...points], 8, 22, true, { exitSpeed: 7.5 }));
  }

  private removePilotWinds(): void {
    for (const river of this.pilotFlows) this.zone.h.flows.removeRiver(river);
    this.pilotFlows = [];
  }

  private update(dt: number): void {
    this.age += dt;
    const state = this.journey;
    const phaseAtStart = state.phase;
    const player = this.zone.ctx?.player;
    const rpg = this.zone.ctx?.rpg;
    if (!rpg?.flag('boss_defeated:vane')) this.crownCurrentAt = null;
    else if (this.crownCurrentAt === null) this.crownCurrentAt = this.age + VICTORY_PAUSE;
    if (state.phase === 'berth' && state.voyage === 'mail') {
      // The two lanes share the pier. Keep the departure wind slack until a returning board has landed.
      const returning = player?.currentRiver === 'kitewick_voyage_mail:return';
      this.mailReturnClearance = returning ? 2.6 : Math.max(0, this.mailReturnClearance - dt);
      this.linkWinds();
    } else this.mailReturnClearance = 0;
    if (state.phase === 'broadside') {
      this.linkWinds();
      if (player?.platform === this.platform && rpg && rpg.flag('kitewick_maren_home') > rpg.flag('kitewick_home')) this.sailHome();
    }
    const nearby = !!player && player.pos.distanceToSquared(this.node.position) < 108 * 108;
    if (state.phase === 'moored') {
      if (!this.mooringSettled) {
        this.platform.sync(dt, false);
        this.mooringSettled = true;
      }
      this.animate(dt, nearby);
      return;
    }
    const current = player?.currentRiver ?? '';
    const piloting = state.variant !== 'passenger' && current.startsWith('kitewick_pilot_');
    // A missed jump never counts as a pull. Wait for the board to take
    // the actual current, then let a taut line accelerate the market.
    const leading = piloting && this.lifting && !player!.platform;
    if (leading && !state.leading) audio.play('thread_taut');
    state.leading = leading;
    if (piloting && player!.platform === this.platform && state.progress > .72) {
      this.removePilotWinds();
      state.leading = false;
      player!.holdBoardOnDeck();
    }
    if (state.phase === 'unfurling') {
      this.wait += dt;
      state.unfurl = smoothstep(0, 3.1, this.wait);
      state.tension = state.unfurl * 0.4;
      if (state.leading) this.takeLine(current === 'kitewick_pilot_low' ? 'low' : 'high');
      if (!nearby || this.wait > 16) this.held = true;
      const raiseAt = state.variant === 'pilot' && state.leading ? 1.55 : 3.1;
      if (this.held && this.wait >= raiseAt) {
        this.handoff = state.variant === 'handoff' && !!player && player.platform === this.platform;
        this.begin(this.outwardPath, 'berth', false, 'sailing');
      }
    }
    if (this.curve) {
      if (this.destination === 'berth') state.unfurl = Math.min(1, state.unfurl + dt * 0.55);
      if (this.handoff && state.progress > 0.085) {
        this.handoff = false;
        this.pauseHandoff = true;
      }
      if (this.pauseHandoff) {
        this.wait += dt;
        if (state.leading || this.wait > 4.5) this.pauseHandoff = false;
      }
      if (!state.voyage && !this.routeChosen && state.leading && state.progress < 0.28 && player!.pos.y > 276) {
        this.routeChosen = true;
        const chosen = current === 'kitewick_pilot_low' ? 'low' : 'high';
        if (chosen !== state.route) {
          // The routes leave the same mooring together and diverge after the first lift.
          state.route = chosen;
          const fraction = this.elapsed / this.duration;
          const a = smoothstep(0, 1, fraction);
          this.curve.getPointAt(a, this.redirect);
          this.curve = KITEWICK_PATHS[chosen];
          this.redirect.sub(this.curve.getPointAt(a, TEMP));
          this.duration = this.curve.getLength() / 9 + 5;
          this.elapsed = fraction * this.duration;
        }
      }
      // Under tension the rider and the village share the same climb.
      // The wind slackens when the rider gets a whole mast ahead. On
      // final approach the current rolls inboard across the moving lip.
      const gap = state.leading ? player!.pos.y - this.node.position.y : 0;
      const lead = smoothstep(0, 16, gap);
      for (const wind of this.pilotFlows) {
        const speed = lerp(22, 6.5, smoothstep(9, 25, gap));
        wind.speed = damp(wind.speed, speed, 4.8, dt);
      }
      const waitingForGull = this.destination === 'broadside' && state.side === 'port' && state.progress === 0 && !this.gullReadyAtPort;
      this.pace = damp(this.pace, this.pauseHandoff ? 0 : 1 + lead * 1.21, 2.8, dt);
      if (!waitingForGull) this.elapsed = Math.min(this.duration, this.elapsed + dt * this.pace);
      const u = clamp(this.elapsed / this.duration, 0, 1);
      state.progress = u;
      const along = smoothstep(0, 1, u);
      this.poseOnCurve(this.reverse ? 1 - along : along, along);
      this.redirect.multiplyScalar(Math.exp(-2.2 * dt));
      this.node.position.add(this.redirect);
      const target = this.pauseHandoff ? 0.32 : state.leading ? 0.8 + lead * 0.2 : 0.67;
      state.tension = damp(state.tension, target, 1.8, dt);
      if (this.destination === 'moored') state.unfurl = 1 - smoothstep(0.87, 1, u);
      if (u === 1) {
        this.curve = null;
        this.setPhase(this.destination);
      }
    } else {
      this.placeAtBerth();
      if (state.phase !== 'unfurling') state.tension = damp(state.tension, 0, 2, dt);
      if (state.phase === 'berth' && this.age - this.settledAt > 7) this.removePilotWinds();
    }
    this.platform.sync(dt);
    if (phaseAtStart !== 'berth' && state.phase === 'berth' && state.voyage) {
      this.zone.h.sites.update();
      this.crewArrived(state.voyage);
    }
    this.animate(dt, nearby);

    if (player && !player.launched) {
      const interrupted = player.mode !== 'foot' || player.pos.y < 50 || (this.ferryStop && player.pos.distanceToSquared(this.ferryStop) > 25);
      if (interrupted) this.ferry.length = 0;
      this.ferryStop = this.ferry.shift() ?? null;
      if (this.ferryStop) player.rideGust(this.ferryStop, 0.5, clamp(player.pos.distanceTo(this.ferryStop) / 27, 0.6, 4), true);
    }
  }

  private animate(dt: number, nearby: boolean): void {
    this.lastArt += dt;
    if (!nearby && this.lastArt < 0.13) return;
    this.lastArt = 0;
    const { unfurl, tension } = this.journey;
    this.rig.animate(this.age, unfurl, 0.3 + tension * 0.7);
  }

  private poseOnCurve(position: number, progress: number): void {
    const curve = this.curve!;
    curve.getPointAt(position, this.node.position);
    const t = curve.getTangentAt(position, TEMP);
    curve.getTangentAt(clamp(position + (this.reverse ? -0.045 : 0.045), 0, 1), TURN);
    const ease = smoothstep(0, 0.21, progress) * (1 - smoothstep(0.75, 1, progress));
    const turn = clamp(t.x * TURN.z - t.z * TURN.x, -0.2, 0.2);
    const pitch = clamp(-t.y * 0.1, -0.08, 0.07);
    const bank = clamp(turn * 0.75 + Math.sin(progress * Math.PI * 2.2) * 0.065, -0.115, 0.115);
    this.node.rotation.set(ease * pitch, ease * lerp(0, t.x * 0.3, 0.85), ease * bank, 'YXZ');
  }

  private placeAtBerth(): void {
    const { phase, side, voyage } = this.journey;
    const berth = voyage ? CREW_VOYAGES[voyage].berth : KITEWICK_BERTH;
    const broadside = side === 'port' ? KITEWICK_BROADSIDE_PORT : KITEWICK_BROADSIDE;
    const at = phase === 'berth' ? berth : phase === 'broadside' ? broadside : KITEWICK_HOME;
    const weight = smoothstep(0, 2, this.age - this.settledAt);
    const bob = phase === 'berth' || phase === 'broadside' ? weight * Math.sin(this.age * 0.33) : 0;
    this.node.position.copy(at);
    this.node.position.y += bob * 0.17;
    if (phase === 'broadside') this.node.position.add(this.broadsideDrift(TEMP));
    this.node.rotation.set(bob * 0.007, 0, bob * 0.005, 'YXZ');
  }
}

export function installKitewick(zone: Zone, rig: KitewickRig): KitewickJourney {
  const journey = new KitewickJourney(zone, rig);
  zone.kitewick = journey;
  return journey;
}
