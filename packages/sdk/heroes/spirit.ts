// The spirit of the Wildshard trailer: a body of light, on Rook's bones and with his movements and his board. Rook is a zone's
// hero, so his recipe is given with --like.
//
//   node packages/sdk/src/cli.ts hero spirit --like zones/cratefall/heroes/rook.ts --room <Cratefall's folder> --also <Sky Reach's folder> \
//     --from <the trailer's folder of the spirit, with spirit.bin>
//
// The film's body is one of MakeHuman's (CC0) with 530,000 triangles, dressed and combed by the trailer's own
// scripts. This makes it light enough to run about in.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { Euler, Matrix4, Quaternion, Vector3 } from 'three';
import { SPIRIT, type HeroClip, type HeroLevel, type HeroTrack, type SpiritPart } from '../src/hero.ts';
import { blank, joinSurfaces, lighter, readWebp, tallOf, tidy, tidyBehind, writeWebp, type Hero, type HeroBone, type HeroPaint, type HeroRecipe, type HeroSurface } from '../src/hero-kit.ts';

type Three = [number, number, number];
interface Kept { t: string; off: number; n: number; q?: string; lo: number; hi: number }
interface Person { tall: number; heart: Three; eyes: Record<'l' | 'r', { at: Three; r: number }>; joints: Record<string, [Three, Three]>; segs: number }
interface Head { meta: { bones: string[]; people: Record<string, Person>; steps: Record<string, number> }; at: Record<string, Kept> }
interface Mesh { surface: HeroSurface; index: Uint32Array }
/** How one of the film's bones brings its part of the body into Rook's stance, and which of our bones hold it. */
interface Bring { place(p: Vector3): Vector3; turn: Quaternion; on: [number, number][] }

/** What of Rook's the spirit has no use for: a face that moves, a scarf, and fingers that hold weapons. */
const UNUSED = /^(brow|cheek|corner|ear|eye|jaw|lid|nose|scarf|fing|thumb|coat)/;
/** Triangles near and from afar. Hair has cards of its own for each. */
/** The last two are for a crowd, from some 15 m and from some 60 m on. */
const SHARES = { shirt: [6_500, 1_700, 420, 90], trousers: [4_800, 1_300, 340, 80], skin: [9_800, 2_700, 560, 110] } as const, CARDS = [260, 90, 30, 9], ALONG = [9, 5, 3, 2], WIDEST = [0.022, 0.022, 0.04, 0.07];
/**
 * Rook's armour holds his arms away from him, and his hands are open for weapons. Radians on top of his moves: the
 * upper arms in to the body and ahead, the elbows, and the fingers. The wrists go so far back to their rest.
 */
const EASY: Record<string, readonly [number, number, number, number, number]> = {
  idle: [0.13, 0.1, -0.06, 0.1, 0.5], walk: [0.1, 0.08, -0.08, 0.2, 0.5], jog: [0.13, 0.2, 0.25, 0.6, 0.6], run: [0.15, 0.3, 0.38, 0.95, 0.7], sprint: [0.15, 0.3, 0.5, 1.05, 0.7],
  jump: [0.12, 0, -0.1, 0.3, 0.5], fall: [0.3, 0, 0.1, 0.1, 0.6], ride: [0.14, 0, 0, 0.1, 0.4],
};
/** Metres that his shoulders come down and in, and his neck with them. */
const SHOULDERS = [0.02, 0.024] as const, NECK = 0.012;
/** Rook is longer from the hips to the shoulders, and ours would look laced up: the waist gets so much wider. */
const WAIST = 0.13;
/** Metres that the shirt and the trousers stand further off, so that they hang and don't cling. */
const LOOSE = [0.006, 0.014] as const;
/** How wide a trouser leg is on average, at heights from the cuff to above the knee: straight, and not like a balloon at the calf. */
const LEG = [[0.2, 0.06], [0.26, 0.067], [0.34, 0.071], [0.5, 0.071], [0.62, 0.073], [0.7, 0.078]] as const;
/** How much of the film's shapes the face takes on: it is at ease. */
const FACE = { browUp: 0.45, wide: 0.12, smile: 0.12 } as const;
/** Metres that Rook's soles are lower under his ankles than bare feet are. */
const SOLE = 0.023;
/** The picture: strands of hair side by side, brows and lashes, and a white spot for the board. */
const PICTURE = 512, LOCKS = 4, HAIR_WIDE = 0.5, BROW = [0.5, 0, 0.5, 0.25] as const, WHITE = [0.6, 0.6] as const;

const v3 = (a: ArrayLike<number>, i = 0): Vector3 => new Vector3(a[i], a[i + 1], a[i + 2]);
const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const onto = (a: Vector3, b: Vector3): Quaternion => new Quaternion().setFromUnitVectors(a.clone().normalize(), b.clone().normalize());
const DOWN = new Vector3(0, -1, 0);

/** The film's file. Its numbers are steps from one to the next, with their bytes apart. */
function open(file: string): { meta: Head['meta']; get(name: string): Float32Array | Uint32Array } {
  const raw = gunzipSync(readFileSync(file)), long = raw.readUInt32LE(0), { meta, at } = JSON.parse(raw.subarray(4, 4 + long).toString()) as Head;
  return {
    meta,
    get(name) {
      const r = at[name];
      if (!r) throw new Error(`The film's file has no ${name}`);
      const size = Number(r.t[1]), bytes = raw.subarray(4 + long + r.off, 4 + long + r.off + r.n * size), out = new Float64Array(r.n), wide = meta.steps[name], most = 2 ** (8 * size), signed = r.t.startsWith('i');
      if (wide) {
        const rows = r.n / wide;
        for (let c = 0; c < wide; c++) for (let i = 0, v = 0; i < rows; i++) {
          for (let k = 0; k < size; k++) v += bytes[c * rows + i + k * r.n]! * 2 ** (8 * k);
          v %= most;
          out[i * wide + c] = signed && v >= most / 2 ? v - most : v;
        }
      } else for (let i = 0; i < r.n; i++) out[i] = signed ? bytes.readIntLE(i * size, size) : bytes.readUIntLE(i * size, size);
      if (r.q === 'q16') return Float32Array.from(out, (x) => r.lo + (x / 65535) * (r.hi - r.lo));
      if (r.q === 'n8') return Float32Array.from(out, (x) => x / 127);
      return Uint32Array.from(out);
    },
  };
}

/** Which corners have cloth in front of them, straight out of the skin. */
function under(p: Float32Array, n: Float32Array, cloth: Float32Array, faces: ArrayLike<number>): Uint8Array {
  const CELL = 0.02, REACH = 0.16, cells = new Map<number, number[]>(), at = (v: number): number => Math.floor(v / CELL) + 200, key = (x: number, y: number, z: number): number => (x * 512 + y) * 512 + z;
  for (let t = 0; t < faces.length; t += 3) {
    const lo = [9, 9, 9], hi = [-9, -9, -9];
    for (let k = 0; k < 3; k++) for (let a = 0; a < 3; a++) { const v = cloth[faces[t + k]! * 3 + a]!; lo[a] = Math.min(lo[a]!, v); hi[a] = Math.max(hi[a]!, v); }
    for (let x = at(lo[0]!); x <= at(hi[0]!); x++) for (let y = at(lo[1]!); y <= at(hi[1]!); y++) for (let z = at(lo[2]!); z <= at(hi[2]!); z++) { const k = key(x, y, z), c = cells.get(k); if (c) c.push(t); else cells.set(k, [t]); }
  }
  const out = new Uint8Array(p.length / 3), a = new Vector3(), e = new Vector3(), f = new Vector3(), h = new Vector3(), s = new Vector3(), q = new Vector3();
  for (let i = 0; i < out.length; i++) {
    const from = v3(p, i * 3), way = v3(n, i * 3).normalize(), seen = new Set<number>();
    for (let d = 0; d < REACH && !out[i]; d += CELL / 2) for (const t of cells.get(key(at(from.x + way.x * d), at(from.y + way.y * d), at(from.z + way.z * d))) ?? []) {
      if (seen.has(t)) continue;
      seen.add(t);
      a.fromArray(cloth, faces[t]! * 3); e.fromArray(cloth, faces[t + 1]! * 3).sub(a); f.fromArray(cloth, faces[t + 2]! * 3).sub(a);
      h.crossVectors(way, f);
      const det = e.dot(h), u = s.copy(from).sub(a).dot(h) / det, v = way.dot(q.crossVectors(s, e)) / det, far = f.dot(q) / det;
      if (u >= 0 && v >= 0 && u + v <= 1 && far > -0.01 && far < REACH) { out[i] = 1; break; }
    }
  }
  return out;
}

/** The connected pieces of a mesh: for each corner the number of its piece. */
function pieces(count: number, faces: ArrayLike<number>): Uint32Array {
  const up = Uint32Array.from({ length: count }, (_, i) => i), find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  for (let t = 0; t < faces.length; t += 3) { const a = find(faces[t]!); up[find(faces[t + 1]!)] = a; up[find(faces[t + 2]!)] = a; }
  return up.map((_, i) => find(i));
}

/** Puts the film's body into Rook's stance, bone by bone. `straight` has his joints when his arms and legs hang straight down. */
function fitting(names: readonly string[], who: Person, bones: readonly HeroBone[], world: readonly Matrix4[], straight: ReadonlyMap<string, Vector3>): { head: Bring; of(name: string): Bring; /** Hangs the fingers of a side on a bone of their own. */ close(side: string, bone: number): void; surface(p: Float32Array, n: Float32Array, ix: ArrayLike<number>, w: ArrayLike<number>): HeroSurface } {
  const j = (n: string): Vector3 => v3(who.joints[n]![0]), at = (n: string): number => { const i = bones.findIndex((b) => b.name === n); if (i < 0) throw new Error(`Rook has no ${n}`); return i; };
  const place = (n: string): Vector3 => new Vector3().setFromMatrixPosition(world[at(n)]!), turn = (n: string): Quaternion => new Quaternion().setFromRotationMatrix(world[at(n)]!);
  /** A part that keeps its shape: `from` in the film goes to `to`. */
  const stiff = (n: string, from: Vector3, to: Vector3, q: Quaternion): Bring => ({ place: (p) => p.clone().sub(from).applyQuaternion(q).add(to), turn: q, on: [[at(n), 1]] });
  /** A limb: it turns the way that his goes and gets as long as his. */
  const limb = (n: string, from: Vector3, to: Vector3, q: Quaternion, end: Vector3, more = 0): Bring => {
    const o = place(n), along = to.clone().sub(from), s = (end.distanceTo(o) + more) / along.length();
    along.normalize();
    return { place: (p) => { const r = p.clone().sub(from); return r.addScaledVector(along, r.dot(along) * (s - 1)).applyQuaternion(q).add(o); }, turn: q, on: [[at(n), 1]] };
  };
  // Up the trunk: his hips and shoulders are where they are, so ours stretches in between.
  const low = [j('thigh_l').y, straight.get('thigh_L')!.y] as const, high = [j('upperarm_l').y, straight.get('armU_L')!.y] as const, more = (high[1] - low[1]) / (high[0] - low[0]), up = (y: number): number => (y < low[0] ? low[1] + y - low[0] : y > high[0] ? high[1] + y - high[0] : low[1] + (y - low[0]) * more);
  const trunk = (n: string): Bring => { const q = turn(n), o = place(n), s = straight.get(n)!; return { place: (p) => { const wide = 1 + WAIST * Math.exp(-(((p.y - 1.06) / 0.09) ** 2)); return new Vector3(p.x * wide, up(p.y), p.z * wide).sub(s).applyQuaternion(q).add(o); }, turn: q, on: [[at(n), 1]] }; };
  const head = stiff('head', j('neck_01'), place('head'), turn('head')), all: Record<string, Bring> = { Root: trunk('hips'), pelvis: trunk('hips'), spine_01: trunk('spine'), spine_02: trunk('spine'), spine_03: trunk('chest'), head, neck_01: { ...head, on: [[at('head'), 0.6], [at('chest'), 0.4]] } };
  for (const s of ['l', 'r']) {
    const S = s.toUpperCase(), a = j(`upperarm_${s}`), b = j(`lowerarm_${s}`), c = j(`hand_${s}`), knuckle = j(`middle_01_${s}`);
    // Each turn starts from that of the part before it, so an arm isn't wrung.
    const q1 = onto(b.clone().sub(a), DOWN), q2 = onto(c.clone().sub(b).applyQuaternion(q1), DOWN).multiply(q1), q3 = onto(knuckle.sub(c).applyQuaternion(q2), new Vector3(0, -1, 0.12)).multiply(q2), fore = turn(`armF_${S}`);
    all[`clavicle_${s}`] = trunk('chest');
    all[`upperarm_${s}`] = limb(`armU_${S}`, a, b, turn(`armU_${S}`).multiply(q1), place(`armF_${S}`));
    all[`lowerarm_${s}`] = limb(`armF_${S}`, b, c, fore.clone().multiply(q2), place(`hand_${S}`));
    const palm = all[`hand_${s}`] = stiff(`hand_${S}`, c, place(`hand_${S}`), fore.clone().multiply(q3)), hinge = j(`index_01_${s}`).sub(j(`pinky_01_${s}`)).applyQuaternion(palm.turn).normalize();
    // Relaxed fingers: next to each other, and each joint bends on from the one before it.
    const points = (name: string): Vector3 => j(`${name}_02_${s}`).sub(j(`${name}_01_${s}`)).applyQuaternion(palm.turn).normalize(), still = new Quaternion();
    for (const [name, together, bends] of [['index', 0.7, [0.3, 0.55, 0.35]], ['middle', 0, [0.38, 0.62, 0.4]], ['ring', 0.7, [0.44, 0.66, 0.42]], ['pinky', 0.75, [0.48, 0.66, 0.42]], ['thumb', 0.45, [0.05, 0.15, 0.2]]] as const) {
      let before = palm;
      bends.forEach((bend, i) => {
        const key = `${name}_0${i + 1}_${s}`, root = j(key), q = new Quaternion().setFromAxisAngle(hinge, s === 'l' ? bend : -bend);
        if (i === 0) q.multiply(still.clone().slerp(onto(points(name), points('middle')), together));
        before = all[key] = stiff(`hand_${S}`, root, before.place(root), q.multiply(before.turn));
      });
    }
    const h = j(`thigh_${s}`), k = j(`calf_${s}`), f = j(`foot_${s}`), foot = turn(`foot_${S}`);
    all[`thigh_${s}`] = limb(`thigh_${S}`, h, k, turn(`thigh_${S}`).multiply(onto(k.clone().sub(h), DOWN)), place(`shin_${S}`));
    all[`calf_${s}`] = limb(`shin_${S}`, k, f, turn(`shin_${S}`).multiply(onto(f.clone().sub(k), DOWN)), place(`foot_${S}`), SOLE);
    all[`foot_${s}`] = all[`ball_${s}`] = stiff(`foot_${S}`, f, place(`foot_${S}`).add(new Vector3(0, -SOLE, 0).applyQuaternion(foot)), foot);
  }
  const by = names.map((n) => { const b = all[n]; if (!b) throw new Error(`Nothing of Rook's goes with ${n}`); return b; });
  return {
    head,
    of: (name) => all[name]!,
    close(side, bone) { for (const name of ['index', 'middle', 'ring', 'pinky']) for (const k of [1, 2, 3]) all[`${name}_0${k}_${side}`]!.on = [[bone, 1]]; },
    surface(p, n, ix, w) {
      const count = p.length / 3, s = blank(count), a = new Vector3(), b = new Vector3();
      for (let i = 0; i < count; i++) {
        const here = v3(p, i * 3), out = v3(n, i * 3), on = new Map<number, number>();
        a.set(0, 0, 0); b.set(0, 0, 0);
        const sum = [0, 1, 2, 3].reduce((v, k) => v + w[i * 4 + k]!, 0);
        for (let k = 0; k < 4; k++) {
          const part = w[i * 4 + k]! / sum, t = by[ix[i * 4 + k]!]!;
          if (part === 0) continue;
          a.addScaledVector(t.place(here), part); b.addScaledVector(out.clone().applyQuaternion(t.turn), part);
          for (const [bone, share] of t.on) on.set(bone, (on.get(bone) ?? 0) + share * part);
        }
        s.position.set(a.toArray(), i * 3); s.normal.set(b.normalize().toArray(), i * 3);
        const most = [...on].sort((x, y) => y[1] - x[1]).slice(0, 4), whole = most.reduce((v, x) => v + x[1], 0);
        most.forEach(([bone, share], k) => { s.bones[i * 4 + k] = bone; s.weights[i * 4 + k] = share / whole; });
      }
      return s;
    },
  };
}

/** Hair as cards. Each stands for the strands around it, and has the shape of the one in their middle. */
function cards(strands: Float32Array, points: number, many: number, along: number, head: Bring, bone: number, blown: number, middle: Vector3, widest: number): Mesh {
  const count = strands.length / 3 / points, P = (s: number, k: number): Vector3 => v3(strands, (s * points + k) * 3), feel = Array.from({ length: count }, (_, s) => [0, 4, 8, points - 1].flatMap((k) => P(s, k).toArray()));
  const apart = (a: readonly number[], b: readonly number[]): number => a.reduce((d, v, i) => d + (v - b[i]!) ** 2, 0);
  // The start is spread out: each next middle is the strand that is furthest from those before.
  const middles = [feel[0]!], near = feel.map((f) => apart(f, middles[0]!));
  while (middles.length < many) { const next = feel[near.indexOf(Math.max(...near))]!; middles.push(next); feel.forEach((f, i) => { near[i] = Math.min(near[i]!, apart(f, next)); }); }
  let own: number[] = [];
  for (let round = 0; round < 12; round++) {
    own = feel.map((f) => { let best = 0, least = Infinity; middles.forEach((m, i) => { const d = apart(f, m); if (d < least) { least = d; best = i; } }); return best; });
    middles.forEach((_, i) => { const mine = feel.filter((_, s) => own[s] === i); if (mine.length) middles[i] = mine[0]!.map((_, k) => mine.reduce((v, f) => v + f[k]!, 0) / mine.length); });
  }
  const s = blank(many * (along + 1) * 2), index: number[] = [];
  middles.forEach((m, c) => {
    const mine = feel.map((_, i) => i).filter((i) => own[i] === c);
    if (!mine.length) return;
    const lead = mine.reduce((a, b) => (apart(feel[b]!, m) < apart(feel[a]!, m) ? b : a));
    const before = new Vector3();
    for (let k = 0; k <= along; k++) {
      const u = k / along, t = u * (points - 1), i = Math.min(points - 2, Math.floor(t)), on = (o: number): Vector3 => P(o, i).lerp(P(o, i + 1), t - i), at = on(lead), way = P(lead, i + 1).sub(P(lead, i)).normalize(), side = new Vector3().crossVectors(way, at.clone().sub(middle).normalize()).addScaledVector(before.addScaledVector(way, -before.dot(way)), 0.6).normalize(), face = new Vector3().crossVectors(side, way);
      // A strand that stands straight off the head has no side of its own there, and goes on with the last one.
      before.copy(side);
      const spread = Math.sqrt(mine.reduce((v, o) => v + on(o).sub(at).dot(side) ** 2, 0) / mine.length), half = Math.min(widest, spread * 1.5 + 0.004) * (1 - 0.35 * u);
      for (const e of [0, 1]) {
        const v = (c * (along + 1) + k) * 2 + e, off = (e * 2 - 1);
        s.position.set(head.place(at.clone().addScaledVector(side, off * half)).toArray(), v * 3);
        // Round from edge to edge, as a lock is.
        s.normal.set(face.clone().addScaledVector(side, off * 0.35).normalize().applyQuaternion(head.turn).toArray(), v * 3);
        s.uv.set([((c % LOCKS + 0.04 + 0.92 * e) / LOCKS) * HAIR_WIDE, u], v * 2);
        s.finish.set([((c * 79) % 101) / 100, u, 0], v * 3);
        // Its first half stays on the head, and the rest goes over to the two bones that blow about. A fringe less so.
        const loose = smooth(0.1, 1, u) * lerp(1, 0.35, smooth(0.02, 0.09, at.z - middle.z)), tip = loose * smooth(0.45, 1, u);
        s.bones.set([bone, blown, blown + 1], v * 4); s.weights.set([1 - loose, loose - tip, tip], v * 4);
      }
      if (k < along) { const v = (c * (along + 1) + k) * 2; index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
    }
  });
  return { surface: s, index: Uint32Array.from(index) };
}

/**
 * What the air does with the hair, in the clip's own time: the faster, the more it lies back, and it swings with each
 * step. `first` is the bone of its middle, and the next one that of its tips.
 */
function blow(clip: HeroClip, first: number, bones: readonly HeroBone[]): HeroTrack[] {
  const TAU = 2 * Math.PI, { name, samples: n, speed } = clip, out: HeroTrack[] = [];
  // Radians: back, to the side and round; then metres up and back.
  const at = (tips: number, k: number): readonly [number, number, number, number, number?] => {
    const u = k / n, late = tips * 0.9, wave = (times: number, by = 0): number => Math.sin(TAU * times * u - late + by);
    if (clip.drive === 'stride') { const steps = clip.strides! * 2, wind = 1 - Math.exp(-speed / 6); return [wind * (0.4 - 0.2 * tips) + (0.05 + 0.07 * wind) * wave(steps) + 0.04 * wind * wave(steps * 3 + 1, 2), 0.06 * wind * wave(steps / 2, 1) + 0.03 * wind * wave(steps * 2 + 1), 0.04 * wind * wave(steps * 2 - 1, 3), 0.004 * wave(steps, 1), wind * (0.018 + 0.075 * tips)]; }
    if (name === 'idle') return [0.03 + 0.025 * wave(3) + 0.012 * wave(7, 1), 0.02 * wave(4, 2), 0.02 * wave(5, 1), 0];
    // Up: pressed down and back. Down: it flies up.
    if (name === 'jump') { const t = k / (n - 1); return [0.12 * t, 0, 0, -0.012 * Math.sin(Math.PI * t) + 0.012 * tips * t]; }
    if (name === 'fall') { const t = Math.min(1, k / clip.from!), beat = TAU * 3 * (k - clip.from!) / (n - clip.from!) - late; return [0.12 + 0.1 * t + 0.05 * t * Math.sin(beat), 0.04 * t * Math.sin(beat + 1), 0, 0.012 * tips + t * (0.03 + 0.012 * Math.sin(beat))]; }
    if (name === 'ride') return [0.26 - 0.08 * tips + 0.05 * wave(5) + 0.035 * wave(11, 1), 0.05 * wave(4, 2) + 0.025 * wave(9), 0.03 * wave(7), 0.004 * wave(6), 0.01 + 0.02 * tips];
    if (name === 'ride fast') return [0.26 - 0.14 * tips, 0, 0, 0, 0.01 + 0.04 * tips];
    if (name === 'ride left' || name === 'ride right') return [0, name === 'ride left' ? -0.12 : 0.12, 0, 0];
    return [0, 0, 0, 0];
  };
  for (const tips of [0, 1]) {
    const turn: number[] = [], move: number[] = [], many = Array.from({ length: n }, (_, k) => at(tips, k));
    if (many.every((v) => v.every((x) => x === 0))) continue;
    for (const [back, side, round, up, behind = 0] of many) { turn.push(...new Quaternion().setFromEuler(new Euler(back, round, side)).toArray()); move.push(...(clip.added ? new Vector3() : bones[first + tips]!.move.clone()).add(new Vector3(0, up, -behind)).toArray()); }
    out.push({ bone: first + tips, turn: Float32Array.from(turn) });
    if (many.some((v) => v[3] || v[4])) out.push({ bone: first + tips, move: Float32Array.from(move) });
  }
  return out;
}

/** How far the fingers are closed, which is the same all through a clip. */
const grip = (clip: HeroClip, fingers: readonly { bone: number; axis: Vector3 }[]): HeroTrack[] => (clip.added || !EASY[clip.name] ? [] : fingers.map(({ bone, axis }) => ({ bone, turn: Float32Array.from(new Quaternion().setFromAxisAngle(axis, EASY[clip.name]![3]).toArray()) })));

/** Strands of hair, brows and lashes, as cover in a white picture. Hair is brighter and darker from strand to strand. */
function drawn(brows: { data: Uint8Array; width: number; height: number }): { data: Uint8Array; width: number; height: number } {
  const data = new Uint8Array(PICTURE * PICTURE * 4).fill(255), wide = (PICTURE * HAIR_WIDE) / LOCKS, STRANDS = 11, rand = (i: number): number => { const v = Math.sin(i * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
  for (let c = 0; c < LOCKS; c++) for (let x = 0; x < wide; x++) for (let y = 0; y < PICTURE; y++) {
    // Strands that wave a little, get thin, and end at different lengths, the outer ones first.
    const u = y / PICTURE;
    let cover = 0, bright = 0.6;
    for (let s = 0; s < STRANDS; s++) {
      const id = c * 40 + s, home = (s + 0.5 + (rand(id) - 0.5) * 0.7) / STRANDS, long = (1 - 0.5 * Math.abs(home * 2 - 1) ** 1.6) * (0.8 + 0.2 * rand(id + 7)), half = 0.056 * (1 - 0.8 * (u / long)), mid = home + Math.sin(u * 5 + rand(id + 3) * 6) * 0.022 * u + (0.5 - home) * 0.25 * u;
      const here = u < long ? clamp((half - Math.abs(x / wide - mid)) * wide * 0.5 + 0.5) : 0;
      if (here > cover) { cover = here; bright = 0.45 + 0.55 * rand(id + 19); }
    }
    const o = (y * PICTURE + c * wide + x) * 4;
    data.fill(Math.round(255 * bright), o, o + 3); data[o + 3] = Math.round(255 * Math.max(cover, 1 - smooth(0.12, 0.3, u)));
  }
  for (let y = 0; y < brows.height; y++) for (let x = 0; x < brows.width; x++) data[((PICTURE * BROW[1] + y) * PICTURE + PICTURE * BROW[0] + x) * 4 + 3] = brows.data[(y * brows.width + x) * 4]!;
  return { data, width: PICTURE, height: PICTURE };
}

const recipe = (rook: HeroRecipe): HeroRecipe => ({
  ...rook,
  name: 'Spirit',
  from: 'the trailer\'s folder of the spirit, which has spirit.bin',

  async make(room, folder, also, from): Promise<Hero> {
    const body = await rook.make(room, folder, also), film = open(join(from!, 'spirit.bin')), who = film.meta.people.you!, get = (n: string): Float32Array => film.get(`you.${n}`) as Float32Array, whole = (n: string): Uint32Array => film.get(`you.${n}`) as Uint32Array;

    // ---- the bones: his, without those that move his face, scarf and fingers
    const his = body.bones.map((b) => ({ ...b, move: b.move.clone(), turn: b.turn.clone() })), joint = (n: string): number => his.findIndex((b) => b.name === n), straight = new Map(his.map((b) => [b.name, new Vector3().setFromMatrixPosition(b.inverse.clone().invert())]));
    for (const [S, side] of [['L', 1], ['R', -1]] as const) for (const at of [his[joint(`armU_${S}`)]!.move, straight.get(`armU_${S}`)!]) { at.x -= side * SHOULDERS[1]; at.y -= SHOULDERS[0]; }
    his[joint('head')]!.move.y -= NECK;
    const X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1), about = (axis: Vector3, by: number): Quaternion => new Quaternion().setFromAxisAngle(axis, by);
    /** His turn of one of the arms' bones, made easier. */
    const ease = (bone: string, clip: string, q: Quaternion): Quaternion => {
      const [inward, ahead, elbow, , wrist] = EASY[clip]!, side = bone.endsWith('_L') ? 1 : -1;
      if (bone.startsWith('armU')) return about(Z, -side * inward).multiply(about(X, -ahead)).multiply(q);
      if (bone.startsWith('armF')) return about(X, elbow).multiply(q);
      return q.clone().slerp(body.bones[joint(bone)]!.turn, wrist);
    };
    const ARMS = his.map((b) => /^(arm[UF]|hand)_/.test(b.name)), moves = body.clips.map((c): HeroClip => {
      if (c.added || !EASY[c.name]) return c;
      const tracks = c.tracks.filter((t) => !(t.turn && ARMS[t.bone]));
      ARMS.forEach((arm, bone) => {
        const given = c.tracks.find((t) => t.turn && t.bone === bone)?.turn ?? Float32Array.from(body.bones[bone]!.turn.toArray());
        if (arm) tracks.push({ bone, turn: Float32Array.from(Array.from({ length: given.length / 4 }, (_, k) => ease(his[bone]!.name, c.name, new Quaternion().fromArray(given, k * 4).normalize()).toArray()).flat()) });
      });
      return { ...c, tracks };
    });
    his.forEach((b, i) => { if (ARMS[i]) b.turn.copy(ease(b.name, 'idle', b.turn)); });

    const kept = his.map((b, i) => ({ b, i })).filter(({ b }) => !UNUSED.test(b.name)), now = new Map(kept.map(({ i }, k) => [i, k])), world: Matrix4[] = [], one = new Vector3(1, 1, 1);
    const bones = kept.map(({ b }): HeroBone => {
      const parent = b.parent < 0 ? -1 : now.get(b.parent)!, m = new Matrix4().compose(b.move, b.turn, one);
      if (parent >= 0) m.premultiply(world[parent]!);
      world.push(m);
      // The surface is made for his stance at rest, which is near to all that he does. The board keeps its own.
      return { ...b, parent, scale: one.clone(), inverse: b.name.startsWith('board') ? b.inverse : m.clone().invert() };
    });
    /** One more bone, which starts out turned as its parent is. */
    const hang = (name: string, parent: number, at: Vector3): void => {
      const move = at.clone().applyMatrix4(world[parent]!.clone().invert()), m = world[parent]!.clone().multiply(new Matrix4().makeTranslation(move));
      world.push(m); bones.push({ name, parent, move, turn: new Quaternion(), scale: one.clone(), inverse: m.clone().invert() });
    };
    const fit = fitting(film.meta.bones, who, bones, world, straight);

    // ---- skin and cloth. What a corner has in `finish` and `uv` is in docs/hero-format.md.
    const heart = v3(who.heart), head = bones.findIndex((b) => b.name === 'head'), chest = bones.findIndex((b) => b.name === 'chest'), paintOf = (part: SpiritPart): number => SPIRIT.indexOf(part);
    const paints: HeroPaint[] = SPIRIT.map((part) => ({ name: part, colour: [1, 1, 1], cut: part !== 'skin' && part !== 'eye', spirit: part }));
    // Two bones in the middle of the skull, on which the loose parts of the hair hang.
    const middle = v3(who.joints.head![0]).add(new Vector3(0, 0.06, 0)), blown = bones.length;
    for (const name of ['hair', 'hair tips']) hang(name, name === 'hair' ? head : blown, fit.head.place(middle.clone()));

    // One in each hand, from which the four fingers close.
    const fingers = (['l', 'r'] as const).map((s) => {
      const palm = fit.of(`hand_${s}`), across = ['index', 'middle', 'ring', 'pinky'].map((n) => palm.place(v3(who.joints[`${n}_01_${s}`]![0]))), at = bones.length;
      hang(`fingers_${s.toUpperCase()}`, palm.on[0]![0], across.reduce((a, b) => a.clone().add(b)).divideScalar(4));
      // Its x runs along the knuckles, so that closing is a turn about x.
      const x = across[0]!.clone().sub(across[3]!).normalize().multiplyScalar(s === 'l' ? 1 : -1).transformDirection(world[palm.on[0]![0]]!.clone().invert());
      fit.close(s, at);
      return { bone: at, axis: x };
    });

    const strands = get('hair.p'), points = who.segs, roots = Array.from({ length: Math.floor(strands.length / 9 / points) }, (_, i) => v3(strands, i * 9 * points));
    /** Adds the film's shapes of the face. `which` says whose corner each number is of. */
    const relaxed = (key: string, at: Float32Array, which?: Uint32Array): Float32Array => {
      const out = at.slice();
      for (const [name, part] of Object.entries(FACE)) { const by = get(`${key}m.${name}`); for (let i = 0; i < by.length; i++) out[(which ? which[Math.floor(i / 3)]! * 3 : i - (i % 3)) + (i % 3)]! += by[i]! * part; }
      return out;
    };
    const skinAt = relaxed('', get('p'), whole('mi')), skinUp = get('n'), aux = whole('x'), clothAt = get('cloth.p'), clothAux = whole('cloth.x'), clothFaces = whole('cloth.f'), clothUp = get('cloth.n');
    const skin = fit.surface(skinAt, skinUp, whole('ix'), whole('w')), hidden = under(skinAt, skinUp, clothAt, clothFaces);
    for (let i = 0; i < hidden.length; i++) {
      const p = v3(skinAt, i * 3), hair = p.y > 1.5 ? roots.reduce((d, r) => Math.min(d, r.distanceToSquared(p)), 9) : 9;
      // The dark inside of the mouth comes out at its corners once there are fewer triangles, so it isn't as dark.
      skin.finish.set([Math.max(aux[i * 4]! / 255, 0.4 * (aux[i * 4 + 3]! / 255)), aux[i * 4 + 1]! / 255, aux[i * 4 + 3]! / 255], i * 3);
      // The crown has hair all over, also in the parting.
      const crown = smooth(1.635, 1.65, p.y) * smooth(0.25, 0.5, skinUp[i * 3 + 1]!);
      skin.uv.set([p.distanceTo(heart) / 1.6, Math.max(crown, 1 - smooth(0.012, 0.024, Math.sqrt(hair)))], i * 2);
      // What is under cloth goes in a little, or it would come through where the cloth has fewer triangles.
      if (hidden[i]) for (let k = 0; k < 3; k++) skin.position[i * 3 + k]! -= skin.normal[i * 3 + k]! * 0.008;
      skin.paint[i] = paintOf('skin');
    }
    // Skin that shows, and 4 cm more under the hems. Specks that show through a fold don't count.
    const EDGE = 0.04, faces = whole('f'), open3 = faces.filter((_, k) => { const t = k - (k % 3); return !hidden[faces[t]!] && !hidden[faces[t + 1]!] && !hidden[faces[t + 2]!]; }), piece = pieces(hidden.length, open3), size = new Map<number, number>(), shown = new Set<string>();
    for (const g of piece) size.set(g, (size.get(g) ?? 0) + 1);
    const bare = Array.from(hidden, (h, i) => skinAt[i * 3 + 1]! > 1.5 || (!h && size.get(piece[i]!)! > 1500));
    bare.forEach((b, i) => { if (b) shown.add([0, 1, 2].map((k) => Math.floor(skinAt[i * 3 + k]! / EDGE)).join()); });
    const near = bare.map((b, i) => { if (b) return true; const [x, y, z] = [0, 1, 2].map((k) => Math.floor(skinAt[i * 3 + k]! / EDGE - 0.5)) as Three; for (let k = 0; k < 8; k++) if (shown.has([x + (k & 1), y + ((k >> 1) & 1), z + (k >> 2)].join())) return true; return false; });
    const skinFaces = faces.filter((_, k) => near[faces[k - (k % 3)]!]!);

    const cloth = fit.surface(clothAt, clothUp, whole('cloth.ix'), whole('cloth.w')), sheet = pieces(cloth.paint.length, clothFaces), lowest = new Map<number, number>();
    sheet.forEach((s, i) => {
      lowest.set(s, Math.min(lowest.get(s) ?? 9, clothAt[i * 3 + 1]!));
      cloth.finish.set([clothAux[i * 4]! / 255, clothAux[i * 4 + 3]! / 255, 0], i * 3);
      cloth.uv.set([v3(clothAt, i * 3).distanceTo(heart) / 1.6, 0], i * 2);
      cloth.paint[i] = paintOf('cloth');
    });
    // Less so at the waist, or the trousers would come through the shirt.
    sheet.forEach((s, i) => { const off = lowest.get(s)! > 0.5 ? LOOSE[0] : LOOSE[1] * smooth(0.92, 0.78, clothAt[i * 3 + 1]!) * smooth(0, 0.3, clothAux[i * 4 + 3]! / 255); for (let k = 0; k < 3; k++) cloth.position[i * 3 + k]! += cloth.normal[i * 3 + k]! * off; });
    for (const side of [1, -1]) {
      const leg = Array.from(sheet, (s, i) => (lowest.get(s)! <= 0.5 && cloth.position[i * 3]! * side > 0.01 && cloth.position[i * 3 + 1]! < 0.76 ? i : -1)).filter((i) => i >= 0), heights = Array.from({ length: 32 }, (_, k) => 0.16 + k * 0.02);
      const rings = heights.map((y) => {
        const share = leg.map((i) => Math.exp(-(((cloth.position[i * 3 + 1]! - y) / 0.018) ** 2))), all = share.reduce((a, b) => a + b, 1e-9), mean = (f: (i: number) => number): number => leg.reduce((v, i, k) => v + f(i) * share[k]!, 0) / all;
        const x = mean((i) => cloth.position[i * 3]!), z = mean((i) => cloth.position[i * 3 + 2]!), k = LEG.findIndex((l) => l[0] >= y), [a, b] = k < 0 ? [LEG.at(-1)!, LEG.at(-1)!] : [LEG[Math.max(0, k - 1)]!, LEG[k]!], want = lerp(a[1], b[1], a === b ? 0 : (y - a[0]) / (b[0] - a[0]));
        return { x, z, by: lerp(want / mean((i) => Math.hypot(cloth.position[i * 3]! - x, cloth.position[i * 3 + 2]! - z)), 1, smooth(0.6, 0.72, y)) };
      });
      for (const i of leg) {
        const t = clamp((cloth.position[i * 3 + 1]! - heights[0]!) / 0.02, 0, heights.length - 1.001), k = Math.floor(t), a = rings[k]!, b = rings[k + 1]!, by = lerp(a.by, b.by, t - k), x = lerp(a.x, b.x, t - k), z = lerp(a.z, b.z, t - k);
        cloth.position[i * 3] = x + (cloth.position[i * 3]! - x) * by; cloth.position[i * 3 + 2] = z + (cloth.position[i * 3 + 2]! - z) * by;
      }
    }
    const worn = (shirt: boolean): Uint32Array => clothFaces.filter((_, k) => lowest.get(sheet[clothFaces[k - (k % 3)]!]!)! > 0.5 === shirt), shirt = worn(true), trousers = worn(false);

    // ---- eyes: a ball each, whose iris the shader draws, and the film's cards for brows and lashes
    const eyes = (['l', 'r'] as const).map((s): Mesh => {
      const { at, r } = who.eyes[s], ROUND = 14, DEEP = 6, e = blank((ROUND + 1) * (DEEP + 1)), index: number[] = [];
      for (let i = 0; i <= DEEP; i++) for (let k = 0; k <= ROUND; k++) {
        const v = i * (ROUND + 1) + k, th = (i / DEEP) * 1.7, a = (k / ROUND) * 2 * Math.PI, n = new Vector3(Math.sin(th) * Math.cos(a), Math.sin(th) * Math.sin(a), Math.cos(th));
        e.position.set(fit.head.place(n.clone().multiplyScalar(r).add(v3(at))).toArray(), v * 3); e.normal.set(n.clone().applyQuaternion(fit.head.turn).toArray(), v * 3);
        e.uv.set([n.x * 0.5 + 0.5, n.y * 0.5 + 0.5], v * 2); e.finish.set([0.5, 0, 1], v * 3); e.paint[v] = paintOf('eye'); e.bones[v * 4] = head; e.weights[v * 4] = 1;
        if (i < DEEP && k < ROUND) index.push(v, v + ROUND + 1, v + 1, v + 1, v + ROUND + 1, v + ROUND + 2);
      }
      return { surface: e, index: Uint32Array.from(index) };
    });
    const browAt = relaxed('brow.', get('brow.p')), browUv = get('brow.uv'), brow: Mesh = { surface: blank(browAt.length / 3), index: whole('brow.f') };
    for (let i = 0; i < browAt.length / 3; i++) {
      // A little in front of the skin, which has fewer triangles than theirs had.
      brow.surface.position.set(fit.head.place(v3(browAt, i * 3).add(new Vector3(0, 0, 0.0014))).toArray(), i * 3); brow.surface.normal.set(new Vector3(0, 0, 1).applyQuaternion(fit.head.turn).toArray(), i * 3);
      brow.surface.uv.set([BROW[0] + browUv[i * 2]! * BROW[2], BROW[1] + (1 - browUv[i * 2 + 1]!) * BROW[3]], i * 2);
      brow.surface.finish.set([0.5, 0, 1], i * 3); brow.surface.paint[i] = paintOf('brow'); brow.surface.bones[i * 4] = head; brow.surface.weights[i * 4] = 1;
    }
    const hair = CARDS.map((many, i) => cards(strands, points, many, ALONG[i]!, fit.head, head, blown, middle, WIDEST[i]!));
    for (const h of hair) h.surface.paint.fill(paintOf('hair'));

    // ---- the board is his
    const planks = tidy(body.surface, body.levels.filter((l) => l.board)), used = [...new Set(planks.surface.paint)];
    planks.surface.paint.forEach((p, i) => {
      planks.surface.paint[i] = paints.length + used.indexOf(p); planks.surface.uv.set(WHITE, i * 2);
      for (let k = i * 4; k < i * 4 + 4; k++) if (planks.surface.weights[k]) planks.surface.bones[k] = now.get(planks.surface.bones[k]!)!;
    });
    paints.push(...used.map((p) => body.paints[p]!));

    // ---- fewer triangles
    const parts = [skin, cloth, eyes[0]!.surface, eyes[1]!.surface, brow.surface, ...hair.map((h) => h.surface), planks.surface], start = parts.map((_, i) => parts.slice(0, i).reduce((v, p) => v + p.paint.length, 0)), move = (index: Uint32Array, part: number): number[] => Array.from(index, (v) => v + start[part]!), levels: HeroLevel[] = [];
    for (const l of [0, 1, 2, 3] as const) {
      const far = l > 1;
      const [a, b, c] = [await lighter(skin, skinFaces, bones, SHARES.skin[l], far), await lighter(cloth, trousers, bones, SHARES.trousers[l], far), await lighter(cloth, shirt, bones, SHARES.shirt[l], far)];
      const face = l ? [] : [...move(eyes[0]!.index, 2), ...move(eyes[1]!.index, 3), ...move(brow.index, 4)];
      levels.push({ error: Math.max(a.error, b.error, c.error), index: Uint32Array.from([...move(a.index, 0), ...move(b.index, 1), ...move(c.index, 1), ...face, ...move(hair[l]!.index, 5 + l)]) });
    }
    const boards = planks.levels.map((l) => ({ ...l, index: Uint32Array.from(move(l.index, parts.length - 1)) }));
    const { surface, levels: light } = tidyBehind(joinSurfaces(parts.map((surface) => ({ surface, index: new Uint32Array() }))).surface, [...levels.slice(0, 2), ...boards.slice(0, 2)], [...levels.slice(2), ...boards.slice(2)]);

    const clips = moves.map((c) => ({ ...c, tracks: [...c.tracks.filter((t) => now.has(t.bone)).map((t) => ({ ...t, bone: now.get(t.bone)! })), ...blow(c, blown, bones), ...grip(c, fingers)] }));

    // The shader asks where the heart and the face are, so they are bones that nothing hangs on.
    const chestAt = fit.surface(Float32Array.from(who.heart), Float32Array.of(0, 0, 1), [film.meta.bones.indexOf('spine_03'), 0, 0, 0], [1, 0, 0, 0]);
    const faceAt = fit.head.place(v3(who.eyes.l.at).add(v3(who.eyes.r.at)).multiplyScalar(0.5).add(new Vector3(0, -0.03, 0)));
    hang('heart', chest, v3(chestAt.position)); hang('face', head, faceAt);
    return { name: recipe.name, tall: tallOf(surface, bones), bones, paints, surface, levels: light, clips, picture: writeWebp(drawn(readWebp(join(from!, 'spirit-brow.webp'), [PICTURE * BROW[2], PICTURE * BROW[3]])), 85) };
  },
});
export default recipe;
