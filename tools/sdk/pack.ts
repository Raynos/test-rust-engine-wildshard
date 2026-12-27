// Packs the SDK for somebody whose zone lies in a repository of its own, with nothing of this one:
//
//   node tools/sdk/pack.ts <folder> [--ready <folder of programs>] [--page <built page>]
//
// It leaves `engine2-sdk-<version>.tgz` there. What to do with it in the other repository is in `docs/build-a-zone.md`, which goes along.
// The folder of programs has one folder for each system, called as Node calls it, such as `darwin-arm64/`, with `cook`, `hides` and `above` in it.
// Without them the kit makes packs, and cooks nothing. The page is what `web/build.sh` made: without it there is no `wshard look`.
// Build both with rustc's `--remap-path-prefix`, or packing refuses them: Rust writes the folders of its sources into what it builds.
//
// Node runs TypeScript, but not inside `node_modules`, so what is packed is JavaScript with its types. The folders stay as they
// are here, for the SDK reads the engine's own shaders, `crates/gpu/src/wgsl`, by their place. Nothing is published.
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { deadLinks, privateThings } from './clean.ts';
import { pageForAuthors } from './page.ts';

const { values: { ready, page: built }, positionals } = parseArgs({ allowPositionals: true, options: { ready: { type: 'string' }, page: { type: 'string' } } });
const root = join(import.meta.dirname, '../..'), to = resolve(positionals[0] ?? '.'), work = mkdtempSync(join(tmpdir(), 'sdk-')), own = join(work, 'package');
const run = (tool: string, args: string[], cwd: string): string => {
  const r = spawnSync(tool, args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${tool} ${args.join(' ')}\n${r.error?.message ?? ''}${r.stdout}${r.stderr}`);
  return r.stdout.trim();
};
const js = (path: string): string => path.replace(/\.ts$/, '.js');
try {
  const sdk = JSON.parse(readFileSync(join(root, 'packages/sdk/package.json'), 'utf8')), shader = JSON.parse(readFileSync(join(root, 'packages/shader/package.json'), 'utf8')), { compilerOptions } = JSON.parse(readFileSync(join(root, 'packages/sdk/tsconfig.json'), 'utf8'));
  // It has to lie here, or tsc doesn't find three and the types of node.
  const plan = join(root, 'packages/sdk', `tsconfig.pack-${process.pid}.json`);
  writeFileSync(plan, JSON.stringify({ compilerOptions: { ...compilerOptions, noEmit: false, declaration: true, rewriteRelativeImportExtensions: true, allowImportingTsExtensions: false, rootDir: root, outDir: own }, include: ['src', '../shader/src', '../../tools/shaders/check.ts'] }));
  try { run(join(root, 'packages/sdk/node_modules/.bin/tsc'), ['-p', plan], root); } finally { rmSync(plan); }
  for (const path of ['packages/sdk/template', 'packages/sdk/README.md', 'packages/shader/prelude', 'crates/gpu/src/wgsl']) cpSync(join(root, path), join(own, path), { recursive: true });
  // Pages for an author. They speak of files as they lie in the package, and of the programs as an author calls them.
  const page = (path: string, text = readFileSync(join(root, path), 'utf8')): void => { mkdirSync(dirname(join(own, path)), { recursive: true }); writeFileSync(join(own, path), text.replaceAll('@engine2/shader', '@engine2/sdk/shader').replaceAll('node packages/sdk/src/cli.ts', 'npx wshard').replace(/\]\((src\/[\w-]+)\.ts\)/g, ']($1.js)')); };
  for (const path of ['packages/sdk/README.md', 'packages/shader/README.md', 'docs/build-a-zone.md', 'docs/hero-format.md']) page(path);
  // Of the engine's own plan only what a zone has to do with: units, the pack and the shaders.
  const cut = (path: string, first: number, last: number): string => {
    const text = readFileSync(join(root, path), 'utf8'), from = text.indexOf(`\n## ${first}. `), until = text.indexOf(`\n## ${last + 1}. `);
    if (from < 0 || until < from) throw new Error(`${path} has no sections ${first} to ${last} any more: tools/sdk/pack.ts cuts them out for authors`);
    return text.slice(from, until);
  };
  page('docs/architecture.md', `# What a zone's file holds\n\n> Written by: Claude. Sections 3 to 5 of the engine's plan: units, the pack, and a zone's own shaders.\n${cut('docs/architecture.md', 3, 5)}\n`);
  page('docs/life-format.md', `# Who lives in a zone\n\n> Written by: Claude. Sections 2 and 3 of the engine's own page: people, animals, talks, and how they are shaded.\n\n\`people/index.ts\` in the zone's folder says who lives there, with all that \`@engine2/sdk/life\` has, and \`npx wshard life <zone>\` makes the file.\n${cut('docs/life-format.md', 2, 3)}\n`);
  writeFileSync(join(own, 'README.md'), `# ${sdk.name}\n\nZones for Wildshard Engine 2: ordinary three.js in TypeScript in, a part of the world out.\n\n- [Build a zone](docs/build-a-zone.md): one page, from nothing to a file to hand in\n- [All calls of a zone](packages/sdk/README.md)\n- [A zone's own shaders](packages/shader/README.md)\n- [Units, the pack, shaders in WGSL](docs/architecture.md)\n- [Who lives in a zone](docs/life-format.md)\n- [Heroes](docs/hero-format.md)\n`);
  if (ready) for (const system of readdirSync(ready).filter((s) => /^(darwin|linux|win32)-(arm64|x64)$/.test(s)).sort()) for (const name of ['cook', 'hides', 'above']) {
    const file = system.startsWith('win32') ? `${name}.exe` : name, one = join(own, 'ready', system, file);
    if (!existsSync(join(ready, system, file))) throw new Error(`${join(ready, system)} has no ${file}`);
    mkdirSync(dirname(one), { recursive: true }); cpSync(join(ready, system, file), one); chmodSync(one, 0o755);
  }
  if (built) { mkdirSync(join(own, 'page')); pageForAuthors(built, join(own, 'page'), readFileSync(join(root, 'web/credits.txt'), 'utf8')); }
  const both = (path: string): object => ({ types: path.replace(/\.ts$/, '.d.ts'), default: js(path) });
  const exported = (from: Record<string, string>, folder: string, before: string): [string, unknown][] => Object.entries(from).map(([name, path]) => [before + name.slice(1), path.endsWith('.ts') ? both(`./${folder}/${path.slice(2)}`) : `./${folder}/${path.slice(2)}`]);
  writeFileSync(join(own, 'package.json'), JSON.stringify({
    name: sdk.name, version: sdk.version, private: true, type: 'module', description: sdk.description, engines: sdk.engines, bin: { wshard: `./packages/sdk/${js(sdk.bin.wshard).slice(2)}` },
    exports: Object.fromEntries([...exported(sdk.exports, 'packages/sdk', '.'), ...exported(shader.exports, 'packages/shader', './shader')]),
    // One three.js for the zone and the SDK, or an object made by one is none for the other. The types and the compiler are for the zone's author:
    // an option that doesn't exist is only found by them.
    dependencies: { ...Object.fromEntries(Object.entries(sdk.dependencies).filter(([name]) => name !== 'three')), ...Object.fromEntries(['@types/node', '@types/three', 'typescript'].map((name) => [name, sdk.devDependencies[name]])) },
    peerDependencies: { three: sdk.dependencies.three },
  }, null, 2));
  const wrong = [...deadLinks(own), ...privateThings(own, { folders: [root, homedir()] })];
  if (wrong.length) throw new Error(`This may not go out:\n${wrong.map((w) => `  - ${w}`).join('\n')}`);
  mkdirSync(to, { recursive: true });
  console.log(join(to, run('npm', ['pack', '--silent', '--pack-destination', to], own)));
} finally { rmSync(work, { recursive: true, force: true }); }
