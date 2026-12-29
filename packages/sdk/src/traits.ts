// What a zone says of itself beside its shapes: what it is called, who lives there, and how its light and picture are finished, and what its meadows need. It goes into a small text file of its own beside
// the zone's, `name.traits`, so a zone needn't be cooked again for it. What the lines mean is said at `Traits::read` in crates/client/src/traits.rs.
import type { FieldOptions } from './author.ts';
import { ZoneError } from './errors.ts';
import { MOUNTS, ownMount, type OwnMount } from './winds.ts';
import { LONGEST } from './music-file.ts';

/** How bright the picture is on the whole, and the brightest eighth of it, at which an eye begins to go one way, and how far it goes. Both are the
 *  brightness to the eye that the light has after `zone.exposure`: 1 is white, and sunlit ground is often .2 to .6. */
export interface EyeSide { /** The mean of the picture; what is in its middle counts double. */ at: number; /** The mean of its brightest eighth. Left out, nobody asks for it. */ top?: number;
  /** What the light is multiplied by at most: under 1 where it closes, over 1 where it opens. */ to: number }
/** An eye that gets used to dark and bright. It closes when the picture is brighter than `bright.at`, or its brightest eighth than `bright.top`, and opens
 *  when it is darker than `dark.at`, as long as the brightest eighth stays under `dark.top`. In between it leaves the picture as it is. */
export interface EyeOptions { bright: EyeSide; dark: EyeSide;
  /** How fast it opens and closes: each second it covers 1 - e^-x of what is left. Left out, 1.5: three quarters in a second. */
  opens?: number; closes?: number;
  /** What holds in the zone's own halls, the spaces of `zone.space`. Left out, the same as under the open sky. */
  halls?: { bright: EyeSide; dark: EyeSide } }

/** Sunbeams in the air: wherever the sun gets through leaves, beams or a gate, the air between that place and the eye shines a little. */
export interface BeamOptions { /** 1 is plain, up to 8. */ strength: number;
  /** Its colour, each part 0 to 1. Left out, a warm white. */ colour?: readonly [number, number, number];
  /** Metres from the eye, 8 to 80. Left out, 44. */ reach?: number;
  /** Heights in the zone's metres: from the first on the air has less of it, above the second nothing. Set it to where the crowns or roofs are, for
   *  above them all air is sunny, and that is a veil and no beam. */
  high: readonly [number, number] }

/** The world's air in a zone, on computers in high graphics. Each part goes from 0, none of it, to 1. */
export interface AirOptions {
  /** What is far away goes over into the colour of the sky behind it, from 250 m on, and by a third at the most. */ far?: number;
  /** Warm sun and cool shade. Leaves with the sun behind them glow. In a wood it is brighter, the haze glows towards the sun, and with `sunShadows` there are
   *  sunbeams. */ light?: number;
  /** Mist that lies low in a wood. */ mist?: number;
  /** The shade of clouds that drifts over open land. Needs `light`. */ clouds?: number }

/** How the engine finishes a zone's light and picture. Left out, all of it is off, and nothing is dimmed or added. */
export interface LookOptions {
  /** How things in the shade are lit. `'undimmed'`: by the whole light of sky and ground, as a plain hemisphere light does it. `'sky'`: by the
   *  share of the sky that they see, and by the light off the ground on top of it. Left out, the share of open sky dims both. It holds for
   *  the zone itself, under the open sky; its other spaces, such as caves, keep the usual one. */
  shade?: 'undimmed' | 'sky';
  /** For shaders of the zone's own: this part of the sky's light, 0 to 1, comes back to what stands in the shade. It and `shade` say the same thing in two
   *  ways, so a zone says one of them. */
  back?: number;
  /** The sun's shadows are drawn live, and not only as the cook stored them at the corners of triangles. */
  sunShadows?: boolean;
  /** How much sun a leaf gets on the outside of a far crown, where it faces the sun: over 0 and under 1, less the more it faces away. */
  crowns?: number;
  /** The corners of the picture get darker by this share, from that distance from the middle on. */
  frame?: { dark: number; from: number };
  /** How bright a painted point glows goes across a triangle evenly. Left out, how many times its colour does. */
  evenGlow?: boolean;
  /** With `sunShadows`: the zone's houses go up as far as one flies, so its live shadows stay however high the camera is. Left out, they reach
   *  the less far the higher it flies, since elsewhere only roofs and ground are below. */
  tall?: boolean;
  /** With `sunShadows`: from how many metres towards the sun things still throw a live shadow, 100 to 800, counted from the camera. Left out, 800. For a zone whose room
   *  leaves out what is far: there a giant tree 300 m away would darken a path that is sunny in the room. */
  shadowsFrom?: number;
  /** How bright light has to be to the eye to glow, after the exposure, and then it glows whole. Left out, only what of it is over white glows. */
  glowFrom?: number;
  /** A lens that opens in the dark and closes in the light, all over the picture, while the camera is in the zone: for a room that has one.
   *  `exposure` is what the room multiplies its light by before it measures, as far as `zone.exposure` hasn't got it; `key` the brightness it
   *  would like to see; `share` how much of the way there it goes; `most` how many stops it opens or closes at most, up to 3.75. */
  lens?: { exposure: number; key: number; share: number; most: number };
  /** An eye that gets used to dark and bright, while the camera is in the zone. It begins at the zone's border and is all there 60 m inside, and it
   *  never goes in a step. Not together with `lens`, which is another original's rule for the same thing. None on phones and in Low, so far. In
   *  `zone.tryLook`, `false` leaves out the one that the zone has. */
  eye?: EyeOptions | false;
  /** How strong a wide, soft glow round bright things is, on top of `zone.glow`. */
  wideGlow?: number;
  /** How far the eye is open for who looks in from another zone: this share of the zone's light, up to 1. For a zone whose room
   *  closes its lens when one looks at it from outside. It goes over on the road, as the sky does. Left out, all of it. */
  outside?: number;
  /** How dark the thin lines are where things meet: a post on the ground, a book on a shelf, a stair and the next. 1 is plain, 2 the most. Left
   *  out there are none. Phones have none either. */
  contact?: number;
  /** By which power of the distance the light of the zone's lamps gets weaker, 1 to 2: the last number of three.js's `PointLight`, for a room that
   *  gives another one than 2 there. It counts for every lamp of the zone, in all its spaces. Left out, 2. */
  lampFade?: number;
  /** How strong the shafts are that the sun throws between trees and over edges: what is far brighter than white is drawn out over the picture,
   *  away from the sun. 1 is plain. Needs the sun of `zone.sun`; there are none in the zone's halls, and none on phones in Low. */
  shafts?: number;
  /** Sunbeams in the air, by the zone's live shadows, so only with `sunShadows`. `shafts` draws out what is bright on the screen; these are there with
   *  the sun at one's side too, and under a roof of leaves with a few gaps. None in halls, on phones and in Low. In `zone.tryLook`, `false` leaves out
   *  those that the zone has. */
  beams?: BeamOptions | false;
  /** How much the zone has of the world's air. Left out, none: it looks as it did before there was one. */
  air?: AirOptions;
  /** Below the horizon one sees what the zone's own sky shader paints there, such as a sea of cloud. Left out, the world's sky is there too,
   *  as it is above the horizon for everybody: a zone's own sky only tints that. */
  below?: boolean;
  /** For a zone that is lit for the evening: so much of its light the sky has over it, .05 to 1, with the same clouds and a little violet. It
   *  comes on slowly, from a whole zone's width before the border on. */
  evening?: number;
  /** So small a computer's picture may get here, as a part of the screen's width and height, .5 to .7. Only for a zone where the usual
   *  smallest, .7, isn't enough for a smooth picture: it goes no further than about 93 pictures a second need, and back up as soon as
   *  there is room. Writing on the page stays as sharp as it is. Signs in the world get coarser, and thin lines flicker more. */
  least?: number;
}

/** How the menu shows a zone. */
export interface MenuOptions { /** Its card says that this is an early version. */ early?: boolean; /** `false`: no card. The zone stays in the world and on the map. */ card?: boolean;
  /** For a zone that is too much for phones: `none` of them may choose it, or `most`, all but those where the page ended before and so begins with
   *  the least memory. No browser says how much a phone has. On the others its card stays and says that it needs a computer. */
  phones?: 'all' | 'most' | 'none' }
/** What the engine calls the sizes of memory of the phones that a zone names, `share.rs` in crates/client. The smallest, `tiny`, is in neither. */
const PHONES = { most: 'iphone phone', none: 'none' } as const;

/** Who lives in a zone. */
export interface HeroOptions { /** What the menu calls them. Left out, their name with a capital letter. */ called?: string }

const SHADES = { undimmed: 1, sky: 2 } as const;

/** What a zone says of itself. `zone.traits` is one. */
/** `shade`: how much light each model and field loses in shade, `name.shade`. `hides`: copies that say up to where their shader hides them. */
export type Needed = 'shade' | 'hides';
const NEEDED: readonly Needed[] = ['shade', 'hides'];
/** Names of bodies that the page has itself: a file `name.wshero` of a zone's own would take the place of one that everybody has. */
export const TAKEN: readonly string[] = [...MOUNTS, 'moves', 'spirit'];

export class Traits {
  private readonly looks = new Map<string, string[]>();
  private lives: string | undefined;
  /** What people call the zone, as the menu shows it. */
  called = '';
  private readonly mounts: string[] = [];
  /** See `Zone.mount`. */
  mount(name: string, own: OwnMount): void {
    const lines = ownMount(name, own);
    if (TAKEN.includes(name)) throw new ZoneError(`zone.mount('${name}')`, 'the page has a file of this name that every zone uses', 'give yours another name');
    this.mounts.push(...lines);
  }
  /** See `Zone.hero`. */
  hero(name: string, options: HeroOptions = {}): void {
    const who = `zone.hero('${name}')`, called = options.called ?? name.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    if (this.lives) throw new ZoneError(who, 'the zone has a hero already', 'a zone has one');
    if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new ZoneError(who, 'it is the name of a file', 'use small letters, digits and dashes');
    if (name === 'spirit') throw new ZoneError(who, 'the spirit is on the roads and in every zone without a hero', 'leave the line out');
    if (TAKEN.includes(name)) throw new ZoneError(who, 'the page has a body of this name that every zone uses', 'give yours another name');
    if (!called.trim() || /[\0-\x1f\x7f\u2028\u2029]/.test(called)) throw new ZoneError(who, `it is called '${called}'`, 'give one line of text');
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
    if (!(seconds > 0 && seconds <= LONGEST)) throw new ZoneError('zone.music()', `it lasts ${seconds} s`, `give the seconds of its loop, ${LONGEST} at most`);
    this.once('zone.music()', 'music', String(seconds));
  }
  /** See `Zone.menu`. */
  menu({ early = false, card = true, phones }: MenuOptions): void {
    if (early && !card) throw new ZoneError('zone.menu()', 'it is early and has no card', 'only a card can say that a zone is early: leave one of the two out');
    if (phones !== undefined && !card) throw new ZoneError('zone.menu()', 'it says which phones carry it and has no card', 'only a card can say that: leave one of the two out');
    if (phones !== undefined && phones !== 'all' && !Object.hasOwn(PHONES, phones)) throw new ZoneError('zone.menu()', `phones is ${JSON.stringify(phones)}`, "it is 'all', 'most' or 'none'");
    if (!card || early) this.once('zone.menu()', 'menu', card ? 'early' : 'none');
    if (phones !== undefined && phones !== 'all') this.once('zone.menu()', 'phones', PHONES[phones]);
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
  /** See `Zone.keepsAfar`. */
  keepsAfar(): void { this.once('zone.keepsAfar()', 'afar', 'low'); }
  /** See `Zone.keepsGround`. */
  keepsGround(): void { this.once('zone.keepsGround()', 'ground', 'low'); }
  /** See `Zone.coarseOnPhones`. */
  coarseOnPhones(): void { this.once('zone.coarseOnPhones()', 'land', 'coarse'); }
  /** See `Zone.steepest`. */
  steepest(degrees: number): void {
    if (!(degrees >= 30 && degrees <= 70)) throw new ZoneError('zone.steepest()', `it is ${degrees}`, 'give 30 to 70 degrees; 50 holds where a zone says nothing');
    this.once('zone.steepest()', 'steepest', String(degrees));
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
    // A trial lies on top of the zone's own look, so there a "no" and a 0 count too. In its own they are as if nothing were said.
    const least = (n: number): number => isTrial ? 0 : n;
    const yes = (what: string, on: boolean | undefined): void => { if (on || (isTrial && on === false)) put(what, on ? 1 : 0); };
    if (o.shade !== undefined) {
      if (!(o.shade in SHADES)) throw new ZoneError(who, `shade is '${o.shade}'`, `choose one of ${Object.keys(SHADES).join(', ')}`);
      put('shade', SHADES[o.shade]);
    }
    if (o.back !== undefined) {
      if (o.shade !== undefined) throw new ZoneError(who, 'it says shade and back', 'both are about light in the shade, and `shade` alone would count under the open sky: say one of them');
      if (o.back === 1) throw new ZoneError(who, 'back is 1', "say shade: 'undimmed' if nothing may dim the light");
      put('back', within('back', o.back, 0, 1));
    }
    yes('shadows', o.sunShadows);
    if (o.crowns !== undefined) put('crowns', within('crowns', o.crowns, least(.001), .999));
    if (o.frame) put('frame', within('frame.dark', o.frame.dark, 0, 1), within('frame.from', o.frame.from, 0, 1));
    yes('even', o.evenGlow);
    if (o.tall !== undefined) {
      if (o.tall && !o.sunShadows) throw new ZoneError(who, 'tall is said without sunShadows', 'it is about the live shadows: say both, or neither');
      yes('tall', o.tall);
    }
    if (o.shadowsFrom !== undefined) {
      if (!o.sunShadows) throw new ZoneError(who, 'shadowsFrom is said without sunShadows', 'it is about the live shadows: say both, or neither');
      put('shadows_from', within('shadowsFrom', o.shadowsFrom, 100, 800));
    }
    if (o.glowFrom !== undefined) put('glow_from', within('glowFrom', o.glowFrom, least(.001), 100));
    if (o.lens) put('lens', within('lens.exposure', o.lens.exposure, .001, 100), within('lens.key', o.lens.key, .001, 10), within('lens.share', o.lens.share, .001, 1), within('lens.most', o.lens.most, .001, 3.75));
    if (o.eye) {
      const sides = (what: string, { bright, dark }: { bright: EyeSide; dark: EyeSide }): number[] => {
        if (dark.at > bright.at || (bright.top && (dark.top ?? Infinity) > bright.top)) throw new ZoneError(who, `${what}.dark begins above ${what}.bright`, 'then it would open and close at once: give dark the lower numbers, or the same');
        return [within(`${what}.bright.at`, bright.at, .001, 99), within(`${what}.bright.top`, bright.top ?? 0, 0, 99), within(`${what}.bright.to`, bright.to, .125, 1),
          within(`${what}.dark.at`, dark.at, .001, 99), within(`${what}.dark.top`, dark.top ?? 0, 0, 99), within(`${what}.dark.to`, dark.to, 1, 8)];
      };
      if (o.lens) throw new ZoneError(who, 'it says eye and lens', 'both say how the picture follows the light: say one of them');
      put('eye', ...sides('eye', o.eye), within('eye.opens', o.eye.opens ?? 1.5, .05, 20), within('eye.closes', o.eye.closes ?? 1.5, .05, 20));
      if (o.eye.halls) put('eye_halls', ...sides('eye.halls', o.eye.halls));
    } else if (o.eye === false && isTrial) put('eye', 0);
    if (o.wideGlow !== undefined) put('wide', within('wideGlow', o.wideGlow, 0, 10));
    if (o.outside !== undefined) put('outside', within('outside', o.outside, .01, 1));
    if (o.lampFade !== undefined) put('lamp_fade', within('lampFade', o.lampFade, 1, 2));
    if (o.contact !== undefined) put('contact', within('contact', o.contact, 0, 2));
    if (o.shafts !== undefined) put('shafts', within('shafts', o.shafts, 0, 4));
    if (o.beams) {
      const { strength, colour = [1, .9, .75], reach = 44, high: [from, to] } = o.beams;
      if (!o.sunShadows && !isTrial) throw new ZoneError(who, 'beams is said without sunShadows', 'the live shadows say where the beams are: say both, or neither');
      if (!(from < to)) throw new ZoneError(who, `beams.high goes from ${from} to ${to}`, 'give the lower height first');
      put('beams', within('beams.strength', strength, 0, 8), ...colour.map((v) => within('beams.colour', v, 0, 1)), within('beams.reach', reach, 8, 80), from, to);
    } else if (o.beams === false && isTrial) put('beams', 0);
    if (o.air) {
      const { far = 0, light = 0, mist = 0, clouds = 0 } = o.air;
      if (clouds > 0 && !(light > 0)) throw new ZoneError(who, 'air has clouds without light', 'the shade of clouds is a part of the light: give both');
      put('air', within('air.far', far, 0, 1), within('air.light', light, 0, 1), within('air.mist', mist, 0, 1), within('air.clouds', clouds, 0, 1));
    }
    if (o.below) put('below', 1);
    if (o.evening !== undefined) put('evening', within('evening', o.evening, .05, 1));
    if (o.least !== undefined) put('least', within('least', o.least, .5, .7));
    this.looks.set(before, lines);
  }
  /** What each field says of itself, in the order of the zone's file: a field is known there by its seed, which is the zone's and its place. */
  private fields(seed: number, all: readonly { name: string; options: FieldOptions }[]): string[] {
    return all.flatMap(({ name, options: { whole, onPhones, shapes, inShade, reach } }, i) => {
      const who = `field '${name}'`, words: string[] = [];
      if (whole !== undefined) {
        if (!(whole > 0 && whole <= reach)) throw new ZoneError(who, `it stands whole up to ${whole} m`, `give metres above 0 and up to its reach, ${reach}`);
        words.push(`whole ${whole}`);
      }
      if (shapes !== undefined) {
        if (!(Number.isInteger(shapes) && shapes > 0)) throw new ZoneError(who, `shapes is ${shapes}`, 'give a whole number from 1 on');
        words.push(`shapes ${shapes}`);
      }
      if (onPhones) {
        const { reach: far, whole: full, shapes: finest } = onPhones, most = far ?? reach;
        if (!(most >= 0 && most <= reach)) throw new ZoneError(who, `it reaches ${far} m on phones`, `give 0 for not at all, or metres up to its reach, ${reach}`);
        if (full !== undefined && !(full > 0 && full <= most)) throw new ZoneError(who, `it stands whole up to ${full} m on phones`, most ? `give metres above 0 and up to its reach there, ${most}` : 'leave it out: with a reach of 0 nothing stands there');
        if (far !== undefined) words.push(`phone_reach ${far}`);
        if (full !== undefined) words.push(`phone_whole ${full}`);
        if (finest !== undefined) {
          if (!(Number.isInteger(finest) && finest > 0)) throw new ZoneError(who, `shapes is ${finest} on phones`, 'give a whole number from 1 on');
          words.push(`phone_shapes ${finest}`);
        }
      }
      if (inShade) {
        const [r, g, b, a] = [...inShade.sunny, inShade.turned].map((v) => { if (!(v >= 0 && v <= 1)) throw new ZoneError(who, `inShade has ${v}`, 'give shares from 0 to 1'); return Math.round(v * 255); }) as [number, number, number, number];
        words.push(`dark ${((a << 24 | b << 16 | g << 8 | r) >>> 0).toString(16).padStart(8, '0')}`);
      }
      return words.length ? [`field ${(seed + i) >>> 0} ${name.trim().replace(/\s+/g, '-') || 'field'} ${words.join(' ')}`] : [];
    });
  }
  /** The text of `name.traits`. A zone with nothing to say has one too: without it nobody would know whether it was ever written. */
  text(seed = 0, fields: readonly { name: string; options: FieldOptions }[] = []): string { return ['traits 1', ...(this.called ? [`called ${this.called}`] : []), ...(this.lives ? [this.lives] : []), ...this.mounts, ...this.said.values(), ...(this.under.size ? [`underfoot ${[...this.under].sort().join(' ')}`] : []), ...[...this.looks.values()].flat(), ...(this.must.size ? [`must ${[...this.must].sort().join(' ')}`] : []), ...this.fields(seed, fields), ''].join('\n'); }
}
