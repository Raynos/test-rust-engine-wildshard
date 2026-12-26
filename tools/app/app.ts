// The Mac app out of sight, driven a line at a time: no window, no icon in the Dock, no sound. `crates/app/src/play.rs` lists the steps.
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { atMyTurn } from '../flight/src/steps.ts';

export type V = [number, number, number];
/** What `tell` says. `way`: 0 flies through everything, 1 flies, 2 walks. */
export interface Told {
  kind: string | null; at: V; heading: number; way: number; speed: number; others: number; bots: number; picture: number; can_fly: boolean;
  hero: string; who: string; hint: string | null; numbers: boolean; mouse: number; music: number; name: string; chosen_hero: string;
  front: { mode: string; note: string | null; ready: boolean; trouble: boolean; cards: string[]; chosen: string | null } | null;
}
export interface How { program: string; data: string; saved?: string; people?: number; /** null: what was saved counts, and there is no music at all, not even in memory. */ volume?: number | null; size?: [number, number]; menu?: boolean; more?: string[]; folder?: string }

/** BUILT names a file that is there once the program is. Whose turn comes sooner gives it to the next. */
if (process.env.BUILT) atMyTurn(() => {
  if (existsSync(process.env.BUILT!)) return;
  process.once('exit', () => { process.exitCode = 75; });
  throw new Error('the program is not built yet');
});
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
/** Metres from one zone's middle to the next. */
export const PITCH = 562.5;
export const SIZE: [number, number] = [1280, 800];

export class App {
  readonly said: string[] = []; #heard = Date.now();
  #child: ChildProcessWithoutNullStreams; #waits: { good: (lines: string[]) => void; bad: (e: Error) => void } | null = null; #lines: string[] = []; #over: Error | null = null; #last: Promise<unknown> = Promise.resolve();
  readonly size: [number, number];

  private constructor(h: How) {
    this.size = h.size ?? SIZE;
    const all = ['--data', h.data, '--play', 'listen', '--size', this.size.join('x'), '--saved', h.saved ?? 'none', '--people', String(h.people ?? 0), ...h.volume === null ? [] : ['--volume', String(h.volume ?? 0)], ...h.menu === false ? [] : ['--menu'], ...h.more ?? []];
    // Both open a window, and the first puts it before everything else on the screen.
    if (all.some((w) => /^--(ghost|hidden)$/.test(w))) throw new Error('no window, ever: neither --ghost nor --hidden');
    // A folder of its own for what it remembers: the player's is neither read nor written.
    const folder = h.folder ?? mkdtempSync(join(tmpdir(), 'wildshard-'));
    this.#child = spawn(h.program, all, { stdio: 'pipe', env: { ...process.env, WILDSHARD_FOLDER: folder } });
    process.on('exit', () => { if (process.env.APP_LOG) appendFileSync(process.env.APP_LOG, this.said.join('\n') + '\n==\n'); this.#child.kill(); if (!h.folder) rmSync(folder, { recursive: true, force: true }); });
    const hear = (line: string) => {
      this.said.push(line); this.#heard = Date.now();
      if (line !== 'done') { this.#lines.push(line); return; }
      const w = this.#waits, lines = this.#lines; [this.#waits, this.#lines] = [null, []]; w?.good(lines);
    };
    createInterface(this.#child.stdout).on('line', hear);
    createInterface(this.#child.stderr).on('line', (l) => this.said.push(`! ${l}`));
    this.#child.on('exit', (code, signal) => { this.#over = new Error(`the app has ended (${code ?? signal}): ${this.said.slice(-4).join(' | ')}`); this.#waits?.bad(this.#over); this.#waits = null; });
  }
  static async start(h: How): Promise<App> { const a = new App(h); await a.#wait(); return a; }
  /** Whoever prints no new line for 30 s hangs, and is ended. */
  async #wait(): Promise<string[]> {
    if (this.#over) throw this.#over;
    this.#heard = Date.now(); let look: NodeJS.Timeout | undefined;
    const answer = new Promise<string[]>((good, bad) => { this.#waits = { good, bad }; look = setInterval(() => { if (Date.now() - this.#heard < 30_000) return; this.#waits = null; this.#child.kill('SIGKILL'); bad(new Error(`hung: no new line for 30 s, ended number ${this.#child.pid}; the last were ${this.said.slice(-3).join(' | ')}`)); }, 500); });
    try { return await answer; } finally { clearInterval(look); }
  }
  /** Does these steps, and gives what the app printed meanwhile. */
  do(steps: string): Promise<string[]> {
    // One after the other: a picture may be under way when somebody asks, and the app's `done` doesn't say which of them it ends.
    const mine = this.#last.then(() => { const w = this.#wait(); this.#child.stdin.write(steps + '\n'); return w; });
    this.#last = mine.catch(() => {}); return mine;
  }
  async tell(): Promise<Told> {
    const line = (await this.do('tell')).find((l) => l.startsWith('tell '));
    if (!line) throw new Error('the app tells nothing');
    return JSON.parse(line.slice(5)) as Told;
  }
  /** Until it is so, or the time is over. Gives how things stand then, and whether it is so. */
  async until(so: (t: Told) => boolean, seconds: number): Promise<{ t: Told; good: boolean }> {
    for (const end = Date.now() + seconds * 1000; ;) { const t = await this.tell(); if (so(t)) return { t, good: true }; if (Date.now() > end) return { t, good: false }; await sleep(100); }
  }
  /** One can fly, and the menu knows it. */
  ready(seconds = 100) { return this.until((t) => t.can_fly && (t.front?.ready ?? true), seconds); }
  go(cell: number[], [x, y, z]: V, yaw = 0, pitch = 0) { return this.do(`go:0,${cell},${x},${y},${z},${yaw},${pitch}`); }
  /** Shaders that failed, errors and lost cards since the start. */
  async health(): Promise<{ good: boolean; says: string }> {
    const l = (await this.do('say').catch((e: Error) => [e.message])).join(' '), n = /(\d+) shaders ready, (\d+) failed, (\d+) errors, (\d+) losses/.exec(l);
    return { good: !!n && +n[1]! > 0 && +n[2]! + +n[3]! + +n[4]! === 0, says: n?.[0] ?? `the app says nothing about its shaders: ${l.slice(0, 200)}` };
  }
  /** As it ends when a player quits. Resolves once it is gone. */
  async end(): Promise<void> {
    if (this.#over) return;
    const gone = new Promise<void>((r) => this.#child.once('exit', () => r()));
    this.#child.stdin.end();
    await Promise.race([gone, sleep(15_000).then(() => { if (!this.#over) this.#child.kill(); })]);
  }
}
