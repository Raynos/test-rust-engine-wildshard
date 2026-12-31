// Scripted world: registers every fixed interactable (quest objects, rest points, shop counters,
// the bounty board, dungeon hand-offs, found-quest triggers), and plays the world side of story
// cues and happenings (spire charging and ignition, quakes, the Glassfall seeds).

import * as THREE from 'three';
import { G } from '../core/g.ts';
import type { CombatApi } from '../../cuts/types.ts';
import { findOpenGround, onTerrain } from '../core/openGround.ts';
import type { Spot } from '../core/openGround.ts';
import { circuitPoint, CORE_DURATION, LEVER_DURATION } from '../world/glassCircuit.ts';
import { SPIRE_PLATFORM_RISE } from '../world/spireAccess.ts';
import { ERG_KEYWAY, POI, SPIRE_IDS } from '../world/zone.ts';
import { GLASSFALL_LINE, GLASSFALL_PAN } from '../quests/content/happenings.ts';
import { isPulpitHoistStop } from '../world/pulpitHoist.ts';
import { ERG_HAULWAY } from '../world/ergHaulway.ts';
import { saveGame } from '../rpg/save.ts';
import { LOST_CAMELS } from '../mounts/data.ts';
import type { Interactables, InteractDef } from './interact.ts';
import type { QuestGate } from './questGate.ts';
import type { Weather } from './weather.ts';
import type { Discovery } from './discovery.ts';
import { PulpitHoist } from './pulpitHoist.ts';
import { BOARD_SITE, DUNGEON_SITES, ERG_REST, FOUND_SITES, QUEST_SITES, REST_SITES, SHOP_SITES, UZUR_SCOUT } from './sites.ts';
import type { SiteDef } from './sites.ts';
import { NPC } from '../world/cast.ts';
import { groundY, hasItem, settle } from './util.ts';

const NETTLE_LOAD = { x: -27, z: -1 };
const GLASS_SITE = POI.spire_glass;
type LessonAnchor = { id: string; pos: THREE.Vector3; label: string; catch: () => boolean; available?: () => boolean; radius?: number; range?: number };
const combatWithLessons = () => G.combat as CombatApi & { addAnchor?: (anchor: LessonAnchor) => () => void };
const STRIKE_RADIUS = 2.75;
const STRIKE_WARNING = 1.45;

interface Seed {
  id: string;
  x: number;
  z: number;
  at: number;
  warned: boolean;
  live: boolean;
  harvested: boolean;
}

export class WorldScript {
  readonly pulpitHoist: PulpitHoist;
  /** Story props and their physical attachment points, read by traversal and presentation. */
  readonly lesson = { load: { pos: new THREE.Vector3(), active: false, caught: false, age: 0 }, foundationExposed: false };
  private readonly contact = new THREE.Vector3();
  readonly conduction = { active: false, age: 0, from: new THREE.Vector3(), to: new THREE.Vector3() };
  readonly barbNests = [
    { id: 'rib_nest_west', x: -155, z: -160 },
    { id: 'rib_nest_eye', x: -170, z: -171 },
    { id: 'rib_nest_spine', x: -139, z: -162 },
  ];
  private detachLoad: (() => void) | null = null;
  private strikeQueued = false;
  private loadAge = 0;

  /** The happening running now, for props (roadblock, glass seeds, smoke). */
  happening: { id: string; x: number; z: number } | null = null;
  private seeds: Seed[] = [];
  private seedT = 0;
  private chargeT = 0;
  private charging: string | null = null;
  private scoutFade = 0;
  private offs: (() => void)[] = [];

  private interact: Interactables;
  private gate: QuestGate;
  private weather: Weather;
  private discovery: Discovery;
  constructor(
    interact: Interactables,
    gate: QuestGate,
    weather: Weather,
    discovery: Discovery,
  ) { this.interact = interact; this.gate = gate; this.weather = weather; this.discovery = discovery;
    this.registerAll();
    this.registerLessons();
    this.pulpitHoist = new PulpitHoist(interact);
    const ev = G.events;
    if (!ev) return;
    this.offs.push(ev.on('story:cue', (p) => this.onCue(p.id, p.arg)));
    this.offs.push(ev.on('world:interact', ({ id }) => {
      const step = G.quests?.currentStep('main_03_first_voice')?.id;
      if (id === 'erg_foundation' && (step === 'spire_fight' || step === 'light')) this.exposeFoundation();
    }));
    this.offs.push(ev.on('world:spire', (p) => this.onSpire(p.id, p.lit)));
    this.offs.push(ev.on('world:happening', (p) => this.onHappening(p.id, p.phase)));
  }

  dispose(): void {
    this.detachLoad?.();
    if (this.seeds.length) this.endGlassfall();
    for (const f of this.offs) f();
    this.offs.length = 0;
  }

  // -------------------------------------------------------------------------------------------
  // Registration
  // -------------------------------------------------------------------------------------------

  private site(s: SiteDef, extra: Partial<InteractDef> = {}): void {
    let x = s.x, z = s.z;
    if (s.settle) {
      const p = settle(x, z, s.settle);
      x = p.x;
      z = p.z;
    }
    const gate = this.gate;
    const id = s.id;
    const item = s.item;
    const starts = s.starts;
    const gated = s.gate !== 'none';
    const enabled = extra.enabled ?? (starts
      ? () => !!G.quests?.canStart?.(starts)
      : gated
        ? (item ? () => gate.wants(id) && hasItem(item) : () => gate.wants(id))
        : undefined);
    this.interact.add({
      id, kind: s.kind, x, z, y: s.y, radius: s.r ?? 2.4, prompt: s.prompt, group: gated ? 'quest' : 'world',
      enabled, emit: extra.emit,
      onUse: extra.onUse ?? (() => this.onUseSite(s, x, z)),
    });
  }

  private registerAll(): void {
    for (const s of QUEST_SITES) {
      if (s.id === 'nettle_load') {
        this.site(s, { enabled: () => this.gate.wants(s.id) && !combatWithLessons()?.addAnchor, onUse: () => this.catchLoad(false) });
      } else if (s.id === 'erg_foundation') {
        this.site(s, {
          enabled: () => this.gate.wants(s.id) && !!G.quests?.objectiveDone('main_03_first_voice', 1),
          onUse: () => { this.exposeFoundation(); return true; },
        });
      } else if (s.id === 'sleeper_crown') {
        this.site(s, { enabled: () => {
          if (!hasItem('signal_heart')) return false;
          const memory = G.trials?.current;
          return memory ? memory.fight === 'uzur' && memory.stage === 'fight' && !!G.uzur?.crownReachable?.() : this.gate.wants(s.id);
        } });
      } else if (s.id === 'uc_mural') {
        this.site(s, { emit: false, enabled: () => this.gate.wants(s.id) || !!G.story?.has('truth_known'), onUse: () => this.readMural() });
      } else this.site(s);
    }
    for (const s of FOUND_SITES) this.site(s);
    this.interact.add({
      ...ERG_HAULWAY.tally, kind: 'read', group: 'world', radius: 2.4, prompt: 'Read the haulers’ tally', emit: false,
      enabled: () => !G.combat?.inCombat,
      onUse: () => !!G.dialog?.startLocal('erg_haulers_tally', 'The Haulers’ Tally', 'South face of the Erg',
        'Lifted twelve clappers before the wind turned. Keep the mended sling on the middle hook. If you hear the thirteenth clapper in the wash, leave it. We paid for the last one with a broken leg.',
        [{ text: 'Leave the tally.' }]),
    });
    for (const s of REST_SITES) {
      if (s.id === ERG_REST.id) this.site(s, { enabled: () => this.canRestAtErg() });
      else if (isPulpitHoistStop(s.id)) this.site(s, { enabled: () => false });
      else this.site(s);
    }
    for (const s of DUNGEON_SITES) {
      if (s.kind === 'dungeon_enter') {
        this.site(s, {
          enabled: () => !!G.story?.has?.('sink_open'),
          onUse: () => { G.dungeon?.enter?.(); },
        });
      } else this.site(s, { onUse: () => { G.dungeon?.exit?.(); } });
    }
    const sink = DUNGEON_SITES[0];
    this.interact.add({ id: 'sink_resume', kind: 'dungeon_resume', group: 'world', x: sink.x + 2.2, z: sink.z, radius: 4.6,
      prompt: 'Return to the reached Undercroft landing',
      enabled: () => !!G.dungeon?.resumePoint?.(), onUse: () => !!G.dungeon?.resume?.(),
    });
    this.interact.add({ id: 'retry_dry_run', kind: 'race', group: 'quest', x: 19, z: 4, radius: 3.4, prompt: 'Retry the Dry Run already mounted',
      enabled: () => G.quests?.currentStep('side_dry_run')?.id === 'mount' && !!G.story?.has('dry_run_retry') && !!G.camels?.restartRace,
      onUse: () => !!G.journey?.retryRace(),
    });
    this.interact.add({ id: 'uzur_scout_line', kind: 'route', group: 'world', ...UZUR_SCOUT, prompt: 'Follow Rahe’s scout back to Uzur-Tor',
      enabled: () => this.canReturnToUzur && this.scoutFade === 0, onUse: () => this.followScout(),
    });
    this.interact.add({ id: 'onnoway_rubbing', kind: 'memory', group: 'world', x: -14.8, z: -6.8, radius: 2.8, prompt: 'Read Onnoway’s new wall',
      enabled: () => !!G.story?.has('game_complete') && !G.trials?.current, onUse: () => !!G.trials?.menu?.(),
    });
    this.site(BOARD_SITE, { onUse: () => { G.dialog?.start?.('board'); } });
    // Counters stand at the vendor's right hand, so facing picks between counter and vendor.
    for (const sh of SHOP_SITES) {
      const n = NPC[sh.npc];
      if (!n) continue;
      const rx = Math.cos(n.yaw), rz = -Math.sin(n.yaw);
      const fx = -Math.sin(n.yaw), fz = -Math.cos(n.yaw);
      const shop = sh.shop;
      this.interact.add({
        id: `shop_${shop}`, kind: 'shop', group: 'world', x: n.x + rx * 1.8 + fx * 0.8, z: n.z + rz * 1.8 + fz * 0.8, radius: 2.2,
        prompt: `Trade: ${sh.name}`,
        onUse: () => { G.events?.emit('shop:open', { shop }); },
      });
    }
    // Imra's lost camels are found through the mount system; stand-ins only when it is missing.
    if (!G.camels) {
      for (const l of LOST_CAMELS) this.site({ id: l.id, kind: 'camel', prompt: `Calm ${l.name}`, x: l.x, z: l.z, r: 3 });
    }
  }

  get canReturnToUzur(): boolean {
    const step = G.quests?.currentStep('main_10_long_signal')?.id;
    return ['legs', 'chest', 'crown'].includes(step) && !!G.uzur?.canResumeAtEdge && !G.trials?.current;
  }

  get ergRestReached(): boolean {
    const q = G.quests;
    const id = 'main_03_first_voice';
    const step = q?.currentStep(id)?.id;
    return !!q?.isDone(id) || step === 'light' || step === 'report' || (step === 'spire_fight' && q.objectiveDone(id, 0));
  }

  private canRestAtErg(): boolean {
    if (!this.ergRestReached || G.combat?.inCombat || G.threats?.count || G.trials?.current) return false;
    const { x, z } = ERG_REST;
    const y = groundY(x, z);
    return !(G.actors?.inRadius?.(x, z, 19, (a: any) => a.faction === 'hostile' && a.alive && Math.abs(a.pos.y - y) < 8).length);
  }

  private followScout(): boolean {
    if (!this.canReturnToUzur || this.scoutFade > 0) return false;
    this.scoutFade = 0.46;
    G.events?.emit('ui:fade', { to: 1, dur: 0.4 });
    return true;
  }

  private scoutReturn(dt: number): void {
    if (this.scoutFade === 0) return;
    this.scoutFade = Math.max(0, this.scoutFade - dt);
    if (this.scoutFade > 0) return;
    const m = G.motor;
    const stillWaiting = !!m && m.grounded && Math.hypot(m.pos.x - UZUR_SCOUT.x, m.pos.z - UZUR_SCOUT.z) < 4.2;
    const edge = stillWaiting && this.canReturnToUzur && G.uzur.approachSpot();
    if (edge) {
      m.teleport(edge.x, edge.y, edge.z, edge.yaw);
      G.cam?.snap?.(edge.viewYaw, edge.pitch);
      G.events?.emit('story:cue', { id: 'uzur_scout_return' });
    } else if (stillWaiting) {
      G.events?.emit('ui:toast', { text: 'The scout is waiting for a clear approach.', kind: 'warn' });
    }
    G.events?.emit('ui:fade', { to: 0, dur: 0.56 });
  }

  private readMural(): boolean {
    const finish = () => {
      if (this.gate.wants('uc_mural')) G.events?.emit('world:interact', { id: 'uc_mural', kind: 'read' });
    };
    if (G.dialog?.startLocal) {
      return G.dialog.startLocal('uc_mural', 'The Great Mural', 'Under the Choir',
        'The four figures on the heights turn toward a mountain with closed eyes. Below them, a fifth figure holds a Heart in a cradle. The Singers gather along its shore. In the last panel, the cradle is empty and the mountain opens its eyes.',
        [{ text: 'The spires sang to the mountain.', tag: 'quest', run: finish }]);
    }
    finish();
    return true;
  }

  private onUseSite(s: SiteDef, x: number, z: number): boolean {
    if (s.setFlag) G.story?.set?.(s.setFlag, true);
    const y = s.y ?? groundY(x, z);
    const fx = (kind: string, scale = 1, dy = 1) => G.events?.emit('fx:spawn', { kind, x, y: y + dy, z, scale });
    switch (s.kind) {
      case 'bed': case 'campfire': return (s.id !== ERG_REST.id || this.canRestAtErg()) && this.rest(x, z);
      case 'spire':
        if (s.id === 'spire_glass') {
          G.story?.set('glass_key_placed');
          fx('signal', 0.7, 1.25);
        } else fx('signal', 2, 3);
        break;
      case 'spire_conductor':
        G.story?.set(`set:${s.id}`);
        this.conduction.from.set(x, y + 1.2, z);
        this.conduction.to.set(GLASS_SITE.x, groundY(GLASS_SITE.x, GLASS_SITE.z) + 3.03, GLASS_SITE.z);
        this.conduction.active = true;
        this.conduction.age = 0;
        fx('spark', 1.2, 1.2);
        break;
      case 'take': case 'cut': case 'harvest': fx('pickup', 1, 0.6); break;
      case 'burn': fx('ember', 2, 2); fx('explosion', 0.6, 1); break;
      case 'caller': fx('dust_ring', 1.5, 0.1); G.events?.emit('camera:shake', { amount: 0.15, duration: 0.5 }); break;
      case 'chime': fx('signal', 0.6, 1.2); break;
      case 'cache': fx('pickup', 1.2, 0.5); break;
      case 'gate': fx('stone_chips', 1, 1.2); break;
      default: break;
    }
    return true;
  }

  private registerLessons(): void {
    for (const nest of this.barbNests) {
      const p = settle(nest.x, nest.z, 7);
      nest.x = p.x;
      nest.z = p.z;
      const y = groundY(nest.x, nest.z);
      this.interact.add({ ...nest, y, radius: 2.8, kind: 'harvest', group: 'quest', prompt: 'Take a barb from the nest',
        enabled: () => G.quests?.currentStep('main_04_bones')?.id === 'barbs' && !G.story?.has(`picked:${nest.id}`) && (G.rpg?.countItem('singer_barb') ?? 0) < 6,
        onUse: () => {
          if (!G.rpg?.addItem('singer_barb', 1)) return false;
          G.story?.set(`picked:${nest.id}`);
          G.events?.emit('story:cue', { id: 'rib_nest_taken', arg: nest.id });
          return true;
        },
      });
    }
    for (const [index, side] of ['west', 'east', 'south'].entries()) {
      const s = QUEST_SITES.find((s) => s.id === `glass_conductor_${index + 1}`)!;
      this.interact.add({ id: `ground_${side}_conductor`, kind: 'ground_conductor', group: 'quest', x: s.x, z: s.z, radius: 3.1,
        prompt: `Ground the ${side} conductor`,
        enabled: () => this.canGround(),
        onUse: () => {
          if (!this.canGround()) return false;
          G.story.set('glass_grounded_via', index + 1);
          this.beginConduction(index + 1);
          return true;
        },
      });
    }
  }

  private canGround(): boolean {
    return G.quests?.currentStep('main_06_third_voice')?.id === 'strike' &&
      !!G.story?.has('glass_key_placed') && !G.story?.has('glass_grounded_via') && !G.story?.has('glass_grounded');
  }

  private catchLoad(emitInteract: boolean): boolean {
    if (!this.gate.wants('nettle_load') || this.lesson.load.caught) return false;
    this.lesson.load.caught = true;
    this.lesson.load.age = 0;
    G.story?.set('nettle_load_caught');
    const p = this.lesson.load.pos;
    G.events?.emit('fx:spawn', { kind: 'pickup', x: p.x, y: p.y, z: p.z, scale: 0.5 });
    if (emitInteract) G.events?.emit('world:interact', { id: 'nettle_load', kind: 'lash_load' });
    return true;
  }

  private exposeFoundation(): void {
    if (G.story?.has('erg_foundation_exposed')) return;
    this.lesson.foundationExposed = true;
    G.story?.set('erg_foundation_exposed');
    const { x, z } = ERG_KEYWAY.pry;
    const p = POI.spire_erg;
    const y = Math.max(groundY(p.x,p.z) + SPIRE_PLATFORM_RISE, groundY(x,z));
    G.events?.emit('fx:spawn', { kind: 'sand_burst', x, y, z, scale: 0.52, dx: 0.3, dy: 0.72, dz: 0.625 });
    G.events?.emit('story:cue', { id: 'erg_foundation_exposed' });
  }

  private beginConduction(via: number): void {
    if (this.strikeQueued) return;
    this.strikeQueued = true;
    const c = QUEST_SITES.find((s) => s.id === `glass_conductor_${via}`) ?? QUEST_SITES.find((s) => s.id === 'glass_conductor_3')!;
    this.conduction.from.set(c.x, groundY(c.x, c.z) + 1.6, c.z);
    this.conduction.to.set(GLASS_SITE.x, groundY(GLASS_SITE.x, GLASS_SITE.z) + 3.03, GLASS_SITE.z);
    this.conduction.active = true;
    this.conduction.age = 0;
    G.events?.emit('story:cue', { id: 'glass_conduction' });
  }

  private updateLessons(dt: number): void {
    const load = this.lesson.load;
    const wants = this.gate.wants('nettle_load');
    load.caught = !!G.story?.has('nettle_load_caught');
    load.active = wants || load.caught;
    if (load.active) {
      this.loadAge += dt;
      load.age += dt;
      const t = this.loadAge % 5;
      const fall = Math.min(0.72, Math.max(0, t - 1.8) ** 2 * 0.34);
      load.pos.set(NETTLE_LOAD.x + Math.sin(this.loadAge * 3) * 0.13, groundY(NETTLE_LOAD.x, NETTLE_LOAD.z) + (load.caught ? 0.95 : 2.35 - fall), NETTLE_LOAD.z);
    }
    const combat = combatWithLessons();
    if (wants && !this.detachLoad && combat?.addAnchor) {
      this.detachLoad = combat.addAnchor({ id: 'nettle_load', pos: load.pos, label: 'Catch Nettle’s load', available: () => this.gate.wants('nettle_load'), radius: 0.72, range: 13, catch: () => this.catchLoad(true) });
    } else if (!wants && this.detachLoad) {
      this.detachLoad();
      this.detachLoad = null;
    }
    this.lesson.foundationExposed = !!G.story?.has('erg_foundation_exposed') || !!G.story?.has('spire_lit:spire_erg');
    const stillWaiting = G.quests?.currentStep('main_06_third_voice')?.id === 'strike' && G.story?.has('glass_key_placed') && !G.story?.has('glass_grounded');
    const branch = Number(G.story?.get('glass_grounded_via')) || 0;
    if (stillWaiting && branch && !this.strikeQueued) this.beginConduction(branch);
    if (!this.conduction.active) return;
    this.conduction.age += dt;
    const duration=this.strikeQueued ? LEVER_DURATION : CORE_DURATION;
    if (this.conduction.age > duration) {
      this.conduction.active = false;
      if (stillWaiting && this.strikeQueued) {
        const p = this.conduction.from;
        this.weather.strike(p.x, p.z, true);
        this.poiFx('spire_glass', 'signal', 2.5, 3);
        this.strikeQueued = false;
        G.story?.set('glass_grounded');
      } else this.strikeQueued = false;
      return;
    }
    const t = this.conduction.age / duration;
    if (Math.floor(this.conduction.age * 10) !== Math.floor((this.conduction.age - dt) * 10)) {
      const {x,y,z}=circuitPoint(this.contact,this.conduction,t);
      G.events?.emit('fx:spawn', { kind: 'spark', x, y, z, scale: 0.65, color: 0x9bd4fe });
    }
  }

  /** Rest: full health and waterskin, save, and (via world:interact kind) the respawn point. */
  rest(x: number, z: number): boolean {
    const r = G.rpg;
    if (r) {
      if (typeof r.setHp === 'function') r.setHp(r.maxHp);
      r.refillWaterskin?.();
      G.events?.emit('rpg:stats', {});
    }
    G.events?.emit('fx:spawn', { kind: 'heal', x, y: groundY(x, z) + 1, z });
    // Save after the respawn point moves (world:interact is emitted after onUse returns).
    queueMicrotask(() => {
      const saved = saveGame();
      G.events?.emit('ui:toast', {
        text: saved ? 'Water and wounds seen to. Game saved.' : 'Water and wounds seen to. This rest is available for this session.',
        kind: saved ? 'info' : 'warn',
      });
    });
    return true;
  }

  // -------------------------------------------------------------------------------------------
  // Story cues
  // -------------------------------------------------------------------------------------------

  private poiFx(poi: string, kind: string, scale: number, dy = 2): void {
    const p = POI[poi];
    if (p) G.events?.emit('fx:spawn', { kind, x: p.x, y: groundY(p.x, p.z) + dy, z: p.z, scale });
  }

  private shake(amount: number, duration: number): void {
    G.events?.emit('camera:shake', { amount, duration });
  }

  private onCue(id: string, arg?: string): void {
    if (id.startsWith('spire_charge:')) {
      this.charging = id.slice('spire_charge:'.length);
      this.chargeT = 0;
      this.poiFx(this.charging, 'signal', 1.5, 4);
      return;
    }
    switch (id) {
      case 'watchpost_view':
        // Four dark needles on the horizon: they go on the map.
        for (const s of SPIRE_IDS) { const p = POI[s]; if (p) this.discovery.reveal(p.x, p.z, 30); }
        break;
      case 'first_sight': {
        const p = POI.first_sight;
        this.weather.lock('dawn', 13);
        this.discovery.reveal(p.x, p.z - 60, 150);
        break;
      }
      case 'lightning_strike': {
        const p = POI[arg ?? 'spire_glass'] ?? POI.spire_glass;
        this.weather.strike(p.x, p.z, true);
        this.shake(0.6, 0.8);
        break;
      }
      case 'four_voices':
        for (const s of SPIRE_IDS) this.poiFx(s, 'signal', 3, 20);
        this.shake(0.3, 1.5);
        break;
      case 'sink_opens':
        this.poiFx('the_sink','sink_draw',1,0);
        this.shake(0.5, 2.5);
        break;
      case 'undercroft_quake':
        this.shake(0.7, 4);
        break;
      case 'sleeper_wakes':
        this.shake(1, 5);
        this.poiFx('the_sleeper', 'sand_burst', 8, 0);
        break;
      case 'marrow_lee': case 'marrow_notch': case 'marrow_wings': {
        const [x, z] = (arg ?? '').split(',').map(Number);
        if (!Number.isFinite(x) || !Number.isFinite(z)) break;
        const y = groundY(x, z);
        G.events?.emit('fx:spawn', { kind: id === 'marrow_wings' ? 'signal' : 'sand_puff', x, y: y + (id === 'marrow_wings' ? 7 : 0.5), z, scale: 0.85 });
        break;
      }
      case 'mountain_breath':
        if (G.story?.has('sleeper_defeated')) { this.poiFx('listeners', 'sand_puff', 0.8, 0); break; }
        this.shake(0.35, 3);
        this.poiFx('listeners', 'signal', 1.5, 2);
        break;
      case 'banner_burns': {
        const s = QUEST_SITES.find((q) => q.id === 'kestrel_banner')!;
        G.events?.emit('fx:spawn', { kind: 'ember', x: s.x, y: groundY(s.x, s.z) + 4, z: s.z, scale: 3 });
        break;
      }
      case 'pulpit_gate_open':
        G.story?.set?.('pulpit_gate_open', true);
        break;
      default:
        break;
    }
  }

  private onSpire(id: string, lit: boolean): void {
    if (!lit) return;
    if (this.charging === id) this.charging = null;
    this.poiFx(id, 'signal', 4, 6);
    this.poiFx(id, 'shock', 2, 0);
    this.shake(0.45, 1.2);
    const p = POI[id];
    if (p) this.discovery.reveal(p.x, p.z, 60);
  }

  // -------------------------------------------------------------------------------------------
  // Happenings
  // -------------------------------------------------------------------------------------------

  private onHappening(id: string, phase: 'start' | 'end' | 'fail'): void {
    if (phase === 'start') {
      const a = G.happenings?.active;
      const site = a?.site ?? (G.motor ? { x: G.motor.pos.x, z: G.motor.pos.z } : { x: 0, z: 0 });
      this.happening = { id, x: site.x, z: site.z };
      if (id === 'glassfall') this.startGlassfall(site.x, site.z);
    } else {
      this.happening = null;
      if (id === 'glassfall') this.endGlassfall();
    }
  }

  /** Lightning seeds glass on the salt around the site, one strike at a time. */
  private startGlassfall(x: number, z: number): void {
    this.endGlassfall();
    this.weather.strikeSite = { x, z };
    for (const [i, anchor] of GLASSFALL_LINE.entries()) {
      const sx = x + anchor.x - GLASSFALL_PAN.x, sz = z + anchor.z - GLASSFALL_PAN.z;
      const onSalt = (p: Spot) => onTerrain(p) && G.terrain?.surfaceAt(p.x, p.z) === 'salt' &&
        this.seeds.every(s => Math.hypot(s.x - p.x, s.z - p.z) > STRIKE_RADIUS * 2);
      const point = G.physics ? findOpenGround(sx, groundY(sx, sz), sz, 4.5, 0, onSalt) : { x: sx, z: sz };
      if (point) this.seeds.push({ id: `glassfall_seed_${i + 1}`, x: point.x, z: point.z, at: 2.8 + i * 4.5,
        warned: false, live: false, harvested: false });
    }
    this.seedT = 0;
  }

  private endGlassfall(): void {
    for (const s of this.seeds) this.interact.remove(s.id);
    this.seeds.length = 0;
    this.weather.strikeSite = null;
  }

  private updateGlassfall(dt: number): void {
    if (this.seeds.length && G.happenings?.active?.id !== 'glassfall') { this.endGlassfall(); return; }
    const s = this.seeds.find(seed => !seed.live);
    if (!s) return;
    const events = G.events;
    if (G.happenings?.frozen) { s.warned = false; return; }
    this.seedT += dt;
    if (!s.warned) {
      if (s.at - this.seedT > STRIKE_WARNING) return;
      s.warned = true;
      s.at = this.seedT + STRIKE_WARNING;
      events?.emit('fx:telegraph', { shape: 'circle', x: s.x, z: s.z, r: STRIKE_RADIUS, dur: STRIKE_WARNING });
      return;
    }
    if (this.seedT < s.at) return;
    s.live = true;
    const y = groundY(s.x, s.z);
    this.weather.strike(s.x, s.z, false);
    events?.emit('fx:spawn', { kind: 'glass_shards', x: s.x, y: y + 0.5, z: s.z, scale: 1.4 });
    const motor = G.motor, player = G.player;
    if (player?.alive && motor && !motor.invulnerable && Math.abs(motor.pos.y - y) < 3 &&
      Math.hypot(motor.pos.x - s.x, motor.pos.z - s.z) < STRIKE_RADIUS) {
      player.takeDamage({ attacker: null, kind: 'shock', amount: Math.round(player.maxHp * 0.18), premitigated: true });
    }
    // A strike can end the event on a lethal hit. In that case its remaining glass is aftermath.
    if (!this.seeds.includes(s)) return;
    const sid = s.id;
    this.interact.add({
      id: sid, kind: 'harvest', group: 'happening', x: s.x, z: s.z, radius: 2.4, prompt: 'Harvest the lightning-glass',
      enabled: () => !G.happenings?.frozen && this.gate.wants(sid), once: true,
      onUse: () => {
        if (G.happenings?.frozen || s.harvested || !this.gate.wants(sid)) return false;
        s.harvested = true;
        events?.emit('fx:spawn', { kind: 'glass_shards', x: s.x, y: y + 0.5, z: s.z });
        return true;
      },
    });
  }

  update(dt: number): void {
    this.pulpitHoist.update(dt);
    this.scoutReturn(dt);
    this.updateLessons(dt);
    this.updateGlassfall(dt);
    // The Marrow Spire hums while it is held.
    if (this.charging) {
      this.chargeT += dt;
      if (this.chargeT >= 2.5) {
        this.chargeT = 0;
        this.poiFx(this.charging, 'signal', 1.2, 3 + Math.random() * 12);
      }
    }
  }

  /** Glassfall seeds currently on the ground (props agent / tests). */
  get glassSeeds(): readonly Seed[] {
    return this.seeds;
  }
}
