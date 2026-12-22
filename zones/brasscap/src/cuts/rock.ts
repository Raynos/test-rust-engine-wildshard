// Cut: the room's own materials. The zone's are in shaders/; the rock only needs a place to hang the road picture.
import { ShaderMaterial } from 'three';

export function terrainNode(): ShaderMaterial { return new ShaderMaterial({ uniforms: { tRoads: { value: null } } }); }
export function farGroundNode(): ShaderMaterial { return new ShaderMaterial(); }
