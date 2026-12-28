// The camels of the two strings: that game's pack camels with their loads, halters and rugs, and how they stand and pace.
// Uphill and downhill that game tilts them and sets each foot on the sand. Here somebody's way only turns them. So they
// stand and walk once for every few degrees, and each stretch of their way takes what fits it.
import type { Bone, Form, Leg, Move } from '@engine2/sdk/life';
import { bends } from './bend.ts';
import { all, fewer, Frame as Rig, Sheet, type Shot } from './body.ts';
import type { Room } from './town.ts';
import { RATE, thinned, turned, type Bit } from './trace.ts';

/** Whether they are in the file. They stay out until the people of the zone were looked at beside that game. */
export const camels = { there: true };
/** Triangles of one: close, in the middle twice, and far. */
const MANY = [5600, 2900, 1450, 300] as const;
/** The road's pace. */
const PACE = 1.5;
/** So many degrees up or down they are made for, with the head up where it is more than 0. */
export const TILTS = [-11, -7.5, -4.5, -1.5, 1.5, 4.5, 7.5, 11] as const;
const slope = (tilt: number): number => Math.tan(TILTS[tilt]! * Math.PI / 180);
/** Where its feet are when it stands, across and ahead, and how far before and behind that they touch the ground when it walks. */
const FEET = [[0.185, 0.55], [-0.185, 0.55], [0.19, -0.62], [-0.19, -0.62]] as const, REACH = 0.49;
const STANDS = FEET.map(([x, z]) => [x, z] as const), WALKS = FEET.flatMap(([x, z]) => [-1, -0.67, -0.33, 0, 0.33, 0.67, 1].map((k) => [x, z + k * REACH] as const));
/** Seconds of one stretch at least, and of the change to the next. */
const STRETCH = 0.4, CHANGE = 0.8;
export interface Beast { form: number; size: number; talks: number }
/** How high the ground is at a place, where that game has it at `y`. */
export type Land = (x: number, y: number, z: number) => number;

export class Herd {
  readonly #room: Room; readonly #sheet: Sheet; readonly #forms: Form[]; readonly #moves: Move[]; readonly #skeletons: Bone[][]; readonly #bodies = new Map<unknown, number>(); #skeleton = -1; #model: any; readonly #made = new Map<string, number>();
  constructor(room: Room, sheet: Sheet, forms: Form[], moves: Move[], skeletons: Bone[][]) { this.#room = room; this.#sheet = sheet; this.#forms = forms; this.#moves = moves; this.#skeletons = skeletons; }
  /** The camel of that number. Coat and load come from the number, and so does its size, up to a thirtieth more or less. */
  async one(seed: number): Promise<Beast> {
    const made = (scale: number): any => this.#room.makeCamel({ seed, saddled: false, packs: true, scale }), size: number = made(1).scale, v = made(1 / size), g = v.mesh.geometry; let form = this.#bodies.get(g);
    if (form === undefined) {
      this.#room.G.scene.add(v.root); v.update(1 / 60);
      const from = this.#sheet.beast(g), near = all(g, from), low = all(g, from, g.userData.silhouette), head = (c: number): boolean => this.#sheet.position[c * 3 + 1]! > 1.95 && this.#sheet.position[c * 3 + 2]! > 1.05, levels: Uint32Array[] = [];
      // Far off only coat, load and rug count, not straps, tassels and the pole with its lamp, and most of all the legs.
      const P = this.#sheet.position, S = this.#sheet.stuff, big = low.filter((_, i) => { const t = [0, 1, 2].map((k) => low[i - i % 3 + k]!); return t.every((c) => [0, 2, 5, 6].includes(Math.round(S[c * 3]! * 8)) && (P[c * 3 + 1]! < 2.45 || P[c * 3 + 2]! > 0.8)); }), legs = (c: number): boolean => P[c * 3 + 1]! < 1.1 || head(c);
      for (const [i, many] of MANY.entries()) levels.push(i === 3 ? await fewer(this.#sheet, big, many, legs, 2, true) : await fewer(this.#sheet, i === 0 ? near : i === 1 ? low : levels[1]!, many, head, [1.8, 1.8, 1.4][i]));
      if (this.#skeleton < 0) { this.#model = v; this.#skeleton = this.#skeletons.push(new Rig(v.mesh, v.root).joints((v.bones as { name: string }[]).map((b) => b.name))) - 1; } else v.root.removeFromParent();
      form = this.#forms.push({ levels, until: [6, 14, 34], tall: 3.1, round: 2.1, shade: [70, 110], shadow: 1.8, skeleton: this.#skeleton }) - 1; this.#bodies.set(g, form);
    }
    return { form, size, talks: this.#does('stands', 3) };
  }
  /** Standing or walking on ground that goes up or down, as that game has it on such ground: its feet by its own hoofbeats. */
  #does(what: 'stands' | 'walks', tilt: number): number {
    const name = `camel ${what}${what === 'walks' ? ` ${PACE.toFixed(2)}` : ''}${TILTS[tilt] ? ` ${TILTS[tilt]! > 0 ? 'up' : 'down'} ${Math.abs(TILTS[tilt]!)}` : ''}`, had = this.#made.get(name); if (had !== undefined) return had;
    // Four rounds of the legs, so that tail and ears aren't the same at each of them.
    const v = this.#model, rig = new Rig(v.mesh, v.root), T = this.#room.CAMEL_TUNING, speed = what === 'walks' ? PACE : 0, seconds = speed ? 4 * T.strideWalk / PACE : 12, many = speed ? 56 : 84, rises = slope(tilt), ground = { heightAt: (_x: number, z: number) => -z * rises }, steps = new this.#room.Hoofbeats();
    const each = Math.max(1, Math.round(seconds / many * 60)), dt = seconds / many / each, soft = Math.round(many * 0.15), shots: Shot[] = [], at = { x: 0, y: 0, z: 0 }, who = { pos: at, yaw: 0, yawRate: 0, moveYaw: 0, speed, external: true };
    const on = (): void => { at.z -= speed * dt; at.y = ground.heightAt(0, at.z); steps.advance(dt, who, ground, v.radius, T); Object.assign(v.pose, { action: 'idle', actionT: 0, speed, pitch: Math.atan(rises), bank: 0, steps }); v.update(dt); };
    // All of them begin alike, so that tail and ears are the same when one goes over into the next.
    v.t = 7; v.bagS = v.bagV = v.lastBob = 0; for (let k = 0; k < 280; k++) on(); for (let k = 0; k < many + soft; k++) { shots.push(rig.take()); for (let i = 0; i < each; i++) on(); }
    const loop = shots.slice(0, many); for (let k = 0; k < soft; k++) loop[k] = Rig.between(shots[many + k]!, shots[k]!, (k + 1) / (soft + 1));
    const n = this.#moves.push({ name, seconds, loops: true, speed, skeleton: this.#skeleton, moments: loop.map((s) => rig.moment(s)) }) - 1; this.#made.set(name, n); return n;
  }
  /** A round over the land, with the tilt that fits each stretch, as high as its feet are nearest to the ground. */
  plan(bits: readonly Bit[], size: number, land: Land): Leg[] {
    type Under = { z: number; h: number }[];
    /** The land under the feet, and with a slope of the body: how far the worst foot is off, and how high the camel is then. */
    const under = (f: { x: number; y: number; z: number; yaw: number }, feet: readonly (readonly [number, number])[]): Under => { const yaw = turned(f.yaw), c = Math.cos(yaw), s = Math.sin(yaw); return feet.map(([x, z]) => ({ z: z * size, h: land(f.x + (x * c + z * s) * size, f.y, f.z + (z * c - x * s) * size) })); };
    const fit = (at: Under, rises: number): { off: number; y: number } => { let most = -Infinity, least = Infinity; for (const { z, h } of at) { const r = h - z * rises; most = Math.max(most, r); least = Math.min(least, r); } return { off: (most - least) / 2, y: (most + least) / 2 }; }, fits = (at: Under): { off: number; y: number }[] => TILTS.map((_, t) => fit(at, slope(t)));
    const best = (all: { off: number }[]): number => all.reduce((m, a, t) => (a.off < all[m]!.off ? t : m), 3), rest = bits.map((b) => { if (b.goes) return undefined; const f = b.frames.at(-1)!, all = fits(under(f, STANDS)), t = best(all); return { x: f.x, y: all[t]!.y, z: f.z, yaw: turned(f.yaw), t }; }), out: Leg[] = [];
    bits.forEach((bit, i) => {
      const here = rest[i]; if (here) { const { t, ...at } = here; out.push({ at, seconds: bit.frames.length / RATE, does: this.#does('stands', t) }); return; }
      const before = rest[(i + bits.length - 1) % bits.length], after = rest[(i + 1) % bits.length], points = [...bit.frames, ...(after ? [{ ...bit.frames.at(-1)!, x: after.x, z: after.z }] : [])].map((f, k) => ({ ...f, t: k / RATE })).filter((_, k, a) => k % 3 === 0 || k === a.length - 1), lands = points.map((p) => under(p, WALKS)), all = lands.map(fits);
      // Stretch by stretch the tilts with the least that feet are off, and no change that isn't worth it.
      const n = Math.max(1, Math.floor(points.at(-1)!.t / STRETCH)), of = (k: number): number => Math.min(n - 1, Math.floor(points[k]!.t / STRETCH)), felt = (k: number): number => Math.max(0, Math.min(n - 1, Math.floor((points[k]!.t - CHANGE * 0.4) / STRETCH))), cost = Array.from({ length: n }, () => TILTS.map(() => 0)); all.forEach((a, k) => a.forEach((f, t) => { const cm = f.off * 100; cost[felt(k)]![t]! += cm ** 2 * (1 + (cm / 2) ** 6); }));
      const sum = cost.map((c) => [...c]), from = cost.map(() => TILTS.map((_, t) => t)); for (let k = 1; k < n; k++) TILTS.forEach((_, t) => { let least = Infinity; TILTS.forEach((_, u) => { const c = sum[k - 1]![u]! + (u === t ? 0 : 12 * Math.abs(u - t)); if (c < least) { least = c; from[k]![t] = u; } }); sum[k]![t]! += least; });
      const tilts: number[] = [sum[n - 1]!.indexOf(Math.min(...sum[n - 1]!))]; for (let k = n - 1; k > 0; k--) tilts.unshift(from[k]![tilts[0]!]!);
      // A mended way sets off and stops with one tilt for as long as the change takes.
      if (bends.on && n > 4) { if (before) tilts[1] = tilts[0]!; if (after) tilts[n - 2] = tilts[n - 1]!; }
      // Its height is the one for the tilt that it has while it goes over from one to the next, and leads softly into its rest.
      const begins = tilts.map((t, k) => { let b = k; while (b > 0 && tilts[b - 1] === t) b--; return b; }), high = points.map((p, k) => { const now = of(k), b = begins[now]!, was = b > 0 ? tilts[b - 1]! : before?.t ?? tilts[now]!; let e = now + 1; while (e < n && tilts[e] === tilts[now]) e++; const w = Math.min(1, (p.t - b * STRETCH) / Math.min(CHANGE, (e < n ? e * STRETCH : points.at(-1)!.t) - b * STRETCH)), part = w * w * (3 - 2 * w); return fit(lands[k]!, slope(was) * (1 - part) + slope(tilts[now]!) * part).y; }), soft = high.map((_, k) => { const a = Math.max(0, k - 1), b = Math.min(high.length - 1, k + 1), w = Math.min(k - a, b - k); let s = 0; for (let j = k - w; j <= k + w; j++) s += high[j]!; return s / (2 * w + 1); }), last = points.at(-1)!.t;
      const y = soft.map((h, k) => { const t = points[k]!.t, a = before ? Math.max(0, 1 - t / CHANGE) : 0, b = after ? Math.max(0, 1 - (last - t) / CHANGE) : 0; return h + (before ? (before.y - soft[0]!) * a : 0) + (after ? (after.y - soft.at(-1)!) * b : 0); });
      for (let k = 0; k < n;) { let e = k + 1; while (e < n && tilts[e] === tilts[k]) e++; const a = points.findIndex((_, j) => of(j) === k), b = e < n ? points.findIndex((_, j) => of(j) === e) : points.length - 1; 
        // The engine turns whoever goes within each piece of their way, so each has the direction that it ends with.
        const part = points.slice(a, b + 1).map((p, j) => ({ ...p, y: y[a + j]! })), way = thinned(part, 5, 0.02, 0.008); let t = part[0]!.t; way.forEach((w, j) => { if (j + 1 < way.length) { t += w.seconds; w.yaw = turned(part.reduce((m, p) => (Math.abs(p.t - t) < Math.abs(m.t - t) ? p : m)).yaw); } else w.yaw = way[j - 1]!.yaw; });
        out.push({ way, does: this.#does('walks', tilts[k]!) }); k = e; }
    });
    return out;
  }
}
/** They go over from one tilt to the next so slowly. */
export const manner = { notices: 0, turns: CHANGE };
