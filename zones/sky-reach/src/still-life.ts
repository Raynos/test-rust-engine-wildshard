// The room's own frame loop with nobody home: a player far away who does nothing, no quests, no fights.
// It lets the zone read real motion from the room's code instead of guessing it.
import { Vector3 } from 'three';

/** Answers any question with a harmless "no", so game code that still runs changes nothing. */
function nobody(known: Record<string, unknown> = {}): any {
  const nothing: any = new Proxy(function () { /* nothing */ }, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === Symbol.iterator ? function* () { /* empty */ } : k === 'then' ? undefined : k === 'length' ? 0 : undefined),
    apply: () => undefined,
  });
  return new Proxy(known, { get: (t, k) => (k in t ? t[k as string] : k === 'then' ? undefined : nothing), set: (t, k, v) => { t[k as string] = v; return true; } });
}
/** An ordinary open day: the pirate ship is out, and the great updraft blows. The storm still sits on the Crown. */
const OPEN = new Set(['cinder_gull', 'great_updraft', 'board', 'threaded_line']);
export function standStill(): any {
  const player = nobody({ pos: new Vector3(0, 5000, 5000), vel: new Vector3(), yaw: 0, platform: null, mode: 'foot', alive: true, launched: false, currentRiver: null, vehicle: null, grounded: true, firstPerson: false, boostT: 0, speed01: 0 });
  const rpg = nobody({ flag: () => 0, unlocked: (id: string) => OPEN.has(id), inventory: { count: () => 0, has: () => false }, core: { bus: { on: () => () => {} }, toast: () => {} }, inCombat: false, quests: nobody({ progress: () => undefined, active: [], completed: new Set() }), happenings: nobody({ isActive: () => false }), level: 1, dialog: null, dead: false });
  return { player, rpg, combat: nobody({ enemies: [], inCombat: () => false }), fx: nobody() };
}
/** Starts the room's loop. Returns a step function that moves time on. */
export function run(zone: any, lazy: (name: string, why: string) => void = () => {}): (dt: number) => void {
  const ctx = standStill(), bad = new Set<unknown>();
  zone.ctx = null;
  try { zone.bind(ctx); } catch (e) { lazy('bind', String(e)); zone.ctx = ctx; }
  const ticks = [...zone.ticks]; zone.ticks.length = 0;
  for (const [i, f] of ticks.entries()) zone.ticks.push((dt: number, c: unknown) => {
    if (bad.has(f)) return;
    try { f(dt, c); } catch (e) { bad.add(f); lazy(`tick ${i}`, String((e as Error).stack).split('\n').slice(0, 3).join(' | ')); }
  });
  return (dt) => zone.update(dt);
}
