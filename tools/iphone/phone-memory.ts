// What the page's process and the graphics process of an iPhone's Safari hold, every two seconds, and why iOS ended one.
// `physFootprint` is the number that iOS itself compares with its limit. Read over the cable by pymobiledevice3 and
// libimobiledevice, so the page does nothing for it.
import { type ChildProcess, execFile, spawn, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

/** `cpu`: percent of one core that the process takes, all of its threads together. */
export interface Sample { at: number; pid: number; mb: number; cpu?: number }
/** How busy the graphics chip is, in percent, once a second. */
export interface Busy { at: number; chip: number; tiler: number; shown: number }
/** What the whole phone takes, in watts, its screen too, and what goes into its battery. The phone says so every 20 s.
 *  `hot`: for so many seconds it has charged less because of its heat. It doesn't tell its temperature any more. */
export interface Power { at: number; load: number; battery: number; hot: number; charge: number }
export interface Memory { page: Sample[]; card: Sample[]; said: string[]; busy: Busy[]; power: Power[] }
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

/** Only these numbers are taken out of its answer, which names the phone too. */
export function readPower(udid: string): Promise<Power | undefined> {
  return new Promise((ok) => execFile("idevicediagnostics", ["-u", udid, "ioregentry", "AppleSmartBattery"], { timeout: 8000, maxBuffer: 1 << 24 }, (_, text) => {
    const n = (key: string) => Number(new RegExp(`<key>${key}</key>\\s*<integer>(\\d+)</integer>`).exec(text ?? "")?.[1] ?? NaN);
    // A number below nothing comes as 2^64 less so much.
    const signed = (v: number) => (v > 2 ** 63 ? v - 2 ** 64 : v), at = n("UpdateTime") * 1000;
    ok(Number.isFinite(at) ? { at, load: n("SystemLoad") / 1000, battery: signed(n("BatteryPower")) / 1000, hot: n("TimeChargingThermallyLimited"), charge: n("CurrentCapacity") } : undefined);
  }));
}

export function watchMemory(udid: string, out: string, seconds: number, onKill: (why: string) => void) {
  const kids: ChildProcess[] = [], said: string[] = [], file = (key: string) => join(out, `memory-${key}.jsonl`);
  // Safari starts a spare process for the next page whenever it likes. The newest is then the spare and the oldest ours,
  // and after a reload it can be the other way round. So both are read, and `ours` says which is the page.
  for (const [key, name, which] of [["page", NAMES.page, "last"], ["page-oldest", NAMES.page, "first"], ["card", NAMES.card, "last"]] as const) {
    kids.push(spawn("uvx", ["--python", ">=3.11", "--from", "pymobiledevice3", "pymobiledevice3", "developer", "dvt", "sysmon", "process", "monitor", "process",
      "--filter", `name=${name}`, "--key", "name", "--key", "pid", "--key", "physFootprint", "--key", "cpuUsage", "--choose", which, "--keep-monitoring", "--interval", "2000",
      "--duration", String(seconds * 1000), "--output", file(key), "--udid", udid], { stdio: "ignore" }));
  }
  const busy: Busy[] = [];
  const chip = spawn("uvx", ["--python", ">=3.11", "--from", "pymobiledevice3", "pymobiledevice3", "developer", "dvt", "graphics", "--udid", udid], { stdio: ["ignore", "pipe", "ignore"] });
  createInterface({ input: chip.stdout }).on("line", (l) => {
    try {
      const o = JSON.parse(l);
      // The first line is about the time before anybody asked.
      if (o["Device Utilization %"] !== undefined) busy.push({ at: Date.now(), chip: o["Device Utilization %"], tiler: o["Tiler Utilization %"], shown: o.CoreAnimationFramesPerSecond });
    } catch { /* not one of its samples */ }
  });
  kids.push(chip);
  const power: Power[] = [];
  const look = () => void readPower(udid).then((p) => { if (p && p.at !== power.at(-1)?.at) power.push(p); });
  look();
  const looks = setInterval(look, 10_000);
  const log = spawn("idevicesyslog", ["-u", udid], { stdio: ["ignore", "pipe", "ignore"] });
  createInterface({ input: log.stdout }).on("line", (l) => {
    if (!TELLS.test(l)) return;
    if (said.length < 200) said.push(l.replace(/^(\S+\s+\S+\s+\S+)\s+\S*\s/, "$1 ").slice(0, 300));
    const kill = KILLS.exec(l);
    if (kill) onKill(`iOS killed ${kill[1] === "GPU" ? "the graphics process" : "the page"} for its memory`);
  });
  kids.push(log);
  // They would go on for ever if this run is stopped from outside, and each takes the phone a part of a processor core: one left behind took
  // a third of the pictures for an hour.
  const sweep = () => { for (const kid of kids) kid.kill("SIGINT"); };
  process.once("exit", sweep);
  for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]] as const) process.once(signal, () => { sweep(); process.exit(code); });
  const read = (file: string): Sample[] => {
    let text = "";
    try { text = readFileSync(file, "utf8"); } catch { return []; }
    return text.split("\n").flatMap((line) => {
      try {
        const o = JSON.parse(line), at = Date.parse(o.timestamp), bytes = Number(o.physFootprint);
        return Number.isFinite(at) && o.physFootprint !== null && Number.isFinite(bytes) ? [{ at, pid: Number(o.pid), mb: bytes / 1e6, cpu: Number(o.cpuUsage) }] : [];
      } catch { return []; }   // the last line may be half written
    });
  };
  return {
    now: (): Memory => ({ page: ours([...read(file("page")), ...read(file("page-oldest"))]), card: read(file("card")), said, busy: busy.slice(1), power }),
    async stop(): Promise<Memory> {
      clearInterval(looks);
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
