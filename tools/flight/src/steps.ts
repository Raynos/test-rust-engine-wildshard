// Says what the tool is doing, and puts a time limit on every wait, so that a run can
// never sit silently. Also hands out the graphics card (card.ts): pictures side by side, timings alone.
import { ask, giveBack, hasAlone, holds, type Kind, kindOf, lives } from "./card.ts";

export type { Kind };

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

const checks = new Set<() => void>();
/** `takeTurn` calls this when the place is ours. If it throws, the place is free for the next. Gives a way to take it back. */
export function atMyTurn(check: () => void): () => void {
  checks.add(check);
  return () => { checks.delete(check); };
}

/** A program that flies several times in a row holds the turn itself and names itself to its children in FLIGHT_TURN.
 *  Only a direct child of the one that really has the turn may fly in it. Pages of `ownServer` are checked here too. */
export function heldByParent(file: string, holder = Number(process.env.FLIGHT_TURN), parent = process.ppid): boolean {
  if (!(holder > 0) || holder !== parent || !holds(file, holder)) return false;
  for (const check of checks) check();
  return true;
}

const given = new Set<string>();
/** Takes the place on the card, or says who has it. A place left by a dead run is free. Whoever asks again
 *  and again stands in a line, and gets it in the order of asking. Pages of `ownServer` are checked once more.
 *
 *  A "picture" runs beside two others; that is only right for runs whose result doesn't depend on how long anything takes
 *  or how much memory there is. A "timing" has the card alone. Who says nothing is a timing, unless CARD_KIND says picture; and
 *  CARD_KIND=timing makes a timing of a picture.
 *
 *  A direct child of the one that has the turn flies in that turn, and gives nothing back: it would wait for its own parent, and
 *  its parent for it. A timing can't do that in a picture's turn, where others draw beside it, so that is an error. (`true` and `false` are what this was called before: shares the card or not.) */
export function takeTurn(file: string, alive: (pid: number) => boolean = lives, kind?: Kind | boolean): { other: string } | null {
  const own = kindOf(kind);
  if (heldByParent(file)) {
    if (own === "timing" && (process.env.CARD_KIND === "picture" || !hasAlone(file, process.ppid))) throw new Error("this is a timing, but it was started in a picture's turn, where others draw beside it: start it with turn.ts timing");
    return null;
  }
  const busy = ask(file, alive, own);
  if (busy) return busy;
  if (!given.has(file)) { given.add(file); process.on("exit", () => giveBack(file)); }
  try { for (const check of checks) check(); } catch (e) { giveBack(file); throw e; }
  return null;
}
