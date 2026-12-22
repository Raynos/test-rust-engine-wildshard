// Set dressing infrastructure. Static props are modelled straight into one
// merged mesh per 50 m cell (a handful of draw calls for a whole town);
// vegetation and clutter are instanced per cell so they can sway and cull.
import * as THREE from 'three';
import { MeshBuilder } from '../chars/build.ts';
import { GROUPS_LENS, GROUPS_RAIL, GROUPS_WORLD } from '../../cuts/solids.ts';
import { HALF_WAY, ROAD_Y, offRoad, travel } from '../../travel.ts';
import type { Physics } from '../../cuts/types.ts';
import { makeLit } from '../render/lit.ts';
import { castsFarOnly, castsStatic } from '../render/shadows.ts';
import { Blocks, piece } from './blocks.ts';
import type { BoxBand, Piece } from './blocks.ts';
import { cellKey, inRock, mesaHidden, MESA_TOP, rockSeen } from './cull-logic.ts';
import { RAILS } from './rails-data.ts';
import { guardBox } from './rails-logic.ts';

export const CELL = 50;

/**
 * `?cost`: content a builder names (`far`) is built apart, so the cost table can tell it from the
 * props (`?cost=inline` keeps it in the props' cells, as it is drawn without the flag).
 */
const COST_APART = typeof location !== 'undefined' && new URLSearchParams(location.search).has('cost') && new URLSearchParams(location.search).get('cost') !== 'inline';

export interface Ground {
  heightAt(x: number, z: number): number;
  /** Sky a point sees, 0..1 (the terrain's baked probes); culling only. */
  skyAt?(x: number, y: number, z: number): number;
}

/** A built cell the cull looks after each frame (see cull-logic.ts). */
interface Watched {
  o: THREE.Object3D;
  /** Its piece of a far block (not for a cell in the rock: that is never far and seen). */
  p: Piece | null;
  /** Bound centre and radius. */
  c: THREE.Vector3;
  r: number;
  /** Hidden past this from the camera (small scatter), else Infinity. */
  d: number;
  /** In the rock: drawn only from close. */
  rock: boolean;
  /** On a mesa top: hidden from deep in the rock under it. */
  mesa: boolean;
  minY: number;
}

const _c = new THREE.Vector3();
const _h = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _col = new THREE.Color();

interface ScatterKind {
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  shadow: boolean;
  maxDist: number;
  /** Side of the square its instances are batched by, in metres. */
  cell: number;
  cells: Map<string, { m: number[]; c: number[] }>;
  /** Modelled into the cells as content not drawn past `maxDist` (see `bakeStill`), and its name in `?cost` then. */
  far?: boolean;
  source?: string;
}

/** How a painted board is lettered. */
export interface SignStyle {
  bg?: string;
  ink?: string;
  border?: string;
  sub?: string;
}

/** The sign atlas: 512 x 128 cells, four across, up to 4096 px tall. */
const SIGN_COLS = 4;
const SIGN_MAX_ROWS = 32;

export class Dresser {
  readonly group = new THREE.Group();
  // ---- travel: what the room puts on a wide road goes into `hole` and is never drawn. `ways` is set while the roads' own things are built.
  ways = false;
  readonly hole = new MeshBuilder();
  private onRoad(x: number, y: number, z: number, r = 0): boolean {
    return travel.on && !this.ways && y > ROAD_Y - 4 && y < ROAD_Y + 5 && offRoad(x, z) < HALF_WAY + .7 + r;
  }
  private wideOf = new Map<string, number>();
  /** How far a kind reaches from its foot, below a rider's head: a crown may hang over a road's edge, a boulder may not lie on it. */
  private wide(name: string, scale: number): number {
    let w = this.wideOf.get(name);
    if (w === undefined) { w = 0; const p = this.kinds.get(name)!.geo.attributes.position!; for (let i = 0; i < p.count; i++) if (p.getY(i) < 4) w = Math.max(w, Math.hypot(p.getX(i), p.getZ(i))); this.wideOf.set(name, w); }
    return w * scale;
  }
  /** Takes off every loose piece that still reaches into the room a rider needs, and the solids and lamps with them. */
  clearRoads(): void {
    const hits = (x: number, y: number, z: number): boolean => y > ROAD_Y + .22 && y < ROAD_Y + 4.6 && offRoad(x, z) < HALF_WAY;
    for (const [key, m] of this.cells) {
      const n = m.count, top = new Int32Array(n), root = (i: number): number => { while (top[i] !== i) i = top[i] = top[top[i]!]!; return i; }, seen = new Map<string, number>();
      for (let i = 0; i < n; i++) { const k = `${Math.round(m.pos[i * 3]! * 500)} ${Math.round(m.pos[i * 3 + 1]! * 500)} ${Math.round(m.pos[i * 3 + 2]! * 500)}`; top[i] = seen.get(k) ?? i; if (top[i] === i) seen.set(k, i); }
      const lists = [m.idx, ...(this.tails.get(key)?.values() ?? [])];
      for (const I of lists) for (let t = 0; t < I.length; t += 3) { const a = root(I[t]!); top[root(I[t + 1]!)] = a; top[root(I[t + 2]!)] = a; }
      const off = new Set<number>(), P = (i: number, c: number): number => m.pos[i * 3 + c]!;
      // along the edges too: a rail's ends may stand clear on both sides of a road
      for (const I of lists) for (let t = 0; t < I.length; t++) {
        const i = I[t]!, j = I[t % 3 === 2 ? t - 2 : t + 1]!, r = root(i); if (off.has(r)) continue;
        const l = Math.hypot(P(i, 0) - P(j, 0), P(i, 2) - P(j, 2)), s = Math.max(1, Math.ceil(l)); if (Math.max(P(i, 1), P(j, 1)) < ROAD_Y || Math.min(P(i, 1), P(j, 1)) > ROAD_Y + 5) continue;
        for (let k = 0; k <= s; k++) { const f = k / s; if (hits(P(i, 0) + (P(j, 0) - P(i, 0)) * f, P(i, 1) + (P(j, 1) - P(i, 1)) * f, P(i, 2) + (P(j, 2) - P(i, 2)) * f)) { off.add(r); break; } }
      }
      if (off.size) for (const I of lists) { let w = 0; for (let t = 0; t < I.length; t += 3) if (!off.has(root(I[t]!))) { I[w++] = I[t]!; I[w++] = I[t + 1]!; I[w++] = I[t + 2]!; } I.length = w; }
    }
    const solids = (this.physics as unknown as { solids: { verts: number[] }[] }).solids;
    for (let k = solids.length - 1; k >= 0; k--) {
      const v = solids[k]!.verts, n = v.length / 3; let lo = Infinity, hi = -Infinity, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < n; i++) { lo = Math.min(lo, v[i * 3 + 1]!); hi = Math.max(hi, v[i * 3 + 1]!); x0 = Math.min(x0, v[i * 3]!); x1 = Math.max(x1, v[i * 3]!); z0 = Math.min(z0, v[i * 3 + 2]!); z1 = Math.max(z1, v[i * 3 + 2]!); }
      if (hi < ROAD_Y + .3 || lo > ROAD_Y + 4.6 || Math.max(x1 - x0, z1 - z0) > 200) continue;
      let hit = false;
      for (let i = 0; i < n && !hit; i++) for (let j = i; j < n && !hit; j++) for (let f = 0; f <= 1; f += .125) if (offRoad(v[i * 3]! + (v[j * 3]! - v[i * 3]!) * f, v[i * 3 + 2]! + (v[j * 3 + 2]! - v[i * 3 + 2]!) * f) < HALF_WAY) { hit = true; break; }
      if (hit) solids.splice(k, 1);
    }
    for (let k = this.lamps.length - 1; k >= 0; k--) { const p = this.lamps[k]!.pos; if (hits(p.x, p.y, p.z)) this.lamps.splice(k, 1); }
    for (let k = this.fires.length - 1; k >= 0; k--) { const p = this.fires[k]!; if (hits(p.x, p.y + .5, p.z)) this.fires.splice(k, 1); }
  }
  private cells = new Map<string, MeshBuilder>();
  /** What of each cell is not drawn far (see `far`): by cell, by distance, its triangles' indices. */
  private tails = new Map<string, Map<number, number[]>>();
  private kinds = new Map<string, ScatterKind>();
  readonly propMat = makeLit({ rim: 0.25, grain: true });
  readonly leafMat = makeLit({ wind: 0.035, wrap: 0.35, rim: 0.3, side: THREE.DoubleSide });
  readonly stiffMat = makeLit({ wind: 0.006, wrap: 0.3, rim: 0.3 });
  /**
   * Grass and scrub: the leaves' material with the wind turned up. The sway goes by the square of a
   * plant's height, and the leaves' share is set for a cottonwood: by it a half-metre tuft moved four
   * millimetres, and the grass stood still.
   */
  readonly grassMat = makeLit({ wind: 0.5, wrap: 0.35, rim: 0.3, side: THREE.DoubleSide });
  /** Fixed lights to register once the scene is built (lanterns, fires). */
  readonly lamps: { pos: THREE.Vector3; color: number; radius: number; flicker: number; intensity?: number }[] = [];
  /** Where flames burn (the effects system puts fire and smoke here). */
  readonly fires: THREE.Vector3[] = [];
  /** Pieces that move after the build (water that drains, what floats on it), by name; filled by `finish`. */
  readonly movers = new Map<string, THREE.Mesh>();
  private moving = new Map<string, MeshBuilder>();

  readonly physics: Physics;
  readonly ground: Ground;
  constructor(
    physics: Physics,
    ground: Ground,
  ) { this.physics = physics; this.ground = ground;
    this.propMat.uniforms.uTint!.value.setScalar(0.78);
    this.leafMat.uniforms.uTint!.value.setScalar(0.8);
    this.grassMat.uniforms.uTint!.value.setScalar(0.8);
    this.stiffMat.uniforms.uTint!.value.setScalar(0.8);
  }

  /**
   * The cell builder with its transform set to a spot in the world. Model in
   * local space (x right, y up, z = facing), then call `done(m)`.
   */
  at(x: number, z: number, yaw = 0, y?: number, scale = 1): MeshBuilder {
    const top = this.ground.heightAt(x, z);
    const gy = y ?? top;
    const key = cellKey(x, z, this.rockAt(x, gy, z, top), CELL, gy);
    let m = this.onRoad(x, gy, z) ? this.hole : this.cells.get(key);
    if (!m) this.cells.set(key, (m = new MeshBuilder()));
    m.push().translate(x, gy, z).rotate(0, yaw, 0);
    if (scale !== 1) m.scale(scale);
    return m;
  }

  /**
   * A builder of its own, in world space, for something that will move as one
   * piece: it becomes one mesh, found again in `movers` under its name.
   */
  mover(name: string): MeshBuilder {
    let m = this.moving.get(name);
    if (!m) this.moving.set(name, (m = new MeshBuilder()));
    return m;
  }

  /**
   * A far level for what is modelled into the cells: everything `fn` models
   * (through `at` and `place`) is not drawn past `dist` metres. It is kept at
   * the end of its cell's triangles, and its cell, or the far block the cell is
   * drawn in, stops short of it once the box of all such content in it is
   * further than `dist` from the camera, or out of the view of the pass being
   * drawn (blocks.ts `banded`): no draw of its own, nothing at all far off,
   * and it never makes the rest of its cell drawn where it would not be. (In
   * a far block that box is all the block's such content together, so some
   * of it may be drawn a little past `dist`.) For things too small to read
   * from afar: a guard's rail, a line of stones. Instances (`put`) keep their
   * kind's own distance (but see `kind`, `far`).
   *
   * `source` names it for `?cost` (src/base/cost.ts): with that flag on, and
   * only then, it is built into cells and far blocks of its own, tagged so,
   * and the cost table shows what it draws apart from the props round it (at
   * the price of a draw for each of its cells and blocks drawn).
   */
  far(dist: number, fn: () => void, source?: string): void {
    const from = new Map<string, number>();
    for (const [k, m] of this.cells) from.set(k, m.idx.length);
    fn();
    for (const [k0, m] of [...this.cells]) {
      const at = from.get(k0) ?? 0;
      if (m.idx.length <= at) continue;
      let idx = m.idx.slice(at);
      m.idx.length = at;
      let k = k0;
      if (source && COST_APART) {
        // into a cell of the source's own: its vertices copied, the props' left unused
        k = `${source}|${k0}`;
        let n = this.cells.get(k);
        if (!n) this.cells.set(k, (n = new MeshBuilder()));
        const map = new Map<number, number>();
        idx = idx.map((v) => {
          let w = map.get(v);
          if (w === undefined) {
            map.set(v, (w = n.count));
            n.pos.push(m.pos[v * 3]!, m.pos[v * 3 + 1]!, m.pos[v * 3 + 2]!);
            n.col.push(m.col[v * 4]!, m.col[v * 4 + 1]!, m.col[v * 4 + 2]!, m.col[v * 4 + 3]!);
            n.grn.push(m.grn[v * 4] ?? 0, m.grn[v * 4 + 1] ?? 0, m.grn[v * 4 + 2] ?? 0, m.grn[v * 4 + 3] ?? 0);
          }
          return w;
        });
      }
      const band = this.band(k, dist);
      for (const i of idx) band.push(i);
    }
  }

  /** The indices of a cell's content not drawn past `far` (see `far`). */
  private band(key: string, far: number): number[] {
    let t = this.tails.get(key);
    if (!t) this.tails.set(key, (t = new Map()));
    let b = t.get(far);
    if (!b) t.set(far, (b = []));
    return b;
  }

  /** The box of all that is modelled so far into the cell a prop at (x, y, z) goes in, or null (see `heights`). */
  private bounds(x: number, z: number, y?: number): Readonly<THREE.Box3> | null {
    const top = this.ground.heightAt(x, z);
    const gy = y ?? top;
    const key = cellKey(x, z, this.rockAt(x, gy, z, top), CELL, gy);
    const m = this.cells.get(key);
    if (!m || !m.pos.length) return null;
    let h = this.spans.get(key);
    if (!h || h.n !== m.pos.length) {
      const b = new THREE.Box3();
      for (let i = 0; i < m.pos.length; i += 3) b.expandByPoint(_h.set(m.pos[i]!, m.pos[i + 1]!, m.pos[i + 2]!));
      this.spans.set(key, (h = { n: m.pos.length, b }));
    }
    return h.b;
  }

  /**
   * The lowest and highest point of all that is modelled so far into the cell
   * a prop at (x, y, z) goes in (y by default the ground's height there), or
   * null when that cell holds nothing yet. A cell is drawn, and casts, by its
   * box: a builder can ask whether what it is about to add would make it much
   * taller, and put it elsewhere (props/guards.ts).
   */
  heights(x: number, z: number, y?: number): readonly [number, number] | null {
    const b = this.bounds(x, z, y);
    return b ? [b.min.y, b.max.y] : null;
  }
  private spans = new Map<string, { n: number; b: THREE.Box3 }>();

  /** Is a spot in the rock (the mines), to be kept in cells of its own? */
  private rockAt(x: number, y: number, z: number, top: number): boolean {
    return inRock(y, top, this.ground.skyAt ? this.ground.skyAt(x, y + 1, z) : 1);
  }

  /** Model something at a spot: `fn` gets the builder (already transformed) and the ground height. */
  place(x: number, z: number, yaw: number, fn: (m: MeshBuilder, y: number) => void, y?: number, scale = 1): void {
    const gy = y ?? this.ground.heightAt(x, z);
    const m = this.at(x, z, yaw, gy, scale);
    fn(m, gy);
    m.pop();
  }

  /** A solid box in the local frame of (x, z, yaw): centre (cx, cy, cz), half extents. */
  solid(x: number, z: number, yaw: number, y: number, cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): void {
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    _c.set(x + cx * c + cz * s, y + cy, z - cx * s + cz * c);
    _h.set(hx, hy, hz);
    _q.setFromEuler(_e.set(0, yaw, 0));
    this.physics.addBox(_c, _h, _q, GROUPS_WORLD);
  }

  /**
   * A box over the crown of an instance of kind `name` (put at x, y, z, turned
   * `yaw`, scaled `scale`) that only the camera's arm meets: the drifter and a
   * bullet go through the leaves, the eye stays out of them. It covers `k` of
   * the kind's drawn footprint (a ragged crown's outer sprays stick out past a
   * round one), from `y0` to `y1` of its height.
   */
  lens(name: string, x: number, y: number, z: number, yaw: number, scale: number, y0: number, y1: number, k = 1): void {
    const kind = this.kinds.get(name);
    if (!kind) return;
    if (!kind.geo.boundingBox) kind.geo.computeBoundingBox();
    const b = kind.geo.boundingBox!;
    const ox = ((b.min.x + b.max.x) / 2) * scale;
    const oz = ((b.min.z + b.max.z) / 2) * scale;
    const s = Math.sin(yaw);
    const c = Math.cos(yaw);
    const lo = y + y0 * b.max.y * scale;
    const hi = y + y1 * b.max.y * scale;
    _c.set(x + ox * c + oz * s, (lo + hi) / 2, z - ox * s + oz * c);
    _h.set(((b.max.x - b.min.x) / 2) * k * scale, (hi - lo) / 2, ((b.max.z - b.min.z) / 2) * k * scale);
    _q.setFromEuler(_e.set(0, yaw, 0));
    this.physics.addBox(_c, _h, _q, GROUPS_LENS);
  }

  /** A solid upright post / trunk. */
  post(x: number, y: number, z: number, radius: number, height: number): void {
    _c.set(x, y + height / 2, z);
    this.physics.addCylinder(_c, height / 2, radius, GROUPS_WORLD);
  }

  /**
   * Register an instanced kind (a plant, a rock). `sway`: 'leaf' | 'grass' (a low plant: it moves in a light wind) | 'stiff' | 'none'.
   * Each kind is one draw per `cell` square it stands in: a sparse kind takes a
   * wide square, a dense near one a narrow square so it leaves by small pieces.
   * A still one (no sway, casting, no distance) is modelled into the cells
   * instead; with `far`, a still one with a distance is too, as content not
   * drawn past it, named `source` in `?cost` (see `bakeStill`).
   */
  kind(name: string, build: (m: MeshBuilder) => void, sway: 'leaf' | 'grass' | 'stiff' | 'none' = 'none', shadow = true, maxDist = 1e9, cell = CELL, o: { far?: boolean; source?: string } = {}): void {
    const m = new MeshBuilder();
    build(m);
    const mat = sway === 'leaf' ? this.leafMat : sway === 'grass' ? this.grassMat : sway === 'stiff' ? this.stiffMat : this.propMat;
    this.kinds.set(name, { geo: m.geometry(), mat, shadow, maxDist, cell, cells: new Map(), far: o.far, source: o.source });
  }

  /**
   * Drop one instance of a registered kind. `tint` multiplies its colours: one
   * number, or red, green and blue. `tilt` leans it (and rolls it by 0.6 of
   * that, unless `roll` says otherwise).
   */
  put(name: string, x: number, y: number, z: number, yaw = 0, scale = 1, tint: number | readonly [number, number, number] = 1, sy = scale, tilt = 0, roll = tilt * 0.6): void {
    this.count++;
    const k = this.kinds.get(name);
    if (!k) throw new Error(`unknown scatter kind ${name}`);
    if (travel.on && (this.onRoad(x, y, z, this.wide(name, scale) - .7) || (name === 'bh_cairn' && y > ROAD_Y + 3 && offRoad(x, z) < 18))) return; // (the last graves of rows the road took hang alone on the cliff)
    const key = cellKey(x, z, this.rockAt(x, y, z, this.ground.heightAt(x, z)), k.cell, y);
    let cell = k.cells.get(key);
    if (!cell) k.cells.set(key, (cell = { m: [], c: [] }));
    _m.compose(_c.set(x, y, z), _q.setFromEuler(_e.set(tilt, yaw, roll)), _s.set(scale, sy, scale));
    for (let i = 0; i < 16; i++) cell.m.push(_m.elements[i]!);
    if (typeof tint === 'number') cell.c.push(tint, tint, tint);
    else cell.c.push(tint[0], tint[1], tint[2]);
  }

  // ------------------------------------------------------------ painted signs
  private signCanvas: HTMLCanvasElement | null = null;
  /** One atlas cell per distinct board (same words, same paint): boards that match share a cell. */
  private signCells: { text: string; style: SignStyle }[] = [];
  private signCellOf = new Map<string, number>();
  private signPos: number[] = [];
  /** The atlas cell of each board, in the order built. */
  private signCell: number[] = [];

  /**
   * A painted board facing local +z, centred at (cx, cy, cz) in the frame the
   * builder `m` is currently in. Text is lettered into a shared atlas.
   */
  sign(m: MeshBuilder, text: string, cx: number, cy: number, cz: number, w: number, h: number, style: SignStyle = {}): void {
    if (m === this.hole) return;
    const key = `${text}|${style.bg ?? ''}|${style.ink ?? ''}|${style.border ?? ''}|${style.sub ?? ''}`;
    let cell = this.signCellOf.get(key);
    if (cell === undefined) {
      if (this.signCells.length >= SIGN_COLS * SIGN_MAX_ROWS) return;
      cell = this.signCells.length;
      this.signCells.push({ text, style });
      this.signCellOf.set(key, cell);
    }
    const a = m.xf(cx - w / 2, cy - h / 2, cz);
    const b = m.xf(cx + w / 2, cy - h / 2, cz);
    const c = m.xf(cx + w / 2, cy + h / 2, cz);
    const e = m.xf(cx - w / 2, cy + h / 2, cz);
    this.signPos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, e.x, e.y, e.z);
    this.signCell.push(cell);
  }

  /** Letter every distinct board into the atlas, sized to what was asked for. */
  private paintSigns(): number[] {
    const COLS = SIGN_COLS;
    const ROWS = Math.ceil(this.signCells.length / COLS);
    const CW = 512;
    const CH = 128;
    this.signCanvas = document.createElement('canvas');
    this.signCanvas.width = COLS * CW;
    this.signCanvas.height = ROWS * CH;
    const ctx = this.signCanvas.getContext('2d')!;
    this.signCells.forEach(({ text, style }, i) => {
      const ox = (i % COLS) * CW;
      const oy = Math.floor(i / COLS) * CH;
      // board
      ctx.fillStyle = style.bg ?? '#6b4a2c';
      ctx.fillRect(ox, oy, CW, CH);
      for (let k = 0; k < 90; k++) {
        ctx.fillStyle = `rgba(${k % 2 ? 0 : 255},${k % 2 ? 0 : 240},${k % 2 ? 0 : 200},${0.03 + 0.05 * Math.random()})`;
        // the grain stays on its own board
        const gw = 20 + Math.random() * 120;
        const gx = Math.random() * (CW - gw);
        ctx.fillRect(ox + gx, oy + Math.random() * (CH - 3), gw, 1 + Math.random() * 2);
      }
      ctx.strokeStyle = style.border ?? '#e9d3a0';
      ctx.lineWidth = 5;
      ctx.strokeRect(ox + 9, oy + 9, CW - 18, CH - 18);
      // lettering
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const label = text.toUpperCase();
      let size = style.sub ? 58 : 74;
      const font = (px: number) => `700 ${px}px Copperplate, "Copperplate Gothic Bold", Rockwell, Georgia, serif`;
      ctx.font = font(size);
      while (ctx.measureText(label).width > CW - 56 && size > 20) ctx.font = font((size -= 3));
      const ty = oy + (style.sub ? CH * 0.42 : CH * 0.54);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillText(label, ox + CW / 2 + 3, ty + 4);
      ctx.fillStyle = style.ink ?? '#f3e2b5';
      ctx.fillText(label, ox + CW / 2, ty);
      if (style.sub) {
        ctx.font = font(24);
        ctx.fillStyle = style.border ?? '#e9d3a0';
        ctx.fillText(style.sub.toUpperCase(), ox + CW / 2, oy + CH * 0.8);
      }
    });
    const uv: number[] = [];
    for (const i of this.signCell) {
      const u0 = (i % COLS) / COLS;
      const u1 = u0 + 1 / COLS;
      const v0 = Math.floor(i / COLS) / ROWS;
      const v1 = v0 + 1 / ROWS;
      uv.push(u0, v1, u1, v1, u1, v0, u0, v1, u1, v0, u0, v0);
    }
    return uv;
  }

  private buildSigns(): void {
    if (!this.signCells.length) return;
    const signUv = this.paintSigns();
    if (!this.signCanvas) return;
    const tex = new THREE.CanvasTexture(this.signCanvas);
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.signPos), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(signUv), 2));
    const col = new Float32Array((this.signPos.length / 3) * 4);
    for (let i = 0; i < col.length; i += 4) {
      col[i] = col[i + 1] = col[i + 2] = 0.8;
      col[i + 3] = 0;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    const mesh = new THREE.Mesh(geo, makeLit({ map: tex, side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  /**
   * Scatter that neither sways, fades nor stands back from the shadows (a
   * boulder, a barrel cactus) is the props' own material: model it into the
   * props' cell like any prop instead of a batch of its own. The same
   * triangles, tinted as the batch tinted them, one draw fewer per kind per cell.
   * One registered `far` that is not drawn past a distance (a guard's stone,
   * props/guards.ts) goes in as content not drawn past it (`far`): a batch of
   * 200 m was drawn whole, and cast whole, for any one stone in it in view.
   */
  private bakeStill(): void {
    for (const [, k] of this.kinds) {
      if (k.mat !== this.propMat || !k.shadow || (k.maxDist < 1e8 && !k.far)) continue;
      const far = k.maxDist < 1e8 ? k.maxDist : 0;
      const pos = k.geo.attributes.position!.array;
      const col = k.geo.attributes.color!.array;
      const grn = k.geo.attributes.grain?.array;
      const idx = k.geo.index!.array;
      const nv = pos.length / 3;
      for (const [key, cell] of k.cells) {
        const rock = key.endsWith(',r');
        for (let i = 0; i < cell.m.length / 16; i++) {
          _m.fromArray(cell.m, i * 16);
          let ck = cellKey(_m.elements[12], _m.elements[14], rock, CELL, _m.elements[13]);
          if (far && k.source && COST_APART) ck = `${k.source}|${ck}`;
          let m = this.cells.get(ck);
          if (!m) this.cells.set(ck, (m = new MeshBuilder()));
          const base = m.count;
          for (let v = 0; v < nv; v++) {
            _h.fromArray(pos, v * 3).applyMatrix4(_m);
            m.pos.push(_h.x, _h.y, _h.z);
            m.col.push(col[v * 4]! * cell.c[i * 3]!, col[v * 4 + 1]! * cell.c[i * 3 + 1]!, col[v * 4 + 2]! * cell.c[i * 3 + 2]!, col[v * 4 + 3]!);
            // the way its grain runs turns with the thing
            const gk = grn ? grn[v * 4 + 3]! : 0;
            if (grn && (grn[v * 4] || grn[v * 4 + 1] || grn[v * 4 + 2])) {
              _h.set(grn[v * 4]!, grn[v * 4 + 1]!, grn[v * 4 + 2]!).transformDirection(_m);
              m.grn.push(Math.round(_h.x * 127), Math.round(_h.y * 127), Math.round(_h.z * 127), gk);
            } else m.grn.push(0, 0, 0, gk);
          }
          const into = far ? this.band(ck, far) : m.idx;
          for (let j = 0; j < idx.length; j++) into.push(idx[j]! + base);
        }
      }
      k.cells.clear();
    }
  }

  /** The guards along the deadly drops (rails-data.ts): colliders only, the art lane dresses them. */
  guards(): void {
    for (const s of RAILS) {
      const b = guardBox(s.a, s.b);
      _c.set(...b.center);
      _h.set(...b.half);
      this.physics.addBox(_c, _h, _q.set(...b.quat), GROUPS_RAIL);
    }
  }

  /** Build everything into meshes. */
  finish(): THREE.Group {
    this.guards();
    let tris = 0;
    this.bakeStill();
    const blocks = this.blocks;
    for (const [key, m] of this.cells) {
      if (m.count === 0) continue;
      // what is not drawn far goes last, the band that reaches furthest first (blocks-logic.ts `Reach`)
      const bands: BoxBand[] = [];
      const base = m.idx.length;
      const tails = this.tails.get(key);
      if (tails)
        for (const far of [...tails.keys()].sort((a, b) => b - a)) {
          const box = new THREE.Box3();
          for (const i of tails.get(far)!) {
            m.idx.push(i);
            box.expandByPoint(_h.set(m.pos[i * 3]!, m.pos[i * 3 + 1]!, m.pos[i * 3 + 2]!));
          }
          bands.push({ far, end: m.idx.length, box });
        }
      // the bounds of the rest, the sphere as three makes a geometry's (the box's centre, out to the
      // furthest point): a looser one would draw the cell where it was culled without the bands
      const box = new THREE.Box3();
      const at = (i: number) => _h.set(m.pos[m.idx[i]! * 3]!, m.pos[m.idx[i]! * 3 + 1]!, m.pos[m.idx[i]! * 3 + 2]!);
      for (let i = 0; i < base; i++) box.expandByPoint(at(i));
      const sphere = new THREE.Sphere(box.getCenter(new THREE.Vector3()), 0);
      for (let i = 0; i < base; i++) sphere.radius = Math.max(sphere.radius, sphere.center.distanceToSquared(at(i)));
      sphere.radius = Math.sqrt(sphere.radius);
      const reach = { base, bands, box, sphere };
      const mesh = new THREE.Mesh(m.geometry(), this.propMat);
      const rock = key.endsWith(',r');
      Object.assign(mesh.userData, { rock, near: base }); // (the zone: what the room doesn't draw from afar, for src/convert.ts)
      const source = key.includes('|') ? key.slice(0, key.indexOf('|')) : null;
      mesh.userData.cost = source ?? 'props';
      castsStatic(mesh, mesh.geometry.boundingSphere!);
      if (rock) castsFarOnly(mesh);
      const p = rock ? null : piece(mesh, mesh.geometry.boundingBox!, reach);
      // a cell of nothing but what is not drawn far (stones on a bare butte top) is a far block of
      // its own kind: in with the rest, it would make a lone cell's block one to draw whole
      if (p) blocks.add(source ? `cell:${source}` : base ? 'cell' : 'cell far', p);
      this.watch(mesh, p, mesh.geometry.boundingSphere!, mesh.geometry.boundingBox!, Infinity, rock);
      this.group.add(mesh);
      tris += m.idx.length / 3;
    }
    this.cells.clear();
    this.tails.clear();
    this.spans.clear();
    for (const [name, m] of this.moving) {
      if (m.count === 0) continue;
      const mesh = new THREE.Mesh(m.geometry(), this.propMat);
      mesh.name = name;
      this.group.add(mesh);
      this.movers.set(name, mesh);
      tris += m.idx.length / 3;
    }
    this.moving.clear();
    for (const [name, k] of this.kinds) {
      for (const [key, cell] of k.cells) {
        const n = cell.m.length / 16;
        const im = new THREE.InstancedMesh(k.geo, k.mat, n);
        im.instanceMatrix.array.set(cell.m);
        for (let i = 0; i < n; i++) im.setColorAt(i, _col.setRGB(cell.c[i * 3]!, cell.c[i * 3 + 1]!, cell.c[i * 3 + 2]!));
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        im.computeBoundingBox();
        im.userData.cost = `kind:${name}`;
        im.userData.past = k.maxDist;
        const rock = key.endsWith(',r');
        if (k.shadow) castsStatic(im, im.boundingSphere!);
        if (k.shadow && rock) castsFarOnly(im);
        const p = rock ? null : piece(im, im.boundingBox!);
        if (p) blocks.add(`kind:${name}`, p);
        this.watch(im, p, im.boundingSphere!, im.boundingBox!, k.maxDist < 1e8 ? k.maxDist : Infinity, rock);
        this.group.add(im);
        tris += (k.geo.index!.count / 3) * n;
      }
      k.cells.clear();
    }
    // far blocks: a block of cells, or of one kind's batches, drawn as one when all of it is far
    const casts = (o: THREE.Object3D) => castsStatic(o, (o as THREE.InstancedMesh).boundingSphere ?? (o as THREE.Mesh).geometry.boundingSphere!);
    for (const whole of blocks.build((group) =>
      group === 'cell' || group === 'cell far'
        ? { type: 'mesh', made: casts }
        : group.startsWith('cell:')
          ? { type: 'mesh', made: (o) => (casts(o), (o.userData.source = group.slice(5))) }
          : { type: 'instanced', made: this.kinds.get(group.slice(5))!.shadow ? casts : undefined },
    )) {
      const geo = (whole as THREE.Mesh).geometry;
      whole.userData.cost = whole.userData.source ?? 'props';
      for (const [name, k] of this.kinds) if (k.geo === geo) whole.userData.cost = `kind:${name}`;
      this.group.add(whole);
    }
    this.buildSigns();
    this.tris = tris;
    return this.group;
  }
  tris = 0;
  count = 0;
  private watched: Watched[] = [];
  /** The far blocks of the cells and the scatter (blocks.ts). */
  readonly blocks = new Blocks();

  /**
   * Note a built cell for the cull. (A cell in the rock casts no near shadow,
   * above: nothing ever reads it, cull-logic.ts. The far, static map keeps it.)
   */
  private watch(o: THREE.Object3D, p: Piece | null, s: THREE.Sphere, b: THREE.Box3, d: number, rock: boolean): void {
    const mesa = !rock && b.min.y >= MESA_TOP;
    if (d === Infinity && !rock && !mesa) return;
    this.watched.push({ o, p, c: s.center.clone(), r: s.radius, d, rock, mesa, minY: b.min.y });
  }

  /**
   * Hide what the camera cannot be seeing: small clutter too far to read,
   * the mines from afar, the mesa tops from deep in the rock. Distance and
   * rock hide a cell outright (it casts nothing the picture needs then); a
   * mesa top only leaves the camera's own layer, so it still casts.
   */
  cull(cam: THREE.Vector3): void {
    const sky = this.ground.skyAt ? this.ground.skyAt(cam.x, cam.y, cam.z) : 1;
    for (const f of this.watched) {
      const dist = f.c.distanceTo(cam);
      const want = dist - f.r < f.d && (!f.rock || rockSeen(dist, f.r));
      const sees = !f.mesa || !mesaHidden(f.minY, cam.y, sky);
      if (f.p) {
        f.p.want = want;
        f.p.sees = sees;
      } else f.o.visible = want;
    }
    // then each block is shown whole or by its pieces, as they want
    this.blocks.update(cam);
  }
}
