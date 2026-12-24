// Who else draws while we measure? A look before a visit misses whoever begins in the middle of it, and that has
// spoiled three visits. macOS counts the card's time for each program, so each visit is watched from its first second
// to its last, and what others took of the card stands beside it.
import { execFile } from "node:child_process";

/** The card's time in ms that a program has used so far, by its process and by the thing it draws with. */
export type Used = Map<string, { pid: number; name: string; ms: number }>;

/** Reads what `ioreg -c AGXDeviceUserClient` says. One program may hold several clients, and one client several queues. */
export function used(text: string): Used {
  const all: Used = new Map();
  for (const part of text.split(/^\+-o /m).slice(1)) {
    const who = /"IOUserClientCreator" = "pid (\d+), ([^"]*)"/.exec(part), id = /\bid (0x[0-9a-f]+)/.exec(part)?.[1];
    if (!who || !id) continue;
    let ns = 0;
    for (const m of part.matchAll(/"accumulatedGPUTime"=(\d+)/g)) ns += Number(m[1]);
    all.set(id, { pid: Number(who[1]), name: who[2]!, ms: ns / 1e6 });
  }
  return all;
}

/** All processes that come from `root`, from `ps -axo pid=,ppid=,comm=`. Safari's engine is started by the system and not by
 *  whoever asks for it, so Playwright's counts as ours if it wasn't there `before`. */
export function family(text: string, root: number, before: ReadonlySet<number> = new Set()): Set<number> {
  const children = new Map<number, number[]>();
  for (const l of text.trim().split("\n")) { const [pid, parent] = l.trim().split(/\s+/).map(Number) as [number, number]; children.set(parent, [...(children.get(parent) ?? []), pid]); }
  const own = new Set([root]);
  if (before.size) for (const l of text.split("\n")) if (/ms-playwright.*WebKit/.test(l) && !before.has(parseInt(l))) own.add(parseInt(l));
  for (const p of own) for (const c of children.get(p) ?? []) own.add(c);
  return own;
}

/** By this share of a visit's time others may use the card. The window server draws the desktop all the time, so it may do more:
 *  4.8 % while nobody touched this Mac. */
export const MOST = { others: 0.01, desktop: 0.1 };
const DESKTOP = "WindowServer";

/** Adds up what others took between looks. Whoever comes and goes between two looks is missed; whoever ends keeps what was seen. */
export class Others {
  readonly #took = new Map<string, { pid: number; name: string; ms: number }>();
  readonly #own = new Set<number>();
  #before: Used | null = null;
  looks = 0;

  look(now: Used, own: ReadonlySet<number>) {
    this.looks++;
    for (const p of own) this.#own.add(p);
    // A client that is new since the last look has done all its work since then.
    if (this.#before) for (const [id, u] of now) {
      const ms = u.ms - (this.#before.get(id)?.ms ?? 0);
      if (ms > 0) { const key = `${u.pid} ${u.name}`, t = this.#took.get(key) ?? { pid: u.pid, name: u.name, ms: 0 }; t.ms += ms; this.#took.set(key, t); }
    }
    this.#before = now;
  }

  /** What is wrong with a visit of so many ms, or nothing. */
  wrong(ms: number, most = MOST): string[] {
    if (this.looks < 2) return ["nobody could see who else draws"];
    const all = [...this.#took.values()].filter((t) => !this.#own.has(t.pid)).sort((a, b) => b.ms - a.ms);
    const desktop = all.filter((t) => t.name === DESKTOP), rest = all.filter((t) => t.name !== DESKTOP), sum = (l: { ms: number }[]) => l.reduce((s, t) => s + t.ms, 0);
    const say = (l: typeof all, limit: number) => (sum(l) > limit * ms ? [`somebody else drew: ${l.slice(0, 3).map((t) => `${t.name} (${t.pid}) ${t.ms.toFixed(0)} ms`).join(", ")} of the card in ${(ms / 1000).toFixed(0)} s, allowed are ${(limit * ms).toFixed(0)}`] : []);
    return [...say(rest, most.others), ...say(desktop, most.desktop)];
  }
}

const run = (file: string, args: string[]) => new Promise<string>((ok) => execFile(file, args, { encoding: "utf8", maxBuffer: 64 << 20 }, (e, out) => ok(e ? "" : out)));
/** Watches from now on, once a second. The function it gives ends that and says what was wrong. */
export async function watch(root = process.pid, everyMs = 1000): Promise<() => Promise<string[]>> {
  if (process.platform !== "darwin") return async () => [];
  const others = new Others(), from = Date.now(), before = new Set<number>();
  const look = async () => {
    const [clients, tree] = await Promise.all([run("/usr/sbin/ioreg", ["-r", "-d", "1", "-w", "0", "-c", "AGXDeviceUserClient"]), run("/bin/ps", ["-axo", "pid=,ppid=,comm="])]);
    if (clients && tree) others.look(used(clients), family(tree, root, before));
    if (!before.size) for (const l of tree.trim().split("\n")) before.add(parseInt(l));
  };
  await look();
  let ended = false;
  const looking = (async () => { while (!ended) { await new Promise((r) => setTimeout(r, everyMs)); if (!ended) await look(); } })();
  return async () => { ended = true; await looking; await look(); return others.wrong(Date.now() - from); };
}
