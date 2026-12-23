// A page of our own to measure, and proof that it is ours. Several agents serve builds on this Mac at once:
// a server that doesn't get its port ends, and whoever holds the port answers with another build.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { atMyTurn } from "./steps.ts";

export interface Own {
  /** The folder that web/build.sh wrote. */
  build: string;
  /** The folder with the worlds. */
  data: string;
  /** The worlds that will be opened, by name: "world" for world.wsworld. */
  worlds: string[];
  /** The server's program, if not the one in target/release. */
  server?: string;
}

const SERVER = join(import.meta.dirname, "../../../target/release/server");
const sum = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex").slice(0, 12);

/** Compares what an address serves with files on disk, whose checksums are taken when this is made. */
export function proof(url: string, files: [path: string, file: string][]): () => void {
  const known = files.map(([path, file]) => ({ path, file, was: sum(readFileSync(file)) }));
  return () => {
    for (const { path, file, was } of known) {
      if (sum(readFileSync(file)) !== was) throw new Error(`${file} has changed since the server was started: start again`);
      let got: string;
      try { got = sum(execFileSync("curl", ["-sf", "-m", "30", url + path], { maxBuffer: 1 << 30 })); }
      catch { throw new Error(`${url}${path} isn't served, so this is not our page`); }
      if (got !== was) throw new Error(`${url}${path} is ${got}, but ${file} is ${was}: this is somebody else's page`);
    }
  };
}

/** Serves a build on a port that the system picks, until this process ends. It compares build and worlds with
 *  the files on disk now, and `takeTurn` does it again when the turn comes. Throws if they differ. */
export async function ownServer({ build, data, worlds, server = SERVER }: Own): Promise<{ url: string; close: () => void }> {
  if (!existsSync(server)) throw new Error(`${server} isn't there: build it with cargo build --release -p server, or say where it is`);
  const child = spawn(server, ["--port", "0", "--dir", build, "--data", data], { stdio: ["ignore", "pipe", "inherit"] });
  const kill = () => { child.kill(); };
  process.on("exit", kill);
  const url = await new Promise<string>((ok, no) => {
    let said = "";
    child.once("error", no);
    child.once("exit", (code) => no(new Error(`the server ended at once (${code})`)));
    child.stdout.on("data", (d) => {
      said += d;
      const end = said.indexOf("\n");
      if (end > 0) ok(said.slice(0, end));
    });
  });
  // It must not keep this process from ending.
  child.unref();
  (child.stdout as unknown as { unref(): void }).unref();
  const page: [string, string][] = ["client_bg.wasm", "client.js"].map((f) => [f, join(build, f)]);
  const files: [string, string][] = worlds.map((w) => [`data/${w}.wsworld`, join(data, `${w}.wsworld`)]);
  try {
    const check = proof(url, [...page, ...files]);
    check();
    const forget = atMyTurn(check);
    return { url, close: () => { forget(); process.off("exit", kill); kill(); } };
  } catch (e) { kill(); throw e; }
}

/** The world an address names, or undefined. In a series a scenario may follow it: `?world=world#corner-dive`. */
export function worldIn(address: string): string | undefined {
  return new URLSearchParams(address.split("#")[0].split("?")[1] ?? "").get("world") || undefined;
}
