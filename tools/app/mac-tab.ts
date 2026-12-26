// The Mac app in the place of a tab, for `tools/people/two-tabs.ts` (APP=<the program>, ONLY=app) and `names.ts`. It lies out of sight and makes no sound.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App, PITCH, type V } from './app.ts';

/** No child program may take longer. While one is waited for, nothing else runs here, no clock either. */
export const CHILD = { timeout: 20_000, killSignal: 'SIGKILL', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 1 << 26 } as const;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
type Film = { zone: string; file: string; text: string };

export class MacTab {
  readonly name: string; readonly size = { width: 960, height: 600 }; readonly app: App; #dir: string; #films: Film[]; #n = 0;
  private constructor(name: string, app: App, dir: string, films: Film[]) { this.name = name; this.app = app; this.#dir = dir; this.#films = films; }
  static async open(name: string, program: string, data: string, port: string, dir: string, films: Film[]): Promise<MacTab> {
    const app = await App.start({ program, data, people: port as unknown as number, size: [960, 600], menu: false }), up = await app.ready();
    if (!up.good) throw new Error(`the app isn't ready: ${JSON.stringify(up.t)}`);
    return new MacTab(name, app, dir, films);
  }
  async now(): Promise<{ at: V; cell: [number, number]; way: number; others: number; heading: number; horse: number; pushed: number; clock: number }> {
    const t = await this.app.tell() as Awaited<ReturnType<App['tell']>> & { horse: number; pushed: number; clock: number }, cell = [t.at[0], t.at[2]].map((v) => Math.round(v / PITCH)) as [number, number];
    return { at: [t.at[0] - cell[0] * PITCH, t.at[1], t.at[2] - cell[1] * PITCH], cell, way: t.way, others: t.others, heading: t.heading, horse: t.horse, pushed: t.pushed, clock: t.clock };
  }
  /** The server lets one be in another place at once only every 3 s, and the ground there takes a moment too. */
  async pose(cell: number[], at: V, yaw: number, pitch = 0, _wait = 0): Promise<void> { await this.app.go(cell, at, yaw, pitch); await sleep(3300); }
  async key(code: string, down?: boolean): Promise<void> { await this.app.do(`${down === undefined ? 'press' : down ? 'down' : 'up'}:${code}`); }
  async walk(): Promise<void> { for (let i = 0, right = 0; i < 16 && right < 2; i++) { right = (await this.now()).way === 2 ? right + 1 : 0; if (!right) await this.key('KeyF'); await sleep(300); } }
  async lands(step = 220): Promise<void> { await this.walk(); await sleep(900); if (step) { await this.key('KeyW', true); await sleep(step); await this.key('KeyW', false); } }
  async picture(): Promise<Buffer> { const f = join(this.#dir, `app-${this.#n++}.png`); await this.app.do(`shot:${f}`); const b = readFileSync(f); rmSync(f); return b; }
  /** What `names.ts` asks of a tab: a picture, and to be called something. */
  async send(method: string): Promise<{ data: string }> { if (method !== 'Page.captureScreenshot') throw new Error(`the app knows no ${method}`); return { data: (await this.picture()).toString('base64') }; }
  async ev(js: string): Promise<string | null> {
    const name = /^engine2\.callMe\((".*")\)$/.exec(js); if (!name) throw new Error(`the app knows no ${js}`);
    const got = (await this.app.do(`call:${(JSON.parse(name[1]!) as string).replaceAll(' ', '_')}`)).find((l) => l.startsWith('called ')); return got ? got.slice(7) : null;
  }
  async shot(zone: string, what: string): Promise<string> {
    const file = join(this.#dir, `${String(this.#films.length).padStart(3, '0')}.jpg`), png = `${file}.png`; writeFileSync(png, await this.picture()); spawnSync('magick', [png, '-quality', '85', file], CHILD); rmSync(png);
    this.#films.push({ zone, file, text: `${zone}, ${what}, in the Mac app` }); return file;
  }
}

/** Pixels in a box that are unlike every one of the pictures before. */
export function changed(png: Buffer, before: Buffer[], [x, y, w, h]: number[]): number {
  const file = join(tmpdir(), `changed-${process.pid}.png`), grey = (p: Buffer) => { writeFileSync(file, p); const r = spawnSync('magick', [file, '-crop', `${w}x${h}+${x}+${y}`, '+repage', '-colorspace', 'Gray', '-depth', '8', 'gray:-'], CHILD); rmSync(file); if (r.signal) throw new Error('magick took more than 20 s'); if (!r.stdout.length) throw new Error(`no pixels: ${r.stderr}`); return r.stdout; };
  const now = grey(png), was = before.map(grey); let n = 0;
  for (let i = 0; i < now.length; i++) if (was.every((b) => Math.abs(b[i]! - now[i]!) > 30)) n++;
  return n;
}
