// What the page's process and the graphics process of an iPhone's Safari hold, twice a second, and why iOS ended one.
// `physFootprint` is the number that iOS itself compares with its limit. Read over the cable by pymobiledevice3 and
// libimobiledevice, so the page does nothing for it.
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

export interface Sample { at: number; pid: number; mb: number }
export interface Memory { page: Sample[]; card: Sample[]; said: string[] }
const NAMES = { page: "com.apple.WebKit.WebContent", card: "com.apple.WebKit.GPU" } as const;
/** Of the phone's log only these lines are looked at, and nothing else of it is kept. */
const TELLS = /^(?!.*Set jetsam priority)(?=.*com\.apple\.WebKit).*(?:mem(?:ory)? limit|memorystatus|jetsam|crash|killed)/i;

/** iOS ends a process of Safari's that passed its limit. (It also ends idle ones, which is nobody's loss.) */
const KILLS = /memorystatus: killing process \d+ \[com\.apple\.WebKit\.(WebContent|GPU)\]/;

/** A spare process of Safari's never holds as much as a page that has begun. */
const SPARE_MB = 60;

/** Only what the page itself held, in order of time. Until it has begun nobody knows which process is its own. */
export function ours(all: Sample[]): Sample[] {
  const big = new Set(all.filter((s) => s.mb > SPARE_MB).map((s) => s.pid));
  return all.filter((s) => !big.size || big.has(s.pid)).sort((a, b) => a.at - b.at);
}

export function watchMemory(udid: string, out: string, seconds: number, onKill: (why: string) => void) {
  const kids: ChildProcess[] = [], said: string[] = [], file = (key: string) => join(out, `memory-${key}.jsonl`);
  // Safari starts a spare process for the next page whenever it likes. The newest is then the spare and the oldest ours,
  // and after a reload it can be the other way round. So both are read, and `ours` says which is the page.
  for (const [key, name, which] of [["page", NAMES.page, "last"], ["page-oldest", NAMES.page, "first"], ["card", NAMES.card, "last"]] as const) {
    kids.push(spawn("uvx", ["--python", ">=3.11", "--from", "pymobiledevice3", "pymobiledevice3", "developer", "dvt", "sysmon", "process", "monitor", "process",
      "--filter", `name=${name}`, "--key", "name", "--key", "pid", "--key", "physFootprint", "--choose", which, "--keep-monitoring", "--interval", "500",
      "--duration", String(seconds * 1000), "--output", file(key), "--udid", udid], { stdio: "ignore" }));
  }
  const log = spawn("idevicesyslog", ["-u", udid], { stdio: ["ignore", "pipe", "ignore"] });
  createInterface({ input: log.stdout }).on("line", (l) => {
    if (!TELLS.test(l)) return;
    if (said.length < 200) said.push(l.replace(/^(\S+\s+\S+\s+\S+)\s+\S*\s/, "$1 ").slice(0, 300));
    const kill = KILLS.exec(l);
    if (kill) onKill(`iOS killed ${kill[1] === "GPU" ? "the graphics process" : "the page"} for its memory`);
  });
  kids.push(log);
  const read = (file: string): Sample[] => {
    let text = "";
    try { text = readFileSync(file, "utf8"); } catch { return []; }
    return text.split("\n").flatMap((line) => {
      try {
        const o = JSON.parse(line), at = Date.parse(o.timestamp), bytes = Number(o.physFootprint);
        return Number.isFinite(at) && o.physFootprint !== null && Number.isFinite(bytes) ? [{ at, pid: Number(o.pid), mb: bytes / 1e6 }] : [];
      } catch { return []; }   // the last line may be half written
    });
  };
  return {
    now: (): Memory => ({ page: ours([...read(file("page")), ...read(file("page-oldest"))]), card: read(file("card")), said }),
    async stop(): Promise<Memory> {
      await Promise.all(kids.map((k) => new Promise<void>((ok) => {
        if (k.exitCode !== null || k.signalCode !== null) return ok();
        const hard = setTimeout(() => k.kill("SIGKILL"), 5000);
        k.once("exit", () => { clearTimeout(hard); ok(); });
        k.kill("SIGINT");
      })));
      return this.now();
    },
  };
}

/** iOS's own reports of what it ended for want of memory since then. They stay on the phone; of the copy only the
 *  lines about Safari's processes are kept, because it names all other apps too. */
export function ended(udid: string, since: number): string[] {
  const dir = mkdtempSync(join(tmpdir(), "ended-"));
  try {
    spawnSync("idevicecrashreport", ["-k", "-f", "JetsamEvent", "-u", udid, dir], { stdio: "ignore", timeout: 30_000 });
    return readdirSync(dir, { recursive: true }).map(String).filter((n) => /JetsamEvent.*\.ips$/.test(n)).flatMap((n) => {
      try {
        const text = readFileSync(join(dir, n), "utf8"), o = JSON.parse(text.slice(text.indexOf("\n{") + 1));
        if (!(Date.parse(o.date) >= since)) return [];
        const mb = (pages: number) => Math.round(pages * (o.memoryStatus?.pageSize ?? 16384) / 1e6);
        return (o.processes ?? []).filter((p: any) => p.reason && /WebKit|MobileSafari/.test(p.name)).map((p: any) => `${o.date}: iOS ended ${p.name} at ${mb(p.rpages)} MB (most ever ${mb(p.lifetimeMax ?? 0)}): ${p.reason}`);
      } catch { return []; }
    });
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
