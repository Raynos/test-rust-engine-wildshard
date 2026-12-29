// Two small repositories in one: do two commits fit together, and does publish.sh stop where they don't?
//
//   node --test tools/people/release.test.ts
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const root = mkdtempSync(join(realpathSync(tmpdir()), 'release-')), here = import.meta.dirname;
after(() => rmSync(root, { recursive: true, force: true }));
const put = (path: string, text: string) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), text); };
const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=nobody', '-c', 'user.email=nobody@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: root }).toString().trim();
const commit = (path: string, text: string) => { put(path, text); git('add', '-A'); git('commit', '-qm', path); return git('rev-parse', '--short=8', 'HEAD'); };

mkdirSync(join(root, 'tools/people'), { recursive: true });
copyFileSync(join(here, 'release.ts'), join(root, 'tools/people/release.ts'));
git('init', '-q');
put('crates/physics/src/lib.rs', 'pub fn falls() {}\n');
const first = commit('crates/net/src/lib.rs', 'pub const VERSION: u8 = 7;\n');
const page = commit('web/states.js', 'only the page\n');
const comment = commit('crates/net/src/lib.rs', '// a comment\npub const VERSION: u8 = 7;\n');
const HEAD = 'world 1\nhome a\nhero spirit\nhero smith\nzone a\nhero nobody\n';
put('was/data/world-123456789.traits', HEAD);
put('work/in/all.traits', HEAD.replace('zone a', 'zone b'));
put('work/in/more.traits', HEAD.replace('zone a', 'hero elk\nzone a'));
put('work/in/grid.traits', HEAD.replace('zone a', 'grid 1f\nzone a'));

const asks = (...a: string[]) => { const r = spawnSync(process.execPath, ['--no-warnings', join(root, 'tools/people/release.ts'), ...a], { encoding: 'utf8' }); return [r.status, r.stdout + r.stderr] as const; };
test('the page may change, the shared code may not, not even in a comment', () => {
  assert.equal(asks(first, page)[0], 0);
  assert.equal(asks(first, comment)[0], 3);
  assert.equal(asks(comment)[0], 0, 'the files as they are here');
  assert.equal(asks('0000000', page)[0], 1, 'an unknown commit is neither yes nor no');
});
test('other heroes are another release, other zones aren\'t', () => {
  const was = join(root, 'was/data/world-123456789.traits');
  assert.equal(asks(first, page, '--heroes', was, join(root, 'work/in/all.traits'))[0], 0);
  const [end, said] = asks(first, page, '--heroes', was, join(root, 'work/in/more.traits'));
  assert.equal(end, 3);
  assert.match(said, /other heroes: 2 before, 3 now/);
  const [other, why] = asks(first, page, '--heroes', join(root, 'was/data/world-123456789.traits'), join(root, 'work/in/grid.traits'));
  assert.deepEqual([other, /another grid/.test(why)], [3, true]);
});

/** Only that part of publish.sh, with everything before it made up. */
const sh = readFileSync(join(here, '../pages/publish.sh'), 'utf8'), from = sh.indexOf('# Does the server that runs now let this page in?'), part = sh.slice(from, sh.indexOf("# Do the zones' textures fit", from));
function publishes(online: string, { world = 'all', server = '', people = '1' } = {}) {
  put('was/site/index.html', `<meta name="build" content="x, y">\n<meta name="engine" content="${online}">\n`);
  const run = `set -euo pipefail\nroot=${root} work=${root}/work old=${root}/was/data was=${root}/was/site world=${world} people=${people} newserver=${server}\nnames() { echo village-50.floor; echo world-123456789.traits; }\n${part}\necho GOES ON`;
  const r = spawnSync('bash', ['-c', run], { encoding: 'utf8', cwd: root });
  return { goes: r.status === 0 && /GOES ON/.test(r.stdout), said: r.stdout + r.stderr };
}
test('publish.sh stops when the server of now would turn the page away', () => {
  assert.ok(from > 0 && part.length > 200);
  assert.ok(publishes(comment).goes);
  assert.ok(publishes(`${comment} (file 1234abcd)`).goes, 'an engine that says more than its commit');
  const no = publishes(first);
  assert.ok(!no.goes);
  assert.match(no.said, /say --server/);
  assert.ok(publishes(first, { server: '1' }).goes, 'the release says that its server goes along');
  assert.match(publishes(comment, { world: 'more' }).said, /other heroes[^]*say --server/);
  assert.ok(publishes(first, { people: '' }).goes, 'a page that meets nobody');
});
test('and when it can\'t be said', () => {
  assert.match(publishes('0000000', { server: '1' }).said, /can't be said/);
  assert.match(publishes(comment, { world: 'none' }).said, /can't be compared/);
});
