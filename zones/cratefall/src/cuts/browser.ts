// Cut: the browser. The room paints signs and tiles on canvases, and loads models and pictures from its own site.
// Here they are files in assets/ (tools/import-assets.ts). Import this before any of the room's code.
import { createCanvas, loadImage, Path2D, type Canvas } from '@napi-rs/canvas';
import { existsSync, readFileSync } from 'node:fs';
import { resolveObjectURL } from 'node:buffer';
import { fileURLToPath } from 'node:url';

const HOME = process.env.CRATEFALL_PUBLIC ?? fileURLToPath(new URL('../../assets/', import.meta.url)), SITE = 'http://room/';
/** Every file the room asked for, and those it asked for that aren't here. */
export const asked = new Set<string>(), missing = new Set<string>();
/** Work the room started and never waits for itself. */
export const waiting: Promise<unknown>[] = [];

/** The bytes behind an address of the room's own site, a blob or a data address. */
async function bytesOf(url: string): Promise<Buffer | null> {
  if (url.startsWith('blob:')) { const b = resolveObjectURL(url); return b ? Buffer.from(await b.arrayBuffer()) : null; }
  if (url.startsWith('data:')) return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  const path = decodeURIComponent(new URL(url, SITE).pathname).slice(1); asked.add(path);
  if (!existsSync(HOME + path)) { missing.add(path); return null; }
  return readFileSync(HOME + path);
}
/** What the room calls instead of fetch(), which is refused while a zone builds. */
export async function fetchFile(from: string | { url: string }): Promise<Response> {
  const b = await bytesOf(typeof from === 'string' ? from : from.url);
  return b ? new Response(new Uint8Array(b), { headers: { 'content-length': String(b.length) } }) : new Response(null, { status: 404 });
}

type Hear = (e: unknown) => void;
/** An <img>: its pixels sit on a canvas. */
export class Picture {
  width = 0; height = 0; canvas: Canvas | null = null; style = {}; crossOrigin = ''; onload: Hear | null = null; onerror: Hear | null = null;
  private heard: Record<string, Hear[]> = {}; private from = '';
  addEventListener(what: string, f: Hear): void { (this.heard[what] ??= []).push(f); }
  removeEventListener(): void {}
  private say(what: 'load' | 'error'): void { const e = { target: this, type: what }; this[`on${what}`]?.call(this, e); for (const f of this.heard[what] ?? []) f.call(this, e); }
  get src(): string { return this.from; }
  set src(url: string) {
    this.from = url;
    waiting.push(bytesOf(url).then(async (b) => {
      if (!b) return this.say('error');
      this.canvas = await canvasOf(b); this.width = this.canvas.width; this.height = this.canvas.height; this.say('load');
    }));
  }
  get naturalWidth(): number { return this.width; }
  get naturalHeight(): number { return this.height; }
  async decode(): Promise<void> {}
  close(): void {}
}
async function canvasOf(bytes: Uint8Array): Promise<Canvas> {
  const i = await loadImage(Buffer.from(bytes)), c = createCanvas(i.width, i.height); c.getContext('2d').drawImage(i, 0, 0); return c;
}

/** Takes any call or property and gives back another of itself: the parts of a page that nobody looks at. */
export const nothing: any = new Proxy(function () {}, {
  get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === Symbol.iterator ? function* () {} : k === 'length' ? 0 : nothing),
  apply: () => nothing, construct: () => nothing, set: () => true, has: () => true,
});
const make = (kind: string): unknown => {
  if (kind === 'img') return new Picture();
  if (kind !== 'canvas') return nothing;
  const c = createCanvas(300, 150), get = c.getContext.bind(c) as (k: '2d') => ReturnType<Canvas['getContext']>;
  return Object.assign(c, { style: {}, getContext(k: string) {
    if (k !== '2d') return null;
    const g = get(k) as any; if (!g.ours) { const draw = g.drawImage.bind(g); Object.assign(g, { ours: true, drawImage: (i: unknown, ...a: unknown[]) => draw(i instanceof Picture ? i.canvas : i, ...a) }); } return g;
  } });
};

/** A page's worker that unpacks models. It runs its own script here, in the same process, so the order never changes. */
class Worker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  private ready: Promise<{ onmessage: (e: { data: unknown }) => void }>;
  constructor(url: string) {
    this.ready = (resolveObjectURL(url) as Blob).text().then((code) => {
      const self = Object.assign(Object.create(globalThis), { postMessage: (m: unknown) => this.onmessage?.({ data: m }) });
      self.onmessage = new Function('self', 'postMessage', 'process', `var onmessage;${code}\n;return onmessage;`)(self, self.postMessage, undefined);
      return self;
    });
  }
  postMessage(m: unknown): void { const c = structuredClone(m); void this.ready.then((w) => w.onmessage({ data: c })); }
  addEventListener(what: string, f: (e: { data: unknown }) => void): void { if (what === 'message') this.onmessage = f; }
  terminate(): void {}
}

const g = globalThis as any, kept = new Map<string, string>(), RealRequest = g.Request;
Object.assign(g, {
  window: g, self: g, Path2D, Worker,
  document: new Proxy({ baseURI: SITE, hidden: false, createElement: make, createElementNS: (_: string, kind: string) => make(kind) } as Record<string, unknown>, { get: (t, k: string) => (k in t ? t[k] : nothing) }),
  location: new URL(SITE), localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) },
  matchMedia: () => ({ matches: false, addEventListener() {} }), requestAnimationFrame: () => 0, addEventListener() {}, removeEventListener() {},
  MutationObserver: class { observe() {} disconnect() {} }, ProgressEvent: class extends Event { constructor(t: string, o: object = {}) { super(t); Object.assign(this, o); } },
  createImageBitmap: async (from: Blob) => { const p = new Picture(); p.canvas = await canvasOf(new Uint8Array(await from.arrayBuffer())); p.width = p.canvas.width; p.height = p.canvas.height; return p; },
  Request: class extends RealRequest { constructor(at: unknown, o?: unknown) { super(typeof at === 'string' ? new URL(at, SITE).href : at, o); } },
});
/** three.js's own loaders call fetch(). This points it at the zone's files, inside a build and out of it. */
export function useFiles(): () => void { const before = g.fetch; g.fetch = fetchFile; return () => { g.fetch = before; }; }
