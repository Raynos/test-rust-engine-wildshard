// The camels of the two strings: that game's pack camels with their loads, halters and rugs, and how they stand and pace.
import type { Bone, Form, Move } from '@engine2/sdk/life';
import { all, fewer, Frame as Rig, Sheet, type Shot } from './body.ts';
import type { Room } from './town.ts';

/** Whether they are in the file. They stay out until the people of the zone were looked at beside that game. */
export const camels = { there: false };
/** Triangles of one: close, in the middle twice, and far. */
const MANY = [5600, 2900, 1450, 300] as const;
/** The road's pace, and how far one goes in a whole round of the four legs at that pace: its stride by the time that a foot stands. */
const PACE = 1.5, ROUND = 0.95 / 0.64;
export interface Beast { form: number; stand: number; walk: number; size: number }

export class Herd {
  readonly #room: Room; readonly #sheet: Sheet; readonly #forms: Form[]; readonly #moves: Move[]; readonly #skeletons: Bone[][]; readonly #bodies = new Map<unknown, number>(); #does?: { stand: number; walk: number };
  constructor(room: Room, sheet: Sheet, forms: Form[], moves: Move[], skeletons: Bone[][]) { this.#room = room; this.#sheet = sheet; this.#forms = forms; this.#moves = moves; this.#skeletons = skeletons; }
  /** The camel of that number. Coat and load come from the number, and so does its size, up to a thirtieth more or less. */
  async one(seed: number): Promise<Beast> {
    const made = (scale: number): any => this.#room.makeCamel({ seed, saddled: false, packs: true, scale }), size: number = made(1).scale, v = made(1 / size), g = v.mesh.geometry; let form = this.#bodies.get(g);
    this.#room.G.scene.add(v.root); v.update(1 / 60);
    if (form === undefined) {
      const from = this.#sheet.beast(g), near = all(g, from), low = all(g, from, g.userData.silhouette), head = (c: number): boolean => this.#sheet.position[c * 3 + 1]! > 1.95 && this.#sheet.position[c * 3 + 2]! > 1.05, levels: Uint32Array[] = [];
      // Far off only coat, load and rug count, not straps, tassels and the pole with its lamp, and most of all the legs.
      const P = this.#sheet.position, S = this.#sheet.stuff, big = low.filter((_, i) => { const t = [0, 1, 2].map((k) => low[i - i % 3 + k]!); return t.every((c) => [0, 2, 5, 6].includes(Math.round(S[c * 3]! * 8)) && (P[c * 3 + 1]! < 2.45 || P[c * 3 + 2]! > 0.8)); }), legs = (c: number): boolean => P[c * 3 + 1]! < 1.1 || head(c);
      for (const [i, many] of MANY.entries()) levels.push(i === 3 ? await fewer(this.#sheet, big, many, legs, 2, true) : await fewer(this.#sheet, i === 0 ? near : i === 1 ? low : levels[1]!, many, head, [1.8, 1.8, 1.4][i]));
      this.#does ??= this.#moved(v); form = this.#forms.push({ levels, until: [6, 14, 34], tall: 3.1, round: 2.1, shade: [70, 110], skeleton: this.#skeletons.length - 1 }) - 1; this.#bodies.set(g, form);
    }
    v.root.removeFromParent(); return { form, size, ...this.#does! };
  }
  #moved(v: any): { stand: number; walk: number } {
    const rig = new Rig(v.mesh, v.root), skeleton = this.#skeletons.push(rig.joints((v.bones as { name: string }[]).map((b) => b.name))) - 1;
    const record = (name: string, speed: number, seconds: number, many: number): number => {
      const steps = Math.max(1, Math.round(seconds / many * 60)), dt = seconds / many / steps, soft = Math.round(many * 0.15), shots: Shot[] = []; Object.assign(v.pose, { action: 'idle', speed });
      for (let k = 0; k < 240; k++) v.update(dt);
      for (let k = 0; k < many + soft; k++) { shots.push(rig.take()); for (let i = 0; i < steps; i++) v.update(dt); }
      const loop = shots.slice(0, many); for (let k = 0; k < soft; k++) loop[k] = Rig.between(shots[many + k]!, shots[k]!, (k + 1) / (soft + 1));
      return this.#moves.push({ name, seconds, loops: true, speed, skeleton, moments: loop.map((s) => rig.moment(s)) }) - 1;
    };
    // Four rounds of the legs, so that tail and ears aren't the same at each of them.
    return { stand: record('camel stands', 0, 12, 84), walk: record(`camel walks ${PACE.toFixed(2)}`, PACE, 4 * ROUND / PACE, 56) };
  }
}
