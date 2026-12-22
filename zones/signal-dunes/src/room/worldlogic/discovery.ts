// Discovery (`G.discovery`): POIs found by walking into them (`world:discover`, once each, saved),
// area names with hysteresis (`player:area`), and the map's fog of discovery: a 50 x 50 bitfield of
// 10 m cells revealed in a radius around the player (`seen(x, z)`).

import { G } from '../core/g.ts';
import { BIOMES, DUNGEON, POIS, ROADS, ROAD_HALF_WIDTH, ZONE_HALF } from '../world/zone.ts';
import type { PoiDef } from '../world/zone.ts';
import { catmullRom2 } from '../core/math.ts';
import { discoveryXp } from '../rpg/stats.ts';
import { AREA_SUBTITLES } from '../quests/content/lore.ts';
import { COLLECTIBLES } from '../quests/content/collectibles.ts';
import { playerLevel } from './util.ts';

export const FOG_CELLS = 50;
const CELL = (ZONE_HALF * 2) / FOG_CELLS;
const WORDS = Math.ceil((FOG_CELLS * FOG_CELLS) / 32);
/** Reveal radius on foot, and around a vista / spire when it is discovered. */
const REVEAL_R = 45;
const VISTA_REVEAL_R = 140;

/** Vistas the collectibles system already pays for (XP would double). */
const PAID_VISTAS = new Set(COLLECTIBLES.filter((c) => c.kind === 'vista' && c.ref).map((c) => c.ref!));

const BIOME_LIST = Object.values(BIOMES);
const ROAD_PTS: { name: string; x: number; z: number }[] = [];
for (const r of ROADS) for (const [x, z] of catmullRom2(r.pts, 10)) ROAD_PTS.push({ name: r.name, x, z });

export class Discovery {
  readonly found = new Set<string>();
  readonly fog = new Uint32Array(WORDS);
  /** Bumps whenever the fog changes (map redraw). */
  version = 0;
  revealed = 0;
  /** Current area (biome id or 'road' / 'open' / 'undercroft') and display name. */
  area = '';
  areaName = '';
  private cand = '';
  private candName = '';
  private candT = 0;
  private poiT = 0;
  private fogT = 0;
  private areaT = 0;
  private bootT = 0;

  /** Has the map cell under (x, z) been seen? */
  seen(x: number, z: number): boolean {
    const i = cellIndex(x, z);
    return i >= 0 && (this.fog[i >> 5] & (1 << (i & 31))) !== 0;
  }

  /** Cell-space query for the map renderer: cx, cz in 0..49. */
  seenCell(cx: number, cz: number): boolean {
    if (cx < 0 || cz < 0 || cx >= FOG_CELLS || cz >= FOG_CELLS) return false;
    const i = cz * FOG_CELLS + cx;
    return (this.fog[i >> 5] & (1 << (i & 31))) !== 0;
  }

  reveal(x: number, z: number, r: number): void {
    const c0x = Math.max(0, Math.floor((x - r + ZONE_HALF) / CELL));
    const c1x = Math.min(FOG_CELLS - 1, Math.floor((x + r + ZONE_HALF) / CELL));
    const c0z = Math.max(0, Math.floor((z - r + ZONE_HALF) / CELL));
    const c1z = Math.min(FOG_CELLS - 1, Math.floor((z + r + ZONE_HALF) / CELL));
    const r2 = r * r;
    let n = 0;
    for (let cz = c0z; cz <= c1z; cz++) {
      const wz = (cz + 0.5) * CELL - ZONE_HALF - z;
      for (let cx = c0x; cx <= c1x; cx++) {
        const wx = (cx + 0.5) * CELL - ZONE_HALF - x;
        if (wx * wx + wz * wz > r2) continue;
        const i = cz * FOG_CELLS + cx;
        const bit = 1 << (i & 31);
        if (this.fog[i >> 5] & bit) continue;
        this.fog[i >> 5] |= bit;
        n++;
      }
    }
    if (n) {
      this.revealed += n;
      this.version++;
    }
  }

  isFound(poi: string): boolean {
    return this.found.has(poi);
  }

  /** Mark a POI discovered (walking in, scripts, cheats). Emits once. */
  discover(p: PoiDef, silent = false): boolean {
    if (this.found.has(p.id)) return false;
    this.found.add(p.id);
    const lvl = playerLevel();
    const xp = p.kind === 'gate' || PAID_VISTAS.has(p.id) ? 0 : discoveryXp(lvl, p.kind === 'vista');
    if (xp > 0) G.rpg?.grantXp?.(xp, `discover:${p.id}`);
    if (p.kind === 'vista' || p.kind === 'spire' || p.kind === 'boss') this.reveal(p.x, p.z, VISTA_REVEAL_R);
    G.events?.emit('world:discover', { poi: p.id, name: p.name, kind: p.kind, xp });
    if (!silent && p.kind !== 'gate' && p.id !== 'first_sight') {
      G.events?.emit('ui:banner', { title: p.name, sub: AREA_SUBTITLES[p.id] ?? p.blurb ?? 'Discovered', kind: 'discover' });
    }
    return true;
  }

  update(dt: number): void {
    const m = G.motor;
    if (!m || !m.pos || !Number.isFinite(m.pos.x)) return;
    const x = m.pos.x, y = m.pos.y, z = m.pos.z;
    this.bootT += dt;
    this.fogT -= dt;
    if (this.fogT <= 0) {
      this.fogT = 0.25;
      if (!inDungeon(x, y, z)) this.reveal(x, z, REVEAL_R);
    }
    this.poiT -= dt;
    if (this.poiT <= 0) {
      this.poiT = 0.25;
      for (let i = 0; i < POIS.length; i++) {
        const p = POIS[i];
        if (this.found.has(p.id)) continue;
        const dx = p.x - x, dz = p.z - z;
        if (dx * dx + dz * dz <= p.r * p.r) this.discover(p);
      }
    }
    this.areaT -= dt;
    if (this.areaT <= 0) {
      const step = 0.25;
      this.areaT = step;
      this.updateArea(x, y, z, step);
    }
  }

  private updateArea(x: number, y: number, z: number, dt: number): void {
    let id = 'open';
    let name = 'The Open Sand';
    if (inDungeon(x, y, z)) {
      id = 'undercroft';
      name = DUNGEON.name;
    } else {
      // Inside a biome: the one we are deepest in. Hysteresis: the current biome holds until we are
      // clearly out (1.08 r) or clearly deeper in another.
      let best = '';
      let bestD = Infinity;
      let curD = Infinity;
      for (let i = 0; i < BIOME_LIST.length; i++) {
        const b = BIOME_LIST[i];
        const d = Math.hypot(x - b.x, z - b.z) / b.r;
        if (b.id === this.area) curD = d;
        if (d < 1 && d < bestD) {
          bestD = d;
          best = b.id;
        }
      }
      if (this.area && this.area in BIOMES && curD < 1.08 && (!best || bestD > curD - 0.15)) best = this.area;
      if (best) {
        id = best;
        name = (BIOMES as Record<string, { name: string }>)[best].name;
      } else {
        for (let i = 0; i < ROAD_PTS.length; i++) {
          const r = ROAD_PTS[i];
          const dx = r.x - x, dz = r.z - z;
          if (dx * dx + dz * dz < (ROAD_HALF_WIDTH + 6) * (ROAD_HALF_WIDTH + 6)) {
            id = 'road';
            name = r.name;
            break;
          }
        }
      }
    }
    if (id === this.area && name === this.areaName) {
      this.cand = '';
      return;
    }
    // Must hold for a moment before it counts (no flicker on borders); the first area is instant.
    const fresh = this.cand !== id || this.candName !== name;
    if (fresh) {
      this.cand = id;
      this.candName = name;
      this.candT = 0;
    }
    this.candT += dt;
    if (this.area && this.candT < 1.0) return;
    const first = !this.area;
    const bannerWorthy = !first && this.bootT > 2 && id !== 'road' && id !== 'open' && id !== this.area;
    this.area = id;
    this.areaName = name;
    this.cand = '';
    G.events?.emit('player:area', { biome: id, name });
    if (bannerWorthy) G.events?.emit('ui:banner', { title: name, sub: AREA_SUBTITLES[id], kind: 'area' });
  }

  serialize(): unknown {
    return { found: [...this.found], fog: Array.from(this.fog) };
  }

  deserialize(d: any): void {
    this.found.clear();
    this.fog.fill(0);
    this.revealed = 0;
    if (d && Array.isArray(d.found)) for (const id of d.found) if (typeof id === 'string') this.found.add(id);
    if (d && Array.isArray(d.fog)) {
      for (let i = 0; i < WORDS && i < d.fog.length; i++) this.fog[i] = Number(d.fog[i]) >>> 0;
      for (let i = 0; i < FOG_CELLS * FOG_CELLS; i++) if (this.fog[i >> 5] & (1 << (i & 31))) this.revealed++;
    }
    this.version++;
  }

  reset(): void {
    this.deserialize(null);
    this.area = '';
    this.areaName = '';
  }
}

function cellIndex(x: number, z: number): number {
  const cx = Math.floor((x + ZONE_HALF) / CELL);
  const cz = Math.floor((z + ZONE_HALF) / CELL);
  if (cx < 0 || cz < 0 || cx >= FOG_CELLS || cz >= FOG_CELLS) return -1;
  return cz * FOG_CELLS + cx;
}

function inDungeon(x: number, y: number, z: number): boolean {
  const a = DUNGEON.min, b = DUNGEON.max;
  return x >= a.x && x <= b.x && y >= a.y && y <= b.y && z >= a.z && z <= b.z;
}
