// The people of the Reach as that game has them on an evening before anything has happened: their own bodies, clothes, tools,
// shifts and words, and the market on Kitewick on its round. That game's own code runs for a while, and what everybody does
// there is written down. Nothing here is made up. What is left out, and why, is printed.
import { readFileSync } from 'node:fs';
import { Matrix4, Quaternion, Vector3, type Mesh, type Object3D } from 'three';
import { person, writeWebp, type Actor, type Bone, type Form, type Ground, type Leg, type Life, type LifeRecipe, type Move, type Step } from '@engine2/sdk/life';
import { all, fewer, Frame, HANDS, joined, Sheet, type Held, type Shot } from './body.ts';
import { imports, Market, Reach, type Room, type Someone, type Spot } from './folk.ts';
import { talkOf } from './words.ts';

/** Triangles of a body with all it carries: close, in the middle twice, and far. */
const MANY = [5800, 2900, 1450, 260] as const;
/** Steps a second of that game, and moments a second of who stands, who works with their hands, and who goes or throws. */
const RATE = 30, STANDS = 6, WORKS = 10, GOES = 10;
/** Seconds of a turn into the next piece of a way, as the engine has it. */
const TURNS = 0.45, EASY = 0.6;
const short = (a: number): number => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const smooth = (t: number): number => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** Where the engine has somebody on a way, so that a movement can be told from there. */
function along(way: readonly Step[], before: number, t: number): Spot {
  let k = 0, since = t; while (k < way.length - 2 && since >= way[k]!.seconds) since -= way[k++]!.seconds;
  const [a, b] = [way[k]!, way[k + 1]!], w = Math.min(1, since / a.seconds), was = k ? way[k - 1]!.yaw : before;
  return { x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w, z: a.z + (b.z - a.z) * w, yaw: was + short(a.yaw - was) * smooth(since / Math.min(TURNS, a.seconds)) };
}
/** A way with no more steps than it needs: nowhere further off than 3 cm or 6 degrees, and every moment of a brisk walk, so that its pace is the usual one. */
function wayOf(spots: readonly Spot[], every: number): Step[] {
  const out = [0], fits = (a: number, b: number): boolean => {
    const [A, B] = [spots[a]!, spots[b]!]; const far = Math.hypot(B.x - A.x, B.z - A.z), took = (b - a) * every; if (far > 5 || (far > took * 0.8 && took > 0.15)) return false;
    for (let i = a + 1; i < b; i++) { const w = (i - a) / (b - a), p = spots[i]!; if (Math.hypot(A.x + (B.x - A.x) * w - p.x, A.y + (B.y - A.y) * w - p.y, A.z + (B.z - A.z) * w - p.z) > 0.03 || Math.abs(short(p.yaw - A.yaw)) > 0.1) return false; }
    return true;
  };
  while (out.at(-1)! < spots.length - 1) { const a = out.at(-1)!; let b = a + 1; while (b + 1 < spots.length && fits(a, b + 1)) b++; out.push(b); }
  return out.map((i, k) => ({ ...spots[i]!, seconds: ((out[k + 1] ?? i + 1) - i) * every }));
}

interface Folk { who: Someone; frame: Frame; form: number; tall: number }
interface Seen { spot: Spot; shot: Shot }

async function make(room: Room, _folder: string, ground: Ground): Promise<Life> {
  const sheet = new Sheet(), forms: Form[] = [], moves: Move[] = [], actors: Actor[] = [], left: string[] = []; let skeleton: Bone[] | undefined;
  const reach = await Reach.open(room), floor = (p: Spot): number | undefined => ground.under(p.x, p.z, p.y + 0.3, 0.8);
  const unsure: string[] = [];

  const bodyOf = async (who: Someone): Promise<Folk> => {
    // Their body as that game shows it from a few metres: the one for a lens at their nose has 40,000 triangles.
    who.man.setDetail(false); const { mesh } = who.man.rig, frame = new Frame(mesh), from = sheet.add(mesh.geometry), parts = [all(mesh.geometry, from)]; skeleton ??= frame.joints();
    const hung: Mesh[] = []; for (const b of mesh.skeleton.bones) b.traverse((o: Object3D) => { if ((o as Mesh).isMesh && !hung.includes(o as Mesh)) hung.push(o as Mesh); });
    for (const o of hung) { const { bone, at } = frame.hangs(o); parts.push(all(o.geometry, sheet.add(o.geometry, bone, frame.rest(bone).multiply(at)))); }
    // What they hold is thin, and would be the first to go. So it has triangles of its own at every distance.
    const things = who.shapes.map((o, k) => all(o.geometry, sheet.add(o.geometry, frame.many - HANDS + k))); who.man.setDetail(true);
    const whole = joined(...parts), until = from + mesh.geometry.getAttribute('position').count, face = (c: number): boolean => { const [y, z] = [sheet.position[c * 3 + 1]!, sheet.position[c * 3 + 2]!]; return c >= from && c < until && y > 1.5 && y < 1.7 && z > 0.02; }, levels: Uint32Array[] = [];
    let last = whole, had = things; const most = things.reduce((n, t) => n + t.length / 3, 0);
    for (const [i, many] of MANY.entries()) {
      const share = Math.min(most, many * [0.16, 0.16, 0.18, 0.2][i]!); had = await Promise.all(had.map((t, k) => fewer(sheet, i < 2 ? things[k]! : t, Math.max(12, Math.floor(share * things[k]!.length / 3 / most)), () => false)));
      last = await fewer(sheet, i < 2 ? whole : last, Math.floor(many - had.reduce((n, t) => n + t.length / 3, 0)), face, [3, 2.2, 1.6, 1][i], i === 3); levels.push(joined(last, ...had));
    }
    return { who, frame, tall: who.man.scale, form: forms.push({ levels, until: [4.5, 10, 24], tall: 1.9, round: 1.5, shade: [70, 110] }) - 1 };
  };
  const root = (p: Spot, tall: number): Matrix4 => new Matrix4().compose(new Vector3(p.x, p.y + 250, p.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), p.yaw), new Vector3(tall, tall, tall));
  const see = (f: Folk, from?: Spot): Seen => { const spot = f.who.spot(); return { spot, shot: f.frame.take(root(from ?? spot, f.tall), f.who.held) }; };
  const move = (f: Folk, name: string, seconds: number, shots: readonly Shot[], loops: boolean): number => moves.push({ name, seconds, loops, speed: 0, moments: shots.map((s) => f.frame.moment(s)) }) - 1;
  /** Goes round over its own length, which is looked for: where it comes nearest to its beginning again. */
  const looped = (f: Folk, name: string, shots: readonly Shot[], rate: number): number => {
    const many = shots.length - 8, least = Math.round(rate * 2.5); let best = many, off = Infinity;
    for (let n = least; n <= many; n++) { let d = 0; for (let k = 0; k < 6; k++) d += Frame.apart(shots[k]!, shots[n + k]!); d *= 1 + 0.15 * (n / many); if (d < off) { off = d; best = n; } }
    const soft = Math.max(3, Math.round(best * 0.13)), loop = shots.slice(0, best);
    for (let k = 0; k < soft && best + k < shots.length; k++) loop[k] = Frame.between(shots[best + k]!, shots[k]!, (k + 1) / (soft + 1));
    return move(f, name, best / rate, loop, true);
  };

  // ---- who lives there: a place, for some a second one that they look after for half a minute, and a talk
  const folk = new Map<string, Folk>();
  for (const who of reach.people) {
    const on = reach.carrier(who.id); if (on) { left.push(`${who.name}: stands on something that moves or isn't there, "${on}"`); continue; }
    folk.set(who.id, await bodyOf(who));
  }
  const names = new Set(folk.keys()), days = new Map([...names].map((id) => [id, [] as Spot[]])), dt = 1 / RATE, DAY = 300, n = DAY * RATE;
  // One day only to see who goes when, and the next, which is the same, to write it down.
  for (let i = 0; i < n; i++) { reach.step(dt, names); for (const id of names) days.get(id)!.push(folk.get(id)!.who.spot()); }
  interface Part { kind: 'home' | 'out' | 'post' | 'back'; from: number; to: number; rate: number; seen: Seen[] }
  const parts = new Map<string, Part[]>(), SETTLE = Math.round(0.5 * RATE);
  for (const [id, day] of days) {
    const goes = day.map((p, i) => { const q = day[Math.max(0, i - 1)]!; return Math.hypot(p.x - q.x, p.z - q.z) > 0.02; }), runs: [number, number][] = [];
    goes.forEach((g, i) => { if (!g) return; const r = runs.at(-1); if (r && i - r[1] < 6) r[1] = i; else runs.push([i, i]); });
    const works = ['tam', 'ilse', 'ora'].includes(id), long = Math.round(16 * RATE), first = runs[0]?.[0] ?? n, home: Part = { kind: 'home', from: Math.min(20 * RATE, first - long - 10), to: Math.min(20 * RATE, first - long - 10) + long, rate: works ? WORKS : STANDS, seen: [] };
    // Two of them are taken straight through their own counter there, over it and under the deck. Here they stay at their work.
    const falls = runs.some(([a, b]) => day.slice(a, b).some((p, i, all) => i > 0 && Math.abs(p.y - all[i - 1]!.y) > 0.5)); if (falls) left.push(`${folk.get(id)!.who.name}'s walk: that game takes them through their own counter`);
    if (runs.length === 0 || falls) { parts.set(id, [home]); continue; }
    if (runs.length !== 2) throw new Error(`${id} goes ${runs.length} times a day`);
    const [out, back] = runs as [[number, number], [number, number]], o = { a: out[0] - 1, b: out[1] + SETTLE }, k = { a: back[0] - 1, b: back[1] + SETTLE };
    parts.set(id, [home, { kind: 'out', from: o.a, to: o.b, rate: GOES, seen: [] }, { kind: 'post', from: o.b, to: Math.min(k.a, o.b + long), rate: STANDS, seen: [] }, { kind: 'back', from: k.a, to: k.b, rate: GOES, seen: [] }]);
  }
  for (let i = 0; i < n; i++) {
    reach.step(dt, names);
    for (const [id, all] of parts) for (const p of all) if (i >= p.from && i <= p.to && (i - p.from) % Math.round(RATE / p.rate) === 0) p.seen.push(see(folk.get(id)!));
  }
  const feet = (name: string, p: Spot): Spot => { const y = floor(p); if (y === undefined) { unsure.push(`${name}: nothing to stand on at ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}`); return p; } if (Math.abs(y - p.y) > 0.08) unsure.push(`${name}: the ground here is ${(y - p.y).toFixed(2)} m from where that game has them`); return { ...p, y }; };
  for (const [id, f] of folk) {
    const { who } = f, all = parts.get(id)!, plan: Leg[] = [], [home, out, post, back] = all;
    const h = feet(who.name, home!.seen.at(-1)!.spot), stands = looped(f, `${id} ${['tam', 'ilse', 'ora'].includes(id) ? 'works' : 'stands'}`, home!.seen.map((s) => s.shot), home!.rate);
    if (!out || !post || !back) plan.push({ at: h, seconds: 20, does: stands });
    else {
      const at = feet(who.name, post.seen.at(-1)!.spot), trip = (p: Part, a: Spot, b: Spot): Leg => {
        const every = Math.round(RATE / p.rate) / RATE, spots = p.seen.map((s) => { const y = floor(s.spot) ?? s.spot.y; return { ...s.spot, y }; }); Object.assign(spots[0]!, { x: a.x, y: a.y, z: a.z }); Object.assign(spots.at(-1)!, { x: b.x, y: b.y, z: b.z });
        const way = spots.map((s, i): Step => ({ ...s, yaw: (spots[i + 1] ?? s).yaw, seconds: every })), shots = p.seen.map(({ spot, shot }, i) => { const at = along(way, a.yaw, i * every), lift = spot.y - spots[i]!.y, by = new Matrix4().copy(root(at, f.tall)).invert().multiply(root({ ...spot, y: spot.y - lift }, f.tall)); return moved(shot, by, f); });
        return { way, does: move(f, `${id} goes ${p.kind}`, (p.seen.length - 1) * every, shots, false), together: true };
      };
      const long = (p: Part): number => (p.seen.length - 1) * Math.round(RATE / p.rate) / RATE, away = (back.from - out.from) / RATE;
      plan.push({ at: h, seconds: DAY - away - long(back), does: stands }, trip(out, h, at), { at, seconds: away - long(out), does: looped(f, `${id} looks after things`, post.seen.map((s) => s.shot), STANDS) }, trip(back, at, h));
    }
    const said = talkOf(room, id, who.name, left);
    if (!said) { actors.push(person({ id, name: who.name, role: who.title, form: f.form, look: 0, size: f.tall, plan, talks: stands })); continue; }
    // A talk with a player before them, read by that game's own reading of the words.
    const shots: Shot[] = []; for (let i = 0; i < RATE * 13; i++) { reach.step(dt, new Set([id]), id, said.aloud.repeat(3)); if (i > RATE * 1.5 && i % 3 === 0) shots.push(see(f).shot); }
    for (let i = 0; i < RATE; i++) reach.step(dt, new Set([id]));
    if (['tam', 'ilse', 'ora'].includes(id)) (plan[0] as { stays?: boolean }).stays = true;
    actors.push(person({ id, name: who.name, role: who.title, form: f.form, look: 0, size: f.tall, plan, talks: looped(f, `${id} talks`, shots, WORKS), says: said.pages, ahead: 0, manner: { reach: 3, notices: 6.5, leaves: 5.5, eyes: 1.6 * f.tall, hint: 2.25 * f.tall } }));
  }

  // ---- the market: everybody's round is written down whole, so that what one throws the other catches
  const market = new Market(room, reach.zone), WAY = 66, BREAD = 24.6, PLUM = 3.38, stall: Folk[] = []; for (const who of market.people) stall.push(await bodyOf(who));
  const plans = stall.map((f, i) => ({ f, from: i < 8 ? market.begins(i) : i < 10 ? 70 : BREAD * 3 + 1.2, long: i < 8 ? WAY : i < 10 ? PLUM : BREAD, seen: [] as Seen[] })), soft = 6, every = 1 / GOES, sub = RATE / GOES;
  const line = (): readonly [string, string] => ['Good evening to you, and a good wind.', 'And to you. It will come back.'];
  const marks = plans.map((p) => Math.round(p.from * GOES)), last = Math.max(...plans.map((p, i) => marks[i]! + Math.ceil(p.long * GOES) + soft));
  for (let k = 1; k <= last * sub; k++) { market.step(dt, line); if (k % sub) continue; const at = k / sub; plans.forEach((p, i) => { if (at >= marks[i]! && at <= marks[i]! + Math.ceil(p.long * GOES) + soft) p.seen.push(see(p.f)); }); }
  plans.forEach(({ f, long, seen }, i) => {
    const count = Math.round(long * GOES), { who } = f, spots = seen.slice(0, count + 1).map((s) => ({ ...s.spot })), off = floor(spots[0]!); if (off === undefined || Math.abs(off - spots[0]!.y) > 0.08) unsure.push(`${who.name}: ${off === undefined ? 'no ground' : `the ground is ${(off - spots[0]!.y).toFixed(2)} m from where that game has them`}`);
    let plan: Leg[], shots: Shot[];
    if (i === 8 || i === 9) {
      // They stay within a hand's width, so they have a spot and their body does the rest.
      const at: Spot = { x: mean(spots.map((s) => s.x)), y: spots[0]!.y, z: mean(spots.map((s) => s.z)), yaw: mean(spots.map((s) => s.yaw)) }; shots = seen.map((s) => moved(s.shot, root(at, f.tall).invert().multiply(root(s.spot, f.tall)), f)); plan = [{ at, seconds: long, does: -1, together: true }];
    } else {
      eased(spots); spots[count] = { ...spots[0]! }; const step = long / count, way = wayOf(spots, step); way.forEach((s, k) => { const n = way[k + 1]; s.yaw = n ? s.yaw + short(n.yaw - s.yaw) : s.yaw; });
      shots = seen.map((s, k) => moved(s.shot, root(along(way, way.at(-2)!.yaw, Math.min(long - 1e-3, (k % count) * step)), f.tall).invert().multiply(root(spots[k % count]!, f.tall)), f)); plan = [{ way, does: -1, together: true }];
    }
    const loop = shots.slice(0, count); for (let k = 0; k < soft && count + k < shots.length; k++) loop[k] = Frame.between(shots[count + k]!, shots[k]!, (k + 1) / (soft + 1));
    const does = moves.push({ name: `${who.id} on the market`, seconds: long, loops: true, speed: 0, moments: loop.map((s) => f.frame.moment(s)) }) - 1; plan[0]!.does = does;
    const whole = 'seconds' in plan[0]! ? plan[0]!.seconds : long; actors.push(person({ id: who.id, name: who.name, role: who.title, form: f.form, look: 0, size: f.tall, plan, talks: does, ahead: ((-marks[i]! / GOES) % whole + whole) % whole, manner: { notices: 0 } }));
  });
  left.push('the twelve of the market: what they say to one another is only overheard there, and nobody can speak to them');

  for (const l of left) console.log(`  left out: ${l}`); for (const u of unsure) console.log(`  look at: ${u}`);
  const talkers = actors.filter((a) => a.says?.length);
  console.log(`  ${actors.length} people, ${talkers.length} to talk to, ${talkers.reduce((k, a) => k + a.says!.length, 0)} pages; without a word: ${actors.filter((a) => !a.says?.length).map((a) => a.name).join(', ')}`);
  console.log(`  ${moves.length} movements, ${moves.reduce((k, m) => k + m.moments.length, 0)} moments; triangles by level, least to most: ${[0, 1, 2, 3].map((k) => { const c = forms.map((f) => f.levels[k]!.length / 3).sort((x, y) => x - y); return `${c[0]}-${c.at(-1)}`; }).join(', ')}`);
  return {
    zone: 'sky-reach', skeletons: [skeleton!], corners: sheet.done(), forms, looks: [[]], moves, actors, shading: readFileSync(new URL('look.wgsl', import.meta.url), 'utf8'), picture: pictureOf(room),
    // As `story.css` there has it: plum glass under a thread of gold.
    box: {
      font: 'system-ui, sans-serif', wide: '690 0.94', foot: '0.051', pad: '17 31 16', round: '4', box: '#151123f7 #1f172bf0', shade: '0.3', edge: '1 solid #ffcd72', side: '0 solid #ffcd72',
      plate: '#2d1d31', plate_edge: '#ae7447', name: '20 #ffdc94', role: '10 #e3cba8', text: '15 1.13 18 #fff6e7', more: '#ffdc94', key: '#3a2b3d #7d6858 #fff1d7',
    },
  };
}
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
/** The same moment, told from somewhere else: what hangs on nothing moves, and all that hangs on it goes along. */
function moved(shot: Shot, by: Matrix4, f: Folk): Shot {
  const own = f.frame.mesh.skeleton.bones.length;
  return shot.map((s, i) => { if (i > 0 && i < own) return s; if (i >= own + (f.who.held as Held[]).length) return s; const m = new Matrix4().compose(s.move, s.turn, s.size.x > 1e-6 ? s.size : new Vector3(1, 1, 1)).premultiply(by), o = { move: new Vector3(), turn: new Quaternion(), size: new Vector3() }; m.decompose(o.move, o.turn, o.size); if (s.size.x <= 1e-6) o.size.setScalar(0); return o; });
}
/** One of them stands a hand's width further at once there when their round begins again. Here it takes them a second and a half. */
function eased(spots: Spot[]): void {
  for (let i = 1; i < spots.length; i++) {
    const [a, b] = [spots[i - 1]!, spots[i]!], dx = b.x - a.x, dz = b.z - a.z; if (Math.hypot(dx, dz) < 0.1 || Math.hypot(dx, dz) > 0.6 || Math.hypot(b.x - (spots[i + 1] ?? b).x, b.z - (spots[i + 1] ?? b).z) > 0.06) continue;
    const n = Math.min(15, i); for (let k = 1; k <= n; k++) { const w = 1 - k / (n + 1); spots[i - k]!.x += dx * w; spots[i - k]!.z += dz * w; }
  }
}
/** That game's plate of grain, stone, chips and cedar. The engine reads colours as light, so they are written as the eye sees them. */
function pictureOf(room: Room): Uint8Array {
  const { data, width, height } = room.detailPlate().image as { data: Uint8Array; width: number; height: number }, enc = (v: number): number => Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255);
  return new Uint8Array(writeWebp({ data: Uint8Array.from(data, (v, i) => (i % 4 < 3 ? enc(v / 255) : v)), width, height }, 90).bytes);
}
export default { imports, make } satisfies LifeRecipe;
