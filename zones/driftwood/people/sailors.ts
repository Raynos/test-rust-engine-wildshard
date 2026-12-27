// The eight sailors and their boats (game/life/sailors.ts and sailorView.ts there). In that game each picks the next stop by
// chance. Here everybody has to see them at the same place, so they go round all the quiet stops in one ring, one behind the
// other, and so many are at each as that game lets. Where they would fight something they don't land: nobody is fought here.
import type { Matrix4 as Matrix } from 'three';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { person, steps, Walker, type Bone, type Form, type Ground, type Leg, type Life, type Look, type Move, type P3, type Place, type Step } from '@engine2/sdk/life';
import { SEA } from '../shaders/common.ts';
import { thing, type Body, type Room, type Sheet, type Stays } from './index.ts';

const SAILS = 7.5, WALKS = 1.7, CLIMBS = 3.5;
/** Seconds from one stop to the next, all told, and how much later each leaves than the one behind them. */
const ROUND = 170, LATER = 9;
/** The boat and who sits in it turn so slowly, in seconds: it is one boat. */
const TURNS = 0.9;
/** Metres: half of a boat's width and a little air, how high over the water its boards are, and where one sits at the tiller. */
const HULL = 0.8, BOARDS = 0.38, SEAT = new Vector3(0, 0, -1.15);
/** Metres of open water that one steps over between the boat and a pier. Where there is more, and that game has no plank there,
 *  they stay aboard: between the mast and the tiller, looking out over the side. */
const STEP = 1.5, ABOARD = new Matrix4().makeRotationY(Math.PI / 2).setPosition(0, BOARDS, -0.7);
type V2 = readonly [number, number];

export interface With {
  room: Room; sheet: Sheet; ground: Ground; walker: Walker; stays: Stays;
  bring(id: string, deep: boolean, speaks: number, add?: (b: Body) => Uint32Array[]): Promise<Body>;
  actors: Life['actors']; posts: { id: string; at: P3 }[]; forms: Form[]; looks: Look[]; moves: Move[]; skeletons: Bone[][]; left: string[];
}

/** Their legs go as fast as they get on over the ground, also up the steep way from the boat to a dock, as in that game. Only up a wall they are slower. */
const level = (way: Step[]): Step[] => way.map((p, i) => { const q = way[i + 1]; return q ? { ...p, seconds: Math.max(0.05, Math.hypot(q.x - p.x, q.z - p.z) / WALKS, Math.abs(q.y - p.y) / CLIMBS) } : p; });

export async function sailing(w: With): Promise<void> {
  const { room, sheet, ground, walker, left } = w, terrain = room.getTerrain(), height = (x: number, z: number): number => terrain.upperAt(x, z), sim = new room.Sailors(height), view = new room.SailorView(sim, null, null), stop = (id: string): any => room.stopById(id);
  /** Twice where two may be at once; the second stands `aside` metres further along. */
  const ring = [['camp_dock', 0], ['camp_fire', 0], ['camp_fire', 1.5], ['twin_palms', 0], ['stilt_dock', 0], ['port_dock', 0], ['port_market', 0], ['port_market', 1.4]] as const;

  // A boat goes where the water is deep enough and nothing solid is as wide or high as it is.
  const water = [0.8, 2.5].map((grid) => new Walker({ under: (x, z) => (height(x, z) < SEA - 0.5 ? SEA : undefined) }, walker.walls, { round: HULL, knee: -0.2, chest: 3.4, grid }));

  // ---- where each boat lies: a boat's length from any other, in water that carries it
  const moors: V2[] = [];
  for (const [id] of ring) {
    const { landing: [x, z] } = stop(id); let best: V2 | undefined, least = Infinity;
    for (let r = 2.6; r <= 16; r += 0.5) for (let i = 0, n = Math.round(r * 5); i < n; i++) {
      const a = i / n * 2 * Math.PI, p: V2 = [x + Math.cos(a) * r, z + Math.sin(a) * r], free = moors.every((m) => Math.hypot(m[0] - p[0], m[1] - p[1]) > 4.6);
      if (!free || r >= least || !floats(p, Math.atan2(x - p[0], z - p[1])) || !ashore(p, [x, z])) continue; best = p; least = r;
    }
    if (!best) throw new Error(`No boat can lie at ${id}`); moors.push(best);
  }
  /** A pier's edge or a rock's: on the way to the boat the ground is suddenly much lower. */
  function steep(at: V2, land: number, yaw: number): boolean {
    let last = land; for (let d = 0.3; d < 4; d += 0.3) { const h = ground.under(at[0] - Math.sin(yaw) * d, at[1] - Math.cos(yaw) * d, land + 0.3, 12) ?? -20; if (h < last - 0.7) return last > SEA; last = h; } return false;
  }
  /** Metres from the bow to the pier with nothing under one's feet. */
  function gap(p: V2, to: V2, land: number): number {
    const far = Math.hypot(to[0] - p[0], to[1] - p[1]); let open = 0;
    for (let d = 1.75; d < far; d += 0.05) if ((ground.under(p[0] + (to[0] - p[0]) * d / far, p[1] + (to[1] - p[1]) * d / far, land + 0.3, 12) ?? -20) < land - 0.6) open += 0.05;
    return open;
  }
  /** Where a beach is flat the boat lies off it, and the last metres are through the water. */
  function wades(p: V2, to: V2): P3[] {
    const long = Math.hypot(to[0] - p[0], to[1] - p[1]), out: P3[] = [];
    for (let d = 2; d < long - 0.2; d += 0.4) { const x = p[0] + (to[0] - p[0]) * d / long, z = p[1] + (to[1] - p[1]) * d / long; out.push([x, Math.max(ground.under(x, z, SEA + 2, 6) ?? -9, SEA - 0.8), z]); }
    return out;
  }
  /** Nothing stands in the way from the boat to the landing. */
  function ashore(p: V2, to: V2): boolean {
    const y = ground.under(to[0], to[1], SEA + 6, 9) ?? SEA, long = Math.hypot(to[0] - p[0], to[1] - p[1]);
    for (let d = 0.2; d < long; d += 0.2) if (walker.walls.touch(p[0] + (to[0] - p[0]) * d / long, p[1] + (to[1] - p[1]) * d / long, y + 0.3, y + 1.5, 0.2)) return false;
    return true;
  }
  /** Nothing solid is where the hull is, and there is water under it. */
  function floats(p: V2, yaw: number): boolean {
    for (const along of [-1.6, -0.5, 0.6, 1.6]) { const x = p[0] + Math.sin(yaw) * along, z = p[1] + Math.cos(yaw) * along; if (height(x, z) > SEA - 0.5 || walker.walls.touch(x, z, SEA - 0.2, SEA + 3.4, HULL)) return false; }
    return true;
  }

  // ---- how a boat rocks: whole numbers of each swing in one round, so that it comes back to where it began
  const T = 14, wave = (t: number, k: number, moored: boolean): Matrix => { const s = (n: number, by: number): number => Math.sin(2 * Math.PI * (n * t + by)); return new Matrix4().compose(new Vector3(0, s(4, k * 0.37) * 0.05, 0), new Quaternion().setFromEuler(new Euler(s(2, k * 0.61) * 0.04, 0, s(3, k * 0.23) * (moored ? 0.04 : 0.07) + (moored ? 0 : 0.05), 'YXZ')), new Vector3(1, 1, 1)); };
  const skeleton = w.skeletons.push([{ joint: [0, 0, 0] }]) - 1, rocks = [false, true].map((moored) => w.moves.push({ name: moored ? 'boat moored' : 'boat sails', seconds: T, loops: true, speed: 0, skeleton, moments: Array.from({ length: T * 4 }, (_, i) => { const e = wave(i / T / 4, 3, moored).elements; return Float32Array.from({ length: 12 }, (_, k) => e[(k % 4) * 4 + (k >> 2)]!); }) }) - 1);

  // ---- each part of the ring, the same for everybody: ashore over the bow, along the way there, and over the water to the next
  const long = (l: Step[]): number => l.slice(0, -1).reduce((n, p) => n + p.seconds, 0), parts = ring.map(([id, aside], here) => {
    const s = stop(id), moor = moors[here]!, yaw = Math.atan2(s.landing[0] - moor[0], s.landing[1] - moor[1]), land = ground.under(s.landing[0], s.landing[1], SEA + 6, 9); if (land === undefined) return `nothing to land on at ${s.name}`;
    const goal = s.walk.at(-1) as V2, face = s.face as number, spot: V2 = [goal[0] + Math.cos(face) * aside, goal[1] - Math.sin(face) * aside], first: P3 = [s.landing[0], land, s.landing[1]], path: P3[] = [];
    let from: P3 = first; for (const v of [...(s.walk as V2[]).slice(1, -1), spot]) { const part = Math.hypot(v[0] - from[0], v[1] - from[2]) < 0.05 ? [] : walker.way(from, v); if (!part) return `no way from the landing to ${s.name}`; path.push(...part); from = part.at(-1) ?? from; }
    const deck: P3 = [moor[0], SEA, moor[1]], over = (d: number, y: number): P3 => [moor[0] + Math.sin(yaw) * d, y, moor[1] + Math.cos(yaw) * d], ashore = level(steps(deck, [over(0.4, SEA + BOARDS), over(1.5, SEA + BOARDS + 0.1), ...(steep(s.landing, land, yaw) ? [over(1.7, land)] : wades(moor, s.landing)), first], WALKS)), way = path.length ? level(steps(first, path, WALKS)) : [], sea = lane(moor, moors[(here + 1) % ring.length]!, here);
    const wide = steep(s.landing, land, yaw) ? gap(moor, s.landing, land) : 0, aboard = wide > STEP; if (aboard) left.push(`the way ashore at ${s.name}: ${wide.toFixed(1)} m of open water lie there, so whoever comes stays aboard`);
    const sailed = long(sea), rests = ROUND - sailed - (aboard ? 0 : 2 * (long(ashore) + long(way))); if (rests < 30) throw new Error(`Only ${rests.toFixed(0)} s are left at ${s.name}`);
    return { aboard, id, kind: s.kind as string, moor, yaw, face, from, ashore, way, sea, sailed, rests };
  }), bad = parts.find((p) => typeof p === 'string'); if (bad) { left.push(`all sailors: ${bad as string}`); return; }

  for (const [i, def] of (room.SAILORS as any[]).entries()) {
    const state = sim.list.find((s: any) => s.def.id === def.id), b = await w.bring(def.id, false, 1, (me) => {
      // The weapon on the back and the rod in the hand, as sailorView.ts hangs them.
      const onto = (sock: string, m: Matrix, bone: number, g: any): Uint32Array => thing(sheet, g, new Matrix4().multiplyMatrices(me.body.sock[sock].matrixWorld, m), bone), back = me.body.sock.back.parent;
      const weapon = new Matrix4().compose(new Vector3(0.12, 0.3, 0.09), new Quaternion().setFromEuler(new Euler(-Math.PI / 2 - 0.12, 0, 0.5)), new Vector3(1, 1, 1));
      return [onto('back', weapon, me.bones.indexOf(back), room.weaponModel(def.weapon).mesh.geometry), onto('handR', new Matrix4(), me.bones.length, view.rodG)];
    });
    const seat = new Matrix4().makeTranslation(SEAT.x, SEAT.y, SEAT.z), at = (p: V2, yaw: number, y = SEA): Place => ({ x: p[0], y, z: p[1], yaw });
    const sails = b.move('sail', { seconds: T, carried: (t) => wave(t, 3, false).multiply(seat) }), walks = b.move('walk', { pace: WALKS }), fish = b.move('fish', { tool: true }), afloat = b.move('fish', { key: 'fish aboard', seconds: T, tool: true, carried: (t) => wave(t, 3, true).multiply(ABOARD) });

    // The ring once round, beginning at another stop than anybody else.
    const mine: Leg[] = [], boat: Leg[] = [];
    for (let k = 0; k < ring.length; k++) {
      const { aboard, id, kind, moor, yaw, face, from, ashore, way, sea, sailed, rests } = parts[(i + k) % ring.length] as Exclude<(typeof parts)[number], string>, place = at([from[0], from[2]], face, from[1]);
      boat.push({ at: at(moor, yaw), seconds: ROUND - sailed, does: rocks[1]!, ...(aboard ? { together: true } : {}) }, { way: sea, does: rocks[0]!, together: true });
      if (aboard) { mine.push({ at: at(moor, yaw), seconds: rests, does: afloat, together: true, stays: true }, { way: sea, does: sails, together: true }); continue; }
      w.posts.push({ id: `${def.id} at ${id}`, at: from });
      const does: Leg[] = kind === 'fish' ? [{ at: place, seconds: rests, does: fish }] : w.stays(b, kind === 'shop' ? 'talk' : 'sit', place, rests);
      mine.push({ way: ashore, does: walks }, ...(way.length ? [{ way, does: walks }] : []), ...does, ...(way.length ? [{ way, does: walks, back: true }] : []), { way: ashore, does: walks, back: true }, { way: sea, does: sails, together: true });
    }
    // The one ahead has left before the one behind arrives.
    const ahead = ROUND / 2 - i * LATER + ROUND * ring.length, manner = { notices: 0, turns: TURNS };
    w.actors.push(person({ id: def.id, form: b.form, look: b.look, plan: mine, ahead, talks: b.move('talk'), manner }));
    const { geometry } = view.boatMesh(state).mesh, base = thing(sheet, geometry, new Matrix4(), 0);
    w.forms.push({ levels: [base], until: [500, 500, 500], tall: 4.2, round: 4.6, skeleton });
    w.actors.push(person({ id: `boat-${def.id}`, form: w.forms.length - 1, look: b.look, plan: boat, ahead, talks: rocks[1]!, manner }));
  }

  /** From one mooring to the next: the game's own lanes, and round whatever is solid in the zone. */
  function lane(a: V2, b: V2, k: number): Step[] {
    const path = sim.lanes.path(a, b) as V2[], points: P3[] = []; let from: P3 = [a[0], SEA, a[1]];
    for (const p of path.slice(1)) { const part: P3[] | undefined = water[0]!.way(from, p, 4000) ?? water[1]!.way(from, p, 60_000); if (!part) throw new Error(`No boat gets from ${ring[k]![0]} to the next stop: ${from.map((v) => v.toFixed(0)).join(', ')} to ${p.map((v) => v.toFixed(0)).join(', ')}`); points.push(...part); from = part.at(-1)!; }
    return steps([a[0], SEA, a[1]], points, SAILS);
  }
}
