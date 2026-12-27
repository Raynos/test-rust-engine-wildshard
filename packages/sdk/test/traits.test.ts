import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Zone } from '../src/author.ts';

const zone = (): Zone => new Zone('meadow', 1, 'full');

test('a zone that says nothing of itself says that', () => {
  assert.equal(zone().traits.text(), 'traits 1\n');
});

test('a look becomes lines of text, and what is only a trial says so', () => {
  const z = zone();
  z.look({ shade: 'sky', sunShadows: true, crowns: .8, evenGlow: true, wideGlow: 1.4 });
  z.tryLook({ frame: { dark: .118, from: .3 } });
  assert.deepEqual(z.traits.text().trimEnd().split('\n'), ['traits 1', 'shade 2', 'shadows 1', 'crowns 0.8', 'even 1', 'wide 1.4', 'trial frame 0.118 0.3']);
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
  assert.throws(() => z.music(0)); assert.throws(() => zone().inside(' '));
});

test('numbers that mean nothing stop the build', () => {
  assert.throws(() => zone().look({ crowns: 1 }), /crowns is 1/);
  assert.throws(() => zone().look({ back: 1 }), /undimmed/);
  assert.throws(() => zone().look({ frame: { dark: NaN, from: 0 } }), /frame.dark is NaN/);
  assert.throws(() => zone().look({ shade: 'none' as 'sky' }), /choose one of undimmed, sky/);
  const z = zone(); z.look({ back: .5 });
  assert.throws(() => z.look({ evenGlow: true }), /said twice/);
});
