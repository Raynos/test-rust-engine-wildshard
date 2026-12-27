// The water as one thing the game holds: the sea's surface and the walls of standing water round the
// Maelstrom and the Throne (both built in seaSurface.ts, lane W), the water ceiling over the Dry Deep
// and the shafts of sun under it (here, lane V).

import { CEIL_AIR, CEIL_LANTERNS, LANTERN_PARS } from './deep/lanternGlsl.ts';
import * as THREE from 'three';
import { CEIL, MAELSTROM, THRONE } from '../world/layout.ts';
import { HEIGHT_UV_GLSL } from './terrainMesh.ts';
import { TOON_PARS, U } from './toon.ts';
import { noiseTex } from './noiseTex.ts';
import { LOOK_NEW, lk } from './look.ts';
import { pageTier } from './tier.ts';
import { SEA_GRID_SNAP, makeSeaSurface, makeWaterWall } from './seaSurface.ts';

export const SEA_U = {
  uSeaTime: { value: 0 },
  uSwell: { value: 1 },
  uStorm: { value: new THREE.Vector4(0, 0, 90, 0) },
  uHeightTex: { value: null as THREE.Texture | null },
  uNoiseTex: { value: null as THREE.Texture | null },
  uGridOrigin: { value: new THREE.Vector2() },
  uColShore: { value: new THREE.Color(0x9ff5e3) },
  uColShallow: { value: new THREE.Color(0x35d9c9) },
  uColMid: { value: new THREE.Color(0x1396c9) },
  uColDeep: { value: new THREE.Color(0x0b4fa6) },
  uSkyZenith: { value: new THREE.Color(0x2f7fe0) },
  uSkyHorizon: { value: new THREE.Color(0xbfe6f5) },
  uThrone: { value: new THREE.Vector3(THRONE.x, THRONE.z, 0) },
  /** 1 when the camera is under the sea surface */
  uCamUnder: { value: 0 },
};

/** Shafts of sun under the surface (§6.6): cards hung from the water on a world lattice that wraps round the
 *  lens, turned to face it, falling along the bent light. One additive draw, shown only to a lens under the
 *  open sea by day; the Dry Deep never draws it. */
function makeShafts(): THREE.Mesh {
  const N = 18, pos: number[] = [], card: number[] = [], idx: number[] = [];
  let s = 4321;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < N; i++) {
    const c = [r() * 64, r() * 64, r(), r()];
    for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { pos.push(x, y, 0); card.push(...c); }
    idx.push(i * 4, i * 4 + 2, i * 4 + 1, i * 4, i * 4 + 3, i * 4 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aCard', new THREE.Float32BufferAttribute(card, 4));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { uSunDir: U.uSunDir, uSunColor: U.uSunColor, uNight: U.uNight, uSeaLevel: U.uSeaLevel, uSeaTime: SEA_U.uSeaTime, uNoiseTex: SEA_U.uNoiseTex, uDeep: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute vec4 aCard;
      uniform vec3 uSunDir; uniform float uSeaLevel, uDeep;
      varying vec3 vUv; varying float vFade;
      void main() {
        // in the Dry Deep the same cards hang from the sea's ceiling on a lattice four times as wide
        float S = mix(1.0, 6.0, uDeep);
        vec2 o = mod(aCard.xy * S - cameraPosition.xz, 64.0 * S) - 32.0 * S;
        vec3 top = vec3(cameraPosition.x + o.x, mix(uSeaLevel - 0.05, ${(CEIL - 1.2).toFixed(1)}, uDeep), cameraPosition.z + o.y);
        vec3 down = normalize(vec3(-uSunDir.x * 0.55, -1.0, -uSunDir.z * 0.55));
        vec3 side = normalize(cross(down, vec3(o.x, 0.0, o.y) + vec3(0.001, 0.0, 0.0)));
        float len = (8.0 + 9.0 * aCard.w) * mix(1.0, 9.5, uDeep), w = (4.0 + 6.0 * aCard.z) * mix(1.0, 4.5, uDeep);
        vec3 wp = top + down * (position.y * len) + side * (position.x * w);
        vUv = vec3(position.x + 0.5, position.y, aCard.z * 7.0 + aCard.w * 3.0);
        float d = length(o) / S;
        // gone before the lattice wraps, and never a sheet against the lens
        vFade = (1.0 - smoothstep(20.0, 30.0, d)) * smoothstep(mix(2.5, 7.0, uDeep), mix(7.0, 14.0, uDeep), d) * mix(1.0, 1.5, uDeep);
        // seen from underneath, along its own length, a card is a wedge and not a beam: it goes
        vFade *= 1.0 - uDeep * smoothstep(0.55, 0.85, abs(dot(normalize(wp - cameraPosition), down)));
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunColor; uniform float uNight, uSeaTime, uDeep; uniform sampler2D uNoiseTex;
      varying vec3 vUv; varying float vFade;
      void main() {
        // each card carries two or three beams, drifting slowly
        float n = texture2D(uNoiseTex, vec2(vUv.x * 0.11 + vUv.z, uSeaTime * 0.006 + vUv.z * 0.37)).r;
        float beam = smoothstep(mix(0.5, 0.42, uDeep), mix(0.58, 0.62, uDeep), n) * smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        float a = beam * smoothstep(0.0, 0.06, vUv.y) * pow(clamp(1.0 - vUv.y, 0.0, 1.0), mix(1.4, 1.0, uDeep)) * vFade * (1.0 - uNight);
        gl_FragColor = vec4(mix(vec3(0.75, 1.0, 0.95), uSunColor * mix(1.0, 1.3, uDeep), mix(0.5, 0.85, uDeep)) * a * mix(0.34, 0.44, uDeep), 1.0);
        #include <colorspace_fragment>
      }`,
  }));
  m.frustumCulled = false; m.renderOrder = 12; m.visible = false;
  return m;
}

export class Water {
  readonly shafts: THREE.Mesh | null = null;
  readonly sea: THREE.Mesh;
  readonly ceiling: THREE.Mesh;
  readonly maelWall: THREE.Mesh;
  readonly throneWall: THREE.Mesh;
  readonly group = new THREE.Group();

  constructor(heightTex: THREE.Texture) {
    SEA_U.uHeightTex.value = heightTex;
    SEA_U.uNoiseTex.value = noiseTex();

    this.sea = makeSeaSurface(SEA_U);
    this.group.add(this.sea);

    // ---- the water ceiling over the Dry Deep: a slow, faceted underside of the sea
    const cg = new THREE.PlaneGeometry(640, 640, ...(pageTier().name === 'phone' ? [40, 40] : [64, 64]));
    cg.rotateX(-Math.PI / 2);
    const ceilMat = new THREE.ShaderMaterial({
      uniforms: { ...U, ...SEA_U },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uSeaTime;
        varying vec3 vWPos;
        ${LANTERN_PARS}
        void main() {
          vec3 wp = position;
          wp.y = ${CEIL.toFixed(1)} + 0.9 * sin(wp.x * 0.071 + uSeaTime * 0.5) * cos(wp.z * 0.063 - uSeaTime * 0.37) + 0.5 * sin((wp.x + wp.z) * 0.13 + uSeaTime * 0.8);
          wp.y -= skySag(wp.xz, uSeaTime); // (deep/lanternGlsl.ts: it hangs until its lantern is lit)
          vWPos = wp;
          gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uSeaTime;
        uniform sampler2D uHeightTex, uNoiseTex;
        uniform vec3 uThrone, uSkyZenith, uSkyHorizon;
        varying vec3 vWPos;
        ${TOON_PARS}
        ${HEIGHT_UV_GLSL}
        void main() {
          if (length(vWPos.xz - vec2(${MAELSTROM.x.toFixed(1)}, ${MAELSTROM.z.toFixed(1)})) < ${MAELSTROM.rHole.toFixed(1)}) discard;
          if (uThrone.z > 0.5 && length(vWPos.xz - uThrone.xy) < uThrone.z) discard;
          if (texture2D(uHeightTex, heightUV(vWPos.xz)).r > ${(CEIL + 1.5).toFixed(1)}) discard;
          if (inTrench(vWPos.xz) > 0.5) discard;
          vec3 N = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
          if (N.y < 0.0) N = -N;
          float below = step(cameraPosition.y, vWPos.y);
          float day = 1.0 - uNight * 0.8;
          float ca = caustic(vWPos.xz * 0.11, uSeaTime * 0.7);
          float facet = 0.5 + 0.5 * clamp((N.x * 0.8 + N.z * 0.6) * 9.0, -1.0, 1.0);
          // from below: a luminous, moving sky of water
          vec3 deepC = mix(vec3(0.03, 0.2, 0.42), vec3(0.08, 0.5, 0.66), facet);
          vec3 lightC = vec3(0.55, 0.95, 0.95);
          // the sun's glow through the sea, right overhead-ish
          vec2 sunXZ = cameraPosition.xz + uSunDir.xz / max(uSunDir.y, 0.25) * (vWPos.y - cameraPosition.y);
          float sunGlow = exp(-length(vWPos.xz - sunXZ) * 0.012);
          vec3 colB = deepC * (0.35 + 0.65 * day) + lightC * (ca * 0.9 + sunGlow * 0.55) * day + vec3(0.1, 0.2, 0.45) * uNight * (0.4 + ca);${lk(/* glsl */ `
          {
            // §6.6 the underside drawn (gap list r2: "fold the ceiling into broad troughs with converging seams").
            // One net of folds and nothing laid over it (a second, finer net read as crackle). The folds are long:
            // about 20 m across and 40 m along the swell's run, so they hang like drapes. The water between two
            // seams is a trough: a deep pool with a drawn edge in its middle, lightening to the seam, so each fold
            // has a depth the eye can read; the seam is a thin white line in a tight glow. Soft streaks run the
            // length of the folds (pleats). A broad slow noise bends the whole net so its lattice never shows.
            float cd = length(vWPos.xz - cameraPosition.xz);
            // the ceiling recedes (critic r5 F2): with distance the seams thin and the tones close up
            float rec = smoothstep(90.0, 480.0, cd);
            vec2 wv = texture2D(uNoiseTex, vWPos.xz * 0.0041 + vec2(uSeaTime * 0.0016, 0.0)).rg - 0.5;
            vec2 fq = vWPos.xz + wv * 24.0;
            vec2 fl = vec2(dot(fq, vec2(0.89, 0.45)), dot(fq, vec2(0.45, -0.89)));
            float nM = caustic(vec2(fl.x, fl.y * 0.5) * 0.135 - 1.7, uSeaTime * 0.42);
            float cf = pow(nM, 0.142857); // 0 in a trough's middle, 1 on a seam
            float jit = (texture2D(uNoiseTex, vWPos.xz * 0.019 + 0.3).b - 0.5) * 0.1;
            float ce = clamp(fwidth(cf) * 1.5, 0.008, 0.2);
            float s1 = smoothstep(0.58 - ce, 0.58 + ce, cf + jit);
            float s2 = smoothstep(0.66, 0.94, cf);
            // critic r7: the white must not cover the net. Seams are thin pale lines in a quiet cyan field, and
            // only here and there, in patches tens of metres wide, do they gather to white with a glow
            float gat = smoothstep(0.54, 0.72, texture2D(uNoiseTex, vWPos.xz * 0.0047 + vec2(0.63, 0.18)).b);
            float s3 = smoothstep(0.925, 0.965, cf) * gat;
            float core = smoothstep(mix(0.972, 0.978, rec) - ce, mix(0.981, 0.987, rec) + ce, cf) * mix(1.0, 0.4, rec);
            float hot = smoothstep(0.988, 0.998, cf) * (1.0 - rec) * gat;
            float sw = texture2D(uNoiseTex, vWPos.xz * 0.0035 + vec2(uSeaTime * 0.002, 0.0)).r;
            // gap list r3: "intersecting ripples with pinched junctions; the broad bands now run nearly parallel".
            // A second net crosses the folds: the baked net of light (causticTex.ts, rays bent by a swell and
            // counted where they land), read large and drawn out across the folds' run, so its thin lines cut
            // over the seams and pinch to knots of white where they meet them and each other
            vec2 xq = vec2(dot(fq, vec2(0.45, -0.89)), dot(fq, vec2(0.89, 0.45)));
            float nX = texture2D(uCausticTex, xq / vec2(150.0, 64.0) + 0.21 + uSeaTime * vec2(0.0005, -0.0008), 0.4).r;
            float xe = clamp(fwidth(nX) * 0.8, 0.01, 0.2);
            float xLine = smoothstep(0.4 - xe, 0.58 + xe, nX) * (1.0 - smoothstep(110.0, 360.0, cd));
            float xGlow = smoothstep(0.05, 0.35, texture2D(uCausticTex, xq / vec2(150.0, 64.0) + 0.21 + uSeaTime * vec2(0.0005, -0.0008), 2.4).r);
            float xKnot = smoothstep(0.82, 0.97, nX) * max(s1, 0.4) * (1.0 - rec);
            // pleats: soft streaks along the folds' length, crisp on one side, for the nearer ceiling
            float pn = texture2D(uNoiseTex, vec2(fl.x * 0.021, fl.y * 0.0016 + uSeaTime * 0.001)).g;
            float pl = (smoothstep(0.5, 0.56, pn) - smoothstep(0.56, 0.74, pn)) * (1.0 - s3) * (1.0 - smoothstep(120.0, 380.0, cd));
            vec3 dC = mix(vec3(0.0, 0.4, 0.68), vec3(0.01, 0.52, 0.76), smoothstep(0.3, 0.7, sw));
            dC = mix(dC, vec3(0.03, 0.66, 0.84), s1 * mix(1.0, 0.7, rec));
            dC = mix(dC, vec3(0.1, 0.78, 0.9), s2 * mix(0.55, 1.0, gat) * mix(1.0, 0.6, rec));
            dC = mix(dC, vec3(0.5, 0.96, 0.97), s3 * 0.7 * mix(1.0, 0.5, rec));
            dC *= 1.0 + 0.16 * pl;
            dC = mix(dC, vec3(0.05, 0.62, 0.84), xGlow * 0.35 * (1.0 - s3));
            dC = mix(dC, vec3(0.42, 0.92, 0.96), xLine * 0.8);
            float net = core * 0.8;
            colB = dC * (0.35 + 0.65 * day) + (lightC * (net * mix(0.16, 0.3, gat) + sunGlow * 0.4) + vec3(0.92, 1.0, 1.0) * (core * mix(0.06, 0.42, gat) + hot * 0.3 + xKnot * mix(0.3, 0.6, gat) + xLine * s1 * 0.25)) * day + vec3(0.1, 0.2, 0.45) * uNight * (0.4 + net);
          }`)}
${CEIL_AIR}${CEIL_LANTERNS}
          // from above (diving): a shimmer far below
          vec3 colA = mix(uWaterDeep, vec3(0.3, 0.8, 0.85), ca * 0.8 + 0.1);
          vec3 col = mix(colA, colB, below);
          float alpha = mix(0.55 + ca * 0.4, 0.9, below);
          vec3 outC = mix(applyAtmosphere(col, vWPos), col, below * 0.75);
          gl_FragColor = vec4(outC, alpha);
        }`,
    });
    this.ceiling = new THREE.Mesh(cg, ceilMat);
    this.ceiling.frustumCulled = false;
    this.ceiling.renderOrder = 9;
    this.group.add(this.ceiling);

    this.maelWall = makeWaterWall(SEA_U, MAELSTROM.x, MAELSTROM.z, MAELSTROM.rHole, MAELSTROM.rWall, -MAELSTROM.dishDepth, MAELSTROM.floorY, 1.0);
    this.group.add(this.maelWall);
    this.throneWall = makeWaterWall(SEA_U, THRONE.x, THRONE.z, 1, 1.04, 0, THRONE.floorY, 0.25);
    this.throneWall.visible = false;
    this.group.add(this.throneWall);
    if (LOOK_NEW) this.group.add(this.shafts = makeShafts());
  }

  /** Call every frame. */
  update(camera: THREE.Camera, seaTime: number, camUnder: boolean): void {
    SEA_U.uSeaTime.value = seaTime;
    SEA_U.uCamUnder.value = camUnder ? 1 : 0;
    const snap = SEA_GRID_SNAP;
    SEA_U.uGridOrigin.value.set(Math.round(camera.position.x / snap) * snap, Math.round(camera.position.z / snap) * snap);
    const inDeep = camera.position.y < CEIL;
    // draw the farther sheet first
    this.sea.renderOrder = inDeep ? 8 : 10;
    this.ceiling.renderOrder = inDeep ? 10 : 8;
    // from the dry floor of the Deep the surface is never in sight (the ceiling, the roots and the water walls stand between)
    if (LOOK_NEW) this.sea.visible = !inDeep || camUnder;
    if (this.shafts) {
      this.shafts.visible = (inDeep || camUnder) && U.uNight.value < 0.85;
      (this.shafts.material as THREE.ShaderMaterial).uniforms.uDeep.value = inDeep ? 1 : 0;
    }
  }

  /** Open or close the Throne column. radius 0 hides it. */
  setThrone(radius: number, flooded: boolean): void {
    SEA_U.uThrone.value.z = flooded ? 0 : radius;
    this.throneWall.visible = radius > 0.5;
    this.throneWall.scale.set(Math.max(radius, 0.01), 1, Math.max(radius, 0.01));
    (this.throneWall.material as THREE.ShaderMaterial).uniforms.uFlood.value = flooded ? 1 : 0;
  }
}
