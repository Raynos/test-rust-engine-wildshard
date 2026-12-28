// Turns what the room built into what the engine can carry. The room hides twenty stuffs behind one number on each point; here every
// shape is split by that number, and each part gets the short shader that draws its stuff.
import { BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, ShaderLib, Vector3, type Material, type Object3D, type Texture } from 'three';
import { around, castsShadow, type Space, type SurfaceMaterial } from '@engine2/sdk';
import { kiteMaterial } from '../shaders/kite.ts';
import { barkMaterial, castingMaterial, frondMaterial, greenMaterial, poolMaterial } from '../shaders/palms.ts';
import { onStall, propMaterial, through } from '../shaders/props.ts';
import { rockMaterial } from '../shaders/rock.ts';
import { cutsOf, clip, EDGE, ROCK_EDGE, type Cut, type Side } from './edge.ts';
import type { Room } from './build-room.ts';
import { terrainLight } from './hill.ts';

export interface Maps { noise: Texture; beds: Texture; weaving: Texture; spray: Texture }
export type Report = Record<string, { meshes: number; triangles: number }>;
type Attr = BufferAttribute;

/** The settings a patched three.js material hands to its shader, which it keeps to itself until it is drawn. */
const settings = new Map<Material, Record<string, { value: any }>>();
const settingsOf = (m: Material): Record<string, { value: any }> => {
  let s = settings.get(m); if (s) return s;
  const lib = (m as any).isMeshStandardMaterial ? ShaderLib.standard : ShaderLib.lambert, shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
  m.onBeforeCompile(shader as any, undefined as any); settings.set(m, (s = shader.uniforms)); return s;
};
/** What a prop is made of, from the room's number and the codes it adds to the place on the stuff. */
function stuffOf(kind: number, u: number): { stuff: string; mark?: number; glaze?: number; thin?: number; less?: [number, number] } {
  switch (kind) {
    case 0: return { stuff: 'plaster' };
    case 1: return u > 2047 ? { stuff: 'chest', less: [2048, 0] } : { stuff: 'wood' };
    case 2: { if (u < 1023) return { stuff: 'stone' }; const mark = Math.floor((u - 1023.5) * 0.5); return { stuff: 'paving', mark: Math.max(0, mark), less: [1024.5 + 2 * mark, 0.5] }; }
    case 3: return u >= 2047 ? { stuff: 'fossil', less: [2048, 0] } : { stuff: 'bone' };
    case 4: return u > 2047 ? { stuff: 'yardage', less: [2048, 0] } : { stuff: 'cloth' };
    case 5: return u > 1023 ? { stuff: 'copper', less: [1024, 0] } : { stuff: 'metal' };
    case 6: return u >= 1022.9 ? { stuff: 'bowl', less: [1024, 0] } : { stuff: 'glass' };
    case 7: return { stuff: 'leaf' }; case 8: return { stuff: 'dark' }; case 9: return { stuff: 'fulgurite' };
    case 10: return { stuff: 'yarn', thin: 0 }; case 11: return { stuff: 'yarn', thin: 1 }; case 12: return { stuff: 'flint' }; case 13: return { stuff: 'ember' };
    case 14: { const glaze = Math.floor(u * 0.5 + 1e-4); return { stuff: 'pottery', glaze, less: [glaze * 2, 0] }; } case 15: return { stuff: 'earth' };
    default: throw new Error(`the room has a stuff ${kind} that nothing here draws`);
  }
}

/** A part of a mesh: some of its triangles, with their points taken along. */
class Part {
  readonly of = new Map<number, number>(); readonly from: number[] = []; readonly index: number[] = [];
  add(i: number): void { let k = this.of.get(i); if (k === undefined) { this.of.set(i, (k = this.from.length)); this.from.push(i); } this.index.push(k); }
  take(a: Attr, change?: (row: number[], i: number) => void, size = a.itemSize): BufferAttribute {
    const d = new Float32Array(this.from.length * size), row: number[] = [];
    this.from.forEach((i, k) => { row.length = 0; for (let c = 0; c < a.itemSize; c++) row.push(a.getComponent(i, c)); change?.(row, i); for (let c = 0; c < size; c++) d[k * size + c] = row[c] ?? 0; });
    return new BufferAttribute(d, size);
  }
}
const visible = (o: Object3D): boolean => { for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };

/** `later`: what can only be made once all else stands, such as water, which mirrors it. `past`: the rock that stands or reaches past the square, whole. */
export function convert(room: Room, maps: Maps, add: (m: Mesh) => void, cuts?: Record<Side, Cut[]>, later: ((space: Space) => void)[] = [], past: Mesh[] = []): Report {
  const report: Report = {}, made = new Map<string, SurfaceMaterial>(); room.scene.updateMatrixWorld(true);
  const once = (key: string, make: () => SurfaceMaterial): SurfaceMaterial => { let m = made.get(key); if (!m) made.set(key, (m = make())); return m; };
  /** Whether the mesh at hand throws a shadow in the room: into three's own sun map, or into the room's second one for what stands far. The Sleeper's stones do it through their batches. */
  const throws = (o: Object3D): boolean => { if (o.castShadow || o.userData.sunCaster) return true; for (let p: Object3D | null = o; p; p = p.parent) if (p === room.sleeper) return true; return false; };
  let casts = true;
  const put = (what: string, name: string, whole: BufferGeometry, m: SurfaceMaterial, at: Matrix4): void => {
    const g = clip(whole, at); if (g !== whole && what === 'rock') { const all = new Mesh(whole, m); at.decompose(all.position, all.quaternion, all.scale); all.updateMatrixWorld(true); past.push(all); } if (!g) return;
    const mesh = new Mesh(g, m); mesh.name = name; at.decompose(mesh.position, mesh.quaternion, mesh.scale);
    if (cuts && what === 'rock' && g !== whole) cutAt(g, at, cuts);
    const r = (report[what] ??= { meshes: 0, triangles: 0 }); r.meshes++; r.triangles += g.index!.count / 3; add(casts ? mesh : castsShadow(mesh, false));
  };
  const split = (g: BufferGeometry, by: (first: number, tri: number[]) => string): Map<string, Part> => {
    const parts = new Map<string, Part>(), P = g.getAttribute('position'), I = g.index?.array, n = I ? I.length : P.count;
    for (let t = 0; t < n; t += 3) { const tri = I ? [I[t], I[t + 1], I[t + 2]] : [t, t + 1, t + 2], key = by(tri[0], tri); let p = parts.get(key); if (!p) parts.set(key, (p = new Part())); for (const i of tri) p.add(i); }
    return parts;
  };
  const shape = (p: Part, g: BufferGeometry): BufferGeometry => { const out = new BufferGeometry(); for (const k of ['position', 'normal']) out.setAttribute(k, p.take(g.getAttribute(k) as Attr)); out.setIndex(new BufferAttribute(Uint32Array.from(p.index), 1)); return out; };

  /** How much sun the land alone lets through to a point: what shines through leaves and cloth, see hill.ts. `over`: counted as so high above the ground. */
  const land = terrainLight((x, z) => room.terrain.heightAt(x, z)), spotAt = new Vector3(), landAt = (g: BufferGeometry, i: number, at: Matrix4, over: number): number => { spotAt.fromBufferAttribute(g.getAttribute('position'), i).applyMatrix4(at); return land(spotAt.x, spotAt.z, over); };
  const batches = new Set<Object3D>((room.g.sleeperRig.stone as { mesh: Object3D }[]).map((b) => b.mesh));
  room.scene.traverse((o) => {
    const mesh = o as Mesh; if (!mesh.isMesh || !visible(mesh)) return;
    // The Sleeper's batches hold every stone of it, also what is hidden at rest, and only their shader puts the stones in place. The stones themselves are in the scene too.
    if (batches.has(mesh)) return;
    casts = throws(mesh);
    if ((mesh.geometry as BufferGeometry).getAttribute('aPiece')) throw new Error(`signal-dunes: '${mesh.name}' is a batch that its shader puts in place; add it to the batches that are left out, and see that its pieces are drawn`);
    const g = mesh.geometry as BufferGeometry, m = mesh.material as any, name = mesh.name || mesh.parent?.name || 'thing', at = mesh.matrixWorld;
    if (g.getAttribute('aSurf')) return props(name, g, m, at);
    if (g.getAttribute('aPalm')) return palms(name, g, at);
    if (g.getAttribute('aMat')) return towers(name, g, m, at);
    if (g.getAttribute('aDepth')) {
      const p = split(g, () => '').get('')!, out = new BufferGeometry(), n = p.from.length; out.setAttribute('position', p.take(g.getAttribute('position') as Attr)); out.setAttribute('normal', new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      out.setAttribute('aDepth', p.take(g.getAttribute('aDepth') as Attr)); out.setIndex(new BufferAttribute(Uint32Array.from(p.index), 1)); const u = m.uniforms;
      const own = casts, where = at.clone(); later.push((space) => { casts = own; out.computeBoundingSphere(); const ball = out.boundingSphere!.clone().applyMatrix4(where), c = ball.center, r = ball.radius;
        // Its bank as it stands round it, for it to mirror. Palms lean over the water, so the wall stands no further off than they do.
        const bank = around(space, space.scene, { name: 'bank of a pool', from: [c.x, c.y + .02, c.z], radius: r + 5, low: c.y, high: c.y + (r + 5) * 2.2, width: 1024, height: 256, near: .2, reach: 130, leave: (q) => q.name === 'pool' });
        put('water', 'pool', out, poolMaterial(maps.noise, u.uShallow.value, u.uDeep.value, bank), where); }); return;
    }
    if (name === 'Lastwater • witness notices') { const p = split(g, () => '').get('')!, out = shape(p, g), n = p.from.length; out.setAttribute('uv', p.take(g.getAttribute('uv') as Attr)); out.setAttribute('color', p.take(g.getAttribute('color') as Attr, (r) => { r[3] = 1; }, 4)); out.setAttribute('aTail', new BufferAttribute(new Float32Array(n * 4), 4)); put('notices', 'notices', out, once('notices', () => kiteMaterial(m.map, 'paper')), at); return; }
    if (m.uniforms?.uStrata) return rock(name, mesh, g, m);
    if (m.isMeshStandardMaterial && !g.getAttribute('aMat')) { const p = split(g, () => '').get('')!, out = shape(p, g), n = p.from.length; dress(out, n, m.color); put('rope', name, out, once('wood rope', () => propMaterial('wood', new Color(0xcfa06a), maps)), at); return; }
    throw new Error(`signal-dunes: nothing here draws '${name}' (${m.type})`);
  });
  function dress(out: BufferGeometry, n: number, c: Color): void {
    out.setAttribute('color', new BufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => [c.r, c.g, c.b, 1][i % 4]), 4)); out.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2), 2)); out.setAttribute('aThing', new BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 2 ? 4 : 0)), 3));
  }

  function props(name: string, g: BufferGeometry, m: Material, at: Matrix4): void {
    const S = g.getAttribute('aSurf') as Attr, U = g.getAttribute('aUv') as Attr, dust = settingsOf(m).uDustCol.value as Color, market = settingsOf(m).uMarket?.value as Texture | undefined, bench = (settingsOf(m).uMarketBase?.value ?? 0) as number, kinds = new Map<string, ReturnType<typeof stuffOf>>();
    const parts = split(g, (i, tri) => {
      let kind = Math.round(S.getX(i)); if (kind > 15) kind -= 16; const s = stuffOf(kind, kind === 14 ? Math.min(...tri.map((k) => U.getX(k))) : U.getX(i)), key = `${s.stuff} ${s.mark ?? 0} ${s.glaze ?? 0} ${s.thin ?? 0}`; kinds.set(key, s); return key;
    });
    // The market's shade lies on its marked stones and on what stands on them.
    const shaded = (s: ReturnType<typeof stuffOf>): boolean => !!market && (s.stuff === 'paving' ? !!s.mark : onStall.has(s.stuff));
    for (const [key, p] of parts) {
      const s = kinds.get(key)!, out = shape(p, g), [lu, lv] = s.less ?? [0, 0]; out.setAttribute('color', p.take(g.getAttribute('color') as Attr, (r, i) => { r[3] = through.has(s.stuff) ? landAt(g, i, at, 0.4) : 1; }, 4));
      out.setAttribute('uv', p.take(U, (r) => { r[0] -= lu; r[1] -= lv; }));
      if (s.stuff === 'yarn') out.setAttribute('aDye', p.take(S, (r) => { const code = Math.round(r[1]) * 256 + Math.round(r[3]), c = [Math.floor(code / 2048) / 31, (Math.floor(code / 32) % 64) / 63, (code % 32) / 31].map((v) => Math.pow(v, 2.2)), sway = r[2] / 255; r.splice(0, 4, ...c, sway); }));
      else out.setAttribute('aThing', p.take(S, (r) => { r.splice(0, 4, r[1] / 32, r[2] / 255, r[3] / 64); }, 3));
      put(`prop: ${s.stuff}`, `${name} ${s.stuff}`, out, once(`prop ${key} ${dust.getHexString()}${shaded(s) ? ' market' : ''}`, () => propMaterial(s.stuff, dust, maps, { mark: s.mark ?? 0, glaze: s.glaze ?? 0, thin: s.thin ?? 0, ...(shaded(s) ? { market, bench } : {}) })), at);
    }
  }
  function palms(name: string, g: BufferGeometry, at: Matrix4): void {
    const A = g.getAttribute('aPalm') as Attr;
    for (const [key, p] of split(g, (i) => String(Math.round(A.getX(i))))) {
      const kind = Number(key), over = kind > 6 ? 0.12 : kind === 6 ? 0.42 : 0.46, out = shape(p, g); out.setAttribute('color', p.take(g.getAttribute('color') as Attr, (r) => { r[3] = 1; }, 4)); out.setAttribute('uv', p.take(g.getAttribute('uv') as Attr)); out.setAttribute('aPalm', p.take(A, (r, i) => { r.shift(); r[3] = landAt(g, i, at, over); }, 4));
      put(`palm ${key}`, `${name} ${key}`, out, once(`palm ${key}`, () => (kind < 2 ? barkMaterial(maps.noise, kind) : kind === 2 ? frondMaterial(maps.spray) : greenMaterial(maps.noise, kind))), at);
    }
  }
  function towers(name: string, g: BufferGeometry, m: Material, at: Matrix4): void {
    const A = g.getAttribute('aMat') as Attr, u = settingsOf(m), hue = u.uNoteHue.value as Color, foot = u.uWave.value.z as number;
    for (const [key, p] of split(g, (i) => String(Math.round(A.getX(i))))) { const out = shape(p, g); out.setAttribute('aShade', p.take(g.getAttribute('aShade') as Attr)); const k = Number(key); put('towers', `${name} ${key}`, out, once(`tower ${key} ${k === 4 ? hue.getHexString() : ''} ${foot}`, () => castingMaterial(maps.noise, k, hue, foot)), at); }
  }
  function rock(name: string, mesh: Mesh, g: BufferGeometry, m: any): void {
    const u = m.uniforms, own = u.uLocalTex.value > 0.5, p = split(g, () => '').get('')!, out = shape(p, g), n = p.from.length, D = g.getAttribute('aDust') as Attr | undefined;
    let under = false; for (let q: Object3D | null = mesh; q; q = q.parent) under ||= q === room.sleeper;
    const rootAt = under ? room.sleeper.position : new Vector3(), yaw = under ? room.sleeper.rotation.y : 0, look = { dark: u.uDark.value, light: u.uLight.value, dust: u.uDust.value, strata: u.uStrata.value, dustAmount: u.uDustAmount.value, facet: u.uFacet.value };
    const id = `rock ${[look.dark, look.light, look.dust].map((c: Color) => c.getHexString()).join()} ${look.strata} ${look.dustAmount} ${look.facet} ${m.side} ${own} ${under}`;
    // The room draws the Sleeper from both sides, but its skin is closed down to 29 m under the sand and turned outward everywhere (counted), so nobody ever sees the inside.
    const double = m.side === 2 && !under;
    if (own) {
      const off = g.getAttribute('aTexOff') as Attr, P = g.getAttribute('position') as Attr, v = new Vector3(), c = Math.cos(yaw), s = Math.sin(yaw), d = new Float32Array(n * 3);
      p.from.forEach((i, k) => { v.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld).sub(rootAt); d[k * 3] = P.getX(i) + off.getX(i) - (c * v.x - s * v.z); d[k * 3 + 1] = P.getY(i) + off.getY(i) - v.y; d[k * 3 + 2] = P.getZ(i) + off.getZ(i) - (s * v.x + c * v.z); });
      // Far away nothing at a point says how its beds are moved. Four pieces of 28 have them moved, 2 % of the surface: from afar theirs lie a little elsewhere. Without that look
      // they were one flat colour, and the needle on top is one of them.
      const kept = under, moved = d.reduce((most, v) => Math.max(most, Math.abs(v)), 0); if (kept && moved > .05) console.log(`${name}: from afar its beds lie up to ${moved.toFixed(1)} m elsewhere`);
      out.setAttribute('aOff', new BufferAttribute(d, 3)); out.setAttribute('aDust', D ? p.take(D) : new BufferAttribute(new Float32Array(n), 1));
      put(under ? 'the Sleeper' : 'rock', name, out, once(`${id} ${kept}`, () => rockMaterial(under ? 'sleeper stone' : `range ${look.light.getHexString()}`, look, maps, double, { atX: rootAt.x, atY: rootAt.y, atZ: rootAt.z, yaw, kept })), mesh.matrixWorld); return;
    }
    const H = g.getAttribute('aHollow') as Attr | undefined; out.setAttribute('aDust', D ? p.take(D) : new BufferAttribute(new Float32Array(n), 1)); out.setAttribute('aHollow', H ? p.take(H) : new BufferAttribute(new Float32Array(n * 2), 2));
    const toll = m.uniforms.uToll?.value as Texture | undefined; put('rock', name, out, once(`${id}${toll ? ' toll' : ''}`, () => rockMaterial(`rock ${toll ? 'toll ' : ''}${look.light.getHexString()}`, look, maps, double, undefined, toll)), mesh.matrixWorld);
  }
  return report;
}

const spot = new Vector3();
/** Adds where a shape was cut by the square's sides. */
export function cutAt(g: BufferGeometry, at: Matrix4, into: Record<Side, Cut[]>, land = false): void {
  const edge = land ? EDGE : ROCK_EDGE;
  const P = g.getAttribute('position'), row = new Array<number>(P.count * 3); for (let i = 0; i < P.count; i++) { spot.fromBufferAttribute(P, i).applyMatrix4(at); for (const [c, v] of [spot.x, spot.y, spot.z].entries()) row[i * 3 + c] = c !== 1 && Math.abs(Math.abs(v) - edge) < 2e-3 ? Math.sign(v) * edge : v; }
  cutsOf(row, 3, g.index!.array as unknown as number[], into, land);
}
