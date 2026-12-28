// Loads a room's own modules with this folder's TSL in place of three's, so that tools/tsl/tsl.ts can write its shaders down.
// A change to the room's text (`patch`) has to be found exactly once, or it says so.
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export type Patch = readonly [from: string, to: string];
const TSL = new URL('./tsl.ts', import.meta.url).href, STANDINS = ['MeshPhysicalNodeMaterial', 'MeshStandardNodeMaterial', 'MeshBasicNodeMaterial', 'NodeMaterial', 'SpriteNodeMaterial', 'AnalyticLightNode', 'ShadowNode', 'ShadowBaseNode', 'NodeUpdateType', 'WebGPURenderer', 'PostProcessing', 'RenderPipeline', 'StorageBufferAttribute', 'StorageTexture', 'TempNode', 'Node', 'PointLightNode', 'QuadMesh', 'NodeUtils', 'RendererUtils'];

/** `room`: its `src` folder. `three`: where the engine's copy of three.js lies. `patches`: by the end of a file's path. */
export function openRoom(room: string, three: string, patches: Record<string, readonly Patch[]> = {}): void {
  const g = globalThis as any; g.location ??= { search: '', href: 'http://localhost/', hostname: 'localhost' }; g.window ??= g; g.addEventListener ??= () => {};
  const home = pathToFileURL(room).href;
  registerHooks({
    resolve(what, about, next) {
      if (what === 'three/tsl') { const from = about.parentURL!, text = readFileSync(fileURLToPath(from), 'utf8'), list = [...text.matchAll(/import\s*\{([^}]*)\}\s*from\s*'three\/tsl'/g)].flatMap((m) => m[1].split(',').map((v) => v.trim().split(/\s+as\s+/)[0]).filter(Boolean)); const url = `room:tsl?${[...new Set([...list, 'outline'])].sort().join()}`; return { url, shortCircuit: true, format: 'module' }; }
      if (what === 'three/webgpu') return { url: 'room:webgpu', shortCircuit: true, format: 'module' };
      if (what === 'three' || what.startsWith('three/')) return next(what, { ...about, parentURL: pathToFileURL(three).href });
      if (what.startsWith('.') && about.parentURL?.startsWith('file:') && !/\.(ts|js|mjs|json)$/.test(what)) { const u = new URL(what, about.parentURL); for (const end of ['.ts', '/index.ts']) if (existsSync(fileURLToPath(u) + end)) return { url: u.href + end, shortCircuit: true, format: 'module-typescript' }; }
      return next(what, about);
    },
    load(url, about, next) {
      if (url.startsWith('room:tsl')) return { format: 'module', shortCircuit: true, source: `import * as T from ${JSON.stringify(TSL)};\nconst none = (n) => () => { throw new Error('tsl: nothing here stands for ' + n); };\n${url.slice(url.indexOf('?') + 1).split(',').filter(Boolean).map((n) => `export const ${n} = T.${n} ?? none('${n}');`).join('\n')}` };
      if (url === 'room:webgpu') return { format: 'module', shortCircuit: true, source: `export * from ${JSON.stringify(pathToFileURL(three).href)};\n${STANDINS.map((n) => `export class ${n} { constructor() { this.userData = {}; } static registerNode() {} setup() {} }`).join('\n')}` };
      const own = Object.entries(patches).find(([end]) => url.endsWith(end)); if (!own && !url.startsWith(home)) return next(url, about);
      let text = readFileSync(fileURLToPath(url), 'utf8'); for (const [from, to] of own?.[1] ?? []) { const n = text.split(from).length - 1; if (n !== 1) throw new Error(`${own![0]}: found ${n} times, not once: ${from.slice(0, 80)}`); text = text.replace(from, () => to); }
      // (its classes take short forms that only a real translation knows)
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(text, { mode: 'transform' }) };
    },
  });
}
