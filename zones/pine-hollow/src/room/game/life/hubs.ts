// The three hubs' days (lane R4-C): Hollow Lodge's yard, the Market Hall and Silverbough's plaza. Per
// hub: its centre and the point a player arrives at, the spots its people work at (a fire, a counter,
// a store of crates, a seat, a rail to lean on, a patch to sweep), and per person two idles at home and
// a task loop of stops through those spots (fetch from a store and carry to a stall, carry to a cart,
// sweep a patch, tend a fire, sit to eat, lean and watch). ./town.ts walks them; ./life.ts builds the
// rounds from here. Pure: no three.js.
//
// The Market Hall's middle (HALL_MIDDLE) is the placement list for the lead: plain stand-ins built from
// the kit's pieces in src/world/mines.ts market(), so the paths and colliders are real today.
import type { Activity } from '../../../cuts/types.ts';
import { poi, groundHeight } from '../../world/layout.ts';
import { SITE_YAW } from '../../world/plan.ts';
import { MARKET_Y, PLAZA_Y, TOWNSFOLK } from './townsfolk.ts';

/** What a person does at home (two of these) or at a stop: an activity, or plain standing. */
export type Act = Activity | 'stand';

export interface Spot {
  /** where to stand (snapped to the nearest spot a person fits) */
  x: number; z: number;
  /** what to face while there */
  fx: number; fz: number;
  act: Act;
  /** a seat (sit spots): where the lead puts the body down; the walk ends in front of it */
  seat?: [number, number];
}

export interface Stop {
  spot: string;
  dur: [number, number];
  /** walk on to the next stop (or home) carrying what was picked up here */
  carry?: boolean;
  /** walk to this stop sweeping, slowly */
  sweep?: boolean;
  /** do this here instead of the spot's own activity */
  act?: Act;
}

export interface Plan { id: string; idles: [Act, Act]; loop: Stop[] }

export interface HubDef {
  id: string; loc: string; realm: 'forest' | 'mines' | 'canopy';
  centre: [number, number]; arrival: [number, number];
  /** the floor to bake the walk grid from (off the forest floor) */
  floor?: number;
  spots: Record<string, Spot>;
  plans: Plan[];
  /** at least this many of the hub's people out on a task loop at any moment */
  want: number;
  /** what they say to each other in passing */
  chatter: string[];
}

// ---------------------------------------------------------------------------------------------
/** A point in a forest site's own frame (src/world/kit.ts Kit: +x along the site's yaw) to world x, z. */
export function siteXZ(site: string, lx: number, lz: number): [number, number] {
  const p = poi(site), a = SITE_YAW[site] ?? 0, c = Math.cos(a), s = Math.sin(a);
  return [p.x + lx * c + lz * s, p.z - lx * s + lz * c];
}
const L = (lx: number, lz: number): [number, number] => siteXZ('lodge', lx, lz);
const [tannerX,tannerZ] = L(-11.5,3.85);
export const TACK_STAND = { x:tannerX, z:tannerZ, yaw:SITE_YAW.lodge - Math.PI / 2 };
/** a spot from site-local points (the lodge) */
const ls = (x: number, z: number, fx: number, fz: number, act: Act, seat?: [number, number]): Spot => {
  const [wx, wz] = L(x, z), [wfx, wfz] = L(fx, fz);
  return { x: wx, z: wz, fx: wfx, fz: wfz, act, ...(seat ? { seat: L(seat[0], seat[1]) } : {}) };
};
const ws = (x: number, z: number, fx: number, fz: number, act: Act, seat?: [number, number]): Spot => ({ x, z, fx, fz, act, ...(seat ? { seat } : {}) });
/** Silverbough's polar frame: angle from +z round the Heartpine, metres out */
const polar = (a: number, r: number): [number, number] => [Math.sin(a) * r, Math.cos(a) * r];
const ps = (a: number, r: number, fa: number, fr: number, act: Act, seat?: [number, number]): Spot => { const [x, z] = polar(a, r), [fx, fz] = polar(fa, fr); return { x, z, fx, fz, act, ...(seat ? { seat } : {}) }; };
const st = (spot: string, a: number, b: number, o: Partial<Stop> = {}): Stop => ({ spot, dur: [a, b], ...o });

// ---------------------------------------------------------------------------------------------
// Hollow Lodge: the yard east of the hall (fire at 11.5, 0 in the lodge's frame), the porch, the
// woodpiles and the paddock behind
const LODGE: HubDef = {
  id: 'lodge', loc: 'lodge', realm: 'forest', centre: L(11.5, 0), arrival: L(24, 0), want: 5,
  spots: {
    fire_w: ls(9.5, 0.7, 11.5, 0, 'fire'), fire_e: ls(13.5, -1.3, 11.5, 0, 'fire'),
    sit_n: ls(11.5, 3.6, 11.5, 0, 'sit', [11.5, 4.3]), sit_e: ls(13.5, 1.6, 11.5, 0, 'sit', [14.2, 1.2]),
    board: ls(9.4, 6.9, 8.2, 7.2, 'bench'),
    // Work on the yard side of the awning. The back barrels crowd the sightline
    // down the porch when the quartermaster and cook both call at the store.
    crates: ls(12.2, -7.4, 12.9, -8.7, 'bench'), barrels: ls(7.8, -6.3, 7.8, -9.3, 'bench'),
    hides: ls(16.1, 1.2, 17.6, 1.5, 'bench'),
    road: ls(17.4, 7.4, 24, 10, 'lean'), lamp: ls(15.7, 5.0, 16.5, 6, 'lean'),
    // (the woodpiles and the paddock behind the hall are fenced off and the porch is too narrow to pass a
    // person on: the yard's own spots stand in; 'woodlot' is a hook for the lead, a log stack at the yard's edge)
    woodlot: ls(11.0, 10.4, 11.0, 12.4, 'bench'), woodlot2: ls(8.4, 10.5, 8.4, 12.5, 'bench'),
    stall_s: ls(10.6, -5.6, 9.5, -7.5, 'lean'), rail: ls(6.9, -3.4, 4.7, -4.4, 'lean'), steps: ls(7.6, 2.2, 7.6, 0, 'lean'),
    lamp_s: ls(16.4, -3.6, 17.5, -3, 'lean'),
    sw_a: ls(6.4, -2.6, 6.4, -2.6, 'sweep'), sw_b: ls(7.9, -4.8, 7.9, -4.8, 'sweep'), sw_c: ls(7.2, -5.65, 7.2, -5.65, 'sweep'),
  },
  plans: [
    { id: 'warden', idles: ['lean', 'stand'], loop: [st('steps', 8, 12), st('road', 8, 14), st('fire_w', 6, 10)] },
    { id: 'huntmaster', idles: ['bench', 'lean'], loop: [st('crates', 4, 6, { carry: true }), st('hides', 6, 9), st('board', 6, 10)] },
    { id: 'quartermaster', idles: ['bench', 'lean'], loop: [st('barrels', 4, 6, { carry: true }), st('crates', 5, 8, { carry: true })] },
    { id: 'cook', idles: ['fire', 'stand'], loop: [st('barrels', 4, 6, { carry: true }), st('fire_e', 8, 12), st('sit_n', 10, 16)] },
    { id: 'skinner', idles: ['bench', 'lean'], loop: [st('crates', 4, 6, { carry: true }), st('hides', 7, 10), st('board', 5, 8, { act: 'lean' })] },
    { id: 'woodcutter', idles: ['lean', 'stand'], loop: [st('woodlot', 6, 9, { carry: true }), st('fire_e', 4, 6), st('woodlot2', 5, 8, { carry: true }), st('fire_w', 4, 6)] },
    { id: 'stablehand', idles: ['lean', 'stand'], loop: [st('lamp_s', 6, 10), st('sw_a', 2, 3, { sweep: true }), st('sw_b', 2, 3, { sweep: true }), st('sw_c', 2, 3, { sweep: true }), st('rail', 5, 8)] },
    { id: 'fletcher', idles: ['bench', 'stand'], loop: [st('stall_s', 8, 12, { act: 'bench' }), st('board', 5, 8, { act: 'lean' }), st('sit_e', 8, 12)] },
  ],
  chatter: [
    'Wolves again last night.', 'Mind the river road.', 'Fire\'s low. I\'ll fetch wood.', 'Quiet morning.',
    'The hunters are late back.', 'Smell that? Rain coming.', 'Have you eaten?', 'That new ranger looks able.',
    'Aldo burned the stew.', 'Horn from the south, did you hear?',
  ],
};

// ---------------------------------------------------------------------------------------------
// The Market Hall's middle: the placement list (what kind of thing, where, how big, solid or not). The
// stand-ins are built from the kit's pieces in src/world/mines.ts market(); a piece is built only where it
// keeps off the ways through the hall (the gate, descent, thane and terrace routes), the stalls and the
// pennant poles, on level floor (mines.ts HALL_BUILT says which were left out and why).
export interface HallPiece { kind: 'well' | 'table' | 'cart' | 'store' | 'workbench'; x: number; z: number; yaw: number; size: [number, number]; solid: boolean; note: string }
export const HALL_MIDDLE: HallPiece[] = [
  { kind: 'well', x: 52.5, z: -18.8, yaw: 0, size: [2.2, 2.2], solid: true, note: 'a stone cistern with a windlass and a little roof: the hall\'s drinking water' },
  { kind: 'table', x: 80.5, z: -23.5, yaw: 0, size: [2.4, 2.6], solid: true, note: 'a trestle table with a bench each side: the brewer\'s customers eat here' },
  { kind: 'table', x: 62, z: -26.2, yaw: 0.15, size: [2.2, 2.6], solid: true, note: 'a second trestle by the hearth, for the old delvers' },
  { kind: 'cart', x: 69.2, z: -10.2, yaw: 0.9, size: [1.2, 1.8], solid: true, note: 'a laden hand-cart the porters load from the stores' },
  { kind: 'store', x: 72.5, z: -24.5, yaw: 0.4, size: [2.4, 1.8], solid: true, note: 'crates, casks and sacks: the east store' },
  { kind: 'store', x: 56.6, z: -16.6, yaw: -0.3, size: [2.4, 1.8], solid: true, note: 'crates and barrels: the west store' },
  { kind: 'workbench', x: 71.5, z: -20.8, yaw: Math.PI / 2, size: [1.9, 0.8], solid: true, note: 'the tinker\'s bench with a vice and a lamp' },
];

const Y = MARKET_Y;
const MARKET: HubDef = {
  id: 'market', loc: 'market', realm: 'mines', centre: [59, -20], arrival: [84, -12], floor: Y, want: 6,
  spots: {
    well_w: ws(50.8, -18.9, 52.5, -18.8, 'bench'), well_e: ws(54.2, -18.4, 52.5, -18.8, 'bench'),
    table_n: ws(80.5, -21.7, 80.5, -23.5, 'sit', [80.5, -22.65]), table_s: ws(80.3, -25.3, 80.3, -23.5, 'sit', [80.3, -24.35]),
    hearth_t: ws(61.8, -24.4, 62, -26.2, 'sit', [61.8, -25.35]),
    cart: ws(70.9, -11.4, 69.2, -10.2, 'bench'),
    store_e: ws(73.4, -22.6, 72.5, -24.5, 'bench'), store_w: ws(58.4, -17.6, 56.6, -16.6, 'bench'),
    tinker: ws(72.7, -20.8, 71.5, -20.8, 'bench'),
    hearth_n: ws(58, -27.4, 58, -33, 'fire'), hearth_w: ws(52.4, -32, 58, -33, 'fire'), hearth_e: ws(63.6, -32.4, 58, -33, 'fire'),
    stall_tools: ws(73.8, -7.8, 75, -6, 'bench'), stall_cloth: ws(81, -18.2, 83, -18, 'bench'), stall_food: ws(37.9, -14.8, 36, -14, 'bench'),
    stall_lamps: ws(75.6, -26.4, 77, -27, 'bench'),
    dais_foot: ws(37.8, -20.4, 31, -22, 'lean'),
    dais_e: ws(34.3, -20.7, 40, -19, 'lean'), dais_s: ws(34.3, -23.4, 40, -25, 'lean'),
    sw_a: ws(59.5, -21.5, 59.5, -21.5, 'sweep'), sw_b: ws(63.0, -23.5, 63, -23.5, 'sweep'), sw_c: ws(66.0, -20.5, 66, -20.5, 'sweep'), sw_d: ws(62.0, -18.5, 62, -18.5, 'sweep'),
  },
  plans: [
    { id: 'thane', idles: ['stand', 'lean'], loop: [st('dais_e', 8, 14), st('dais_s', 8, 14)] },
    { id: 'brewer', idles: ['bench', 'lean'], loop: [st('well_e', 5, 7, { carry: true }), st('table_n', 5, 7, { act: 'bench' })] },
    { id: 'orefactor', idles: ['bench', 'lean'], loop: [st('store_w', 5, 7, { carry: true })] },
    { id: 'lampwright', idles: ['bench', 'stand'], loop: [st('store_e', 5, 7, { carry: true }), st('tinker', 6, 9, { act: 'talk' })] },
    { id: 'fishwife', idles: ['bench', 'stand'], loop: [st('stall_food', 5, 7, { carry: true }), st('store_w', 4, 6)] },
    { id: 'porter', idles: ['lean', 'stand'], loop: [st('store_e', 4, 6, { carry: true }), st('cart', 6, 8), st('store_w', 4, 6, { carry: true }), st('stall_cloth', 5, 7)] },
    { id: 'oldminer', idles: ['sit', 'lean'], loop: [st('hearth_w', 8, 12), st('hearth_t', 12, 18)] },
    { id: 'carter', idles: ['lean', 'stand'], loop: [st('store_e', 4, 6, { carry: true }), st('cart', 6, 8), st('stall_tools', 4, 6, { carry: true }), st('cart', 4, 6)] },
    { id: 'sweeper', idles: ['sweep', 'lean'], loop: [st('sw_a', 2, 3, { sweep: true }), st('sw_b', 2, 3, { sweep: true }), st('sw_c', 2, 3, { sweep: true }), st('sw_d', 2, 3, { sweep: true }), st('hearth_n', 5, 8)] },
    { id: 'tinker', idles: ['bench', 'stand'], loop: [st('stall_lamps', 6, 8), st('well_w', 4, 6, { carry: true }), st('table_s', 8, 12)] },
    { id: 'runner', idles: ['stand', 'lean'], loop: [st('dais_foot', 6, 8), st('stall_food', 4, 6), st('store_w', 3, 5), st('well_w', 4, 6)] },
  ],
  chatter: [
    'The pumps are quiet again.', 'Cart\'s late from the forge.', 'Mind your purse by the stair.', 'Good heat in the bowl today.',
    'Who\'s that surface-walker?', 'Ore\'s up a copper.', 'The thane wants a word.', 'Pass the salt, not the blindfish.',
  ],
};

// ---------------------------------------------------------------------------------------------
// Silverbough's plaza: a crescent of deck round the Heartpine (the trunk at 0, 0), the Speaker's dais and
// moon gate at -0.42 rad, a pavilion on each horn, a bench ring round the trunk, lamps round the rim
const PY = PLAZA_Y;
const PLAZA: HubDef = {
  id: 'plaza', loc: 'plaza', realm: 'canopy', centre: [0, 18], arrival: [-2, 30], floor: PY, want: 5,
  spots: {
    pav_e: ps(0.6, 17.2, 0.6, 18.6, 'bench'), pav_w: ps(-0.86, 15.9, -0.86, 17.2, 'bench'),
    bench_e: ps(0.35, 14.3, 0.35, 20, 'sit', polar(0.35, 13.2)), bench_w: ps(-0.12, 14.3, -0.12, 20, 'sit', polar(-0.12, 13.2)),
    dais_foot: ws(-3.9, 18.9, -7.25, 16.26, 'stand'), gate: ps(-0.42, 21.8, -0.42, 17.8, 'lean'),
    rim_e: ps(0.8, 24.8, 0.8, 30, 'lean'), rim_w: ps(-0.95, 22.6, -0.95, 30, 'lean'), rim_n: ps(0.22, 30.2, 0.22, 36, 'lean'),
    lamp_1: ps(-0.70, 25.6, -0.70, 26.7, 'bench'), lamp_2: ps(-0.48, 28.0, -0.48, 29.1, 'bench'),
    lamp_6: ps(0.40, 28.8, 0.40, 29.8, 'bench'), lamp_7: ps(0.62, 26.6, 0.62, 27.7, 'bench'),
    sw_a: ps(-0.1, 19.6, -0.1, 19.6, 'sweep'), sw_b: ps(0.1, 21.0, 0.1, 21.0, 'sweep'), sw_c: ps(0.3, 19.8, 0.3, 19.8, 'sweep'),
  },
  plans: [
    { id: 'speaker', idles: ['stand', 'talk'], loop: [st('gate', 6, 9), st('dais_foot', 8, 12, { act: 'talk' })] },
    { id: 'weaver', idles: ['bench', 'stand'], loop: [st('rim_e', 5, 8, { act: 'bench', carry: true }), st('pav_e', 6, 9)] },
    { id: 'herbalist', idles: ['bench', 'stand'], loop: [st('rim_w', 5, 8, { act: 'bench', carry: true }), st('pav_w', 6, 9), st('bench_w', 8, 12)] },
    { id: 'songkeeper', idles: ['sit', 'stand'], loop: [st('sw_b', 6, 9, { act: 'lean' }), st('dais_foot', 6, 10, { act: 'talk' })] },
    { id: 'sentinel', idles: ['lean', 'stand'], loop: [st('rim_e', 8, 12), st('lamp_7', 5, 7, { act: 'lean' }), st('rim_n', 8, 12)] },
    { id: 'silkgatherer', idles: ['bench', 'lean'], loop: [st('rim_n', 6, 8, { act: 'bench', carry: true }), st('pav_e', 5, 7)] },
    { id: 'lamptender', idles: ['lean', 'stand'], loop: [st('lamp_2', 4, 6), st('lamp_1', 4, 6), st('lamp_6', 4, 6), st('lamp_7', 4, 6)] },
    { id: 'acolyte', idles: ['sit', 'stand'], loop: [st('bench_e', 8, 12), st('dais_foot', 5, 8, { act: 'talk' }), st('sw_a', 2, 3, { sweep: true }), st('sw_c', 2, 3, { sweep: true })] },
    { id: 'boughwarden', idles: ['lean', 'stand'], loop: [st('rim_w', 6, 10), st('sw_a', 2, 3, { sweep: true }), st('sw_b', 2, 3, { sweep: true }), st('rim_e', 6, 10)] },
  ],
  chatter: [
    'The bough hummed at dawn.', 'Mind the inlay.', 'The webs are heavy today.', 'A ground-walker, up here?',
    'The lamps want trimming.', 'Thaenor is singing again.', 'Wind from the north.', 'The King\'s crown is quiet.',
  ],
};

export const HUBS: Record<string, HubDef> = { lodge: LODGE, market: MARKET, plaza: PLAZA };

/** The lodge's hunters at home between horn calls (./hunters.ts HOME_KEEP): the south bench's two seats, the
 *  east bench's far end (sat), and the hunt board (on their feet), in world x, z. */
export function lodgeHunterSpots(): [number, number, boolean][] {
  const sp: [number, number, boolean][] = [[10.6, -1.3, false], [11.8, -1.55, false], [14.2, 0.4, false], [9.2, 6.6, true], [9.2, 7.9, true]];
  return sp.map(([x, z, s]) => [...L(x, z), s] as [number, number, boolean]);
}

/** The hub a person belongs to (by their plan), if any. */
export function hubOf(id: string): HubDef | undefined { for (const h of Object.values(HUBS)) if (h.plans.some((p) => p.id === id)) return h; return undefined; }

/** A townsperson's home in world x, z (and the floor's height off the forest floor). */
export function folkHome(id: string): { x: number; y: number | null; z: number } | null {
  const t = TOWNSFOLK.find((f) => f.def.id === id); if (!t) return null;
  const [x, z] = t.site ? siteXZ(t.site, t.at[0], t.at[1]) : t.at;
  return { x, z, y: t.y ?? null };
}
/** The townsfolk's anchors as the site builders write them (src/world/kit.ts ANCHORS). */
export function folkAnchors(): Record<string, { x: number; y: number; z: number; ground: boolean }> {
  const out: Record<string, { x: number; y: number; z: number; ground: boolean }> = {};
  for (const t of TOWNSFOLK) { const h = folkHome(t.def.id)!; out['npc:' + t.def.id] = { x: h.x, y: h.y ?? groundHeight(h.x, h.z), z: h.z, ground: h.y === null }; }
  return out;
}
