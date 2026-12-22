// Happenings: dynamic zone events. Each one picks a site near the player and builds a short,
// transient quest (kind 'happening') for it. The scheduler in ../happenings.ts decides when.

import { G } from '../../core/g.ts';
import { catmullRom2 } from '../../core/math.ts';
import { BIOMES, PLAY_HALF, ROADS, TOWN } from '../../world/zone.ts';
import type { BiomeId } from '../../world/zone.ts';
import type { Action, Cond, QuestDef } from '../../../cuts/types.ts';
import { happenGold, happenXp, optionalXp } from '../xp.ts';
import { caravanFlanks } from '../caravanEvent.ts';

export interface Site {
  x: number;
  z: number;
}

export interface HappeningDef {
  id: string;
  name: string;
  announce: { title: string; sub: string };
  success: string;
  fail: string;
  levels: [number, number];
  /** Seconds before this happening may run again. */
  cooldown: number;
  weight: number;
  requires?: Cond;
  /** Where it happens given the player's position; null = not here, not now. */
  site(p: Site, level: number, rng: () => number): Site | null;
  /** The quest body for this site. */
  build(site: Site, level: number): Pick<QuestDef, 'summary' | 'steps' | 'rewards'>;
  /** Run when it ends either way (put the weather back). */
  cleanup?: Action[];
}

// ---------------------------------------------------------------------------------------------
// Site helpers
// ---------------------------------------------------------------------------------------------

const ROAD_PTS: { id: string; x: number; z: number }[] = [];
for (const r of ROADS) for (const [x, z] of catmullRom2(r.pts, 8)) ROAD_PTS.push({ id: r.id, x, z });

const dist = (a: Site, b: Site) => Math.hypot(a.x - b.x, a.z - b.z);
const inTown = (s: Site, pad = 20) => dist(s, TOWN) < TOWN.r + pad;
const KITE_ROOST_CLEARING = { x: -198, z: -197 };
export const GLASSFALL_PAN = { x: 140, z: 157 };
export const GLASSFALL_LINE = [
  { x: 117, z: 151 }, { x: 124, z: 155 }, { x: 132, z: 153 }, { x: 140, z: 159 },
  { x: 147, z: 156 }, { x: 155, z: 162 }, { x: 162, z: 159 },
] as const;

function biomeAt(s: Site): BiomeId | 'open' {
  const t = G.terrain;
  if (t && typeof t.biomeAt === 'function') return t.biomeAt(s.x, s.z);
  let best: BiomeId | 'open' = 'open';
  let bd = Infinity;
  for (const b of Object.values(BIOMES)) {
    const d = dist(s, b) / b.r;
    if (d < 1 && d < bd) { bd = d; best = b.id; }
  }
  return best;
}

function inBiome(s: Site, id: BiomeId): boolean {
  if (biomeAt(s) === id) return true;
  const b = (BIOMES as Record<string, { x: number; z: number; r: number }>)[id];
  return !!b && dist(s, b) < b.r * 0.85;
}

function onLooseSand(s: Site): boolean {
  const t = G.terrain;
  if (t && typeof t.isLooseSand === 'function') return t.isLooseSand(s.x, s.z);
  return !inTown(s, 0);
}

function pickRoadPoint(
  p: Site, rng: () => number, min: number, max: number, roads?: string[], keep?: (q: Site) => boolean,
): Site | null {
  const cands = ROAD_PTS.filter((q) => {
    if (roads && !roads.includes(q.id)) return false;
    if (keep && !keep(q)) return false;
    const d = dist(p, q);
    return d >= min && d <= max && !inTown(q, 26);
  });
  if (!cands.length) return null;
  const q = cands[Math.floor(rng() * cands.length)];
  return { x: Math.round(q.x), z: Math.round(q.z) };
}

function offset(p: Site, rng: () => number, d: number): Site {
  const a = rng() * Math.PI * 2;
  return { x: Math.round(p.x + Math.cos(a) * d), z: Math.round(p.z + Math.sin(a) * d) };
}

const arg = (s: Site) => `${s.x},${s.z}`;

/** Storm-only rares by biome: they only walk inside a sandstorm. */
export const STORM_RARES: Record<string, [string, string]> = {
  erg: ['jackal_pale', 'duneray_sunback'],
  road: ['jackal_pale', 'skitter_gilded'],
  open: ['jackal_pale', 'duneray_sunback'],
  oasis: ['jackal_pale', 'skitter_gilded'],
  wormgrave: ['kite_storm', 'strider_ironhorn'],
  glass: ['golem_stormheart', 'glassling_prism'],
  redwall: ['raider_duelist', 'rider_gilded'],
  sleeper: ['torspawn_heart', 'kite_storm'],
};

function attackers(level: number): [string, string] {
  if (level < 4) return ['skitter', 'jackal'];
  if (level < 7) return ['jackal', 'duneray'];
  if (level < 9) return ['jackal', 'strider'];
  return ['raider', 'rider'];
}

// ---------------------------------------------------------------------------------------------
// The six
// ---------------------------------------------------------------------------------------------

export const HAPPENINGS: HappeningDef[] = [
  {
    id: 'caravan_attack', name: 'Caravan Under Attack',
    announce: { title: 'Caravan Under Attack', sub: 'Smoke on the road. Somebody is shouting for help.' },
    success: 'The caravan rolls on. The drovers will remember your face.',
    fail: 'The wagon can’t move. Look for the survivors beyond the broken jars.',
    levels: [2, 15], cooldown: 600, weight: 3,
    requires: { done: 'main_02_lastwater' },
    // Leave space for the 12 m flanks, 4 m spawn radius and rounding.
    // The road centreline continues beyond the playable edge.
    site: (p, _l, rng) => pickRoadPoint(p, rng, 45, 118, undefined,
      q => Math.max(Math.abs(q.x), Math.abs(q.z)) <= PLAY_HALF - 17),
    build: (s, lvl) => {
      const [a, b] = attackers(lvl);
      const flanks = caravanFlanks(s);
      return {
        summary: 'A caravan is under attack on the road. Get there, and keep it standing.',
        rewards: { xp: happenXp(lvl), gold: happenGold(lvl), items: [['bitter_coffee', 2]] },
        steps: [
          {
            id: 'reach', title: 'Smoke on the Road', timeLimit: 75,
            journal: 'A caravan is being hit. It will not last long.',
            onStart: [
              { do: 'flag', flag: 'happening_caravan_lost', value: false },
              { do: 'cue', id: 'caravan_attacked', arg: arg(s) },
              { do: 'spawn', enemy: a, count: 2, x: s.x, z: s.z, r: 10, level: lvl, tag: 'hap_caravan_attack', aggro: false },
            ],
            objectives: [{ type: 'reach', at: { x: s.x, z: s.z, r: 25 }, text: 'Reach the caravan' }],
          },
          {
            id: 'defend', title: 'Hold the Wagons',
            journal: 'Keep them off the wagons until the drovers can get moving.',
            failOn: [{ event: 'story:flag', match: { flag: 'happening_caravan_lost', value: true } }],
            objectives: [{
              type: 'defend', seconds: 70, at: { x: s.x, z: s.z, r: 28 }, grace: 14, text: 'Keep the wagon standing',
              waves: [
                { at: 1.2, enemy: b, count: 1, origin: flanks[0], r: 4, tag: 'hap_caravan_attack' },
                { at: 19, enemy: a, count: 2, origin: flanks[1], r: 4, tag: 'hap_caravan_attack' },
                { at: 37, enemy: b, count: 2, origin: flanks[2], r: 4, tag: 'hap_caravan_attack' },
                { at: 55, enemy: a, count: 2, origin: flanks[3], r: 4, tag: 'hap_caravan_attack' },
              ],
            }],
          },
        ],
      };
    },
  },
  {
    id: 'sandstorm_front', name: 'Sandstorm Front',
    announce: { title: 'Sandstorm Front', sub: 'A brown wall is crossing the zone. Find cover, or hunt what walks in it.' },
    success: 'The storm passes east. Your tracks are already gone.',
    fail: 'The storm took you down. It will be back.',
    levels: [3, 15], cooldown: 900, weight: 2,
    requires: { done: 'main_02_lastwater' },
    site: (p) => (inTown(p, 10) ? null : { x: Math.round(p.x), z: Math.round(p.z) }),
    cleanup: [{ do: 'weather', kind: 'clear', intensity: 0 }],
    build: (s, lvl) => {
      const [ra, rb] = STORM_RARES[biomeAt(s)] ?? STORM_RARES.open;
      return {
        summary: 'A storm wall is crossing the zone. Things walk inside it that do not walk in clear air.',
        rewards: { xp: happenXp(lvl), gold: happenGold(lvl) },
        steps: [
          {
            id: 'front', title: 'The Wall Arrives', failOnDeath: true,
            journal: 'The horizon has gone brown. It is coming fast.',
            onStart: [{ do: 'cue', id: 'storm_front', arg: arg(s) }, { do: 'weather', kind: 'wind', intensity: 0.8 }],
            objectives: [{ type: 'wait', seconds: 15, text: 'Brace for the storm' }],
          },
          {
            id: 'storm', title: 'Inside the Storm', failOnDeath: true,
            journal: 'Visibility is an arm\'s length. Something is hunting in it. So can you.',
            onStart: [
              { do: 'weather', kind: 'storm', intensity: 1 },
              { do: 'music', state: 'storm' },
              { do: 'spawn', enemy: ra, count: 1, x: s.x + 28, z: s.z, r: 10, level: lvl + 1, tag: 'hap_sandstorm_front', rank: 'rare', aggro: false },
              { do: 'spawn', enemy: rb, count: 1, x: s.x - 28, z: s.z + 10, r: 10, level: lvl + 1, tag: 'hap_sandstorm_front', rank: 'rare', aggro: false },
            ],
            objectives: [
              { type: 'wait', seconds: 90, text: 'Survive the storm' },
              {
                type: 'kill', target: [ra, rb], count: 2, optional: true, text: 'Hunt the storm-born rares',
                bonus: { xp: optionalXp(lvl), gold: happenGold(lvl) },
              },
            ],
            onComplete: [{ do: 'weather', kind: 'clear', intensity: 0 }, { do: 'music', state: 'explore' }],
          },
        ],
      };
    },
  },
  {
    id: 'singer_surfaces', name: 'The Singer Surfaces',
    announce: { title: 'The Singer Surfaces', sub: 'The sand is trembling under your feet. Run, or hold on.' },
    success: 'It goes under again. The dune it left behind is new.',
    fail: 'The sand closes over the place you were standing.',
    levels: [4, 15], cooldown: 720, weight: 2,
    requires: { done: 'main_03_first_voice', any: [{ noFlag: 'sleeper_awake' }, { flag: 'sleeper_defeated' }] },
    site: (p, _l, rng) => {
      if (inTown(p, 30)) return null;
      const s = offset(p, rng, 26);
      // Keep the crossing and its polished scale on the playable side of the rim.
      if (Math.max(Math.abs(s.x), Math.abs(s.z)) > PLAY_HALF - 3) return null;
      return onLooseSand(p) && onLooseSand(s) ? s : null;
    },
    build: (s, lvl) => ({
      summary: 'A Singer is breaching right beside you. Get clear, or, if you have a hook, take the ride.',
      rewards: { xp: happenXp(lvl), gold: happenGold(lvl) },
      steps: [{
        id: 'breach', title: 'Breach!', mode: 'any', timeLimit: 45, failOnDeath: true,
        journal: 'The ground is rising. Every grain of sand is humming.',
        onStart: [{ do: 'cue', id: 'singer_surface', arg: arg(s) }, { do: 'music', state: 'singer' }],
        objectives: [
          { type: 'reach', at: { x: s.x, z: s.z, r: 70 }, away: true, text: 'Get clear of the breach' },
          {
            type: 'event', on: { event: 'singer:hook', match: { phase: 'hooked' } }, text: 'Hook it and hold on',
            bonus: { xp: optionalXp(lvl) * 2, text: 'You rode it.' },
          },
        ],
        onComplete: [{ do: 'music', state: 'explore' }],
      }],
    }),
  },
  {
    id: 'kite_migration', name: 'Kite Migration',
    announce: { title: 'Kite Migration', sub: 'The sky over the Wormgrave is black with wings.' },
    success: 'The swarm breaks and scatters north. The bones are quiet again.',
    fail: 'The swarm moves on, fat and loud.',
    levels: [5, 15], cooldown: 900, weight: 2,
    requires: { done: 'main_03_first_voice' },
    site: (p) => inBiome(p, 'wormgrave') && dist(p, KITE_ROOST_CLEARING) < 105 ? KITE_ROOST_CLEARING : null,
    build: (s, lvl) => ({
      summary: 'Carrion kites are migrating over the Wormgrave, and they are hungry.',
      rewards: { xp: happenXp(lvl), gold: happenGold(lvl), items: [['kite_feather', 4]] },
      steps: [{
        id: 'approach', title: 'Wings Over the Grave', timeLimit: 85,
        journal: 'The flock circles a clearing beyond the Skull. Follow it to the bones if you want to hunt.',
        onStart: [{ do: 'cue', id: 'kite_migration', arg: arg(s) }],
        objectives: [{ type: 'reach', at: { ...s, r: 32 }, text: 'Follow the flock beyond the Skull' }],
      }, {
        id: 'swarm', title: 'Wings Over the Grave', timeLimit: 150, failOnDeath: true,
        journal: 'Bring enough of them down and the swarm will break.',
        onStart: [
          { do: 'spawn', enemy: 'kite', count: 10, x: s.x, z: s.z, r: 34, level: lvl, tag: 'hap_kite_migration', aggro: false },
          { do: 'spawn', enemy: 'kite_storm', count: 1, x: s.x, z: s.z, r: 20, level: lvl + 1, tag: 'hap_kite_migration', rank: 'rare', aggro: false },
        ],
        objectives: [
          { type: 'kill', target: 'kite', tag: 'hap_kite_migration', count: 10, text: 'Bring down Carrion Kites' },
          { type: 'kill', target: 'kite_storm', tag: 'hap_kite_migration', count: 1, optional: true, text: 'Bring down the Stormwing leading them', bonus: { xp: optionalXp(lvl) } },
        ],
      }],
    }),
  },
  {
    id: 'glassfall', name: 'Glassfall',
    announce: { title: 'Glassfall', sub: 'Lightning is walking across the Flats, and glass is growing where it lands.' },
    success: 'The storm moves off. Your pack clinks.',
    fail: 'The strikes stop. The new glass goes cold and cloudy.',
    levels: [8, 15], cooldown: 900, weight: 2,
    requires: { done: 'main_05_undertow' },
    site: (p) => inBiome(p, 'glass') ? GLASSFALL_PAN : null,
    cleanup: [{ do: 'weather', kind: 'clear', intensity: 0 }],
    build: (s, lvl) => ({
      summary: 'Lightning seeds glass on the salt. Harvest it while it is still warm, and count the gaps.',
      rewards: { xp: happenXp(lvl), gold: happenGold(lvl), items: [['glass_shard', 5]] },
      steps: [{
        id: 'harvest', title: 'Count the Gaps', timeLimit: 150, failOnDeath: true,
        journal: 'The strikes cross the lower salt pan from west to east. The salt gleams before a bolt lands. Wait outside the mark, then take the glass during the quiet.',
        onStart: [{ do: 'weather', kind: 'lightning', intensity: 1 }, { do: 'cue', id: 'glassfall', arg: arg(s) }],
        objectives: [{ type: 'interact', id: 'glassfall_seed_*', count: 5, text: 'Harvest fresh lightning-glass', marker: { x: s.x, z: s.z } }],
        onComplete: [{ do: 'weather', kind: 'wind', intensity: 0.2 }],
      }],
    }),
  },
  {
    id: 'raider_toll', name: 'Raider Toll',
    announce: { title: 'Raider Toll', sub: 'The Hollow Banner has thrown a roadblock across the Red Road.' },
    success: 'The roadblock burns. The Red Road is open, for today.',
    fail: 'The raiders pack up their toll and move on, richer.',
    levels: [9, 15], cooldown: 900, weight: 2,
    requires: { done: 'main_05_undertow' },
    // The open stretch of the Red Road between the well and the Red Gate.
    site: (p, _l, rng) => pickRoadPoint(p, rng, 30, 170, ['east'], (q) => q.x > 40 && q.x < 111),
    build: (s, lvl) => ({
      summary: 'Banner raiders are charging a toll on the Red Road. Nobody pays it twice.',
      rewards: { xp: happenXp(lvl), gold: happenGold(lvl) * 2, items: [['banner_token', 3]] },
      steps: [
        {
          id: 'reach', title: 'The Roadblock', timeLimit: 90,
          journal: 'Wagons across the road, a flag with a hole in it, and a man with a ledger.',
          onStart: [{ do: 'cue', id: 'raider_toll', arg: arg(s) }],
          objectives: [{ type: 'reach', at: { x: s.x, z: s.z, r: 30 }, text: 'Reach the roadblock' }],
        },
        {
          id: 'toll', title: 'Refuse the Toll', timeLimit: 240,
          journal: 'Break the roadblock, and the man with the ledger.',
          onStart: [
            { do: 'spawn', enemy: 'raider', count: 4, x: s.x, z: s.z, r: 10, level: lvl, tag: 'hap_raider_toll', aggro: true },
            { do: 'spawn', enemy: 'rider', count: 2, x: s.x + 14, z: s.z, r: 6, level: lvl, tag: 'hap_raider_toll', aggro: true },
            { do: 'spawn', enemy: 'raider_duelist', count: 1, x: s.x, z: s.z, r: 3, level: lvl + 1, tag: 'hap_raider_toll_captain', rank: 'rare', aggro: true },
          ],
          objectives: [
            { type: 'kill', tag: 'hap_raider_toll', count: 6, text: 'Break the toll-takers' },
            { type: 'kill', tag: 'hap_raider_toll_captain', count: 1, text: 'Kill the toll-captain' },
          ],
          onComplete: [{ do: 'cue', id: 'raider_toll_broken', arg: arg(s) }],
        },
      ],
    }),
  },
];

/** Global pacing. */
export const HAPPENING_PACING = {
  /** Seconds of play before the first happening may start. */
  firstDelay: 195,
  /** Quiet time after any happening ends. */
  gap: 150,
  /** How often the scheduler rolls. */
  checkEvery: 15,
  /** Chance a roll actually starts something when one is eligible. */
  chance: 0.35,
  /** Walk this far from the site and the happening quietly ends. */
  leash: 220,
};
