// Versioned localStorage save. Systems register a section; the whole game saves as one blob.
// Never throws: storage may be missing (private mode, node), full, or hold corrupt/old data.
//
// The envelope (docs/SAVES.md): { v: SAVE_VERSION, world: <world stamp>, savedAt, sections }.
// `world` is the fingerprint of the solid world the save was written in (core/worldStamp.ts),
// set once at boot by setWorldStamp() before loadGame(). A section that stores a place in the
// world (the owned camel, the Sleeper's stride) only trusts coordinates when the stamp matches.
// A reached, named rest can resolve against the current world. Leave newer versions untouched.
// Keys this room wrote before the envelope are removed on first storage access (LEGACY_KEYS).

import { G } from '../core/g.ts';

export interface LoadContext {
  /** The save was written in the world that was just built (same world stamp): saved places may be
   *  used (still checked for open ground). False: preserve progress and re-resolve authored stops. */
  sameWorld: boolean;
}

export interface SaveHandler {
  save(): unknown;
  load(data: unknown, ctx: LoadContext): void;
  /** Called by newGame() (and when a section is missing from a loaded save, if provided). */
  reset?(): void;
}

export const SAVE_KEY = 'signal-dunes.save.v2';
/** Bump when the shape of `sections` changes; add a step to migrate() or older files are dropped. */
export const SAVE_VERSION = 3;
/** Keys older builds wrote that hold progress or places, removed once before anything reads a save.
 *  (`signal-dunes.settings` is pure preferences and stays.) */
export const LEGACY_KEYS = ['signal-dunes.save'];
/** Autosave at most this often. */
export const AUTOSAVE_INTERVAL = 5;

interface SaveFile {
  v: number;
  world: string;
  savedAt: number;
  sections: Record<string, unknown>;
}

const handlers = new Map<string, SaveHandler>();
/** Sections from the last load whose handler had not registered yet (applied on register). */
let pending: Record<string, unknown> | null = null;
/** The context those pending sections load with. */
let pendingCtx: LoadContext = { sameWorld: false };
let lastSave = -Infinity;
let timer: ReturnType<typeof setTimeout> | null = null;
let hooked = false;
/** Set by requestSave(); page-hide only saves when something changed, so a title screen
 *  sitting on default state never overwrites a real save. */
let dirty = false;
let worldStampNow = '';
let nuked = false;
let memory = false;

/** Boot: the stamp of the world just built. Call before loadGame(). */
export function setWorldStamp(stamp: string): void {
  worldStampNow = stamp;
}

export function currentWorldStamp(): string {
  return worldStampNow;
}

function storage(): Storage | null {
  try {
    const s = (globalThis as any).localStorage as Storage | undefined;
    if (s && !nuked) {
      nuked = true;
      nukeLegacySaves(s);
    }
    return s ?? null;
  } catch {
    return null;
  }
}

/** Remove the keys earlier builds wrote. Runs by itself on the first storage access. */
export function nukeLegacySaves(st: Storage | null = storage()): void {
  if (!st) return;
  for (const k of LEGACY_KEYS) {
    try { st.removeItem(k); } catch { /* ignore */ }
  }
}

const nowSec = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

/** Register (or replace) a save section. If a save was already loaded, its data is applied now. */
export function registerSave(key: string, handler: SaveHandler): void {
  handlers.set(key, handler);
  hookPageEvents();
  if (pending && key in pending) {
    const data = pending[key];
    delete pending[key];
    safeLoad(key, handler, data, pendingCtx);
  }
}

export function unregisterSave(key: string): void {
  handlers.delete(key);
}

function safeLoad(key: string, h: SaveHandler, data: unknown, ctx: LoadContext) {
  try {
    h.load(data, ctx);
  } catch (err) {
    console.warn(`[save] section "${key}" failed to load; resetting it`, err);
    try { h.reset?.(); } catch { /* ignore */ }
  }
}

/** Write every section now. Returns false if storage is unavailable or full. */
export function saveGame(): boolean {
  if (memory) return false;
  const st = storage();
  if (!st) return false;
  // Never write over a newer build's save.
  if (newerSaveStored()) return false;
  const sections: Record<string, unknown> = {};
  // Keep sections from a loaded save whose system has not registered (yet), so they survive.
  if (pending) Object.assign(sections, pending);
  for (const [key, h] of handlers) {
    try {
      sections[key] = h.save();
    } catch (err) {
      console.warn(`[save] section "${key}" failed to save`, err);
    }
  }
  const file: SaveFile = { v: SAVE_VERSION, world: worldStampNow, savedAt: Date.now(), sections };
  try {
    st.setItem(SAVE_KEY, JSON.stringify(file));
    lastSave = nowSec();
    dirty = false;
    try { G.events?.emit('game:saved', {}); } catch { /* ignore */ }
    return true;
  } catch (err) {
    console.warn('[save] write failed', err);
    return false;
  }
}

/** The stored file's version if a NEWER build wrote it (left alone: not loaded, removed nor
 *  written over, so an older cached build cannot destroy it), else 0. */
function newerVersion(raw: string | null): number {
  if (!raw) return 0;
  try {
    const v = Number(JSON.parse(raw)?.v);
    return Number.isFinite(v) && v > SAVE_VERSION ? v : 0;
  } catch {
    return 0;
  }
}

/** A newer build's save is in storage: this build leaves it alone. */
export function newerSaveStored(): boolean {
  const st = storage();
  if (!st) return false;
  try { return newerVersion(st.getItem(SAVE_KEY)) > 0; } catch { return false; }
}

/** The stored file, or null. A file that is not a valid envelope of this version is removed,
 *  unless a newer build wrote it. */
function readFile(): SaveFile | null {
  const st = storage();
  if (!st) return null;
  let raw: string | null = null;
  try {
    raw = st.getItem(SAVE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  if (newerVersion(raw)) return null;
  let f: SaveFile | null = null;
  try {
    f = migrate(JSON.parse(raw));
  } catch {
    f = null;
  }
  if (!f) {
    // Corrupt, an older version, or no migration for it: drop it rather than half-load it.
    console.warn('[save] dropping an unreadable or older save');
    try { st.removeItem(SAVE_KEY); } catch { /* ignore */ }
  }
  return f;
}

/** Keep each prior envelope readable. Migrate in memory and write on the next ordinary save. */
function migrate(f: any): SaveFile | null {
  if (!f || typeof f !== 'object' || Array.isArray(f)) return null;
  if (f.v === 2 && f.sections && typeof f.sections === 'object' && !Array.isArray(f.sections)) {
    // An old envelope can prove town discovery, never a particular bed or campfire.
    const found = f.sections.worldlogic?.discovery?.found;
    const town = Array.isArray(found) && found.includes('lastwater');
    f.sections.rest = { stop: town ? 'lastwater' : null, town };
    f.v = 3;
  }
  if (f.v !== SAVE_VERSION) return null;
  if (typeof f.world !== 'string') return null;
  if (!f.sections || typeof f.sections !== 'object' || Array.isArray(f.sections)) return null;
  const savedAt = Number(f.savedAt);
  return { v: f.v, world: f.world, savedAt: Number.isFinite(savedAt) ? savedAt : 0, sections: f.sections };
}

/** Load the save into every registered section. Returns false if there is no usable save. */
export function loadGame(): boolean {
  if (memory) return false;
  const f = readFile();
  if (!f) return false;
  const ctx: LoadContext = { sameWorld: worldStampNow !== '' && f.world === worldStampNow };
  if (!ctx.sameWorld) console.info('[save] the world changed: progress loads and known rests are checked again');
  pendingCtx = ctx;
  pending = { ...f.sections };
  for (const [key, h] of handlers) {
    if (key in pending) {
      const data = pending[key];
      delete pending[key];
      safeLoad(key, h, data, ctx);
    } else if (key === 'journey' || key === 'rest') safeLoad(key, h, null, ctx);
  }
  return true;
}

export function hasSave(): boolean {
  return readFile() !== null;
}

/** Info for a title-screen "Continue" button. */
export function saveInfo(): { savedAt: number; sections: string[] } | null {
  const f = readFile();
  return f ? { savedAt: f.savedAt, sections: Object.keys(f.sections) } : null;
}

/** Delete the save from storage (does not touch live state; see newGame). */
export function wipeSave(): void {
  if (memory) return;
  pending = null;
  dirty = false;
  if (timer) { clearTimeout(timer); timer = null; }
  if (newerSaveStored()) return;
  try { storage()?.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

/** Reset every registered section to a fresh game and wipe storage. */
export function newGame(): void {
  if (memory) G.trials?.exit?.();
  if (memory) return;
  wipeSave();
  for (const [key, h] of handlers) {
    try { h.reset?.(); } catch (err) { console.warn(`[save] reset "${key}" failed`, err); }
  }
}

/** Debounced autosave: saves now if the last save was >= 5 s ago, else once when 5 s have passed. */
export function requestSave(): void {
  if (memory) return;
  dirty = true;
  if (timer) return;
  const wait = Math.max(0, AUTOSAVE_INTERVAL - (nowSec() - lastSave));
  if (wait <= 0) {
    // Defer a tick so a burst of state changes in the same frame lands in one save.
    timer = setTimeout(flush, 50);
  } else {
    timer = setTimeout(flush, wait * 1000);
  }
}

function flush() {
  timer = null;
  saveGame();
}

/** Bank the expedition at the rubbing before allowing any transient fight state to exist. */
export function beginMemorySave(): boolean {
  if (memory || newerSaveStored()) return false;
  saveGame();
  if (timer) { clearTimeout(timer); timer = null; }
  dirty = false;
  memory = true;
  return true;
}

/** The caller first restores its live world. Its new personal record can then be saved. */
export function endMemorySave(): void { memory = false; }

function hookPageEvents() {
  if (hooked || typeof document === 'undefined' || typeof window === 'undefined') return;
  hooked = true;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && dirty) {
      if (timer) { clearTimeout(timer); timer = null; }
      saveGame();
    }
  });
  window.addEventListener('pagehide', () => { if (dirty) saveGame(); });
}
