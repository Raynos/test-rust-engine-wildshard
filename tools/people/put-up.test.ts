// Tries `put-up.sh --send` without any other machine: a stand-in for ssh runs what is sent on this computer, in a
// made-up machine that has a live site with Caddy. Every file of it is compared before and after. On a Mac the
// stand-in may write only in the target folder, whatever the script tries. The machine's name ends in .invalid,
// which exists nowhere, so even the real ssh would reach nobody.
//
//   node --test tools/people/put-up.test.ts
//   SERVER=target/release/server SHARDS=out node --test tools/people/put-up.test.ts     and the server reads what came
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

const work = mkdtempSync(join(realpathSync(tmpdir()), 'put-up-'));
after(() => rmSync(work, { recursive: true, force: true }));
const COMMIT = 'a'.repeat(40), NEXT = 'b'.repeat(40);
const put = (path: string, text: string) => { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, text); };

/** The stand-in: `ssh <name> <words>`. It writes down that it was called, and with what. */
const bin = join(work, 'bin');
put(join(bin, 'ssh'), `#!/bin/bash
[ $# = 2 ] && [ "$1" = nobody.invalid ] || { echo "ssh got: $*" >&2; exit 99; }
printf '%s\\n' "$2" >> "$CALLS"
[ -z "\${AS_ROOT:-}" ] || { id() { echo 0; }; export -f id; }
[ -z "\${DAMAGED:-}" ] || exec < <(perl -pe 's/crates of brasscap/crates of brasscaq/')
[ -z "\${BROKEN:-}" ] || exec < <(head -c 3000)
if [ -z "\${NO_FENCE:-}" ] && [ -x /usr/bin/sandbox-exec ]; then
  exec /usr/bin/sandbox-exec -p "(version 1)(allow default)(deny file-write*)(deny network*)(allow file-write* (subpath \\"$TARGET\\") (subpath \\"/dev\\"))" /bin/sh -c "$2"
fi
exec /bin/sh -c "$2"
`);
chmodSync(join(bin, 'ssh'), 0o755);

const built = join(work, 'built'), shards = join(work, 'shards');
put(join(built, 'server'), '#!/bin/sh\necho a server\n');
chmodSync(join(built, 'server'), 0o755);
put(join(built, 'commit'), `${COMMIT}\n`);
for (const name of ['wsworld', 'carries', 'water', 'traits']) put(join(shards, `world.${name}`), `the ${name}\n`);
put(join(shards, 'world.winds'), 'zone sky-reach\nwinds 1\nzone brasscap\nwinds 1\nloose 1\nbox crate 1\nzone driftwood\nloose 1\n');
for (const zone of ['brasscap', 'driftwood', 'sky-reach']) put(join(shards, `${zone}.wshard`), `crates of ${zone}\n`);

let machines = 0;
const machine = () => {
  const root = join(work, `machine${++machines}`);
  put(join(root, 'etc/caddy/Caddyfile'), 'live.example.org { reverse_proxy 127.0.0.1:1 }\n');
  put(join(root, 'etc/systemd/system/live.service'), '[Service]\n');
  put(join(root, 'srv/live/data/players'), 'somebody\n');
  mkdirSync(join(root, 'var/people'), { recursive: true });
  return { root, target: join(root, 'var/people/releases'), calls: join(root, '..', `calls${machines}`) };
};
type Machine = ReturnType<typeof machine>;

/** Everything there is: kind, rights, time and content. */
const all = (root: string, but?: string) => {
  const list: string[] = [];
  const walk = (at: string) => {
    if (at === but) return;
    const s = lstatSync(at), kind = s.isSymbolicLink() ? `link ${readlinkSync(at)}` : s.isDirectory() ? 'folder' : createHash('sha256').update(readFileSync(at)).digest('hex');
    // A folder's own time changes when something new comes into it, so only a file's counts.
    list.push(`${at} ${s.mode} ${s.isFile() ? s.mtimeMs : ''} ${kind}`);
    if (s.isDirectory()) for (const name of readdirSync(at).sort()) walk(join(at, name));
  };
  walk(root);
  return list;
};
const send = (m: Machine, more: Record<string, string> = {}, o: { to?: string; target?: string; built?: string; shards?: string } = {}) => {
  const target = o.target ?? m.target;
  const r = spawnSync('bash', [join(import.meta.dirname, 'put-up.sh'), '--send', o.built ?? built, o.to ?? 'nobody.invalid', target, o.shards ?? shards], {
    encoding: 'utf8', env: { ...process.env, PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`, CALLS: m.calls, TARGET: target, ...more },
  });
  return { code: r.status, says: r.stdout + r.stderr };
};
/** It has to stop with these words, and the machine has to be the same to the byte. */
const stops = (m: Machine, words: RegExp, ...rest: [Record<string, string>?, Parameters<typeof send>[2]?]) => {
  const before = all(m.root), { code, says } = send(m, ...rest);
  assert.notEqual(code, 0, says);
  assert.match(says, words);
  assert.deepEqual(all(m.root), before);
};

// With the fence it can't write elsewhere, and without it one sees that it doesn't try.
for (const fence of [{}, { NO_FENCE: '1' }]) test(`the files come into one new folder, and nothing else on the machine changes${'NO_FENCE' in fence ? ', without the fence too' : ''}`, () => {
  const m = machine(), before = all(m.root, m.target), { code, says } = send(m, fence);
  assert.equal(code, 0, says);
  assert.deepEqual(all(m.root, m.target), before);
  assert.deepEqual(readdirSync(m.target).sort(), ['.put-up', COMMIT]);
  const came = join(m.target, COMMIT);
  assert.deepEqual(readdirSync(came).sort(), ['data', 'server', 'sums']);
  // With the winds, without which there are no shared crates, and without the zone where nothing lies loose.
  assert.deepEqual(readdirSync(join(came, 'data')).sort(), ['brasscap.wshard', 'driftwood.wshard', 'world.carries', 'world.traits', 'world.water', 'world.winds', 'world.wsworld']);
  assert.equal(readFileSync(join(came, 'data/world.winds'), 'utf8'), readFileSync(join(shards, 'world.winds'), 'utf8'));
  assert.equal(lstatSync(join(came, 'server')).mode & 0o777, 0o755);
  assert.equal(lstatSync(join(came, 'data/world.winds')).mode & 0o777, 0o644);
  // No word of anything that could change the rest.
  assert.doesNotMatch(readFileSync(m.calls, 'utf8'), /systemctl|sudo|service |\/etc|rsync|--delete|kill/);
});

test('the next release comes beside the last one, and the same one twice is refused', () => {
  const m = machine(), next = join(work, 'next');
  assert.equal(send(m).code, 0);
  stops(m, /is there already/);
  const first = all(join(m.target, COMMIT));
  cpSync(built, next, { recursive: true });
  put(join(next, 'commit'), `${NEXT}\n`);
  const { code, says } = send(m, {}, { built: next });
  assert.equal(code, 0, says);
  assert.deepEqual(all(join(m.target, COMMIT)), first);
  assert.deepEqual(readdirSync(m.target).sort(), ['.put-up', COMMIT, NEXT]);
});

test('a Caddy file in the target folder or above it stops it', () => {
  for (const name of ['Caddyfile', 'Caddyfile.old', 'caddy.json']) {
    const m = machine();
    put(join(m.target, name), 'live.example.org\n');
    stops(m, /belongs to Caddy/);
  }
  const m = machine();
  stops(m, /belongs to Caddy/, {}, { target: join(m.root, 'etc/caddy') });
  stops(m, /belongs to Caddy/, {}, { target: join(m.root, 'etc/caddy/people') });
});

test('anything in the target folder that it did not make stops it', () => {
  const others: ((m: Machine) => void)[] = [
    (m) => put(join(m.target, 'notes.txt'), 'mine'),
    (m) => put(join(m.target, '.hidden'), 'mine'),
    (m) => put(join(m.target, COMMIT, 'server'), 'mine'),
    (m) => { mkdirSync(m.target); symlinkSync('/nowhere', join(m.target, 'current')); },
    // Also beside what it did make.
    (m) => { assert.equal(send(m).code, 0); put(join(m.target, 'notes.txt'), 'mine'); },
  ];
  for (const make of others) { const m = machine(); make(m); stops(m, /put-up\.sh did not make it/); }
  const m = machine();
  stops(m, /did not make it/, {}, { target: join(m.root, 'srv/live') });
});

test('links, root, and folders that nobody made stop it', () => {
  const m = machine();
  symlinkSync(join(m.root, 'srv/live'), m.target);
  stops(m, /is a link/);
  stops(machine(), /this is root/, { AS_ROOT: '1' });
  const n = machine();
  stops(n, /Whoever looks after this machine/, {}, { target: join(n.root, 'opt/people/releases') });
});

test('files that come damaged or only in part leave nothing behind', () => {
  for (const how of ['DAMAGED', 'BROKEN']) {
    const m = machine(), before = all(m.root, m.target), { code, says } = send(m, { [how]: '1' });
    assert.notEqual(code, 0, says);
    assert.deepEqual(all(m.root, m.target), before);
    assert.deepEqual(readdirSync(m.target), ['.put-up']);
    // And then it goes.
    const again = send(m);
    assert.equal(again.code, 0, again.says);
  }
});

test('what is wrong on this side stops it before anything is sent', () => {
  const m = machine();
  const no = (words: RegExp, o: Parameters<typeof send>[2]) => { stops(m, words, {}, o); assert.ok(!existsSync(m.calls)); };
  no(/needs no root/, { to: 'root@nobody.invalid' });
  no(/no ssh name/, { to: '-oProxyCommand=x' });
  for (const target of ['/people', 'people/releases', '/srv/../etc/x', `/srv/x'; true '`, '/srv/people/']) no(/whole path/, { target });
  for (const name of ['world.winds', 'world.carries', 'world.water', 'world.traits', 'world.wsworld', 'driftwood.wshard']) {
    const less = join(work, 'less');
    cpSync(shards, less, { recursive: true });
    rmSync(join(less, name));
    no(new RegExp(`has no ${name}`), { shards: less });
    rmSync(less, { recursive: true });
  }
});

const { SERVER, SHARDS } = process.env;
test('the server reads the real zone files that came, and without the winds it says so', { skip: !SERVER || !SHARDS }, async () => {
  const m = machine(), { code, says } = send(m, {}, { shards: SHARDS });
  assert.equal(code, 0, says);
  const data = join(m.target, COMMIT, 'data');
  const words = async () => {
    const child = spawn(SERVER!, ['--port', '0', '--page', 'no', '--data', data], { stdio: ['ignore', 'pipe', 'inherit'] });
    let words = '';
    child.stdout.on('data', (d) => { words += d; });
    // It reads the files in about a second.
    for (let i = 0; i < 80 && !words.includes('no shared crates'); i++) await new Promise((r) => setTimeout(r, 100));
    child.kill();
    return words;
  };
  const good = await words();
  assert.match(good, /127\.0\.0\.1:/);
  assert.doesNotMatch(good, /no shared crates/);
  rmSync(join(data, 'world.winds'));
  assert.match(await words(), /no shared crates: world\.winds/);
});
