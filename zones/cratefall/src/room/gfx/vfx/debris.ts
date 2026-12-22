import * as THREE from 'three';
import { WorldMaterial } from '../material.ts';

export type ChunkShape = 'chunk' | 'plank' | 'plate' | 'strut';

type Point = [number, number];

function extrusion(outline: Point[], depth: number, hole?: Point[]) {
  const points = (loop: Point[]) => loop.map(([x, y]) => new THREE.Vector2(x, y));
  const profile = new THREE.Shape(points(outline));
  if (hole) profile.holes.push(new THREE.Path(points(hole)));
  const geometry = new THREE.ExtrudeGeometry(profile, { depth, bevelEnabled: false });
  return geometry.translate(0, 0, -depth / 2);
}

function fragment(shape: ChunkShape) {
  let g: THREE.BufferGeometry;
  if (shape === 'plate') {
    // A corner torn off a pressed panel. The captive bolt pulled through its hole.
    const hole: Point[] = Array.from({ length: 7 }, (_, i) => {
      const a = 2 * Math.PI * i / 7;
      return [.22 + .072 * Math.cos(a), .19 + .095 * Math.sin(a)];
    });
    g = extrusion([[-.52,-.17],[-.36,-.41],[-.10,-.35],[.04,-.47],[.45,-.39],[.49,.27],[.35,.46],[-.36,.42]], .2, hole);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      // The pressed edge stays proud of the face, including both lips of the hole.
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, p.getY(i) - .39 + Math.max(0, .14 - x + .26 * z) * 1.22);
    }
  } else if (shape === 'strut') {
    // Looking into the sheared end reveals the web and both flanges of the channel.
    g = extrusion([[-.45,-.5],[.44,-.5],[.49,-.31],[-.25,-.31],[-.25,.30],[.41,.30],[.43,.5],[-.45,.5]], .90);
    g.rotateY(Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      p.setX(i, x + p.getY(i) * (x < 0 ? .23 : -.11) + .08 * p.getZ(i));
    }
  } else if (shape === 'plank') {
    // Long torn fibres at either end, with the grain running along local X.
    g = extrusion([[-.50,-.42],[-.30,-.25],[-.44,-.18],[-.35,.04],[-.51,.40],
      [.26,.46],[.52,.38],[.34,.19],[.47,.10],[.31,-.03],[.55,-.36],[.34,-.41]], .80);
    g.rotateX(-Math.PI / 2);
  } else {
    g = new THREE.IcosahedronGeometry(.58, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      p.setXYZ(i, x + .24 * y, Math.max(-.43, y + .11 * z), z * (.80 + .32 * x));
    }
  }
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  const color = new THREE.Float32BufferAttribute(new Float32Array(3 * p.count), 3);
  for (let i = 0; i < p.count; i++) {
    const top = n.getY(i), wall = Math.abs(n.getZ(i)) > .6;
    const grain = .86 + .12 * Math.max(0, top) + .07 * p.getY(i);
    color.setXYZ(i, grain, grain, grain);
    uv.setXY(i, p.getX(i) + .5, (wall ? p.getY(i) : p.getZ(i)) + .5);
  }
  g.setAttribute('color', color);
  g.setAttribute('aEmit', new THREE.Float32BufferAttribute(new Float32Array(p.count), 1));
  return g;
}

/** A shared physics budget feeds all four cuts. Empty batches submit no draw. */
export class DebrisBatches {
  private readonly batches: Record<ChunkShape, THREE.InstancedMesh>;
  private readonly meshes: THREE.InstancedMesh[];
  private readonly corners = new Map<ChunkShape, number[][]>();
  private readonly color = new THREE.Color();

  constructor(group: THREE.Group, capacity: number) {
    const material = new WorldMaterial();
    const make = (shape: ChunkShape) => {
      const g = fragment(shape);
      // Each face owns vertices for its normal and UV. Keep each distinct
      // corner once for support against the ground as the fragment tumbles.
      const corners = new Map<string, number[]>();
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const point = [p.getX(i), p.getY(i), p.getZ(i)];
        corners.set(point.join(','), point);
      }
      this.corners.set(shape, [...corners.values()]);
      const layer = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aLayer', layer);
      const mesh = new THREE.InstancedMesh(g, material, capacity);
      mesh.name = 'Debris ' + shape;
      mesh.count = 0;
      mesh.visible = false;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, this.color);
      mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      group.add(mesh);
      return mesh;
    };
    this.batches = { chunk: make('chunk'), plank: make('plank'), plate: make('plate'), strut: make('strut') };
    this.meshes = Object.values(this.batches);
  }

  foot(shape: ChunkShape, q: THREE.Quaternion, sx: number, sy: number, sz: number) {
    // World up expressed in the fragment's scaled local axes.
    const x = 2 * (q.x*q.y + q.w*q.z) * sx;
    const y = (1 - 2 * (q.x*q.x + q.z*q.z)) * sy;
    const z = 2 * (q.y*q.z - q.w*q.x) * sz;
    let lowest = 0;
    for (const p of this.corners.get(shape)!) lowest = Math.min(lowest, p[0]*x + p[1]*y + p[2]*z);
    return -lowest;
  }

  begin() { for (const mesh of this.meshes) mesh.count = 0; }

  put(shape: ChunkShape, transform: THREE.Matrix4, color: number, layer: number) {
    const mesh = this.batches[shape], slot = mesh.count++;
    mesh.setMatrixAt(slot, transform);
    mesh.setColorAt(slot, this.color.setHex(color));
    mesh.geometry.getAttribute('aLayer').setX(slot, layer);
  }

  end() {
    for (const mesh of this.meshes) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
      mesh.geometry.getAttribute('aLayer').needsUpdate = true;
    }
  }
}
