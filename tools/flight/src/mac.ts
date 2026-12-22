// The state of the Mac: is it fit to measure on, and how busy was it?
import { execFile, execFileSync } from "node:child_process";
import os from "node:os";

const run = (cmd: string, args: string[], timeout = 15_000) => new Promise<string>((resolve) => {
  execFile(cmd, args, { encoding: "utf8", timeout, killSignal: "SIGKILL", maxBuffer: 1e8 }, (_, out) => resolve(out ?? ""));
});

export interface Screen { x: number; y: number; w: number; h: number; scale: number; refreshHz: number; maxHz: number }
export interface Desk {
  screens: Screen[];
  lowPower: boolean;
  thermal: number;               // 0 normal, 1 fair, 2 serious, 3 critical
  /** Of our window: how much is under other windows, 0 to 1. Null when it isn't on the screen. */
  covered: number | null;
  coveredBy: string[];
  /** The app whose window is in front of all others. */
  front: string;
  /** The screen our window is on. */
  screen: Screen | null;
}

const DESK = `
ObjC.import('AppKit'); ObjC.import('CoreGraphics');
function run(argv) {
  const screens = $.NSScreen.screens.js, top = screens[0].frame.size.height;
  const info = $.NSProcessInfo.processInfo;
  const list = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(1 | 16, 0)));
  return JSON.stringify({
    lowPower: !!info.isLowPowerModeEnabled, thermal: Number(info.thermalState),
    screens: screens.map(s => { const f = s.frame, id = ObjC.unwrap(s.deviceDescription.objectForKey('NSScreenNumber'));
      return { x: f.origin.x, y: top - f.origin.y - f.size.height, w: f.size.width, h: f.size.height, scale: s.backingScaleFactor,
               maxHz: Number(s.maximumFramesPerSecond), refreshHz: $.CGDisplayModeGetRefreshRate($.CGDisplayCopyDisplayMode(id)) }; }),
    windows: list.map(w => ({ pid: w.kCGWindowOwnerPID, owner: w.kCGWindowOwnerName, layer: w.kCGWindowLayer, alpha: w.kCGWindowAlpha,
      x: w.kCGWindowBounds.X, y: w.kCGWindowBounds.Y, w: w.kCGWindowBounds.Width, h: w.kCGWindowBounds.Height })) });
}`;

export interface WindowInfo { pid: number; owner: string; layer: number; alpha: number; x: number; y: number; w: number; h: number }

/** Windows come front to back. The Dock and menu bar own layers 20 and up. */
export function coverage(windows: WindowInfo[], pid: number): { ours: WindowInfo | null; covered: number | null; coveredBy: string[] } {
  const area = (w: WindowInfo) => w.w * w.h;
  const mine = windows.filter((w) => w.pid === pid && w.layer === 0);
  const ours = mine.sort((a, b) => area(b) - area(a))[0] ?? null;
  if (!ours) return { ours: null, covered: null, coveredBy: [] };
  const above = windows.slice(0, windows.indexOf(ours)).filter((w) => w.pid !== pid && w.layer >= 0 && w.layer < 20 && w.alpha > 0.02
    && w.x < ours.x + ours.w && w.x + w.w > ours.x && w.y < ours.y + ours.h && w.y + w.h > ours.y);
  const N = 40;                          // a grid of points is exact enough, overlaps and all
  let hit = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = ours.x + ((i + 0.5) / N) * ours.w, y = ours.y + ((j + 0.5) / N) * ours.h;
    if (above.some((w) => x >= w.x && x < w.x + w.w && y >= w.y && y < w.y + w.h)) hit++;
  }
  return { ours, covered: hit / (N * N), coveredBy: [...new Set(above.map((w) => w.owner))] };
}

export async function desk(pid: number): Promise<Desk> {
  const text = await run("osascript", ["-l", "JavaScript", "-e", DESK]);
  if (!text.trim()) throw new Error("macOS did not say what is on the screen");
  const d = JSON.parse(text);
  const { ours, covered, coveredBy } = coverage(d.windows, pid);
  const inside = (s: Screen, x: number, y: number) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h;
  return {
    screens: d.screens, lowPower: d.lowPower, thermal: d.thermal, covered, coveredBy, front: d.windows.find((w: WindowInfo) => w.layer === 0)?.owner ?? "nothing",
    screen: ours ? d.screens.find((s: Screen) => inside(s, ours.x + ours.w / 2, ours.y + ours.h / 2)) ?? null : null,
  };
}

export function onMainsPower(): boolean {
  return /AC Power/.test(execFileSync("pmset", ["-g", "batt"], { encoding: "utf8", timeout: 15_000, killSignal: "SIGKILL" }).split("\n")[0]);
}

export interface LoadSample { at: number; load1: number; cpuBusy: number; gpuBusy: number | null; top: { cpu: number; name: string; pid: number }[] }

/** How busy the Mac is. cpuBusy is the share of all cores since the last call. */
export class LoadMeter {
  #last = os.cpus();
  async sample(at: number): Promise<LoadSample> {
    const now = os.cpus();
    let busy = 0, all = 0;
    now.forEach((c, i) => {
      const a = c.times, b = this.#last[i].times, idle = a.idle - b.idle;
      const total = a.user + a.nice + a.sys + a.irq + a.idle - b.user - b.nice - b.sys - b.irq - b.idle;
      busy += total - idle; all += total;
    });
    this.#last = now;
    const [ps, io] = await Promise.all([
      run("ps", ["-Ao", "pid=,pcpu=,comm=", "-r"]),
      run("ioreg", ["-r", "-d", "1", "-w", "0", "-c", "IOAccelerator"]),
    ]);
    const top = ps.split("\n").slice(0, 8).map((l) => l.trim().match(/^(\d+)\s+([\d.]+)\s+(.*)$/)).filter((m) => m !== null)
      .map((m) => ({ pid: +m[1], cpu: +m[2], name: m[3].split("/").at(-1)! }));
    const gpu = io.match(/"Device Utilization %"=(\d+)/);
    return { at, load1: os.loadavg()[0], cpuBusy: all ? busy / all : 0, gpuBusy: gpu ? +gpu[1] / 100 : null, top };
  }
}
export const CORES = os.cpus().length;
