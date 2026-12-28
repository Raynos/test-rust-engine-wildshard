import { Color } from 'three';
// The pictures the shaders read: the room's own small ones, made in code, its painted tiles, and what it bakes about its world.
import { createCanvas, loadImage } from '@napi-rs/canvas';
import type { Texture } from 'three';
import { exact, pixels } from '@engine2/sdk';
import { DAY, MOOD, SEA } from '../shaders/common.ts';
import { beachOf, past } from './beach.ts';
import type { buildRoom } from './build-room.ts';
import { roomFile } from './cuts/files.ts';
import { cliffDrawing } from './room/render/cliffDraw.ts';
import { deepPalette, skyPalette } from './room/render/palettes.ts';
import { causticTex } from './room/render/causticTex.ts';
import { bakeGroundShadeData } from './room/render/groundShade.ts';
import { KIT_ATLAS_MAT } from './room/render/kit/atlas.ts';
import { leafTex } from './room/render/leafCards.ts';
import { noiseTex } from './room/render/noiseTex.ts';
import { SEA_CONTACT, bakeSeaContact, seaTex } from './room/render/seaSurface.ts';
import { SPAN, type TileName } from '../shaders/land.ts';
import { SHEET } from '../shaders/stone.ts';

type Room = Awaited<ReturnType<typeof buildRoom>>;
interface Picture { data: Uint8Array; width: number; height: number; depth?: number }
/** Numbers for a shader to look up, first row first: pictures are turned over, as three.js does, unless told not to. */
export function table(data: Uint8Array, w: number, h: number, name: string, wrap: 'clamp' | 'repeat' = 'clamp'): Texture { const t = pixels(data, w, h, { srgb: false, wrap, name }); t.flipY = false; return t; }
const own = (t: Texture, name: string): Texture => { const p = t.image as unknown as Picture; return table(p.data, p.width, p.height, name, 'repeat'); };
/** The kit's cells, one square to a layer in the room, laid out as a sheet four wide. */
export const KIT_WIDE = 4;
export const kitPlace = (u: number, v: number, layer: number, high: number): [number, number] => [(layer % KIT_WIDE + Math.min(.997, Math.max(.003, u))) / KIT_WIDE, (Math.floor(layer / KIT_WIDE) + Math.min(.997, Math.max(.003, v))) / high];

/** A painted tile as the room keeps it: how each point compares with the tile's own mean colour, halved. */
async function tile(name: string): Promise<Texture> {
  const im = await loadImage(Buffer.from(roomFile(`tools/tex/tiles/${name}.webp`))), S = im.width, canvas = createCanvas(S, S), pen = canvas.getContext('2d'); pen.drawImage(im, 0, 0);
  const from = pen.getImageData(0, 0, S, S).data, lin = new Float32Array(S * S * 3), mean = [0, 0, 0], out = new Uint8Array(S * S * 4).fill(255);
  for (let i = 0; i < S * S; i++) for (let k = 0; k < 3; k++) { const c = from[i * 4 + k] / 255, v = c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; lin[i * 3 + k] = v; mean[k] += v / (S * S); }
  for (let i = 0; i < S * S; i++) for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.round(Math.min(1, lin[i * 3 + k] / Math.max(mean[k], 1e-4) * .5) * 255);
  return table(out, S, S, name, 'repeat');
}

/** Half as wide and high: for pictures that lose nothing by it. */
function half(t: Texture, wrap: 'clamp' | 'repeat' = 'repeat'): Texture {
  const { data, width: w, height: h } = t.image as unknown as Picture, a = w >> 1, b = h >> 1, out = new Uint8Array(a * b * 4);
  for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) for (let k = 0; k < 4; k++) { const o = (j * 2 * w + i * 2) * 4 + k; out[(j * a + i) * 4 + k] = (data[o] + data[o + 4] + data[o + w * 4] + data[o + w * 4 + 4] + 2) >> 2; }
  return table(out, a, b, t.name, wrap);
}
/** Tiles whose finest strokes are so faint that half the size differs by 1% or less. */
const SOFT = new Set<string>(['sand', 'sandwet', 'path', 'mushcap']);

export interface Shore { picture: Texture; /** How steeply the beach nearest to a place falls, metres a metre. */ fall(x: number, z: number): number }
/** What the sea's paint asks of the bed: how deep, how far out from the waterline, how near to what stands in it and on which side. */
function shoreline(room: Room, beyond: boolean): { data: Uint8Array; slope: Float32Array; N: number; HALF: number; cell: number } {
  const N = 1120, HALF = 280, cell = 2 * HALF / N, land = room.world.terrain, bed = new Float32Array(N * N);
  const beach = beachOf(land), raw = beyond ? beach.bed : (x: number, z: number): number => Math.max(land.upperRawAt(x, z), -80);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = (i + .5) * cell - HALF, z = (j + .5) * cell - HALF; bed[j * N + i] = (raw(x - .6, z) + raw(x + .6, z) + raw(x, z - .6) + raw(x, z + .6)) / 4; }
  // the waterline as points between the samples, and from every place the nearest of them
  const px = new Float32Array(N * N).fill(1e6), pz = new Float32Array(N * N), slope = new Float32Array(N * N), at = (i: number, j: number): number => bed[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const h = at(i, j) - SEA; let best = 9;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = at(i + a, j + b) - SEA; if ((h > 0) === (q > 0)) continue; const t = h / (h - q); if (t < best) { best = t; px[j * N + i] = i + a * t; pz[j * N + i] = j + b * t; slope[j * N + i] = Math.hypot(at(i + 2, j) - at(i - 2, j), at(i, j + 2) - at(i, j - 2)) / (4 * cell); } }
  }
  const pull = (o: number, i: number, j: number, a: number, b: number): void => { const p = i + a, q = j + b; if (p < 0 || q < 0 || p >= N || q >= N) return; const k = q * N + p; if (px[k] > 1e5) return; if ((px[k] - i) ** 2 + (pz[k] - j) ** 2 < (px[o] - i) ** 2 + (pz[o] - j) ** 2) { px[o] = px[k]; pz[o] = pz[k]; slope[o] = slope[k]; } };
  for (let turn = 0; turn < 2; turn++) {
    for (let j = 0; j < N; j++) { for (let i = 0; i < N; i++) for (const [a, b] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) pull(j * N + i, i, j, a, b); for (let i = N - 1; i >= 0; i--) pull(j * N + i, i, j, 1, 0); }
    for (let j = N - 1; j >= 0; j--) { for (let i = N - 1; i >= 0; i--) for (const [a, b] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) pull(j * N + i, i, j, a, b); for (let i = 0; i < N; i++) pull(j * N + i, i, j, -1, 0); }
  }
  bakeSeaContact(room.sites.filter((s) => s.layer === 'upper' && s.collision).map((s) => s.collision!.getAttribute('position').array), room.scatter.colliders as any);
  const near = SEA_CONTACT.value.image as unknown as Picture, M = near.width, data = new Uint8Array(N * N * 4), clamp = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);
  const read = (i: number, j: number, c: number): number => { const x = Math.min(M - 1.001, Math.max(0, (i + .5) / N * M - .5)), y = Math.min(M - 1.001, Math.max(0, (j + .5) / N * M - .5)), a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b, q = (p: number, r: number): number => near.data[(r * M + p) * 4 + c]; return (q(a, b) * (1 - u) + q(a + 1, b) * u) * (1 - v) + (q(a, b + 1) * (1 - u) + q(a + 1, b + 1) * u) * v; };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const o = j * N + i, deep = SEA - bed[o], out = Math.hypot(px[o] - i, pz[o] - j) * cell * (deep >= 0 ? 1 : -1);
    data[o * 4] = clamp(Math.sqrt(Math.max(0, deep) / 24)); data[o * 4 + 1] = clamp((out + 4) / 14); data[o * 4 + 2] = Math.round(read(i, j, 1)); data[o * 4 + 3] = Math.round(read(i, j, 3));
  }
  return { data, slope, N, HALF, cell };
}
/** The room's own to its edge, to the last bit, and past it the beach the sea ends in. */
export function shore(room: Room): Shore {
  const { data, slope, N, HALF, cell } = shoreline(room, false), ours = shoreline(room, true), beach = beachOf(room.world.terrain);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + .5) * cell - HALF, z = (j + .5) * cell - HALF, o = j * N + i; if (past(x, z) <= 0) continue;
    for (let k = 1; k < 4; k++) data[o * 4 + k] = ours.data[o * 4 + k]; slope[o] = ours.slope[o]; data[o * 4] = Math.round(Math.sqrt(Math.min(1, Math.max(0, beach.looks(x, z, 24)) / 24)) * 255);
  }
  return { picture: half(table(data, N, N, 'shore'), 'clamp'), fall: (x, z) => { const i = Math.min(N - 1, Math.max(0, Math.floor((x + HALF) / cell))), j = Math.min(N - 1, Math.max(0, Math.floor((z + HALF) / cell))); return Math.min(1.5, Math.max(.06, slope[j * N + i] || .06)); } };
}

/** The dark where things meet the ground: the islands on the left half, the Dry Deep on the right. */
function shade(room: Room): Texture {
  const N = 1024, open = bakeGroundShadeData(room.world.terrain, room.scatter.shade, room.sites.map((s) => ({ position: s.mesh.geometry.getAttribute('position').array, index: s.mesh.geometry.index?.array ?? null, layer: s.layer })), N), data = new Uint8Array(N * 2 * N * 4).fill(255);
  for (let i = 0; i < open.length; i++) data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = open[i];
  // (past the room's edge lies a beach that it knows nothing of, under the open sky)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) if (past((i + .5) / N * 560 - 280, (j + .5) / N * 560 - 280) > 0) data.fill(255, (j * N * 2 + i) * 4, (j * N * 2 + i) * 4 + 3);
  return table(data, N * 2, N, 'shade');
}

export async function pictures(room: Room): Promise<{ T: Record<string, Texture>; shore: Shore; kitHigh: number }> {
  const T: Record<string, Texture> = { noise: own(noiseTex(), 'noise'), caustic: own(causticTex(), 'caustic'), foam: own(seaTex(), 'foam'), shade: shade(room), lamps: table((room.lamps.image as unknown as Picture).data, 1024, 512, 'lamps') };
  const leaf = leafTex().image as unknown as Picture, spray = new Uint8Array(leaf.width * leaf.height * 4);
  for (let i = 0; i < leaf.width * leaf.height; i++) { spray[i * 4] = spray[i * 4 + 1] = spray[i * 4 + 2] = leaf.data[i * 2]; spray[i * 4 + 3] = leaf.data[i * 2 + 1]; }
  T.leaf = table(spray, leaf.width, leaf.height, 'leaf');
  const kit = KIT_ATLAS_MAT.uniforms.uKitAtlas.value.image as unknown as Picture, S = kit.width, layers = kit.depth!, high = Math.ceil(layers / KIT_WIDE), sheet = new Uint8Array(S * KIT_WIDE * S * high * 4).fill(255);
  for (let l = 0; l < layers; l++) for (let j = 0; j < S; j++) sheet.set(kit.data.subarray((l * S + j) * S * 4, (l * S + j + 1) * S * 4), ((Math.floor(l / KIT_WIDE) * S + j) * S * KIT_WIDE + (l % KIT_WIDE) * S) * 4);
  T.kit = table(sheet, S * KIT_WIDE, S * high, 'kit');
  for (const name of Object.keys(SPAN) as TileName[]) { const t = await tile(name); T[name] = SOFT.has(name) ? half(t) : t; }
  { // the five stones' drawings (SHEET in shaders/stone.ts), and how far their long cracks are on a sheet of its own
    const { size: N, rim, high } = SHEET, all = cliffDrawing(N), stones = new Uint8Array(N * high * 4), cracks = new Uint8Array(N * high * 4).fill(255), each = N + 2 * rim;
    for (let y = 0; y < high; y++) {
      const from = (Math.floor(y / each) * N + (y % each - rim + N) % N) * N * 4, to = y * N * 4; stones.set(all.subarray(from, from + N * 4), to);
      for (let x = 0; x < N * 4; x += 4) cracks[to + x] = cracks[to + x + 1] = cracks[to + x + 2] = all[from + x];
    }
    T.stones = table(stones, N, high, 'stones', 'repeat'); T.cracks = exact(table(cracks, N, high, 'cracks', 'repeat'));
  }
  { // the light, shade and air of every place of the Deep, and the sky over every place above
    const { across: N, half, most, thick, count } = MOOD, all = new Uint8Array(N * count * N * 4).fill(255);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const p = deepPalette(((i + .5) / N * 2 - 1) * half, ((j + .5) / N * 2 - 1) * half);
      const day = (c: readonly number[]): Color => new Color(c[0], c[1], c[2]), over = { zenith: day(DAY.zenith), mid: day(DAY.mid), horizon: day(DAY.horizon), sun: day(DAY.sun), shade: day(DAY.ambSky) };
      skyPalette(((i + .5) / N * 2 - 1) * half, ((j + .5) / N * 2 - 1) * half, 1, over);
      for (const [k, c] of [[MOOD.zenith, over.zenith], [MOOD.mid, over.mid], [MOOD.horizon, over.horizon], [MOOD.sun, p.sun], [MOOD.sky, p.sky], [MOOD.ground, p.ground], [MOOD.air, p.air], [MOOD.rim, p.rim]] as const) all.set([...[c.r, c.g, c.b].map((v) => Math.round(Math.sqrt(Math.min(1, v / most)) * 255)), Math.round(p.thick / thick * 255)], (j * N * count + k * N + i) * 4);
    }
    T.mood = table(all, N * count, N, 'mood');
  }
  const edge = shore(room); T.shore = edge.picture;
  return { T, shore: edge, kitHigh: high };
}
