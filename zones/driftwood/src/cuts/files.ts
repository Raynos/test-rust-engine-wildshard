// Cut: the room fetched its models and pictures over the network. Here they are files in assets/ (see SOURCES.md).
// Two are not in this repo, one too large and one stored another way: they are read from the room's own pinned commit.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import room from '../../room.json' with { type: 'json' };

const zone = resolve(import.meta.dirname, '../..');
/** A file of the room's, by its path in the room. */
export function roomFile(path: string): Uint8Array<ArrayBuffer> {
  const own = join(zone, 'assets', path);
  const data = existsSync(own) ? readFileSync(own) : execFileSync('git', ['-C', resolve(zone, room.room), 'show', `${room.commit}:${path}`], { maxBuffer: 1 << 26 });
  return new Uint8Array(data);
}
export async function fetch(path: string, _how?: RequestInit): Promise<Response> { return new Response(roomFile(`public${path.startsWith('/') ? '' : '/'}${path}`)); }
