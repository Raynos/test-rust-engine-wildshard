// Writes what a headless build made: geometry, placements, materials (with their shader text), textures, colliders.
// A stand-in for the .wshard writer: plain binary plus one JSON index, enough to prove nothing needs a browser.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';

const SHAPES = ['ball', 'cuboid', 'capsule', 'segment', 'polyline', 'triangle', 'trimesh', 'heightfield', 'compound', 'convex', 'cylinder', 'cone', 'roundCuboid', 'roundTriangle', 'roundCylinder', 'roundCone', 'roundConvex', 'halfspace', 'voxels'];

export function emit(room: string, scene: any, world: any, more: Record<string, unknown> = {}): Record<string, unknown> {
  const dir = new URL(`./emit-${room}/`, import.meta.url).pathname; mkdirSync(dir, { recursive: true });
  const chunks: Uint8Array[] = []; let at = 0;
  const seen = new Map<any, any>();
  const put = (a: any) => { const k = a.buffer.byteLength > a.byteLength ? null : a; if (k && seen.has(a)) return seen.get(a); const r = put1(a); if (k) seen.set(a, r); return r; };
  const put1 = (a: any) => { const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); const r = { at, n: a.length, type: a.constructor.name }; chunks.push(b); at += b.byteLength; const pad = (4 - (at & 3)) & 3; if (pad) { chunks.push(new Uint8Array(pad)); at += pad; } return r; };
  const geos = new Map<any, number>(), mats = new Map<any, number>(), texs = new Map<any, number>();
  let patches = 0; const G: any[] = [], M: any[] = [], T: any[] = [], place: any[] = [], lights: any[] = [], skipped: Record<string, number> = {};
  const skip = (k: string) => { skipped[k] = (skipped[k] ?? 0) + 1; };
  const texture = (t: any): number => {
    if (texs.has(t)) return texs.get(t)!;
    const i = T.length; texs.set(t, i); const im = t.image; let px: any = null;
    if (ArrayBuffer.isView(im?.data)) px = im.data;
    else if (im?.getContext) px = im.getContext('2d').getImageData(0, 0, im.width, im.height).data;
    else if (im?.__decoded || (im && im.width > 0 && !t.isRenderTargetTexture)) {
      try { const c = (globalThis as any).document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im.__decoded ?? im, 0, 0); px = x.getImageData(0, 0, im.width, im.height).data; } catch (e) { skip('texture: ' + String(e).slice(0, 80)); }
    }
    const lit = px ? (px as any).some?.((v: number) => v !== 0) ?? true : false;
    T.push({ name: t.name, w: im?.width, h: im?.height, d: im?.depth, colorSpace: t.colorSpace, wrap: [t.wrapS, t.wrapT], data: px ? put(px) : null, notBlank: lit });
    if (!px) skip(t.isRenderTargetTexture ? 'texture drawn by the GPU' : 'texture with no pixels');
    return i;
  };
  const material = (m: any): number => {
    if (mats.has(m)) return mats.get(m)!;
    const i = M.length; mats.set(m, i); const u: any = {};
    const val = (v: any): any => (v?.isTexture ? { tex: texture(v) } : v?.toArray ? v.toArray() : ArrayBuffer.isView(v) ? Array.from(v as any) : Array.isArray(v) ? v.map(val) : typeof v === 'object' && v ? undefined : v);
    for (const [k, x] of Object.entries(m.uniforms ?? {}) as any) u[k] = val(x?.value);
    const maps: any = {}; for (const [k, v] of Object.entries(m) as any) if (v?.isTexture) maps[k] = texture(v);
    let src = (m.vertexShader ?? '') + (m.fragmentShader ?? ''); const T3 = (globalThis as any).__T; let patched = false;
    if (T3 && !m.isShaderMaterial && !m.isNodeMaterial && m.onBeforeCompile !== T3.Material.prototype.onBeforeCompile) {
      const lib = T3.ShaderLib[({ MeshStandardMaterial: 'physical', MeshPhysicalMaterial: 'physical', MeshLambertMaterial: 'lambert', MeshBasicMaterial: 'basic', PointsMaterial: 'points', MeshDepthMaterial: 'depth' } as any)[m.type] ?? 'physical'];
      const sh: any = { uniforms: T3.UniformsUtils.clone(lib.uniforms), vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader, defines: {} }, before = new Set(Object.keys(sh.uniforms));
      try { m.onBeforeCompile(sh, {}); patched = sh.vertexShader !== lib.vertexShader || sh.fragmentShader !== lib.fragmentShader; src = sh.vertexShader + sh.fragmentShader; for (const [k, x] of Object.entries(sh.uniforms) as any) if (!before.has(k)) u[k] = val(x?.value); if (patched) patches++; } catch (e) { skip('patch: ' + String(e).slice(0, 90)); }
    }
    M.push({ name: m.name, type: m.type, color: m.color?.toArray?.(), rough: m.roughness, metal: m.metalness, side: m.side, alphaTest: m.alphaTest, transparent: m.transparent, blending: m.blending, maps, uniforms: u, shader: src ? createHash('sha256').update(src).digest('hex').slice(0, 12) : null, patched, nodes: !!m.isNodeMaterial });
    return i;
  };
  scene.traverse((o: any) => {
    if (o.isLight) lights.push({ type: o.type, color: o.color.toArray(), intensity: o.intensity, at: o.matrixWorld.elements.slice(12, 15) });
    if (!o.isMesh || !o.geometry?.attributes) return; if (process.env.SHOWN) { for (let q = o; q; q = q.parent) if (!q.visible) return; }
    o.updateWorldMatrix(true, false); const g = o.geometry;
    if (!geos.has(g)) {
      geos.set(g, G.length); const a: any = {};
      for (const [k, v] of Object.entries(g.attributes) as any) { const arr = v.isInterleavedBufferAttribute ? v.data.array : v.array; a[k] = { ...put(arr), size: v.itemSize, norm: v.normalized, inst: !!v.isInstancedBufferAttribute }; }
      G.push({ attrs: a, index: g.index ? put(g.index.array) : null });
    }
    place.push({ name: o.name, geo: geos.get(g), mats: [o.material].flat().map(material), at: Array.from(o.matrixWorld.elements), shown: o.visible, inst: o.isInstancedMesh ? { n: o.count, m: put(o.instanceMatrix.array), c: o.instanceColor ? put(o.instanceColor.array) : null } : g.isInstancedBufferGeometry ? { n: Number.isFinite(g.instanceCount) ? g.instanceCount : null } : null });
  });
  const kinds: Record<string, number> = {}, col: any[] = []; let colTris = 0, moving = 0;
  world?.colliders?.forEach?.((c: any) => {
    const k = SHAPES[c.shapeType()] ?? String(c.shapeType()); kinds[k] = (kinds[k] ?? 0) + 1;
    const s = c.shape, p = c.translation(), q = c.rotation(), row: any = { k, p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w] };
    if (s.halfExtents) row.h = [s.halfExtents.x, s.halfExtents.y, s.halfExtents.z]; if (s.radius !== undefined) row.r = s.radius; if (s.halfHeight !== undefined) row.hh = s.halfHeight;
    if (s.vertices) row.v = put(s.vertices); if (s.indices) { row.i = put(s.indices); colTris += s.indices.length / 3; }
    const b = c.parent(); if (b && !b.isFixed()) { row.moves = true; moving++; }
    col.push(row);
  });
  const bin = new Uint8Array(at); let w = 0; for (const c of chunks) { bin.set(c, w); w += c.byteLength; }
  writeFileSync(dir + 'data.bin', bin);
  const index = JSON.stringify({ geometries: G, placements: place, materials: M, textures: T, lights, colliders: col });
  writeFileSync(dir + 'index.json', index);
  const shaders = new Set(M.map((m) => m.shader).filter(Boolean));
  return { emittedMB: +(at / 1e6).toFixed(1), indexMB: +(index.length / 1e6).toFixed(1), geometries: G.length, placements: place.length, materials: M.length, distinctShaders: shaders.size, patchedMaterials: patches, textures: T.length, texturesWithPixels: T.filter((t) => t.data && t.notBlank).length, blankTextures: T.filter((t) => t.data && !t.notBlank).map((t) => t.name || `${t.w}x${t.h}`).slice(0, 12), lights: lights.length, colliderKinds: kinds, colliderTris: colTris, movingColliders: moving, skipped, sha: createHash('sha256').update(bin).digest('hex').slice(0, 16), ...more };
}
