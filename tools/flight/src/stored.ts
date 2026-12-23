// What a page keeps on the player's disk, read from outside: the folders of the profile that hold a page's own
// files (OPFS), its databases and the browser's cache of what was downloaded. navigator.storage.estimate() is asked
// too, but it leaves out that last cache, and a page could be told a rounded number.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** Folders under Default/ in Chrome's profile, by what they are. */
const STORES: Record<string, string[]> = {
  "the page's own files": ["File System", "Storage", "blob_storage"], databases: ["IndexedDB", "Local Storage", "Session Storage"],
  "the browser's cache": ["Cache", "Code Cache"], "the service worker's cache": ["Service Worker"],
};

/** Bytes really taken on disk, so a file full of holes counts what it takes. A file that goes away meanwhile is nothing. */
export function taken(path: string): number {
  try {
    const s = statSync(path);
    if (!s.isDirectory()) return s.blocks * 512;
    return readdirSync(path).reduce((sum, name) => sum + taken(join(path, name)), 0);
  } catch { return 0; }
}
export interface Stored { /** By kind of store. */ parts: Record<string, number>; all: number }
export function storedIn(profile: string): Stored {
  statSync(join(profile, "Default"));   // without the profile everything would read as nothing kept
  const parts = Object.fromEntries(Object.entries(STORES).map(([name, folders]) => [name, folders.reduce((sum, f) => sum + taken(join(profile, "Default", f)), 0)]));
  return { parts, all: Object.values(parts).reduce((a, b) => a + b, 0) };
}

/** One look: seconds since the page was opened; bytes on disk that weren't there before, and how many of them are the
 *  browser's own cache; what the browser tells the page (null: it didn't answer); bytes downloaded so far. */
export interface Look { at: number; disk: number; cache?: number; told: number | null; came: number }
export const keptAt = (l: Look) => Math.max(l.disk, l.told ?? 0);
export const mostKept = (looks: Look[]) => looks.reduce((most, l) => Math.max(most, keptAt(l)), 0);
/** The fullest moment in two parts, so that a big cache of the browser isn't taken for a store of the page that grows. */
export function apart(looks: Look[]): { own: number; cache: number } | null {
  const l = looks.reduce<Look | null>((most, x) => (most && keptAt(most) >= keptAt(x) ? most : x), null);
  return l?.cache === undefined ? null : { own: l.disk - l.cache, cache: l.cache };
}
