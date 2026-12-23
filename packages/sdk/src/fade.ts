// Where a shader ends, by distance, the engine changes to the painted look: the shape without the shader's movement, in one colour a point.
// That is right for a wall and wrong for a flame, whose shape and edge are the shader's alone.
import type { Mesh } from 'three';
import { TINTS } from './author.ts';
import { ZoneError } from './errors.ts';

/** This blended thing fades out where its shader ends, however far that is on the screen at hand, for its painted look has no opacity. For one mesh, not for copies. Its shader finds 0 in `p.col.a`. */
export function fadesOut<T extends Mesh>(mesh: T): T {
  if ('isInstancedMesh' in mesh) throw new ZoneError(mesh.name || 'copies', 'fadesOut is for a single mesh', 'give copies an `alpha` of 0 where they are scattered');
  TINTS.set(mesh, new Float32Array([1, 1, 1, 0])); return mesh;
}
