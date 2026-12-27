// Those who are on the road: the lodge's three working pairs, whose whole shift that game reckons from its clock, and its ten
// hunters, who here are home between two hunts. And the things that the pairs work at.
import type { BufferAttribute, BufferGeometry, Mesh, Object3D } from 'three';
import { Color, Matrix4, Vector3 } from 'three';
import { steps, yawTo, type Leg, type P3, type Place, type Step, type Walker } from '@engine2/sdk/life';
import { CLOTH, kindOf, LEATHER, METAL, WOOD, type Room, type Sheet } from './bodies.ts';
import { level } from './rounds.ts';
import { MARCH, PACE, type Act, type Has, type Stage } from './moves.ts';

/** What the room's kit makes its things of. It gives them pictures; at the size of these things that is a colour with a grain. */
const STUFF: Record<string, readonly [made: number, colour: number]> = {
  old: [WOOD, 0x6b5038], dark: [WOOD, 0x3f2d20], pale: [WOOD, 0xa08a66], silver: [WOOD, 0x9a9484], bark: [WOOD, 0x4a4036], black: [WOOD, 0x0c0a09], hide: [LEATHER, 0x6b4426], canvas: [CLOTH, 0xc4b494], rope: [CLOTH, 0x80705c],
  dyeT: [CLOTH, 0x31595c], dyeY: [CLOTH, 0xb4772f], steel: [METAL, 0x86878a], bronze: [METAL, 0xa08040],
};
/** The corners of something that doesn't bend, all on one bone, and its triangles. */
export function thing(sheet: Sheet, name: string, o: Object3D, bone = 0, at = new Vector3()): number[] {
  const list: number[] = []; o.updateMatrixWorld(true);
  o.traverse((c) => {
    const m = c as Mesh; if (!m.isMesh) return; const [made, colour] = STUFF[m.name.slice(m.name.indexOf(':') + 1)] ?? STUFF.old!, g = m.geometry.clone().applyMatrix4(new Matrix4().makeTranslation(at).multiply(m.matrixWorld)) as BufferGeometry, P = g.getAttribute('position') as BufferAttribute, N = g.getAttribute('normal') as BufferAttribute, rgb = new Color(colour).toArray().map((v) => v ** (1 / 2.2));
    for (const v of g.index?.array ?? Array.from({ length: P.count }, (_, k) => k)) list.push(sheet.add(name, { at: [P.getX(v), P.getY(v), P.getZ(v)], out: [N.getX(v), N.getY(v), N.getZ(v)], uv: [0, 0], bones: [bone], weights: [1], colour: [rgb[0]!, rgb[1]!, rgb[2]!, 0.85], kind: kindOf(false, made, 0) }));
  });
  return list;
}

// ---- the things, built as that game builds them (game/life/partyview.ts there)
const built = (room: Room, name: string, build: (k: any) => void): Object3D => { const k = new room.Kit(0, 0, 0); room.kitHold(() => build(k)); return k.finish(null, name) as Object3D; };
const axe = (room: Room): Object3D => built(room, 'axe', (k) => { k.log('pale', 0.024, 0.02, 0, 0.024, -0.61, 0.025, 0.017); k.box('steel', 0.024, -0.55, 0.006, 0.048, 0.08, 0.114); k.box('steel', 0.024, -0.55, -0.085, 0.026, 0.12, 0.087); k.box('silver', 0.024, -0.55, -0.135, 0.01, 0.13, 0.015); });
const sack = (room: Room): Object3D => built(room, 'sack', (k) => {
  k.limb('canvas', [[0, 0, 0, 0.11], [0, 0.05, 0, 0.145], [0, 0.17, 0, 0.155], [-0.012, 0.28, 0, 0.128], [0, 0.38, 0, 0.048], [0, 0.445, 0, 0.079]], { seg: 10, gnarl: 0.11, steps: 12 }); k.log('hide', 0, 0.348, 0, 0, 0.393, 0, 0.072, { r2: 0.055 });
  k.limb('rope', [[-0.06, 0.375, 0, 0.013], [-0.048, 0.51, 0, 0.013], [0.045, 0.51, 0, 0.013], [0.06, 0.375, 0, 0.013]]); k.log('rope', 0, 0.13, 0, 0, 0.145, 0, 0.159, { seg: 10 });
});
const print = (room: Room): Object3D => built(room, 'print', (k) => { for (const s of [-1, 1]) { k.stone('dark', s * 0.054, 0, 0, 0.096, 0.03, 0.185, s * 0.2); k.stone('black', s * 0.05, 0.01, 0, 0.085, 0.025, 0.15, s * 0.22); k.stone('dark', s * 0.07, 0, -0.12, 0.044, 0.019, 0.042, s * 0.16); } });
const log = (room: Room, i: number): Object3D => built(room, `log ${i}`, (k) => { const r = 0.18 - i * 0.018; k.log('bark', -0.56, 0, 0, 0.56, 0, 0, r, { r2: r - 0.018, seg: 10 }); for (const s of [-1, 1]) k.log('pale', s * 0.55, 0, 0, s * 0.564, 0, 0, r - 0.035, { seg: 10 }); if (i !== 1) k.limb('bark', [[0, 0, 0, 0.07], [0.09, 0.07, 0.34, 0.052], [0.4, 0.16, 0.52, 0.02]]); });

export interface Other {
  id: string; name: string; role: string; look: any; stage: string; has: Has; cloak: boolean; carry: string; belt: boolean; /** What is in the hand, or hangs from it. */ held?: Object3D;
  legs(stage: Stage): Leg[]; ahead: number; talks: Act; lines: string[]; home: P3;
}
export interface Prop { id: string; what: Object3D; at: Place; /** Seconds of the round in which it isn't there yet, and those in which it is. Whatever is always there has 0 and any. */ gone: number; there: number }

/** Where one walks: at the height of what one finds under one's feet, coming from the ground of the land or from the hall's floor. */
const landed = (feet: Walker, floor: (x: number, z: number) => number, who: string) => ([x, z]: readonly number[]): P3 => { const f = floor(x!, z!), y = feet.land(x!, z!, f + 1.2, 2.4); if (y === undefined) throw new Error(`${who}: nothing to walk on at ${x!.toFixed(1)}, ${z!.toFixed(1)}`); return [x!, y, z!]; };
const place = (p: P3, yaw: number): Place => ({ x: p[0], y: p[1], z: p[2], yaw });

/** The pairs. Their first shift is behind them, as it is there for whoever comes back: the pine on the bend is cut. */
export function crews(room: Room, feet: Walker, left: string[]): { people: Other[]; props: Prop[] } {
  const people: Other[] = [], props: Prop[] = [];
  for (const c of room.CREWS as any[]) {
    const long = room.shiftDuration(c) as number, at = (t: number): any => room.shiftAt(c, long - c.offset + t), land = landed(feet, room.groundHeight, c.name), hall = landed(feet, () => -34, c.name), trail = c.id === 'trail', relief = c.id === 'relief';
    let work = c.meet, home = 0; while (at(work).stage !== 'work') work += 0.02; home = work + c.job; while (at(home).stage !== 'home') home += 0.02;
    [0, 1].forEach((i) => {
      const member = c.people[i], hood = !trail && !i, base = room.varyLook(room.LIFE_LOOKS[member.look], 911 + member.level * 73, true), look = { ...base, cloak: c.color, tunic: i ? base.tunic : c.color, hood, mantle: !hood };
      // A point of the way every second and a half, on their own side of the road.
      const track: { p: P3; mines: boolean }[] = []; for (let t = c.meet; t < work; t += 1.5) { const s = at(t + 0.001); track.push({ p: (s.mines ? hall : land)(room.memberAt(s, i)), mines: s.mines }); } { const s = at(work + 0.05); track.push({ p: (s.mines ? hall : land)(room.memberAt(s, i)), mines: s.mines }); }
      const out = track.filter((o) => !o.mines).map((o) => o.p), inside = track.filter((o) => o.mines).map((o) => o.p), first = out[0]!, end = (inside.length ? inside : out).at(-1)!, turn = (i ? -1 : 1) * Math.PI / 2, yaw = at(1).yaw as number, there = at(work + 1).yaw as number;
      const legs = (s: Stage): Leg[] => {
        const waits = s.move(trail ? 'axe stand' : relief ? 'sack stand' : 'stand'), rests = s.move(trail ? 'axe stand' : 'stand'), goes = s.move(trail ? 'axe march' : relief ? 'sack march' : 'march'), returns = s.move(trail ? 'axe march' : 'march'), way = (p: P3[]): Step[] => steps(p[0]!, level(feet, p[0]!, p.slice(1)), MARCH), door = (p: P3, y: number): Leg => ({ at: place(p, y), seconds: 0.4, does: rests, hidden: true });
        const does: Leg[] = relief ? [...(i ? [{ at: place(end, there), seconds: i, does: waits }] : []), { at: place(end, there), seconds: 1.6, does: s.move('sack down'), together: true }, { at: place(end, there), seconds: c.job - 1.6 - i, does: rests }]
          : [{ at: place(end, there), seconds: c.job, does: s.move(i ? (trail ? 'axe watch' : 'watch') : trail ? 'axe kneel' : 'kneel'), stays: true }];
        const go = way(out), on = inside.length ? way(inside) : undefined;
        return [
          { at: place(first, yaw + turn), seconds: c.meet, does: waits }, { way: go, does: goes }, ...(on ? [door(out.at(-1)!, go.at(-1)!.yaw), door(inside[0]!, on[0]!.yaw), { way: on, does: goes }] : []), ...does,
          ...(on ? [{ way: on, does: returns, back: true } as Leg, door(inside[0]!, on[0]!.yaw + Math.PI), door(out.at(-1)!, go.at(-1)!.yaw + Math.PI)] : []), { way: go, does: returns, back: true }, { at: place(first, yaw + turn), seconds: c.rest, does: rests },
        ];
      };
      // Word for word what they say on a later shift. Which of it fits the hour of the shift the box can't know: they take turns.
      const lines = [...new Set((['out', 'work', 'home'] as const).map((stage) => room.report(c, { stage, round: 1 }, i, new Set()) as string))];
      people.push({ id: `crew-${member.name.split(' ')[0].toLowerCase()}`, name: member.name, role: c.name, look, stage: trail ? 'human with an axe' : relief ? 'human with a sack' : 'human with a bow', has: { carry: [c.id === 'hart' ? 'bow' : 'revolver'], ...(trail ? { fingers: 'axe stand' } : relief ? { fingers: 'sack stand', sack: true } : {}) }, cloak: false, carry: c.id === 'hart' ? 'bow' : 'revolver', belt: trail && i === 1, ...(trail ? { held: axe(room) } : relief ? { held: sack(room) } : {}), legs, ahead: c.offset + (i ? 0.35 : 0), talks: trail ? 'axe stand' : 'stand', lines, home: first });
    });
    const pts = c.hall ?? c.road, [x, z] = pts.at(-1), [px, pz] = pts.at(-2), yaw = Math.atan2(x - px, z - pz), many = trail ? [log(room, 0), log(room, 1), log(room, 2)] : relief ? [sack(room), sack(room)] : [print(room), print(room), print(room), print(room)];
    many.forEach((what, i) => {
      const offset = trail ? -0.19 + (i - 1) * 1.12 + 2.53 - i * 0.68 : relief ? (i ? 0.22 : -0.9) : (i % 2 ? 0.14 : -0.14) - 0.18, ahead = 0.63 + (trail ? 0.33 + i * 0.07 : relief ? 0 : i * 0.42), up = trail ? 0.144 - i * 0.018 : relief ? 0 : 0.012, dx = x + Math.sin(yaw) * ahead + Math.cos(yaw) * offset, dz = z + Math.cos(yaw) * ahead - Math.sin(yaw) * offset, p = (relief ? hall : land)([dx, dz]);
      const gone = relief ? work + i + 1.6 : 0; props.push({ id: `${c.id}-${i}`, what, at: { x: dx, y: p[1] + up, z: dz, yaw: yaw + (trail ? 1.53 : 0) }, gone, there: long - gone });
    });
  }
  if (!people.length) left.push('the working pairs: none was found');
  return { people, props };
}

/** The fires that burn where the hunters of the outposts sleep (`settleFires` in the room's game/life/places.ts, run while its builders build). The mill has none: there it is the open place that the room picks. */
const FIRES: Record<string, readonly [number, number]> = { lodge: [-52.03, 125.94], cabin: [59.92, 84.59], camp1: [74, 198], sawmill: [-185.94, 43.32], mill: [137.61, 20] };
/** Whether no stone lies on a way, however small, and no rope hangs over it: every 5 cm the ground is as high as before, or nearly, and nothing touches them. */
const even = (feet: Walker, a: P3, way: readonly P3[]): boolean => { let y = a[1]; return [a, ...way].every((p, i, all) => { const q = all[i + 1]; if (!q) return true; const n = Math.ceil(Math.hypot(q[0] - p[0], q[2] - p[2]) / 0.05); for (let k = 1; k <= n; k++) { const h = feet.land(p[0] + (q[0] - p[0]) * k / n, p[2] + (q[2] - p[2]) * k / n, y + 1, 2); if (h === undefined || Math.abs(h - y) > 0.12 || feet.touch(p[0] + (q[0] - p[0]) * k / n, p[2] + (q[2] - p[2]) * k / n, h)) return false; y = h; } return true; }); };
/** Metres from a fire at which they sit, and seconds that they stay before they move round it. */
const ROUND = [2.4, 2.1, 2.8, 3.2], STAYS = 38;
/** The hunters, between two hunts: the lodge's on its benches and at its board, the others by their own fire. `taken`: where somebody else stands. */
export function hunters(room: Room, feet: Walker, ground: { under(x: number, z: number, from: number, drop: number): number | undefined }, taken: readonly P3[], left: string[]): Other[] {
  const spots = room.lodgeHunterSpots() as [number, number, boolean][], held: P3[] = [...taken], out: Other[] = []; let n = 0;
  for (const h of room.HUNTERS as any[]) {
    const fire = FIRES[h.home]!, look = room.LIFE_LOOKS[h.look], facing = (p: P3): number => yawTo(p, [fire[0], 0, fire[1]]); let legs: ((s: Stage) => Leg[]) | undefined, home: P3 | undefined, talks: Act = 'stand';
    const spot = h.home === 'lodge' ? spots[n++] : undefined;
    if (spot) {
      const [x, z, stands] = spot, floor = feet.land(x, z, room.groundHeight(x, z) + 0.3, 1.2);
      if (stands && floor !== undefined) { const b = room.HUBS.lodge.spots.board, at: P3 = [x, floor, z]; home = at; legs = (s) => [{ at: place(at, yawTo(at, [b.fx, 0, b.fz])), seconds: STAYS, does: s.move('stand') }]; }
      if (!stands) {
        // The seat's middle, from the side that looks at the fire.
        const seat = [0, 0.15, 0.3].flatMap((r) => Array.from({ length: 8 }, (_, k) => [x + Math.sin(k * Math.PI / 4) * r, z + Math.cos(k * Math.PI / 4) * r] as const)).map(([sx, sz]) => ({ sx, sz, top: ground.under(sx, sz, room.groundHeight(sx, sz) + 0.8, 0.7) })).find((q) => q.top !== undefined && q.top - room.groundHeight(q.sx, q.sz) > 0.3);
        if (seat) { const base = room.groundHeight(seat.sx, seat.sz) as number, at: P3 = [seat.sx, base + Math.max(-0.1, Math.min(0.3, seat.top! - base - 0.42)), seat.sz], yaw = facing(at); home = at; talks = 'bank'; legs = (s) => [{ at: place([at[0] + Math.sin(yaw) * 0.12, at[1], at[2] + Math.cos(yaw) * 0.12], yaw), seconds: STAYS, does: s.move('bank'), stays: true }]; }
      }
    } else {
      // On the ground by the fire, now on one side and now on another.
      const free: P3[] = []; for (const r of ROUND) for (let k = 0; k < 16; k++) { const x = fire[0] + Math.sin(k * Math.PI / 8) * r, z = fire[1] + Math.cos(k * Math.PI / 8) * r, y = feet.land(x, z, room.groundHeight(x, z) + 0.4, 1.2); if (y === undefined || Math.abs(y - room.groundHeight(x, z)) > 0.25 || feet.touch(x, z, y) || held.some((p) => Math.hypot(p[0] - x, p[2] - z) < 1.4)) continue; free.push([x, y, z]); }
      for (const a of free) { const w = free.filter((b) => Math.hypot(b[0] - a[0], b[2] - a[2]) > 1.8).map((b) => ({ b, w: feet.way(a, [b[0], b[2]]), back: feet.way(b, [a[0], a[2]]) })).find((o) => o.w?.length && o.back && !o.w.some((q) => Math.hypot(q[0] - fire[0], q[2] - fire[1]) < 1.3) && even(feet, a, o.w)); if (!w) continue;
        const b = w.w!.at(-1)!; home = a; held.push(a, b); talks = 'ground'; legs = (s) => { const go = steps(a, level(feet, a, w.w!), PACE), sits = s.move('ground'), walks = s.move('walk'); return [{ at: place(a, facing(a)), seconds: STAYS, does: sits, stays: true }, { way: go, does: walks }, { at: place(b, facing(b)), seconds: STAYS, does: sits, stays: true }, { way: go, does: walks, back: true }]; }; break; }
      if (!legs && free[0]) { const a = free[0]; home = a; held.push(a); talks = 'ground'; legs = (s) => [{ at: place(a, facing(a)), seconds: STAYS, does: s.move('ground'), stays: true }]; }
    }
    if (!legs || !home) { left.push(`${h.name}: no room at the ${h.home}`); continue; }
    out.push({ id: `hunter-${h.id}`, name: h.name, role: h.title, look, stage: h.weapon === 'revolver' ? 'human with a cloak' : 'human with a cloak and a gun', has: h.weapon === 'revolver' ? {} : { carry: [h.weapon] }, cloak: true, carry: h.weapon, belt: false, legs, ahead: out.length * 11, talks, lines: [], home });
  }
  return out;
}
