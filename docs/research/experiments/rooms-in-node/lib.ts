// Shared harness: run a room's own modules in Bun with no browser, then count what they built.
// Read-only on the rooms. Every touch of a browser API is logged with the room file that asked for it.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resourceUsage } from 'node:process';

export const DEMOS = '/Users/raynos/projects/game-demos';
export const touches = new Map<string, number>();

function caller(): string {
  const lines = (new Error().stack ?? '').split('\n');
  for (const l of lines) {
    const m = l.match(/([a-z-]+-clean-room)\/src\/([^:)]+):(\d+)/);
    if (m) return `${m[2]}:${m[3]}`;
  }
  return '(three.js)';
}
function touch(what: string): void {
  const k = `${what} <- ${caller()}`;
  touches.set(k, (touches.get(k) ?? 0) + 1);
}

/** A stand-in for the browser. canvas: 'none' (getContext gives a drawing stub) or a real canvas maker. */
export function fakeBrowser(o: { publicDir?: string; makeCanvas?: (w: number, h: number) => any } = {}): void {
  const g = globalThis as any;
  const noop = () => {};
  const ctxStub = (w: number, h: number): any => new Proxy({}, {
    get(_t, p) {
      if (p === 'getImageData' || p === 'createImageData') return (a: number, b: number, c: number, d: number) => {
        const W = p === 'createImageData' ? a : c, H = p === 'createImageData' ? b : d;
        return { data: new Uint8ClampedArray(W * H * 4), width: W, height: H };
      };
      if (p === 'measureText') return () => ({ width: 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
      if (p === 'createLinearGradient' || p === 'createRadialGradient' || p === 'createConicGradient') return () => ({ addColorStop: noop });
      if (p === 'canvas') return { width: w, height: h };
      return noop;
    },
    set() { return true; },
  });
  const el = (tag: string): any => {
    touch(`document.createElement('${tag}')`);
    if (tag === 'canvas' && o.makeCanvas) {
      const c = o.makeCanvas(300, 150);
      return c;
    }
    const e: any = { tagName: tag.toUpperCase(), style: { setProperty: noop }, dataset: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
      children: [], width: 300, height: 150,
      addEventListener: noop, removeEventListener: noop, setAttribute: noop, removeAttribute: noop, append: noop, appendChild: (x: any) => x, remove: noop, prepend: noop,
      querySelector: () => null, querySelectorAll: () => [], getBoundingClientRect: () => ({ x: 0, y: 0, width: 1280, height: 720, left: 0, top: 0 }),
      getContext(kind: string) { touch(`canvas.getContext('${kind}')`); return kind === '2d' ? ctxStub(e.width, e.height) : null; },
    };
    return e;
  };
  g.document = { createElement: el, createElementNS: (_: string, t: string) => el(t), body: el('body'), head: el('head'), documentElement: el('html'), addEventListener: noop, removeEventListener: noop, querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, visibilityState: 'visible', hidden: false };
  g.window ??= g; g.self ??= g;
  g.location ??= new URL('http://zone.local/?');
  g.innerWidth = 1280; g.innerHeight = 720; g.devicePixelRatio = 1;
  g.matchMedia ??= () => ({ matches: false, addEventListener: noop, addListener: noop });
  g.addEventListener ??= noop; g.removeEventListener ??= noop;
  g.requestAnimationFrame ??= (f: any) => setTimeout(() => f(performance.now()), 0);
  g.screen ??= { width: 1920, height: 1080 };
  const Req = g.Request; g.Request = class extends Req { constructor(u: any, i?: any) { super(typeof u === 'string' && !/^[a-z]+:/i.test(u) ? new URL(u, 'http://zone.local/').href : u, i); } };
  g.ProgressEvent ??= class { constructor(public type: string) {} };
  g.localStorage ??= { getItem: () => null, setItem: noop, removeItem: noop };
  if (o.publicDir) {
    const real = g.fetch;
    g.fetch = async (u: any, i: any) => {
      const s = String(u?.url ?? u);
      let p = s.replace(/^http:\/\/zone\.local\//, '').replace(/^file:\/\//, '').replace(/[?#].*$/, '');
      if (!p.startsWith('/') || !existsSync(p)) p = `${o.publicDir}/${p.replace(/^(undefined|\.?\/)+/, '')}`;
      touch(`fetch(${p.replace(DEMOS, '')})`);
      if (!existsSync(p)) { if (/^(blob|data):/.test(s)) return real(u, i); return new Response(null, { status: 404 }); }
      return new Response(readFileSync(p), { status: 200 });
    };
  }
}

/** Make Math.random repeatable, and say who called it. */
export let uuid = 0;
export function seedRandom(seed = 1): () => number {
  let n = 0, a = seed >>> 0;
  Math.random = () => {
    n++;
    if (process.env.TRACE) { const st = new Error().stack ?? ''; if (st.includes('generateUUID')) uuid++; else touch('Math.random'); }
    a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return () => n;
}

export interface Tally { [k: string]: any }

/** Count a scene the way rooms-export.md does: unique and placed triangles, instances, materials, textures. */
export function tally(root: any, opts: { skip?: (o: any) => boolean } = {}): Tally {
  const geos = new Map<any, number>(), mats = new Set<any>(), tex = new Map<any, string>();
  const t: Tally = { objects: 0, meshes: 0, hidden: 0, skinned: 0, instanced: 0, instances: 0, placedTris: 0, shownTris: 0, capacity: 0, lights: 0, noGeometry: 0, bytes: 0 };
  const hash = createHash('sha256');
  const tris = (g: any): number => { const c = g.index ? g.index.count : g.attributes.position?.count ?? 0; const dr = g.drawRange?.count ?? Infinity; return Math.floor(Math.min(c, dr) / 3); };
  const top = new Map<string, number>();
  const visit = (o: any, vis: boolean, name: string): void => {
    if (opts.skip?.(o)) return;
    t.objects++;
    const v = vis && o.visible;
    const nm = o.name || name;
    if (o.isLight) t.lights++;
    if (o.isMesh || o.isPoints || o.isLine) {
      const g = o.geometry;
      if (o.isMesh && g?.attributes) {
        t.meshes++; if (!v) t.hidden++; if (o.isSkinnedMesh) t.skinned++;
        const n = tris(g);
        const inst = o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? (Number.isFinite(g.instanceCount) ? g.instanceCount : Math.max(...Object.values(g.attributes).filter((a: any) => a.isInstancedBufferAttribute).map((a: any) => a.count))) : 1;
        if (o.isInstancedMesh || g.isInstancedBufferGeometry) { t.instanced++; t.instances += inst; }
        t.placedTris += n * inst; if (v) t.shownTris += n * inst; if (o.isInstancedMesh) t.capacity += o.instanceMatrix.count;
        top.set(nm || '(unnamed)', (top.get(nm || '(unnamed)') ?? 0) + n * inst);
        if (!geos.has(g)) {
          geos.set(g, n);
          for (const a of [...Object.values(g.attributes), g.index].filter(Boolean) as any[]) {
            const arr = a.isInterleavedBufferAttribute ? a.data.array : a.array;
            if (!arr) { t.noGeometry++; continue; }
            t.bytes += arr.byteLength;
            hash.update(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
          }
        }
        o.updateWorldMatrix(true, false);
        hash.update(new Uint8Array(new Float32Array(o.matrixWorld.elements).buffer));
        if (o.isInstancedMesh) hash.update(new Uint8Array(o.instanceMatrix.array.buffer, o.instanceMatrix.array.byteOffset, o.instanceMatrix.array.byteLength));
      }
      for (const m of [o.material].flat()) if (m) mats.add(m);
    }
    for (const c of o.children) visit(c, v, nm);
  };
  visit(root, true, '');
  t.uniqueGeos = geos.size; t.uniqueTris = [...geos.values()].reduce((a, b) => a + b, 0);
  const kinds: Record<string, number> = {}; let patched = 0;
  const proto = Object.getPrototypeOf;
  for (const m of mats) {
    kinds[m.type] = (kinds[m.type] ?? 0) + 1;
    if (Object.hasOwn(m, 'onBeforeCompile') || proto(m)?.constructor?.name === 'Patched') patched++;
    const add = (x: any) => { if (x?.isTexture) { const im = x.image; tex.set(x, `${x.constructor.name} ${im?.width ?? '?'}x${im?.height ?? '?'}${im?.depth ? 'x' + im.depth : ''} ${ArrayBuffer.isView(im?.data) ? 'pixels' : im?.getContext ? 'canvas' : im?.width ? 'image' : 'EMPTY'}`); } };
    for (const v of Object.values(m)) add(v);
    for (const u of Object.values(m.uniforms ?? {}) as any[]) { add(u?.value); if (Array.isArray(u?.value)) u.value.forEach(add); }
  }
  t.materials = mats.size; t.kinds = kinds; t.patched = patched;
  t.textures = tex.size; t.textureList = [...tex.values()].sort().reduce((a: any, k) => ((a[k] = (a[k] ?? 0) + 1), a), {});
  t.hash = hash.digest('hex').slice(0, 16);
  t.top = Object.fromEntries([...top.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25));
  return t;
}

const M = (n: number) => (n / 1e6).toFixed(2) + 'M';
export function report(room: string, t: Tally, times: Record<string, number>, extra: Record<string, unknown> = {}): void {
  const raw = resourceUsage().maxRSS; const mem = raw > 1e8 ? raw / 1048576 : raw / 1024;
  const L: Map<string, number> = (globalThis as any).__loaded ?? new Map(); const by: Record<string, number> = {}; let lines = 0;
  for (const [f, n] of L) { const k = f.split('/').slice(0, -1).join('/') || '.'; by[k] = (by[k] ?? 0) + n; lines += n; }
  const out = { sourceFiles: L.size, sourceLines: lines, linesByFolder: by, files: Object.fromEntries(L), room, runtime: process.versions.bun ? `bun ${Bun.version}` : `node ${process.version}`, uuidRandoms: uuid, times, peakRssMB: Math.round(mem), ...t, ...extra,
    touches: Object.fromEntries([...touches.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60)) };
  console.log(`\n== ${room}  meshes ${t.meshes} (hidden ${t.hidden}, skinned ${t.skinned})  unique shapes ${t.uniqueGeos}  unique tris ${M(t.uniqueTris)}  placed ${M(t.placedTris)} (shown ${M(t.shownTris)}, capacity ${t.capacity})  instanced ${t.instanced}/${t.instances}  mats ${t.materials} patched ${t.patched}  tex ${t.textures}  lights ${t.lights}  ${(t.bytes / 1e6).toFixed(0)} MB  hash ${t.hash}  peak ${Math.round(mem)} MB`);
  console.log('times ms', times, extra);
  console.log('kinds', t.kinds); console.log('textures', t.textureList);
  console.log('top', t.top); console.log('touches', out.touches);
  writeFileSync(new URL(`./out-${room}.json`, import.meta.url), JSON.stringify(out, null, 1));
}
export const clock = () => { const times: Record<string, number> = {}; let t0 = performance.now(); return { times, lap(n: string) { times[n] = Math.round(performance.now() - t0); t0 = performance.now(); } }; };
