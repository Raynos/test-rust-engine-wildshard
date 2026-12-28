// The people of the Signal Dunes as that game has them on a golden evening: their own bodies, clothes, tools, work, ways
// and words. The town's own code runs for a while, and what everybody does there is written down. Nothing here is made up.
// What is left out, and why, is printed.
import { readFileSync } from 'node:fs';
import type { Matrix4 as M4, Mesh, Object3D } from 'three';
import { Matrix4 } from 'three';
import '../src/cuts/browser.ts';
import { person, writeWebp, type Actor, type Bone, type Form, type Ground, type Leg, type Life, type LifeRecipe, type Move, type Page } from '@engine2/sdk/life';
import { all, carried, fewer, Frame as Rig, joined, Sheet, type Shot } from './body.ts';
import { build, imports, watch, type Room, type Someone } from './town.ts';
import { bitsOf, floorAt, RATE, round, secondsOf, strayed, together, turned, wayOf, type Bit, type Frame, type Pose } from './trace.ts';
import type { OpenPack } from '@engine2/sdk/read';
import { bends, goRound, Solids } from './bend.ts';
import { camels, Herd, manner } from './camel.ts';
import { talkOf } from './words.ts';

/** The browser that a room is given: with canvases, unlike the engine's own. */
const page = globalThis.document;
/** Triangles of a body with all it carries: close, in the middle twice, and far. */
const MANY = [5600, 2900, 1450, 260] as const;
/** Moments a second of those who stand and work, and of those who walk. */
const STILL = 7, GOES = 14;
/** Longer than so many seconds, what somebody does goes round by itself. */
const ONCE = 6.5;

/** One body, with what hangs on it, and all that it was seen to do. */
class Body {
  readonly v: any; readonly rig: Rig; readonly form: number; readonly held: Object3D[] = [];
  constructor(v: any, rig: Rig, form: number, held: Object3D[]) { this.v = v; this.rig = rig; this.form = form; this.held = held; }
}

async function make(room: Room, _folder: string, ground: Ground, pack: OpenPack): Promise<Life> {
  await build(room, page); const { G, THREE } = room;
  const sheet = new Sheet(), forms: Form[] = [], moves: Move[] = [], left: string[] = [], actors: Actor[] = [], had = new Map<string, number>(); const skeletons: Bone[][] = [];
  const { people } = watch(room, 1500, RATE), caravans = caravanFolk(room, pack);

  /** Which bone something is moved to while they work, if any. */
  const inHand = (v: any, jobs: Pose[]): Set<Object3D> => {
    const own = carried(v.body.mesh), was = own.map((o) => o.parent), out = new Set<Object3D>();
    for (const pose of jobs) { Object.assign(v.pose, pose); for (let k = 0; k < 12; k++) v.update(1 / RATE); own.forEach((o, i) => { if (o.parent !== was[i] || !o.visible) out.add(o); }); }
    Object.assign(v.pose, { action: 'idle', task: '', gesture: '', speed: 0 }); for (let k = 0; k < 40; k++) v.update(1 / RATE);
    // What is always in a hand moves as the hand does.
    return out;
  };
  const bodyOf = async (v: any, jobs: Pose[]): Promise<Body> => {
    room.G.scene.add(v.root); v.update(0); const rig = new Rig(v.body.mesh, v.root), loose = inHand(v, jobs), held: Object3D[] = [];
    if (!skeletons.length) skeletons.push(rig.joints(room.BONE_NAMES));
    const g = v.body.mesh.geometry, from = sheet.body(g, ['lidL', 'lidR', 'irisL', 'irisR'].map((n) => room.BONE_NAMES.indexOf(n))), street = all(g, from, g.userData.street), parts: Uint32Array[] = [];
    v.root.updateWorldMatrix(true, true);
    for (const o of carried(v.body.mesh) as Mesh[]) {
      const { bone, at: there } = rig.hangs(o), free = loose.has(o); if (free) held.push(o); if (held.length > 2) throw new Error('Three things in their hands');
      // A thing in a hand has its own bone. All others go with the bone they hang on, from where that is in the resting body.
      const at: M4 = free ? new Matrix4() : rig.rest(bone).multiply(there); parts.push(all(o.geometry, sheet.prop(o.geometry, free ? rig.many - 3 + held.length : bone, at, o.material as { roughness?: number })));
    }
    const whole = joined(street, ...parts), face = (c: number): boolean => { const [y, z] = [sheet.position[c * 3 + 1]!, sheet.position[c * 3 + 2]!]; return c >= from && y > 1.55 && y < 1.76 && z > 0.02; }, levels: Uint32Array[] = [];
    let last = whole; for (const [i, many] of MANY.entries()) levels.push(last = await fewer(sheet, i < 2 ? whole : last, many, face, [2.6, 2.2, 1.6, 1][i], i === 3));
    return new Body(v, rig, forms.push({ levels, until: [4.5, 10, 24], tall: 1.85, round: 1.5, shade: [70, 110] }) - 1, held);
  };

  const step = (a: Shot, b: Shot): number => a.reduce((n, s, i) => Math.max(n, s.turn.angleTo(b[i]!.turn) + s.move.distanceTo(b[i]!.move)), 0);
  /** What they do at `pose`, with a clock that goes on. Looped over its own length, which is looked for. */
  const record = (b: Body, name: string, pose: Pose, o: { once?: Frame[]; least?: number; most?: number } = {}): number => {
    const key = `${name}`, known = had.get(key); if (known !== undefined) return known;
    const { v } = b, dt = 1 / 60, walks = pose.speed > 0.05, rate = walks ? GOES : STILL, shot = (): Shot => b.rig.take(b.held);
    v.root.position.set(0, 0, 0); v.root.rotation.set(0, 0, 0);
    let shots: Shot[] = [], seconds: number;
    if (o.once) {
      seconds = o.once.length / RATE; const n = Math.max(2, Math.ceil(seconds * rate) + 1), every = (seconds / (n - 1)) * RATE;
      Object.assign(v.pose, pose, { task: '', gesture: '', action: 'idle' }); for (let k = 0; k < 60; k++) v.update(dt);
      let k = 0; o.once.forEach((f, i) => { Object.assign(v.pose, f.pose, { speed: 0, aimYaw: 0 }); v.update(1 / RATE); while (k < n && i >= Math.min(k * every, o.once!.length - 1) - 1e-6) { shots.push(shot()); k++; } });
    } else {
      const many = Math.round((o.most ?? 14) * rate), set = (t: number): void => { Object.assign(v.pose, pose, { aimYaw: 0, taskTime: t, actionT: pose.progress || (t % 4) / 4 }); };
      let t = 0; for (let k = 0; k < 240; k++) { set(t += dt); v.update(dt); }
      const each = 60 / rate; let due = 0; for (let k = 0; shots.length < many + 8; k++) { if (k >= due) { shots.push(shot()); due += each; } set(t += dt); v.update(dt); }
      // Its length is where it comes nearest to its beginning again.
      const least = Math.max(3, Math.round((o.least ?? 2) * rate)); let best = least, off = Infinity;
      for (let n = least; n <= many; n++) { let d = 0; for (let k = 0; k < 6; k++) d += step(shots[k]!, shots[n + k]!); d *= 1 + 0.15 * (n / many); if (d < off) { off = d; best = n; } }
      const soft = Math.max(2, Math.round(best * (walks ? 0.15 : 0.12)));
      const loop = shots.slice(0, best); for (let k = 0; k < soft && best + k < shots.length; k++) loop[k] = Rig.between(shots[best + k]!, shots[k]!, (k + 1) / (soft + 1));
      shots = loop; seconds = best / rate;
    }
    const n = moves.push({ name, seconds, loops: !o.once, speed: walks ? pose.speed : 0, moments: shots.map((s) => b.rig.moment(s)) }) - 1; had.set(key, n); return n;
  };
  const middle = (b: Bit): Pose => { const p = b.frames[b.frames.length >> 1]!.pose; return b.goes ? { ...p, speed: Math.round([...b.frames.map((f) => f.pose.speed)].sort((x, y) => x - y)[b.frames.length >> 1]! * 100) / 100, action: 'idle' } : p; };
  const does = (b: Body, who: string, bit: Bit): { n: number; once: boolean } => {
    const pose = middle(bit), seconds = bit.frames.length / RATE;
    if (bit.goes) return { n: record(b, `${b.held.length ? who : styleOf(b)} walks ${pose.task === 'carry_jug' ? 'with a jug ' : ''}${pose.speed.toFixed(2)}`, pose, { least: 0.7, most: 2.6 }), once: false };
    const once = seconds < ONCE && !!pose.task && pose.action !== 'sit';
    return { n: record(b, `${who} ${pose.gesture || pose.task || pose.action}${pose.action === 'sit' ? ' sitting' : ''}`, pose, once ? { once: bit.frames } : {}), once };
  };
  const styleOf = (b: Body): string => `${b.v.idle ?? ''}`;
  const planOf = (name: string, bits: Bit[], doing: (bit: Bit) => { n: number; once: boolean }): Leg[] | undefined => {
    const plan: Leg[] = [];
    for (const [i, bit] of bits.entries()) {
      const { n, once } = doing(bit), f = bit.frames.at(-1)!;
      if (bit.goes) { const next = bits[(i + 1) % bits.length]!.frames.at(-1)!, way = wayOf(ground, bit.frames, next); if (!way) { left.push(`${name}: the way leaves the ground of this build of the zone`); return undefined; } plan.push({ way, does: n }); continue; }
      const y = floorAt(ground, f.x, f.y, f.z); if (y === undefined) { left.push(`${name}: nothing to stand on at ${f.x.toFixed(1)}, ${f.z.toFixed(1)}`); return undefined; }
      plan.push({ at: { x: f.x, y, z: f.z, yaw: turned(f.yaw) }, seconds: bit.frames.length / RATE, does: n, ...(once ? { together: true } : {}), ...(bit.key.startsWith('sit') ? { stays: true } : {}) });
    }
    return plan;
  };

  // ---- those who live in the town, work there or come through
  for (const p of people) {
    const bits = bitsOf(p.frames), r = round(bits, 60);
    if (!r && new Set(bits.map((b) => b.key)).size > 4) { left.push(`${p.name}: no round of theirs comes back to where it began`); continue; }
    const day = r ?? [bits.at(-1)!], jobs = day.map(middle), v = p.kind === 'resident' ? room.makeNpc(p.id) : room.makeHumanKind(p.def.kind, p.def.seed, { ...p.def.wardrobe, color: p.def.color });
    const b = await bodyOf(v, jobs), plan = planOf(p.name, day, (bit) => does(b, p.id, bit)); if (!plan) continue;
    const words = talkOf(room, p, left), talk = (gesture: string): number => record(b, `${p.id} ${gesture ? `says, ${gesture}` : 'talks'}`, { ...jobs[0]!, action: 'talk', task: '', gesture, speed: 0, aimPitch: 0, progress: 0 }, { most: 9 });
    const says = words?.map(({ gesture, ...page }): Page => ({ ...page, ...(gesture ? { does: talk(gesture) } : {}) }));
    // Bayu and Dima carry together in that game, both in the same spot. Here one of them is half the round ahead.
    const ahead = p.id === 'dima' ? secondsOf(plan) / 2 : 0;
    actors.push(person({ id: p.id, name: p.name, role: p.title, form: b.form, look: 0, plan, ahead, talks: words ? talk('') : plan[0]!.does, says, manner: words ? { reach: 2.8, notices: 5, leaves: 5 } : { notices: 0 } }));
    if (p.id === 'dima') left.push('nobody, but Dima is half a round ahead of Bayu: in that game the two stand in one spot');
  }
  // Camels go through stones on the road there, so what stands out of the land doesn't count for their feet.
  const land = (x: number, _y: number, z: number): number => { const h: number = G.terrain.heightAt(x, z), y = floorAt(ground, x, h, z); return y !== undefined && y - h < 0.045 ? y : h; };
  const herd = new Herd(room, sheet, forms, moves, skeletons);
  for (const p of caravans) {
    const { bits: r, late } = together(p.frames, p.def.begins, p.def.lasts), from = (plan: Leg[]): number => ((-late / RATE) % secondsOf(plan) + secondsOf(plan)) % secondsOf(plan);
    if (p.def.kind === 'camel') {
if (!camels.there) continue; const c = await herd.one(p.def.seed), plan = herd.plan(r, c.size, land); actors.push(person({ id: p.id, form: c.form, look: 0, size: c.size, plan, ahead: from(plan), talks: c.talks, manner })); continue;
    }
    const v = room.makeHumanKind(p.def.kind, p.def.seed), b = await bodyOf(v, r.map(middle)), plan = planOf(p.name, r, (bit) => does(b, p.id, bit)); if (!plan) continue;
    const words = talkOf(room, p, left); actors.push(person({ id: p.id, name: p.name, role: p.title, form: b.form, look: 0, plan, ahead: from(plan), talks: record(b, `${p.id} talks`, { ...middle(r[0]!), action: 'talk', task: '', gesture: '', speed: 0 }, { most: 9 }), says: words?.map(({ gesture: _, ...page }) => page), manner: { reach: 2.6, notices: 5, leaves: 5 } }));
  }
  for (const id of new Set(caravans.map((p) => p.def.id as string))) { const off = strayed(actors.filter((a) => a.id.startsWith(`${id}-`))); if (off.length) throw new Error(off.join('; ')); }
  left.push('the Bounty Board: a thing with a shop\'s notices, no person', 'Bram, Suni, Luma, Enn, Salek and Nadi: they come only with their quests', "Imra's string: it goes only after a quest", ...(camels.there ? [] : ['the camels of both strings: not yet']));
  for (const l of left) console.log(`  left out: ${l}`);
  const talkers = actors.filter((a) => a.says?.length);
  console.log(`  ${actors.filter((a) => a.name).length} people, ${actors.filter((a) => !a.name).length} camels, ${talkers.length} to talk to, ${talkers.reduce((n, a) => n + a.says!.length, 0)} pages; without a word: ${actors.filter((a) => a.name && !a.says?.length).map((a) => a.name).join(', ')}`);
  console.log(`  ${moves.length} movements, ${moves.reduce((n, m) => n + m.moments.length, 0)} moments; triangles by level, least to most: ${[0, 1, 2, 3].map((k) => { const n = forms.map((f) => f.levels[k]!.length / 3).sort((x, y) => x - y); return `${n[0]}-${n.at(-1)}`; }).join(', ')}`);
  void THREE; void G;

  const mood = room.MOODS.golden, v3 = (v: number[], by = 1): string => `vec3f(${v.slice(0, 3).map((n) => (n * by).toFixed(5)).join(', ')})`;
  const light = `const SUN = ${v3(mood.sun, mood.sunIntensity)};\nconst AMB_SKY = ${v3(mood.ambSky)};\nconst AMB_GROUND = ${v3(mood.ambGround)};\nconst HORIZON = ${v3(mood.horizon)};\nconst ZENITH = ${v3(mood.zenith)};\n`;
  // Room for the whole shadow of whoever reaches farther than others: the two guards, with what they hold up.
  const wide: Record<string, number> = { 'kettle-guard-7': 1.3, 'ochre-guard-8': 1.3 }; for (const a of actors) if (wide[a.id]) forms[a.form]!.shadow = wide[a.id];
  return {
    zone: 'signal-dunes', skeletons, corners: sheet.done(), forms, looks: [[]], moves, actors, shading: light + readFileSync(new URL('look.wgsl', import.meta.url), 'utf8'), picture: pictureOf(room),
    // As `signal.css` there has it: paper, with a dark band for the name.
    box: {
      font: "'Cormorant Garamond', 'Iowan Old Style', Georgia, serif", wide: '748 0.95', foot: '0.02', pad: '12 16 13', round: '0', box: '#f4e8d1 #f4e8d1', shade: '0.5', edge: '1 solid #b38e5c', side: '1 solid #b38e5c',
      plate: '#202e40', plate_edge: '#9c764b', name: '14 #fff2d7', role: '12 #e8cca2', text: '17 1.9 26 #203348', more: '#203348', key: '#fff3dc #ad9676 #203348',
    },
  };
}

/** The noise and the hide of that game's shaders, side by side. The engine reads colours as light, so they are written as the eye sees them. */
function pictureOf(room: Room): Uint8Array {
  const n = 256, out = { data: new Uint8Array(n * 2 * n * 4), width: n * 2, height: n }, enc = (v: number): number => Math.round((v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255);
  [room.G.noiseTex, room.hideGrain()].forEach((t: any, k) => {
    const { data, width } = t.image, whole = data instanceof Uint8Array || data instanceof Uint8ClampedArray ? 255 : 1; if (width !== n) throw new Error(`A picture of that game is ${width} wide`);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++) { const v = data[(y * n + x) * 4 + c] / whole; out.data[(y * n * 2 + x + k * n) * 4 + c] = c < 3 ? enc(v) : Math.round(v * 255); }
  });
  return new Uint8Array(writeWebp(out, 90).bytes);
}

/** Two strings of camels go round the roads. The people with them, over two rounds. */
function caravanFolk(room: Room, pack: OpenPack): Someone[] {
  const out: Someone[] = [], strings = new room.Caravans(); void strings;
  for (const c of strings.list ?? strings.caravans ?? []) {
    if (c.def.requires) continue;
    const folk = c.members.map((m: any): Someone & { m: any; s: number[] } => ({ id: `${c.id}-${m.kind}-${m.index}`, name: m.kind === 'camel' ? '' : m.kind === 'guard' ? 'Guard' : 'Drover', title: c.name, kind: 'caravan', def: { kind: m.kind, seed: m.seed, id: c.id, index: m.index }, frames: [], s: [], m }));
    // Ten steps a second are enough for them, and three pictures of each.
    const rests: { i: number; s: number }[] = []; let was = c.resting;
    for (let t = 0; c.travelled < c.loop.len * 2.4 && t < 9000; t += 3 / RATE) {
      const before = folk.map((f: any) => ({ x: f.m.x, y: f.m.y, z: f.m.z, yaw: f.m.yaw, s: metre(c, f.m) })); room.G.time.now = t; c.update(3 / RATE); if (c.resting && !was) rests.push({ i: folk[0]!.frames.length, s: c.s }); was = c.resting;
      folk.forEach((f: any, i: number) => { const { x, y, z, s: was } = before[i], { m } = f, on = ((metre(c, m) - was) % c.loop.len + c.loop.len) % c.loop.len, gone = on > c.loop.len / 2 ? on - c.loop.len : on, speed = m.speed < 0.1 ? 0 : m.speed; for (const w of [1 / 3, 2 / 3, 1]) f.s.push(was + gone * w), f.frames.push({ x: x + (m.x - x) * w, y: y + (m.y - y) * w, z: z + (m.z - z) * w, yaw: m.yaw, pose: { action: c.resting && !speed && m.index % 2 === 0 ? 'sit' : 'idle', task: '', gesture: '', speed, aimYaw: 0, aimPitch: 0, progress: 0, taskTime: 0, actionT: 1 } }); });
    }
    // All of a string go round in the same time, from one rest at a place to the next one there.
    const a = rests[1]!, b = rests.slice(2).find((r) => Math.abs(r.s - a.s) < 1); if (!b) throw new Error(`${c.name} never comes back`); for (const f of folk) Object.assign(f.def, { begins: a.i, lasts: b.i - a.i });
    for (const f of folk) eased(f.frames);
    if (bends.on && c.id === 'ochre') {
      const road = { len: c.loop.len as number, at: (s: number) => { const p = { x: 0, z: 0, tx: 0, tz: 0 }; c.sample(s, p, true); return p; } }, cells = new Set<string>(), cell = (v: number): number => Math.floor(v / 16); for (let s = 0; s < road.len; s += 4) { const p = road.at(s); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) cells.add(`${cell(p.x) + i},${cell(p.z) + j}`); }
      goRound(road, new Solids(pack, (x, z) => cells.has(`${cell(x)},${cell(z)}`)), (x, z) => room.G.terrain.heightAt(x, z), folk.map((f: any) => ({ id: f.id, camel: f.m.kind === 'camel', aside: f.m.lat, s: f.s, frames: f.frames })));
    }
    out.push(...folk.map(({ m: _, s: _s, ...f }: any) => f));
  }
  return out;
}
/** At which metre of their road somebody is. */
const metre = (c: any, m: any): number => (m.kind === 'camel' ? m.s : c.members[Math.min(m.anchor, c.members.filter((q: any) => q.kind === 'camel').length - 1)].s + m.ds);
/** The one with the rope steps aside at once there when the string stops, and back when it goes on. Here it takes them three seconds of their way. */
function eased(frames: Frame[]): void {
  const n = RATE * 3;
  for (let i = 1; i < frames.length; i++) {
    const [a, b] = [frames[i - 1]!, frames[i]!], dx = b.x - a.x, dz = b.z - a.z; if (Math.hypot(dx, dz) < 0.3) continue;
    const stops = (frames[Math.min(frames.length - 1, i + RATE)]!).pose.speed === 0;
    if (stops) for (let k = 1; k <= n && i - k >= 0; k++) { const w = 1 - k / n; frames[i - k]!.x += dx * w; frames[i - k]!.z += dz * w; }
    else for (let k = 0; k < n && i + k < frames.length; k++) { const w = 1 - k / n; frames[i + k]!.x -= dx * w; frames[i + k]!.z -= dz * w; }
  }
}
export default { imports, make } satisfies LifeRecipe;
