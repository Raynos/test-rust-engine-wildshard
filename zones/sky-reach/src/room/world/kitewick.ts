import { Group } from 'three';
import { shared } from '../render/shared.ts';
import { Kit } from './kit.ts';
import { detail, tierAt } from './artDistance.ts';
import type { TierSwitch, ViewTier } from './artDistance.ts';
import { KITEWICK_HOME } from './kitewickRoutes.ts';
import type { KitewickJourney, KitewickRig } from './kitewickJourney.ts';
import type { Zone } from './zone.ts';
import { V, PI, P, bake, ease } from './kitewick/craft.ts';
import { keel } from './kitewick/keel.ts';
import { house, tam } from './kitewick/buildings.ts';
import { lattice, roofRun, fountain, fairleads } from './kitewick/hull.ts';
import { fanwright, hands, stalls, tower } from './kitewick/market.ts';
import { awningState } from './kitewick/mending.ts';
import { canopy } from './kitewick/sail.ts';
import { oldWharf } from './kitewick/wharf.ts';
import { threePlums } from './kitewick/threePlums.ts';
import { inn, postOffice, loadingWall, galleries } from './kitewick/wards.ts';

export function buildKitewick(z: Zone): KitewickRig {
  oldWharf(z);
  const node = new Group();
  node.name = 'Kitewick';
  node.position.copy(KITEWICK_HOME);
  const k = new Kit();
  const levels: TierSwitch[] = [];
  const close = new Group();
  close.name = 'Kitewick • workroom';
  node.add(close);
  const bottom = keel(node, levels);
  lattice(k);
  fairleads(k);
  roofRun(k);
  const bowl = detail(k.b, 'throughMid');
  const flow = fountain(close, k, node);
  bowl();
  const work = tam(close, k);
  house(k, 15, -10.37, 0, 7, 3.12, 5.54, P.plum, 1.96, 'fans', 'cross');
  house(k, -15, 8.42, PI, 6.45, 5.95, 6.95, P.red, 2.97, 'inn');
  inn(k);
  threePlums(k);
  loadingWall(k);
  galleries(k);
  postOffice(k);
  house(k, -6.76, 11.92, PI, 5.71, 5.13, 3.76, P.amber, 2.27, 'herbs', 'shed');
  house(k, 6.48, 11.8, PI, 5.79, 5.04, 6.21, P.brick, 2.19, 'loom', 'cross');
  house(k, -6.79, -11.92, 0, 5.77, 5.23, 6.03, P.brick, 2.29, 'orchard');
  house(k, 6.43, -11.97, 0, 5.54, 5.16, 3.51, P.cedar, 1.66, 'post', 'shed');
  const fans = detail(k.b, 'near');
  fanwright(k);
  fans();
  stalls(k);
  k.at(11.96, 0, 9.18, PI).noticeBoard();
  const mast = tower(node, k);
  const tools = detail(k.b, 'near');
  const craft = hands(close, k, (name,t)=>z.npcs.workTime(name,t));
  tools();
  const sail = canopy(node, () => z.ctx?.rpg.boardPatch ?? null, levels, () => awningState(z.ctx?.rpg));
  bake(node, k, 'Kitewick • streets', true, levels);
  z.lamps.add(k.lights, node);
  z.lamps.add([
    {pos:V(-16.42,1.61,4.51),size:2.18,color:0xffaa50},
    {pos:V(-13.62,2.28,-5.23),size:2.23,color:0xffcf84},
    {pos:V(11.49,2.09,-7.05),size:2.08,color:0xffcc94},
    {pos:V(-5.72,2.06,5.97),size:1.66,color:0xffcc77},
    {pos:V(0,1.24,0),size:2.4,color:0x64bfff},
  ],node);
  const eye = V(0,0,0);
  const light = V(1, 0, 0);
  let tier: ViewTier = 0;
  z.h.world.onView.push((camera) => {
    const distance = node.position.distanceTo(camera);
    const frame = shared.uTownLocal.value;
    node.updateMatrix();
    frame.copy(node.matrix).invert();
    bottom.view(eye.copy(camera).applyMatrix4(frame));
    light.copy(shared.uSunDir.value).transformDirection(frame);
    const slope = 1 / Math.max(.08, light.y);
    const f = z.kitewick?.state.unfurl ?? 0;
    shared.uTownSun.value.set(light.x * slope, light.z * slope, f,
      Math.min(1, Math.max(0, (320 - distance) / 80)));
    const patch = z.ctx?.rpg.boardPatch;
    const seam = awningState(z.ctx?.rpg);
    const dye = shared.uTownDye.value;
    if (patch === 'orchard') dye.set(.29, .84, .068, 0);
    else if (patch === 'courier') dye.set(.9, .053, .014, 0);
    else if (patch === 'gull') dye.set(1, .96, .72, 0);
    else dye.set(.96, .58, .16, 0);
    dye.w = seam === 'whole' ? 0 : seam === 'torn' ? -1 : seam === 'woven' ? 2 : 1;
    const next = tierAt(tier, distance, 76, 163);
    if (next === tier) return;
    tier = next;
    for (const view of levels) view(next);
    close.visible = tier === 0;
  });
  const rig = {
    node, solids: k.solids,
    animate(t: number, f: number, wind = 1) {
      bottom.animate(t, wind);
      flow(t, f, wind);
      work(z.npcs.workTime('tam',t), f, wind);
      craft(t, f, wind);
      // On the mail passage reef both outer tips and lower the head
      // together. Mossback crosses overhead, even on the return bank.
      const reef = z.kitewick?.state.voyage === 'mail'
        ? ease(22, 38, node.position.z) * ease(225, 250, node.position.y) : 0;
      mast(t, f, wind, 3.2 * reef);
      sail(t, f, wind * (1 - 0.5 * reef), 3.2 * reef);
    },
  };
  rig.animate(0, 0, 0.3);
  return rig;
}

/** The service counters, quest givers and their prompts stay in the same
 * coordinates as the physics support regardless of the current berth. */
export function crew(z: Zone, journey: KitewickJourney): void {
  const { node: anchor, platform } = journey;
  const { sites } = z.h;
  const site = (id: string, x: number, z: number, radius: number) => {
    sites.set('kitewick_' + id, V(x, 0, z), { anchor, platform, radius, halfHeight: 4.4 });
  };
  site('square', 0, 0, 11);
  // Keep the approach clear of the counter with a full capsule on the deck.
  site('boardwright', -15, -4.26, 5);
  site('fanmaker', 13, -5.9, 5);
  site('bounty', 11.96, 8, 4);
  site('launch', 20, 0, 0);
  z.npcs.add('maren', V(2.6, 0, 3.4), -2.24, anchor);
  z.npcs.add('tam', V(-15, 0, -6.248), 0, anchor);
  z.npcs.add('ilse', V(13.10, 0, -7.847), 0, anchor);
  z.npcs.add('wick', V(14, 0, 9), -2.42, anchor);
  z.npcs.add('ora', V(-6, 0, 5.18), 0, anchor);
  sites.addInteractable({ id: 'bounty_board', kind: 'object', pos: V(11.96, 1.32, 9.08), name: 'Bounty Board', verb: 'Read', radius: 2.6, anchor });
}
