import * as THREE from 'three';
import { hewnStone, PropSet } from './kit.ts';
import { glow } from '../render/toon.ts';
import { veilBlend } from '../render/look.ts';

/** All offsets are relative to the centre of the fixed offering light.
 * Only its carved cup and altar cap receive the local green illumination. */
export function shrineOffering(): THREE.Group {
  const base = new PropSet();
  hewnStone(base.stone, 0, -0.58, 0, 1.70, 0.15, 1.02, 0x878b7d, 0xd1ccb0);
  base.stone.lathe(
    [[0.05, 0], [0.20, 0.04], [0.28, 0.12], [0.27, 0.16], [0.16, 0.13]], 10,
    [0, -0.43, 0], { color: 0x817c68, colorTop: 0xc4b99b },
  );
  const group = base.build('Shrine offering');
  const stone = group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  const stoneMaterial = stone.material.clone();
  stoneMaterial.uniforms = stone.material.uniforms;
  const ray = 'varying vec3 offeringRay;\n';
  stoneMaterial.vertexShader = ray + stoneMaterial.vertexShader.replace(
    'vWp = wp.xyz;', 'offeringRay = -mat3(modelMatrix) * position;\n  vWp = wp.xyz;',
  );
  stoneMaterial.fragmentShader = ray + stoneMaterial.fragmentShader.replace(
    'col = mix(col, uFlash.rgb, uFlash.a);',
    `float range2 = dot(offeringRay, offeringRay);
    // The emitter has appreciable width as seen from the lip of the cup.
    // A curved bevel can see part of it even when its centre is below the tangent.
    float angularRadius = .245 * inversesqrt(max(.065, range2));
    float cosine = dot(N, normalize(offeringRay));
    float horizon = clamp(cosine + angularRadius, 0., 2. * angularRadius);
    float incidence = max(cosine, horizon*horizon/(4.*angularRadius));
    float spill = .20 * incidence / (.065 + range2) * (1. - smoothstep(.40, .92, range2));
    col += spill * vec3(.61, .96, .28) * (.37 + .63 * albedo);
    col = mix(col, uFlash.rgb, uFlash.a);`,
  );
  stone.material = stoneMaterial;

  const light = glow(0xffffff);
  const latitude = 'varying float offeringHeight;\n';
  light.vertexShader = latitude + light.vertexShader.replace('vWp = wp.xyz;', 'offeringHeight=position.y/.245; vWp = wp.xyz;');
  light.fragmentShader = latitude + light.fragmentShader.replace('vec3 col = vCol * uTint;', `
    float chord = clamp(dot(normalize(vN),normalize(cameraPosition-vWp)),0.,1.);
    float body = smoothstep(.10,.85,chord+.07*offeringHeight);
    float heart = smoothstep(.67,.98,chord+.055*offeringHeight);
    vec3 col = mix(vec3(.48,1.03,.29), vec3(1.38,1.68,.91), body);
    col += vec3(1.0, .91, .95) * heart;`);
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.245, 16, 10), light);
  globe.scale.y = 1.08;
  group.add(globe);

  // Integrate a short falloff through a fixed volume of air. Drawing the
  // far surface lets nearer stone, passing bodies and the globe occlude it.
  const mist = glow(0xffffff, 1, { opacity: .5, additive: true, side: THREE.BackSide });
  mist.fragmentShader = mist.fragmentShader.replace('vec3 col = vCol * uTint;', `
    vec3 outward = normalize(vN), eye = normalize(cameraPosition-vWp);
    float chord = clamp(-dot(outward,eye),0.,1.);
    float falloff = chord * exp(-4.2*(1.-chord*chord));
    vec3 col = vec3(.48,.94,.24);`)
    .replace('vec4(col, uOpacity)', 'vec4(col, uOpacity*falloff)');
  veilBlend(mist, true);
  const air = new THREE.Mesh(new THREE.SphereGeometry(.54, 12, 8), mist);
  group.add(air);
  return group;
}
