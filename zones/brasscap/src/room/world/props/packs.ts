// The packs: every model made in art/ and brought in by tools/packs/make.mjs. What a piece is (its
// size, its colliders, its lamps) is in the .json beside this and always known, so a test needs no
// download to place one; its shape is in public/packs/<pack>.pack, fetched before the world is built.
import { steady } from '../../core/steady.ts';
import * as THREE from 'three';
import { packLength, unpack } from './pack-bytes.ts';
import type { Run } from './pack-bytes.ts';
import { firstLevel, splitPacks } from './ride-detail.ts';
import graves from './packs/graves.json' with { type: 'json' };
import halt from './packs/halt.json' with { type: 'json' };
import lamps from './packs/lamps.json' with { type: 'json' };
import lift from './packs/lift.json' with { type: 'json' };
import livery from './packs/livery.json' with { type: 'json' };
import mine from './packs/mine.json' with { type: 'json' };
import mission from './packs/mission.json' with { type: 'json' };
import paper from './packs/paper.json' with { type: 'json' };
import perdition from './packs/perdition.json' with { type: 'json' };
import silver from './packs/silver.json' with { type: 'json' };
import plants from './packs/plants.json' with { type: 'json' };
import saloon from './packs/saloon.json' with { type: 'json' };
import scree from './packs/scree.json' with { type: 'json' };
import street from './packs/street.json' with { type: 'json' };
import wagons from './packs/wagons.json' with { type: 'json' };

export interface PieceDef {
  /** The piece's box, every level in it. */
  lo: number[];
  hi: number[];
  /** Level by level: where its corners start (bytes), how many, where its triangles start (bytes), how many numbers. */
  levels: number[][];
  /** Which way timber runs (x, y, z, kind; -127..127), by number. */
  grains: number[][];
  /** Boxes: centre and half sizes. Round posts: x, z, radius, height, foot. */
  solids?: number[][];
  posts?: number[][];
  /** How far level 0 and level 1 reach, and past where it is not drawn, in place of the rule by size. */
  near?: number[];
  far?: number;
  /** What touches the ground: rectangles x0, z0, x1, z1. */
  foot?: number[][];
  /** What is lettered on it: a print (bills.ts), its middle, its right and its up, how wide and high. */
  prints?: { n: string; p: number[]; x: number[]; y: number[]; w: number; h?: number; tone?: number }[];
  lamps?: { p: number[]; color: number; radius: number; flicker?: number; intensity?: number; fire?: boolean }[];
}

interface Pack {
  pack: string;
  pieces: Record<string, PieceDef>;
}

const PACKS = [street, wagons, lamps, plants, lift, halt, scree, livery, mine, mission, paper, perdition, graves, saloon, silver] as unknown as Pack[];

/** Every piece by name, and the pack it is in. */
export const PIECES = new Map<string, PieceDef & { pack: string }>();
for (const p of PACKS)
  for (const [name, def] of Object.entries(p.pieces)) {
    if (PIECES.has(name)) throw new Error(`two pieces are called ${name}`);
    PIECES.set(name, { ...def, pack: p.pack });
  }
export const PACK_NAMES = PACKS.map((p) => p.pack);

/** The shapes, by pack; empty until they are read (and in a test that does not ask for them). */
const shapes = new Map<string, ArrayBuffer>();
/** Use the same successful downloads when building off the main thread. */
export const packShapes = (): ReadonlyMap<string, ArrayBuffer> => shapes;
export const packsLoaded = (): boolean => shapes.size > 0;

const missing = new Map<string, number>();
const deferred = new Map<string, string>();
let revision = 0;
export const detailReady = (name: string) => !missing.has(name);
/** Cache and budget the level really present, so arrival can replace it even without motion. */
export const availableLevel = (name: string, lod: number) => Math.max(lod, missing.get(name) ?? 0);
export const packRevision = () => revision;

function pieces(pack: string) {
  return Object.entries(PACKS.find(p => p.pack === pack)!.pieces);
}

/** Hand over a pack's shapes, unpacked. */
export function giveShapes(pack: string, raw: ArrayBuffer): void {
  if (shapes.has(pack)) levels.clear();
  if (deferred.delete(pack)) for (const [name] of pieces(pack)) missing.delete(name);
  shapes.set(pack, raw);
  revision++;
}

async function fetchPack(url: string) {
  return steady(url, async (r) => {
    if (!r.body) throw new Error(`${url}: empty`);
    return new Uint8Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  });
}

/** The levels in one of a pack's three files, in the order they are written there: all of them, the ride's, or the close ones that come after it. */
export function runsOf(pack: string, part: 'all' | 'ride' | 'detail' = 'all'): Run[] {
  return pieces(pack).flatMap(([name, def]) => def.levels.filter((_, l) => part === 'all' || (l < firstLevel(pack, name, def)) === (part === 'detail')));
}

/** A pack's memory from one of its files, unzipped; what that file does not hold is left at nought. */
export function readPack(pack: string, wire: Uint8Array, part: 'all' | 'ride' = 'all'): ArrayBuffer {
  const raw = new Uint8Array(packLength(runsOf(pack)));
  unpack(wire, runsOf(pack, part), raw);
  return raw.buffer;
}

/** Fetch and unpack every pack. A pack that does not come leaves its places bare, and says so once. */
export async function loadPacks(base = `${'/'}packs/`, stage = false): Promise<void> {
  if (new URLSearchParams(location.search).get('packs') === 'off') return;
  await Promise.all(PACK_NAMES.map(async pack => {
    if (stage && splitPacks.includes(pack)) {
      try {
        giveShapes(pack, readPack(pack, await fetchPack(base + pack + '.ride.pack'), 'ride'));
        for (const [name, def] of pieces(pack)) {
          const first = firstLevel(pack, name, def);
          if (first) missing.set(name, first);
        }
        deferred.set(pack, base + pack + '.detail.pack');
        return;
      } catch { /* Old deployment or interrupted ride pack. Use the complete file. */ }
    }
    try {
      giveShapes(pack, readPack(pack, await fetchPack(base + pack + '.pack')));
    } catch (e) {
      console.warn(`packs: ${pack} did not come (${e instanceof Error ? e.message : e})`);
    }
  }));
}

/** Publish the remaining shapes together. On interruption keep the real ride shapes. */
export async function finishPacks(): Promise<void> {
  await Promise.all([...deferred].map(async ([pack, url]) => {
    try {
      const raw = shapes.get(pack)!;
      const wire = await fetchPack(url);
      if (raw !== shapes.get(pack)) return;
      unpack(wire, runsOf(pack, 'detail'), new Uint8Array(raw));
      deferred.delete(pack);
      for (const [name] of pieces(pack)) missing.delete(name);
      revision++;
    } catch (e) {
      console.warn('Keeping ride detail for ' + pack, e);
    }
  }));
}

export interface Level {
  n: number;
  /** x, y, z in the piece's box, 0..65535; eight numbers a corner. */
  u16: Uint16Array;
  /** Sixteen bytes a corner (see make.mjs). */
  i8: Int8Array;
  u8: Uint8Array;
  idx: Uint16Array;
}

const levels = new Map<string, Level | null>();

/** One level of a piece, or null when its shapes are not here. */
export function levelOf(name: string, lod: number): Level | null {
  lod = availableLevel(name, lod);
  const key = `${name}.${lod}`;
  let l = levels.get(key);
  if (l !== undefined) return l;
  const def = PIECES.get(name);
  const raw = def && shapes.get(def.pack);
  if (!def || !raw) return null;
  const [v, n, i, k] = def.levels[Math.min(lod, def.levels.length - 1)]! as [number, number, number, number];
  l = { n, u16: new Uint16Array(raw, v, n * 8), i8: new Int8Array(raw, v, n * 16), u8: new Uint8Array(raw, v, n * 16), idx: new Uint16Array(raw, i, k) };
  levels.set(key, l);
  return l;
}

/**
 * One level of a piece as a plain shape, for what is instanced and not stood in the field (a tuft of grass); null when its
 * pack is not here. `surfaces`: with what each part is made of, timber, stone or earth (base/mat.ts).
 */
export function shapeOf(name: string, lod: number, surfaces = false): THREE.BufferGeometry | null {
  const l = levelOf(name, lod);
  if (!l) return null;
  const def = PIECES.get(name)!;
  const pos = new Float32Array(l.n * 3);
  const col = new Float32Array(l.n * 4);
  for (let i = 0; i < l.n; i++) {
    // (252 and up is no gloss: it glows, 2 to the rest)
    const g = l.u8[i * 16 + 13]!;
    const k = g >= 252 ? 2 ** (g - 252) : 1;
    for (let e = 0; e < 3; e++) {
      pos[i * 3 + e] = def.lo[e]! + (l.u16[i * 8 + e]! / 65535) * (def.hi[e]! - def.lo[e]!);
      col[i * 4 + e] = (l.u8[i * 16 + 10 + e]! / 255) ** 2 * k;
    }
    col[i * 4 + 3] = g >= 252 ? 0 : Math.min(1, g / 250);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const grn = new Int8Array(l.n * 4);
  if (surfaces) for (let i = 0; i < l.n; i++) grn.set(def.grains[l.u8[i * 16 + 9]!]!, i * 4);
  g.setAttribute('grain', new THREE.BufferAttribute(grn, 4, true));
  g.setIndex(new THREE.BufferAttribute(Uint16Array.from(l.idx), 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}
