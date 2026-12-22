// Says what the tool is doing, and puts a time limit on every wait, so that a run can
// never sit silently. Also keeps two flights from running at once: they'd spoil each other.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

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

/** Takes the only place there is, or says who has it. A place left by a dead run is free. */
export function takeTurn(file: string, alive: (pid: number) => boolean = lives): { other: string } | null {
  mkdirSync(dirname(file), { recursive: true });
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      writeFileSync(file, `${process.pid} ${process.argv.slice(2).join(" ")}`, { flag: "wx" });
      process.on("exit", () => { try { if (readFileSync(file, "utf8").startsWith(`${process.pid} `)) rmSync(file); } catch { /* gone already */ } });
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
