// Who may use the graphics card, and when. Two kinds of run stand in one line: pictures, of which up to three run
// side by side, and timings, which have the card alone. README.md, "The card's line", says it from outside.
//
// Files, all beside `<file>` (out/flight/running):
//   running              who has the card: "<pid> <command>", or KEPT while pictures run
//   running.line/<pid>   who waits: "<when it asked, ms> <command> [picture]"; asking again keeps it fresh
//   running.pictures/    one file per picture that runs, locked by the kernel for as long as the picture lives
//   running.state        when the last timing was seen, how many pictures began since, who is first since when
//   running.lock         held for the moment in which somebody decides
//
// Copies of this code from before 27 December 2026 know only `running`, `running.2` and a strict order. They take the card
// when `running` isn't there or names a dead process. So while any picture runs, `running` names process 1, which
// never dies: whoever of the pictures ends or is killed, and in whatever order, an old copy never finds the place free. It is
// removed by the last picture, and if that one is killed, by its keeper: a small process that waits for the picture's lock.
import { closeSync, constants, existsSync, fstatSync, linkSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";

/** A picture comes out the same whatever runs beside it. A timing tells milliseconds, clocks, memory or late frames. */
export type Kind = "picture" | "timing";
export interface Waits { pid: number; asked: number; kind: Kind; text: string; /** Written by a copy that knows no kinds. */ old: boolean }
export interface State { /** When a timing was last seen to run. */ timing: number; /** Pictures that began since. */ begun: number; /** Since when each has been first in the line. */ first: Record<string, number> }

const env = (name: string, otherwise: number) => Number(process.env[name] || otherwise);
/** So many pictures side by side, and so many after a timing before the next one. */
export const MOST = 3;
/** Pictures pass a waiting timing until it has been first in the line for so long. The tests can't wait three minutes. */
export const RIPE = env("CARD_TEST_RIPE_MS", 180_000);
/** Who doesn't ask again for so long has given up, and nobody waits for them. */
export const PATIENCE = 20_000;
/** An asking time below this is no time but the chief's word for who goes first. */
const WORD = 1e6;
const KEPT = "1 keeps the place for pictures side by side: ";

/** Others than this tool take the place too, so any living process counts. */
export const lives = (pid: number) => {
  try { process.kill(pid, 0); return true; }
  catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
};
const code = (e: unknown) => (e as NodeJS.ErrnoException).code;
const read = (path: string) => { try { return readFileSync(path, "utf8"); } catch { return null; } };
const nap = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/** What a caller says, or what CARD_KIND says for it. Timing wins, and it is also what silence means. */
export function kindOf(said?: Kind | boolean, word = process.env.CARD_KIND || undefined): Kind {
  if (word !== undefined && word !== "picture" && word !== "timing") throw new Error(`CARD_KIND is picture or timing, not ${word}`);
  const own = said === true ? "picture" : said === false ? "timing" : said;
  return own === "timing" || word === "timing" ? "timing" : own ?? word ?? "timing";
}

// ---- Locks of the kernel. They end with the process, however it ends. Not one of Node's own constants.
const EXLOCK = 0x20;
/** Opens and locks. Gives null if somebody else has it, or if it isn't there. */
function lock(path: string, more = constants.O_NONBLOCK): number | null {
  if (process.platform !== "darwin") throw new Error("the card's line needs the file locks of macOS");
  try { return openSync(path, constants.O_RDWR | EXLOCK | more); }
  catch (e) { if (["EAGAIN", "ENOENT"].includes(code(e)!)) return null; throw e; }
}
/** Does the work while nobody else decides, or gives undefined if the moment doesn't come. */
function alone<T>(file: string, work: () => T, patience = 2000): T | undefined {
  const path = `${file}.lock`;
  for (const from = Date.now(); Date.now() - from < patience; nap(5)) {
    const held = lock(path, constants.O_NONBLOCK | constants.O_CREAT);
    if (held === null) continue;
    try {
      // Somebody may have removed the file while it was locked: then ours is another one than the next will open.
      let same = false; try { same = statSync(path).ino === fstatSync(held).ino; } catch { /* gone */ }
      if (same) return work();
    } finally { closeSync(held); }
  }
  return undefined;
}

// ---- Files that are there whole or not at all: an old copy takes an empty `running` for a dead one.
const folder = (file: string) => `${file}.pictures`;
function draft(file: string, text: string): string {
  mkdirSync(folder(file), { recursive: true });
  const path = join(folder(file), `draft.${process.pid}`);
  writeFileSync(path, text);
  return path;
}
const replace = (file: string, path: string, text: string) => renameSync(draft(file, text), path);
/** Makes it if it isn't there. */
function make(file: string, path: string, text: string): boolean {
  const from = draft(file, text);
  try { linkSync(from, path); return true; } catch (e) { if (code(e) === "EEXIST") return false; throw e; } finally { rmSync(from, { force: true }); }
}

// ---- The line
let leaves = false;
/** Puts us in the line, or says that we still stand in it. Gives since when. */
export function stand(file: string, kind: Kind, since?: number): number {
  const line = `${file}.line`, own = join(line, String(process.pid));
  mkdirSync(line, { recursive: true });
  let asked = since ?? Date.now();
  if (since === undefined) try { if (Date.now() - statSync(own).mtimeMs < PATIENCE) asked = parseFloat(readFileSync(own, "utf8")) || asked; } catch { /* new */ }
  if (!leaves) { leaves = true; process.on("exit", () => rmSync(own, { force: true })); }
  replace(file, own, `${asked} ${process.argv.slice(2).join(" ")} [${kind}]`);
  return asked;
}
function others(file: string, alive: (pid: number) => boolean): Waits[] {
  const all: Waits[] = [];
  for (const name of readdirSync(`${file}.line`)) {
    const pid = parseInt(name), path = join(`${file}.line`, name);
    if (pid === process.pid) continue;
    try {
      if (!alive(pid) || Date.now() - statSync(path).mtimeMs > PATIENCE) { rmSync(path, { force: true }); continue; }
      // An old copy empties its file for a moment when it asks again.
      let text = readFileSync(path, "utf8"); for (let i = 0; i < 20 && !(parseInt(text) >= 0); i++) { nap(1); text = readFileSync(path, "utf8"); }
      const asked = parseFloat(text), kind = /\[(picture|timing)\]\s*$/.exec(text)?.[1] as Kind | undefined;
      all.push({ pid, asked: asked >= 0 ? asked : 0, kind: kind ?? "timing", text: `${pid}${text.slice(String(asked).length)}, first in the line`, old: !kind });
    } catch { /* just gone */ }
  }
  return all;
}
const before = (a: Waits, b: Waits) => a.asked < b.asked || (a.asked === b.asked && a.pid < b.pid);
const oldest = (all: Waits[]) => all.reduce<Waits | null>((a, b) => (a && before(a, b) ? a : b), null);

/** Whether `me` may begin while `runs` pictures run and no timing does. Gives who goes first otherwise. */
export function decide(me: Waits, line: Waits[], runs: number, state: State, now: number): Waits | "full" | null {
  const older = line.filter((w) => before(w, me)), afterTiming = now - state.timing < PATIENCE;
  if (me.kind === "timing") {
    if (runs) return "full";
    if (older.length) return oldest(older);
    // The last timing has just ended: pictures that wait come first, unless the chief says otherwise.
    const next = oldest(line.filter((w) => w.kind === "picture"));
    return next && me.asked >= WORD && afterTiming && !state.begun ? next : null;
  }
  if (runs >= MOST) return "full";
  const picture = oldest(older.filter((w) => w.kind === "picture"));
  if (picture) return picture;
  const timing = oldest(older); // no picture is older, so this one is first in the whole line
  if (!timing) return null;
  if (timing.asked < WORD) return timing;
  if (afterTiming && state.begun < MOST) return null;
  return runs && now - (state.first[timing.pid] ?? now) < RIPE ? null : timing;
}

// ---- Who runs
let ours: { file: string; path: string; fd: number } | null = null;
/** The pictures that run now. Clears away those that have ended, and says so in `running`. Only inside `alone`. */
function tidy(file: string): string[] {
  const run: string[] = [];
  mkdirSync(folder(file), { recursive: true });
  for (const name of readdirSync(folder(file)).sort()) {
    const path = join(folder(file), name);
    if (name.startsWith("draft.")) { if (!lives(parseInt(name.slice(6)))) rmSync(path, { force: true }); continue; }
    if (!/^\d+\.\d+$/.test(name)) continue;
    const free = lock(path);
    if (free === null) { const text = read(path); if (text !== null) run.push(text); }
    else { rmSync(path, { force: true }); closeSync(free); }
  }
  const text = KEPT + run.join(" | "), now = read(file);
  if (!run.length) { if (now?.startsWith(KEPT)) rmSync(file, { force: true }); }
  else if (now === null) make(file, file, text);
  else if (now.startsWith(KEPT) && now !== text) replace(file, file, text);
  return run;
}
/** A process of its own, which no parent and no group takes along: waits until the picture has ended, however it ended. */
function keeper(file: string, path: string) {
  spawnSync("/bin/sh", ["-c", '"$0" --no-warnings "$1" keep "$2" "$3" </dev/null >/dev/null 2>&1 &', process.execPath, import.meta.filename, file, path], { stdio: "ignore", detached: true, env: { PATH: process.env.PATH } } as object);
}
let nth = 0;
/** Our place among the pictures, locked, with its keeper. Only inside `alone`. */
function open(file: string, own: string) {
  const path = join(folder(file), `${process.pid}.${Date.now()}${nth++}`), from = draft(file, own), fd = lock(from)!;
  renameSync(from, path); // the lock goes with it
  ours = { file, path, fd };
  keeper(file, path);
}
/** Gives back what we hold. */
export function giveBack(file: string) {
  const done = alone(file, () => {
    if (ours?.file === file) { closeSync(ours.fd); ours = null; tidy(file); }
    if (!read(file)?.startsWith(`${process.pid} `)) return true;
    note(file, { timing: Date.now(), begun: 0 });
    rmSync(file, { force: true });
    return true;
  });
  if (!done && read(file)?.startsWith(`${process.pid} `)) rmSync(file, { force: true }); // a picture's keeper does the rest
}
/** The lock of the picture that we run, to hand on to a child: the place then stays taken as long as either lives. */
export const lockOfOurs = () => (ours ? { fd: ours.fd, path: ours.path } : null);

function known(file: string): State {
  try { const s = JSON.parse(readFileSync(`${file}.state`, "utf8")); return { timing: +s.timing || 0, begun: +s.begun || 0, first: s.first ?? {} }; }
  catch { return { timing: 0, begun: MOST, first: {} }; }
}
function note(file: string, change: Partial<State>): State {
  const was = known(file), is = { ...was, ...change };
  if (JSON.stringify(was) !== JSON.stringify(is)) replace(file, `${file}.state`, JSON.stringify(is));
  return is;
}

let oldestSince = 0;
/** Asks for the card. Gives null if we have it now, or who has it or goes first. */
export function ask(file: string, alive: (pid: number) => boolean, kind: Kind): { other: string } | null {
  mkdirSync(dirname(file), { recursive: true });
  if (ours?.file === file) return { other: `${process.pid}, which is this run itself` };
  const asked = stand(file, kind), own = `${process.pid} ${process.argv.slice(2).join(" ")}`;
  const answer = alone(file, () => {
    const run = tidy(file), line = others(file, alive), me: Waits = { pid: process.pid, asked, kind, text: own, old: false }, now = Date.now(), head = oldest([...line, me])!;
    const first: State["first"] = {}, was = known(file).first;
    for (const w of [...line, me]) if (was[w.pid]) first[w.pid] = was[w.pid];
    first[head.pid] ??= now;
    let state = note(file, { first });
    if (head !== me) oldestSince = 0; else oldestSince ||= now;

    // Somebody has it alone, or two films of an old copy share it. Nobody joins those: an old copy gives its place back in
    // steps that leave a gap for a third.
    const has = read(file), second = read(`${file}.2`);
    if (second && alive(parseInt(second))) { note(file, { timing: now, begun: 0 }); return second; }
    if (has !== null && !has.startsWith(KEPT)) {
      const pid = parseInt(has);
      // Empty: an old copy is just writing it.
      let young = false; try { young = !(pid > 0) && now - statSync(file).mtimeMs < 2000; } catch { /* gone */ }
      if (young) return "somebody who begins";
      if (pid > 0 && alive(pid)) { note(file, { timing: now, begun: 0 }); return has; }
      // It is dead. An old copy that found that out a moment ago may be about to remove it, and would remove ours instead. It only
      // does so when nobody stands before it. So the place is only cleared by the first in the line, who has been seen there for a second.
      if (head !== me || (line.some((w) => w.old) && now - oldestSince < 1000)) return `${has}, which has just ended`;
      rmSync(file, { force: true });
    }
    const why = decide(me, line, run.length, state, now);
    if (why) return why === "full" ? read(file) ?? "pictures" : why.text;

    if (kind === "picture") {
      open(file, own);
      if (run.length ? !read(file)?.startsWith(KEPT) : !make(file, file, `${KEPT}${own}`)) { closeSync(ours!.fd); ours = null; tidy(file); return read(file) ?? "somebody who begins"; }
      tidy(file);
    } else if (!make(file, file, own)) return read(file) ?? "somebody who begins";
    // An old film may have seen its partner a moment ago and be about to stand beside it, in `running.2`.
    if (!run.length && line.some((w) => w.old)) {
      nap(30);
      const late = read(`${file}.2`);
      if (late && alive(parseInt(late))) { if (ours) { closeSync(ours.fd); ours = null; tidy(file); } else rmSync(file, { force: true }); return late; }
    }
    note(file, kind === "picture" ? { begun: state.begun + 1 } : { timing: now, begun: 0 });
    rmSync(join(`${file}.line`, String(process.pid)), { force: true });
    oldestSince = 0;
    return null;
  });
  return answer === null ? null : { other: answer ?? "somebody who is just asking" };
}

/** Whether this process has the card, in whichever place. */
export function holds(file: string, holder: number): boolean {
  if (read(file)?.startsWith(`${holder} `)) return true;
  let names: string[]; try { names = readdirSync(folder(file)); } catch { return false; }
  for (const name of names) if (name.startsWith(`${holder}.`)) {
    const path = join(folder(file), name), free = lock(path);
    if (free !== null) closeSync(free); else if (read(path) !== null) return true;
  }
  return false;
}
/** Whether nobody runs but this process and the one that started it. False as well while somebody else is just deciding. */
export function onlyOurs(file: string, alive: (pid: number) => boolean = lives): boolean {
  const ours = [process.pid, process.ppid], strange = (pid: number) => pid > 0 && !ours.includes(pid) && alive(pid);
  if (read(file) === null && !existsSync(folder(file)) && !existsSync(`${file}.2`)) return true;
  return alone(file, () => {
    const pictures = tidy(file).some((own) => !ours.includes(parseInt(own))), has = read(file);
    // An empty one is just being written.
    return !pictures && has !== "" && !(has !== null && !has.startsWith(KEPT) && strange(parseInt(has))) && !strange(parseInt(read(`${file}.2`) ?? ""));
  }) ?? false;
}
/** Whether it has the card to itself: a timing. */
export const hasAlone = (file: string, holder: number) => !!read(file)?.startsWith(`${holder} `);

if (process.argv[1] === import.meta.filename && process.argv[2] === "keep") {
  for (const s of ["SIGTERM", "SIGINT", "SIGHUP"] as const) process.on(s, () => {});
  const [file, path] = process.argv.slice(3) as [string, string], held = lock(path, 0); // waits here
  if (held !== null) closeSync(held);
  alone(file, () => tidy(file), 60_000);
}
