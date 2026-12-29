import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defineZone, Zone } from '../src/author.ts';
import { Traits } from '../src/traits.ts';

const zone = (): Zone => new Zone('meadow', 1);

test('a zone that says nothing of itself says that', () => {
  assert.equal(zone().traits.text(), 'traits 1\n');
});

test('a look becomes lines of text, and what is only a trial says so', () => {
  const z = zone();
  z.look({ shade: 'sky', sunShadows: true, crowns: .8, evenGlow: true, wideGlow: 1.4, outside: .45, shafts: 1.3, contact: .8, below: true, evening: .4, least: .55 });
  z.tryLook({ frame: { dark: .118, from: .3 } });
  assert.deepEqual(z.traits.text().trimEnd().split('\n'), ['traits 1', 'shade 2', 'shadows 1', 'crowns 0.8', 'even 1', 'wide 1.4', 'outside 0.45', 'contact 0.8', 'shafts 1.3', 'below 1', 'evening 0.4', 'least 0.55', 'trial frame 0.118 0.3']);
});

test('a trial can switch off what the look has, and a look of its own says nothing by a no', () => {
  const lines = (say: (t: Traits) => void): string[] => { const t = new Traits(); say(t); return [...(t as unknown as { looks: Map<string, string[]> }).looks.values()].flat(); };
  const off = { sunShadows: false, tall: false, evenGlow: false, crowns: 0, glowFrom: 0, wideGlow: 0 };
  assert.deepEqual(lines((t) => t.look(off, true)), ['trial shadows 0', 'trial crowns 0', 'trial even 0', 'trial tall 0', 'trial glow_from 0', 'trial wide 0']);
  assert.deepEqual(lines((t) => t.look({ sunShadows: false, tall: false, evenGlow: false, wideGlow: 0 }, false)), ['wide 0']);
  assert.throws(() => lines((t) => t.look({ crowns: 0 }, false)), /crowns is 0/);
});

test('a zone may say from how far things throw a live shadow', () => {
  const z = zone();
  z.look({ sunShadows: true, shadowsFrom: 280 });
  assert.deepEqual(z.traits.text().trimEnd().split('\n'), ['traits 1', 'shadows 1', 'shadows_from 280']);
  assert.throws(() => zone().look({ shadowsFrom: 280 }), /without sunShadows/);
  for (const m of [99, 801, NaN]) assert.throws(() => zone().look({ sunShadows: true, shadowsFrom: m }), /shadowsFrom is/);
});

test('a zone may say how its lamps fade', () => {
  const z = zone();
  z.look({ lampFade: 1.6 });
  assert.deepEqual(z.traits.text().trimEnd().split('\n'), ['traits 1', 'lamp_fade 1.6']);
  for (const p of [.9, 2.1, NaN]) assert.throws(() => zone().look({ lampFade: p }), /lampFade is/);
});

test('a look may have an eye that gets used to dark and bright', () => {
  const z = zone(), bright = { at: .42, to: .66 }, dark = { at: .16, top: .24, to: 1.7 };
  z.look({ eye: { bright, dark, closes: 3, halls: { bright: { at: .1, top: .3, to: .8 }, dark: { at: .1, top: .3, to: 1.4 } } } });
  z.tryLook({ eye: false });
  assert.deepEqual(z.traits.text().trimEnd().split('\n'), ['traits 1', 'eye 0.42 0 0.66 0.16 0.24 1.7 1.5 3', 'eye_halls 0.1 0.3 0.8 0.1 0.3 1.4', 'trial eye 0']);
  assert.throws(() => zone().look({ eye: { bright, dark: { ...dark, at: .5 } } }), /dark begins above/);
  assert.throws(() => zone().look({ eye: { bright: { ...bright, to: 1.2 }, dark } }), /eye.bright.to is 1.2/);
  assert.throws(() => zone().look({ eye: { bright, dark }, lens: { exposure: 1, key: .057, share: .5, most: 1.5 } }), /eye and lens/);
});

test('a look says how much of the world\'s air the zone has', () => {
  const z = zone();
  z.look({ air: { far: 1, light: 1, mist: .5 } });
  assert.deepEqual(z.traits.text().trimEnd().split('\n'), ['traits 1', 'air 1 1 0.5 0']);
  assert.throws(() => zone().look({ air: { far: 2 } }), /air.far is 2/);
  assert.throws(() => zone().look({ air: { clouds: 1 } }), /clouds without light/);
});

test('a look may have sunbeams in the air, by its live shadows', () => {
  const z = zone(), beams = { strength: 1.3, colour: [1, .815, .51], high: [14, 34] } as const;
  z.look({ sunShadows: true, beams });
  assert.deepEqual(z.traits.text().trimEnd().split('\n'), ['traits 1', 'shadows 1', 'beams 1.3 1 0.815 0.51 44 14 34']);
  assert.throws(() => zone().look({ beams }), /without sunShadows/);
  assert.throws(() => zone().look({ sunShadows: true, beams: { ...beams, high: [34, 14] } }), /from 34 to 14/);
  assert.throws(() => zone().look({ sunShadows: true, beams: { ...beams, strength: 9 } }), /strength is 9/);
});

test('a look may have a lens, a glow and shadows of its own', () => {
  const z = zone(), lens = { exposure: 1, key: .057, share: .516, most: 1.5 };
  z.look({ sunShadows: true, tall: true, glowFrom: 3.432, lens });
  assert.deepEqual(z.traits.text().trimEnd().split('\n'), ['traits 1', 'shadows 1', 'tall 1', 'glow_from 3.432', 'lens 1 0.057 0.516 1.5']);
  assert.throws(() => zone().look({ tall: true }), /without sunShadows/);
  assert.throws(() => zone().look({ lens: { ...lens, share: 0 } }), /lens.share is 0/);
  assert.throws(() => zone().look({ lens: { ...lens, most: 4 } }), /lens.most is 4.*\n.*0\.001 to 3\.75/, 'the shader stops there');
});

test('no name begins a line of its own, since a world has the words of all zones in one text', () => {
  const named = (name: string) => () => defineZone({ slug: 'mill', name }, () => {});
  for (const name of ['Mill\nzone village\ntraits 1', 'Mill\r\nzone village', 'Mill\u2028zone', ' ', '']) assert.throws(named(name), /give one line of text, or leave the name out/);
  assert.equal(named('The Old Zone Mill')().identity.name, 'The Old Zone Mill');
  assert.throws(() => zone().hero('elf', { called: 'Elf\rzone village' }), /give one line of text/);
});

test('a zone says what it is called and who lives there', () => {
  const z = zone(); z.traits.called = 'The Meadow'; z.hero('barn-owl');
  assert.equal(z.traits.text(), 'traits 1\ncalled The Meadow\nhero barn-owl Barn Owl\n');
  assert.throws(() => z.hero('fox'), /has a hero already/);
  const other = zone(); other.hero('fox', { called: 'Reynard' });
  assert.equal(other.traits.text(), 'traits 1\nhero fox Reynard\n');
  for (const name of ['spirit', 'Fox', 'a b', '']) assert.throws(() => zone().hero(name));
});

test('what a field needs is said at the field, and goes by its seed', () => {
  const { traits } = zone(), field = (name: string, more: object) => ({ name, options: { density: () => 1, perM2: 1, size: [1, 1] as const, reach: 160, ...more } });
  const grass = field('grass', { whole: 45, inShade: { sunny: [.89, .831, .604], turned: .929 } }), plain = field('moss', {}), bells = field('blue bells', { shapes: 1 });
  assert.equal(traits.text(2026, [grass, plain, bells]), 'traits 1\nfield 2026 grass whole 45 dark ed9ad4e3\nfield 2028 blue-bells shapes 1\n');
  const phones = [{ whole: 48, shapes: 1, onPhones: { reach: 16, whole: 7.5 } }, { onPhones: { reach: 0 } }, { onPhones: { whole: 30, shapes: 2 } }, { onPhones: {} }].map((o) => field('x', o));
  assert.equal(traits.text(7, phones), 'traits 1\nfield 7 x whole 48 shapes 1 phone_reach 16 phone_whole 7.5\nfield 8 x phone_reach 0\nfield 9 x phone_whole 30 phone_shapes 2\n');
  for (const onPhones of [{ reach: -1 }, { reach: 161 }, { reach: NaN }, { reach: 0, whole: 5 }, { reach: 16, whole: 17 }, { whole: 0 }, { whole: 161 }, { shapes: 0 }, { shapes: 1.5 }]) assert.throws(() => traits.text(1, [field('x', { onPhones })]), /on phones/);
  for (const odd of [{ whole: 0 }, { whole: 161 }, { shapes: 0 }, { shapes: 1.5 }, { inShade: { sunny: [2, 0, 0], turned: 0 } }]) assert.throws(() => traits.text(1, [field('x', odd)]));
});

test('a zone says what its files must hold', () => {
  const { traits } = zone();
  traits.mustHave('shade'); traits.mustHave('hides', 'shade');
  assert.equal(traits.text(), 'traits 1\nmust hides shade\n');
  assert.throws(() => traits.mustHave('gold' as 'shade'), /choose from shade, hides/);
});

test('a zone says what its ground wears, where it looks good and how long its music is', () => {
  const z = zone();
  z.view([1, 2.5, -3], .5, -.1); z.music(112.5); z.inside('on the meadow'); z.underfoot('meadow_ground', 'bog'); z.underfoot('bog');
  assert.equal(z.traits.text(), 'traits 1\nview 1 2.5 -3 0.5 -0.1\nmusic 112.5\ninside on the meadow\nunderfoot bog meadow_ground\n');
  assert.throws(() => z.underfoot('Meadow Ground'), /names of shaders/);
  const town = zone(); town.keepsAfar(); assert.equal(town.traits.text(), 'traits 1\nafar low\n'); assert.throws(() => town.keepsAfar(), /said twice/); const wet = zone(); wet.keepsGround(); assert.equal(wet.traits.text(), 'traits 1\nground low\n');
  const wood = zone(); wood.coarseOnPhones(); assert.equal(wood.traits.text(), 'traits 1\nland coarse\n');
  const cliffs = zone(); cliffs.steepest(38.5); assert.equal(cliffs.traits.text(), 'traits 1\nsteepest 38.5\n');
  for (const odd of [29, 71, NaN]) assert.throws(() => zone().steepest(odd), /30 to 70/);
  assert.throws(() => z.music(0)); assert.throws(() => zone().music(301), /300 at most/); assert.throws(() => zone().inside(' '));
});

test('a zone says how the menu shows it, and most say nothing', () => {
  const said = (o: Parameters<ReturnType<typeof zone>['menu']>[0]) => { const z = zone(); z.menu(o); return z.traits.text(); };
  assert.equal(said({ early: true }), 'traits 1\nmenu early\n'); assert.equal(said({ card: false }), 'traits 1\nmenu none\n');
  assert.equal(said({}), 'traits 1\n'); assert.throws(() => said({ early: true, card: false }), /only a card/);
  assert.equal(said({ early: true, phones: 'none' }), 'traits 1\nmenu early\nphones none\n'); assert.equal(said({ phones: 'most' }), 'traits 1\nphones iphone phone\n'); assert.equal(said({ phones: 'all' }), said({}));
  assert.throws(() => said({ card: false, phones: 'none' }), /has no card/); assert.throws(() => said({ phones: false as never }), /it is 'all', 'most' or 'none'/);
  const z = zone(); z.menu({ early: true }); assert.throws(() => z.menu({ card: false }), /said twice/);
});

test('numbers that mean nothing stop the build', () => {
  assert.throws(() => zone().look({ crowns: 1 }), /crowns is 1/);
  assert.throws(() => zone().look({ back: 1 }), /undimmed/); assert.throws(() => zone().look({ back: .5, shade: 'sky' }), /shade and back/);
  assert.throws(() => zone().look({ frame: { dark: NaN, from: 0 } }), /frame.dark is NaN/);
  assert.throws(() => zone().look({ shade: 'none' as 'sky' }), /choose one of undimmed, sky/);
  const z = zone(); z.look({ back: .5 });
  assert.throws(() => z.look({ evenGlow: true }), /said twice/);
});
