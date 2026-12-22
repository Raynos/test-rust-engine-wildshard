import { CatmullRomCurve3, Vector3 } from 'three';
import { bus } from '../../../cuts/events.ts';
import { audio } from '../../../cuts/audio.ts';
import { MovingPlatform } from '../../../cuts/solids.ts';
import { clamp, smoothstep } from '../../util/noise.ts';
import type { River } from '../../world/flow.ts';
import type { Site } from '../../world/sites.ts';
import type { Zone, ZoneCtx } from '../../world/zone.ts';
import { skiffMesh } from '../../world/zoneExtras.ts';
import { BrisaRescueMotion } from './brisaRescueMotion.ts';
import type { RescueActor, RescuePhase } from './brisaRescueMotion.ts';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const belowSky = v(-176.2, 18, 21.4);
const netBerth = v(-176.2, 248.1, 21.4);
const GULL_RECOVERY = 'kitewick_brisa_recovery';
const ORCHARD_RECOVERY = 'orchard_brisa_rescue';
const SKIFF_HELM = v(0, 0.31, -1.32);
const SKIFF_PASSENGER = v(0.49, 0.31, 0.92);
const MISS_SECONDS = 2.25;

interface GullLead {
  track: CatmullRomCurve3;
  boardLine: River;
  yard: Site;
  landing: Vector3;
  landingAtBuild: Vector3;
  length: number;
  distance: number;
  ashore: number;
}

type RescueBeat = 'missed_ferry' | 'rescued' | 'corwin_late' | 'gull_line' | 'gull_skiff' | 'gull_returned';



/** Corwin's relief skiff serves the Orchard and the later Gull approach. */
export function installBrisaRescue(zone: Zone): void {
  const { flows, sites } = zone.h;
  const actors = zone.brisaRescue = new BrisaRescueMotion();
  const net = zone.orchardRun.recovery;
  const line = net.clone().add(v(0, 0.07, 1.3));
  const waiting = net.clone().add(v(1.17, 0.22, 0.39));
  const fall = new CatmullRomCurve3([
    zone.orchardRun.low[1].clone().add(v(-0.5, 0.55, 0.42)), zone.orchardRun.low[3],
    v(-177.1, 246.4, 5.3), v(-174.3, 243.3, 6.3), waiting,
  ]);
  const shore = zone.rim('kitewick', -210, 24, 0.94).add(v(0, 0.1, 0));
  const landing = shore.clone().add(v(-4.4, 0.3, 0));
  const brisaShore = shore.clone().add(v(0.68, 0.03, 0.66));
  const { node, plat } = zone.mover('corwin_rescue_skiff', (kit) => {
    skiffMesh(kit);
    kit.walk.box(1.9, 0.22, 4.2, { color: 0 }, 0, 0.19, 0);
  });
  node.position.copy(belowSky);
  node.visible = false;
  plat.sync(1 / 60, false);
  const deck = sites.set('corwin_rescue_deck', v(0, 0.32, 0), { anchor: node, platform: plat });
  zone.ways.addMover(deck.id, 'Corwin’s skiff', deck);
  sites.set('corwin_rescue_wharf', shore);
  sites.set('brisa_rescue_line', line);
  sites.addInteractable({
    id: 'brisa_rescue_line', kind: 'object', pos: line, radius: 3.5, name: 'Brisa’s Lost Line', verb: 'Take',
    canUse: () => openingReady(zone.ctx) && !openingRide,
    onUse: () => {
      if (!openingReady(zone.ctx) || openingRide) return;
      openingRide = true;
      startOrchardLead();
      zone.setWind(ORCHARD_RECOVERY, true);
      zone.ctx?.rpg.core.toast('Mount your board and let the line pull you up to Corwin’s deck.', 'quest');
    },
  });

  zone.river(ORCHARD_RECOVERY, [line, v(-175.15, 243.4, 13), v(-176.05, 248.15, 17.7),
    netBerth.clone().add(v(0.1, 0.7, -0.45))], 2.8, 10, false,
  { from: 'orchard_recovery', to: deck.id, noun: 'Rescue line' });
  const orchardWind = flows.river(ORCHARD_RECOVERY)!;
  const put = new Vector3();
  const approach = new Vector3();
  const wideTurn = new Vector3();
  const from = new Vector3();
  const passes = new Vector3();
  const posePoint = new Vector3();
  const poseHeading = new Vector3();
  const liveLanding = new Vector3();
  const boatSeat = new Vector3();
  const riderLanding = new Vector3();
  let openingRide = false;
  let openingAge = 0;
  let fallAge = 0;
  let orchardLead: CatmullRomCurve3 | null = null;
  let orchardLeadAge = 0;
  let disembarkAge = 0;
  let ferryHome = 0;
  let nearGull = 0;
  let cooldown = 0;
  let gullRide = 0;
  let gullWind: River | null = null;
  let gullWindAge = 0;
  let gullLead: GullLead | null = null;
  let state: ZoneCtx['rpg']['core']['state'] | null = null;

  function openingReady(ctx: ZoneCtx | null): boolean {
    const rpg = ctx?.rpg;
    return !!rpg && !!rpg.flag('brisa_missed_ferry') && !rpg.flag('brisa_helped') && !rpg.quests.isComplete('mq01');
  }

  const showSkiff = (pos: Vector3, yaw: number, dt: number, moored = false): void => {
    node.visible = true;
    node.position.copy(pos);
    node.rotation.y = yaw;
    plat.sync(dt);
    placeOnSkiff('corwin', 'helm', SKIFF_HELM, dt, moored);
  };
  const hideSkiff = (dt: number): void => {
    actors.clear('corwin');
    if (!node.visible) return;
    node.visible = false;
    node.position.copy(belowSky);
    plat.sync(dt, false);
  };
  const announce = (beat: RescueBeat, a: Vector3, b: Vector3): void => {
    bus.emit('brisaRescue', { beat, from: a.clone(), to: b.clone() });
  };

  function placeOnSkiff(id: RescueActor, phase: RescuePhase, local: Vector3, dt: number, canTalk = false): void {
    node.localToWorld(posePoint.copy(local));
    actors.place(id, phase, posePoint, node.rotation.y, 'idle', dt, canTalk);
  }

  function followTrack(track: CatmullRomCurve3, fraction: number, phase: RescuePhase, dt: number,
      moveEnd?: { actual: Vector3; original: Vector3 }): void {
    track.getPointAt(fraction, posePoint);
    track.getTangentAt(fraction, poseHeading);
    if (moveEnd) posePoint.addScaledVector(liveLanding.subVectors(moveEnd.actual, moveEnd.original), smoothstep(0.63, 1, fraction));
    actors.place('brisa', phase, posePoint, Math.atan2(poseHeading.x, poseHeading.z), 'board', dt);
  }

  function startOrchardLead(): void {
    const start = actors.pose('brisa')?.pos ?? waiting;
    const middle = orchardWind.curve.points.slice(1, -1);
    orchardLead = new CatmullRomCurve3([start.clone(), line.clone().add(v(0.33, 0.25, 0)),
      ...middle, netBerth.clone().add(SKIFF_PASSENGER)]);
    orchardLeadAge = 0;
  }

  function orchardActor(dt: number, player: ZoneCtx['player'], awaitingPickup: boolean, moored = false): void {
    if (orchardLead) {
      orchardLeadAge += dt;
      const u = Math.min(1, orchardLeadAge / 1.38);
      if (u === 1) {
        if (disembarkAge > 0 || (moored && player.platform !== plat)) {
          disembarkAge += dt;
          const progress = Math.min(1, disembarkAge / 0.82);
          node.localToWorld(boatSeat.copy(SKIFF_PASSENGER));
          posePoint.lerpVectors(boatSeat, brisaShore, progress);
          posePoint.y += 2.9 * progress * (1 - progress);
          const yaw = Math.atan2(brisaShore.x - boatSeat.x, brisaShore.z - boatSeat.z);
          actors.place('brisa', 'shore', posePoint, yaw, progress === 1 ? 'idle' : 'board', dt, progress === 1);
        } else placeOnSkiff('brisa', 'aboard', SKIFF_PASSENGER, dt, moored);
      }
      else {
        node.localToWorld(boatSeat.copy(SKIFF_PASSENGER));
        followTrack(orchardLead, u, 'orchard_line', dt, { actual: boatSeat, original: orchardLead.points[orchardLead.points.length - 1] });
      }
      return;
    }
    if (!awaitingPickup) return;
    const near = player.pos.distanceToSquared(fall.points[0]) < 25 ** 2;
    if (near || fallAge > 0) fallAge += dt;
    if (fallAge > 0 && fallAge < MISS_SECONDS) {
      followTrack(fall, fallAge / MISS_SECONDS, 'miss', dt);
    } else if (fallAge >= MISS_SECONDS) {
      const look = line.clone().sub(waiting);
      actors.place('brisa', 'net', waiting, Math.atan2(look.x, look.z), 'board', dt);
    }
  }

  function startGullLead(wind: River, yard: Site, port: boolean): void {
    if (!yard.anchor || !yard.local) return;
    const landing = yard.local.clone().add(v(port ? -2.1 : 2.1, 0.075, 1.6));
    const landingAtBuild = yard.anchor.localToWorld(landing.clone());
    const points = wind.curve.points.map(p => p.clone());
    // Enter the rider's view beside the current, then bank onto its seam.
    points[0].add(v(port ? 1.8 : -1.8, 0.9, 1.15));
    points.push(landingAtBuild);
    const track = new CatmullRomCurve3(points);
    gullLead = { track, boardLine: wind, yard, landing, landingAtBuild, length: track.getLength(), distance: 1.7, ashore: 0 };
  }

  function gullActor(dt: number, player: ZoneCtx['player']): void {
    const lead = gullLead;
    if (!lead?.yard.anchor) return;
    lead.yard.anchor.localToWorld(boatSeat.copy(lead.landing));
    if (lead.distance >= lead.length) {
      lead.ashore += dt;
      if (lead.ashore > 22 || (lead.ashore > 5 && player.platform === lead.yard.platform && player.pos.distanceToSquared(boatSeat) > 28 ** 2)) {
        gullLead = null;
        actors.clear('brisa');
        return;
      }
      const dx = player.pos.x - boatSeat.x, dz = player.pos.z - boatSeat.z;
      actors.place('brisa', 'yard', boatSeat, Math.atan2(dx, dz), 'idle', dt, lead.ashore >= 1.1);
      return;
    }
    let speed = 17.5;
    if (player.currentRiver === GULL_RECOVERY) {
      let nearest = Infinity, travelled = 0;
      for (let i = 0; i < lead.boardLine.pts.length; i++) {
        const d = lead.boardLine.pts[i].distanceToSquared(player.pos);
        if (d >= nearest) continue;
        nearest = d;
        travelled = i * lead.boardLine.length / (lead.boardLine.pts.length - 1);
      }
      speed = clamp(16 + (travelled + 6 - lead.distance) * 2.3, 7.5, 26);
    }
    lead.distance = Math.min(lead.length, lead.distance + speed * dt);
    followTrack(lead.track, lead.distance / lead.length, 'gull_line', dt, { actual: boatSeat, original: lead.landingAtBuild });
  }

  function updateOrchard(dt: number, { rpg, player }: ZoneCtx): boolean {
    const finished = rpg.quests.isComplete('mq01');
    if (!rpg.flag('brisa_missed_ferry')) {
      if (finished || !rpg.flag('westgate_departed') || player.pos.distanceToSquared(net) > 47 ** 2) return false;
      rpg.flagEvent('brisa_missed_ferry');
      announce('missed_ferry', zone.orchardRun.low[2], net);
    }
    if (rpg.flag('brisa_skiff_home')) { actors.clear('brisa'); return false; }
    openingAge += dt;
    if (openingRide && player.platform === plat) {
      openingRide = false;
      zone.setWind(ORCHARD_RECOVERY, false);
      if (!rpg.flag('brisa_helped')) {
        if (player.mode === 'board') {
          player.setMode('foot');
          player.vel.set(0, 0, 0);
        }
        rpg.flagEvent('brisa_helped');
        rpg.core.toast('Brisa made the deck. Corwin is taking you both to Kitewick.', 'info');
        announce('rescued', net, deck.pos);
      }
    }
    if (!finished && !rpg.flag('brisa_helped')) {
      if (openingAge < 3) {
        const a = openingAge / 3;
        put.copy(netBerth).add(v(4 * (1 - a), -5 * (1 - a), 11 * (1 - a)));
        showSkiff(put, Math.PI, dt);
      } else showSkiff(netBerth, 0, dt);
      orchardActor(dt, player, true);
      return true;
    }
    zone.setWind(ORCHARD_RECOVERY, false);
    const helped = !!rpg.flag('brisa_helped');
    const departed = helped || ferryHome > 15;
    ferryHome += dt;
    if (!departed) {
      showSkiff(netBerth, 0.4, dt);
      if (ferryHome > 12.8 && !orchardLead) startOrchardLead();
      orchardActor(dt, player, true);
      return true;
    }
    const t = Math.min(1, (ferryHome - (helped ? 0 : 15)) / 5.2);
    const ease = t * t * (3 - 2 * t);
    put.lerpVectors(netBerth, landing, ease);
    put.y += Math.sin(Math.PI * ease) * 3.6;
    showSkiff(put, Math.atan2(landing.x - netBerth.x, landing.z - netBerth.z), dt, t === 1);
    orchardActor(dt, player, false, t === 1);
    if (t === 1 && !helped && !rpg.flag('brisa_corwin_recovered')) {
      rpg.flagEvent('brisa_corwin_recovered');
      announce('corwin_late', net, landing);
    }
    if (t === 1 && player.platform !== plat && player.pos.distanceToSquared(put) > 55 ** 2) {
      rpg.flagEvent('brisa_skiff_home');
      actors.clear('brisa');
      return false;
    }
    return true;
  }

  function updateGull(dt: number, { player, rpg }: ZoneCtx): boolean {
    const yardSite = sites.get('gull_rigging');
    const yard = yardSite?.pos;
    if (!yard) return false;
    const deck = yardSite.platform instanceof MovingPlatform ? yardSite.platform : undefined;
    gullActor(dt, player);
    if (gullWind) {
      gullWindAge += dt;
      if (deck && player.platform === deck && gullWindAge < 11) {
        if (!rpg.flag('brisa_returned_favor')) rpg.flagEvent('brisa_returned_favor');
        announce('gull_returned', from, player.pos);
        gullWindAge = 11;
      } else if (deck && !player.launched && player.currentRiver === GULL_RECOVERY && player.pos.y >= yard.y + 1.8) {
        // The last pocket is above the rail. Match the moving compass for the enclosed touchdown.
        riderLanding.copy(yard).y += 3.9;
        if (player.pos.distanceToSquared(riderLanding) < 5.6 ** 2) {
          riderLanding.copy(yard).y += 0.48;
          player.rideGust(riderLanding, 1.35, 0.87, false, deck);
        }
      }
      if (gullWindAge >= 11) {
        flows.removeRiver(gullWind);
        gullWind = null;
      }
    }
    if (gullRide) {
      if (player.mode === 'dead' || !yard) {
        gullRide = 0;
        return false;
      }
      if (player.launched) {
        showSkiff(put.copy(player.pos).add(v(0, -0.32, 0)), player.yaw, dt);
        return true;
      }
      if (gullRide === 1) {
        gullRide = 2;
        player.rideGust(approach.copy(yard).add(v(0, 0.35, 0)), 4.8, 3.2, true, deck);
        return true;
      }
      gullRide = 0;
      if (!rpg.flag('corwin_gull_recovery')) rpg.flagEvent('corwin_gull_recovery');
      announce('gull_returned', from, yard);
      return false;
    }
    if (!yard || player.mode === 'dead' || zone.kitewick?.state.phase !== 'broadside' || !rpg.quests.isActive('mq09')) return false;
    nearGull = Math.max(0, nearGull - dt);
    cooldown = Math.max(0, cooldown - dt);
    const p = player.pos;
    const port = zone.kitewick.state.side === 'port';
    const x = port ? -215 - p.x : p.x;
    const z = port ? p.z + 22 : p.z;
    const gap = x > -100 && x < -59 && z > -43 && z < -13;
    if (gap && p.y > 448 && p.y < 470) nearGull = 5;
    if (!gap || !nearGull || cooldown > 0 || p.y < 407 || player.vel.y > -4 || player.platform || player.launched) return false;
    if (p.y > 442) {
      if (p.y > 454 || rpg.flag('brisa_helped')) return false;
      const height = clamp((p.y - 442) / 12, 0, 1);
      riderLanding.copy(p).add(v((port ? 1 : -1) * height * 6, -2.6 - 8 * height, height * 3.5));
      const yaw = Math.atan2(yard.x - riderLanding.x, yard.z - riderLanding.z);
      showSkiff(riderLanding, yaw, dt);
      return true;
    }
    from.copy(p);
    nearGull = 0;
    cooldown = 12;
    if (rpg.flag('brisa_helped')) {
      const side = port ? 1 : -1;
      const swing = yard.clone().add(v(side * 8.4, 5.5, 3.2));
      const edge = yard.clone().add(v(0, 3.9, 0.22));
      passes.copy(p).lerp(swing, 0.43);
      passes.y = Math.min(yard.y - 9, p.y + 7);
      gullWind = flows.addRiver(GULL_RECOVERY, [p.clone().add(v(0, -2.7, 0)), passes.clone(), swing, edge], 6.4, 17, true,
        { draft: true, exitSpeed: 6.8 });
      gullWindAge = 0;
      startGullLead(gullWind, yardSite, port);
      gullActor(dt, player);
      announce('gull_line', p, edge);
    } else {
      gullRide = 1;
      announce('gull_skiff', p, yard);
      wideTurn.set(port ? -105 : -110, 444, port ? -75 : -53);
      player.rideGust(wideTurn, 3, 2.8, true);
      audio.play('ferry_horn', { power: 0.45 });
    }
    return gullRide > 0;
  }

  zone.ticks.push((dt, ctx) => {
    if (ctx.rpg.core.state !== state) {
      state = ctx.rpg.core.state;
      openingRide = false;
      openingAge = ferryHome = nearGull = cooldown = gullRide = 0;
      fallAge = ctx.rpg.flag('brisa_missed_ferry') ? MISS_SECONDS : 0;
      orchardLead = null;
      orchardLeadAge = 0;
      disembarkAge = 0;
      gullLead = null;
      actors.clear('brisa');
      zone.setWind(ORCHARD_RECOVERY, false);
      if (gullWind) flows.removeRiver(gullWind);
      gullWind = null;
      hideSkiff(dt);
    }
    if (gullRide || zone.kitewick?.state.phase === 'broadside') {
      if (!gullLead) actors.clear('brisa');
      if (!updateGull(dt, ctx)) hideSkiff(dt);
    } else {
      if (gullLead || gullWind) {
        gullLead = null;
        actors.clear('brisa');
        if (gullWind) flows.removeRiver(gullWind);
        gullWind = null;
      }
      if (!updateOrchard(dt, ctx)) hideSkiff(dt);
    }
  });
}
