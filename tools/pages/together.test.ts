//   node --test tools/pages/together.test.ts
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { temporary } from '../flight/src/temp.ts';
import { TODAY, called } from './names.ts';
import { apart, lacksTraits } from './together.ts';

const GOOD = 'world 1\nhome town\nhero spirit\nhero smith\nzone town\ntraits 1\ncalled Town\nzone wood\ntraits 1\nhero smith Smith\n';
const as = (name: string, text: string) => called(name, createHash('sha256').update(text).digest('hex'));
const put = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };

test('the traits of a world name every zone and every hero', () => {
  const wrong = (text: string, zones = ['town', 'wood'], files = ['spirit', 'smith', 'horse']) => lacksTraits(text, zones, files).join('; ');
  assert.equal(wrong(GOOD), '');
  assert.match(wrong(GOOD, ['town', 'wood', 'sea']), /says nothing of sea/);
  assert.match(wrong(GOOD, undefined, ['spirit']), /smith\.wshero is missing/);
  assert.match(wrong(GOOD.replace('hero smith\n', '')), /smith lives in wood and has no number/);
  assert.match(wrong(GOOD.replace('hero spirit\nhero smith', 'hero smith\nhero spirit')), /begins with smith/);
  assert.match(wrong(GOOD.replace('hero smith\n', 'hero smith\nhero smith\n')), /twice/);
  assert.match(wrong(GOOD.replace('home town', 'home moon')), /home is "moon"/);
  // As `tables` of before joined it, without a head.
  assert.match(wrong(GOOD.slice(GOOD.indexOf('zone town'))), /world\.head/);
});

test('page, engine, traits and server go out together or not at all', () => {
  const work = temporary('together-'), [out, people, data] = ['out', 'people', 'data'].map((n) => join(work, n)) as [string, string, string], commit = '0123456789abcdef0123456789abcdef01234567';
  const lay = (engine = commit.slice(0, 8)) => {
    rmSync(work, { recursive: true, force: true });
    put(join(out, 'site/index.html'), `<meta name="engine" content="${engine}">`);
    put(join(people, 'server'), 'a server'); put(join(people, 'commit'), `${commit}\n`);
    const all = [['world.traits', GOOD], ['world.winds', 'zone town'], ['world.wsworld', 'w']] as const;
    for (const [name, text] of all) { put(join(out, 'data', as(name, text)), text); put(join(data, name), text); }
    put(join(out, 'data', TODAY), all.map(([name, text]) => as(name, text)).join('\n'));
  };
  const wrong = () => apart(out, people, data).join('; ');
  lay(); assert.equal(wrong(), '');
  lay('89abcdef'); assert.match(wrong(), /turn the page away/);
  lay('01234567+'); assert.match(wrong(), /changed after/);
  lay(); rmSync(join(data, 'world.traits')); assert.match(wrong(), /server's data has no world\.traits/);
  lay(); rmSync(join(out, 'data', as('world.traits', GOOD))); assert.match(wrong(), /page's data has no world/);
  lay(); put(join(data, 'world.traits'), GOOD.replace('hero smith\n', '')); assert.match(wrong(), /isn't the same/);
  lay(); put(join(data, 'world.winds'), 'zone wood'); assert.match(wrong(), /world\.winds isn't the same/);
  lay(); rmSync(join(people, 'server')); assert.match(wrong(), /has no server/);
});
