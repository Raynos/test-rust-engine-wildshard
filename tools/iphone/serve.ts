// Hands the built page and the world's files to a phone: our own server on this Mac, and in front of it a Cloudflare
// quick tunnel, because WebGPU and shared memory need https. The server gives out these two folders and nothing else.
//
//   node tools/iphone/serve.ts [--dir dist] [--data out/world] [--port 8390]     stays until Ctrl-C, or until it is told to stop
//   node tools/iphone/serve.ts --stop
//
// Keep it running between builds: the page keeps the world on the phone by its address, and a new tunnel has a new
// address, so the phone would download everything again. Each build is served as soon as it is in the folder.
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

const ROOT = resolve(import.meta.dirname, "../.."), NOTE = join(ROOT, "out/iphone/served.json");
export interface Served { origin: string; port: number; pid: number }

/** What is being served now, or null. */
export function served(): Served | null {
  try {
    const s = JSON.parse(readFileSync(NOTE, "utf8")) as Served;
    process.kill(s.pid, 0);
    return s;
  } catch { return null; }
}

if (import.meta.main) {
  const { values: o } = parseArgs({ options: { dir: { type: "string", default: "dist" }, data: { type: "string", default: "out/world" }, port: { type: "string", default: "8390" }, stop: { type: "boolean" } } });
  const now = served();
  if (o.stop) {
    if (now) process.kill(now.pid, "SIGTERM");
    console.log(now ? "stopped" : "nothing was served");
    process.exit(0);
  }
  if (now) throw new Error(`already served at ${now.origin}`);
  const port = Number(o.port), target = resolve(ROOT, process.env.CARGO_TARGET_DIR ?? "target-gpu"), server = join(target, "release/server");
  for (const need of [server, resolve(ROOT, o.dir, "index.html"), resolve(ROOT, o.data, "world.wsworld")]) if (!existsSync(need)) throw new Error(`${need} is missing`);
  // Never in front of somebody else's program.
  await new Promise<void>((ok, no) => { const s = createServer(); s.once("error", no); s.listen(port, "127.0.0.1", () => s.close(() => ok())); });

  const ours: ChildProcess[] = [];
  const stop = (code: number) => {
    for (const c of ours) c.kill("SIGTERM");
    rmSync(NOTE, { force: true });
    process.exit(code);
  };
  process.on("SIGINT", () => stop(0)).on("SIGTERM", () => stop(0));
  const start = (name: string, args: string[]) => {
    const c = spawn(name, args, { cwd: ROOT, stdio: ["ignore", "ignore", "pipe"] });
    c.on("exit", (code) => { console.error(`${name} ended (${code})`); stop(1); }).on("error", (e) => { console.error(String(e)); stop(1); });
    ours.push(c);
    return c;
  };
  start(server, ["--dir", resolve(ROOT, o.dir), "--data", resolve(ROOT, o.data), "--port", String(port), "--alone", "yes"]).stderr!.resume();
  // The server only answers who asks for this computer, so the tunnel says that name.
  const tunnel = start("cloudflared", ["tunnel", "--no-autoupdate", "--http-host-header", `127.0.0.1:${port}`, "--url", `http://127.0.0.1:${port}`]);
  const origin = await new Promise<string>((ok) => createInterface({ input: tunnel.stderr! }).on("line", (l) => { const at = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(l); if (at) ok(at[0]); }));
  tunnel.stderr!.resume();
  // A new name takes some seconds, and this Mac's own look-up may go on denying it for minutes. The phone asks another
  // one, so ask past it.
  const host = origin.slice("https://".length);
  const answers = () => {
    const ip = /^[\d.]+$/m.exec(spawnSync("dig", ["+short", "+time=2", "+tries=1", "@1.1.1.1", host], { encoding: "utf8" }).stdout)?.[0];
    return !!ip && spawnSync("curl", ["-sf", "-o", "/dev/null", "--max-time", "5", "--resolve", `${host}:443:${ip}`, `${origin}/`]).status === 0;
  };
  for (let i = 0; !answers(); i++) {
    if (i > 40) { console.error("the tunnel doesn't answer"); stop(1); }
    await sleep(1500);
  }
  mkdirSync(dirname(NOTE), { recursive: true });
  writeFileSync(NOTE, JSON.stringify({ origin, port, pid: process.pid } satisfies Served));
  console.log(`served at ${origin}`);
}
