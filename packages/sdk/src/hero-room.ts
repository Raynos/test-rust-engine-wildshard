// Runs a game's own code in Node, so that its animator can be recorded. Nothing of the game is changed or copied.
//
// The game is bundled with the esbuild of its own folder, and finds just enough of a browser to load a model:
// its files, a decoder for Draco, and pictures without pixels. It can't draw.
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Random } from './random.ts';

const HOME = 'http://room/';

interface Esbuild { build(options: object): Promise<{ outputFiles: { text: string }[] }> }

/** Three's Draco decoder is a script for browsers. This runs it here, in place of the loader that needs workers. */
const DRACO = `
import * as THREE from 'three';
export class DRACOLoader {
  setDecoderPath() { return this; } setDecoderConfig() { return this; } setWorkerLimit() { return this; } preload() { return this; } dispose() { return this; }
  decodeDracoFile(buffer, done, ids, types, space, fail) { this.decode(buffer, ids, types).then(done, fail); }
  async decode(buffer, ids, types) {
    const d = await globalThis.__draco, coder = new d.Decoder(), mesh = new d.Mesh(), bytes = new Int8Array(buffer);
    const ok = coder.DecodeArrayToMesh(bytes, bytes.length, mesh);
    if (!ok.ok()) throw new Error('Draco: ' + ok.error_msg());
    const g = new THREE.BufferGeometry(), points = mesh.num_points(), faces = mesh.num_faces();
    const read = (Kind, count, get) => {
      const size = count * Kind.BYTES_PER_ELEMENT, at = d._malloc(size);
      get(size, at);
      const out = new Kind(d.HEAPU8.buffer.slice(at, at + size));
      d._free(at);
      return out;
    };
    const kinds = { Float32Array: d.DT_FLOAT32, Int8Array: d.DT_INT8, Int16Array: d.DT_INT16, Int32Array: d.DT_INT32, Uint8Array: d.DT_UINT8, Uint16Array: d.DT_UINT16, Uint32Array: d.DT_UINT32 };
    for (const name in ids) {
      const a = coder.GetAttributeByUniqueId(mesh, ids[name]), n = a.num_components();
      const Kind = typeof types[name] === 'string' ? globalThis[types[name]] : types[name];
      g.setAttribute(name, new THREE.BufferAttribute(read(Kind, points * n, (size, at) => coder.GetAttributeDataArrayForAllPoints(mesh, a, kinds[Kind.name], size, at)), n));
    }
    g.setIndex(new THREE.BufferAttribute(read(Uint32Array, faces * 3, (size, at) => coder.GetTrianglesUInt32Array(mesh, size, at)), 1));
    return g;
  }
}`;

async function dracoDecoder(): Promise<unknown> {
  const need = createRequire(import.meta.url), file = need.resolve('three/examples/jsm/libs/draco/gltf/draco_decoder.js');
  const module = { exports: {} as (options: object) => unknown };
  new Function('module', 'exports', 'require', '__dirname', '__filename', readFileSync(file, 'utf8'))(module, module.exports, need, '', file);
  return module.exports({});
}

/** A picture that says it has loaded, and has no pixels. */
class Picture {
  width = 1; height = 1; crossOrigin = '';
  #waits = new Map<string, Set<(e: object) => void>>();
  addEventListener(kind: string, f: (e: object) => void): void { this.#waits.set(kind, (this.#waits.get(kind) ?? new Set()).add(f)); }
  removeEventListener(kind: string, f: (e: object) => void): void { this.#waits.get(kind)?.delete(f); }
  set src(_: string) { queueMicrotask(() => { for (const f of [...(this.#waits.get('load') ?? [])]) f.call(this, { type: 'load' }); }); }
}

/**
 * Opens `imports`, a few lines that export what is wanted from the game, with paths from the game's folder.
 * The game's own esbuild puts it together, or that of `tools`, or of the first game beside it that has one. It changes this process for good: chance is no longer chance, and there is a `document`.
 */
export async function openRoom<T>(folder: string, imports: string, tools = folder): Promise<T> {
  const room = realpathSync(resolve(folder));
  const own = realpathSync(resolve(tools)), has = (at: string): Esbuild | undefined => { try { return createRequire(join(at, 'package.json'))('esbuild') as Esbuild; } catch { return undefined; } };
  const esbuild = [own, ...readdirSync(dirname(room)).sort().map((name) => join(dirname(room), name))].reduce<Esbuild | undefined>((found, at) => found ?? has(at), undefined);
  if (!esbuild) throw new Error(`Neither the game in ${room} nor one beside it has esbuild.\n  Fix: install the node_modules of one of them`);
  const built = await esbuild.build({
    stdin: { contents: imports, resolveDir: room, loader: 'ts', sourcefile: 'hero-entry.ts' },
    bundle: true, write: false, format: 'esm', platform: 'node', target: 'node24', logLevel: 'silent', legalComments: 'none',
    // (what the game has not installed is taken from the zone that asks. A picture among its code is only a name here)
    nodePaths: [join(process.cwd(), 'node_modules')], loader: { '.webp': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.ktx2': 'empty', '.woff2': 'empty', '.css': 'empty', '.bin': 'empty', '.mp3': 'empty', '.ogg': 'empty', '.opus': 'empty', '.glsl': 'text' },
    define: { 'import.meta.glob': '__glob', 'import.meta.env': JSON.stringify({ DEV: false, PROD: true, BASE_URL: './', MODE: 'production' }) },
    plugins: [{
      name: 'draco-in-node',
      setup(on: { onLoad(filter: object, f: () => object): void }) { on.onLoad({ filter: /DRACOLoader\.js$/ }, () => ({ contents: DRACO, resolveDir: room, loader: 'js' })); },
    }],
  });

  // (Vite's own way to ask for all files of a folder: nobody is asked for them here)
  (globalThis as unknown as Record<string, unknown>).__glob = () => ({});
  const world = globalThis as unknown as Record<string, unknown>, real = globalThis.fetch, Asked = globalThis.Request;
  world.__draco = dracoDecoder();
  world.document = {
    baseURI: HOME,
    documentElement: { dataset: {} },
    createElementNS(_: string, kind: string) {
      if (kind !== 'img') throw new Error(`The game asks for a <${kind}>, which it can't have here`);
      return new Picture();
    },
  };
  world.location = new URL(HOME);
  world.requestAnimationFrame = (f: (t: number) => void) => setTimeout(() => f(performance.now()), 0);
  world.ProgressEvent ??= class { type: string; constructor(type: string, more: object) { this.type = type; Object.assign(this, more); } };
  // A browser takes an address like `./body.glb` from the page's own; Node takes none.
  world.Request = class extends Asked { constructor(what: string | URL | Request, options?: RequestInit) { super(what instanceof Asked ? what : new URL(what, HOME), options); } };
  world.fetch = async (what: string | URL | Request, options?: RequestInit): Promise<Response> => {
    const url = what instanceof Asked ? what.url : new URL(what, HOME).href;
    if (!url.startsWith(HOME)) return real(what, options);
    const path = decodeURIComponent(new URL(url).pathname).slice(1);
    for (const at of [join(room, 'public'), room]) {
      const file = resolve(at, path);
      if (file.startsWith(at + sep) && existsSync(file)) return new Response(readFileSync(file));
    }
    return new Response(null, { status: 404 });
  };
  const random = new Random(1, 'hero');
  Math.random = () => random.next();

  const tmp = mkdtempSync(join(tmpdir(), 'hero-')), file = join(tmp, 'room.mjs');
  try {
    writeFileSync(file, built.outputFiles[0]!.text);
    return await import(pathToFileURL(file).href) as T;
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
