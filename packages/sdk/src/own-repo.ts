// Zones that lie in a repository of their own: how one begins there, and what its author's types say.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HOME, isPacked } from './kit.ts';
import { unfitSlug } from './limits.ts';
import { repoRoot } from './run.ts';

/** Whether this is the engine's own repository, where zones lie side by side in `zones/`. */
export const isOurs = (root: string): boolean => existsSync(join(root, 'zones')) && existsSync(join(root, 'packages', 'sdk'));
const slashes = (path: string): string => path.replaceAll('\\', '/');

/** The packed SDK that was installed here, as a path. A name with a version would ask the public registry for it, where it isn't, and where somebody else could put something of that name. */
export function packedSdk(from: string): string {
  const root = repoRoot(from);
  for (let at = resolve(from); ; at = dirname(at)) {
    const list = join(at, 'package.json');
    if (existsSync(list)) {
      const { dependencies = {}, devDependencies = {} } = JSON.parse(readFileSync(list, 'utf8')) as Record<'dependencies' | 'devDependencies', Record<string, string> | undefined>, said = dependencies['@engine2/sdk'] ?? devDependencies['@engine2/sdk'];
      if (said?.startsWith('file:')) {
        const file = resolve(at, said.slice(5)), inside = !relative(root, file).startsWith('..');
        if (existsSync(file) && inside) return file;
        throw new Error(`The SDK was installed from ${file}, ${existsSync(file) ? 'outside of your repository, where nobody else finds it' : 'and it is gone from there'}.\n  Fix: put the .tgz into ${at} and run \`npm install ./<its name>.tgz\` there`);
      }
    }
    if (at === root || dirname(at) === at) break;
  }
  throw new Error(`No package.json here says where the SDK comes from.\n  Fix: put its .tgz into ${root}, run \`npm install ./<its name>.tgz\` there, and then this again`);
}

/** `wshard new`. In the engine's repository it goes to the others. Anywhere else a zone is a folder of its own, right here. */
export function createZone(slug: string): number {
  if (!/^[a-z][a-z0-9-]*$/.test(slug)) throw new Error(`'${slug}' can't name a zone.\n  Fix: use small letters, digits and dashes`);
  const unfit = unfitSlug(basename(slug)); if (unfit) throw new Error(unfit);
  const root = repoRoot(process.cwd()), ours = isOurs(root), folder = ours ? join(root, 'zones', slug) : resolve(slug), template = fileURLToPath(new URL('../template/', import.meta.url));
  if (existsSync(folder)) throw new Error(`${folder} is already there.\n  Fix: choose another slug`);
  const sdk = ours ? 'workspace:*' : `file:${slashes(relative(folder, packedSdk(process.cwd())))}`;
  mkdirSync(folder, { recursive: true });
  for (const own of ['people', 'heroes']) mkdirSync(join(folder, own));
  for (const name of ['zone.ts', 'tsconfig.json', 'people/index.ts', 'people/bodies.ts', 'heroes/walker.ts', ...(ours ? [] : ['credits.txt'])]) writeFileSync(join(folder, name.replace('heroes/', `heroes/${basename(folder)}-`)), readFileSync(join(template, `${name}.txt`), 'utf8').replaceAll('SLUG', basename(folder)));
  const list = JSON.parse(readFileSync(join(template, 'package.json.txt'), 'utf8').replaceAll('SLUG', basename(folder)).replace('workspace:*', sdk)) as Record<string, unknown>;
  // The packed SDK brings the one three.js that fits it, the types and the compiler. A second three.js here would only be in its way.
  if (!ours) { list.name = basename(folder); list.dependencies = { '@engine2/sdk': sdk }; delete list.devDependencies; }
  writeFileSync(join(folder, 'package.json'), `${JSON.stringify(list, null, 2)}\n`);
  if (!ours) {
    const ignore = join(root, '.gitignore');
    if (!existsSync(ignore)) writeFileSync(ignore, 'node_modules/\nout/\n');
    else if (!/^\/?out\/?$/m.test(readFileSync(ignore, 'utf8'))) console.log("Add a line `out/` to your .gitignore: what is built goes there, and it is large");
  }
  console.log(`Made ${folder}\nNext: ${ours ? `pnpm install --filter ./zones/${slug} && pnpm --dir zones/${slug} build` : `npx wshard build ${slug}`}`);
  return 0;
}

/** What TypeScript finds in a zone, a line for each. Options that don't exist are found here and nowhere else. */
export function typeFaults(folder: string): string[] {
  if (!existsSync(join(folder, 'tsconfig.json'))) { console.log('Not checked: the types, since the zone has no tsconfig.json'); return []; }
  let tsc: string; try { tsc = join(dirname(createRequire(import.meta.url).resolve('typescript/package.json')), 'bin/tsc'); } catch { console.log('Not checked: the types, since TypeScript is not installed'); return []; }
  const run = spawnSync(process.execPath, [tsc, '-p', folder, '--noEmit', '--pretty', 'false'], { cwd: folder, encoding: 'utf8', maxBuffer: 1 << 26 });
  if (run.status === 0) { console.log('Types: fine'); return []; }
  // Lines that begin with a blank belong to the one before them.
  const found = (run.stdout || run.stderr || String(run.error?.message)).trimEnd().split(/\n(?=\S)/), few = found.slice(0, 20);
  return [...few, ...(found.length > few.length ? [`and ${found.length - few.length} more faults in the types`] : [])];
}

/** The SDK that a zone's code gets when it says '@engine2/sdk'. With another copy than this one its marks would go lost without a word. */
export function otherCopy(file: string): string | undefined {
  if (!isPacked) return undefined;
  let own: string; try { own = createRequire(file).resolve('@engine2/sdk'); } catch { return undefined; }
  return relative(resolve(HOME), own).startsWith('..') ? own : undefined;
}
