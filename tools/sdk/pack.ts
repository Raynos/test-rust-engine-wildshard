// Packs the SDK for somebody whose zone lies in a repository of its own, with nothing of this one:
//
//   node tools/sdk/pack.ts <folder>
//
// It leaves `engine2-sdk-<version>.tgz` there. In the other repository: `npm install <that file> three`, then
// `npx wshard new mill`, `npx wshard build mill`, `npx wshard check mill`.
//
// Node runs TypeScript, but not inside `node_modules`, so what is packed is JavaScript with its types. The folders stay as they
// are here, for the SDK reads the engine's own shaders, `crates/gpu/src/wgsl`, by their place. Nothing is published.
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = join(import.meta.dirname, '../..'), to = resolve(process.argv[2] ?? '.'), work = mkdtempSync(join(tmpdir(), 'sdk-')), own = join(work, 'package');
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
  for (const path of ['packages/sdk/template', 'packages/sdk/README.md', 'packages/shader/prelude', 'crates/gpu/src/wgsl', 'tools/shaders/soft-chrome.sh']) cpSync(join(root, path), join(own, path), { recursive: true });
  const both = (path: string): object => ({ types: path.replace(/\.ts$/, '.d.ts'), default: js(path) });
  const exported = (from: Record<string, string>, folder: string, before: string): [string, unknown][] => Object.entries(from).map(([name, path]) => [before + name.slice(1), path.endsWith('.ts') ? both(`./${folder}/${path.slice(2)}`) : `./${folder}/${path.slice(2)}`]);
  writeFileSync(join(own, 'package.json'), JSON.stringify({
    name: sdk.name, version: sdk.version, type: 'module', description: sdk.description, engines: sdk.engines, bin: { wshard: `./packages/sdk/${js(sdk.bin.wshard).slice(2)}` },
    exports: Object.fromEntries([...exported(sdk.exports, 'packages/sdk', '.'), ...exported(shader.exports, 'packages/shader', './shader')]),
    dependencies: sdk.dependencies,
  }, null, 2));
  mkdirSync(to, { recursive: true });
  console.log(join(to, run('npm', ['pack', '--silent', '--pack-destination', to], own)));
} finally { rmSync(work, { recursive: true, force: true }); }
