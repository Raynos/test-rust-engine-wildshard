// Every run writes a folder with its time as its name, and nobody ever looked at the old ones again: 5 GB had piled up. So whoever makes a
// new one clears away all but the newest. Only folders whose name is exactly such a time go. What has a name from a person stays, and so do
// `running` and all that belongs to it, `bin`, files, and links.
import { mkdirSync, readdirSync, rmSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { onlyOurs } from "./card.ts";
import { oneLine } from "./steps.ts";

/** So many runs stay, the new one among them. */
export const KEPT = 10;

export const nameOf = (when: Date) => when.toISOString().slice(0, 19).replaceAll(":", "-");
/** Whether a folder has a name that `nameOf` gives, of a day and a time that exist. */
export function isRun(name: string): boolean {
  const [, day, h, m, s] = /^(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)$/.exec(name) ?? [];
  const when = new Date(`${day}T${h}:${m}:${s}Z`);
  return !Number.isNaN(when.getTime()) && nameOf(when) === name;
}

/** Clears away the oldest runs in this folder and gives their names. `mine`: the name of the run that begins now, there already or not.
 *  `line`: the card's place. While anybody but this process and its parent has the card, nothing goes: it may be writing. Nor does a folder that the command names. */
export function clearAway(out: string, mine: string, line: string, said: readonly string[] = process.argv.slice(2)): string[] {
  let there: string[];
  try { there = readdirSync(out, { withFileTypes: true }).filter((f) => f.isDirectory() && f.name !== mine && isRun(f.name)).map((f) => f.name).sort().reverse(); } catch { return []; }
  const named = (name: string) => said.some((word) => word.split(/[=,]/).some((path) => `${resolve(path)}/`.startsWith(`${resolve(out, name)}/`)));
  const old = there.slice(KEPT - 1).filter((name) => !named(name));
  // Looked up after the list was made: a run that begins from now on has a folder that isn't on it.
  if (!old.length || !onlyOurs(oneLine(line))) return [];
  for (const name of old) rmSync(join(out, name), { recursive: true, force: true });
  return old;
}

/** A new run's folder in this one, with room made for it. */
export function runFolder(out: string, line: string, name = nameOf(new Date())): string {
  const folder = join(out, name);
  mkdirSync(folder, { recursive: true });
  clearAway(out, basename(folder), line);
  return folder;
}
