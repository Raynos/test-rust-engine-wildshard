// The five cooks of the Night Market as that game has them: who they are, where they stand, what their hands do and what they say when one comes up.
// Bodies, clothes, faces, movements, places and words are the game's own (its src/crowd, src/night/loud.ts and src/zone/aside/counters.ts).
// Over their heads stands what the game's own map calls their stall. What it sells there isn't here, so neither are its thanks.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { MeshoptSimplifier } from 'meshoptimizer';
import { Quaternion, Vector3 } from 'three';
import { person, writeWebp, type Actor, type Bone, type Corners, type Form, type Ground, type Life, type LifeRecipe, type Look, type Move } from '@engine2/sdk/life';
import { MIDDLE } from '../shaders/common.ts';
import { crowd, crowdImports, FIELD } from './crowd.ts';
import { fillOf, keep, keepersImports, TILE } from './keepers.ts';
import { lightOf, type V3 } from './light.ts';
import { CLOTH, HAIR, PAINTED, LOCK, HELD, UNTIL, AFAR, SCALE, Sheet, clamp, root, times, undone, put, thing, type Room, type Rows } from './sheet.ts';
import { callers, spoken } from './spoken.ts';

const imports = `
export { nightRoster, HER } from './src/crowd/wardrobe';
export { make as cutWhole } from './src/crowd/cut';
export { Body, Bones } from './src/crowd/body';
export { Things } from './src/crowd/things';
export { creases, SHOWS } from './src/crowd/cloth';
export { BEHIND, COOKS, FRONT, HEARTH, HEARTHS } from './src/night/loud';
export { LIES } from './src/kit/wreck-hall';
export { COUNTERS } from './src/zone/aside/counters';
export { off } from './src/night/loud';
export { lookOf } from './src/town/looks';
export { Color, MeshBasicMaterial, Texture } from 'three/webgpu';${crowdImports}${keepersImports}`;
/** Three recipes for one file, by name: `PEOPLE=cooks,crowd,keepers` has all, and without it there are only the cooks. `PHONES=1` leaves out the counters that phones don't have. And how much of the market the crowd fills: `CROWD=square` is the first lot */
const WHO = (process.env.PEOPLE ?? 'cooks').split(','), SQUARE = (process.env.CROWD ?? 'square') === 'square';

/* eslint-disable @typescript-eslint/no-explicit-any */
// ---- what the game keeps to itself, out of its own source

const once = (folder: string, file: string, what: RegExp): RegExpExecArray => { const found = what.exec(readFileSync(join(folder, file), 'utf8')); if (!found) throw new Error(`${file} there has no ${what}`); return found; };
/** whose voice, and so whose body, the market gives to the people of a list one after the other (src/night/people.ts, `own`) */
const voicesOf = (folder: string): string[] => [...once(folder, 'src/night/people.ts', /const VOICES[^=]*= \[([^\]]*)\]/)[1]!.matchAll(/'([^']+)'/g)].map((m) => m[1]!);
const robeOf = (folder: string, name: string): number[] => once(folder, 'src/night/people.ts', new RegExp(`${name}: dyed\\((0x[0-9a-f]+), (0x[0-9a-f]+), (0x[0-9a-f]+)\\)`)).slice(1).map(Number);
const stallOf = (folder: string, id: string): string => once(folder, 'src/zone/open/food.ts', new RegExp(`\\{ id: '${id}', cook: '${id}', name: '([^']+)'`))[1]!;

// ---- the picture: five faces, and the creases of cloth

const FACE = 512, WIDE = WHO.includes('crowd') || WHO.includes('keepers') ? 2048 : 1024, OWN = 1536, /** below all that, a row for the keepers' faces */ HIGH = OWN + (WHO.includes('keepers') ? TILE : 0), CREASES = { x: 512, y: 1024, size: 256 } as const;
/** what a crease multiplies a colour by, at most */
const PALEST = 1.7;
class Painted {
  readonly data = new Uint8Array(WIDE * HIGH * 4).fill(255);
  put(from: ArrayLike<number>, size: number, x: number, y: number): void { for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) for (let c = 0; c < 3; c++) this.data[((y + j) * WIDE + x + i) * 4 + c] = from[(j * size + i) * 4 + c]!; }
}
/** the game's own sum for what folds and wear leave of a colour (src/crowd/cloth.ts, `folded`), as one grey picture. A page reads the picture as light, so it is written as one sees it */
function creased(room: Room): Uint8Array {
  const { data, width: n } = room.creases().image as { data: Uint8Array; width: number }, { crease, steep } = room.SHOWS, out = new Uint8Array(n * n * 4).fill(255); if (n !== CREASES.size) throw new Error(`The creases are ${n} wide`);
  for (let i = 0; i < n * n; i++) { const [x, y, z, w] = [0, 1, 2, 3].map((k) => data[i * 4 + k]! / 255) as [number, number, number, number], lean = Math.hypot((x - 0.5) * 2, (y - 0.5) * 2), v = Math.min(1, Math.max(0, (1 + (z - 0.17) * crease.value * 1.5) * (1 - Math.min(0.55, lean * steep.value)) * (1 + (w - 0.5) * 0.42) / PALEST)); out.fill(Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)), i * 4, i * 4 + 3); }
  return out;
}

// ---- bodies

/** In that game nobody here throws a shadow of the sun, they only darken the ground at their feet. Room for a shadow a tenth of a millimetre wide is as good as none (0 would be the usual room) */
const NONE = 0.0001;

/** which way a ladle points from the fist into the pan: to their left, down and ahead */
const LADLE: V3 = [0.72, -0.32, 0.615];
/** turns a thing where it is held so that its +z looks at a point */
const aimed = (m: Rows, to: Vector3): void => { const d = to.clone().sub(new Vector3(m[3], m[7], m[11])).normalize(), q = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), d); [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((e, c) => new Vector3(...(e as [number, number, number])).applyQuaternion(q).toArray().forEach((v, r) => { m[r * 4 + c] = v; })); };
/** m from the middle of the game's pan down to its foot (`pan` in src/crowd/things.ts) */
const PAN = 0.08;
/** What the pan stands on at each kitchen where somebody stirs (`DISH` in src/night/loud-look.ts), m over the counter's top, and how far the hands
 * go aside for it: beside the board with the geese; between the clay pots; in the oil among the tofu */
const ON: Readonly<Record<string, { up: number; aside: number; ahead: number }>> = { goose: { up: 0.004, aside: 0, ahead: 0 }, pots: { up: 0.004, aside: -0.14, ahead: -0.04 }, tofu: { up: 0.11, aside: 0, ahead: 0 } };

/** The picture is wider with the crowd, and only the crowd needs to know where a dot of it is */
function shadingOf(): string {
  const [whole, lit] = [readFileSync(new URL('look.wgsl', import.meta.url), 'utf8'), readFileSync(new URL('walks.wgsl', import.meta.url), 'utf8')], part = (x: number, y: number, w: number, h: number): string => `vec4f(${[x / WIDE, y / HIGH, w / WIDE, h / HIGH].map((v) => v.toFixed(7)).join(', ')})`;
  return whole.replaceAll('CREASES', part(CREASES.x, CREASES.y, CREASES.size, CREASES.size)) + (WHO.includes('crowd') ? lit.replaceAll('TILE_AT', `vec2f(${(FIELD.at.x / WIDE).toFixed(7)}, ${(FIELD.at.y / HIGH).toFixed(7)})`).replaceAll('TILE_SIZE', `vec2f(${(FIELD.wide / WIDE).toFixed(7)}, ${(FIELD.deep / HIGH).toFixed(7)})`).replaceAll('FIELD_FROM', `vec2f(${FIELD.x.toFixed(1)}, ${FIELD.z.toFixed(1)})`).replaceAll('FIELD_SIZE', `vec2f(${FIELD.wide.toFixed(1)}, ${FIELD.deep.toFixed(1)})`).replaceAll('FIELD_MOST', FIELD.most.toFixed(1)) : 'fn walks(b: BodyIn, n: vec3f) -> vec3f { return vec3f(0.0); }\n');
}

/** Phones draw the city with the light that its points have, and beside the stalls that is several times less. The picture's lens opens wider for it
 * (about .5 instead of .35, reckoned out of pictures), and what the lamps do to somebody right under them burns out there and glows. So for phones
 * the light on whoever stands is bent softly towards this much, all three colours alike: in the dark hardly at all, and no two sides become one */
const BURNS = 2.2;
const softly = (look: Look): Look => look.map((n) => { const by = 1 / (1 + (n[0]! * .2126 + n[1]! * .7152 + n[2]! * .0722) / BURNS); return [n[0]! * by, n[1]! * by, n[2]! * by, n[3]!]; });

async function make(room: Room, folder: string, ground: Ground): Promise<Life> {
  await MeshoptSimplifier.ready;
  // The game paints a face on a canvas, and gives it away as a picture.
  (globalThis as any).OffscreenCanvas = class { constructor(w: number, h: number) { const c: any = createCanvas(w, h); c.transferToImageBitmap = () => ({ width: w, height: h, data: c.getContext('2d').getImageData(0, 0, w, h).data }); return c; } };

  const cooks = room.COOKS as { x: number; z: number; face: number; pose: 'pot' | 'calls'; holds?: string[]; robe: string }[], hearths = room.HEARTHS as { id: string; look: string }[], voices = voicesOf(folder), roster = (room.nightRoster(24) as any[]).filter((o) => o.key !== room.HER).slice(0, 16), taken = new Set<number>();
  const painted = new Painted(), sheet = new Sheet(), forms: Form[] = [], looks: Look[] = [], moves: Move[] = [], skeletons: Bone[][] = [], actors: Actor[] = [], bones = new room.Bones(64, roster.length), things = new room.Things(1), light = lightOf(); painted.put(creased(room), CREASES.size, CREASES.x, CREASES.y);
  const dye = (h: number): number[] => new room.Color(h).toArray(), turn = new Quaternion(), shift = new Vector3(); let pale = 0, mixed = 0;

  if (WHO.includes('cooks')) for (const [i, cook] of cooks.entries()) {
    const id = hearths[i]!.id, name = stallOf(folder, id), look = room.lookOf(voices[(i * 5 + 2) % voices.length]);
    // The game hands its bodies out by who is near. With nobody else there each gets the first of their kind that is left.
    const slot = roster.findIndex((o, n) => o.look === look && !taken.has(n)); if (slot < 0) throw new Error(`Nobody of the market looks like '${look}'`); taken.add(slot);
    const cut = await room.cutWhole(roster[slot]), c = cut.body, body = new room.Body(roster[slot], cut, bones, slot, new room.Texture(), new room.MeshBasicMaterial()), { rig, doll } = body, [coat, trim, legs] = robeOf(folder, cook.robe).map(dye);
    body.give(id, null, { coat, trim, legs }); body.pose = cook.pose; const colours = body.colours as Float32Array, [fx, fy] = [(i % 2) * FACE, (i >> 1) * FACE]; painted.put(cut.face.data, FACE, fx, fy);

    // ---- what they do: the game's own movement, once round
    const own = rig.names.length as number, holds = cook.holds ?? [], count = own + holds.length, period = (cook.pose === 'calls' ? 9.7 : Math.PI * 2 / 2.6 * 4) / (body.haste as number), frames = Math.round(period * 12), dt = period / frames, soft = 9, sub = 5;
    type Shot = { q: Quaternion[]; hips: Vector3; /** where the ladle's bowl is */ dips?: Vector3 }; const shots: Shot[] = [], hold = (): Shot => ({ q: doll.q.map((q: Quaternion) => new Quaternion(q.x, q.y, q.z, q.w)), hips: new Vector3(doll.hips.x, doll.hips.y, doll.hips.z) });
    // (it calls at the start of its round: the round ends while they rest)
    body.update(1 / 60, null); const per = 9.7, now = (): number => (body.t as number) % per; for (let k = 0; k < 6000 && !(body.t > 20 && (cook.pose !== 'calls' || now() > 7.6 && now() < 7.8)); k++) body.update(1 / 60, null);
    for (let f = 0; f < frames + soft; f++) { shots.push(hold()); for (let k = 0; k < sub; k++) body.update(dt / sub, null); }
    for (let f = 0; f < soft; f++) { const u = (f + 1) / (soft + 1), k = u * u * (3 - 2 * u), from = shots[frames + f]!, to = shots[f]!; to.q.forEach((q, b) => q.copy(from.q[b]!.clone().slerp(q, k))); to.hips.copy(from.hips.clone().lerp(to.hips, k)); }
    const placed = (s: Shot): Rows[] => {
      doll.q.forEach((q: any, b: number) => q.copy(s.q[b]!)); doll.hips.copy(s.hips); doll.stale(); doll.solve();
      const out: Rows[] = Array.from({ length: own }, (_, b) => { const o = new Float32Array(12); turn.copy(doll.wq[b]).multiply(new Quaternion().copy(rig.restQ[b]).invert()); shift.copy(rig.restPos[b]).applyQuaternion(turn).negate().add(doll.wp[b]); const { x, y, z, w } = turn; o.set([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), shift.x, 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), shift.y, 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), shift.z]); return o; });
      things.begin(); for (const t of holds) things.held(t, doll, 0, 0, 0, 0, rig.m.H + rig.m.sole, [0.02, 0.02, 0.022]); for (const t of holds) { const m = Float32Array.from((things.kinds[thing(things, t)].data as Float32Array).subarray(0, 12)); if (t === 'ladle' && s.dips) aimed(m, s.dips); out.push(m); } return out;
    };
    // Whoever stirs holds the pan by their own height, and the counter is as high for all: a small cook's pan would be inside it. So the left hand goes
    // up by what is missing (and to the side where a clay pot stands in the way), all through the round, and the right one takes the ladle into the pan.
    if (cook.pose === 'pot') {
      const stands = ON[hearths[i]!.look], pan = own + holds.indexOf('pan'), ladle = own + holds.indexOf('ladle'); if (!stands) throw new Error(`${name}: where does the pan stand?`);
      const at = (s: Shot, b: number): Vector3 => { const m = placed(s)[b]!; return new Vector3(m[3], m[7], m[11]); }, mean = (all: Vector3[]): Vector3 => all.reduce((n, v) => n.add(v), new Vector3()).divideScalar(all.length);
      const was = shots.map((s) => at(s, pan)), low = Math.min(...was.map((v) => v.y)) - PAN, by = new Vector3(stands.aside, Math.max(0, room.HEARTH.high + stands.up - low), stands.ahead), stirs = shots.map((s) => at(s, ladle)), rest = mean(stirs);
      for (const [n, s] of shots.entries()) {
        const foot = was[n]!.clone().add(by), dips = foot.clone().add(new Vector3(0, 0.03 - PAN + 0.055, 0.3)).add(stirs[n]!.clone().sub(rest).setY(0)), fist = dips.clone().addScaledVector(new Vector3(...LADLE), -0.3);
        doll.q.forEach((q: any, b: number) => q.copy(s.q[b]!)); doll.hips.copy(s.hips); doll.stale(); doll.solve();
        for (const [side, b, to] of [['L', pan, foot], ['R', ladle, fist]] as const) for (let step = 0; step < 5; step++) {
          doll.reach(`arm${side}`, `fore${side}`, `hand${side}`, doll.wp[rig.id[`hand${side}`]].clone().add(to).sub(at(s, b)), new Vector3(side === 'L' ? 0.8 : -0.7, -1, -0.25)); doll.solve(); s.q = hold().q;
        }
        s.dips = dips;
      }
      const is = shots.map((s) => at(s, pan)), off = Math.max(...shots.map((s) => Math.abs(at(s, ladle).distanceTo(s.dips!) - 0.3)));
      console.log(`  ${name}: the pan's foot was at ${low.toFixed(3)} and is at ${(Math.min(...is.map((v) => v.y)) - PAN).toFixed(3)}; the ladle misses its place by ${off.toFixed(3)} at most`);
    }
    const film = shots.slice(0, frames).map(placed), start = holds.map((_, k) => film[0]![own + k]!), back = start.map(undone), moments = film.map((m) => { const o = new Float32Array(count * 12); m.forEach((r, b) => o.set(b < own ? r : times(r, back[b - own]!), b * 12)); return o; }), skeleton = skeletons.length;
    skeletons.push([...Array.from({ length: own }, (_, b): Bone => ({ joint: rig.restPos[b].toArray(), ...(rig.parent[b] >= 0 ? { parent: rig.parent[b] } : {}), ...(rig.names[b] === 'head' ? { name: 'head' } : {}) })), ...holds.map((t, k): Bone => ({ joint: [start[k]![3]!, start[k]![7]!, start[k]![11]!], parent: rig.id[t === 'pan' ? 'handL' : 'handR'] }))]);
    const does = moves.push({ name: `${id} ${cook.pose}`, seconds: period, loops: true, speed: 0, moments, skeleton }) - 1;

    // ---- the body
    const known = new Map<string, number>(), corner = (v: number, kind: number, card: number): number => {
      const key = `${v} ${kind} ${card}`, had = known.get(key); if (had !== undefined) return had; const mat = (kind >> 1) & 15, rgb = [0, 1, 2].map((k) => colours[v * 4 + k]!), [u1, v1] = [c.uv1[v * 2]!, c.uv1[v * 2 + 1]!]; if (Math.max(...rgb) > SCALE) pale++;
      const uv = mat === PAINTED ? [(fx + u1 * FACE) / WIDE, (fy + (1 - v1) * FACE) / HIGH] : [c.uv[v * 2]! * 1.55, c.uv[v * 2 + 1]! * 1.55], stuff = kind & LOCK ? [clamp(u1 - card), clamp(v1), clamp(card / 128)] : mat <= CLOTH ? [clamp(u1 < 0 ? 1 : u1 / 0.12), 0, 0] : [0, 0, 0];
      const n = sheet.add(c.pos.subarray(v * 3, v * 3 + 3), c.nrm.subarray(v * 3, v * 3 + 3), uv, c.bones.subarray(v * 4, v * 4 + 4), c.weights.subarray(v * 4, v * 4 + 4), [...rgb.map(root), clamp(colours[v * 4 + 3]!)], stuff, kind); known.set(key, n); return n;
    };
    const list = (idx: Uint32Array): number[] => { const out: number[] = []; for (let t = 0; t < idx.length; t += 3) {
      const v = [idx[t]!, idx[t + 1]!, idx[t + 2]!], m = v.map((k) => Math.round(c.mat[k]!)), mat = m[0] === m[1] || m[0] === m[2] ? m[0]! : m[1]!; if (m[0] !== m[1] || m[1] !== m[2]) mixed++;
      const card = mat === HAIR && Math.min(...v.map((k) => c.uv1[k * 2]!)) > 0.5, first = card ? Math.floor(Math.min(...v.map((k) => c.uv1[k * 2]!)) + 1e-4) : 0; out.push(...v.map((k) => corner(k, (mat << 1) | (mat <= CLOTH || mat === PAINTED ? 1 : 0) | (card ? LOCK : 0), first)));
    } return out; };
    const held: number[] = []; holds.forEach((t, k) => { const { position: p, normal: n, aCol, aHow } = things.kinds[thing(things, t)].geo.attributes, at = start[k]!; for (let v = 0; v < p.count; v++) held.push(sheet.add(put(at, [p.getX(v), p.getY(v), p.getZ(v)], 1), put(at, [n.getX(v), n.getY(v), n.getZ(v)], 0), [0, 0], [own + k, 0, 0, 0], [1, 0, 0, 0], [aCol.getX(v), aCol.getY(v), aCol.getZ(v)].map(root).concat(1), [aHow.getX(v), 0, 0], HELD)); });
    const [tiny] = MeshoptSimplifier.simplifyWithAttributes(c.small, c.pos, 3, Float32Array.from({ length: c.pos.length }, (_, k) => root(colours[Math.floor(k / 3) * 4 + k % 3]!)), 3, [0.6, 0.6, 0.6], null, AFAR * 3, 0.2, ['Permissive', 'Prune']), levels = [c.idx, c.far, c.small, tiny].map((l) => Uint32Array.from([...list(l), ...held]));
    let tall = 0, round = 0; for (const m of moments) for (const b of [rig.id.head, rig.id.handL, rig.id.handR] as number[]) { const [x, y, z] = put(m.subarray(b * 12, b * 12 + 12) as Rows, rig.restPos[b].toArray(), 1) as [number, number, number]; round = Math.max(round, Math.hypot(x, z)); tall = Math.max(tall, y); }
    const form = forms.push({ levels, until: UNTIL, tall: Math.max(tall + 0.35, rig.m.H + 0.12), round: round + 0.6, shade: [40, 55], skeleton }) - 1;

    // ---- where they stand, and the light there
    const x = cook.x, z = cook.z, high = room.LIES.y - MIDDLE, y = ground.under(x, z, high + 1.2, 2.4); if (y === undefined) throw new Error(`${name}: nothing to stand on at ${x.toFixed(2)}, ${high.toFixed(2)}, ${z.toFixed(2)}`);
    const six: V3[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], numbers = [0.8, 1.5].flatMap((up) => six.map((n) => light([x + n[0] * 0.18, y + up + n[1] * 0.1, z + n[2] * 0.18], n)));
    const at = looks.push(numbers.map((l) => [...l.light, 0])) - 1, ahead = [Math.sin(cook.face), Math.cos(cook.face)] as const;
    console.log(`  ${name}: ${roster[slot].key}, ${cook.pose}, at ${x.toFixed(2)}, ${y.toFixed(3)} (the game: ${high.toFixed(3)}), ${z.toFixed(2)}; ${count} bones, ${levels.map((l) => l.length / 3).join(' ')} triangles, ${frames} moments in ${period.toFixed(2)} s`);
    console.log(`    solid ahead of them: ${[0.2, 0.35, 0.5, 0.6, 0.7, 0.9, 1.1, 1.3, 1.5, 1.7, 2.25].map((d) => { const g = ground.under(x + ahead[0] * d, z + ahead[1] * d, high + 1.6, 2.4); return `${d}: ${g === undefined ? '-' : (g - y).toFixed(2)}`; }).join(', ')}`);
    console.log(`    light at the face from +x -x +y -y +z -z: ${numbers.slice(6).map((l) => `${l.light.map((v) => v.toFixed(2)).join('/')} (${l.lamps})`).join('  ')}`);
    const words = room.COUNTERS[id].hello as string[], said = spoken(folder); for (const w of words) console.log(`    says: ${w}`);
    actors.push(person({
      id: `cook-${id}`, name, form, look: at, plan: [{ at: { x, y, z, yaw: cook.face }, seconds: 60, does, stays: true }], ahead: i * 2.7, talks: does,
      says: words.map((says, k) => ({ says, sound: said(id, says), next: -1, ...(words.length > 1 ? { when: [['times', '=', k, words.length]] } : {}) })),
      manner: { reach: 2.9, notices: 2.9, leaves: 5, eyes: rig.m.headY + 0.05, hint: rig.m.H + 0.2 },
    }));
  }
  // Those who call out: the kitchens, and the game's fruit sellers (src/night/hawkers.ts), whom nobody sees there either.
  const sellers = [...once(folder, 'src/night/hawkers.ts', /const WHO[^=]*= \[([\s\S]*?)\n\];/)[1]!.matchAll(/voice: '([^']+)', x: ([-\d.]+), z: ([-\d.]+)/g)].map((m) => ({ voice: m[1]!, x: Number(m[2]), z: Number(m[3]) }));
  const kitchens = (room.HEARTHS as { id: string; x: number; z: number; turn: number }[]).map(({ id, x, z, turn }) => ({ voice: `hawker-${id}`, ...(room.off(x, z, turn, room.BEHIND) as { x: number; z: number }) }));
  for (const line of callers(folder, 'nine-dragon-v2', [...kitchens, ...sellers], room.LIES.y - MIDDLE)) console.log(`  world.folk: ${line}`);
  if (WHO.includes('crowd')) {
    // To the right of the cooks' faces: sixteen of a quarter their size, and below them the light where people walk.
    let faces = 0; const small = FACE / 2;
    await crowd(room, folder, ground, voices, (name) => robeOf(folder, name), {
      sheet, forms, looks, moves, skeletons, actors, bones: new room.Bones(64, roster.length), things, roster, light, fill: fillOf(room),
      face: (data) => { const x = 1024 + (faces % 4) * small, y = Math.floor(faces++ / 4) * small, half = new Uint8Array(small * small * 4); if (faces > 16) throw new Error('More than sixteen faces'); for (let j = 0; j < small; j++) for (let i = 0; i < small; i++) for (let c = 0; c < 3; c++) half[(j * small + i) * 4 + c] = Math.round(([0, 1].reduce((s, a) => s + data[((j * 2 + a) * FACE + i * 2) * 4 + c]! + data[((j * 2 + a) * FACE + i * 2 + 1) * 4 + c]!, 0)) / 4); painted.put(half, small, x, y); return { x: x / WIDE, y: y / HIGH, wide: small / WIDE, high: small / HIGH }; },
      field: (tile, x, z, l) => { const o = ((FIELD.at.y + Math.floor(tile / 3) * FIELD.deep + z) * WIDE + FIELD.at.x + (tile % 3) * FIELD.wide + x) * 4; for (let c = 0; c < 3; c++) { const v = Math.min(1, l[c]! / FIELD.most); painted.data[o + c] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); } },
    }, SQUARE ? (x, z) => z > 107 && z < 146 && Math.abs(x) < 23 : () => true);
  }
  if (WHO.includes('keepers')) await keep(room, folder, ground, { sheet, forms, looks, moves, skeletons, actors, light, tile: (n, data) => { painted.put(data, TILE, n * TILE, OWN); return { x: n * TILE / WIDE, y: OWN / HIGH, wide: TILE / WIDE, high: TILE / HIGH }; } }, process.env.PHONES === '1');
  if (pale || mixed) console.log(`  ${pale} corners are paler than can be said, ${mixed} triangles join two materials`);
  const corners = sheet.done(), far = corners.uv.reduce((m, v, k) => (corners.kind[k >> 1]! & 1 ? Math.max(m, Math.abs(v)) : m), 0); if (far >= 7.9) throw new Error(`A picture repeats up to ${far.toFixed(1)} times, and 8 is the most`);
  if (process.env.PICTURE) { const { writeFileSync } = await import('node:fs'); const s = createCanvas(WIDE, HIGH), g = s.getContext('2d'), d = g.createImageData(WIDE, HIGH); d.data.set(painted.data); g.putImageData(d, 0, 0); writeFileSync(process.env.PICTURE, s.toBuffer('image/png')); }
  const picture = new Uint8Array(writeWebp({ data: painted.data, width: WIDE, height: HIGH }, 86).bytes); console.log(`  the picture: ${(picture.length / 1000).toFixed(0)} kB`);
  return {
    zone: 'nine-dragon-v2', skeletons, corners, forms: forms.map((f) => ({ ...f, shadow: NONE })), looks: process.env.PHONES === '1' ? looks.map(softly) : looks, moves, actors, shading: shadingOf(), picture,
    // As that game's screen has whatever is said (src/ui/skin.css, `.said`), in the words of `web/talk.js`.
    box: { font: 'system-ui, sans-serif', wide: '720 0.9', foot: '0.05', pad: '12 18 12', round: '0', box: '#182126f2 #0d1316f2', shade: '0.4', edge: '1 solid #36434a', side: '1 solid #36434a', plate: '#182126', plate_edge: '#e0432c', name: '17 #f1ece0', role: '14 #b3bdbe', text: '18 1.6 22 #f1ece0', more: '#b3bdbe', key: '#14181b #66747a #f1ece0', types: '0 0 0' },
  };
}
export default { imports, make } satisfies LifeRecipe;
