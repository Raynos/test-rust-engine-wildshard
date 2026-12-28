// The one page everything lettered in the world is printed on: shop boards, wanted posters,
// handbills, crate stencils, bottle labels, playing cards. It is set in the game's own type
// (letters.ts) on a canvas at boot, each piece at the size it is seen at, and drawn in one draw.
//
// What stands on a loose thing (a stencil on a crate) is shown while the thing is drawn close, so
// the page's list of triangles is made again with the field's (field.ts).
import * as THREE from 'three';
import { texture, uv } from 'three/tsl';
import type { MeshBuilder } from '../../chars/build.ts';
import { makeLit } from '../../render/lit.ts';
import type { SignStyle } from '../dress.ts';
import { SIGN_H, SIGN_ROOM, letterSign } from '../signs.ts';
import { lineWidth, set } from './letters.ts';
import type { Face } from './letters.ts';
import { PRINTS } from './bills.ts';
import type { Painter } from './bills.ts';
import { JOBS } from './jobs.ts';
import type { When } from '../../game/data/town-stages.ts';

type Ctx = CanvasRenderingContext2D;

/** Steady numbers out of a name, so a board wears the same way every time. */
export function rng(name: string): () => number {
  let s = 2166136261;
  for (let i = 0; i < name.length; i++) s = Math.imul(s ^ name.charCodeAt(i), 16777619);
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Cell {
  w: number;
  h: number;
  x: number;
  y: number;
  paint: (c: Ctx, w: number, h: number) => void;
}

export interface Density {
  /** Points a metre: boards over a door, and paper held to the eye. */
  board: number;
  paper: number;
}
export const DENSE: Record<'phone' | 'desktop', Density> = { phone: { board: 120, paper: 480 }, desktop: { board: 190, paper: 760 } };

const SHOW = /bell|saloon|hotel|house|race|last drop|theat|mercantile|store|cider|dance/i;
const faceOf = (text: string): Face => (SHOW.test(text) ? 'tuscan' : 'slab');

/** How tall the letters are for a size of signs.ts, which counts in a cell 128 high: a name's, and a small line's. */
const NAME = 0.927;
const SMALL = 0.667;
/** How far a line may be set narrower than it is cut before it is set smaller. */
const TIGHT = 0.82;
const NAME_GAP = 0.13;
const SMALL_GAP = 0.22;
const NAME_WIDE = 1.12;

/** A painted board as it hangs: its words and its size in metres. */
export interface Board {
  text: string;
  style: SignStyle;
  w: number;
  h: number;
}

export interface BoardLine {
  text: string;
  face: Face;
  /** What signs.ts letters it at. */
  size: number;
  /** Height of its letters and its middle down from the top, and the narrowest it can be set, all as parts of the board's height. */
  h: number;
  y: number;
  w: number;
}

/** The room for words on a board `aspect` times as wide as it is high, inside its rules: a part of its height. */
export const boardRoom = (aspect: number): number => aspect - Math.min(1, aspect * 0.4) * 0.42;

/** A board's words in the game's own type, each line sized to the board by signs.ts. */
export function boardLines(text: string, sub: string | undefined, aspect: number): BoardLine[] {
  const face = faceOf(text);
  const label = text.toUpperCase();
  const room = boardRoom(aspect);
  const high = (name: boolean, px: number): number => (px * (name ? NAME : SMALL)) / SIGN_H;
  const long = (words: string, name: boolean, px: number): number =>
    (lineWidth(words, name ? face : 'gothic', (name ? NAME_GAP : SMALL_GAP) * 100, name ? NAME_WIDE : 1) * high(name, px) * TIGHT) / 100;
  // (signs.ts fits to the room of a cell four times as wide as it is high: this board's is told in that measure)
  const lines = letterSign(text, sub, (words, px) => (long(words, words === label, px) * SIGN_ROOM) / room);
  return lines.map((l, i) => ({ text: l.text, face: i ? 'gothic' : face, size: l.size, h: high(!i, l.size), y: l.y / SIGN_H, w: long(l.text, !i, l.size) }));
}

/** A board as a sign painter left it, and as ten summers have. */
export function paintBoard(c: Ctx, W: number, H: number, text: string, st: SignStyle, tall: number): void {
  const r = rng(text + (st.bg ?? ''));
  const bg = st.bg ?? '#6b4a2c';
  const edge = st.border ?? '#e9d3a0';
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  // the boards it is made of: a tone each, a dark joint between
  const n = Math.max(1, Math.round(tall / 0.24));
  for (let i = 0; i < n; i++) {
    c.fillStyle = r() < 0.5 ? `rgba(0,0,0,${0.03 + r() * 0.09})` : `rgba(255,236,205,${0.02 + r() * 0.06})`;
    c.fillRect(0, (i * H) / n, W, H / n);
  }
  for (let k = 0; k < H * 1.1; k++) {
    const w = W * (0.05 + r() * 0.35);
    c.fillStyle = r() < 0.55 ? `rgba(0,0,0,${0.03 + r() * 0.07})` : `rgba(255,232,196,${0.02 + r() * 0.06})`;
    c.fillRect(r() * W - w / 2, r() * H, w, 0.6 + r() * 1.2);
  }
  // sun on the upper half, road dust on the lower
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, 'rgba(255,240,215,0.10)');
  g.addColorStop(0.5, 'rgba(255,240,215,0)');
  g.addColorStop(1, 'rgba(60,24,8,0.22)');
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  // rules: a heavy one with its corners cut in, a fine one inside it
  const rule = (inset: number, w: number, cut: number) => {
    c.strokeStyle = edge;
    c.lineWidth = w;
    c.beginPath();
    const [a, b, e, f] = [inset, inset, W - inset, H - inset];
    c.moveTo(a + cut, b);
    c.lineTo(e - cut, b);
    c.quadraticCurveTo(e - cut, b + cut, e, b + cut);
    c.lineTo(e, f - cut);
    c.quadraticCurveTo(e - cut, f - cut, e - cut, f);
    c.lineTo(a + cut, f);
    c.quadraticCurveTo(a + cut, f - cut, a, f - cut);
    c.lineTo(a, b + cut);
    c.quadraticCurveTo(a + cut, b + cut, a + cut, b);
    c.closePath();
    c.stroke();
  };
  const u = Math.min(H, W * 0.4);
  if (st.border !== st.bg) {
    rule(u * 0.06, Math.max(1.5, u * 0.028), u * 0.11);
    if (H > 60) rule(u * 0.115, Math.max(0.8, u * 0.009), u * 0.085);
  }
  // the lettering: a dropped shade down to the right, then the letter, with a lit edge
  const ink = st.ink ?? '#f3e2b5';
  const dark = lum(ink) > lum(bg);
  const pad = u * 0.21;
  const max = boardRoom(W / H) * H;
  const lines = boardLines(text, st.sub, W / H);
  lines.forEach((l, i) => {
    const lh = l.h * H;
    const y = l.y * H - lh / 2;
    if (!i) {
      const shadow = { ink: dark ? 'rgba(14,6,4,0.8)' : 'rgba(255,244,220,0.45)', dx: lh * 0.075, dy: lh * 0.085, steps: Math.max(2, Math.round(lh * 0.07)) };
      set(c, l.text, { x: W / 2, y, h: lh, max, face: l.face, ink, gap: NAME_GAP, squeeze: NAME_WIDE, shade: shadow });
      return;
    }
    const w = set(c, l.text, { x: W / 2, y, h: lh, max, face: l.face, ink: edge, gap: SMALL_GAP });
    if (lines.length > 2) return;
    // a rule running out each side of it
    c.fillStyle = edge;
    const gap = W / 2 - w / 2 - pad;
    if (gap > u * 0.16) for (const s of [-1, 1]) c.fillRect(s < 0 ? pad : W - pad - gap + u * 0.08, l.y * H - H * 0.007, gap - u * 0.08, Math.max(1, H * 0.014));
  });
  wear(c, W, H, r, 0.5 + r() * 0.5, n);
}

function lum(css: string): number {
  const v = parseInt(css.slice(1), 16);
  return ((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.59 + (v & 255) * 0.11;
}

/** Paint gone from the edges, the joints and round the nails, bare grey wood under it. */
function wear(c: Ctx, W: number, H: number, r: () => number, much: number, joints: number): void {
  const chip = (x: number, y: number, s: number) => {
    c.fillStyle = r() < 0.5 ? '#8d7a62' : '#6f5c48';
    c.beginPath();
    const k = 5;
    for (let i = 0; i < k; i++) {
      const a = (i / k) * Math.PI * 2;
      const q = s * (0.5 + r() * 0.8);
      c.lineTo(x + Math.cos(a) * q * 2.6, y + Math.sin(a) * q * 0.8);
    }
    c.fill();
  };
  const m = Math.round((W + H) * 0.055 * much);
  for (let i = 0; i < m; i++) {
    const s = 0.7 + r() * r() * H * 0.028;
    const t = r();
    if (t < 0.35) chip(r() * W, r() < 0.5 ? r() * H * 0.05 : H - r() * H * 0.07, s * 1.4);
    else if (t < 0.55) chip(r() < 0.5 ? r() * H * 0.08 : W - r() * H * 0.08, r() * H, s * 1.3);
    else if (joints > 1 && t < 0.85) chip(r() * W, (Math.ceil(r() * (joints - 1)) * H) / joints + (r() - 0.5) * 2, s);
    else chip(r() * W, r() * H, s * 0.7);
  }
  for (let i = 1; i < joints; i++) {
    c.fillStyle = 'rgba(12,6,4,0.62)';
    c.fillRect(0, (i * H) / joints - 0.8, W, Math.max(1.2, H * 0.012));
    c.fillStyle = 'rgba(255,235,205,0.12)';
    c.fillRect(0, (i * H) / joints + Math.max(0.6, H * 0.008), W, 1);
  }
  // nails, and what has run down from them
  for (const x of [0.035, 0.965])
    for (let i = 0; i < joints; i++) {
      const nx = W * x;
      const ny = ((i + 0.5) * H) / joints;
      const g = c.createLinearGradient(0, ny, 0, ny + H * 0.2);
      g.addColorStop(0, 'rgba(96,40,16,0.55)');
      g.addColorStop(1, 'rgba(96,40,16,0)');
      c.fillStyle = g;
      c.fillRect(nx - H * 0.008, ny, H * 0.016, H * 0.2);
      c.fillStyle = '#241c18';
      c.beginPath();
      c.arc(nx, ny, Math.max(1, H * 0.014), 0, 7);
      c.fill();
    }
}

export class PrintPage {
  /** Re-ink only the affected cells. UVs, geometry and texture stay put. */
  reprint?: (prefix: string, replace?: Painter['paint']) => void;
  mesh: THREE.Mesh | null = null;
  private cells = new Map<string, Cell>();
  /** Four corners a print: where, and which cell. */
  private pos: number[] = [];
  private tone: number[] = [];
  private of: Cell[] = [];
  /** The prints fixed to the world come first, then those on things, each with the thing's number. */
  private loose: { q: number; owner: number }[] = [];
  private idx: THREE.BufferAttribute | null = null;
  /** Set while something is built that is there from one stage of the story to another (dress.ts `staged`). */
  when: When | null = null;
  private whens = new Map<number, When>();
  private dense: Density = DENSE.desktop;
  /** (sizes are asked for before the tier is known in a test, so the density is set once, first) */
  setDensity(d: Density): void {
    this.dense = d;
  }
  get count(): number {
    return this.of.length;
  }
  /** Does anything hung in the world start with this name? */
  has(prefix: string): boolean {
    return [...this.cells.keys()].some((k) => k.startsWith('print:' + prefix));
  }

  private cell(key: string, w: number, h: number, paint: Cell['paint']): Cell {
    let c = this.cells.get(key);
    if (!c) this.cells.set(key, (c = { w: Math.max(8, Math.round(w)), h: Math.max(8, Math.round(h)), x: 0, y: 0, paint }));
    return c;
  }

  private quad(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, cell: Cell, tone: readonly [number, number, number], owner: number): void {
    const q = this.of.length;
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
    this.tone.push(...tone);
    this.of.push(cell);
    if (owner >= 0) this.loose.push({ q, owner });
    else if (this.when) this.whens.set(q, this.when);
  }

  /** Every distinct painted board in the zone, for a check that its words fit it (signs.world.test.ts). */
  readonly boards: Board[] = [];
  /** Every painted board there is, as it hangs: its middle, and the way it faces (the same test looks behind each). */
  readonly faces: { text: string; at: THREE.Vector3; out: THREE.Vector3; across: THREE.Vector3; w: number; h: number }[] = [];
  private face(text: string, a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3): void {
    const [x, y] = [b.clone().sub(a), c.clone().sub(b)];
    this.faces.push({ text, at: a.clone().add(c).multiplyScalar(0.5), out: x.clone().cross(y).normalize(), across: x.clone().normalize(), w: x.length(), h: y.length() });
  }
  private boardCell(text: string, w: number, h: number, k: number, style: SignStyle): Cell {
    const key = `${text}|${style.bg ?? ''}|${style.ink ?? ''}|${style.border ?? ''}|${style.sub ?? ''}|${(w / h).toFixed(1)}`;
    if (!this.cells.has(key)) this.boards.push({ text, style, w, h });
    return this.cell(key, w * k, h * k, (c, W, H) => paintBoard(c, W, H, text, style, h));
  }

  /** A painted board facing local +z, centred at (cx, cy, cz) in the builder's frame. */
  board(m: MeshBuilder, text: string, cx: number, cy: number, cz: number, w: number, h: number, style: SignStyle = {}): void {
    const cell = this.boardCell(text, w, h, Math.min(this.dense.board, (this.dense.board * 3.4) / w) * (w < 1 ? 2 : 1), style);
    const v = [m.xf(cx - w / 2, cy - h / 2, cz), m.xf(cx + w / 2, cy - h / 2, cz), m.xf(cx + w / 2, cy + h / 2, cz), m.xf(cx - w / 2, cy + h / 2, cz)] as const;
    this.quad(...v, cell, [0.8, 0.8, 0.8], -1);
    this.face(text, v[0], v[1], v[2]);
  }

  /** A painted board in a frame of its own (a sign hung out over the walk), always shown: it is there to be read from afar. */
  hung(m: THREE.Matrix4, text: string, w: number, h: number, style: SignStyle): void {
    const cell = this.boardCell(text, w, h, this.dense.board * 2, style);
    const v = (x: number, y: number) => new THREE.Vector3(x, y, 0).applyMatrix4(m);
    this.quad(v(-w / 2, -h / 2), v(w / 2, -h / 2), v(w / 2, h / 2), v(-w / 2, h / 2), cell, [0.8, 0.8, 0.8], -1);
    this.face(text, v(-w / 2, -h / 2), v(w / 2, -h / 2), v(w / 2, h / 2));
  }

  /** A print by name (bills.ts), `w` wide, facing +z in the frame `m`; `owner` is the thing it is on. */
  print(m: THREE.Matrix4, name: string, w: number, tone = 0.8, owner = -1, h?: number): void {
    const p: Painter | undefined = PRINTS[name] ?? JOBS[name];
    if (!p) throw new Error(`no print called ${name}`);
    const hh = h ?? w / p.shape;
    const k = this.dense.paper * (p.fine ?? 1);
    // (one cell a print however many sizes it is hung at: the size it was drawn for)
    const cell = this.cell(`print:${name}`, p.w * k, (p.w / p.shape) * k, (c, W, H) => p.paint(c, W, H, rng(name)));
    const v = (x: number, y: number) => new THREE.Vector3(x, y, 0).applyMatrix4(m);
    this.quad(v(-w / 2, -hh / 2), v(w / 2, -hh / 2), v(w / 2, hh / 2), v(-w / 2, hh / 2), cell, [tone, tone, tone], owner);
  }

  /** Lay the cells out in rows on a page `width` wide. Returns its height. */
  private lay(width: number): number {
    const PAD = 3;
    let x = PAD;
    let y = PAD;
    let row = 0;
    for (const c of [...this.cells.values()].sort((a, b) => b.h - a.h || b.w - a.w)) {
      c.w = Math.min(c.w, width - PAD * 2);
      if (x + c.w + PAD > width) {
        x = PAD;
        y += row + PAD;
        row = 0;
      }
      c.x = x;
      c.y = y;
      x += c.w + PAD;
      row = Math.max(row, c.h);
    }
    return y + row + PAD;
  }

  build(): THREE.Mesh | null {
    // (no document, as in a test: nothing to paint the letters on, and things stand unlettered)
    if (!this.of.length || typeof document === 'undefined') return null;
    const area = [...this.cells.values()].reduce((s, c) => s + (c.w + 3) * (c.h + 3), 0);
    const W = area > 2.4e6 ? 2048 : 1024;
    let H = this.lay(W);
    // (a page has an end: what is lettered gets a little coarser until all of it is on)
    while (H > 4096) {
      for (const q of this.cells.values()) [q.w, q.h] = [Math.max(8, Math.floor(q.w * 0.95)), Math.max(8, Math.floor(q.h * 0.95))];
      H = this.lay(W);
    }
    H = Math.ceil(H / 4) * 4;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d')!;
    // (Node's stand-in canvas, world/headless.node.ts, draws nothing: there the page stays blank)
    const paint = (q: Cell) => {
      c.save();
      c.beginPath();
      c.rect(q.x, q.y, q.w, q.h);
      c.clip();
      c.translate(q.x, q.y);
      q.paint(c, q.w, q.h);
      c.restore();
    };
    if (typeof Path2D !== 'undefined') for (const q of this.cells.values()) paint(q);
    const tex = new THREE.CanvasTexture(canvas);
    // Inked again in the game, a print is painted by itself and laid over its old place on the card, one a picture: sending
    // the page again for a few of them held a phone's picture up by 120 ms.
    const wet = new Map<Cell, Cell['paint']>();
    this.reprint = (prefix, replace) => {
      for (const [key, q] of this.cells) if (key.startsWith('print:' + prefix)) wet.set(q, replace ? (ctx, w, h) => replace(ctx, w, h, rng(key)) : q.paint);
    };
    let inked = -1;
    const lay = (renderer: THREE.WebGLRenderer) => {
      const { frame } = renderer.info as unknown as { frame: number };
      const next = wet.entries().next();
      if (next.done || frame === inked) return;
      inked = frame;
      const [q, paint] = next.value;
      wet.delete(q);
      const one = document.createElement('canvas');
      one.width = q.w;
      one.height = q.h;
      const ctx = one.getContext('2d')!;
      ctx.save();
      paint(ctx, q.w, q.h);
      ctx.restore();
      const from = new THREE.CanvasTexture(one);
      from.flipY = false;
      from.colorSpace = THREE.NoColorSpace;
      from.generateMipmaps = false;
      from.minFilter = THREE.LinearFilter;
      // (the page seen from further off is made again once, with the last of them)
      (tex as { mipmapsAutoUpdate?: boolean }).mipmapsAutoUpdate = wet.size === 0;
      renderer.copyTextureToTexture(from, tex, null, new THREE.Vector2(q.x, q.y));
      from.dispose();
    };
    tex.flipY = false;
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    const n = this.of.length;
    const uvs = new Float32Array(n * 8);
    const col = new Float32Array(n * 16);
    this.of.forEach((q, i) => {
      const [u0, u1, v0, v1] = [(q.x + 0.5) / W, (q.x + q.w - 0.5) / W, (q.y + 0.5) / H, (q.y + q.h - 0.5) / H];
      uvs.set([u0, v1, u1, v1, u1, v0, u0, v0], i * 8);
      for (let k = 0; k < 4; k++) {
        col[i * 16 + k * 4] = this.tone[i * 3]!;
        col[i * 16 + k * 4 + 1] = this.tone[i * 3 + 1]!;
        col[i * 16 + k * 4 + 2] = this.tone[i * 3 + 2]!;
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    g.setAttribute('color', new THREE.BufferAttribute(col, 4));
    this.idx = new THREE.BufferAttribute(new Uint32Array(n * 6), 1);
    this.idx.setUsage(THREE.StreamDrawUsage);
    g.setIndex(this.idx);
    // (a board goes from in front of the lens: what is painted on it goes with it)
    const mat = makeLit({ map: tex, side: THREE.DoubleSide, lens: true });
    // paper torn at its edge, a stencil's ink: what is not printed is not there
    const cut = mat as unknown as { maskNode: { and(o: unknown): unknown } | null };
    const ink = texture(tex, uv()).a.greaterThan(0.5);
    (cut as { maskNode: unknown }).maskNode = cut.maskNode ? cut.maskNode.and(ink) : ink;
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = 'prints';
    mesh.onBeforeRender = lay;
    mesh.userData.cost = 'prints';
    mesh.frustumCulled = false;
    this.mesh = mesh;
    this.show(() => false);
    return mesh;
  }

  /** Make the list again: everything fixed to the world, and what is on the things `near` says are close. */
  show(near: (owner: number) => boolean, now: (w: When) => boolean = () => true): void {
    if (!this.idx) return;
    const out = this.idx.array as Uint32Array;
    let n = 0;
    const put = (q: number) => {
      const b = q * 4;
      out[n++] = b;
      out[n++] = b + 1;
      out[n++] = b + 2;
      out[n++] = b;
      out[n++] = b + 2;
      out[n++] = b + 3;
    };
    let l = 0;
    for (let q = 0; q < this.of.length; q++) {
      const o = this.loose[l];
      if (o && o.q === q) {
        l++;
        if (near(o.owner)) put(q);
      } else {
        const w = this.whens.get(q);
        if (!w || now(w)) put(q);
      }
    }
    this.idx.addUpdateRange(0, n);
    this.idx.needsUpdate = true;
    this.mesh!.geometry.setDrawRange(0, n);
  }
}
