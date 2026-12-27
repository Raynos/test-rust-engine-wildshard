// Folders for a moment, in the system's temporary folder.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const mine = new Set<string>();

/** Gone when this process ends, also by an error or a signal. Only a kill -9 leaves it there. */
export function temporary(name: string): string {
  if (!mine.size) {
    process.on("exit", () => {
      // A browser that has just been killed may still write.
      for (const folder of mine) try { rmSync(folder, { recursive: true, force: true, maxRetries: 3 }); } catch { /* the others all the same */ }
    });
    for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) process.on(signal, () => process.exit(130));
  }
  const folder = mkdtempSync(join(tmpdir(), name));
  mine.add(folder);
  return folder;
}
