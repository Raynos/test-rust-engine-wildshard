// The people of Pine Hollow as that game has them once its story is told: the lodge's, the camps', the dwarves' under the
// crag and the elves' in the crowns, with their own bodies, clothes, places, rounds and words. Nothing here is made up. What
// is left out, and why, is printed.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BufferAttribute, Object3D } from 'three';
import { groundOf, person, Walker, wallsOf, type Form, type Ground, type Life, type LifeRecipe, type Look, type Move, type OpenPack, type Page } from '@engine2/sdk/life';
import { DIM } from '../shaders/light.ts';
import { dressed, light, PALETTE, Sheet, type Room, type Stats } from './bodies.ts';
import { crews, hunters, thing, type Prop } from './crews.ts';
import { Stage, type Has } from './moves.ts';
import { HOMES } from './places.ts';
import { solidOf } from './solid.ts';
import { apart, days, lasts, legsOf, type Who } from './rounds.ts';

/** Metres from which the coarser body is drawn, and those in which one can speak to somebody (world/actors.ts and game/director.ts), or to one of a pair on the road (game/life/partyview.ts). */
const FAR_FROM = 14, REACH = 3.4, PAIRS = 2.25;
/** Corners that all who share some have together at most (docs/life-format.md), and those that one more person adds at most. */
const FAMILY = 65535, MOST = 24000;
/** What Maren calls the gun of somebody who carries none. */
const UNARMED = 'kit';
/**
 * What one can ask on any day: the scene of the room's `repliesFor` ('' for what fits every scene) and the question. Those that are
 * left out need a step of the story: a seal in one's hand, a cart to ride, a thief's letter. Two at a time, as the room shows them.
 */
const ASKED: Record<string, [scene: string, asks: string][]> = {
  warden: [['mq9_king/home/warden', 'Who took the dawn watch?'], ['mq9_king/home/warden', 'Is there a bed for me?'], ['', 'Who came back?'], ['', 'I’ll take the road.']],
  huntmaster: [['', 'What sign do I want?'], ['', 'Leave the mark to me.']],
  miller: [['', 'Is the wheel safe?']],
  sawyer: [['mq3_barrow/back/sawyer', 'Can you rebuild the mill?']],
  ranger: [['', 'Which trail is older?'], ['', 'I can read the sign.']],
  jory: [['', 'Stay off the bridge.']],
  thane: [['', 'How many are below?'], ['', 'I’ll go down.']],
  smith: [['', 'What does the metal tell you?']],
  cartmaster: [['', 'Which rail runs true?'], ['mq5_seal/carts/cartmaster', 'Can you hear trouble ahead?'], ['mq5_seal/carts/cartmaster', 'Which lever is the brake?']],
  delver: [['', 'How deep?'], ['', 'I’ll listen first.'], ['mq8_seed/torvi/delver', 'Who were the other three?'], ['mq8_seed/torvi/delver', 'Do you count the journey down?']],
  lifttender: [['', 'Will the rope hold?'], ['', 'I’ll wait for your hand.'], ['mq7_silverbough/call/lifttender', 'Where should I stand?']],
  speaker: [['', 'Can the tree feel it?'], ['mq7_silverbough/speaker/speaker', 'When did the King fall silent?'], ['mq7_silverbough/speaker/speaker', 'Why wait a season?']],
  archivist: [['', 'Is there a record?'], ['', 'Tell me what was lost.'], ['mq7_silverbough/archive/archivist', 'Where do the songs agree?']],
};
/** What they say in a scene of the room that holds on any day after it, behind their everyday lines. */
const ALSO: Record<string, string[]> = {
  warden: ['Welcome home.', 'Dwarves at the market, elves on the lift. My lodge has never been so crowded.'],
  miller: ['Listen to that. The whole valley sounds right again.'],
  sawyer: ['Ever wonder why there’s an iron ring in that pine above the mill?'],
  thane: ['The forge is singing. I\'d forgotten what that sounds like.'],
  cartmaster: ['If you see a cart go by with a trout in it, send it back.'],
  delver: ['See these empty hooks? I used to hang the tags here at the end of a shift.'],
};

const imports = `
export { Avatar } from './src/game/avatar';
export { buildGear } from './src/chars/gear';
export { NPC_LOOKS, LIFE_LOOKS, MAREN, varyLook, buildPerson } from './src/chars/person';
export { NPCS } from './src/game/data/npcs';
export { repliesFor } from './src/game/data/replies';
export { HUBS, TACK_STAND, lodgeHunterSpots } from './src/game/life/hubs';
export { CREWS, shiftAt, shiftDuration, memberAt, report } from './src/game/life/parties';
export { HUNTERS } from './src/game/life/roster';
export { Kit, kitHold } from './src/world/kit';
export { planned } from './src/game/life/life';
export { roundsFor } from './src/game/life/town';
export { duty } from './src/game/life/stations';
export { FitTack, saddleStand } from './src/world/tack';
export { groundHeight } from './src/world/layout';
export { recording } from './src/audio/speech';`;

async function make(room: Room, folder: string, _: Ground, pack: OpenPack): Promise<Life> {
  const solid = solidOf(pack), ground = groundOf(solid);
  // Pictures and canvases are for the screen, and here is none: the soft disc under everybody's feet is the engine's.
  (globalThis as unknown as { Image: unknown }).Image ??= class { decode(): Promise<void> { return Promise.resolve(); } };
  (globalThis as unknown as { document: { createElement: unknown } }).document.createElement = () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true }) });
  const sheet = new Sheet(), forms: Form[] = [], looks: Look[] = [], moves: Move[] = [], left: string[] = [], stages = new Map<string, Stage>(), feet = new Walker(ground, wallsOf(solid), { round: 0.24, knee: 0.45 }), stats: Stats = { corners: 0, mixed: 0, off: 0 };

  // ---- who is there, in the order in which the room numbers them: their hair, skin and face hang on that number
  const byPlace = new Map<string, any[]>(); for (const n of Object.values(room.NPCS) as any[]) { const l = byPlace.get(n.loc); if (l) l.push(n); else byPlace.set(n.loc, [n]); }
  const folk: { n: Who & { title: string; look: string; barks: string[] }; look: any; cloak: boolean }[] = []; let number = 0;
  for (const n of [...byPlace.values()].flat()) {
    const i = ++number, kind = room.NPC_LOOKS[n.look] ?? room.NPC_LOOKS.hunter, own = n.look === 'miller' || n.look === 'dwarf_thane' || n.look.startsWith('elf');
    const look = n.id === 'warden' ? room.MAREN : room.varyLook(kind.look, i * 7 + n.id.length * 131 + n.id.charCodeAt(0), own); if (n.id === 'tanner') Object.assign(look, { garb: 'apron', beard: 0.46, hairStyle: 'shag', hair: 0x665142, tunic: 0x31595c, jerkin: 0x7b492a });
    if (n.id === 'huntmaster') number++; // his board has the next number
    if (!HOMES[n.id]) { left.push(`${n.name}: nobody says where their home is`); continue; }
    folk.push({ n, look, cloak: !!kind.cloak });
  }

  // ---- who is on the road, or home from a hunt
  const homes = Object.values(HOMES), on = crews(room, feet, left), road = [...on.people, ...hunters(room, feet, ground, homes, left)];

  // ---- their bodies, trade by trade: whoever shares corners has to lie together in the file
  const stage = (name: string, look: any, cloak: boolean, has?: Has): Stage => { let s = stages.get(name); if (!s) { stages.set(name, s = new Stage(room, look, cloak, stages.size, moves, has)); s.name = name; } return s; };
  const batches = new Map<string, { number: number; corners: number }>();
  /** `gear`: what hangs at them. `held`: what they have in the right hand, or a sack under it. */
  const body = (o: { name: string; kind: string; look: any; stage: Stage; cloak: boolean; gear?: { loadout: string[]; bandolier: boolean }; held?: Object3D; floor: number }): { form: number; look: number; tall: number; eyes: number } => {
    const { look, stage: s } = o, batch = batches.get(o.kind) ?? { number: 0, corners: 0 }; batches.set(o.kind, batch); if (batch.corners > FAMILY - MOST) { batch.number++; batch.corners = 0; }
    const trade = o.kind + ' ' + batch.number, skin = room.buildPerson(look, 1), first = sheet.length, u = skin.u, hand = s.hand('R');
    const [near, far] = [1, 0.5].map((detail) => {
      const worn = o.gear ? [room.buildGear(room.buildPerson(look, detail), { ...o.gear, drawn: null, charms: [] })] : [], flesh = dressed(room, sheet, trade + ' ' + detail, look, detail, s.folded, worn, stats), cape = o.cloak ? s.cloak(sheet, trade) : [], held = !o.held ? [] : s.sack >= 0 ? thing(sheet, trade, o.held, s.sack) : thing(sheet, trade, o.held, hand.bone, hand.at);
      return Uint32Array.from([...flesh, ...cape, ...held]);
    }) as [Uint32Array, Uint32Array];
    const own = sheet.length - first; batch.corners += own; if (own > MOST) throw new Error(o.name + ' is made of ' + own + ' corners');
    const P = skin.mesh.geometry.getAttribute('position') as BufferAttribute; let tall = 0; for (let v = 0; v < P.count; v++) tall = Math.max(tall, P.getY(v));
    const beside = [o.floor, u.uWeathered.value, o.floor < -15 ? 1 : 0]; looks.push([...PALETTE.map((p, k) => [...light(look[p]), beside[k] ?? 0]), u.uEyeA.value.toArray(), u.uEyeB.value.toArray()]);
    return { form: forms.push({ levels: [near, near, near, far], until: [FAR_FROM, FAR_FROM, FAR_FROM], tall, round: 1.6, shade: [40, 70], skeleton: [...stages.values()].indexOf(s) }) - 1, look: looks.length - 1, tall, eyes: skin.skel.at('eyeL').y as number };
  };
  const made = new Map([...folk].sort((a, b) => (a.n.look < b.n.look ? -1 : +(a.n.look > b.n.look))).map((f) => {
    const { n, look, cloak } = f, s = stage((look.frame ? (look.frame.leg < 1 ? 'dwarf' : 'elf') : 'human') + (cloak ? ' with a cloak' : ''), look, cloak);
    return [f, { stage: s, ...body({ name: n.name, kind: n.id === 'warden' || n.id === 'tanner' ? n.look + ' ' + n.id : n.look, look, stage: s, cloak, floor: HOMES[n.id]![1], ...(look.warden ? { gear: { loadout: [], bandolier: true } } : {}) }) }] as const;
  })), bodies = folk.map((f) => made.get(f)!);
  const roamers = road.map((o) => { const s = stage(o.stage, o.look, o.cloak, o.has); return { o, stage: s, ...body({ name: o.name, kind: o.stage, look: o.look, stage: s, cloak: o.cloak, gear: { loadout: [o.carry], bandolier: o.belt }, ...(o.held ? { held: o.held } : {}), floor: o.home[1] }) }; });

  // ---- their days. Everybody of one place goes round in the same time
  const all = days(room, folk.map((f) => f.n), feet, left), of = new Map(all.map((d) => [d.day.id, d])), actors: Life['actors'] = [], plans = new Map<string, { plan: ReturnType<typeof legsOf>; ahead: number }>();
  for (const [loc, here] of byPlace) {
    const ids = here.filter((n) => of.has(n.id)), at = (n: Who): number => folk.findIndex((f) => f.n.id === n.id), quiet: string[] = [];
    const plan = (n: Who, long?: number): ReturnType<typeof legsOf> => legsOf(of.get(n.id)!, n, bodies[at(n)]!.stage, feet, ground, long === undefined ? left : quiet, long), sum = (p: ReturnType<typeof legsOf>): number => p.reduce((s, l) => s + lasts(l), 0);
    const long = Math.max(...ids.map((n) => sum(plan(n)))), ready = ids.map((n) => plan(n, long)), off = ready.map(sum), { ahead, near } = apart(ready, long);
    off.forEach((s, i) => { if (Math.abs(s - long) > 0.01) console.log(`  ${ids[i]!.name}'s round takes ${s.toFixed(1)} s and not ${long.toFixed(1)}`); });
    for (const m of near) console.log(`  ${ids[m.a]!.name} and ${ids[m.b]!.name} come as near as ${m.metres.toFixed(2)} m, ${m.seconds.toFixed(1)} s of ${long.toFixed(0)}`);
    if (ids.length > 1) console.log(`  ${loc}: ${ids.length} people, a round of ${long.toFixed(0)} s`);
    ids.forEach((n, i) => plans.set(n.id, { plan: ready[i]!, ahead: ahead[i]! }));
  }

  // ---- what they say
  const spoken = (who: string, text: string): string | undefined => { const s = room.recording({ who, text }) as string | null | undefined; return s && existsSync(join(folder, 'public/voice', `${s}.mp3`)) ? s : undefined; };
  let mute = 0;
  folk.forEach(({ n }, i) => {
    const b = bodies[i]!, day = plans.get(n.id)!, page = (who: string, text: string): Pick<Page, 'says' | 'sound' | 'by'> => { const sound = spoken(who, text); if (!sound) mute++; return { says: text.replace('{dryGear}', UNARMED), ...(sound ? { sound } : {}), ...(who === 'You' ? { by: 'You' } : {}) }; };
    // What stands in the lists above is the room's own, word for word, and recorded there.
    const own = (who: string, text: string): string => { if (!spoken(who, text)) throw new Error(`${n.id}: that game has no recording of ${who}: ${text}`); return text; };
    const lines = [...n.barks, ...(ALSO[n.id] ?? []).map((t) => own(n.name, t))], many = lines.length;
    const asks = (ASKED[n.id] ?? []).map(([scene, q]) => { const pair = (room.repliesFor(scene, n.id) as [string, string][]).find(([w]) => w === q); if (!pair) throw new Error(`${n.id}: nobody asks there: ${q}`); return [own('You', q), own(n.name, pair[1])] as const; });
    // At every visit the next of their lines, and then from the first again.
    const says: Page[] = lines.map((t, k): Page => ({ ...page(n.name, t), next: -1, ...(many > 1 ? { when: [['times', '=', k, many]] } : {}) }));
    const answers = asks.map(([q, a]) => { const at = says.length; says.push({ ...page('You', q), next: at + 1 }, { ...page(n.name, a), next: -1 }); return { says: q, next: at }; });
    // The next two at every visit, and after the last the first again.
    if (answers.length) says.slice(0, many).forEach((p, k) => { p.answers = [...new Set([0, 1].map((o) => answers[(k * 2 + o) % answers.length]!))]; });
    actors.push(person({ id: n.id, name: n.name, role: n.title, form: b.form, look: b.look, plan: day.plan, ahead: day.ahead, talks: b.stage.move('speak'), says, manner: { reach: REACH, notices: 6, leaves: 6, eyes: b.eyes, hint: b.tall + 0.25 } }));
  });
  for (const f of ['tanner', 'sorrel', 'quartermaster']) { const n = folk.find((o) => o.n.id === f)?.n; if (n && !n.barks.some((t) => spoken(n.name, t))) left.push(`${n.name}: that game has no recording of what they say, so it is text`); }

  for (const { o, stage: s, form, look, tall, eyes } of roamers) {
    const says: Page[] = o.lines.map((t, k): Page => { const sound = spoken(o.name, t); if (!sound) mute++; return { says: t, ...(sound ? { sound } : {}), next: -1, ...(o.lines.length > 1 ? { when: [['times', '=', k, o.lines.length]] } : {}) }; });
    actors.push(person({ id: o.id, name: o.name, role: o.role, form, look, plan: o.legs(s), ahead: o.ahead, talks: s.move(o.talks), ...(says.length ? { says } : {}), manner: { reach: PAIRS, notices: 6, leaves: 6, eyes, hint: tall + 0.25 } }));
  }
  if (roamers.some(({ o }) => !o.lines.length)) left.push('the words of the ten hunters: that game has them only as text of its horn, about beasts and calls for help; their horses, and where they hunt');

  // ---- things: the trestle with the saddle that Willem works at, which stands there only once he is back, and what the pairs work at
  {
    const own = stages.size, t = room.TACK_STAND, still = moves.push({ name: 'lies', seconds: 1, loops: true, speed: 0, moments: [Float32Array.from([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0])], skeleton: own }) - 1;
    const all: Prop[] = [{ id: 'saddle-trestle', what: room.saddleStand(), at: { x: t.x, y: ground.under(t.x, t.z, room.groundHeight(t.x, t.z) + 1.3, 2.6)!, z: t.z, yaw: t.yaw }, gone: 0, there: 60 }, ...on.props];
    for (const p of all) {
      const levels = [Uint32Array.from(thing(sheet, 'things', p.what))]; forms.push({ levels, until: [FAR_FROM, FAR_FROM, FAR_FROM], tall: p.id === 'saddle-trestle' ? 1.3 : 0.5, round: 1.2, shade: [40, 70], skeleton: own }); looks.push([[0, 0, 0, p.at.y], [0, 0, 0, 0], [0, 0, 0, p.at.y < -15 ? 1 : 0]]);
      actors.push(person({ id: p.id, form: forms.length - 1, look: looks.length - 1, plan: [...(p.gone ? [{ at: p.at, seconds: p.gone, does: still, hidden: true }] : []), { at: p.at, seconds: p.there, does: still }], talks: still }));
    }
  }

  for (const l of new Set(left)) console.log(`  left out: ${l}`);
  for (const s of stages.values()) console.log(`  ${s.name}: ${s.bones.length} bones; a finger is ${(s.stiff * 1000).toFixed(1)} mm off at most${s.cloth ? `, the cloak ${(s.mean * 1000).toFixed(1)} mm on the mean and ${(s.cloth * 1000).toFixed(0)} at most` : ''}`);
  console.log(`  ${actors.length} actors, ${actors.reduce((k, a) => k + (a.says?.length ?? 0), 0)} lines, ${mute} of them without a recording; ${stats.mixed} triangles keep colours of their own, the others are ${(stats.off * 255).toFixed(1)} steps of 255 off at most; ${sheet.length} corners; ${moves.length} movements, ${(moves.reduce((k, m) => k + m.moments.length * m.moments[0]!.length * 4, 0) / 1e6).toFixed(1)} MB of moments`);
  const v3 = (c: readonly number[]): string => `vec3f(${c.map((v) => v.toFixed(5)).join(', ')})`, by = (c: readonly number[], k: number): number[] => c.map((v) => v * k), sum = (a: readonly number[], b: readonly number[]): number[] => a.map((v, i) => v + b[i]!);
  // The light of the zone (zone.ts), and that of the room's forest and mines (core/realmenv.ts there).
  const words: Record<string, string> = {
    sun: v3(by([1, 0.78, 0.52], 5.6)), up: v3(sum(by([0.57, 0.66, 0.72], 1.6), by([0.62, 0.7, 0.84], 0.85))), down: v3(by([0.24, 0.2, 0.1], 1.6)), woodsky: v3(by([0.57, 0.66, 0.72], 1.6)), woodground: v3(by([0.24, 0.2, 0.1], 1.6)),
    cavesky: v3(by([0.36, 0.44, 0.58], 0.26)), caveground: v3(by([0.26, 0.19, 0.12], 0.26)), cavelift: v3(by([1, 0.8, 0.58], 0.9 * (1 - 0.26))), dim: DIM.toFixed(3), open: '0.4', strength: '1.3',
  };
  return {
    zone: 'pine-hollow', skeletons: [...[...stages.values()].map((s) => s.bones), [{ joint: [0, 0, 0] }]], corners: sheet.done(), forms, looks, moves, actors,
    shading: readFileSync(new URL('look.wgsl', import.meta.url), 'utf8').replace(/@(\w+)/g, (all, w: string) => words[w] ?? all),
    // As hud.css has it for a wide screen, in the words of `web/talk.js`.
    box: {
      font: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, sans-serif', wide: '620 0.92', foot: '0.11', pad: '12 16 14', round: '0', box: '#101310e6 #0a0c0af0', shade: '0.25', edge: '1 solid #e3c27a52', side: '1 solid #e3c27a52',
      name: '15 #e3c27a', role: '11 #b8b3a4', text: '15 1.42 17 #f1ecdf', more: '#b8b3a4', key: '#171a15d9 #e3c27a52 #f1ecdf', types: '34 0 0',
    },
  };
}

export default { imports, make } satisfies LifeRecipe;
