// Runs the same room scripts in plain Node: node --import ./node-hooks.mjs sky-reach.ts
// Does in Node what plug.ts does in Bun: finds files without extensions, turns TypeScript into JavaScript, stands in for Vite.
import { registerHooks, createRequire } from 'node:module';
import { existsSync, readFileSync, statSync, globSync } from 'node:fs';
import { dirname, join, resolve as abs } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
// esbuild, borrowed read-only from a room that already has it (a real zone tool would carry its own)
const { transformSync } = createRequire('/Users/raynos/projects/game-demos/brasscap-clean-room/x.js')('esbuild');
const G = globalThis;
const isFile = (p) => existsSync(p) && statSync(p).isFile();
const find = (p) => [p, p + '.ts', p + '.js', p + '.mjs', join(p, 'index.ts'), p.replace(/\.js$/, '.ts')].find(isFile);
G.Bun = { version: undefined, resolveSync: (s, from) => { const r = createRequire(join(from, 'x.js')); const pkg = r.resolve(s); return pkg.replace(/three\.cjs$/, 'three.module.js'); } };
G.__zoneEnv = { DEV: false, PROD: true, BASE_URL: './', MODE: 'production' };
const globMap = (file, args) => {
  const pats = [...args.matchAll(/['"`]([^'"`]+)['"`]/g)].map((m) => m[1]).filter((p) => p.startsWith('.'));
  const out = new Set(); for (const p of pats) for (const f of globSync(p, { cwd: dirname(file) })) out.add('./' + f.replace(/^\.\//, ''));
  return '({' + [...out].sort().map((f) => `${JSON.stringify(f)}: () => import(${JSON.stringify(f)})`).join(',') + '})';
};
registerHooks({
  resolve(spec, ctx, next) {
    if (spec === 'bun') return { url: 'stub:bun', shortCircuit: true };
    if (spec.startsWith('virtual:')) return { url: spec, shortCircuit: true };
    const clean = spec.replace(/\?.*$/, '');
    if ((clean.startsWith('.') || clean.startsWith('/')) && ctx.parentURL?.startsWith('file:')) {
      const f = find(clean.startsWith('/') ? clean : abs(dirname(fileURLToPath(ctx.parentURL)), clean));
      if (f) return { url: pathToFileURL(f).href, shortCircuit: true };
    }
    return next(spec, ctx);
  },
  load(url, ctx, next) {
    if (url === 'stub:bun') return { format: 'module', source: 'export const plugin = () => {};', shortCircuit: true };
    if (url.startsWith('virtual:')) return { format: 'module', source: `export default ${JSON.stringify('/' + url)}`, shortCircuit: true };
    if (!url.startsWith('file:')) return next(url, ctx);
    const p = fileURLToPath(url);
    if (p.endsWith('.ts')) {
      let s = readFileSync(p, 'utf8');
      if (/-clean-room\/src\//.test(p)) {
        (G.__loaded ??= new Map()).set(p.replace(/^.*-clean-room\/src\//, ''), s.split('\n').length - 1);
        s = s.replace(/import\.meta\.glob(?:<[^(]*>)?\(([\s\S]*?)\)/g, (_m, a) => globMap(p, a)).replaceAll('import.meta.env', 'globalThis.__zoneEnv');
      }
      const r = transformSync(s, { loader: 'ts', format: 'esm', target: 'esnext', sourcefile: p, tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: false } } });
      return { format: 'module', source: r.code, shortCircuit: true };
    }
    if (/-clean-room\/src\/.*\.(bin|webp|png|jpg|glb|hdr)$/.test(p)) return { format: 'module', source: `export default ${JSON.stringify('data:application/octet-stream;base64,' + readFileSync(p).toString('base64'))}`, shortCircuit: true };
    if (p.endsWith('.json') && /-clean-room\/src\//.test(p)) return { format: 'module', source: 'export default ' + readFileSync(p, 'utf8'), shortCircuit: true };
    if (p.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
    return next(url, ctx);
  },
});
