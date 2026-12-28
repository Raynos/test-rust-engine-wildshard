// Do a page, its engine, `world.traits` and the people's server belong together? The number of a hero in a message is the place in the list at the head
// of `world.traits`. So page and server have to come from the same source and have the same list, or nobody is let in, or one looks like somebody else.
//
//   node tools/pages/together.ts <laid out release> <the server's folder> <the server's data>
//
// The first is what `prepare.ts` made, with `site` and `data`. The second has `server` and `commit`, from `put-up.sh --build`; the third is what
// `put-up.sh --send` is given, or `data` in the folder that it made.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { lying } from './names.ts';

/** What the traits say: who there is, in their order, and what each zone has. */
export function read(traits: string) {
  const [head = '', ...zones] = traits.split(/^zone /m), of = (text: string, what: string) => text.split('\n').map((l) => l.split(' ')).filter((w) => w[0] === what).map((w) => w[1] ?? '');
  const own = (what: string) => new Map(zones.map((z) => [z.split('\n')[0]!.trim(), [...new Set(of(z.slice(z.indexOf('\n') + 1), what))]]));
  return { heroes: of(head, 'hero'), mounts: of(head, 'mount'), home: of(head, 'home')[0] ?? '', zones: own('hero'), rides: own('mount') };
}

/** What is wrong with the traits of a world. `zones`: the names of all it has, `files`: which heroes' files go out. */
export function lacksTraits(traits: string, zones: string[], files: string[]): string[] {
  const { heroes, mounts, home, zones: said, rides } = read(traits), wrong: string[] = [], anew = 'write it with `wshard traits` and then `tables`';
  if (!traits.startsWith('world 1\n')) wrong.push(`it doesn't begin with "world 1": lay tools/world/world.head beside the world file and run \`tables\``);
  if (heroes[0] !== 'spirit') wrong.push(`its list of heroes begins with ${heroes[0] ?? 'nobody'} and not with the spirit`);
  if (new Set(heroes).size !== heroes.length) wrong.push('it lists somebody twice');
  if (!zones.includes(home)) wrong.push(`its home is "${home}", and there is no such zone`);
  for (const zone of zones) if (!said.has(zone)) wrong.push(`it says nothing of ${zone}: ${anew}`);
  for (const [zone, own] of said) for (const hero of own) if (!heroes.includes(hero)) wrong.push(`${hero} lives in ${zone} and has no number in its list: ${anew}`);
  for (const [zone, own] of rides) for (const mount of own) if (!mounts.includes(mount)) wrong.push(`${mount} is a mount of ${zone} and has no number in its list: ${anew}`);
  for (const name of [...heroes, ...mounts]) if (!files.includes(name)) wrong.push(`${name}.wshero is missing`);
  return wrong;
}

/** What a page, its data and a server lack to be one release. */
export function apart(out: string, people: string, data: string): string[] {
  const wrong: string[] = [], text = (path: string) => (existsSync(path) ? readFileSync(path, 'utf8') : null);
  const page = text(join(out, 'site/page.html')) ?? text(join(out, 'site/index.html')) ?? '', built = /<meta name="engine" content="([^"]*)">/.exec(page)?.[1] ?? '';
  const commit = (text(join(people, 'commit')) ?? '').trim();
  if (!built) wrong.push('the page names no engine');
  else if (built.endsWith('+')) wrong.push(`the page's engine is ${built}: its source was changed after that commit`);
  else if (!commit) wrong.push(`${people} has no commit`);
  else if (!commit.startsWith(built)) wrong.push(`the page's engine is of ${built} and the server of ${commit.slice(0, 8)}: it would turn the page away`);
  if (!existsSync(join(people, 'server'))) wrong.push(`${people} has no server`);
  for (const [name, why] of [['world.traits', 'the list of heroes'], ['world.winds', 'which mount is whose'], ['world.wsworld', 'the world']] as const) {
    const here = lying(join(out, 'data'), name), there = join(data, name);
    if (!existsSync(there)) wrong.push(`the server's data has no ${name}, ${why}`);
    // The world file is packed online, so only that it is there can be said of it.
    else if (!existsSync(here)) wrong.push(`the page's data has no ${name}, ${why}`);
    else if (!name.endsWith('.wsworld') && !readFileSync(here).equals(readFileSync(there))) wrong.push(`${name} isn't the same for the page and for the server`);
  }
  return wrong;
}

if (process.argv[1] && import.meta.filename === process.argv[1]) {
  const [out, people, data] = process.argv.slice(2);
  if (!out || !people || !data) throw new Error('Usage: together.ts <laid out release> <the server\'s folder> <the server\'s data>');
  const wrong = apart(out, people, data);
  if (wrong.length) { console.error(`These don't belong together:\n${wrong.map((w) => `  ${w}`).join('\n')}`); process.exit(1); }
  console.log(`page, engine, world.traits and server belong together: ${read(readFileSync(join(data, 'world.traits'), 'utf8')).heroes.length} heroes, engine ${readFileSync(join(people, 'commit'), 'utf8').slice(0, 8)}`);
}
