// Walks what the zone's code built and writes it down as a scene pack.
import { createHash } from 'node:crypto';
import {
  BoxGeometry, Color, InstancedMesh, Matrix4, Quaternion, Vector3,
  type AmbientLight, type BufferGeometry, type ColorRepresentation, type DirectionalLight, type FogExp2, type Fog, type HemisphereLight, type Material as ThreeMaterial, type Mesh as ThreeMesh,
  type Object3D, type PointLight, type SkinnedMesh, type SpotLight,
} from 'three';
import { looseText } from './loose.ts';
import { marksOf, offsetOfLight, share, TINTS, triple, type Leaving, type Marks, type Space, type Zone, type ZoneIdentity } from './author.ts';
import { linear } from './colour.ts';
import { gradeTable } from './grade.ts';
import { ZoneError } from './errors.ts';
import { cutCards, type CutRow } from './cut.ts';
import { extract, needKey, type Need, type RawMesh } from './geometry.ts';
import { foliageOf, packFoliage, type Foliage } from './foliage.ts';
import { packPanels, panelsOf, type Panels } from './panels.ts';
import { leavesOf, type LeafSteps } from './leaves.ts';
import { brightest, MaterialTable } from './materials.ts';
import { compileMotion, moverMatrix, type RunningMover } from './movers.ts';
import { PackData, type Box, type Collider, type Far, type Field, type Kind, type Light, type Mesh, type Pack, type Space as PackSpace, type SunOffset, type Vec3 } from './pack.ts';
import { excuse, ownMiddle, sharing, twins, type Stand } from './reach.ts';
import type { SurfaceMaterial } from './shader.ts';

const MIRROR = new Matrix4().makeScale(-1, 1, 1);
const PLAIN: Need = { flat: false, back: false, mirror: false, uv: null, extra: [], group: null };

/** Where the walk is: matrices are relative to `mover`, or to the zone when that is -1. */
interface Place { path: string; matrix: Matrix4; space: number; mover: number; kind: Kind; strands: boolean; undergrowth: boolean; far: Far | undefined; leaving: Leaving | undefined; shade: boolean; casts: boolean; takes: boolean; solid: Marks['solid']; hidden: boolean }
interface GroupOfCopies { mesh: number; material: number; space: number; mover: number; kind: Kind; strands: boolean; undergrowth: boolean; far: Far | undefined; leaving: Leaving | undefined; shade: boolean; casts: boolean; soft: boolean; surface: string | null; always: boolean; onFoot: boolean; xf: number[]; tint: number[] | null }
interface Bounds { min: Vector3; max: Vector3 }

export interface Lowering { pack: Pack; data: PackData; notes: string[]; /** What goes into `name.winds`, if anything does. */ winds?: string; /** Into `name.water`. */ water?: string; /** Into `name.traits`. */ traits?: string; /** And into `name.loose`. */ loose?: string }

export function lower(identity: ZoneIdentity, zone: Zone, source: string, rough = false): Lowering {
  const data = new PackData(), notes: string[] = [], lost = new Map<string, { first: string; count: number }>();
  const lose = (object: string, reason: string): void => {
    const row = lost.get(reason);
    if (row) row.count++; else lost.set(reason, { first: object, count: 1 });
  };
  const table = new MaterialTable(data, lose, rough);
  const meshes: Mesh[] = [], bounds: Bounds[] = [], groups = new Map<string, GroupOfCopies>(), colliders: Collider[] = [], movers: RunningMover[] = [];
  const moverOf = new Map<Object3D, number>(), lights: Light[] = [];
  const meshCache = new WeakMap<BufferGeometry, Map<string, number>>(), meshByHash = new Map<string, number>();
  let hidden = 0, flattened = 0;
  const stands: Stand[] = [];

  // ---- shapes ----
  const addRaw = (raw: RawMesh, name: string, leaves?: LeafSteps, numbers?: Foliage, walls?: Panels): number => {
    const hash = createHash('sha256');
    for (const list of [raw.pos, raw.idx, raw.nrm, raw.uv, raw.col, ...raw.extra.map((e) => e.data)]) {
      hash.update(list ? `|${list.length}|` : '-');
      if (list) hash.update(new Uint8Array(list.buffer, list.byteOffset, list.byteLength));
    }
    const key = hash.update(raw.extra.map((e) => `${e.name}:${e.size}`).join() + JSON.stringify(leaves ?? '') + (numbers ? JSON.stringify(numbers.rows) : '') + (walls ? `|${JSON.stringify(walls)}` : '')).digest('hex');
    let at = meshByHash.get(key);
    if (at === undefined) {
      const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity), p = new Vector3();
      for (let i = 0; i < raw.pos.length; i += 3) { p.fromArray(raw.pos, i); min.min(p); max.max(p); }
      at = meshes.push({
        name, pos: data.add(raw.pos, 3), idx: data.add(raw.idx, 1), ...(raw.nrm.length ? { nrm: data.add(raw.nrm, 3) } : {}),
        ...(raw.uv ? { uv: data.add(raw.uv, 2) } : {}), ...(raw.col ? { col: data.add(raw.col, 4) } : {}),
        ...(raw.extra.length ? { extra: raw.extra.map((e) => ({ name: e.name, size: e.size, data: data.add(e.data, e.size) })) } : {}), ...(leaves ? { leaves } : {}), ...(numbers ? { foliage: packFoliage(numbers, data) } : {}), ...(walls ? { panels: packPanels(walls, data) } : {}),
      }) - 1;
      bounds.push({ min, max });
      meshByHash.set(key, at);
    }
    return at;
  };
  /** The mesh for a geometry, or -1 when it has no triangles. */
  const meshFor = (geometry: BufferGeometry, need: Need, who: string, material: string): number => {
    let byNeed = meshCache.get(geometry);
    if (!byNeed) meshCache.set(geometry, byNeed = new Map());
    const key = needKey(need);
    let at = byNeed.get(key);
    if (at === undefined) {
      const raw = extract(geometry, need, who, material);
      at = raw ? addRaw(raw, geometry.name || who, need.group === null ? leavesOf(geometry) : undefined, need.group === null && !need.mirror ? foliageOf(geometry) : undefined, need.group === null && !need.mirror && !need.back && !need.flat ? panelsOf(geometry) : undefined) : -1;
      byNeed.set(key, at);
    }
    return at;
  };

  // ---- one drawn object ----
  const draw = (object: ThreeMesh, place: Place): void => {
    const who = place.path, copies = (object as InstancedMesh).isInstancedMesh ? object as InstancedMesh : null;
    let geometry = object.geometry;
    if ((object as SkinnedMesh).isSkinnedMesh || object.morphTargetInfluences?.some((v) => v !== 0)) {
      geometry = frozen(object);
      lose(who, 'its bones or morph shapes are frozen in the pose they were built in');
    }
    if (Object.hasOwn(object, 'onBeforeRender') || Object.hasOwn(object, 'onAfterRender')) lose(who, 'it runs code on every frame, which does not happen here');
    const list = copies ? Array.from({ length: copies.count }, (_, i) => i) : [0], one = new Matrix4(), tintOf = TINTS.get(object);
    const at = (i: number): Matrix4 => { if (!copies) return place.matrix; copies.getMatrixAt(i, one); return new Matrix4().multiplyMatrices(place.matrix, one); };

    if (place.solid && place.solid.shape === 'box') {
      geometry.computeBoundingBox();
      const b = geometry.boundingBox!, size = b.getSize(new Vector3()), mid = b.getCenter(new Vector3()), box = new BoxGeometry(size.x, size.y, size.z).translate(mid.x, mid.y, mid.z);
      for (const i of list) bake(box, at(i), place, who);
    } else if (place.solid && place.solid.shape === 'mesh' && place.hidden) for (const i of list) bake(geometry, at(i), place, who);
    if (place.hidden) { hidden++; return; }

    const several = Array.isArray(object.material), used = several ? [...new Set(geometry.groups.map((g) => g.materialIndex ?? 0))].sort((a, b) => a - b) : [null];
    if (several && used.length === 0) throw new ZoneError(who, 'it has a list of materials, but its geometry has no groups, so three.js draws nothing', 'use one material, or call geometry.addGroup()');
    for (const number of used) {
      let material: ThreeMaterial | null | undefined = number === null ? object.material as ThreeMaterial : (object.material as ThreeMaterial[])[number];
      if (!material) throw new ZoneError(who, number === null ? 'it has no material' : `its geometry asks for material ${number}, and it has ${(object.material as ThreeMaterial[]).length}`, 'give it one');
      for (const swap of zone.swaps) { const next = swap(material, object); if (next === null) { material = null; break; } if (next) material = next; }
      if (!material) continue;
      if (!material.visible) { hidden++; continue; }
      const row = table.add(material, who, place.takes), said = place.solid || undefined, soft = place.solid === false, surface = said?.shape === 'mesh' ? said.surface : null, always = surface !== null && said!.always, onFoot = surface !== null && said!.onFoot;
      const tinted = tintOf || copies?.instanceColor || row.opacity !== 1;
      const own = place.leaving?.from ? ownMiddle(geometry) : null;
      if (own && foliageOf(geometry)) throw new ZoneError(who, 'it is made of leaves as numbers, and an origin of its own would lose them', "leave out from: 'own middle' and move its geometry and its mesh instead");
      if (own && /\.origin\b/.test((material as Partial<SurfaceMaterial>).shader?.module.wgsl ?? '')) throw new ZoneError(who, `it is given an origin of its own, but its material '${material.name}' reads the origin`, "leave out from: 'own middle'");
      for (const i of list) {
        let matrix = at(i);
        if (place.far !== undefined && place.mover < 0) stands.push({ who, space: place.space, matrix, geometry, own: own !== null, shade: place.shade });
        if (own) matrix = matrix.clone().multiply(own.back);
        const size = matrix.determinant();
        if (!Number.isFinite(size)) throw new ZoneError(who, `${copies ? `copy ${i}` : 'its place'} is not made of ordinary numbers`, 'check its position, rotation and scale for NaN');
        // A copy scaled to nothing is the usual three.js way to hide it.
        if (Math.abs(size) < 1e-12) { flattened++; continue; }
        if (size < 0) matrix = matrix.clone().multiply(MIRROR);
        const mesh = meshFor(own?.geometry ?? geometry, { ...row.need, mirror: size < 0, group: number }, who, material.name);
        if (mesh < 0) { notes.push(`${who} has no triangles`); break; }
        if (place.leaving && (place.mover >= 0 || place.kind === 'plant')) throw new ZoneError(who, `it is a ${place.mover >= 0 ? 'mover' : 'plant'} and is told where to leave`, "use far(object, 'none') without a distance");
        if (place.strands && place.kind !== 'plant') throw new ZoneError(who, `it is marked with strands() and is a ${place.kind}`, "mark it with kind(object, 'plant') too");
        const key = [mesh, row.index, place.space, place.mover, place.kind, place.strands, place.undergrowth, place.far, place.leaving?.gone, place.leaving?.thin, place.leaving?.loads, place.leaving?.starts, place.leaving?.indoors, place.leaving?.shares, place.leaving?.rounder, place.shade, place.casts, soft, surface, always, onFoot, Boolean(tinted)].join();
        let group = groups.get(key);
        if (!group) groups.set(key, group = { mesh, material: row.index, space: place.space, mover: place.mover, kind: place.kind, strands: place.strands, undergrowth: place.undergrowth, far: place.far, leaving: place.leaving, shade: place.shade, casts: place.casts, soft, surface, always, onFoot, xf: [], tint: tinted ? [] : null });
        const e = matrix.elements;
        group.xf.push(e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14]);
        if (group.tint) {
          const c = copies?.instanceColor;
          if (tintOf) group.tint.push(tintOf[i * 4], tintOf[i * 4 + 1], tintOf[i * 4 + 2], tintOf[i * 4 + 3] * row.opacity);
          else group.tint.push(c ? c.getX(i) : 1, c ? c.getY(i) : 1, c ? c.getZ(i) : 1, row.opacity);
        }
      }
    }
  };
  /** A solid shape that is never drawn: its points are moved into place. */
  const bake = (geometry: BufferGeometry, matrix: Matrix4, place: Place, who: string): void => {
    const size = matrix.determinant();
    if (Math.abs(size) < 1e-12) return;
    const raw = extract(geometry, PLAIN, who), p = new Vector3(), said = place.solid || undefined;
    if (!raw) return;
    for (let i = 0; i < raw.pos.length; i += 3) p.fromArray(raw.pos, i).applyMatrix4(matrix).toArray(raw.pos, i);
    if (size < 0) for (let t = 0; t < raw.idx.length; t += 3) { const b = raw.idx[t + 1]; raw.idx[t + 1] = raw.idx[t + 2]; raw.idx[t + 2] = b; }
    const mesh = addRaw({ pos: raw.pos, idx: raw.idx, nrm: new Float32Array(0), extra: [] }, `${who} (solid)`);
    colliders.push({ mesh, ...(place.mover >= 0 ? { mover: place.mover } : {}), surface: said!.surface, ...(said!.always ? { always: true as const } : {}), ...(said!.onFoot ? { onFoot: true as const } : {}) });
  };

  // ---- the walk ----
  const suns: { color: Vec3; dir: Vec3; path: string; offset?: SunOffset }[][] = zone.spaces.map(() => []), ambient = zone.spaces.map(() => ({ up: [0, 0, 0] as Vec3, down: [0, 0, 0] as Vec3 }));
  const addTo = (into: Vec3, c: Color, times: number): void => { into[0] += c.r * times; into[1] += c.g * times; into[2] += c.b * times; };

  const visit = (object: Object3D, parent: Place, number: number): void => {
    const marks = marksOf(object), path = parent.path + (parent.path ? '/' : '') + (object.name || `${object.type}${number}`);
    if (object.matrixAutoUpdate) object.updateMatrix();
    const place: Place = {
      path, matrix: new Matrix4().multiplyMatrices(parent.matrix, object.matrix), space: parent.space, mover: parent.mover,
      kind: marks.kind ?? parent.kind, strands: marks.strands ?? parent.strands, undergrowth: marks.undergrowth ?? parent.undergrowth, far: marks.far ?? parent.far, leaving: marks.far ? marks.leaving : parent.leaving, shade: marks.shade ?? parent.shade, casts: marks.casts ?? parent.casts, takes: marks.takes ?? parent.takes, solid: marks.solid ?? parent.solid, hidden: parent.hidden || !object.visible,
    };
    if (marks.motion) {
      const moving = compileMotion(object, marks.motion, parent.matrix, path), inner = new Vector3();
      parent.matrix.decompose(new Vector3(), new Quaternion(), inner);
      place.mover = movers.push({ ...moving, parent: parent.mover }) - 1;
      moverOf.set(object, place.mover);
      place.matrix = new Matrix4().makeScale(object.scale.x * inner.x, object.scale.y * inner.x, object.scale.z * inner.x);
    }
    const o = object as unknown as Record<string, unknown>;
    if (o.isBatchedMesh) throw new ZoneError(path, 'BatchedMesh is not supported', 'use one InstancedMesh for each shape');
    if (o.isMesh) draw(object as ThreeMesh, place);
    else if (o.isPoints || o.isLine || o.isSprite) {
      if (!place.hidden) lose(path, o.isPoints ? 'Points (dots that face you) are left out; scatter a small mesh instead' : o.isLine ? 'lines are left out; use a thin tube or box' : 'sprites are left out; use a mesh');
    } else if (o.isLight) light(object as Object3D & { color: Color; intensity: number }, place, marks);
    const levels = (o.isLOD ? o.levels as { object: Object3D; distance: number }[] : []);
    if (levels.length > 1) notes.push(`${path} keeps only its nearest of ${levels.length} levels; the cook makes the others`);
    const skip = new Set(levels.slice().sort((a, b) => a.distance - b.distance).slice(1).map((l) => l.object));
    object.children.forEach((child, i) => { if (!skip.has(child)) visit(child, place, i); });
  };

  const light = (l: Object3D & { color: Color; intensity: number }, place: Place, marks: Marks): void => {
    if (place.hidden || !(l.intensity > 0)) return;
    const flags = l as unknown as Record<string, unknown>, colour: Vec3 = [l.color.r * l.intensity, l.color.g * l.intensity, l.color.b * l.intensity];
    const position = new Vector3().setFromMatrixPosition(place.matrix);
    if (flags.isHemisphereLight) { addTo(ambient[place.space].up, l.color, l.intensity); addTo(ambient[place.space].down, (l as HemisphereLight).groundColor, l.intensity); return; }
    if (flags.isAmbientLight) { addTo(ambient[place.space].up, (l as AmbientLight).color, l.intensity); addTo(ambient[place.space].down, l.color, l.intensity); return; }
    if (flags.isDirectionalLight) {
      const d = l as unknown as DirectionalLight;
      d.target.updateWorldMatrix(true, false); d.updateWorldMatrix(true, false);
      const dir = new Vector3().setFromMatrixPosition(d.matrixWorld).sub(new Vector3().setFromMatrixPosition(d.target.matrixWorld)).normalize();
      suns[place.space].push({ color: colour, dir: [dir.x, dir.y, dir.z], path: place.path, ...offsetOfLight(place.path, d) });
      return;
    }
    if (!flags.isPointLight && !flags.isSpotLight) { lose(place.path, `a ${l.type} can't be carried`); return; }
    const lamp = l as unknown as PointLight & SpotLight;
    if (lamp.decay !== 2) lose(place.path, 'its light falls off with the square of distance, not at the speed it was given');
    // Without a distance, three.js lamps reach for ever; stop where they add next to nothing.
    const range = lamp.distance > 0 ? lamp.distance : Math.min(250, Math.sqrt(Math.max(...colour) / 0.01));
    const row: Light = { space: place.space, pos: [position.x, position.y, position.z], color: colour, range };
    if (flags.isSpotLight) {
      lamp.target.updateWorldMatrix(true, false); lamp.updateWorldMatrix(true, false);
      const d = new Vector3().setFromMatrixPosition(lamp.target.matrixWorld).sub(new Vector3().setFromMatrixPosition(lamp.matrixWorld)).normalize();
      if (place.mover >= 0) {      // the world turn at rest, undone, gives the direction in the mover's own frame
        const root = [...moverOf].find(([, i]) => i === place.mover)![0];
        d.applyQuaternion(root.getWorldQuaternion(new Quaternion()).invert());
      }
      row.cone = { dir: [d.x, d.y, d.z], inner: lamp.angle * (1 - lamp.penumbra), outer: lamp.angle };
    }
    if (marks.pulse) row.pulse = { period: marks.pulse.period, min: marks.pulse.min };
    if (place.mover >= 0) row.mover = place.mover;
    if (marks.live) row.live = marks.live.index;
    lights.push(row);
  };

  zone.spaces.forEach((space, index) => {
    space.scene.updateMatrixWorld(true);
    visitScene(space, index);
  });
  function visitScene(space: Space, index: number): void {
    const { scene } = space, base: Place = { path: index === 0 ? '' : space.name, matrix: new Matrix4(), space: index, mover: -1, kind: 'static', strands: false, undergrowth: false, far: undefined, leaving: undefined, shade: true, casts: true, takes: true, solid: undefined, hidden: false };
    if (scene.environment) lose(space.name, 'scene.environment is left out; add its light with ambient()');
    if (scene.background && !(scene.background as Color).isColor) lose(space.name, 'a picture as scene.background is left out; use sky()');
    if (scene.overrideMaterial) lose(space.name, 'scene.overrideMaterial is left out');
    scene.children.forEach((child, i) => visit(child, base, i));
  }

  // ---- copies and solids ----
  const instances = [...groups.values()].map((g, i) => {
    if (g.surface !== null) colliders.push({ mesh: g.mesh, instances: i, surface: g.surface, ...(g.always ? { always: true as const } : {}), ...(g.onFoot ? { onFoot: true as const } : {}) });
    return {
      mesh: g.mesh, material: g.material, space: g.space, xf: data.add(Float32Array.from(g.xf), 12), ...(g.tint ? { tint: data.add(Float32Array.from(g.tint), 4) } : {}),
      kind: g.kind, ...(g.strands ? { strands: true as const } : {}), ...(g.undergrowth ? { undergrowth: true as const } : {}), ...(g.far ? { far: g.far } : {}), ...(g.leaving?.gone !== undefined ? { gone: g.leaving.gone, ...(g.leaving.thin !== undefined ? { thin: g.leaving.thin } : {}), ...(g.leaving.loads !== undefined ? { loads: g.leaving.loads } : {}), ...(g.leaving.rounder ? { rounder: g.leaving.rounder } : {}) } : {}), ...(g.leaving?.starts !== undefined ? { starts: g.leaving.starts } : {}), ...(g.shade ? {} : { shade: false as const }), ...(g.casts ? {} : { casts: false as const }), ...(g.soft ? { solid: false as const } : {}), ...(g.mover >= 0 ? { mover: g.mover } : {}),
    };
  });

  // ---- fields of plants ----
  const fields = zone.spaces.flatMap((space, index) => space.fields.map((f): Field => {
    const who = `field '${f.name}'`, o = f.options, step = o.step ?? 1, area = o.area ?? { centre: [0, 0], size: [500, 500] };
    let material = f.shapes[0].material as ThreeMaterial;
    if (Array.isArray(material)) throw new ZoneError(who, 'its shape has a list of materials', 'give each plant one material');
    for (const swap of zone.swaps) material = swap(material, f.shapes[0]) || material;
    const row = table.add(material, who), shapes = f.shapes.map((m) => {
      m.updateMatrix();
      if (!(m.matrix.determinant() > 0)) throw new ZoneError(who, `its shape ${m.name} is mirrored or flat`, 'give it a positive scale');
      const mesh = meshFor(m.geometry.clone().applyMatrix4(m.matrix), { ...row.need, mirror: false, group: null }, `${who} ${m.name}`, material.name);
      if (mesh < 0) throw new ZoneError(who, 'one of its shapes has no triangles', 'give it a shape');
      return mesh;
    });
    const w = Math.round(area.size[0] / step) + 1, h = Math.round(area.size[1] / step) + 1, x0 = area.centre[0] - area.size[0] / 2, z0 = area.centre[1] - area.size[1] / 2;
    const whole = new Float32Array(w * h);
    let i0 = w, i1 = -1, j0 = h, j1 = -1;
    const at = (i: number, j: number): [number, number, number] => { const x = x0 + i * step, z = z0 + j * step, y = f.height(x, z); if (!Number.isFinite(y)) throw new ZoneError(who, `its height at x ${x}, z ${z} is ${y}`, 'return an ordinary number for every place'); return [x, z, y]; };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const [x, z, y] = at(i, j), d = o.density(x, z, y);
      if (!Number.isFinite(d)) throw new ZoneError(who, `its density at x ${x}, z ${z} is ${d}`, 'return a number from 0 to 1 for every place');
      whole[j * w + i] = Math.min(1, Math.max(0, d));
      if (Math.round(whole[j * w + i] * 255) > 0) { i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j); }
    }
    if (i1 < 0) throw new ZoneError(who, 'nothing grows anywhere in it', 'check its density and its area');
    i0 = Math.max(0, i0 - 1); j0 = Math.max(0, j0 - 1); i1 = Math.min(w - 1, i1 + 1); j1 = Math.min(h - 1, j1 + 1);
    const cw = i1 - i0 + 1, ch = j1 - j0 + 1, height = new Float32Array(cw * ch), density = new Uint8Array(cw * ch), tint = o.tint ? new Uint8Array(cw * ch * 4).fill(255) : null, tall = o.tall ? new Uint8Array(cw * ch) : null;
    const byte = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const k = j * cw + i, [x, z, y] = at(i + i0, j + j0);
      height[k] = y; density[k] = byte(whole[(j + j0) * w + i + i0]);
      if (tall) tall[k] = byte(o.tall!(x, z, y));
      if (tint) { const c = o.tint!(x, z, y); (Array.isArray(c) ? c as number[] : linear(c as ColorRepresentation)).slice(0, 3).forEach((v, q) => { tint[k * 4 + q] = byte(v); }); }
    }
    return {
      name: f.name, meshes: shapes, material: row.index, space: index, origin: [x0 + i0 * step, z0 + j0 * step], step, w: cw, h: ch, height: data.add(height, 1), density: data.add(density, 1),
      ...(tint ? { tint: data.add(tint, 4) } : {}), ...(tall ? { tall: data.add(tall, 1) } : {}), perM2: o.perM2, size: [o.size[0], o.size[1]], upright: o.upright ?? 1, reach: o.reach, ...(o.casts === false ? { casts: false as const } : {}),
    };
  }));

  // ---- how far everything reaches ----
  const spaceBox = zone.spaces.map(() => ({ min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) }));
  const reach = movers.map((_, i) => {
    let root = i; const chain = [i];
    while (movers[root].parent >= 0) chain.push(root = movers[root].parent);
    const longest = Math.max(...chain.map((c) => (movers[c].kind === 'track' ? movers[c].period : 0)));
    return longest === 0 ? [moverMatrix(movers, i, 0)] : Array.from({ length: 96 }, (_v, k) => moverMatrix(movers, i, (k / 96) * longest));
  });
  const still = [new Matrix4()], corner = new Vector3();
  for (const g of groups.values()) {
    const b = bounds[g.mesh], box = spaceBox[g.space], own = new Matrix4(), full = new Matrix4();
    for (let i = 0; i < g.xf.length; i += 12) {
      const x = g.xf;
      own.set(x[i], x[i + 1], x[i + 2], x[i + 3], x[i + 4], x[i + 5], x[i + 6], x[i + 7], x[i + 8], x[i + 9], x[i + 10], x[i + 11], 0, 0, 0, 1);
      for (const pose of g.mover >= 0 ? reach[g.mover] : still) {
        full.multiplyMatrices(pose, own);
        for (let c = 0; c < 8; c++) { corner.set(c & 1 ? b.max.x : b.min.x, c & 2 ? b.max.y : b.min.y, c & 4 ? b.max.z : b.min.z).applyMatrix4(full); box.min.min(corner); box.max.max(corner); }
      }
    }
  }
  const boxOf = (b: Bounds): Box => (b.min.x <= b.max.x ? [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z] : [0, 0, 0, 0, 0, 0]);
  const whole = { min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) };
  for (const b of spaceBox) { whole.min.min(b.min); whole.max.max(b.max); }

  // ---- light and air ----
  const spaces = zone.spaces.map((space, i): PackSpace => {
    const declared = space.sunOptions, sun = declared === undefined ? brightest(suns[i]) ?? null : declared;
    for (const other of suns[i]) if (other !== sun) lose(other.path, `a space has one sun, so this extra DirectionalLight is left out`);
    const extra = space.ambientExtra ?? { up: [0, 0, 0], down: [0, 0, 0] }, add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
    const back = (space.scene.background as Color | null)?.isColor ? linear(space.scene.background as Color) : null;
    const fog = fogOf(space), sky = space.skyOptions, plain = back ?? fog.color;
    if (!sky && i === 0) notes.push('no sky() was given, so the sky is one flat colour');
    return {
      name: space.name, sun: sun ? { dir: sun.dir, color: sun.color, ...(sun.offset ? { offset: sun.offset } : {}) } : null,
      sky: {
        zenith: sky ? linear(sky.zenith) : plain, horizon: sky ? linear(sky.horizon) : plain, ground: sky ? linear(sky.ground) : plain,
        ...(sky?.shader ? { material: skyMaterial(sky.shader, space.name) } : {}),
      },
      ambient: { up: add(ambient[i].up, extra.up), down: add(ambient[i].down, extra.down) }, fog,
      halo: space.options.halo !== undefined ? linear(space.options.halo) : fog.color, exposure: space.options.exposure ?? 1, ...(space.options.glow !== undefined ? { glow: share(space.name, 'glow', space.options.glow) } : {}), ...(space.options.grade ? { grade: data.add(gradeTable(space.options.grade, space.name), 4) } : {}), ...(space.options.mist ? { mist: [...space.options.mist] as [number, number] } : {}), ...(space.options.faceLight ? { faceLight: true as const } : {}), box: space.options.box ?? boxOf(spaceBox[i]),
    };
  });
  function skyMaterial(material: NonNullable<NonNullable<Space['skyOptions']>['shader']>, name: string): number {
    const who = `${name} sky`, { alpha, screen } = material.look, { module } = material.shader;
    if ((alpha && alpha !== 'opaque') || screen) throw new ZoneError(who, `its material asks for ${screen ? `screen '${screen}'` : `alpha '${alpha}'`}, and nothing lies behind the sky`, 'leave that out of surface()');
    if (module.maxOffset > 0 || module.usesExtra.length) throw new ZoneError(who, `its shader ${module.maxOffset > 0 ? 'moves points' : 'reads extra point data'}, and a sky has no points`, 'use only the direction, p.nrm');
    return table.add(material, who).index;
  }

  const spaceNamed = (name: string): number => {
    const at = zone.spaces.findIndex((s) => s.name === name);
    if (at < 0) throw new ZoneError('opening', `there is no space called '${name}'`, `use one of: ${zone.spaces.map((s) => s.name).join(', ')}`);
    return at;
  };
  const openings = zone.openings.map((o) => {
    let quad: Vec3[];
    if ('quad' in o) quad = o.quad.map(triple);
    else {
      const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), o.facing ?? 0), middle = new Vector3(...triple(o.at)), [w, h] = o.size;
      quad = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => triple(new Vector3(x, y, 0).applyQuaternion(turn).add(middle)));
    }
    if (quad.length !== 4) throw new ZoneError('opening', `it has ${quad.length} corners`, 'give four, in order round the edge');
    return { from: spaceNamed(o.from), to: spaceNamed(o.to), quad };
  });

  const losses = [...zone.losses, ...[...lost].map(([reason, { first, count }]) => `${first}${count > 1 ? ` and ${count - 1} more` : ''}${first ? ': ' : ''}${reason}`)];
  for (const g of groups.values()) if (g.leaving?.indoors) losses.push(excuse(meshes[g.mesh].name, g.leaving.indoors));
  for (const g of groups.values()) if (g.leaving?.shares) losses.push(sharing(meshes[g.mesh].name, g.leaving.shares));
  notes.push(...twins(stands));
  if (hidden) notes.push(`${hidden} hidden objects are not drawn, as in three.js`);
  if (flattened) notes.push(`${flattened} copies scaled to nothing are left out`);
  const extent = boxOf(whole);
  if (Math.max(-extent[0], -extent[2], extent[3], extent[5]) > 250) notes.push(`it reaches past its 500 m square: x ${extent[0].toFixed(1)} to ${extent[3].toFixed(1)}, z ${extent[2].toFixed(1)} to ${extent[5].toFixed(1)}`);
  if (zone.spawns.length === 0) notes.push('it has no spawn()');
  const budget = identity.budget && { groups: identity.budget.groups ?? 8, steps: identity.budget.steps ?? 1200, why: identity.budget.why.trim() }, most = budget?.steps ?? 1200;
  for (const s of table.shaders) if (s.nodes > most) throw new ZoneError(`shader '${s.name}'`, `it takes ${s.nodes} steps, and the most is ${most}`, `share repeated sums in a helper, write tables as arrays of plain numbers, or paint what never changes into a texture${most < 1600 ? '; or ask for more with budget in defineZone()' : ''}`);
  const pack: Pack = {
    zone: { slug: identity.slug, name: identity.name ?? identity.slug, seed: zone.seed, source, bounds: extent, ground: identity.ground ?? 0, ...(budget && { budget }), ...(identity.open?.length && { open: identity.open.map((o) => ({ side: o.side, from: o.from, to: o.to, why: o.why.trim() })) }) },
    meshes, materials: table.materials, textures: table.textures, shaders: table.shaders, instances, spaces, openings,
    movers: movers.map((m) => ({ ...m, keys: data.add(m.keys, 8) })),
    lights, live: zone.lives.map((l) => ({ name: l.name, value: l.value })), colliders, spawns: zone.spawns, fields,
    rides: zone.rides.map(({ name, options: o }) => ({ name, kind: o.kind, pos: triple(o.at), facing: o.facing ?? 0, mover: moverOf.get(o.craft) ?? -1, cruise: 25, boost: 40 })),    // nobody reads the last two: a mount has its own speeds
    routes: zone.routes.map(({ name, options: o }) => ({ name, pts: data.add(Float32Array.from(o.points.flatMap(triple)), 3), width: o.width, from: o.from, to: o.to })),
    losses,
  };
  // On request until Cratefall's pictures and weight are proven; then this becomes the rule.
  const every = process.env.WSHARD_CARDS === 'cut', asked = every || table.cut.size > 0 ? cutCards(pack, data, data, every ? table.whole : new Set(table.materials.filter((m) => !table.cut.has(m)))) : [], cards = asked.filter((r) => r.cut || r.crown);
  // Who asked for the cut has to know where it wasn't made: a whole card is a dark board from afar.
  const marked = new Set([...table.cut].map((m) => m.name)), boards = asked.filter((r) => marked.has(r.material) && !r.cut);
  if (boards.length) notes.push(`WARNING: cutCards() asked for these, but they stay whole: ${boards.slice(0, 6).map((r) => `'${r.mesh}' (${r.why || 'nothing to gain'})`).join(', ')}${boards.length > 6 ? ` and ${boards.length - 6} more` : ''}`);
  if (cards.length) {
    data.prune(pack);
    const sum = (f: (r: CutRow) => number): number => Math.round(cards.reduce((s, r) => s + f(r), 0));
    notes.push(`cards with a cut-out picture were cut along what it shows, in ${cards.length} shapes: ${sum((r) => r.before * r.copies)} placed triangles became ${sum((r) => r.after * r.copies)}`);
    const crowns = cards.filter((r) => r.crown);
    if (crowns.length) notes.push(`${crowns.length} shapes of loose cards get fewer, larger cards far away, as leaves() does: ${[...new Set(crowns.map((r) => r.mesh))].slice(0, 6).join(', ')}`);
  }
  // A variant may leave out what another has, so a name that isn't there is no error.
  const known = new Set(pack.shaders.map((s) => s.name)), gone = [...zone.traits.under].filter((n) => !known.has(n));
  if (gone.length) notes.push(`zone.underfoot() names ${gone.join(', ')}, and nothing here wears such a shader`);
  return { pack, data, notes, winds: zone.winds.text(), water: zone.water.text(), traits: zone.traits.text(zone.seed, zone.spaces.flatMap((s) => s.fields)), loose: looseText(zone.looseRules, pack, (ref, per) => data.f32(ref, per)) };
}

/** A copy of the shape with its bones and morphs applied. */
function frozen(mesh: ThreeMesh): BufferGeometry {
  const geometry = mesh.geometry.clone(), p = geometry.getAttribute('position'), v = new Vector3(), out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) mesh.getVertexPosition(i, v).toArray(out, i * 3);
  for (let i = 0; i < p.count; i++) p.setXYZ(i, out[i * 3], out[i * 3 + 1], out[i * 3 + 2]);
  geometry.morphAttributes = {};
  geometry.computeVertexNormals();
  return geometry;
}

/** Fog amount is 1 - exp(-(density x (distance - start))^2), which is FogExp2 when start is 0. */
export function fogOf(space: Space): PackSpace['fog'] {
  const o = space.fogOptions, f = space.scene.fog as (FogExp2 & Fog) | null;
  // Linear fog matches where both are half thick; the curve is then 94% at the far end.
  const fit = (near: number, far: number): number => (2 * Math.sqrt(Math.LN2)) / Math.max(1e-3, far - near);
  if (o) return { color: linear(o.colour), density: o.density ?? (o.end !== undefined ? fit(o.start ?? 0, o.end) : 0), start: o.start ?? 0, ...(o.low ? { low: { density: o.low.density, height: o.low.height } } : {}), ...(o.most !== undefined ? { most: share(space.name, 'fog most', o.most) } : {}), ...(o.sun ? { sun: { color: linear(o.sun.colour), power: o.sun.power } } : {}), ...(o.veil ? { veil: { color: linear(o.veil.colour), density: o.veil.density } } : {}), ...(o.height !== undefined ? { height: o.height } : {}), ...(o.beyond !== undefined ? { beyond: share(space.name, 'fog beyond', o.beyond) } : {}) };
  if (!f) return { color: [0, 0, 0], density: 0, start: 0 };
  return (f as FogExp2).isFogExp2 ? { color: linear(f.color), density: f.density, start: 0 } : { color: linear(f.color), density: fit(f.near, f.far), start: f.near };
}
