// The cel look's sky dressing (docs/LOOK.md "Sky and air"; bible §3.3, §3.4, law 4: construct, don't hope
// noise finds a shape). Cumulus are heaps of round lobes on a level base, painted once as smooth fields
// (tools/sky/cloudAtlas.ts) and stood round the sky's dome in ranks that recede to the horizon
// (cloudField.ts): the shader cuts each outline crisp at any size and lights the heap in three flat
// values from the sun's side, with a lining when the sun is behind it. Wind streaks are ribbons that run
// straight and end in a curl. All the cumulus are one mesh and one draw; the streaks are another.

import * as THREE from 'three';
import { rng } from '../world/noise.ts';
import { U } from './toon.ts';
import { cloudField } from './cloudField.ts';
import { CLOUD_CELLS } from './cloudCells.ts';
import { pageTier } from './tier.ts';

export interface CloudUniforms { [k: string]: THREE.IUniform }

/** the dome's radius: inside the far plane, beyond the far isles, nearer than the planet */
const DOME = 5200;

/** the painted cumulus (public/tex/cumulus.webp) as a uniform: nothing is drawn until it arrives */
function cumulusTex(): THREE.IUniform<THREE.Texture> {
  const blank = new THREE.DataTexture(new Uint8Array([128, 128, 0, 255]), 1, 1, THREE.RGBAFormat);
  blank.needsUpdate = true;
  const u: THREE.IUniform<THREE.Texture> = { value: blank };
  if (typeof document === 'undefined') return u;
  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? '/';
  new THREE.TextureLoader().load(`${base}tex/cumulus.webp`, (t) => {
    // fields, not colour: R and G the surface's turn, B the distance to the outline
    t.colorSpace = THREE.NoColorSpace;
    t.flipY = false;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    u.value = t;
    blank.dispose();
  }, undefined, (e) => console.warn('cumulus: not loaded', e));
  return u;
}

/**
 * The cumulus: every cloud a quad on the sky's dome, standing on its base, all in one mesh drawn far to
 * near. `haze` is the shared haze GLSL (look.ts HAZE_PARS): each rank fades into the same air as the far
 * isles, the far ranks more, and every cloud more at its foot than its crown.
 */
export function buildCumulus(uniforms: CloudUniforms, haze: string, _fine?: boolean): THREE.Group {
  const group = new THREE.Group();
  group.name = 'cumulus';
  const spots = cloudField(CLOUD_CELLS);
  const n = spots.length;
  const pos = new Float32Array(n * 12), quad = new Float32Array(n * 16), uv = new Float32Array(n * 8), idx = new Uint16Array(n * 6);
  spots.forEach((s, i) => {
    const c = CLOUD_CELLS[s.cell], w = s.h * c.aspect;
    const cx = Math.cos(s.el) * Math.cos(s.az), cy = Math.sin(s.el), cz = Math.cos(s.el) * Math.sin(s.az);
    for (let k = 0; k < 4; k++) {
      const right = k === 1 || k === 2, top = k >= 2, v = i * 4 + k;
      pos.set([cx, cy, cz], v * 3);
      // where the corner stands from the middle of the base, its height in the cloud, and how far the cloud is
      quad.set([(right ? 0.5 : -0.5) * w, top ? s.h : 0, top ? 1 : 0, s.far], v * 4);
      uv.set([right !== s.flip ? c.u1 : c.u0, top ? c.v1 : c.v0], v * 2);
    }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aQuad', new THREE.BufferAttribute(quad, 4));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // a mirrored cloud's painted normals turn with it
  const flip = new Float32Array(n * 4);
  // (and a storm's own cloud is marked by a doubled sign)
  // (and the low sun's own by a tripled one)
  spots.forEach((s, i) => flip.fill((s.flip ? -1 : 1) * (s.sun ? 3 : s.storm ? 2 : 1), i * 4, i * 4 + 4));
  g.setAttribute('aFlip', new THREE.BufferAttribute(flip, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), DOME * 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uCumulus: cumulusTex(), uTime: U.uTime },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 aQuad; attribute float aFlip;
      uniform vec3 uSunDir; uniform float uTime, uFogDensity, uSkyNight;
      varying vec2 vUv; varying vec3 vSun; varying vec4 vP; varying vec3 vDir;
      void main() {
        vUv = uv;
        // the near ranks drift a little faster than the far ones, so the ranks slide past each other
        float th = -uTime * 0.0009 * (1.0 - aQuad.w);
        vec3 c = vec3(position.x * cos(th) - position.z * sin(th), position.y, position.x * sin(th) + position.z * cos(th));
        c = normalize(mat3(modelMatrix) * c);
        // the low sun's banks keep their bearing from the sun, and sink under the horizon as it climbs or the night comes
        float bySun = step(2.5, abs(aFlip));
        vec2 sb = normalize(uSunDir.xz + vec2(1e-4, 0.0));
        c = mix(c, vec3(position.x * sb.x - position.z * sb.y, position.y, position.x * sb.y + position.z * sb.x), bySun);
        float sunk = bySun * (1.0 - (1.0 - smoothstep(0.22, 0.45, uSunDir.y)) * (1.0 - smoothstep(0.25, 0.8, uSkyNight)));
        // the far ranks stand on the sea's far edge, which sinks as the lens climbs (the sea's apron ends 7000 m out,
        // seaSurface.ts FAR, or at the far plane): without this the banks float over a pale strip from a high lens
        vec2 toEdge = (7000.0 - sign(c.xz) * cameraPosition.xz) / max(abs(c.xz), vec2(1e-3));
        float dip = max(cameraPosition.y, 0.0) / min(min(toEdge.x, toEdge.y), 9500.0);
        c = normalize(c - vec3(0.0, dip * smoothstep(0.3, 0.7, aQuad.w) + sunk * 0.7, 0.0));
        vec3 r = normalize(cross(c, vec3(0.0, 1.0, 0.0))), up = cross(r, c);
        // flat on the dome and upright: the base runs level along the horizon
        vec3 d = normalize(c + r * aQuad.x + up * aQuad.y);
        vDir = d;
        // the light in the cloud's own frame: right, up, toward the eye
        vSun = vec3(dot(uSunDir, r) * sign(aFlip), dot(uSunDir, up), -dot(uSunDir, c));
        // a storm thickens the air: its shelf of cloud comes in with it, and is not drawn at all in fair weather
        float stormOnly = step(1.5, abs(aFlip)) * (1.0 - bySun), storm = smoothstep(0.00158, 0.00186, uFogDensity);
        vP = vec4(aQuad.zw, mix(1.0, storm, stormOnly), stormOnly);
        // on the dome: it follows the lens, so it never draws near
        gl_Position = stormOnly * (1.0 - storm) + sunk > 0.98 ? vec4(0.0, 0.0, -2.0, 1.0) : projectionMatrix * viewMatrix * vec4(cameraPosition + d * ${DOME.toFixed(1)}, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vSun; varying vec4 vP; varying vec3 vDir;
      uniform sampler2D uCumulus;
      uniform vec3 uSunDir, uFogColor, uFogSun, uSunColor, uCloudLit, uCloudShade;
      uniform float uFogDensity, uSkyNight;
      ${haze}
      void main() {
        vec3 t = texture2D(uCumulus, vUv).rgb;
        float vH = vP.x, far = vP.y;
        // the outline: crisp to a pixel at any size on the crown, a little soft along the base
        float w = max(fwidth(t.b) * 0.8, 0.004), soft = 1.0 - smoothstep(0.02, 0.2, vH);
        float a = smoothstep(0.5 - w * (1.0 + 1.5 * soft), 0.5 + w, t.b) * vP.z;
        if (a < 0.004) discard;
        vec3 N = vec3(t.rg * 2.0 - 1.0, 0.0);
        N.z = sqrt(max(1.0 - dot(N.xy, N.xy), 0.0));
        // lit as a painter lights a cumulus: from above and in front, leaning to the sun's side; high in the heap is lighter
        // (a sun behind the cloud leaves its face in shade and its crown lit)
        vec3 S = normalize(vec3(vSun.x * 0.8, max(vSun.y, 0.0) * 0.4 + 0.7, vSun.z * 0.45 + 0.32));
        float l = dot(N, S) + (vH - 0.5) * 0.3;
        float e = clamp(fwidth(l) * 1.2, 0.006, 0.05);
        // by night the moon lights only what faces it squarely: the heaps stay dark shapes with pale crowns
        // (and a sun behind the heap lights less of it: the body stays the middle value, the crown catches)
        float backK = pow(max(-vSun.z, 0.0), 2.0);
        // (and a storm's shelf is seen from under: dark bellies, the scallops a middle value)
        float tMid = 0.2 + 0.2 * uSkyNight + 0.12 * vP.w, tTop = 0.46 + 0.4 * uSkyNight + 0.16 * backK + 0.5 * vP.w;
        float mid = smoothstep(tMid - e, tMid + e, l), top = smoothstep(tTop - e, tTop + e, l);
        // a wash inside each value (docs/LOOK.md: a gentle gradient inside each colour): shade lifts toward the crown
        // as light comes through the heap, and the lit value cools a little toward the foot
        vec3 shadeC = mix(uCloudShade * 0.94, mix(uCloudShade, uCloudLit, 0.22), smoothstep(0.1, 0.95, vH));
        vec3 litC = mix(mix(uCloudShade, uCloudLit, 0.86), uCloudLit, smoothstep(0.0, 0.6, vH));
        vec3 col = mix(shadeC, mix(shadeC, litC, 0.55), mid);
        col = mix(col, litC, top);
        // bases share one floor and read a step darker
        col = mix(col, uCloudShade * 0.9, smoothstep(-0.2, -0.6, N.y) * (1.0 - smoothstep(0.12, 0.5, vH)) * (1.0 - top) * 0.6);
        // the sun behind a cloud lines its edge (§3.3: thin cloud toward the sun is the bright part)
        // a hard line at the rim and a glow that reaches a little way in
        float back = backK, day = 1.0 - uSkyNight * 0.6;
        float edge = 1.0 - smoothstep(0.5, 0.72, t.b), thin = 1.0 - smoothstep(0.5, 1.0, t.b);
        col += uSunColor * (edge * (0.04 + 0.26 * back) + thin * thin * 0.34 * back) * day;
        // the far ranks stand in more air, and every cloud's foot in more than its crown
        float f = hazeAmount(far * 620.0, cameraPosition.y, cameraPosition.y + vH * 300.0 * far, 0.85);
        float sunAmt = pow(max(dot(normalize(vDir), uSunDir), 0.0), 6.0);
        col = mix(col, mix(uFogColor, uFogSun, sunAmt * 0.6), f);
        gl_FragColor = vec4(col, a);
      }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -7; // over the planet and its ring, under the streaks and every other blended thing
  mesh.matrixAutoUpdate = false;
  group.add(mesh);
  return group;
}

/**
 * Wind streaks and high wisps: thin white ribbons on the sky's dome in flights of a stroke and its hairs,
 * some ending in a curl (the heading is integrated, so the curl is a true spiral). One mesh, one blended draw.
 */
export function buildStreaks(uniforms: CloudUniforms): THREE.Mesh {
  const r = rng(909);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const R = 5200, SEG = pageTier().name === 'phone' ? 14 : 28; // (13k triangles in every frame, for hairs a point wide)
  const ribbon = (az0: number, el0: number, len: number, width: number, bend: number, curl: number, dir: number) => {
    // a path in the dome's own angles: u along the bearing, v up
    let u = 0, v = 0, head = (r() - 0.5) * 0.5;
    const wav = r() * 6.28, wamp = 0.5 + r() * 0.9;
    const base = pos.length / 3, step = len / SEG;
    for (let i = 0; i <= SEG; i++) {
      const t = i / SEG;
      const c = Math.max(0, (t - 0.62) / 0.38);
      head += (bend + curl * c * c * 7.5 + Math.cos(t * 9 + wav) * wamp) * (1 / SEG);
      // the stroke thins to nothing at both ends, and its curl is finer than its run
      const w = width * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.02)), 1.3) * (1 - 0.5 * c) * 0.5;
      const sx = Math.cos(head), sy = Math.sin(head);
      for (const side of [-1, 1]) {
        const pu = u - sy * w * side, pw = v + sx * w * side;
        const el = THREE.MathUtils.clamp(el0 + pw, 0.03, 1.5), az = az0 + (dir * pu) / Math.cos(el0);
        pos.push(Math.cos(el) * Math.cos(az) * R, Math.sin(el) * R, Math.cos(el) * Math.sin(az) * R);
        uv.push(t, side);
      }
      u += sx * step * (1 - 0.45 * c); v += sy * step * (1 - 0.45 * c);
      if (i < SEG) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
  };
  // high wisps in flights: a stroke, and beside it one to three finer hairs that start late and stop short,
  // so each flight reads as one feathered mark; about one in three ends in a curl. More of them high than low.
  for (let i = 0; i < 64; i++) {
    const az = (i / 64) * Math.PI * 2 + r() * 0.3, el = 0.1 + Math.pow(r(), 1.4) * 0.95, len = 0.1 + r() * 0.26, dir = r() < 0.5 ? -1 : 1;
    const curl = r() < 0.34 ? (r() < 0.5 ? -1 : 1) * (0.7 + r() * 0.5) : 0, bend = (r() - 0.5) * 1.5;
    const wide = 0.005 + r() * 0.009;
    ribbon(az, el, len, wide, bend, curl, dir);
    const hairs = 1 + Math.floor(r() * 3);
    for (let h = 0; h < hairs; h++) {
      const side = h % 2 ? -1 : 1, gap = wide * (0.9 + h * 0.8 + r() * 0.8);
      ribbon(az + dir * len * (0.15 + r() * 0.35) / Math.cos(el), el + side * gap, len * (0.35 + r() * 0.4), 0.0016 + r() * 0.0028, bend, 0, dir);
    }
  }
  // and a few great streaks that sweep a sixth of the sky, broad in the middle and drawn out fine
  for (let i = 0; i < 16; i++) {
    const az = (i / 16) * Math.PI * 2 + r() * 0.4, el = 0.22 + r() * 0.7, len = 0.4 + r() * 0.35, dir = r() < 0.5 ? -1 : 1;
    const bend = (r() - 0.5) * 0.8, wide = 0.011 + r() * 0.011;
    ribbon(az, el, len, wide, bend, r() < 0.5 ? (r() < 0.5 ? -1 : 1) * (0.6 + r() * 0.4) : 0, dir);
    ribbon(az + dir * len * 0.2 / Math.cos(el), el + wide * 1.4, len * 0.6, 0.003 + r() * 0.003, bend, 0, dir);
    ribbon(az + dir * len * 0.35 / Math.cos(el), el - wide * 1.2, len * 0.45, 0.002 + r() * 0.002, bend, 0, dir);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vEl;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vEl = normalize(wp.xyz).y;
        // on the dome: it follows the lens, so it never draws near
        gl_Position = projectionMatrix * viewMatrix * vec4(wp.xyz + cameraPosition, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying float vEl;
      uniform vec3 uCloudLit, uHorizon;
      uniform float uSkyNight, uFogDensity;
      void main() {
        // a brush stroke: one edge crisp, the other feathered, fading out along its length
        float across = vUv.y * 0.5 + 0.5;
        float a = smoothstep(0.0, 0.12, across) * (1.0 - smoothstep(0.45, 1.0, across));
        a *= smoothstep(0.0, 0.1, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
        a *= smoothstep(0.04, 0.2, vEl) * (0.85 - 0.5 * uSkyNight);
        // fair-weather wisps: a storm's thick air hides them
        a *= 1.0 - 0.9 * smoothstep(0.00158, 0.00186, uFogDensity);
        gl_FragColor = vec4(mix(uHorizon, uCloudLit, 0.8), a);
      }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'wind-streaks';
  mesh.frustumCulled = false;
  mesh.renderOrder = -6;
  return mesh;
}
