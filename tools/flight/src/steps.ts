// Says what the tool is doing, and puts a time limit on every wait, so that a run can
// never sit silently. Also keeps two flights from running at once: they'd spoil each other.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

export class Steps {
  /** Everything said, for the report of a run that breaks off. */
  readonly lines: string[] = [];
  #began = Date.now();
  #print: (line: string) => void;
  #every: number;
  constructor(print: (line: string) => void = console.log, everyMs = 10_000) { this.#print = print; this.#every = everyMs; }

  say(line: string) {
    const text = `[${String(Math.round((Date.now() - this.#began) / 1000)).padStart(3)} s] ${line}`;
    this.lines.push(text);
    this.#print(text);
  }

  /** Waits for some work, but not for ever. Quiet work is only named once it takes long. */
  async within<T>(what: string, seconds: number, work: () => Promise<T>, quiet = false): Promise<T> {
    if (!quiet) this.say(what);
    const began = Date.now();
    let limit: NodeJS.Timeout | undefined;
    const still = setInterval(() => this.say(`still waiting: ${what} (${Math.round((Date.now() - began) / 1000)} s, giving up at ${seconds} s)`), this.#every);
    try {
      return await Promise.race([work(), new Promise<never>((_, no) => { limit = setTimeout(() => no(new Error(`gave up after ${seconds} s`)), seconds * 1000); })]);
    } catch (e) {
      const error = e as Error;
      if (!error.message.includes(" [while: ")) error.message += ` [while: ${what}]`;
      throw error;
    } finally { clearInterval(still); clearTimeout(limit); }
  }
}

/** Others than this tool take the place too, so any living process counts. */
const lives = (pid: number) => {
  try { process.kill(pid, 0); return true; }
  catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; }
};

/** Who doesn't ask again for so long has given up, and nobody waits for them. */
const PATIENCE = 20_000;

/** Puts us in the line, or says that we still stand in it. Gives who asked before us, if anybody did. */
function ahead(line: string, alive: (pid: number) => boolean): string | null {
  mkdirSync(line, { recursive: true });
  const own = join(line, String(process.pid));
  let since = Date.now();
  try { if (Date.now() - statSync(own).mtimeMs < PATIENCE) since = parseInt(readFileSync(own, "utf8")) || since; } catch { process.on("exit", () => rmSync(own, { force: true })); }
  writeFileSync(own, `${since} ${process.argv.slice(2).join(" ")}`);
  let first: { since: number; text: string } | null = null;
  for (const name of readdirSync(line)) {
    const pid = parseInt(name), path = join(line, name);
    if (pid === process.pid) continue;
    try {
      if (!alive(pid) || Date.now() - statSync(path).mtimeMs > PATIENCE) { rmSync(path, { force: true }); continue; }
      const text = readFileSync(path, "utf8"), asked = parseInt(text);
      if ((asked < since || (asked === since && pid < process.pid)) && !(first && first.since < asked)) first = { since: asked, text: `${pid}${text.slice(String(asked).length)}, first in the line` };
    } catch { /* just gone */ }
  }
  return first?.text ?? null;
}

const checks = new Set<() => void>();
/** `takeTurn` calls this when the place is ours. If it throws, the place is free for the next. Gives a way to take it back. */
export function atMyTurn(check: () => void): () => void {
  checks.add(check);
  return () => { checks.delete(check); };
}

/** A program that flies several times in a row holds the turn itself and names itself to its children in FLIGHT_TURN.
 *  Only a direct child of the one that really has the turn may fly in it. Pages of `ownServer` are checked here too. */
export function heldByParent(file: string, holder = Number(process.env.FLIGHT_TURN), parent = process.ppid): boolean {
  if (!(holder > 0) || holder !== parent) return false;
  try { if (!readFileSync(file, "utf8").startsWith(`${holder} `)) return false; } catch { return false; }
  for (const check of checks) check();
  return true;
}

/** Written behind the command of a run that lets another of its kind run beside it. */
const SHARES = " [shares the card]";
const read = (file: string) => { try { return readFileSync(file, "utf8"); } catch { return null; } };
const isOurs = (file: string) => !!read(file)?.startsWith(`${process.pid} `);
/** Gives back what we hold. If a second film is still running, the place becomes its own, so that nobody who
 *  wants the card alone (and may only know the first file) comes in beside it. */
function giveBack(file: string, second: string, alive: (pid: number) => boolean) {
  if (isOurs(second)) rmSync(second, { force: true });
  if (!isOurs(file)) return;
  const other = read(second);
  if (other && alive(parseInt(other))) try { renameSync(second, file); return; } catch { /* it has just ended */ }
  rmSync(file, { force: true });
}

/** Gives the place back before the process ends. Whoever goes on after that asks anew, and stands behind all others. */
export function leaveTurn(file: string) { giveBack(file, `${file}.2`, lives); }

/** Takes the place on the card, or says who has it. A place left by a dead run is free. Whoever asks again
 *  and again stands in a line, and gets it in the order of asking. Pages of `ownServer` are checked once more.
 *  With `shares`, two runs that both say so may use the card at the same time, in `<file>` and `<file>.2`; that is
 *  only right for runs whose result doesn't depend on how long anything takes. */
export function takeTurn(file: string, alive: (pid: number) => boolean = lives, shares = false): { other: string } | null {
  mkdirSync(dirname(file), { recursive: true });
  const before = ahead(`${file}.line`, alive), second = `${file}.2`, own = `${process.pid} ${process.argv.slice(2).join(" ")}${shares ? SHARES : ""}`;
  if (before) return { other: before };
  const taken = (place: string) => {
    rmSync(join(`${file}.line`, String(process.pid)), { force: true });
    process.on("exit", () => giveBack(file, second, alive));
    try { for (const check of checks) check(); } catch (e) { rmSync(place, { force: true }); throw e; }
    return null;
  };
  const beside = read(second);
  if (beside && !alive(parseInt(beside))) rmSync(second, { force: true });
  else if (beside && !shares) return { other: beside };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      writeFileSync(file, own, { flag: "wx" });
      return taken(file);
    } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; }
    let text = "";
    try { text = readFileSync(file, "utf8"); } catch { continue; }
    const pid = parseInt(text);
    if (pid > 0 && alive(pid)) {
      if (!shares || !text.endsWith(SHARES)) return { other: text };
      try { writeFileSync(second, own, { flag: "wx" }); } catch { return { other: read(second) ?? text }; }
      // If the first is killed, nobody hands its place on: then we take it ourselves.
      setInterval(() => { const first = read(file); if (isOurs(second) && !(first && alive(parseInt(first)))) try { renameSync(second, file); } catch { /* next time */ } }, 500).unref();
      return taken(second);
    }
    rmSync(file, { force: true });
  }
  return { other: "unknown" };
}
