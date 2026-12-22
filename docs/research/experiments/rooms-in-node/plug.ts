// What Vite does for the rooms, done by Bun at load time: import.meta.glob, import.meta.env and virtual: imports.
// Also a real canvas and a real image decoder, so painted and photographed textures hold true pixels.
import { plugin } from 'bun';
import { existsSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import * as C from '@napi-rs/canvas';
import { DEMOS } from './lib';

const G = globalThis as any;
G.__zoneEnv = { DEV: false, PROD: true, BASE_URL: './', MODE: 'production' };

function globMap(file: string, args: string): string {
  const pats = [...args.matchAll(/['"`]([^'"`]+)['"`]/g)].map((m) => m[1]).filter((p) => p.startsWith('.') || p.startsWith('!'));
  const dir = dirname(file), out = new Set<string>();
  for (const p of pats) for (const f of new Bun.Glob(p.replace(/^\.\//, '')).scanSync({ cwd: dir })) out.add(f.startsWith('.') ? f : './' + f);
  return '({' + [...out].sort().map((f) => `${JSON.stringify(f)}: () => import(${JSON.stringify(f)})`).join(',') + '})';
}
plugin({
  name: 'rooms',
  setup(b) {
    b.onLoad({ filter: /-clean-room\/src\/.*\.ts$/ }, ({ path }) => {
      let s = readFileSync(path, 'utf8'); (G.__loaded ??= new Map()).set(path.replace(/^.*-clean-room\/src\//, ''), s.split('\n').length - 1);
      if (s.includes('import.meta.glob')) s = s.replace(/import\.meta\.glob(?:<[^(]*>)?\(([\s\S]*?)\)/g, (_m, a) => globMap(path, a));
      if (s.includes('import.meta.env')) s = s.replaceAll('import.meta.env', 'globalThis.__zoneEnv');
      s = s.replace(/(from\s+['"][^'"]+)\?(url|raw|inline)[^'"]*(['"])/g, '$1$3');
      return { contents: s, loader: 'ts' };
    });
    // import x from './f.bin?url&inline' / '?url' / '?raw'
    b.onLoad({ filter: /-clean-room\/src\/.*\.(bin|webp|png|jpg|glb|hdr)$/ }, ({ path }) => ({ contents: `export default ${JSON.stringify('data:application/octet-stream;base64,' + readFileSync(path).toString('base64'))}`, loader: 'js' }));
    b.onLoad({ filter: /\.css$/ }, () => ({ contents: '', loader: 'js' }));
    b.onResolve({ filter: /^virtual:/ }, (a) => ({ path: a.path, namespace: 'virtual' }));
    b.onLoad({ filter: /.*/, namespace: 'virtual' }, (a) => ({ contents: `export default ${JSON.stringify('/' + a.path)}`, loader: 'js' }));
  },
});

export const imagesRead: string[] = [];
/** Real pixels: canvases that draw, <img> and createImageBitmap that decode files from the room's public folder. */
export function realPixels(publicDir: string): void {
  const resolve = (u: string): string => {
    const p = decodeURIComponent(String(u).replace(/^https?:\/\/[^/]+\//, '').replace(/^file:\/\//, '').replace(/[?#].*$/, ''));
    return p.startsWith('/') && existsSync(p) ? p : `${publicDir}/${p.replace(/^(undefined|\.?\/)+/, '')}`;
  };
  const mkCanvas = (w = 300, h = 150): any => {
    const c = C.createCanvas(w, h) as any;
    c.style = {}; c.addEventListener = () => {}; c.removeEventListener = () => {}; c.setAttribute = () => {};
    const get = c.getContext.bind(c);
    c.getContext = (k: string, o: any) => (k === '2d' ? get('2d', o) : null);
    return c;
  };
  const mkImage = (): any => {
    const im = new C.Image() as any, on: Record<string, any[]> = {};
    im.addEventListener = (t: string, f: any) => (on[t] ??= []).push(f);
    im.removeEventListener = () => {}; im.style = {}; im.decode = async () => {};
    const proto = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(im), 'src')!;
    let url = '';
    Object.defineProperty(im, 'src', { get: () => url, set(v: string) {
      url = v; const p = resolve(v);
      const fire = (t: string, e: any) => { for (const f of on[t] ?? []) f.call(im, e); im['on' + t]?.(e); };
      if (!existsSync(p)) { setTimeout(() => fire('error', new Error('no file ' + p)), 0); return; }
      imagesRead.push(p.replace(DEMOS, ''));
      C.loadImage(readFileSync(p)).then((d: any) => { proto.set!.call(im, readFileSync(p)); im.__decoded = d; fire('load', { target: im }); }, (e: any) => fire('error', e));
    } });
    return im;
  };
  const doc = G.document, make = doc.createElement;
  doc.createElement = (t: string) => (t === 'canvas' ? mkCanvas() : t === 'img' ? mkImage() : make(t));
  doc.createElementNS = (_: string, t: string) => doc.createElement(t);
  doc.baseURI = 'http://zone.local/';
  G.Image = class { constructor() { return mkImage(); } };
  G.OffscreenCanvas = class { constructor(w: number, h: number) { return mkCanvas(w, h); } };
  G.ImageData ??= C.ImageData; G.Path2D ??= C.Path2D;
  G.createImageBitmap = async (b: any) => {
    if (b instanceof Blob || b?.arrayBuffer) { const im: any = await C.loadImage(Buffer.from(await b.arrayBuffer())); im.close = () => {}; imagesRead.push('(blob)'); return im; }
    return b;
  };
}

/** A thing that takes any call, property or construction and gives back another one (for the UI, input and renderer). */
export function sink(): any {
  return new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : k === Symbol.iterator ? function* () {} : k === 'length' ? 0 : sink()),
    apply: () => sink(), construct: () => sink(), set: () => true, has: () => true,
  });
}
