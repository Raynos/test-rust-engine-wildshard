// Copies a clean room's world-building modules into this zone, from one pinned commit.
// Plain Node can't run a Vite room's TypeScript as it is, so each file is changed in five ways only:
// ".ts" on imports, "type" on imports only used as types, constructor(private x) written out, cuts redirected, and Vite's DEV and PROD are false.
// Usage: node tools/import-room.ts [--dry]   It refuses to overwrite src/room, because that folder is then edited by hand.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import ts from 'typescript';

const zone = resolve(import.meta.dirname, '..');
const cfg = JSON.parse(readFileSync(join(zone, 'room.json'), 'utf8'));
const room = resolve(zone, cfg.room), out = join(zone, 'src/room'), dry = process.argv.includes('--dry');
const git = (...a: string[]) => execFileSync('git', ['-C', room, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 });
const commit = git('rev-parse', cfg.commit).trim();
const files = new Set(git('ls-tree', '-r', '--name-only', commit, cfg.src).trim().split('\n').map((f) => f.slice(cfg.src.length + 1)));
const read = (f: string) => git('show', `${commit}:${cfg.src}/${f}`);
const find = (from: string, spec: string): string | null => {
  spec = spec.replace(/\?.*$/, "");
  const p = posix.normalize(posix.join(posix.dirname(from), spec));
  return [p, p + '.ts', p + '/index.ts'].find((f) => files.has(f)) ?? null;
};

const texts = new Map<string, string>(), typeNames = new Map<string, Set<string>>(), refused = new Map<string, Set<string>>();
const queue: string[] = [...cfg.entries];
const wanted = (f: string) => cfg.keep.some((k: string) => f.startsWith(k)) || cfg.optional.includes(f);

/** What an import has to say in the copy: another copied file, a cut, or the shared pile of type names. */
function target(from: string, spec: string, typeOnly: boolean): { file: string; types: boolean } | null {
  if (!spec.startsWith('.')) return null;
  const f = find(from, spec);
  if (!f) throw new Error(`${from}: cannot find ${spec}`);
  if (cfg.cut[f] && !typeOnly) return { file: `../cuts/${cfg.cut[f]}`, types: false };
  if (cfg.cut[f] || (!wanted(f) && typeOnly) || (typeOnly && !texts.has(f) && !queue.includes(f))) return { file: f, types: true };
  if (!wanted(f)) { let s = refused.get(f); if (!s) refused.set(f, (s = new Set())); s.add(from); }
  return { file: f, types: false };
}
const rel = (from: string, to: string) => { const r = posix.relative(posix.dirname(from), to); return r.startsWith('.') ? r : './' + r; };

function valueImports(text: string, name: string): Map<string, Set<string>> {
  // Let the compiler say which names survive as values.
  const js = ts.transpileModule(text, { fileName: name, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, isolatedModules: true } }).outputText;
  const sf = ts.createSourceFile('x.js', js, ts.ScriptTarget.ES2022, true), got = new Map<string, Set<string>>();
  for (const s of sf.statements) if (ts.isImportDeclaration(s)) {
    const k = (s.moduleSpecifier as ts.StringLiteral).text, set = got.get(k) ?? new Set<string>(); got.set(k, set);
    const c = s.importClause; if (c?.name) set.add(c.name.text);
    const b = c?.namedBindings; if (b && ts.isNamespaceImport(b)) set.add(b.name.text); else if (b) for (const e of (b as ts.NamedImports).elements) set.add(e.name.text);
    if (!c) set.add('*');
  } else if (ts.isExportDeclaration(s) && s.moduleSpecifier) {
    // "export { x } from" pulls the module in too, and may sit beside an import from the same place.
    const k = (s.moduleSpecifier as ts.StringLiteral).text, set = got.get(k) ?? new Set<string>(); set.add('*'); got.set(k, set);
  }
  return got;
}

function convert(file: string): string {
  const text = texts.get(file)!, sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true), live = valueImports(text, file);
  const edits: { a: number; b: number; s: string }[] = [];
  for (const s of sf.statements) {
    if (ts.isModuleDeclaration(s) && ts.isStringLiteral(s.name)) { edits.push({ a: s.getStart(), b: s.end, s: '' }); continue; }
    if ((ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) && s.moduleSpecifier) {
      const spec = (s.moduleSpecifier as ts.StringLiteral).text, used = live.get(spec) ?? new Set<string>();
      if (ts.isExportDeclaration(s)) {
        const t = target(file, spec, s.isTypeOnly); if (t) edits.push({ a: s.moduleSpecifier.getStart(), b: s.moduleSpecifier.end, s: `'${rel(file, t.types ? '../cuts/types.ts' : t.file)}'` });
        continue;
      }
      const c = s.importClause; if (!c) { const t = target(file, spec, false); if (t) edits.push({ a: s.moduleSpecifier.getStart(), b: s.moduleSpecifier.end, s: `'${rel(file, t.file)}'` }); continue; }
      const b = c.namedBindings, els = b && ts.isNamedImports(b) ? b.elements.map((e) => ({ as: e.name.text, name: (e.propertyName ?? e.name).getText() })) : [];
      const one = (e: { as: string; name: string }) => (e.as === e.name ? e.name : `${e.name} as ${e.as}`);
      const vals = els.filter((e) => used.has(e.as)), typs = els.filter((e) => !used.has(e.as)), lines: string[] = [];
      const tv = target(file, spec, false === (vals.length > 0 || !!c.name || !!(b && ts.isNamespaceImport(b)))), q = (t: typeof tv) => (t ? rel(file, t.types ? '../cuts/types.ts' : t.file) : spec);
      if (c.name || (b && ts.isNamespaceImport(b))) {
        const isT = c.isTypeOnly || !(used.has(c.name?.text ?? '') || (b && ts.isNamespaceImport(b) && used.has(b.name.text)));
        lines.push(`import ${isT ? 'type ' : ''}${[c.name?.text, b && ts.isNamespaceImport(b) ? `* as ${b.name.text}` : null].filter(Boolean).join(', ')} from '${q(tv)}';`);
      }
      if (vals.length) lines.push(`import { ${vals.map(one).join(', ')} } from '${q(tv)}';`);
      if (typs.length) {
        const tt = target(file, spec, true);
        if (tt?.types) for (const e of typs) { let set = typeNames.get(tt.file); if (!set) typeNames.set(tt.file, (set = new Set())); set.add(e.name); }
        lines.push(`import type { ${typs.map(one).join(', ')} } from '${q(tt)}';`);
      }
      edits.push({ a: s.getStart(), b: s.end, s: lines.join('\n') });
    }
  }
  const walk = (n: ts.Node): void => {
    if (ts.isConstructorDeclaration(n)) {
      const props = n.parameters.filter((p) => ts.canHaveModifiers(p) && ts.getModifiers(p)?.length);
      if (props.length) {
        const decl = props.map((p) => { const mods = ts.getModifiers(p)!.map((m) => m.getText()).join(' '); const nm = p.name.getText(); return `${mods} ${nm}${p.questionToken ? '?' : ''}${p.type ? ': ' + p.type.getText() : ''}${!p.type && p.initializer ? ` = ${p.initializer.getText()}` : ''};`; }).join('\n  ');
        for (const p of props) edits.push({ a: p.getStart(), b: p.name.getStart(), s: '' });
        edits.push({ a: n.getStart(), b: n.getStart(), s: decl + '\n  ' });
        const sup = n.body!.statements.find((s) => ts.isExpressionStatement(s) && ts.isCallExpression(s.expression) && s.expression.expression.kind === ts.SyntaxKind.SuperKeyword);
        const at = sup ? sup.end : n.body!.getStart() + 1;
        edits.push({ a: at, b: at, s: ' ' + props.map((p) => `this.${p.name.getText()} = ${p.name.getText()};`).join(' ') });
      }
    }
    if (ts.isEnumDeclaration(n)) {
      // An enum of plain numbers becomes an object with the same names, and a type of the same name.
      const rows = n.members.map((m) => { if (!m.initializer || !ts.isNumericLiteral(m.initializer)) throw new Error(`${file}: enum ${n.name.text} needs a hand`); return `${m.name.getText()}: ${m.initializer.getText()}`; });
      const exp = ts.getModifiers(n)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword) ? 'export ' : '';
      edits.push({ a: n.getStart(), b: n.end, s: `${exp}const ${n.name.text} = { ${rows.join(', ')} } as const;\n${exp}type ${n.name.text} = (typeof ${n.name.text})[keyof typeof ${n.name.text}];` });
    }
    if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const arg = n.arguments[0]; if (!ts.isStringLiteral(arg)) throw new Error(`${file}: import() needs a hand`);
      const t = target(file, arg.text, false); if (t) edits.push({ a: arg.getStart(), b: arg.end, s: `'${rel(file, t.file)}'` });
    }
    ts.forEachChild(n, walk);
  };
  walk(sf);
  edits.sort((x, y) => y.a - x.a || y.b - x.b);
  let o = text; for (const e of edits) o = o.slice(0, e.a) + e.s + o.slice(e.b);
  o = o.replaceAll('import.meta.env.DEV', 'false').replaceAll('import.meta.env.PROD', 'false');
  return o;
}

// Follow value imports only: a type costs nothing and drags the game in.
for (let f = queue.pop(); f; f = queue.pop()) {
  if (texts.has(f)) continue;
  const text = read(f); texts.set(f, text);
  for (const spec of valueImports(text, f).keys()) if (spec.startsWith('.')) {
    const g = find(f, spec); if (!g) throw new Error(`${f}: cannot find ${spec}`);
    if (cfg.cut[g] || texts.has(g)) continue;
    if (!wanted(g)) { let s = refused.get(g); if (!s) refused.set(g, (s = new Set())); s.add(f); continue; }
    queue.push(g);
  }
}
const done = new Map([...texts.keys()].sort().map((f) => [f, convert(f)] as const));
if (refused.size) { console.error('Not copied, and still wanted. Add each to "keep" or "cut" in room.json:'); for (const [f, by] of refused) console.error(`  ${f}  <- ${[...by].slice(0, 4).join(', ')}`); process.exit(1); }
const lines = [...texts.values()].reduce((n, t) => n + t.split('\n').length - 1, 0);
console.log(`${done.size} files, ${lines} lines from ${room} at ${commit}`);
if (process.argv.includes('--list')) {
  const by = new Map<string, string[]>();
  for (const [g, t] of texts) for (const spec of valueImports(t, g).keys()) { const f = spec.startsWith('.') ? find(g, spec) : null; if (f) by.set(f, [...(by.get(f) ?? []), g]); }
  for (const f of done.keys()) console.log(String(texts.get(f)!.split('\n').length).padStart(5), f, '<-', (by.get(f) ?? []).slice(0, 5).join(' '));
}
if (dry) process.exit(0);
if (existsSync(out)) { console.error('src/room already exists and may have hand edits. Move it away first.'); process.exit(1); }
for (const [f, t] of done) { const p = join(out, f); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, t); }
const names = new Set([...typeNames.values()].flatMap((s) => [...s]));
writeFileSync(join(zone, 'src/cuts/types.ts'), `// Written by tools/import-room.ts: names of types whose modules stayed behind.\n${[...names].sort().map((n) => `export type ${n} = any;`).join('\n')}\n`);
writeFileSync(join(zone, 'source.json'), JSON.stringify({ room: relative(resolve(zone, '../..'), room), commit, files: [...done.keys()] }, null, 1) + '\n');
