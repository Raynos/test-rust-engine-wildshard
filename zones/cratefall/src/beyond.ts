// What the room has behind the rim: foothills, the wider freight yard with its cranes, and the far range with its snow. Other zones stand there in
// this world, so here it is a picture round the sky (shaders/sky.ts), seen only by who is in this zone. The sky moves it as one walks, as if it stood
// 650 m from the middle: half of the skyline stands further than 710 m, a tenth nearer than 410. Calculated from the room's own land it is 0 to 1.1 degrees
// off in the mean, by where one stands, and 3 in the corners; at 480 m the edges were 2 to 3 off.
import { BufferAttribute, BufferGeometry, Color, Mesh, MeshLambertMaterial, type Object3D, type Texture, type Vector3 } from 'three';
import { around, surface, type Around, type Sight, type Space } from '@engine2/sdk';
import { land } from '../shaders/beyond.ts';
import { plainPicture, raw, type Maps } from './maps.ts';
import { T } from './room/gfx/textures.ts';
import { SKYLOOK } from './room/world/environment.ts';
import type { buildRoom } from './build-room.ts';

type V3 = [number, number, number];
/** How high the picture is seen from. */
const EYE = 4;
const linear = (v: number): number => (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
const smooth = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function beyond(space: Space, room: Awaited<ReturnType<typeof buildRoom>>, maps: Maps): Around {
  const l = room.light.spaces.outside!, things: Mesh[] = [], sun = l.towards, flat = Math.hypot(sun[0], sun[2]);
  /** A picture's middle colour: at these distances nothing else is left of it. */
  const mean = new Map<number, V3>(), meanOf = (layer: number): V3 => { let m = mean.get(layer); if (!m) { const { data } = raw(maps.base(layer)), n = data.length / 4; m = [0, 0, 0]; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) m[k]! += linear(data[i * 4 + k]! / 255) / n; mean.set(layer, m); } return m; };
  const take = (o: Object3D): void => {
    const mesh = o as Mesh, g = mesh.geometry; if (!mesh.isMesh || !g.attributes.position || !g.attributes.color) return;
    const out = new BufferGeometry(), P = g.attributes.position, n = P.count, copy = (name: string, size: number, of: (i: number, c: number) => number): void => { const v = new Float32Array(n * size); for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) v[i * size + c] = of(i, c); out.setAttribute(name, new BufferAttribute(v, size)); };
    copy('position', 3, (i, c) => P.getComponent(i, c)); if (g.attributes.normal) copy('normal', 3, (i, c) => g.attributes.normal!.getComponent(i, c)); if (g.index) out.setIndex(new BufferAttribute(Uint32Array.from(g.index.array), 1));
    let m: Mesh;
    if (g.attributes.aBiome) {
      const B = g.attributes.aBiome, H = g.attributes.aHorizon!, axis = [Math.max(sun[0] / flat, 0), Math.max(-sun[0] / flat, 0), Math.max(sun[2] / flat, 0), Math.max(-sun[2] / flat, 0)];
      copy('color', 3, (i, c) => g.attributes.color!.getComponent(i, c));
      copy('aLies', 4, (i, c) => { if (c < 2) return B.getComponent(i, c); let to = 0, all = 0; for (let k = 0; k < 4; k++) { const h = H.getComponent(i, k); to += h * axis[k]! * axis[k]!; all += Math.min(1, Math.max(0, h)) / 4; } return c === 2 ? smooth(to - .07, to + .07, sun[1] / flat) : all; });
      const shader = { uniforms: {} as Record<string, { value: Texture }>, vertexShader: '', fragmentShader: '' }; (mesh.material as MeshLambertMaterial).onBeforeCompile(shader as never, undefined as never);
      m = new Mesh(out, surface(land, { rock: maps.base(T.ROCK), reef: plainPicture(shader.uniforms.uReef!.value, 'northern scarp'), noise: maps.world.noise!, fogSun: l.fogSun, fog: l.fog, deep: l.deep, rate: SKYLOOK.airRate, even: l.fogEven, thick: l.fogDensity, fall: l.fogFall }));
      m.name = 'land';
    } else {
      const A = g.attributes.aLayer, E = g.attributes.aEmit; copy('color', 3, (i, c) => g.attributes.color!.getComponent(i, c) * (A ? meanOf(Math.round(A.getX(i)))[c]! : 1) * (1 + (E ? Math.max(0, E.getX(i)) : 0)));
      m = new Mesh(out, new MeshLambertMaterial({ color: new Color(1, 1, 1), vertexColors: true })); m.name = o.parent?.name === 'far range' ? 'range' : 'yard';
    }
    mesh.updateWorldMatrix(true, false); m.applyMatrix4(mesh.matrixWorld); things.push(m);
  };
  room.scene.traverse((o) => { if (/^(beyond|far range)$/.test(o.name)) o.traverse(take); });
  if (things.length < 3) throw new Error(`cratefall: the room has ${things.length} shapes behind its rim, and there should be its land, its yard and its range`);

  /** The room's air, as its range and its far yard each take it (world/vista/ranges.ts and beyond.ts). The land brings its own. */
  const air = (c: V3, { way, far, mesh }: Sight): V3 => {
    if (mesh.name === 'land') return c;
    const run = l.fogFall * way.y * far, mist = l.fogDensity * Math.exp(-l.fogFall * (EYE + 2)) * far * (Math.abs(run) > 1e-3 ? (1 - Math.exp(-run)) / run : 1), all = Math.min(.97, 1 - Math.exp(-mist - l.fogEven * far));
    const toward = Math.max(0, way.x * sun[0] + way.y * sun[1] + way.z * sun[2]) ** 10, blue = 1 - Math.exp(-far * SKYLOOK.airRate), clear = 1 - Math.exp(-l.fogEven * 1.55 * far);
    return c.map((v, i) => {
      const fog = l.fog[i]! + (l.deep[i]! - l.fog[i]!) * blue, seen = fog + (l.fogSun[i]! - fog) * toward;
      if (mesh.name === 'range') return v + (seen + (l.deep[i]! - seen) * .7 - v) * Math.min(.94, clear + (Math.max(clear, all) - clear) * .3);
      const pale = v + (l.fog[i]! - v) * smooth(150, 780, far) * .3; return pale + (seen - pale) * all;
    }) as V3;
  };
  const outside = (p: Vector3): boolean => Math.max(Math.abs(p.x), Math.abs(p.z)) > 251;
  return around(space, things, { name: 'the country behind the rim', from: [0, EYE, 0], radius: 650, low: -20, high: 365, width: 4096, height: 336, smooth: 3, near: 100, reach: 1500, where: outside, air, outline: true, land: (m) => m.name !== 'yard' });
}
