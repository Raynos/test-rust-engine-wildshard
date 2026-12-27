import { HOME_WINDS_GONE, travel } from '../../../travel.ts';
import { Vector3 } from 'three';
import type { Physics } from '../../../cuts/types.ts';
import type { Site, Sites } from '../../world/sites.ts';
import type { Zone } from '../../world/zone.ts';
import { installBelfryRecovery } from './belfryApproach.ts';
import { installBrisaRescue } from './brisaRescue.ts';
import { installRootvaultLift } from './rootvaultLift.ts';
import { installSideRoutes } from './sideRoutes.ts';
import { signalLeg } from '../data/journey.ts';

interface Hook {
  id: string;
  name: string;
  verb: string;
  radius?: number;
}

/** Places used by campaign interactions. Props may attach to the returned sites. */
export function installCampaignHooks(zone: Zone): Site[] {
  const { sites, world } = zone.h;
  const fixed: Site[] = [];
  installBrisaRescue(zone);
  installSideRoutes(zone);

  function add(hook: Hook, pos: Vector3, anchor?: Site): void {
    const options = anchor?.anchor ? { anchor: anchor.anchor, platform: anchor.platform ?? undefined } : {};
    const site = sites.set(hook.id, pos, options);
    sites.addInteractable({ ...hook, pos, kind: 'object', anchor: anchor?.anchor ?? null });
    if (!anchor?.anchor) fixed.push(site);
  }

  function onIsland(island: string, x: number, z: number, hook: Hook): void {
    const pos = zone.pt(island, x, z, 0.05);
    world.addClearing(island, pos.x, pos.z, 2.2);
    add(hook, pos);
  }

  function beside(id: string, x: number, z: number, hook: Hook): void {
    const base = sites.get(id);
    if (!base) return;
    const pos = (base.local ?? base.pos).clone().add(new Vector3(x, 0.05, z));
    add(hook, pos, base);
  }

  // Beyond the two bridge posts the entire head, horn and front hoof read
  // against grass. Leave room either side to sidestep the first charge.
  const shoulder = zone.pt('kitewick', -43, -11.27, 0.05);
  const tree = zone.pt('kitewick', -39.7, -16.1);
  world.addClearing('kitewick', tree.x, tree.z, 3.6);
  zone.h.physics.addCylinder(tree.x, tree.y - .21, tree.z, .435, 2.58);
  sites.set('westgate_apple', tree);
  world.addClearing('kitewick', shoulder.x, shoulder.z, 5);
  fixed.push(sites.set('westgate_duel', shoulder, { radius: 6, halfHeight: 5 }));
  onIsland('goatfell', 7, 17, { id: 'windglass_line_1', name: 'Singing Broken Line', verb: 'Take windglass from' });
  onIsland('goatfell', -7, 13, { id: 'windglass_line_2', name: 'Split Windglass Thread', verb: 'Take windglass from' });
  onIsland('goatfell', -23, -5.8, { id: 'butterhorn_cache', name: 'Shepherd’s Cache', verb: 'Open' });
  installButterhornFence(zone);
  beside('windfall_lookout', 9, 1, { id: 'windfall_raider_sail', name: 'Raider Sail', verb: 'Turn' });
  const fanmaker = sites.get('kitewick_fanmaker');
  if (fanmaker?.local && fanmaker.anchor && fanmaker.platform) {
    const support = { anchor: fanmaker.anchor, platform: fanmaker.platform };
    sites.set('ilse_gust_ribbon', fanmaker.local.clone().add(new Vector3(1.9, 1.25, 5)), support);
    beside('kitewick_fanmaker', -2, 5, { id: 'ilse_gust_mark', name: 'Ilse’s Gust Mark', verb: 'Read' });
  }

  beside('rootvault_g1', 5, 2, { id: 'rootvault_air_1', name: 'Root Gallery Vane', verb: 'Open' });
  beside('rootvault_g2', -5, -1, { id: 'rootvault_air_2', name: 'Lantern Gallery Shutter', verb: 'Redirect the wind at' });
  beside('rootvault_g3', 5, -2, { id: 'rootvault_air_3', name: 'Keel Lift Intake', verb: 'Open' });
  beside('rootvault_g3', -7, 3, { id: 'rootvault_keel_latch', name: 'Keel Lift Latch', verb: 'Lock' });
  const lantern = sites.pos('rootvault_g2');
  if (lantern) {
    const shelter = lantern.clone().add(new Vector3(-2, 0.05, 7));
    const start = lantern.clone().add(new Vector3(-7, 0.05, -3));
    sites.set('rootvault_worker_start', start);
    sites.set('rootvault_worker_safe', shelter);
    sites.set('rootvault_worker', start);
  }
  const keel = sites.pos('rootvault_g3');
  if (keel) {
    const points = [[4, 0.65, -1], [5, 0.9, 3.5], [1, 0.65, 6], [-4, 0.65, 5.5], [-7, 0.55, 3.2]];
    zone.river('rootvault_keel_draft', points.map(([x, y, z]) => keel.clone().add(new Vector3(x, y, z))), 2.2, 12, false, { local: true });
    zone.ticks.push((_dt, { rpg }) => { zone.setWind('rootvault_keel_draft', !!rpg.flag('rootvault_keel_pressure') && !rpg.flag('rootvault_air_3')); });
  }
  beside('rootvault_heart', -9, -1, { id: 'rootvault_turn_wind', name: 'Keel Vane', verb: 'Reverse' });
  installRootvaultLift(zone);
  onIsland('sunken_belfry', -11, -10, { id: 'belfry_lure_bell_1', name: 'Lower Bell', verb: 'Swing' });
  onIsland('sunken_belfry', 11, 10, { id: 'belfry_lure_bell_2', name: 'Hanging Bell', verb: 'Swing' });
  installBelfryRecovery(zone);
  beside('mossback_shrine', 4.7, -3, { id: 'mossback_approach_line', name: 'Boarding Line', verb: 'Cut' });
  beside('mossback_shrine', -2.6, 1.7, { id: 'mossback_listen', name: 'Mossback’s Listening Spot', verb: 'Listen to', radius: 3.5 });
  const mossback = sites.get('mossback');
  if (mossback?.anchor) {
    sites.set('mossback_ray_wake', new Vector3(20, 4, -43), { anchor: mossback.anchor, platform: mossback.platform ?? undefined });
  }
  installTidesWake(zone);

  onIsland('shrine_ember', 0, 14, { id: 'shrine_ember_tow', name: 'Ember Towline', verb: 'Secure' });
  onIsland('shrine_gale', -12, 1, { id: 'shrine_gale_vane', name: 'Gale Signal Vane', verb: 'Turn and ride' });
  installGaleSignalCircuit(zone);
  onIsland('shrine_echo', 11, -10, { id: 'shrine_echo_false', name: 'Echo in the Cloud', verb: 'Listen at' });
  onIsland('shrine_echo', -12, 12, { id: 'shrine_echo_answer', name: 'Leeward Calling Pipe', verb: 'Answer' });
  beside('gull_rigging', -1.8, -2.5, { id: 'gull_yard', name: 'Gull’s Lower Yard', verb: 'Swing' });
  beside('gull_hold', 4.5, -1.5, { id: 'gull_louvers', name: 'Hold Louvers', verb: 'Open' });

  beside('storm_crown_arena', -13, 9, { id: 'crown_gale_vane', name: 'Crown Vane', verb: 'Turn' });
  onIsland('storm_crown', 4.5, -27, { id: 'crown_practice', name: 'Corwin’s Practice Kit', verb: 'Take' });
  onIsland('westgate', 5.5, 3.5, { id: 'oda_ride_start', name: 'Oda’s Kite', verb: 'Fly with' });
  fixed.push(sites.set('oda_ride_watch', zone.orchardRun.start.clone().add(new Vector3(2, 0, 1.8)), { radius: 10, halfHeight: 7 }));
  fixed.push(sites.set('oda_ride_finish', zone.orchardRun.landing, { radius: 8, halfHeight: 3 }));
  installBrisaHomeRoad(zone);
  beside('ferry_deck', -1.4, -3.4, { id: 'ferry_cargo', name: 'Ferry Sailcloth', verb: 'Secure' });
  beside('ferry_deck', 2.85, -2.43, { id: 'ferry_watch_bell', name: 'Bessa’s Watch Bell', verb: 'Ring', radius: 2 });
  beside('ferry_deck', 1.35, 6.05, { id: 'ferry_watch_bow_tie', name: 'Bow Cargo Tie', verb: 'Lash', radius: 2.4 });
  beside('ferry_deck', 1.35, -6.2, { id: 'ferry_watch_stern_tie', name: 'Stern Cargo Tie', verb: 'Lash', radius: 2.4 });
  onIsland('orchard1', 2, 3.4, { id: 'ferry_salvage_1', name: 'Sailcloth Parcel', verb: 'Salvage' });
  onIsland('orchard2', -1, -2.2, { id: 'ferry_salvage_2', name: 'Sailcloth Parcel', verb: 'Salvage' });
  onIsland('kitewick', -42, -17, { id: 'ferry_salvage_3', name: 'Sailcloth Parcel', verb: 'Salvage' });
  beside('kitewick_ferry', -2.5, 1.5, { id: 'ferry_salvage_notice', name: 'Wharf Dispatch Board', verb: 'Read' });
  beside('kitewick_square', 7.6, -3, { id: 'departure_bell', name: 'Kitewick Departure Bell', verb: 'Ring', radius: 4 });
  const departure = sites.interactable('departure_bell');
  if (departure) departure.canUse = () => zone.kitewick?.state.phase === 'moored';
  onIsland('fisher_cove', 8, -6, { id: 'crew_mail_post', name: 'Fishers’ Post', verb: 'Deliver at' });
  onIsland('highmeadow', -6, 3, { id: 'crew_salvage_drop_1', name: 'Lower Meadow Windglass', verb: 'Gather' });
  onIsland('highmeadow', 10, -5, { id: 'crew_salvage_drop_2', name: 'Upper Meadow Windglass', verb: 'Gather' });
  onIsland('shrine_echo', -9, 10, { id: 'crew_song_pipe', name: 'Leeward Listening Pipe', verb: 'Listen at', radius: 4 });
  return fixed;
}

function installGaleSignalCircuit(zone: Zone): void {
  const id = 'shrine_gale_circuit';
  const path = [[-12.7, 1.1], [-14.4, 6.3], [-12.9, 9.1], [-9.5, 13.4], [-3.9, 14], [2, 13.5], [8.4, 12.3]]
    .map(([x, z]) => zone.pt('shrine_gale', x, z, 0.85));
  // The south arch frames the hit from the end of the signal run.
  zone.h.sites.set('shrine_gale_catch', zone.pt('shrine_gale', 3.22, 6.38));
  zone.h.sites.set('shrine_gale_check', path[3], { radius: 5.4, halfHeight: 5 });
  zone.h.sites.set('shrine_gale_finish', path[path.length - 1], { radius: 2.85, halfHeight: 5 });
  zone.river(id, path, 3.8, 10, false, { local: true });
  zone.h.flows.river(id)!.draft = true;
  zone.ticks.push((_dt, { rpg }) => {
    const leg = signalLeg(rpg);
    zone.setWind(id, leg === 'check' || leg === 'finish');
  });
}

function installButterhornFence(zone: Zone): void {
  const { world, physics, sites } = zone.h;
  const ground = zone.pt('goatfell', -23, -8.5, 0.05);
  world.addClearing('goatfell', ground.x, ground.z, 5.4);
  sites.set('butterhorn_fence', ground);
  const putFence = () => physics.addBox(ground.x, ground.y + 0.65, ground.z, 2.25, 0.65, 0.19, 0, { surface: 'wood' });
  let fence: ReturnType<typeof putFence> | null = putFence();
  zone.ticks.push((_dt, { rpg }) => {
    if (rpg.flag('butterhorn_fence_broken')) {
      if (fence) physics.removeCollider(fence);
      fence = null;
    } else if (!fence) fence = putFence();
  });
}

function installBrisaHomeRoad(zone: Zone): void {
  const start = zone.pt('kitewick', -47, -14, 1.7);
  const finish = zone.pt('westgate', 9, -4.1, 0.55);
  const pts = [start, new Vector3(-164, 256.4, 5.8), new Vector3(-171, 253.2, 6.1), new Vector3(-179, 247.2, 2.7),
    new Vector3(-187, 246.8, -5.3), new Vector3(-197, 249.2, -6.8), new Vector3(-205, 252.8, -5.1), finish];
  zone.h.world.addClearing('kitewick', start.x, start.z, 5);
  zone.h.world.addClearing('westgate', finish.x, finish.z, 7);
  const id = 'orchard_brisa_home';
  zone.river(id, pts, 3.6, 17, false, { from: 'kitewick', to: 'westgate', noun: 'Brisa’s homeward line' });
  const wind = zone.h.flows.river(id)!;
  wind.draft = true;
  wind.exitSpeed = 7;
  zone.h.world.clearFlyingRocks(wind.pts, 5);
  zone.h.sites.set('brisa_home_road_start', start, { radius: 4.5, halfHeight: 6 });
  zone.h.sites.set('brisa_home_road_finish', finish, { radius: 8, halfHeight: 6 });
  zone.ticks.push((_dt, { rpg }) => {
    const open = rpg.flag('kitewick_home') > 0 && !rpg.flag('oda_ride_ready');
    if (open !== wind.active) zone.setWind(id, open);
  });
}

function installTidesWake(zone: Zone): void {
  const wharf = zone.h.sites.get('kitewick_return') ?? zone.h.sites.get('kitewick_dock');
  if (!wharf) return;
  const land = wharf.pos.clone();
  const route = [
    // Descend outside Mossback's eastern lap, then cross below his belly.
    // The departure must work even after he leaves the Heights pier.
    zone.pt('heights_dock', -12, 3, 1.6), new Vector3(168, 350, 132), new Vector3(150, 332, 157),
    new Vector3(120, 316, 163), new Vector3(85, 312, 154), new Vector3(46, 312, 147),
    new Vector3(0, 308, 133), new Vector3(-49, 292, 104),
    new Vector3(land.x + 7, land.y + 14, land.z + 38), land.add(new Vector3(3, 1.8, 4)),
  ];
  const id = 'tides_home_wake';
  // travel version: it blows from the start, for it is the way home from the Heights
  zone.river(id, route, 7, 24, travel.on, { from: 'heights_dock', to: 'kitewick', gate: travel.on ? undefined : 'chime_tides', noun: 'Mossback’s wake' });
  if (travel.on) zone.winds.get(id)!.mesh.userData.gone = HOME_WINDS_GONE;
  let open = travel.on;
  zone.ticks.push((_dt, ctx) => {
    const next = travel.on || ctx.rpg.has('chime_tides');
    if (next === open) return;
    open = next;
    zone.setWind(id, open);
  });
}

/** Keep static prompts and spawns on open ground after the world's colliders are ready. */
export function settleCampaignHooks(hooks: readonly Site[], sites: Sites, physics: Physics): void {
  const open = new Vector3();
  for (const hook of hooks) {
    const p = hook.pos;
    const ground = physics.groundY(p.x, p.z, p.y + 1.4, 4.4);
    if (ground !== null) p.y = ground + 0.05;
    if (!physics.isOpenGround(p) && physics.findOpenGround(p, open, 5)) p.copy(open);
    sites.interactable(hook.id)?.pos.copy(p);
  }
}
