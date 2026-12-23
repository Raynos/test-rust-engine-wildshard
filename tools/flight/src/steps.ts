// Says what the tool is doing, and puts a time limit on every wait, so that a run can
// never sit silently. Also keeps two flights from running at once: they'd spoil each other.
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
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

/** Takes the only place there is, or says who has it. A place left by a dead run is free. Whoever asks again
 *  and again stands in a line, and gets it in the order of asking. Pages of `ownServer` are checked once more. */
export function takeTurn(file: string, alive: (pid: number) => boolean = lives): { other: string } | null {
  mkdirSync(dirname(file), { recursive: true });
  const before = ahead(`${file}.line`, alive);
  if (before) return { other: before };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      writeFileSync(file, `${process.pid} ${process.argv.slice(2).join(" ")}`, { flag: "wx" });
      rmSync(join(`${file}.line`, String(process.pid)), { force: true });
      process.on("exit", () => { try { if (readFileSync(file, "utf8").startsWith(`${process.pid} `)) rmSync(file); } catch { /* gone already */ } });
      try { for (const check of checks) check(); } catch (e) { rmSync(file, { force: true }); throw e; }
      return null;
    } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e; }
    let text = "";
    try { text = readFileSync(file, "utf8"); } catch { continue; }
    const pid = parseInt(text);
    if (pid > 0 && alive(pid)) return { other: text };
    rmSync(file, { force: true });
  }
  return { other: "unknown" };
}
