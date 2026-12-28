// The game's own recordings: of what somebody says at their counter (its story/voices/counters), and of the calls over the market (its
// src/night/hawkers.ts). Here only their names: `voices.sh` cuts them.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const SAID = 'story/voices/counters';
/** What a line's recording is called here: `tea.tq6w3f` there is `tea-tq6w3f`. Every line of theirs has one, or something is wrong. */
export function spoken(folder: string): (who: string, says: string) => string {
  const said = Object.entries(JSON.parse(readFileSync(join(folder, SAID, 'said.json'), 'utf8')) as Record<string, string>);
  return (who, says) => {
    const name = said.find(([key, text]) => key.startsWith(`counters/${who}.`) && text === says)?.[0].slice('counters/'.length);
    if (!name || !existsSync(join(folder, SAID, `${name}.1.m4a`))) throw new Error(`that game has no recording of ${who}: ${says}`);
    return name.replace('.', '-');
  };
}

/** The lines of `world.folk` for those who call out over the market: from where, and their recordings in turn. */
export function callers(folder: string, zone: string, who: readonly { voice: string; x: number; z: number }[], y: number): string[] {
  return who.map(({ voice, x, z }) => {
    const all = [1, 2, 3, 4].map((n) => `${voice}.${n}`).filter((n) => existsSync(join(folder, 'src/sound/files/effects', `${n}.m4a`)));
    if (!all.length) throw new Error(`that game has no call ${voice}`);
    return [zone, 'call', ...[x, y, z].map((v) => v.toFixed(2)), ...all.map((n) => n.replace('.', '-'))].join(' ');
  });
}
