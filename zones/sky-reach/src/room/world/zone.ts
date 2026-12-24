/**
 * The hand-made zone: every gate, village, bridge, shrine and person,
 * placed on the islands the layout grew. Build before the world is dressed
 * so flora keeps clear of what stands here.
 */
import { aside, crossesRoad, travel } from '../../travel.ts';
import { buildSkyRoads } from '../../sky-roads.ts';
import { kindle } from './hearth.ts';
import { Group, Mesh, Vector3 } from 'three';
import type { BufferGeometry, Object3D, Scene } from 'three';
import { growLeaves } from '../render/canopy.ts';
import { bus } from '../../cuts/events.ts';
import type { GameEvents } from '../../cuts/types.ts';
import type { Combat } from '../../cuts/types.ts';
import { practiceKitePosition } from '../game/combat/practiceKites.ts';
import type { PracticeKite } from '../game/combat/practiceKites.ts';
import { QUESTS } from '../../cuts/quests.ts';
import type { Rpg } from '../../cuts/types.ts';
import { COL } from '../../cuts/fx.ts';
import type { Fx } from '../../cuts/types.ts';
import { fitVent } from './rootvault/vent.ts';
import { gustDrop } from '../player/gustDrop.ts';
import type { BrisaRescueMotion } from '../game/director/brisaRescueMotion.ts';
import type { OdaJourney } from '../../cuts/types.ts';
import type { Player } from '../../cuts/types.ts';
import type { MovingPlatform, Physics } from '../../cuts/types.ts';
import { G } from '../../cuts/solids.ts';
import { LAYER_SHADOW } from '../../cuts/engine.ts';
import { propMaterial, propMaterialDouble } from '../render/materials.ts';
import { Rng } from '../util/rng.ts';
import type { Flows } from './flow.ts';
import type { Island } from './island.ts';
import { C, Kit } from './kit.ts';
import { SceneryBuilder } from './skyline.ts';
import { stageIslandArt, stageMobileArt } from './artDistance.ts';
import { buildWindShrine } from './kitewick/shrine.ts';
import { practiceBird } from './kitewick/practiceBird.ts';
import { fitSpan } from './trails/landings.ts';
import { buildWestgate } from './kitewick/westgate.ts';
import { Lamps } from '../render/lamps.ts';
import { NpcActors } from '../../cuts/npcs.ts';
import type { Sites } from './sites.ts';
import { glowBridge, haloMesh, ropeBridge, updateWind, updraftVisual, windRiverVisual, softLights } from './skyways.ts';
import type { WindVisual } from './skyways.ts';
import type { World } from './world.ts';
import type { GlowStrip } from './trails/glowStrip.ts';
import { lightway } from './trails/lightway.ts';
import { buildCrown } from './zoneCrown.ts';
import { buildDeep } from './zoneDeep.ts';
import { buildExtras } from './zoneExtras.ts';
import { buildHeights } from './zoneHigh.ts';
import { buildMovers } from './zoneMovers.ts';
import { buildRoadTier } from './zoneRoad.ts';
import { Ways } from './ways.ts';
import type { KitewickJourney } from './kitewickJourney.ts';
import { OrchardRun } from './orchardRun.ts';
import { WindRoads } from './windRoads.ts';

export interface ZoneHost {
  scene: Scene;
  world: World;
  physics: Physics;
  sites: Sites;
  flows: Flows;
}

/** Live systems the zone talks to once the game exists. */
export interface ZoneCtx {
  player: Player;
  combat: Combat;
  rpg: Rpg;
  fx: Fx;
}

/** What a builder knows about a way's ends and gate (anything left out is found from the world). */
export interface WayOpts {
  /** Place of the entry end / the exit end (island, floor or mover id; null = open sky). */
  from?: string | null;
  to?: string | null;
  /** What opens it, when the story gates it (unlock id, or `quest:<id>`). */
  gate?: string;
  /** Way id (defaults to the wind's id, or one made from the ends). */
  id?: string;
  /** Label noun when the kind's own does not fit. */
  noun?: string;
  /** Physical and route availability for a story vent. */
  open?: () => boolean;
  /** Horizontal guide outside a diving vent's deck. */
  bend?: Vector3;
  /** A local air current can move the rider without joining route destinations. */
  local?: boolean;
}

interface Vent {
  bend?: Vector3;
  pos: Vector3;
  to: Vector3;
  h: number;
  dur: number;
  cool: number;
  open?: () => boolean;
}

interface Target extends PracticeKite {
  node: Object3D;
  pos: Vector3;
  t: number;
}

export const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
export const TAU = Math.PI * 2;
const _a = new Vector3();
const _glowEdge = new Vector3();
const _glowNear = new Vector3();
const _glowOffset = new Vector3();

/**
 * Loose pieces move by their node's transform, so the usual frustum test works
 * on them; pad the bounds for the wind sway the prop shader adds to cloth and leaves.
 */
function padBounds(geo: BufferGeometry): BufferGeometry {
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  geo.boundingSphere!.radius += 3;
  return geo;
}

export class Zone {
  readonly npcs: NpcActors;
  readonly lamps = new Lamps();
  readonly winds = new Map<string, WindVisual>();
  /** Every way across, recorded by the builders below (see ways.ts). */
  readonly ways: Ways;
  kitewick: KitewickJourney | null = null;
  brisaRescue: BrisaRescueMotion | null = null;
  odaJourney: OdaJourney | null = null;
  orchardRun!: OrchardRun;
  readonly windRoads = new WindRoads(this);
  private kits = new Map<string, Kit>();
  readonly rng = new Rng(90210);
  readonly windmills: Object3D[] = [];
  /** Loose things that turn slowly and bob (chimes, relics). */
  readonly spin: Object3D[] = [];
  /** Fake local light (see softLights). */
  readonly pools: { pos: Vector3; r: number; color: number; power?: number }[] = [];
  readonly shafts: { top: Vector3; height: number; rTop: number; rBot: number; color: number; power?: number }[] = [];
  readonly onBind: ((ctx: ZoneCtx) => void)[] = [];
  /** Start point of a new game. */
  readonly start = new Vector3();
  startYaw = Math.PI / 2;
  ctx: ZoneCtx | null = null;
  private vents: Vent[] = [];
  private readonly disposers: (() => void)[] = [];
  private targets: Target[] = [];
  readonly glowStrips: GlowStrip[] = [];
  private glowLines: Vector3[][] = [];
  /** Per-frame hooks from the bigger pieces (movers, dungeons). */
  readonly ticks: ((dt: number, ctx: ZoneCtx) => void)[] = [];
  time = 0;

  readonly h: ZoneHost;
  constructor(h: ZoneHost) { this.h = h;
    this.npcs = new NpcActors(h.scene, h.sites, () => this.kitewick, () => this.ctx?.rpg);
    this.ways = new Ways(h.world.islands);
  }

  // ───────────────────────── helpers ─────────────────────────

  isl(id: string): Island {
    const i = this.h.world.byId.get(id);
    if (!i) throw new Error(`no island ${id}`);
    return i;
  }

  /** Kit for an island's structures (one mesh per island, so it culls). */
  kit(id: string): Kit {
    let k = this.kits.get(id);
    if (!k) this.kits.set(id, (k = new Kit(new SceneryBuilder())));
    return k;
  }

  /** World point on an island from local coords (y on the ground). */
  pt(id: string, lx: number, lz: number, lift = 0): Vector3 {
    const i = this.isl(id);
    const [x, z] = aside(id, i.def.x + lx, i.def.z + lz);
    return V(x, (i.topY(x, z) ?? i.def.y) + lift, z);
  }

  /** Begin a piece on an island at local coords; keeps flora `clear` metres away. */
  put(id: string, lx: number, lz: number, yaw = 0, clear = 0, lift = 0): Kit {
    const p = this.pt(id, lx, lz, lift);
    if (clear > 0) this.h.world.addClearing(id, p.x, p.z, clear);
    return this.kit(id).at(p.x, p.y, p.z, yaw);
  }

  /** Yaw that makes a piece at (lx,lz) face the local point (tx,tz). */
  face(lx: number, lz: number, tx = 0, tz = 0): number {
    return Math.atan2(tx - lx, tz - lz);
  }

  /** The walkable edge of an island toward a world point. */
  rim(id: string, tx: number, tz: number, inset = 0.9): Vector3 {
    const i = this.isl(id);
    const d = i.def;
    const dx = tx - d.x;
    const dz = tz - d.z;
    const l = Math.hypot(dx, dz) || 1;
    let best = 0;
    for (let s = 0; s < d.r * 2.4; s += 0.25) {
      if (i.r01((dx / l) * s, (dz / l) * s) <= inset) best = s;
      else if (s > d.r * 0.5) break;
    }
    const x = d.x + (dx / l) * best;
    const z = d.z + (dz / l) * best;
    return V(x, i.topY(x, z) ?? d.y, z);
  }

  site(id: string, pos: Vector3, radius: number, yaw = 0, halfHeight = 30): void {
    this.h.sites.set(id, pos, { radius, halfHeight, yaw });
  }

  npc(id: string, isl: string, lx: number, lz: number, yaw: number): void {
    this.npcs.add(id, this.pt(isl, lx, lz), yaw);
  }

  /** A rope bridge between two islands (rim to rim), optionally aimed at local points. */
  bridge(a: string, b: string, aimA?: [number, number], aimB?: [number, number]): void {
    const ia = this.isl(a).def;
    const ib = this.isl(b).def;
    const ta = aimB ? [ib.x + aimB[0], ib.z + aimB[1]] : [ib.x, ib.z];
    const tb = aimA ? [ia.x + aimA[0], ia.z + aimA[1]] : [ia.x, ia.z];
    const pa = this.rim(a, ta[0], ta[1], 0.86);
    const pb = this.rim(b, tb[0], tb[1], 0.86);
    if (crossesRoad(pa, pb)) return;     // travel version: the sky road goes there
    this.h.world.addClearing(a, pa.x, pa.z, 2.6);
    this.h.world.addClearing(b, pb.x, pb.z, 2.6);
    const fit = fitSpan(this.isl(a), this.isl(b), pa, pb);
    const span = ropeBridge(this.kit(a), pa, pb, fit);
    this.h.physics.addTrimesh(span.vertices, span.indices, { surface: 'wood' });
    for (const r of span.rails) this.h.physics.addBox(r.x, r.y, r.z, r.hx, r.hy, r.hz, r.yaw, { surface: 'wood' });
    this.ways.add({ id: `rope:${a}-${b}`, kind: 'rope', from: { place: a, pos: pa }, to: { place: b, pos: pb }, speed: 5 });
  }

  /** A glow bridge through world points (only the board rides it). */
  glow(points: Vector3[], width = 3.4, o: WayOpts & { fromRoad?: boolean } = {}): void {
    if (!o.fromRoad && points.some((p, i) => i > 0 && crossesRoad(points[i - 1], p))) return;     // travel version: a road lies there
    const gb = glowBridge(this.h.scene, points, width);
    const line = gb.curve.getSpacedPoints(Math.ceil(gb.curve.getLength() / 2.4));
    this.glowLines.push(line);
    this.h.physics.addTrimesh(gb.vertices, gb.indices, { group: G.GLOW, surface: 'glow' });
    const a = points[0];
    const b = points[points.length - 1];
    const way = this.ways.add({
      id: o.id ?? `glow:${o.from ?? 'a'}-${o.to ?? 'b'}:${this.ways.ways.length}`, kind: 'glow',
      from: { place: o.from, pos: a }, to: { place: o.to, pos: b }, needs: 'board', path: line, speed: 14, width: width / 2 + 0.5,
    });
    lightway(this, way, false);
    lightway(this, way, true);
    this.ticks.push((_,{ player })=>gb.heading(player.pos, player.vel, player.mode==='board'));
  }

  /** A wind river: carries the board one way along `pts` (a loop when it ends where it starts). */
  river(id: string, pts: Vector3[], radius = 7, speed = 26, active = true, o: WayOpts = {}): void {
    const r = this.h.flows.addRiver(id, pts, radius, speed, active);
    if (!o.local) this.ways.add({
      id: o.id ?? id, kind: 'river', needs: 'board', oneWay: true, gate: o.gate, noun: o.noun, speed, width: radius,
      // a loop has no mouths: it joins nothing by itself
      from: { place: r.closed ? (o.from ?? null) : o.from, pos: r.pts[0] },
      to: { place: r.closed ? (o.to ?? null) : o.to, pos: r.pts[r.pts.length - 1] },
      path: r.pts, open: () => r.active,
    });
    const v = windRiverVisual(this.h.scene, r.curve, radius, speed, this.winds.size + 1);
    v.on = v.target = active ? 1 : 0;
    v.mat.uniforms.uOn.value = v.on;
    v.mesh.visible = active;
    this.winds.set(id, v);
  }

  /** An updraft: a column of wind from y0 up to y1 that throws you high (on foot or on the board). */
  updraft(id: string, x: number, z: number, y0: number, y1: number, radius: number, speed = 16, active = true, o: WayOpts = {}): void {
    const u = this.h.flows.addUpdraft(id, x, z, y0, y1, radius, speed, active);
    const foot = V(x, y0 + 1, z);
    const top = V(x, y1, z);
    this.ways.add({
      id: o.id ?? id, kind: 'updraft', oneWay: true, gate: o.gate, noun: o.noun, speed: speed * 0.6, width: radius,
      from: { place: o.from, pos: foot }, to: { place: o.to, pos: top }, path: [foot, top], open: () => u.active,
    });
    const v = updraftVisual(this.h.scene, x, z, y0, y1, radius, speed, this.winds.size + 1);
    v.on = v.target = active ? 1 : 0;
    v.mat.uniforms.uOn.value = v.on;
    v.mesh.visible = active;
    this.winds.set(id, v);
  }

  /** Switch a wind on or off (story gating); it fades. */
  setWind(id: string, on: boolean): void {
    const v = this.winds.get(id);
    if (v) v.target = on ? 1 : 0;
    const r = this.h.flows.river(id);
    if (r) r.active = on;
    const u = this.h.flows.updraft(id);
    if (u) u.active = on;
  }

  /** Show a gathering wind before it can carry a rider. */
  previewWind(id: string): void {
    const wind = this.winds.get(id);
    if (wind) wind.target = 1;
  }

  shrine(isl: string, lx: number, lz: number, siteId: string, radius: number, yawOut: number, name: string, faceYaw = yawOut): void {
    const k = this.put(isl, lx, lz, 0, 3.4);
    buildWindShrine(this, k, siteId, yawOut);
    const p = this.pt(isl, lx, lz);
    // you wake a few steps in front of the crystal
    const wake = V(p.x + Math.sin(yawOut) * 4.4, p.y, p.z + Math.cos(yawOut) * 4.4);
    const i = this.isl(isl);
    wake.y = (i.topY(wake.x, wake.z) ?? p.y) + 0.05;
    this.site(siteId, wake, radius, faceYaw);
    this.ways.addShrine(siteId, wake, isl);
    this.h.sites.addInteractable({ id: `windshrine_${siteId}`, kind: 'shrine', pos: V(p.x, p.y + 1, p.z), name, verb: 'Attune', radius: 3.6, markerY: 2.2 });
  }

  /** The road beyond a gate: a causeway out into the haze, barred a little way along. */
  roadOut(id: string, edge: Vector3, dx: number, dz: number): void {
    if (travel.on) return;     // the sky road leaves by here, and nothing bars it
    const k = this.kit(id);
    const far = V(edge.x + dx * 46, edge.y - 3, edge.z + dz * 46);
    // the road to the rest of the world: barred for now, it leads nowhere in the zone
    this.ways.add({ id: `road:${id}`, kind: 'road', from: { place: id, pos: edge.clone() }, to: { place: null, pos: far }, open: () => false });
    const span = ropeBridge(k, edge, far, { width: 2.6, sag: 2.4, lanterns: true });
    this.h.physics.addTrimesh(span.vertices, span.indices, { surface: 'wood' });
    for (const r of span.rails) this.h.physics.addBox(r.x, r.y, r.z, r.hx, r.hy, r.hz, r.yaw);
    const yaw = Math.atan2(dx, dz);
    k.at(edge.x + dx * 7, edge.y - 0.75, edge.z + dz * 7, yaw);
    k.fence(-1.4, 0, 1.4, 0, 1.2, false);
    k.banner(0, 1.9, 0, 1.1, 0.9, C.red, C.mustard, 0);
    k.b.boxOn(0.1, 2.0, 0.1, { color: C.timber }, 0, 0, 0);
    this.h.physics.addBox(edge.x + dx * 7, edge.y + 1, edge.z + dz * 7, 2.2, 3, 0.3, yaw);
  }

  // ───────────────────────── build ─────────────────────────

  build(): void {
    buildWestgate(this);
    this.orchards();
    this.orchardRun = new OrchardRun(this);
    buildRoadTier(this);
    this.windRoads.build();
    buildDeep(this);
    buildHeights(this);
    buildMovers(this);
    buildCrown(this);
    buildExtras(this);
    buildSkyRoads(this);     // travel version only
    this.kitewick?.finishBuild();
    this.finish();
    this.ways.resolve();
  }

  private orchards(): void {
    this.bridge('westgate', 'orchard1', [20, 2], travel.on ? [-6, -14] : [-6, 0]);
    this.bridge('orchard1', 'kitewick', [6, 0], [-58, -8]);
    this.bridge('orchard1', 'orchard2');
    this.bridge('orchard2', 'kitewick');
    this.site('orchard_steps', this.pt('orchard1', 0, 0), 22, 0, 20);
    this.put('orchard1', 2, -3.4, 0.4).lampPost();
    const k = this.put('orchard2', -1.5, 1, 0.8, 1.2);
    k.crate(0.7).barrel(1.0, 0, 0.2);
  }

  // ───────────────────────── finish ─────────────────────────

  /** Turn the kits into meshes and colliders. */
  private finish(): void {
    const lights: { pos: Vector3; size: number; color: number }[] = [];
    for (const [id, k] of this.kits) {
      kindle(k, this.h.scene);
      growLeaves(k.b, this.h.scene, this.h.world);
      if (!k.b.isEmpty()) {
        const m = new Mesh(k.b.build(), propMaterial());
        stageIslandArt(this.h.world, id, k.b, m.geometry);
        m.layers.enable(LAYER_SHADOW);
        m.matrixAutoUpdate = false;
        this.h.scene.add(m);
      }
      if (!k.cloth.isEmpty()) {
        const m = new Mesh(k.cloth.build(), propMaterialDouble());
        stageIslandArt(this.h.world, id, k.cloth, m.geometry);
        m.layers.enable(LAYER_SHADOW);
        m.matrixAutoUpdate = false;
        this.h.scene.add(m);
      }
      if (!k.walk.isEmpty()) {
        const c = k.walk.collider();
        // The Crown's flat slab can report a zero-time support contact while moving across it.
        this.h.physics.addTrimesh(c.vertices, c.indices, { surface: k.walkSurface, recoverFloorContact: id === 'storm_crown' });
      }
      for (const s of k.solids) this.h.physics.addBox(s.x, s.y, s.z, s.hx, s.hy, s.hz, s.yaw, { surface: s.surface });
      for (const l of k.lights) lights.push(l);
    }
    // Meshes and colliders own their buffers once the static kits have been built.
    this.kits.clear();
    this.lamps.add(lights);
    this.h.world.onView.push(eye=>this.lamps.update(eye,this.time));
    haloMesh(this.h.scene, lights);
    softLights(this.h.scene, this.pools, this.shafts);
  }

  // ───────────────────────── interactive pieces ─────────────────────────

  /** Build a loose object (its own meshes) from a fresh kit at the origin. */
  piece(build: (k: Kit) => void, shadow = true): Group {
    return this.pieceKit(build, shadow).node;
  }

  pieceKit(build: (k: Kit) => void, shadow = true): { node: Group; kit: Kit } {
    const k = new Kit(new SceneryBuilder());
    k.at(0, 0, 0, 0);
    build(k);
    const g = new Group();
    growLeaves(k.b,g,this.h.world,true);
    if (!k.b.isEmpty()) {
      const m = new Mesh(padBounds(k.b.build()), propMaterial());
      stageMobileArt(this.h.world, m, k.b, m.geometry);
      if (shadow) m.layers.enable(LAYER_SHADOW);
      g.add(m);
    }
    if (!k.cloth.isEmpty()) {
      const m = new Mesh(padBounds(k.cloth.build()), propMaterialDouble());
      stageMobileArt(this.h.world, m, k.cloth, m.geometry);
      if (shadow) m.layers.enable(LAYER_SHADOW);
      g.add(m);
    }
    this.h.scene.add(g);
    kindle(k, g);
    this.lamps.add(k.lights, g);
    return { node: g, kit: k };
  }

  /**
   * A loose piece that moves and can be stood on. What the build puts in the
   * kit's `walk` builder, plus its solids, becomes the collider.
   */
  mover(id: string, build: (k: Kit) => void, surface = 'wood'): { node: Group; plat: MovingPlatform; kit: Kit } {
    const { node, kit } = this.pieceKit(build);
    for (const s of kit.solids) {
      kit.walk.reset().translate(s.x, s.y, s.z).rotateY(s.yaw);
      kit.walk.box(s.hx * 2, s.hy * 2, s.hz * 2, { color: 0 });
    }
    const c = kit.walk.collider();
    const plat = this.h.physics.addPlatform(id, node, c.vertices, c.indices, surface);
    return { node, plat, kit };
  }

  /** Does an active quest step still want this interactable used? */
  wants(id: string): boolean {
    const rpg = this.ctx?.rpg;
    if (!rpg) return false;
    for (const qid in QUESTS) {
      const qp = rpg.quests.progress(qid);
      if (!qp) continue;
      const step = rpg.quests.currentStep(qp);
      if (!step) continue;
      for (let i = 0; i < step.objectives.length; i++) {
        const o = step.objectives[i];
        if (o.type !== 'interact') continue;
        const k = o.ids.indexOf(id);
        if (k >= 0 && !((qp.progress[i] ?? 0) & (1 << k))) return true;
      }
    }
    return false;
  }

  /**
   * A quest object: prompts only while a quest wants it. `node` (optional)
   * is shown while wanted and hidden once used.
   */
  questObject(id: string, pos: Vector3, name: string, verb: string, opts: { node?: Object3D; radius?: number; onUse?: () => void; anchor?: Object3D; keep?: boolean } = {}): void {
    const it = this.h.sites.addInteractable({ id, kind: 'object', pos, name, verb, radius: opts.radius ?? 2.8, markerY: 1.6, anchor: opts.anchor ?? null, canUse: () => this.wants(id), onUse: opts.onUse ?? null });
    if (opts.node && !opts.keep) {
      const node = opts.node;
      this.ticks.push(() => {
        if ((this.frame & 15) === 0) node.visible = it.canUse!();
      });
    }
  }
  frame = 0;

  /** A gust vent: step on it and the wind throws you to `to`. */
  vent(isl: string, lx: number, lz: number, to: Vector3, height: number, dur = 2.1, o: WayOpts = {}): void {
    this.ventAt(this.put(isl, lx, lz, 0, 2.2), this.pt(isl, lx, lz), to, height, dur, { from: isl, ...o });
  }

  /** A gust vent anywhere: `k` must already be placed at `p`. */
  ventAt(k: Kit, p: Vector3, to: Vector3, height: number, dur = 2.1, o: WayOpts = {}): void {
    const spin = fitVent(this, k, p, to, o);
    const air = updraftVisual(this.h.scene, p.x, p.z, p.y + 0.2, p.y + 7, 1.25, 9, this.vents.length + 3);
    const gate = o.open;
    this.ticks.push(dt => {
      const flowing = gate?.() ?? true;
      if (gate) air.mesh.visible = flowing;
      spin(dt, flowing);
    });
    this.recoveryVent(p, to, height, dur, o);
  }

  recoveryVent(p: Vector3, to: Vector3, height: number, dur: number, o: WayOpts = {}): void {
    const mid = p.clone().lerp(to, 0.5);
    mid.y = Math.max(p.y, to.y) + height;
    const bend = o.bend;
    const path = bend ? Array.from({ length: 17 }, (_, i) => gustDrop(new Vector3(), p, to, bend, height, i / 16))
      : [p.clone(), mid, to.clone()];
    const distance = bend ? path.reduce((sum, point, i) => sum + (i ? point.distanceTo(path[i - 1]) : 0), 0)
      : p.distanceTo(to);
    this.ways.add({
      id: o.id ?? `vent:${o.from ?? 'v'}:${this.vents.length}`, kind: 'vent', oneWay: true, noun: o.noun,
      from: { place: o.from, pos: p.clone() }, to: { place: o.to, pos: to.clone() }, path,
      speed: distance / dur, open: o.open,
    });
    this.vents.push({ pos: p, to, h: height, dur, cool: 0, open: o.open, bend });
  }

  /** A paper kite to shoot for practice; pops and comes back. */
  kiteTarget(pos: Vector3, c1: number, c2: number, yaw: number): void {
    const index = this.targets.length;
    const node = this.piece((k) => practiceBird(k, c1, c2, index), false);
    node.rotation.y = yaw;
    node.rotation.x = 0.31;
    node.rotation.order = 'YXZ';
    node.position.copy(pos);
    this.targets.push({ node, pos: pos.clone(), base: pos.clone(), alive: true, t: 0, phase: this.targets.length * 1.7 });
  }

  /** Bind the live game systems. */
  bind(ctx: ZoneCtx): void {
    this.ctx = ctx;
    ctx.player.glowGuide = this.glowGuide;
    ctx.player.glowStrips = this.glowStrips;
    for (const f of this.onBind) f(ctx);
    this.listen('unlocked', (e) => this.onUnlock(e.id));
    const restoreUnlocks = () => {
      for (const id of this.unlockHooks.keys()) this.onUnlock(id, ctx.rpg.unlocked(id));
    };
    this.listen('rpgRestored', restoreUnlocks);
    restoreUnlocks();
  }

  listen<K extends keyof GameEvents>(type: K, fn: (event: GameEvents[K]) => void): void {
    this.disposers.push(bus.on(type as string, fn));
  }

  onDispose(release: () => void): void {
    this.disposers.push(release);
  }

  dispose(): void {
    for (const off of this.disposers) off();
    this.disposers.length = 0;
    this.ctx = null;
    this.ticks.length = 0;
    this.onBind.length = 0;
  }

  private glowGuide = (p: Vector3, center: Vector3): boolean => {
    let best = 3.1 * 3.1;
    for (const line of this.glowLines) {
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1];
        _glowEdge.subVectors(line[i], a);
        const t = Math.min(1, Math.max(0, _glowOffset.subVectors(p, a).dot(_glowEdge) / Math.max(1e-7, _glowEdge.lengthSq())));
        _glowNear.copy(a).addScaledVector(_glowEdge, t);
        const d = _glowNear.distanceToSquared(p);
        if (d >= best) continue;
        best = d;
        center.copy(_glowNear);
      }
    }
    return best < 3.1 * 3.1;
  };

  /** Story switches: winds that wake, ships that appear. */
  readonly unlockHooks = new Map<string, ((open: boolean) => void)[]>();
  onUnlock(id: string, open = true): void {
    for (const f of this.unlockHooks.get(id) ?? []) f(open);
  }
  whenUnlocked(id: string, f: (open: boolean) => void): void {
    let l = this.unlockHooks.get(id);
    if (!l) this.unlockHooks.set(id, (l = []));
    l.push(f);
  }

  update(dt: number): void {
    this.time += dt;
    this.frame++;
    for (const v of this.winds.values()) updateWind(v, dt);
    for (const w of this.windmills) w.rotation.z += dt * 0.55;
    for (const o of this.spin) o.rotation.y += dt * 0.9;
    const ctx = this.ctx;
    if (!ctx) return;
    const p = ctx.player;
    this.windRoads.sample(p.pos, dt, p.mode === 'board' && !p.launched);
    this.windRoads.update(dt);
    // gust vents
    for (const v of this.vents) {
      v.cool = Math.max(0, v.cool - dt);
      if (v.cool > 0 || p.launched || v.open?.() === false) continue;
      const dx = p.pos.x - v.pos.x;
      const dz = p.pos.z - v.pos.z;
      if (dx * dx + dz * dz < 1.5 * 1.5 && Math.abs(p.pos.y - v.pos.y) < 2.2 && (p.mode === 'foot' || p.mode === 'board')) {
        v.cool = 2.5;
        p.rideGust(v.to, v.h, v.dur, false, undefined, v.bend);
        ctx.fx.ring(v.pos, 0.6, 4.5, 0.5, COL.cyan, 0.5);
        ctx.fx.burst(_a.copy(v.pos).setY(v.pos.y + 0.6), 26, COL.cyan, 9, 0.09, 0.7, -4);
      }
    }
    // Projectile substeps resolve the contact against cover and other targets.
    for (let index = 0; index < this.targets.length; index++) {
      const t = this.targets[index];
      const impact = t.impact;
      if (impact) {
        t.impact = undefined;
        t.t = 7;
        t.pos.copy(impact.pos);
        t.node.position.copy(t.pos);
        t.node.visible = false;
        ctx.fx.burst(t.pos, 30, COL.gold, 8, 0.1, 0.8, 6);
        ctx.fx.flutter(t.pos, 14, COL.petal, 4, 0.8);
        ctx.fx.ring(t.pos, 0.3, 2.6, 0.35, COL.warm, 0.4);
        bus.emit('practiceKiteHit', { ...impact, index });
        bus.emit('questFlag', { flag: 'kite_target_shot' });
        continue;
      }
      const returning = !t.alive;
      if (returning) {
        t.t = Math.max(0, t.t - dt);
        if (t.t > 0) continue;
        t.alive = true;
        t.node.visible = true;
        t.t = -0.42;
      }
      if (t.t < 0) {
        t.t = Math.min(0, t.t + dt);
        const f = -t.t / 0.42;
        t.node.scale.x = 1 + f * f * (1.54 - 2.4 * f);
      }
      practiceKitePosition(t, this.time, t.pos);
      t.node.position.copy(t.pos);
      t.node.rotation.z = Math.sin(this.time * 1.1 + t.phase) * 0.2;
      if (returning) ctx.fx.burst(t.pos, 10, COL.white, 3, 0.06, 0.4);
    }
    ctx.combat.setPracticeKites(this.targets, this.time);
    for (const f of this.ticks) f(dt, ctx);
  }
}
