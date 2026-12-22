/**
 * Things that move through the sky and carry you: Old Mossback the
 * leviathan with an island on his back, and (below) the ferries.
 */
import { BufferAttribute, BufferGeometry, Vector3 } from 'three';
import { breathe, buildBlowhole } from './leviathan/blowhole.ts';
import { backGarden, backTrees } from './leviathan/garden.ts';
import { MOSSBACK_BACK as BACK, MOSSBACK_TAIL_WALK, MOSSBACK_TAIL_WALK_WIDTH, mossbackBackY as backY, onMossbackMeadow } from './leviathan/back.ts';
import { plantMeadow } from './leviathan/meadow.ts';
import { tailWalk } from './leviathan/tailWalk.ts';
import { letHimSee } from './leviathan/gaze.ts';
import { growSkin } from './leviathan/skin.ts';
import { heightsBerth } from './heights/berth.ts';
import { tideHorn } from './heights/tideHorn.ts';
import { audio } from '../../cuts/audio.ts';
import { bus } from '../../cuts/events.ts';
import { COL } from '../../cuts/fx.ts';
import { Rng } from '../util/rng.ts';
import { C } from './kit.ts';
import { shrineCrown } from './kitewick/shrine.ts';
import { GREAT_UPDRAFT, leviathanPath } from './layout.ts';
import { TAU, V } from './zone.ts';
import type { Zone } from './zone.ts';

// Only the comparison workshop may reset a lap. Campaign departures
// use the handoff from the Chime of Tides below.
type WorkshopWake = boolean | 'belfry' | 'windfall' | 'song';
const trial = new WeakMap<Zone, (start: WorkshopWake) => void>();
export function previewWake(z: Zone, start: WorkshopWake): void {
  trial.get(z)?.(start);
}

const _p = new Vector3();
const _q = new Vector3();

export function buildMovers(z: Zone): void {
  mossback(z);
}

// ───────────────────────── Old Mossback ─────────────────────────

/**
 * Lap fractions where Mossback rests: by the Great Updraft, and beside Heights Dock.
 * By the updraft he lies just past it, so the column climbs clear of his tail stock (it used to
 * end against his belly) and comes out 25 m above the back of his island, a short glide away.
 */
export const STOP_UP = 0.2;
export const STOP_DOCK = Math.atan2(110 * 165, 185 * 158) / (Math.PI * 2); // (no TAU here: zone.ts imports this module)
const LAP = 1015; // metres round the loop, near enough
const CRUISE = 9; // m/s

/**
 * Past Heights Dock his lap runs beside Kite Camp, and his left flank used to pass into its rock:
 * 2.7% of his back was inside it for the 26 s he rests by the Great Updraft, and a rider stood
 * in it with nothing to free her. He rises SWIM_LIFT m from u LIFT_UP[0] to LIFT_UP[1] (6.5 m of
 * it before the dock, so the climb is gentle) and sinks back from LIFT_DOWN[0] to LIFT_DOWN[1]:
 * no walkable spot of his back meets static rock anywhere round his lap
 * (tests/world/mossback.test.ts sweeps it).
 */
export const SWIM_LIFT = 16;
const LIFT_UP = [0.06, 0.125] as const;
const LIFT_DOWN = [0.2175, 0.28] as const;
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Where his node swims at lap fraction u (before his slow bob): the leviathan's loop, lifted past Kite Camp. */
export function swimPath(u: number, out: Vector3): Vector3 {
  const w = ((u % 1) + 1) % 1;
  leviathanPath(w, out);
  out.y += SWIM_LIFT * smooth(LIFT_UP[0], LIFT_UP[1], w) * (1 - smooth(LIFT_DOWN[0], LIFT_DOWN[1], w));
  return out;
}

/** Mossback's outline, nose (s=0) to tail stock (s=1): half-width, height above and below the midline, midline height. */
const SPINE_S = [0, 0.03, 0.1, 0.22, 0.4, 0.58, 0.74, 0.88, 1];
const SPINE_W = [0.6, 11, 19.5, 24, 25.5, 22, 14, 7, 3.2];
const SPINE_T = [0.5, 6.5, 10.5, 13, 14, 12, 8, 4.5, 2.4];
const SPINE_B = [0.5, 7.5, 12.5, 15, 16, 13, 8, 4, 2.2];
const SPINE_C = [-17, -17, -17.5, -18, -18.5, -18, -16.5, -15, -14.5];
const NOSE_Z = 72;
const BODY_LEN = 166;
function curve(ys: number[], s: number): number {
  let i = 0;
  while (i < SPINE_S.length - 2 && s > SPINE_S[i + 1]) i++;
  const t = Math.min(1, Math.max(0, (s - SPINE_S[i]) / (SPINE_S[i + 1] - SPINE_S[i])));
  // rounded at the nose, smooth elsewhere
  const k = i === 0 ? Math.sqrt(t) : t * t * (3 - 2 * t);
  return ys[i] + (ys[i + 1] - ys[i]) * k;
}
// Keep the conservative, low-resolution walking surface independent of fin animation.
function bodyLoft(rings: number, seg: number): BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    // more rings where the head curves
    const s = Math.pow(i / rings, 1.35);
    const w = curve(SPINE_W, s);
    const ht = curve(SPINE_T, s);
    const hb = curve(SPINE_B, s);
    const c = curve(SPINE_C, s);
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const sn = Math.sin(a);
      // a broad flat belly, a rounder back
      const y = sn >= 0 ? ht * Math.pow(sn, 0.9) : -hb * Math.pow(-sn, 0.8);
      pos.push(w * Math.cos(a), c + y, NOSE_Z - BODY_LEN * s);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * seg + j;
      const b2 = i * seg + ((j + 1) % seg);
      const c2 = a + seg;
      const d = b2 + seg;
      idx.push(a, c2, b2, b2, c2, d);
    }
  }
  // caps
  const n0 = pos.length / 3;
  pos.push(0, SPINE_C[0], NOSE_Z + 0.4, 0, SPINE_C[SPINE_C.length - 1], NOSE_Z - BODY_LEN - 0.4);
  for (let j = 0; j < seg; j++) {
    idx.push(n0, j, (j + 1) % seg);
    idx.push(n0 + 1, rings * seg + ((j + 1) % seg), rings * seg + j);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function mossback(z: Zone): void {
  const rng = new Rng(4477);
  const blow = V(0, backY(0, 17), 17);
  const shell = bodyLoft(16, 12);

  const { node, plat } = z.mover('mossback', (k) => {
    const b = k.b;
    backGarden(b, backY);
    k.walk.reset().blob(BACK.rx, BACK.ry, BACK.rz, 3, { color: 0 }, 0, BACK.cy, BACK.cz);
    k.walk.reset().add(shell, { color: 0 });
    const halfThickness = 0.12;
    for (let i = 1; i < MOSSBACK_TAIL_WALK.length; i++) {
      const [z0, y0] = MOSSBACK_TAIL_WALK[i - 1];
      const [z1, y1] = MOSSBACK_TAIL_WALK[i];
      const dz = z1 - z0, dy = y1 - y0;
      const pitch = -Math.atan2(dy, dz);
      k.walk.push().translate(0, (y0 + y1) / 2 - Math.cos(pitch) * halfThickness, (z0 + z1) / 2 - Math.sin(pitch) * halfThickness)
        .rotateX(pitch).box(MOSSBACK_TAIL_WALK_WIDTH, halfThickness * 2, Math.hypot(dz, dy) + 0.14, { color: 0 });
      k.walk.pop();
    }
    tailWalk(k);
    backTrees(k, rng, backY);

    // ── the back-shrine and the Kite-mother's camp ──
    k.at(0, backY(0, 4), 4, 0).windShrine();
    k.at(-9, backY(-9, -5), -5, 0.9).tent('keeper', 1.25);
    k.at(7.5, backY(7.5, -9), -9, -0.6).tent('porter', 1.0);
    k.at(2, backY(2, -8), -8, 0).campfire();
    // prayer kites on tall poles in a ring round the shrine, strung with flags
    const poles: Vector3[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.3;
      const x = Math.cos(a) * 11.5;
      const zz = 3 + Math.sin(a) * 12.5;
      const y = backY(x, zz);
      k.at(x, y, zz, 0);
      k.b.cyl(0.1, 0.16, 7.5, 6, { color: [C.timberDark, C.timber] }, 0, -0.3, 0);
      k.lantern(0.5, 6.2, 0, 1.2, i % 2 ? C.glowCyan : C.glowWarm);
      const col = [C.red, C.teal, C.mustard, C.rose, C.sky, C.plum][i];
      k.kite(0, 7.1, 0, Math.cos(a) * 3, 14 + (i % 3) * 2.5, -9 - (i % 2) * 4, col, 0xfff0d8, 1.3);
      poles.push(V(x, y + 7, zz));
    }
    k.at(0, 0, 0, 0);
    for (let i = 0; i < 6; i++) k.bunting(poles[i], poles[(i + 1) % 6], 8, 1.3);
    // standing stones of the first kite-folk
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 1.1;
      const x = Math.cos(a) * 18;
      const zz = -4 + Math.sin(a) * 23;
      k.at(x, backY(x, zz) - 0.2, zz, a).pillar(rng, rng.range(2.4, 4), false);
    }
    // the blowhole: a ring of old stone round a well of light
    k.at(blow.x, blow.y, blow.z, 0);
    buildBlowhole(k);
  }, 'grass');
  plantMeadow(z.h.world, node, backY);
  const gills = breathe(node, blow, z.h.world);
  node.rotation.order = 'YXZ';

  const swim = growSkin(node, z.h.world, shell);
  const eyes = letHimSee(node, z.h.world);
  let beat = 0;
  let song = 0;
  let phrase = 0;

  // ── who lives here ──
  const suli = z.npcs.add('suli', V(3.2, backY(3.2, -1.5), -1.5), 0.4, node);
  void suli;
  const wake = V(0, backY(0, 8.6) + 0.05, 8.6);
  shrineCrown(z, node, V(0, backY(0, 4), 4), 'mossback_shrine');
  const shrine = z.h.sites.set('mossback_shrine', wake, { radius: 15, halfHeight: 12, yaw: 0, anchor: node, platform: plat });
  const back = z.h.sites.set('mossback', V(0, 0, 0), { radius: 36, halfHeight: 24, anchor: node, platform: plat });
  // Off the apple tree and forward of the prayer poles.
  z.h.sites.set('mossback_line_landing', V(14.2, backY(14.2, 14.9) + 0.18, 14.9), { anchor: node, platform: plat });
  // the ways on and off: the Great Updraft lifts you to him (zoneDeep), his blowhole throws you ashore at Heights Dock
  z.ways.addMover('mossback', 'Old Mossback', back);
  z.ways.addShrine('mossback_shrine', shrine.pos, 'mossback');
  const landing = z.h.sites.get('heights_landing');
  const clock=landing&&heightsBerth(z,landing,STOP_DOCK);
  const firstSong = () => !!z.ctx?.rpg.flag('mossback_called') && !z.ctx.rpg.flag('mossback_landed');
  if (landing) {
    const hole = z.h.sites.set('mossback_blowhole', blow, { anchor: node, platform: plat });
    z.ways.add({
      id: 'mossback:blowhole-heights_dock', kind: 'vent', noun: 'Blowhole', oneWay: true, speed: 8,
      from: { place: 'mossback', pos: hole.pos }, to: { place: 'heights_dock', pos: landing.pos },
    });
    z.ways.add({
      id: 'mossback:heights_dock-board', kind: 'mover', oneWay: true, label: 'Wait at the Heights Dock pier for Old Mossback', open: () => !firstSong(),
      from: { place: 'heights_dock', pos: landing.pos }, to: { place: 'mossback', pos: shrine.pos },
    });
    z.ways.add({
      id: 'mossback:heights_dock-song', kind: 'mover', oneWay: true, label: 'Sound the tide horn on Heights pier', open: firstSong, speed: 22,
      from: { place: 'heights_dock', pos: landing.pos }, to: { place: 'mossback', pos: shrine.pos },
    });
  }
  z.h.sites.addInteractable({ id: 'windshrine_mossback_shrine', kind: 'shrine', pos: V(0, backY(0, 4) + 1, 4), name: "Mossback's Shrine", verb: 'Attune', radius: 3.6, markerY: 2.2, anchor: node });
  // the waypoint for "catch him" rides on the back of his island, the end nearest the Great Updraft
  z.h.sites.set('hint_mossback_landed', V(-4, backY(-4, -11) + 0.25, -11), { anchor: node, platform: plat });

  // As he settles by the column, his wake rolls over the gap to the back meadow.
  // The bend starts outside the neutral spiral so it is an exit the rider chooses.
  const rest = swimPath(STOP_UP, new Vector3());
  const forward = swimPath(STOP_UP + 0.004, new Vector3()).sub(rest);
  const yaw = Math.atan2(forward.x, forward.z);
  const g = GREAT_UPDRAFT;
  const mouth = V(g.x - 11.6, g.y1 - 2.7, g.z + 9.2);
  z.h.sites.set('mossback_tow_mouth', mouth);
  const meadow = V(-4, backY(-4, -11) + 2.1, -11).applyAxisAngle(V(0, 1, 0), yaw).add(rest);
  const wakeLine = [
    mouth, mouth.clone().lerp(meadow, 0.35).add(V(0, 2, 3)),
    mouth.clone().lerp(meadow, 0.72).add(V(0, 1.2, 1)), meadow,
  ];
  const tow = z.h.flows.addRiver('great_updraft', wakeLine, 6.1, 18, false, { exitSpeed: 6.5 });
  z.h.world.clearFlyingRocks(tow.pts, 6);

  // ── the swim ──
  let u = 0.62; // lap fraction
  let dwell = 0;
  let landed = false;
  let parkArrival = false;
  let puff = 0;
  let blowCool = 0;
  let pace = 1;
  if (landing) tideHorn(z, landing, plat, firstSong, () => dwell > 0 && Math.abs(u - STOP_UP) < 1e-6);
  const place = (t: number, rider?:Vector3) => {
    swimPath(u, _p);
    swimPath(u + 0.004, _q);
    node.position.set(_p.x, _p.y + Math.sin(t * 0.33) * 1.6, _p.z);
    node.rotation.y = Math.atan2(_q.x - _p.x, _q.z - _p.z);
    swim(beat, .81 + .2 * pace, song, rider);
  };
  // West of the wharf the pilot can see his eye turn towards the
  // rising street. All three departures use the same physical whale.
  const restAt = .356;
  // While Nan and the Warden clear the belfry, the Chime of Depths
  // draws him near the eastern shoals, a single glide from the tower.
  const shoal = .067;
  // Lookout Rock looks west across the lower half of the lap.
  const lookout = .57;
  let crosswind=0;
  z.listen('questCompleted', e=>{
    if(e.questId==='mq03')crosswind=8.83;
  });
  let heard = false;
  let calledWest = false;
  let comparing = false;
  let answering = false;
  const ready = (lap=restAt) => {
    u = lap;
    pace = beat = dwell = puff = 0;
    place(0);
    plat.sync(1 / 60, false);
  };
  trial.set(z, (start) => {
    comparing = calledWest = start===true;
    answering = heard = false;
    if (start) ready(start==='song'?STOP_UP:start==='belfry'?shoal:start==='windfall'?lookout:restAt);
    if (start==='song') dwell=26;
  });
  // A Continue after visiting Maren starts with his homeward swim
  // already complete. On a live lap only pace changes, never position.
  z.onBind.push(({ rpg }) => z.listen('rpgRestored', () => {
    crosswind=0;
    calledWest = comparing = answering = heard = false;
    parkArrival = false;
    if (rpg.flag('kitewick_launch_ready') && !rpg.flag('kitewick_launched')) ready();
    else if(!rpg.flag('mossback_landed')){
      if(rpg.flag('mossback_called'))ready(STOP_UP-.006);
      else if(rpg.quests.progress('mq06'))ready(shoal);
      else if(rpg.quests.progress('mq03'))ready(lookout);
    }
  }));
  place(0);
  plat.sync(1 / 60, false);

  z.ticks.push((dt, ctx) => {
    const { rpg, player } = ctx;
    const called = rpg.flag('mossback_called') > 0;
    const everLanded = rpg.flag('mossback_landed') > 0;
    // he waits over the Great Updraft until the Warden has caught him once
    const holdUp = called && !everLanded;
    const listening = !everLanded && !called && !comparing && player.platform!==plat &&
      player.pos.y < 273 && !!rpg.quests.progress('mq06');
    // The herd call draws him above Goatfell while Tam fits the heart.
    // He drifts there until the red sails drive him on. No jump in
    // position at the conversation, and no delay to a rider on his back.
    // His next full stroke comes once the stern clears his jaw.
    // A summon or someone boarding him takes priority.
    crosswind=Math.max(0,crosswind-dt);
    const drifting=crosswind>0&&u>.535&&u<.63;
    const pausing = !everLanded && !called && !comparing && player.platform!==plat &&
      !rpg.happenings?.isActive('mossback_song') &&
      (drifting || !!rpg.quests.progress('mq02') || !!rpg.quests.progress('mq03'));
    if(listening||pausing)dwell=0;
    if (holdUp && dwell > 0 && Math.abs(u - STOP_UP) > 1e-6) dwell = 0;
    // Leaving Heights Dock on the homeward wind calls him over. The
    // usual lap goes on if the Warden leaves or catches him instead.
    // Never disturb a rider or take the first boarding stop away.
    const village = z.kitewick;
    // The return wind crosses his lap twice between Heights and the
    // Great Updraft. Keep him at the pier until the rider has passed
    // both crossings. A boat length of clearance before he gives chase.
    const coming = player.currentRiver === 'tides_home_wake' && player.pos.x < -8;
    const near = village && player.pos.distanceToSquared(village.node.position) < 108 * 108;
    const first = !rpg.flag('kitewick_launched') && everLanded;
    if (!village || holdUp || player.platform === plat || village.state.voyage ||
        (!comparing && (!first || (!near && !coming))) ||
        (village.state.phase !== 'moored' && !village.lifting)) {
      comparing = calledWest = answering = false;
    } else if (village.state.phase === 'moored' && first &&
        (coming || rpg.flag('kitewick_launch_ready') > 0) && u < restAt + .027) {
      calledWest = true;
    }

    const escort = calledWest && village && village.state.progress < .39;
    if (escort) dwell = 0;
    if (dwell > 0) {
      dwell -= dt;
    } else {
      const before = u;
      // he hurries to the updraft when called, and stretches out with a rider aboard who is not fighting (it is a long lap to the dock)
      let want = holdUp ? 2.2 : player.platform === plat && !rpg.inCombat ? 1.9 : 1;
      if(listening){
        // Keep swimming if the bell finds him just beyond the inlet.
        // Settle anywhere along the inlet, never snap backwards.
        const toInlet = u>=shoal&&u<.085 ? 0 : (shoal-u+1)%1;
        want = Math.min(2.64,toInlet*LAP/12);
      }
      if(pausing){
        const toLookout=u>=lookout&&u<lookout+.029 ? 0 : (lookout-u+1)%1;
        want=drifting?.16:Math.min(2.52,toLookout*LAP/12);
      }
      if (escort) {
        // He can beat the rider home but must let the town catch up.
        // Ease into a stop, then match the first bank by swimming
        // towards the bell. A pilot may wait at the lip indefinitely.
        const target = restAt + .023 * village.state.unfurl + .31 * village.state.progress;
        want = Math.min(2.78, Math.max(0, (target - u) * LAP / 8));
      }
      pace += (want - pace) * Math.min(1, dt * (escort ? 3.1 : .6));
      const speed = CRUISE * pace;
      u = (u + (speed * dt) / LAP) % 1;
      for (const stop of [STOP_DOCK, STOP_UP]) {
        if (escort || listening || pausing || (holdUp && stop === STOP_DOCK)) continue;
        const crossed = before < stop ? u >= stop && u - before < 0.5 : before > 0.9 && u >= stop && u < 0.5;
        if (crossed) {
          u = stop;
          dwell = stop === STOP_UP ? 26 : 34;
        }
      }
    }
    if (holdUp && Math.abs(u - STOP_UP) < 1e-6) dwell = Math.max(dwell, 1);
    tow.active = dwell > 0 && Math.abs(u - STOP_UP) < 1e-6 && rpg.unlocked('great_updraft');
    const singing = rpg.happenings?.isActive('mossback_song');
    if(holdUp&&!heard&&player.pos.distanceToSquared(node.position)<196**2){
      heard=true;
      if(!singing){
        node.localToWorld(_p.set(0,-16,51)).sub(player.pos);
        if (_p.lengthSq()>144) _p.normalize().multiplyScalar(12);
        audio.play('whale_answer',{pos:_p.add(player.pos),pitch:.879});
      }
    }
    const passing = escort && village.state.progress >= .09 && u > restAt;
    if (passing && !answering) {
      answering = true;
      puff = .53;
      if (!singing) {
        // The long note carries across the entire bay. Preserve the
        // bearing of the jaw but bring it inside the local sound field.
        node.localToWorld(_p.set(0, -12, 39)).sub(player.pos);
        if (_p.lengthSq() > 121) _p.normalize().multiplyScalar(11);
        audio.play('whale_answer', { pos: _p.add(player.pos) });
      }
    }
    song += ((singing || passing ? 1 : 0) - song) * Math.min(1, dt * 1.65);
    beat += dt * (.59 + .17 * pace + .08 * song);
    phrase -= dt;
    if (singing && phrase <= 0 && player.pos.distanceToSquared(node.position) < 170 * 170) {
      phrase = 11.6;
      audio.play('whale_song', { pos: node.position, volume: 1.19 });
    } else if (!singing) phrase = 0;
    place(z.time,player.pos);
    eyes(dt, z.time, player.pos);
    plat.sync(Math.max(dt, 1e-3));

    const on = player.platform === plat;
    // Grazing the shell leaves enough room to miss the meadow. Keep him at the updraft until that landing is earned.
    if (on && !landed && onMossbackMeadow(node.worldToLocal(_q.copy(player.pos)), 0.94)) {
      landed = true;
      parkArrival = holdUp && player.mode === 'board';
      if (!everLanded) bus.emit('questFlag', { flag: 'mossback_landed' });
      ctx.fx.ring(player.pos, 0.6, 7, 0.8, COL.cyan, 0.5);
    }
    // Wait for a neutral stick on the first landing. A rider who leaves the
    // back, steps off, or parks on her own has finished the approach.
    if (parkArrival && (!on || player.mode !== 'board' || player.boardHold || player.holdBoardOnDeck?.(1))) parkArrival = false;
    if (!on && landed && player.pos.distanceToSquared(node.position) > 70 * 70) landed = false;

    // the blowhole breathes; beside the dock it will throw you ashore
    const atDock = dwell > 0 && Math.abs(u - STOP_DOCK) < 1e-6;
    clock?.(u,atDock,dt);
    puff -= dt;
    blowCool = Math.max(0, blowCool - dt);
    node.localToWorld(_p.copy(blow));
    if (player.pos.distanceToSquared(_p) < 120 * 120 && puff <= 0) {
      puff = atDock ? 0.35 : 3.2;
      ctx.fx.burst(_q.copy(_p).setY(_p.y + 0.4), atDock ? 10 : 30, COL.cyan, atDock ? 9 : 14, 0.12, 1.1, -6);
      if (!atDock) ctx.fx.poof(_q.setY(_p.y + 3), 2.4);
    }
    const dock = atDock ? z.h.sites.get('heights_landing')?.pos : undefined;
    if (atDock && dock && blowCool <= 0 && !player.launched && (player.mode === 'foot' || player.mode === 'board')) {
      const dx = player.pos.x - _p.x;
      const dz = player.pos.z - _p.z;
      if (dx * dx + dz * dz < 2.2 * 2.2 && Math.abs(player.pos.y - _p.y) < 2.4) {
        blowCool = 3;
        player.rideGust(dock, 12, 2.8);
        ctx.fx.ring(_p, 0.8, 7, 0.6, COL.cyan, 0.6);
        ctx.fx.burst(_p, 40, COL.cyan, 16, 0.12, 0.9, -8);
      }
    }
    gills(atDock, puff, blowCool);
  });
}
