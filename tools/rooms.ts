// How far has each zone's clean room moved on since the zone was taken from it? Reads only.
//
//   node tools/rooms.ts [zone ...]          all zones that have a source.json
//   node tools/rooms.ts --rooms <folder>    where the rooms lie, if not beside this repository
//
// `source.json` names the room and the commit. Counted against the newest of the room's main and its origin/main: commits,
// and files of code without tests. It ends with 1 if any zone's room has changed code.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ZONES = resolve(import.meta.dirname, '../zones'), words = process.argv.slice(2), at = words.indexOf('--rooms');
const beside = at < 0 ? undefined : resolve(words.splice(at, 2)[1] ?? '.');
const names = words.length ? words : readdirSync(ZONES).filter((z) => existsSync(join(ZONES, z, 'source.json')));
/** The branch of the room that a zone follows, where that isn't its newest main. */
interface Source { room: string; commit: string; follows?: string; files?: string[] }
let moved = 0;
for (const zone of names) {
  const source = JSON.parse(readFileSync(join(ZONES, zone, 'source.json'), 'utf8')) as Source, room = beside ? join(beside, source.room.split('/').at(-1)!) : resolve(ZONES, '..', source.room);
  const git = (...a: string[]): string => { try { return execFileSync('git', ['-C', room, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }).trim(); } catch { return ''; } };
  const has = (ref: string): boolean => git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`) !== '';
  if (!has(source.commit)) { console.log(`${zone.padEnd(13)} its room isn't at ${room}, or lacks ${source.commit.slice(0, 8)}`); continue; }
  const heads = (source.follows ? [source.follows] : ['main', 'origin/main']).filter(has), newest = heads.sort((a, b) => Number(git('log', '-1', '--format=%ct', b)) - Number(git('log', '-1', '--format=%ct', a)))[0];
  if (!newest) { console.log(`${zone.padEnd(13)} its room has no main`); continue; }
  const range = `${source.commit}..${newest}`, commits = Number(git('rev-list', '--count', range));
  const files = git('diff', '--name-only', source.commit, newest, '--', 'src').split('\n').filter((f) => /\.(ts|js|glsl|wgsl|json)$/.test(f) && !/(^|\/)tests?\/|\.test\./.test(f));
  const ours = files.filter((f) => source.files?.includes(f.replace(/^src\//, '')));
  if (files.length) moved++;
  console.log(`${zone.padEnd(13)} ${source.commit.slice(0, 8)}  ${files.length ? `BEHIND: ${commits} commits, ${files.length} files of code, ${ours.length} of them ours; newest is ${git('rev-parse', '--short=8', newest)} (${newest})` : commits ? `up to date: ${commits} commits since, none in the code` : 'up to date'}`);
}
process.exitCode = moved ? 1 : 0;
