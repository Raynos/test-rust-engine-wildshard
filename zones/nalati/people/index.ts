// The people of Aq Bulaq as that game has them of an afternoon: their own bodies, clothes, work, the midday meal at the fire
// with the ways there and back, and their words. That game's own code runs for a while, and what everybody does there is
// written down. Nothing here is made up. What is left out, and why, is printed.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Matrix4, Quaternion, Vector3 } from 'three';
import { person, readWebp, writeWebp, type Actor, type Bone, type Form, type Ground, type Leg, type Life, type LifeRecipe, type Look, type Move, type Pixels, type Step } from '@engine2/sdk/life';
import { onePicture, spread, type Worn } from './picture.ts';
import { fewer, filled, Frame, hidden, joined, laid, PARTS, pieces, Sheet, sunk, type Part, type Shot } from './body.ts';
import { imports, Valley, type Room, type Someone } from './folk.ts';
import { herd, horses } from './horses.ts';
import { talkOf } from './words.ts';

/** Triangles of cloth, skin, hair and eyes: close, in the middle twice, and far. */
const MANY: readonly Record<Part, number>[] = [{ cloth: 2800, skin: 1900, hair: 950, eye: 240 }, { cloth: 1400, skin: 850, hair: 520, eye: 100 }, { cloth: 760, skin: 380, hair: 260, eye: 30 }, { cloth: 168, skin: 76, hair: 50, eye: 0 }];
/** How much of its own size each picture keeps, against one another. The whole is made as large as it fits. */
const WANT: Record<Part, number> = { cloth: 0.85, skin: 0.42, hair: 0.25, eye: 0.45 };
const RATE = 30;
/** How the one picture is made: small, with what each part keeps of its own size, or 2048 wide with everything alike. Changed only to put the two beside each other. */
export const picture = { small: true, keep: { face: 0.5, head: 0.09, hands: 0.2, mouth: 0.4, trim: 0.75, pattern: 0.36, plain: 0.16, hair: 0.11, eye: 0.25, slopes: 0.35 } };
/** It is five there. The midday meal and the evening's are at the same seats, so an afternoon between them goes round. */
const NOON = 12.5, MEAL = 17.6, NOW = 15.2;

interface Folk { who: Someone; frame: Frame; form: number; skeleton: number; tall: number }

async function make(room: Room, folder: string, ground: Ground): Promise<Life> {
  const sheet = new Sheet(), forms: Form[] = [], moves: Move[] = [], looks: Look[] = [], actors: Actor[] = [], skeletons: Bone[][] = [], left: string[] = [], unsure: string[] = [], pics: ReturnType<typeof pieces> = [], worn: Worn[] = [];
  const valley = await Valley.open(room, folder), HOUR: number = room.HOUR_S, WALK: number = room.WALK;

  const bodyOf = async (who: Someone): Promise<Folk> => {
    const { glb, extras } = who.file, frame = new Frame(who.person.body.mesh, glb), parts = new Map<Part, Uint32Array>(PARTS.map((p) => [p, sheet.add(glb, p, frame.here)])), levels: Uint32Array[] = [];
    for (const p of PARTS) { const from = pictureOf(who, p), more = p === 'skin' ? slopesOf(who) : undefined; if (picture.small) worn.push({ part: p, index: parts.get(p)!, from: p === 'hair' ? spread(from) : from, ...(more ? { more } : {}) }); else pics.push(...pieces(sheet, parts.get(p)!, p, from, more)); }
    const body = joined(parts.get('cloth')!, parts.get('skin')!, parts.get('eye')!), skin = new Set(parts.get('skin')!), deep = sunk(sheet, [parts.get('cloth')!, parts.get('skin')!], hidden(sheet, body), frame.middles(sheet, body), (v) => skin.has(v) && /^(head|jaw|corner|brow|lid|eye)/i.test(frame.name(sheet.bones[v * 4]!))), under = new Map(parts).set('cloth', deep[0]!).set('skin', deep[1]!), now = new Map(parts);
    for (const [i, many] of MANY.entries()) { for (const p of PARTS) now.set(p, await fewer(sheet, i === 0 ? (p === 'skin' ? under : parts).get(p)! : i === 1 ? under.get(p)! : now.get(p)!, many[p], { stare: p === 'skin' ? [3, 2.4, 1.8, 1][i]! : p === 'cloth' ? [1.4, 1.6, 1.4, 1][i]! : 1, round: p === 'cloth', picture: p === 'skin' ? [4, 4, 3, 1][i]! : p === 'cloth' ? 1.5 : 0.6, far: i > 1 || p === 'hair' })); levels.push(joined(...PARTS.map((p) => now.get(p)!))); }
    const { eye, open } = extras.face; looks.push([eye, open]);
    return { who, frame, tall: who.person.body.scale, skeleton: skeletons.push(frame.joints()) - 1, form: forms.push({ levels, until: [4.5, 10, 24], tall: 2, round: 1.3, shade: [70, 110], skeleton: skeletons.length - 1 }) - 1 };
  };
  const shot = (f: Folk): Shot => { const p = f.who.person; return f.frame.take(new Matrix4().compose(new Vector3(p.x, p.y, p.z), new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), p.yaw), new Vector3(f.tall, f.tall, f.tall))); };
  /** A movement that goes round over its own length, which is looked for: where it comes nearest to its beginning again. */
  const looped = (f: Folk, name: string, shots: readonly Shot[], rate: number, speed = 0): number => {
    const tail = Math.min(8, Math.floor(shots.length / 4)), many = shots.length - tail, least = Math.max(4, Math.round(rate * (speed ? 0.6 : 2.5))); let best = many, off = Infinity;
    for (let n = least; n <= many; n++) { let d = 0; for (let k = 0; k < tail - 2; k++) d += Frame.apart(shots[k]!, shots[n + k]!); d *= 1 + 0.15 * (n / many); if (d < off) { off = d; best = n; } }
    const soft = Math.min(tail, Math.max(2, Math.round(best * 0.13))), loop = shots.slice(0, best); for (let k = 0; k < soft && best + k < shots.length; k++) loop[k] = Frame.between(shots[best + k]!, shots[k]!, (k + 1) / (soft + 1));
    return moves.push({ name, seconds: best / rate, loops: true, speed, moments: loop.map((s) => f.frame.moment(s)), skeleton: f.skeleton }) - 1;
  };
  const record = (f: Folk, name: string, o: { hour: number; rate: number; seconds: number; talks?: boolean; walks?: boolean }): number => {
    const shots: Shot[] = [], dt = 1 / RATE, every = Math.round(RATE / o.rate); let hour = o.hour;
    const step = (): void => { valley.step(f.who, dt, hour, o.talks); if (o.walks) hour += dt / HOUR; };
    for (let i = 0; i < RATE * 2; i++) step(); for (let i = 0; i < o.seconds * RATE; i++) { step(); if (i % every === 0) shots.push(shot(f)); }
    return looped(f, name, shots, RATE / every, o.walks ? WALK : 0);
  };

  for (const who of valley.people) {
    const f = await bodyOf(who), { id, person: p } = who, legs = room.PEOPLE_DAYS[id].legs as { from: number; at: any; doing: string; habit: string }[], same = (a: any, b: any): boolean => Math.hypot(a.x - b.x, a.z - b.z) < 0.05, had = new Map<string, number>();
    const at = (s: { x: number; z: number; yaw: number }) => { const y = valley.ground(s.x, s.z), there = ground.under(s.x, s.z, y + 0.4, 1.2); if (there === undefined) unsure.push(`${who.name}: nothing to stand on at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`); return { x: s.x, y: there ?? y, z: s.z, yaw: s.yaw }; };
    const put = (s: { x: number; z: number; yaw: number }): void => { p.x = s.x; p.z = s.z; p.yaw = s.yaw; p.way = null; };
    const does = (habit: string, hour: number, spot: any): number => { let n = had.get(habit); if (n === undefined) { put(spot); const works = habit === 'hammer' || habit === 'stir'; had.set(habit, n = record(f, `${id} ${habit}`, { hour, rate: works ? 12 : 6, seconds: works ? 6 : 12 })); } return n; };
    // The leg that is on at five, and the hours round it that begin and end at the same place.
    const last = legs.findIndex((l) => l.from >= 17), first = legs.findIndex((l) => l.from >= 11.9 && l.from < 13), camp = legs[last]?.from === MEAL, plan: Leg[] = [];
    let begins = camp ? NOON : 0, ends = camp ? MEAL : 0;
    if (first < 0) { const l = room.legAt(room.PEOPLE_DAYS[id], NOW).leg; plan.push({ at: at(l.at), seconds: 60, does: does(l.habit, NOW, l.at) }); const next = legs[last]; if (next && !same(next.at, l.at) && next.from < 18) left.push(`${who.name}'s way to the evening meal: nobody comes back from it in this light`); }
    else {
      if (!camp) { begins = legs[first]!.from; ends = legs.slice(first).find((l, i, a) => i > 0 && same(a[i - 1]!.at, legs[first - 1]!.at) && l.at !== a[i - 1]!.at && l.from > 13)!.from; }
      if (legs[first]!.from > begins + 1e-6) { const l = legs[first - 1]!; plan.push({ at: at(l.at), seconds: (legs[first]!.from - begins) * HOUR, does: does(l.habit, begins, l.at) }); }
      for (let k = first; k < legs.length && legs[k]!.from < ends - 1e-6; k++) {
        const l = legs[k]!, before = legs[k - 1]!, until = Math.min(ends, legs[k + 1]?.from ?? 28); let long = (until - l.from) * HOUR;
        if (!same(l.at, before.at)) {
          const way = room.wayTo(id, k) as { pts: { x: number; z: number }[]; len: number }, takes = way.len / WALK; if (takes > long - 1) throw new Error(`${who.name} would walk ${takes.toFixed(0)} s to a place for ${long.toFixed(0)} s`);
          if (!had.has('walk')) { put({ ...before.at, yaw: Math.atan2(way.pts[1]!.x - way.pts[0]!.x, way.pts[1]!.z - way.pts[0]!.z) }); had.set('walk', record(f, `${id} walks`, { hour: l.from, rate: 15, seconds: Math.min(takes - 2.2, 4), walks: true })); }
          plan.push({ way: walked(way.pts, WALK, at), does: had.get('walk')! }); long -= takes;
        }
        plan.push({ at: at(l.at), seconds: long, does: does(l.habit, (l.from + until) / 2 + 0.1, l.at), ...(l.habit === 'sit' ? { stays: true } : {}) });
      }
    }
    const post = plan.at(-1)! as Leg & { at?: any }; put(post.at); const says = talkOf(who.name, room.NPCS[id].barks, left), whole = ends - begins;
    actors.push(person({
      id, name: who.name, role: who.title, form: f.form, look: looks.length - 1, size: f.tall, plan, talks: record(f, `${id} talks`, { hour: NOW, rate: 12, seconds: 9, talks: true }), says,
      ahead: whole ? (NOW - begins) * HOUR : 0, manner: { reach: 2.6, notices: 7, eyes: 1.65 * f.tall, hint: 1.95 * f.tall + 0.18 },
    }));
  }

  const packed = picture.small ? onePicture(sheet, worn, forms.flatMap((f) => f.levels), picture.keep) : null, whole = packed ?? laid(sheet, pics, 2048, WANT), { slopes } = whole;
  // The wild horses. Nobody's name stands over them and nobody talks to them.
  const talkers = actors.filter((a) => a.says?.length), folk = actors.length;
  if (packed && herd.groups.length) { const h = await horses(room, folder, valley, (s) => { const y = valley.ground(s.x, s.z); return { x: s.x, y: ground.under(s.x, s.z, y + 0.4, 1.2) ?? y, z: s.z, yaw: s.yaw }; }, { sheet, forms, moves, looks, skeletons, picture: packed.picture, foot: packed.foot }); actors.push(...h.actors); for (const l of h.said) console.log(`  ${l}`); }
  const webp = new Uint8Array(writeWebp(whole.picture, 86).bytes);
  for (const l of left) console.log(`  left out: ${l}`); for (const u of unsure) console.log(`  look at: ${u}`);
  console.log(`  ${folk} people, ${talkers.length} to talk to, ${talkers.reduce((k, a) => k + a.says!.length, 0)} pages; without a word: ${actors.slice(0, folk).filter((a) => !a.says?.length).map((a) => a.name).join(', ') || 'nobody'}`);
  console.log(`  ${moves.length} movements, ${moves.reduce((k, m) => k + m.moments.length, 0)} moments of ${Math.max(...skeletons.map((s) => s.length))} bones; triangles by level, least to most: ${[0, 1, 2, 3].map((k) => { const c = forms.map((f) => f.levels[k]!.length / 3).sort((x, y) => x - y); return `${c[0]}-${c.at(-1)}`; }).join(', ')}`);
  const scale = 'scale' in whole ? whole.scale : 0; for (const l of packed?.said ?? []) console.log(`  ${l}`);
  console.log(`  the picture is ${whole.picture.width} wide, ${(webp.length / 1e6).toFixed(2)} MB; of that game's own sizes it keeps ${packed ? Object.entries(picture.keep).map(([n, v]) => `${n} ${v}`).join(', ') : PARTS.map((p) => `${p} ${(WANT[p] * scale).toFixed(2)}`).join(', ')}`);
  return {
    zone: 'nalati', skeletons, corners: sheet.done(), forms, looks, moves, actors, picture: webp, shading: `// Where the slopes of the skin lie under its colours, in parts of the picture, and how much less high they are.\nconst SLOPES = ${slopes.toFixed(6)};\nconst SLOPES_HIGH = ${(packed ? picture.keep.slopes : 1).toFixed(3)};\n${readFileSync(new URL('look.wgsl', import.meta.url), 'utf8')}`,
    // As `menus.ts` there has it: pale words on the dark foot of the picture, under a thread of gold.
    box: {
      font: "ui-rounded, 'SF Pro Rounded', system-ui, sans-serif", wide: '620 0.94', foot: '0.03', pad: '14 18 14', round: '10', box: '#08080ee0 #08080ef2', shade: '0.4', edge: '1 solid #e9c876', side: '0 solid #e9c876',
      plate: '#1c1824', plate_edge: '#e9c87666', name: '22 #ffeec4', role: '10 #e9c876', text: '16 1.2 17 #f4efe4', more: '#e9c876', key: '#1c1824 #e9c87666 #cfc8ba',
    },
  };
}
/** A way with its heights: a point every metre and a half, and where it bends. */
function walked(pts: readonly { x: number; z: number }[], pace: number, at: (s: { x: number; z: number; yaw: number }) => { x: number; y: number; z: number; yaw: number }): Step[] {
  const out: Step[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!], far = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(far / 1.5)), yaw = Math.atan2(b.x - a.x, b.z - a.z);
    for (let k = 0; k < n; k++) out.push({ ...at({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n, yaw }), seconds: far / n / pace });
  }
  const l = pts.at(-1)!; out.push({ ...at({ x: l.x, z: l.z, yaw: out.at(-1)!.yaw }), seconds: 0.01 }); return out;
}
/** A part's colours, and beside them how much light gets into its folds; for hair, how much of it is there. */
function pictureOf(who: Someone, part: Part): Pixels {
  const base = readWebp(join(who.folder, `${part}_base.webp`)); if (part === 'hair') return base;
  const orm = readWebp(join(who.folder, `${part}_orm.webp`), [base.width, base.height]), data = new Uint8Array(base.data); for (let i = 0; i < data.length; i += 4) data[i + 3] = orm.data[i]!; return part === 'eye' ? { data, width: base.width, height: base.height } : filled({ data, width: base.width, height: base.height });
}
/** The slopes of a skin, and where it is so thin that the sun comes through. */
function slopesOf(who: Someone): Pixels {
  const n = readWebp(join(who.folder, 'skin_normal.webp')), orm = readWebp(join(who.folder, 'skin_orm.webp'), [n.width, n.height]), data = new Uint8Array(n.data); for (let i = 0; i < data.length; i += 4) { data[i + 2] = orm.data[i + 2]!; data[i + 3] = orm.data[i + 1]!; } return { data, width: n.width, height: n.height };
}
export default { imports, make } satisfies LifeRecipe;
