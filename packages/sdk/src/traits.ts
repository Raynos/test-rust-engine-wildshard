// What a zone says of itself beside its shapes: what it is called, who lives there, and how its light and picture are finished, and what its meadows need. It goes into a small text file of its own beside
// the zone's, `name.traits`, so a zone needn't be cooked again for it. What the lines mean is said at `Traits::read` in crates/client/src/traits.rs.
import type { FieldOptions } from './author.ts';
import { ZoneError } from './errors.ts';

/** How the engine finishes a zone's light and picture. Left out, all of it is off, and nothing is dimmed or added. */
export interface LookOptions {
  /** How things in the shade are lit. `'undimmed'`: by the whole light of sky and ground, as a plain hemisphere light does it. `'sky'`: by the
   *  share of the sky that they see, and by the light off the ground on top of it. Left out, the share of open sky dims both. It holds for
   *  the zone itself, under the open sky; its other spaces, such as caves, keep the usual one. */
  shade?: 'undimmed' | 'sky';
  /** For shaders of the zone's own: this part of the sky's light, 0 to 1, comes back to what stands in the shade. */
  back?: number;
  /** The sun's shadows are drawn live, and not only as the cook stored them at the corners of triangles. */
  sunShadows?: boolean;
  /** How much sun a leaf gets on the outside of a far crown, where it faces the sun: over 0 and under 1, less the more it faces away. */
  crowns?: number;
  /** The corners of the picture get darker by this share, from that distance from the middle on. */
  frame?: { dark: number; from: number };
  /** How bright a painted point glows goes across a triangle evenly. Left out, how many times its colour does. */
  evenGlow?: boolean;
  /** How strong a wide, soft glow round bright things is, on top of `zone.glow`. */
  wideGlow?: number;
}

/** Who lives in a zone. */
export interface HeroOptions { /** What the menu calls them. Left out, their name with a capital letter. */ called?: string }

const SHADES = { undimmed: 1, sky: 2 } as const;

/** What a zone says of itself. `zone.traits` is one. */
/** `shade`: how much light each model and field loses in shade, `name.shade`. `hides`: copies that say up to where their shader hides them. */
export type Needed = 'shade' | 'hides';
const NEEDED: readonly Needed[] = ['shade', 'hides'];
export class Traits {
  private readonly looks = new Map<string, string[]>();
  private lives: string | undefined;
  /** What people call the zone, as the menu shows it. */
  called = '';
  /** See `Zone.hero`. */
  hero(name: string, options: HeroOptions = {}): void {
    const who = `zone.hero('${name}')`, called = options.called ?? name.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    if (this.lives) throw new ZoneError(who, 'the zone has a hero already', 'a zone has one');
    if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new ZoneError(who, 'it is the name of a file', 'use small letters, digits and dashes');
    if (name === 'spirit') throw new ZoneError(who, 'the spirit is on the roads and in every zone without a hero', 'leave the line out');
    if (!called.trim() || /[\n\t]/.test(called)) throw new ZoneError(who, `it is called '${called}'`, 'give one line of text');
    this.lives = `hero ${name} ${called.trim()}`;
  }
  private readonly said = new Map<string, string>();
  private once(who: string, what: string, words: string): void {
    if (this.said.has(what)) throw new ZoneError(who, 'it was said twice', 'say it once');
    this.said.set(what, `${what} ${words}`);
  }
  /** See `Zone.view`. */
  view(at: readonly number[], yaw: number, pitch: number): void {
    const all = [...at, yaw, pitch];
    if (all.length !== 5 || !all.every(Number.isFinite)) throw new ZoneError('zone.view()', `it is ${all.join(' ')}`, 'give a place and two ordinary numbers');
    this.once('zone.view()', 'view', all.join(' '));
  }
  /** See `Zone.music`. */
  music(seconds: number): void {
    if (!(seconds > 0 && seconds < 3600)) throw new ZoneError('zone.music()', `it lasts ${seconds} s`, 'give the seconds of its loop');
    this.once('zone.music()', 'music', String(seconds));
  }
  /** See `Zone.inside`. */
  inside(words: string): void {
    if (!words.trim() || /[\n\t]/.test(words)) throw new ZoneError('zone.inside()', `it is '${words}'`, 'give one line of text');
    this.once('zone.inside()', 'inside', words.trim());
  }
  /** The names of the shaders that the ground wears. */
  readonly under = new Set<string>();
  /** See `Zone.underfoot`. */
  underfoot(...shaders: string[]): void {
    for (const s of shaders) {
      if (!/^[a-z][a-z0-9_]*$/.test(s)) throw new ZoneError('zone.underfoot()', `it says '${s}'`, "give the names of shaders, as in wgsl({ name: 'mill_ground' })");
      this.under.add(s);
    }
  }
  private readonly must = new Set<Needed>();
  /** See `Zone.mustHave`. */
  mustHave(...what: Needed[]): void {
    for (const w of what) {
      if (!NEEDED.includes(w)) throw new ZoneError('zone.mustHave()', `it says '${w}'`, `choose from ${NEEDED.join(', ')}`);
      this.must.add(w);
    }
  }
  /** See `Zone.look` and `Zone.tryLook`. */
  look(options: LookOptions, isTrial: boolean): void {
    const who = isTrial ? 'zone.tryLook()' : 'zone.look()', before = isTrial ? 'trial ' : '', lines: string[] = [];
    if (this.looks.has(before)) throw new ZoneError(who, 'it was said twice', 'say all of it in one call');
    const put = (what: string, ...numbers: number[]): void => {
      if (!numbers.every(Number.isFinite)) throw new ZoneError(who, `its ${what} is ${numbers.join(' ')}`, 'give ordinary numbers');
      lines.push(`${before}${what} ${numbers.join(' ')}`);
    };
    const within = (what: string, n: number, least: number, most: number): number => {
      if (!(n >= least && n <= most)) throw new ZoneError(who, `${what} is ${n}`, `give a number from ${least} to ${most}`);
      return n;
    };
    const o = options;
    if (o.shade !== undefined) {
      if (!(o.shade in SHADES)) throw new ZoneError(who, `shade is '${o.shade}'`, `choose one of ${Object.keys(SHADES).join(', ')}`);
      put('shade', SHADES[o.shade]);
    }
    if (o.back !== undefined) {
      if (o.back === 1) throw new ZoneError(who, 'back is 1', "say shade: 'undimmed' if nothing may dim the light");
      put('back', within('back', o.back, 0, 1));
    }
    if (o.sunShadows) put('shadows', 1);
    if (o.crowns !== undefined) put('crowns', within('crowns', o.crowns, .001, .999));
    if (o.frame) put('frame', within('frame.dark', o.frame.dark, 0, 1), within('frame.from', o.frame.from, 0, 1));
    if (o.evenGlow) put('even', 1);
    if (o.wideGlow !== undefined) put('wide', within('wideGlow', o.wideGlow, 0, 10));
    this.looks.set(before, lines);
  }
  /** What each field says of itself, in the order of the zone's file: a field is known there by its seed, which is the zone's and its place. */
  private fields(seed: number, all: readonly { name: string; options: FieldOptions }[]): string[] {
    return all.flatMap(({ name, options: { whole, shapes, inShade, reach } }, i) => {
      const who = `field '${name}'`, words: string[] = [];
      if (whole !== undefined) {
        if (!(whole > 0 && whole <= reach)) throw new ZoneError(who, `it stands whole up to ${whole} m`, `give metres above 0 and up to its reach, ${reach}`);
        words.push(`whole ${whole}`);
      }
      if (shapes !== undefined) {
        if (!(Number.isInteger(shapes) && shapes > 0)) throw new ZoneError(who, `shapes is ${shapes}`, 'give a whole number from 1 on');
        words.push(`shapes ${shapes}`);
      }
      if (inShade) {
        const [r, g, b, a] = [...inShade.sunny, inShade.turned].map((v) => { if (!(v >= 0 && v <= 1)) throw new ZoneError(who, `inShade has ${v}`, 'give shares from 0 to 1'); return Math.round(v * 255); }) as [number, number, number, number];
        words.push(`dark ${((a << 24 | b << 16 | g << 8 | r) >>> 0).toString(16).padStart(8, '0')}`);
      }
      return words.length ? [`field ${(seed + i) >>> 0} ${name.trim().replace(/\s+/g, '-') || 'field'} ${words.join(' ')}`] : [];
    });
  }
  /** The text of `name.traits`. A zone with nothing to say has one too: without it nobody would know whether it was ever written. */
  text(seed = 0, fields: readonly { name: string; options: FieldOptions }[] = []): string { return ['traits 1', ...(this.called ? [`called ${this.called}`] : []), ...(this.lives ? [this.lives] : []), ...this.said.values(), ...(this.under.size ? [`underfoot ${[...this.under].sort().join(' ')}`] : []), ...[...this.looks.values()].flat(), ...(this.must.size ? [`must ${[...this.must].sort().join(' ')}`] : []), ...this.fields(seed, fields), ''].join('\n'); }
}
