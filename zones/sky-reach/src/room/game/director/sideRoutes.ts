import { HOME_WINDS_GONE, travel } from '../../../travel.ts';
import { Vector3 } from 'three';
import { audio } from '../../../cuts/audio.ts';
import type { Zone, ZoneCtx, WayOpts } from '../../world/zone.ts';
import { catchNet } from '../../world/kitewick/orchard.ts';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Permanent ways added by the side stories. The story flags also drive the related scenery. */
export function installSideRoutes(zone: Zone): void {
  const { flows, world, sites } = zone.h;

  function sideWind(id: string, points: Vector3[], radius: number, speed: number, way: WayOpts, active: (ctx: ZoneCtx) => boolean): void {
    zone.river(id, points, radius, speed, travel.on && id === 'hesk_high_home', way);
    if (travel.on && id === 'hesk_high_home') zone.winds.get(id)!.mesh.userData.gone = HOME_WINDS_GONE;
    const wind = flows.river(id)!;
    world.clearFlyingRocks(wind.pts, radius + 0.5);
    wind.exitSpeed = 7.5;
    zone.ticks.push((_dt, ctx) => {
      const open = active(ctx);
      if (open !== wind.active) zone.setWind(id, open);
    });
  }

  const fennFrom = zone.pt('lanternwood', -15, -11, 0.8);
  const fennTo = zone.pt('sunnock', 12, -1, 0.8);
  sites.set('fenn_shortcut_mouth', fennFrom);
  world.addClearing('lanternwood', fennFrom.x, fennFrom.z, 5);
  world.addClearing('sunnock', fennTo.x, fennTo.z, 7);
  sideWind('fenn_lantern_run', [fennFrom, v(-102, 251, 133), v(-114, 252.5, 144), v(-125, 252.9, 151), fennTo], 4, 16,
    { from: 'lanternwood', to: 'sunnock', noun: 'Lamplighter’s low shortcut' },
    ({ rpg }) => rpg.flag('fenn_lantern_shortcut') > 0);

  const quillFrom = zone.pt('smugglers_hollow', -7, 19, 0.8);
  const quillTo = zone.pt('sunken_belfry', 11, -14, 1.4);
  sites.set('quill_unloading_post', quillFrom);
  world.addClearing('smugglers_hollow', quillFrom.x, quillFrom.z, 5.5);
  world.addClearing('sunken_belfry', quillTo.x, quillTo.z, 5.5);
  sideWind('quill_smugglers_passage', [quillFrom, v(134, 152, -55), v(122, 131, -20), v(120, 109, 32), v(119, 104, 65), quillTo], 6.3, 25,
    { from: 'smugglers_hollow', to: 'sunken_belfry', noun: 'Smuggler’s passage' },
    ({ rpg }) => rpg.flag('quill_passage_open') > 0);

  const heskFrom = zone.pt('crows_perch', 13, -7, 0.8);
  const heskTo = zone.pt('kitewick', -13, 36, 1.8);
  sites.set('hesk_home_way_mouth', heskFrom);
  world.addClearing('crows_perch', heskFrom.x, heskFrom.z, 6);
  world.addClearing('kitewick', heskTo.x, heskTo.z, 7);
  sideWind('hesk_high_home', [heskFrom, v(-184, 430, 170), v(-169, 404, 137), v(-151, 368, 108),
    v(-136, 327, 88), v(-120, 285, 77), heskTo], 7, 24,
  { from: 'crows_perch', to: 'kitewick', noun: 'Brazier’s high road home' },
  // travel version: it blows from the start, for it is a way home from the Heights
  ({ rpg }) => travel.on || (rpg.flag('hesk_home_light') > 0 && rpg.quests.isComplete('mq09')));

  installFishingLanding(zone);
  installHerdBells(zone);
}

function installFishingLanding(zone: Zone): void {
  const { sites } = zone.h;
  const point = v(-115, 110, 32.5);
  const hidden = point.clone().setY(5);
  const approach = zone.pt('kitewick', -5, 39, 1.8);
  const exit = zone.pt('fisher_cove', 1, -17, 0.1);
  zone.h.world.addClearing('fisher_cove', exit.x, exit.z, 5);
  const { node, plat } = zone.mover('nan_net_platform', (kit) => {
    catchNet(kit, v(0, 0, 0), false);
    kit.walk.box(9, 0.3, 6, { color: 0 }, 0, -0.15, 0);
  });
  node.visible = false;
  node.position.copy(hidden);
  plat.sync(1 / 60, false);
  sites.set('nan_landing_net', point);
  const pad = sites.set('nan_net_platform', v(0, 0.06, 0), { anchor: node, platform: plat });
  zone.ways.addMover(pad.id, 'Nan’s recovered nets', pad);
  const rehang = () => !!zone.ctx?.rpg.flag('nan_nets_rehung');
  zone.ways.add({
    id: 'nan:net_catch', kind: 'glide', needs: 'board', oneWay: true, noun: 'Drop to Nan’s net',
    from: { place: 'kitewick', pos: approach }, to: { place: pad.id, pos: point }, open: rehang,
  });
  zone.ways.add({
    id: 'nan:net_lift', kind: 'mover', oneWay: true, noun: 'Use the net’s hoist',
    from: { place: pad.id, pos: pad.pos }, to: { place: 'fisher_cove', pos: exit }, open: rehang,
  });
  sites.addInteractable({
    id: 'nan_net_hoist', pos: v(0, 0.1, 0), anchor: node, kind: 'object', name: 'Net Hoist', verb: 'Ride', radius: 3.4,
    canUse: rehang,
    onUse: () => {
      const player = zone.ctx?.player;
      if (player?.platform !== plat || !rehang()) return;
      player.rideGust(exit, 12, 1.65);
    },
  });
  zone.ticks.push((dt) => {
    const landed = rehang();
    if (landed === node.visible) return;
    node.visible = landed;
    node.position.copy(landed ? point : hidden);
    plat.sync(dt, false);
    if (landed) pad.pos.copy(point).y += 0.06;
  });
}

function installHerdBells(zone: Zone): void {
  let time = 0;
  let next = 0;
  zone.ticks.push((dt, { rpg, player, combat }) => {
    if (!rpg.flag('dell_bells_returned')) return;
    time += dt;
    if (time < next) return;
    next = time + 2.4;
    const herd = combat.enemies.filter((enemy: any) => enemy.alive && enemy.kind === 'goat' && enemy.spawnId.startsWith('goatfell_') &&
      enemy.pos.distanceToSquared(player.pos) < 75 * 75);
    const goat = herd[Math.floor(time / 2.4) % herd.length];
    if (goat) {
      goat.fx.herdNote = zone.time;
      audio.play('wisp_chime', { pos: goat.pos, power: 0.24, pitch: [.842, 1.251, 1.494][goat.id % 3] });
    }
  });
}
