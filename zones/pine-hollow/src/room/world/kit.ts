// Construction kit: sites (lodge, mills, camps, towers, bridges) are written as a few dozen calls
// against a Kit, which merges everything into one mesh per material and registers colliders.
import * as THREE from 'three';
import { pbr, patchMaterial, shared, texPair, thinFadeMaterials } from '../../cuts/gfx.ts';
import { Layer } from '../../cuts/solids.ts';
import type { Physics } from '../../cuts/types.ts';
import { addHinge } from './hinges.ts';
import { LENS_PROPS } from '../game/lensprops.ts';
import { groundHeight } from './layout.ts';

/** A roof of split shakes: courses that follow the pitch whichever way the roof faces, each shake its own grey,
 *  dark gaps between them, the butt of each course throwing a line of shade, moss where water sits. Drawn in
 *  the material from the world position, so every roof has it and no roof needs new geometry. */
function shakes(): THREE.MeshStandardMaterial {
  const p = texPair('roof_slate');
  const m = new THREE.MeshStandardMaterial({ map: p.map, normalMap: p.nra, roughness: 1, metalness: 0, color: 0xd0c6b6 });
  return patchMaterial(m, {
    nra: true, canopy: true, key: 'shakes',
    fragmentPars: /* glsl */ `
      float shH( vec2 p ) { p = fract( p * vec2( 0.1031, 0.1030 ) ); p += dot( p, p.yx + 33.33 ); return fract( ( p.x + p.y ) * p.y ); }
      float shN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
        return mix( mix( shH( i ), shH( i + vec2( 1, 0 ) ), f.x ), mix( shH( i + vec2( 0, 1 ) ), shH( i + vec2( 1, 1 ) ), f.x ), f.y ); }`,
    fragmentNormal: /* glsl */ `
      {
        vec3 shW = inverseTransformDirection( normal, viewMatrix );
        float shP = length( shW.xz );
        if ( shW.y > 0.15 && shP > 0.18 ) {
          vec2 shD = shW.xz / shP;
          float along = dot( vPhWorld.xz, vec2( - shD.y, shD.x ) );
          float row = vPhWorld.y / ( 0.26 * shP );
          float ri = floor( row ), rf = fract( row );                     // rf 0 at a course's butt (its low edge), 1 under the next
          float col = along / 0.19 + shH( vec2( ri, 3.7 ) ) * 9.0;
          float ci = floor( col ), cf = fract( col );
          float id = shH( vec2( ci, ri ) );
          float wide = 0.035 + 0.05 * shH( vec2( ri, ci + 9.1 ) );
          float gap = 1.0 - smoothstep( 0.0, wide, min( cf, 1.0 - cf ) );
          float lip = smoothstep( 0.82, 1.0, rf );                         // shade thrown by the course above
          float butt = 1.0 - smoothstep( 0.0, 0.07 + 0.06 * id, rf );      // the pale worn end grain
          float moss = smoothstep( 0.6, 0.82, shN( vPhWorld.xz * 0.55 + 4.0 ) * 0.6 + shN( vPhWorld.xz * 2.3 ) * 0.4 + 0.22 * lip + 0.1 * gap );
          vec3 wood = diffuseColor.rgb * mix( vec3( 0.5, 0.47, 0.44 ), vec3( 1.3, 1.22, 1.08 ), id * id ) * ( 1.0 - 0.8 * gap ) * ( 1.0 - 0.7 * lip ) * ( 1.0 + 0.3 * butt );
          vec3 green = vec3( 0.07, 0.09, 0.035 ) * ( 0.6 + 0.8 * shN( vPhWorld.xz * 7.0 ) );
          diffuseColor.rgb = mix( wood, green, moss * 0.8 );
          roughnessFactor = mix( roughnessFactor, 1.0, moss );
          // each shake lies a little off the plane; the lip turns down
          vec3 tU = normalize( mat3( viewMatrix ) * vec3( 0.0, 1.0, 0.0 ) );
          vec3 tA = normalize( mat3( viewMatrix ) * vec3( - shD.y, 0.0, shD.x ) );
          normal = normalize( normal + tA * ( id - 0.5 ) * 0.22 * ( 1.0 - moss ) + tU * ( lip * 0.5 - butt * 0.2 ) );
        }
      }`,
  });
}

export type MatId = 'logs' | 'bark' | 'root' | 'planks' | 'old' | 'dark' | 'stone' | 'blocks' | 'floor' | 'roof' | 'rust' | 'plate' | 'bronze' | 'pale' | 'mosswood' | 'canvas' | 'hide' | 'rope' | 'window' | 'glow' | 'ember' | 'coals' | 'molten' | 'moon' | 'black' | 'rock' | 'char' | 'silver' | 'spar' | 'silk' | 'sail' | 'moonpool' | 'glass' | 'steel' | 'sign' | 'dyeR' | 'dyeT' | 'dyeY' | 'wash';
interface MatSpec { make: () => THREE.Material; uv: number; tag: string; shadow?: boolean }
const basic = (color: number, rough = 1, metal = 0, key = ''): THREE.Material => patchMaterial(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }), { canopy: true, key: 'kit' + key + color });
const emissive = (r: number, g: number, b: number): THREE.Material => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), fog: true });
/** A lantern's pool of light on the wall behind it. The pool of real lights is five, and a hall has twenty
 *  lanterns: this is a 6 m quad a hand off the wall that multiplies the wall by 1 + the light a lantern 0.6 m
 *  out would throw on it (inverse square, with the cosine), so the stone keeps its joints and colour. */
function washMaterial(): THREE.Material {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor,
    vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: 'varying vec2 vU; void main() { vec2 q = ( vU - 0.5 ) * 6.0; float r2 = dot( q, q ); float f = 0.512 / pow( 0.64 + r2, 1.5 ) * ( 1.0 - smoothstep( 1.5, 3.0, sqrt( r2 ) ) ); gl_FragColor = vec4( vec3( 1.0, 0.6, 0.27 ) * f * 5.0, 1.0 ); }',
  });
}
/** Dressed stone. The photos are tan to orange, and a tint cannot take that out (it only darkens): most of
 *  the colour is removed here, so stone is grey and takes the colour of whatever lights it. */
function greyStone(name: string, color: number, keep = 0.28): THREE.Material {
  const p = texPair(name);
  const m = new THREE.MeshStandardMaterial({ map: p.map, normalMap: p.nra, roughness: 1, metalness: 0, color });
  return patchMaterial(m, { nra: true, canopy: true, key: name + ':grey', fragmentColor: `{ float g = dot( diffuseColor.rgb, vec3( 0.3333 ) ); diffuseColor.rgb = mix( vec3( g ) * vec3( 1.0, 0.985, 0.94 ), diffuseColor.rgb, ${keep.toFixed(2)} ); }` });
}
/** Rope: three laid strands, drawn as a small tiling texture (a rope's u runs round it, its v is metres along it). */
function ropeMaterial(): THREE.Material {
  // (a data texture, not a canvas: the kit is also built headless, by the tests)
  const d = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const s = (((x + y) / 64) * 3) % 1, lay = Math.sin(s * Math.PI), fibre = 0.9 + 0.1 * Math.sin((x - y) * 1.9), v = (0.6 + 0.4 * Math.pow(lay, 0.7)) * fibre, i = (y * 64 + x) * 4;
    d[i] = 205 * v; d[i + 1] = 180 * v; d[i + 2] = 138 * v; d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, 64, 64, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 14);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return patchMaterial(new THREE.MeshStandardMaterial({ color: 0x80705c, map: t, roughness: 1, metalness: 0 }), { canopy: true, key: 'kitrope', nearFade: 3.15, rigging: true });
}
/** Cloth for tents, awnings and hung hides: a plain weave with the damp, dirt and sun of a season outdoors.
 *  One tile is a metre. `weave` is how strongly the threads show (canvas shows them, a scraped hide barely). */
function clothMaterial(color: number, weave: number, key: string): THREE.Material {
  const N = 512, d = new Uint8Array(N * N * 4), T = Math.PI * 2;
  // stains: value noise on a lattice that wraps, two octaves
  const hsh = (ix: number, iy: number, P: number): number => { const n = Math.sin((((ix % P) + P) % P) * 127.1 + (((iy % P) + P) % P) * 311.7 + P * 17.3) * 43758.5453; return n - Math.floor(n); };
  const vn = (u: number, v: number, P: number): number => { const x = u * P, y = v * P, ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    return (hsh(ix, iy, P) * (1 - sx) + hsh(ix + 1, iy, P) * sx) * (1 - sy) + (hsh(ix, iy + 1, P) * (1 - sx) + hsh(ix + 1, iy + 1, P) * sx) * sy; };
  const blot = (u: number, v: number): number => vn(u, v, 3) * 0.6 + vn(u, v, 7) * 0.4;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N;
    const warp = Math.sin(u * T * 96), weft = Math.sin(v * T * 96), over = (Math.floor(u * 192) + Math.floor(v * 192)) % 2 ? warp : weft;
    const thread = 1 - weave * (0.5 - 0.5 * over) * 0.3;
    const stain = blot(u, v), streak = vn(u, v * 0.12, 23);   // runs down the cloth
    const k = thread * (0.8 + 0.22 * stain) * (0.93 + 0.09 * streak), i = (y * N + x) * 4;
    d[i] = 255 * Math.min(1, k * (1.0 + 0.04 * stain)); d[i + 1] = 255 * Math.min(1, k * 0.985); d[i + 2] = 255 * Math.min(1, k * (0.93 - 0.05 * stain)); d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  const m = new THREE.MeshStandardMaterial({ color, map: t, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  return patchMaterial(m, { canopy: true, key: 'kitcloth' + key });
}
/** The moonwell's water: dark and deep, lit from below by slow nets of light, the sky on it at a low angle.
 *  (It was one flat cyan.) */
function moonWater(): THREE.Material {
  const m = new THREE.MeshStandardMaterial({ color: 0x06151b, roughness: 0.08, metalness: 0 });
  return patchMaterial(m, { key: 'kitmoonwater2', fragmentEnd: /* glsl */ `
    { vec3 q = vPhWorld; vec3 V = normalize( cameraPosition - q );
      float a = sin( q.x * 2.6 + uTime * 0.5 + sin( q.z * 1.9 - uTime * 0.31 ) * 1.6 ), b = sin( q.z * 3.1 - uTime * 0.43 + sin( q.x * 2.3 + uTime * 0.27 ) * 1.6 );
      float net = pow( 1.0 - abs( a * b ), 6.0 ), swell = 0.5 + 0.5 * sin( q.x * 0.9 + q.z * 0.7 + uTime * 0.6 );
      float fr = pow( 1.0 - clamp( V.y, 0.0, 1.0 ), 3.0 );
      vec3 deep = vec3( 0.006, 0.05, 0.075 ), lit = vec3( 0.07, 0.5, 0.6 );
      outgoingLight = outgoingLight * 0.3 + deep + lit * ( 0.04 + 0.1 * swell + 0.7 * net ) * ( 1.0 - 0.5 * fr ) + vec3( 0.5, 0.66, 0.78 ) * fr * 0.16; }` });
}
/** Thin dyed cloth lets a little light through: its unlit side is never black. */
function lit(m: THREE.Material, hex: number): THREE.Material { (m as THREE.MeshStandardMaterial).emissive = new THREE.Color(hex).multiplyScalar(0.16); return m; }
/** Painted signboards. Every board's words are a row of one sheet, drawn as the boards are built (in a browser;
 *  headless, for the tests, the boards are plain wood). */
const SIGN_ROWS = 10, SIGN_W = 512, SIGN_H = 1024;
const SIGNS: { rows: string[]; canvas: HTMLCanvasElement | null; tex: THREE.CanvasTexture | null } = { rows: [], canvas: null, tex: null };
function signRow(text: string): number {
  let row = SIGNS.rows.indexOf(text);
  if (row >= 0) return row;
  if (SIGNS.rows.length >= SIGN_ROWS) return 0;
  row = SIGNS.rows.push(text) - 1;
  // (the tests build the world with a stand-in document that has no canvas to draw on)
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return row;
  let g: CanvasRenderingContext2D | null = null;
  try { const c = (SIGNS.canvas ??= (() => { const e = document.createElement('canvas'); e.width = SIGN_W; e.height = SIGN_H; return e; })()); g = c.getContext('2d'); } catch { g = null; }
  if (!g) { SIGNS.canvas = null; return row; }
  const h = SIGN_H / SIGN_ROWS, y0 = row * h;
  // a weathered board: grain along it, darker at the ends, then the name in dark paint with a worn edge
  g.fillStyle = '#cfb48a'; g.fillRect(0, y0, SIGN_W, h);
  let sd = 17 + row * 31; const rr = (): number => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  for (let i = 0; i < 70; i++) { const yy = y0 + rr() * h, a = 0.05 + rr() * 0.13; g.strokeStyle = rr() > 0.5 ? `rgba(60,40,22,${a})` : `rgba(210,180,140,${a * 0.7})`; g.lineWidth = 0.6 + rr() * 1.6; g.beginPath(); g.moveTo(0, yy); g.bezierCurveTo(SIGN_W * 0.3, yy + (rr() - 0.5) * 6, SIGN_W * 0.7, yy + (rr() - 0.5) * 6, SIGN_W, yy + (rr() - 0.5) * 4); g.stroke(); }
  const ends = g.createLinearGradient(0, 0, SIGN_W, 0); ends.addColorStop(0, 'rgba(40,26,14,0.45)'); ends.addColorStop(0.12, 'rgba(40,26,14,0)'); ends.addColorStop(0.88, 'rgba(40,26,14,0)'); ends.addColorStop(1, 'rgba(40,26,14,0.45)');
  g.fillStyle = ends; g.fillRect(0, y0, SIGN_W, h);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let px = 50; g.font = `700 ${px}px Georgia, 'Times New Roman', serif`;
  const label = text.toUpperCase(); while (g.measureText(label).width > SIGN_W * 0.8 && px > 22) { px -= 2; g.font = `700 ${px}px Georgia, 'Times New Roman', serif`; }
  g.fillStyle = 'rgba(225,200,160,0.35)'; g.fillText(label, SIGN_W / 2 + 1.5, y0 + h / 2 + 3.5);
  g.fillStyle = '#1c1108'; g.fillText(label, SIGN_W / 2, y0 + h / 2 + 2);
  if (SIGNS.tex) SIGNS.tex.needsUpdate = true;
  return row;
}
function signMaterial(): THREE.Material {
  if (typeof document === 'undefined' || !SIGNS.canvas) return basic(0x8a6a48, 0.85, 0, 'sg');
  const t = (SIGNS.tex = new THREE.CanvasTexture(SIGNS.canvas)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return patchMaterial(new THREE.MeshStandardMaterial({ map: t, color: 0xd8d0c4, roughness: 0.85, metalness: 0 }), { canopy: true, key: 'kitsign' });
}
/** Molten metal: a bright melt drifting under a broken, darker crust (in world space, so runs join). */
export function molten(front = { value: 1e4 }): THREE.Material {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.24, 0.02), fog: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime;
    sh.uniforms.uFront = front;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMoW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMoW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vMoW; uniform float uTime, uFront;
      float moH( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
      float moN( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( moH( i ), moH( i + vec2( 1.0, 0.0 ) ), f.x ), mix( moH( i + vec2( 0.0, 1.0 ) ), moH( i + vec2( 1.0, 1.0 ) ), f.x ), f.y ); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      {
        vec2 q = vMoW.xz * 1.9 + vMoW.y * 1.3;
        // Distance through the Great Forge channels from the mouth to either basin.
        float d = uFront - (62.5 - vMoW.z + abs(vMoW.x + 30.)) + .24 * moN(q);
        float fire = smoothstep(-.5, .35, d), t = uTime * step(-.5,d);
        float a = moN( q * 0.8 + vec2( t * 0.05, t * 0.03 ) ), b = moN( q * 2.9 - vec2( t * 0.04, t * 0.09 ) ), c = moN( q * 7.0 + vec2( t * 0.11, - t * 0.06 ) );
        float h = a * 0.55 + b * 0.3 + c * 0.15;
        // plates of crust that drift on the melt, split by cracks the heat shows through
        float crack = 1.0 - smoothstep( 0.0, 0.06, abs( moN( q * 3.3 + vec2( - t * 0.03, t * 0.02 ) ) - 0.5 ) );
        float crust = smoothstep( 0.5, 0.62, h ) * ( 1.0 - crack * 0.9 );
        vec3 melt = mix( vec3( 1.0, 0.2, 0.02 ), vec3( 1.0, 0.7, 0.2 ), ( 1.0 - smoothstep( 0.2, 0.55, h ) ) ) * ( 1.5 + 1.4 * ( 1.0 - smoothstep( 0.16, 0.46, h ) ) ) * ( 0.93 + 0.07 * sin( t * 1.7 + q.x * 2.0 ) );
        diffuseColor.rgb = mix( melt, vec3( 0.075, 0.03, 0.018 ) + vec3( 0.45, 0.07, 0.0 ) * c * 0.3, crust );
        vec3 slag = vec3(.043,.028,.019) + vec3(.65,.33,.012) * (.09 + .27 * crack) * (.2 + h);
        diffuseColor.rgb = mix(slag, diffuseColor.rgb, fire) + vec3(1.8, .88, .23) * max(0., 1. - 3. * abs(d));
      }`);
  };
  m.customProgramCacheKey = () => 'kit-molten3';
  return m;
}
/** Silverbough's wood: the pale plank texture bleached to weathered silver-grey once it has loaded. */
function silverWood(spar = false): THREE.Material {
  const m = pbr('wood_pale', { color: 0xaaa090, roughness: 0.74 });   // (0xe8e3d8, then 0xbcb5a6, burned out to cream in the canopy's sun)
  if (spar) patchMaterial(m, { canopy: true, occ: true, nra: true, key: 'spar', nearFade: 7.3, rigging: true });
  const img = new Image();
  img.onload = (): void => {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height); const p = d.data;
    for (let i = 0; i < p.length; i += 4) { const l = p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11; const v = Math.max(0, Math.min(255, 38 + (l - 96) * 1.28)); p[i] = Math.min(255, v * 0.8 + p[i] * 0.28); p[i + 1] = Math.min(255, v * 0.82 + p[i + 1] * 0.24); p[i + 2] = Math.min(255, v * 0.86 + p[i + 2] * 0.16); }
    g.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = m.map?.anisotropy ?? 1; m.map = t;
  };
  img.src = './assets/tex/wood_pale_a.jpg';
  return m;
}
// Beam seams on the convex side of a leaf, golden stitching visible
// from the street. UVs run across the petal and from socket to tip.
// Only the loose outer panels can lift. Centre rib and tip are pinned.
function leafSilk(): THREE.Material {
  return patchMaterial(new THREE.MeshStandardMaterial({
    color: 0xc7c7a0, roughness: .73, side: THREE.DoubleSide,
  }), {
    canopy: true, key: 'leafSilk',
    vertexPars: 'varying vec2 vLeaf;',
    vertexMain: `
      vLeaf = uv;
      float freeEdge = abs(uv.x * 2. - 1.) * sin(3.14159265 * uv.y);
      float phase = dot(position.xz, uWind.xy)*1.6 - uTime*2.3;
      transformed.y += freeEdge * (.028 + .06*uWind.z + .035*uWind.w)
                     * (sin(phase) + .23*sin(2.8*phase + position.z));`,
    fragmentPars: 'varying vec2 vLeaf;',
    fragmentColor: `
      float leaf = abs(vLeaf.x * 2. - 1.);
      float seam = abs(leaf - .88);
      float pix = clamp(fwidth(leaf),.001,.13);
      float piping = 1. - smoothstep(.018,.023+pix,seam);
      float border = smoothstep(.92,.95+pix,leaf);
      float branch = abs(fract(vLeaf.y*6. - leaf*.57) - .5);
      float vein = 1. - smoothstep(.022,.045 + min(.18,fwidth(branch)),branch);
      float stitch = .5+.5*cos(6.28318*vLeaf.y*32.);
      stitch = mix(stitch,.5,smoothstep(.006,.025,fwidth(vLeaf.y)));
      diffuseColor.rgb *= mix(vec3(.44,.71,.69),vec3(1.12,1.05,.86),smoothstep(.18,.92,vLeaf.y));
      diffuseColor.rgb *= 1. - .13*vein - .08*cos(leaf*11.);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.039,.105,.085),border);
      diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.72,.39,.116),piping*(.64+.36*stitch));`,
    fragmentEnd: `
      float sun = abs(dot(normal,mat3(viewMatrix)*phSunDir));
      outgoingLight += diffuseColor.rgb * (.07 + sun*.21) * (1. - .6*uWet);`,
  });
}
const SPECS: Record<MatId, MatSpec> = {
  logs: { make: () => pbr('wood_rough', { color: 0xb49478 }), uv: 1.4, tag: 'wood' },
  bark: { make: () => pbr('bark_old', { color: 0x7c7e7a }), uv: 1.6, tag: 'wood' },   // (greyer: at 0xd0a888 a log bench in sun was orange beside the trees it was cut from)
  root: { make: () => pbr('bark_old', { color: 0x6c6258 }), uv: 1.9, tag: 'wood' },   // a root underground: the bark's relief, brown, none of its moss green
  planks: { make: () => pbr('wood_planks', { color: 0xd8c8b0 }), uv: 2.2, tag: 'wood' },
  old: { make: () => pbr('wood_old', { color: 0xbfb4a4 }), uv: 2.2, tag: 'wood' },
  dark: { make: () => pbr('wood_old', { color: 0x5a4a3c }), uv: 2.2, tag: 'wood' },
  mosswood: { make: () => pbr('wood_moss'), uv: 2.4, tag: 'wood' },
  pale: { make: () => pbr('wood_pale', { color: 0xe6e2d2, roughness: 0.7 }), uv: 2.4, tag: 'wood' },
  stone: { make: () => greyStone('stone_wall', 0xc4c4c4), uv: 2.6, tag: 'stone' },   // (cooled: the texture alone is brick orange in warm light)
  rock: { make: () => pbr('rock_mossy'), uv: 3.4, tag: 'stone' },
  char: { make: () => pbr('wood_old', { color: 0x6a6058 }), uv: 2.2, tag: 'wood' },   // (at 0x2c2622 burned timber drew as flat black with no grain)
  blocks: { make: () => greyStone('stone_blocks', 0x6e6a66), uv: 3.2, tag: 'stone' },   // (the texture is tan: cooled to grey stone; at 0x989898 a pier by a brazier was cream with white joints)
  floor: { make: () => greyStone('stone_floor', 0x8c8c8c), uv: 3.0, tag: 'stone' },
  roof: { make: shakes, uv: 2.4, tag: 'stone' },
  rust: { make: () => pbr('metal_rust', { metalness: 0.6, color: 0x80604c }), uv: 2.0, tag: 'metal' },   // (the texture is pale ochre: lit, it read as cream wood)
  plate: { make: () => pbr('metal_plate', { metalness: 0.9, color: 0x9a9a9a }), uv: 2.0, tag: 'metal' },
  bronze: { make: () => pbr('metal_plate', { metalness: 1, color: 0xb9853e, roughness: 0.75 }), uv: 2.0, tag: 'metal' },
  canvas: { make: () => clothMaterial(0xc4b494, 1, 'cv'), uv: 1, tag: 'leaf' },
  hide: { make: () => clothMaterial(0x86644a, 0.3, 'hd'), uv: 1, tag: 'leaf' },
  // dyed cloth: madder red, a deep teal, ochre (awnings, pennants, bolts on a stall)
  wash: { make: washMaterial, uv: 6, tag: 'wood', shadow: false },
  dyeR: { make: () => lit(clothMaterial(0x8e3122, 0.7, 'dr'), 0x8e3122), uv: 1, tag: 'leaf' },
  dyeT: { make: () => lit(clothMaterial(0x2a5f66, 0.7, 'dt'), 0x2a5f66), uv: 1, tag: 'leaf' },
  dyeY: { make: () => lit(clothMaterial(0xb0842c, 0.7, 'dy'), 0xb0842c), uv: 1, tag: 'leaf' },
  rope: { make: ropeMaterial, uv: 1, tag: 'wood' },
  black: { make: () => basic(0x050505, 1, 0, 'bk'), uv: 1, tag: 'wood', shadow: false },
  // worked steel that takes the daylight (the photo plate is near black without a sky to mirror)
  steel: { make: () => basic(0xa3a9ae, 0.38, 0.3, 'st'), uv: 1, tag: 'metal' },
  sign: { make: signMaterial, uv: 1, tag: 'wood' },
  window: { make: () => emissive(3.4, 1.9, 0.7), uv: 1, tag: 'wood', shadow: false },
  glow: { make: () => emissive(2.3, 0.9, 0.2), uv: 1, tag: 'wood', shadow: false },
  ember: { make: () => emissive(6.0, 1.6, 0.3), uv: 1, tag: 'stone', shadow: false },
  coals: { make: () => emissive(1.3, 0.22, 0.02), uv: 1, tag: 'stone', shadow: false },
  molten: { make: molten, uv: 1, tag: 'stone', shadow: false },
  moon: { make: () => emissive(0.85, 2.1, 2.5), uv: 1, tag: 'wood', shadow: false },
  // Silverbough: pale silver-grey elven wood, leaf-silk awnings, the moonwell's water
  spar: { make: () => silverWood(true), uv: 1.3, tag: 'wood' },
  sail: { make: leafSilk, uv: 1, tag: 'leaf' },
  silver: { make: () => silverWood(), uv: 3.4, tag: 'wood' },
  silk: { make: () => { return patchMaterial(new THREE.MeshStandardMaterial({ color: 0x98ad93, roughness: .85, side: THREE.DoubleSide }), { canopy: true, key: 'banner', nearFade: 7.3, rigging: true }); }, uv: 1, tag: 'leaf' },
  moonpool: { make: moonWater, uv: 1, tag: 'stone' },
  // window glass. From outside it is a lit room behind a pane: a warm glow that hides most of the room (the
  // lodge's windows are its welcome from across the yard). From inside it is the day outside: a pale bright
  // pane you half see the trees through (it was clear glass onto a dim forest, so every window read as a dark hole).
  glass: { make: () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xd8c8a0, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
    m.emissive.setRGB(2.5, 1.12, 0.3); m.emissiveIntensity = 1;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uIndoors = shared.uIndoors;
      // a lit room is not one flat yellow: the lamp is somewhere in it, old glass is uneven, and the pane is
      // dimmer where it is dirty. Mottle the glow in world space (two scales of value noise).
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlassW;').replace('#include <project_vertex>', '#include <project_vertex>\nvGlassW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
uniform float uIndoors; varying vec3 vGlassW;
float glH( vec3 p ) { return fract( sin( dot( p, vec3( 127.1, 311.7, 74.7 ) ) ) * 43758.5453 ); }
float glN( vec3 p ) { vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( glH( i ), glH( i + vec3( 1, 0, 0 ) ), f.x ), mix( glH( i + vec3( 0, 1, 0 ) ), glH( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( glH( i + vec3( 0, 0, 1 ) ), glH( i + vec3( 1, 0, 1 ) ), f.x ), mix( glH( i + vec3( 0, 1, 1 ) ), glH( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }`)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a = mix( 0.62, 0.5, uIndoors );')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = mix( totalEmissiveRadiance * ( 0.42 + 1.0 * glN( vGlassW * 2.3 ) ), vec3( 0.5, 0.62, 0.7 ) * ( 0.7 + 0.6 * glN( vGlassW * 1.7 ) ), uIndoors ) * ( 0.8 + 0.4 * glN( vGlassW * 13.0 ) );');
    };
    m.customProgramCacheKey = () => 'ph:glass3';
    return m;
  }, uv: 1, tag: 'wood', shadow: false },
};
/** lane R4-A: drawn pieces the lens need not keep off: window glass and the wash (flat on a wall). */
const NO_LENS = new Set<MatId>(['glass', 'wash', 'window']);
const MATS = new Map<MatId, THREE.Material>();
export function kitMaterial(id: MatId): THREE.Material { let m = MATS.get(id); if (!m) { m = SPECS[id].make(); MATS.set(id, m); } return m; }

interface Acc { pos: number[]; nor: number[]; uv: number[]; idx: number[] }
export interface Lamp { x: number; y: number; z: number; color: number; intensity: number; dist: number; flicker: number; /** stands inside a room (src/world/rooms.ts): lit first when the hunter is indoors, last when outside */ room?: boolean; /** a glow with no lantern or flame at its centre: it wears no halo */ bare?: boolean; /** lights the bake only (daylight through a window): it never takes one of the live point lights */ only?: boolean }
export interface Fire { x: number; y: number; z: number; size: number }
export interface BoxOpts { yaw?: number; pitch?: number; roll?: number; solid?: boolean; walk?: boolean }
const _ident4 = new THREE.Matrix4();
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
/** Build something new without moving the kit's dice: every piece built after it keeps the texture offsets and lumps it had. */
export function kitHold(f: () => void): void { const s = seed; try { f(); } finally { seed = s; } }
/** Throw away n draws of the kit's dice: what a removed piece used to draw. */
export function kitBurn(n: number): void { for (let i = 0; i < n; i++) rnd(); }

/** Collider handles of authored walk surfaces (decks, bridges, invisible floors): creatures may stand on these, never on roofs, rocks or props. */
export const DECKS = new Set<number>();

/** Standing spots named by the sites, applied to the director at boot. */
export const ANCHORS: Record<string, { x: number; y: number; z: number; ground: boolean }> = {};
/** Read-only record of every roof and tent built, in world space, for the maps (src/ui/mapview.ts):
 *  centre, yaw (three.js, about +y), half extents across (hw) and along the ridge (hd). */
export interface Footprint { kind: 'roof' | 'tent' | 'lean'; x: number; y: number; z: number; yaw: number; hw: number; hd: number; /** a lean-to's roll (which way it falls) */ tilt?: number }
export const FOOTPRINTS: Footprint[] = [];

export class Kit {
  readonly lamps: Lamp[] = [];
  readonly fires: Fire[] = [];
  readonly smokes: Fire[] = [];
  private readonly hinges: { id: string; hx: number; y: number; hz: number; yaw: number; w: number; h: number; ward: boolean; wall: number; cx: number; cz: number }[] = [];
  private readonly acc = new Map<MatId, Acc>();
  private readonly boxes: { m: THREE.Matrix4; hx: number; hy: number; hz: number; tag: string; deck?: boolean; roof?: boolean }[] = [];
  private readonly cyls: { x: number; y: number; z: number; hh: number; r: number; tag: string; mat?: MatId }[] = [];
  private readonly hulls: { pts: Float32Array; tag: string }[] = [];
  /** lane R4-A: the pieces drawn with no collider (a lantern, a lamp's arm, a beam, a sign, a rail):
   *  the third-person lens keeps off them (src/game/lensprops.ts). Off while a log wall lays its logs
   *  (the wall's own collider covers them). */
  private readonly lensBoxes: { m: THREE.Matrix4; hx: number; hy: number; hz: number }[] = [];
  private noLens = false;
  private readonly base = new THREE.Matrix4();
  private readonly baseQ = new THREE.Quaternion();

  /** Everything is authored in site-local space: origin at (x, y, z), +Z forward rotated by yaw. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number = 0;
  constructor(x: number, y: number, z: number, yaw = 0) { this.x = x; this.y = y; this.z = z; this.yaw = yaw;
    this.baseQ.setFromAxisAngle(_up, yaw);
    this.base.compose(new THREE.Vector3(x, y, z), this.baseQ, new THREE.Vector3(1, 1, 1));
  }
  /** site-local point to world */
  world(lx: number, ly: number, lz: number, out = new THREE.Vector3()): THREE.Vector3 { return out.set(lx, ly, lz).applyMatrix4(this.base); }
  /** The terrain's height under a site-local point, in the site frame. */
  ground(lx: number, lz: number): number { const w = this.world(lx, 0, lz); return groundHeight(w.x, w.z) - this.y; }
  /** Where a thing of radius r standing at (lx, lz) seats on the terrain: the lowest ground under it,
   *  so no edge of it hangs in the air (the uphill edge sinks by the slope across it). Site frame. */
  seat(lx: number, lz: number, r: number): number {
    let lo = this.ground(lx, lz);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; lo = Math.min(lo, this.ground(lx + Math.sin(a) * r, lz + Math.cos(a) * r)); }
    return lo;
  }
  /** Name a standing spot for the director (npc:<id>, board:hunt, target instance ids). ly undefined = on the terrain. */
  anchor(id: string, lx: number, lz: number, ly?: number): this { const w = this.world(lx, ly ?? 0, lz); ANCHORS[id] = { x: w.x, y: w.y, z: w.z, ground: ly === undefined }; return this; }

  private a(mat: MatId): Acc { let a = this.acc.get(mat); if (!a) { a = { pos: [], nor: [], uv: [], idx: [] }; this.acc.set(mat, a); } return a; }
  private push(mat: MatId, g: THREE.BufferGeometry, local: THREE.Matrix4): void {
    const a = this.a(mat); const base = a.pos.length / 3;
    _m.multiplyMatrices(this.base, local); _nm.getNormalMatrix(_m);
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), u = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      _p.fromBufferAttribute(p, i).applyMatrix4(_m); a.pos.push(_p.x, _p.y, _p.z);
      _n.fromBufferAttribute(n, i).applyMatrix3(_nm).normalize(); a.nor.push(_n.x, _n.y, _n.z);
      a.uv.push(u.getX(i), u.getY(i));
    }
    const ix = g.getIndex()!; for (let i = 0; i < ix.count; i++) a.idx.push(base + ix.getX(i));
    g.dispose();
  }

  /** Axis box centred at (x, y, z) with full sizes. Solid by default. */
  box(mat: MatId, x: number, y: number, z: number, sx: number, sy: number, sz: number, o: BoxOpts = {}): this {
    const g = new THREE.BoxGeometry(sx, sy, sz); const uv = g.getAttribute('uv') as THREE.BufferAttribute; const k = 1 / SPECS[mat].uv;
    const ou = rnd(), ov = rnd(); const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) { const j = f * 4 + i; uv.setXY(j, uv.getX(j) * dims[f][0] * k + ou, uv.getY(j) * dims[f][1] * k + ov); }
    const local = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(o.pitch ?? 0, o.yaw ?? 0, o.roll ?? 0, 'YXZ')), _s.set(1, 1, 1));
    this.push(mat, g, local);
    if (mat === 'roof' && sx * sz > 4) { const c = this.world(x, y, z); FOOTPRINTS.push({ kind: 'lean', x: c.x, y: c.y, z: c.z, yaw: this.yaw + (o.yaw ?? 0), hw: sx / 2, hd: sz / 2, tilt: o.roll ?? 0 }); }
    if (o.solid !== false && SPECS[mat].shadow !== false) this.boxes.push({ m: new THREE.Matrix4().multiplyMatrices(this.base, local), hx: sx / 2, hy: sy / 2, hz: sz / 2, tag: SPECS[mat].tag, deck: !!o.walk, roof: mat === 'roof' });
    else if (!this.noLens && !NO_LENS.has(mat)) this.lensBoxes.push({ m: new THREE.Matrix4().multiplyMatrices(this.base, local), hx: sx / 2, hy: sy / 2, hz: sz / 2 });
    return this;
  }
  /** Box-section beam from a to b (local points). */
  beam(mat: MatId, ax: number, ay: number, az: number, bx: number, by: number, bz: number, w: number, h = w, o: { solid?: boolean; roll?: number } = {}): this {
    _a.set(ax, ay, az); _b.set(bx, by, bz); const len = _a.distanceTo(_b); const dx = bx - ax, dy = by - ay, dz = bz - az;
    const yaw = Math.atan2(dx, dz), pitch = -Math.atan2(dy, Math.hypot(dx, dz));
    return this.box(mat, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, w, h, len, { yaw, pitch, roll: o.roll, solid: o.solid ?? false });
  }
  /** Round log / pole / pipe from a to b. */
  log(mat: MatId, ax: number, ay: number, az: number, bx: number, by: number, bz: number, r: number, o: { r2?: number; seg?: number; solid?: boolean } = {}): this {
    _a.set(ax, ay, az); _b.set(bx, by, bz); const len = _a.distanceTo(_b);
    const g = new THREE.CylinderGeometry(o.r2 ?? r, r, len, o.seg ?? 8, 1, false);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute; const k = 1 / SPECS[mat].uv; const ou = rnd();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(r * 6.283 * k)) + ou, uv.getY(i) * len * k);
    _q.setFromUnitVectors(_up, _b.clone().sub(_a).normalize());
    const local = new THREE.Matrix4().compose(_p.addVectors(_a, _b).multiplyScalar(0.5), _q, _s.set(1, 1, 1));
    this.push(mat, g, local);
    if (!o.solid && !this.noLens && !NO_LENS.has(mat)) this.lensBoxes.push({ m: new THREE.Matrix4().multiplyMatrices(this.base, local), hx: Math.max(r, o.r2 ?? r), hy: len / 2, hz: Math.max(r, o.r2 ?? r) });
    if (o.solid) { const vertical = Math.abs(by - ay) > len * 0.9; if (vertical) { const w = this.world((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); this.cyls.push({ x: w.x, y: w.y, z: w.z, hh: len / 2, r, mat, tag: SPECS[mat].tag }); } else this.boxes.push({ m: new THREE.Matrix4().multiplyMatrices(this.base, local), hx: r * 0.85, hy: len / 2, hz: r * 0.85, tag: SPECS[mat].tag }); }
    return this;
  }
  /**
   * A limb: one smooth tube through `pts` ([x, y, z, radius] each), eased by a spline, its girth wobbling by
   * `gnarl` (0..0.3) so no two rings are the same round. A root, a bough, a pipe that bends: a run of `log`s
   * shows a joint at every knuckle and reads as stacked drums.
   */
  limb(mat: MatId, pts: number[][], o: { seg?: number; steps?: number; gnarl?: number; cap?: boolean } = {}): this {
    const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(q[0], q[1], q[2])), false, 'centripetal');
    const steps = o.steps ?? (pts.length - 1) * 5, seg = o.seg ?? 9, gn = o.gnarl ?? 0, k = 1 / SPECS[mat].uv, ou = rnd(), ph = rnd() * 6;
    let rAvg = 0; for (const q of pts) rAvg += q[3]; rAvg /= pts.length;
    const uRep = Math.max(1, Math.round(rAvg * 6.283 * k)), n1 = seg + 1;
    const pos = new Float32Array((steps + 1) * n1 * 3), nor = new Float32Array((steps + 1) * n1 * 3), uv = new Float32Array((steps + 1) * n1 * 2), idx: number[] = [];
    const c = new THREE.Vector3(), tan = new THREE.Vector3(), bx = new THREE.Vector3(), bz = new THREE.Vector3(), prev = new THREE.Vector3(), n = new THREE.Vector3();
    let v = 0;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps; curve.getPoint(t, c); curve.getTangent(t, tan);
      const f = t * (pts.length - 1), i0 = Math.min(pts.length - 2, Math.floor(f)), r = pts[i0][3] + (pts[i0 + 1][3] - pts[i0][3]) * (f - i0);
      if (i === 0) { bx.set(0, 1, 0).addScaledVector(tan, -tan.y); if (bx.lengthSq() < 0.02) bx.set(1, 0, 0).addScaledVector(tan, -tan.x); }
      else { bx.addScaledVector(tan, -bx.dot(tan)); v += c.distanceTo(prev); }      // the frame is carried along, so the tube does not twist
      bx.normalize(); bz.crossVectors(tan, bx).normalize(); prev.copy(c);
      for (let j = 0; j <= seg; j++) {
        const ang = (j / seg) * 6.283185, jj = j % seg, w = 1 + gn * (Math.sin(jj * 2.4 + i * 0.9 + ph) * 0.55 + Math.sin(jj * 1.3 - i * 0.37 + ph * 1.7) * 0.45);
        n.copy(bx).multiplyScalar(Math.cos(ang)).addScaledVector(bz, Math.sin(ang));
        const o3 = (i * n1 + j) * 3; pos[o3] = c.x + n.x * r * w; pos[o3 + 1] = c.y + n.y * r * w; pos[o3 + 2] = c.z + n.z * r * w;
        nor[o3] = n.x; nor[o3 + 1] = n.y; nor[o3 + 2] = n.z;
        uv[(i * n1 + j) * 2] = (j / seg) * uRep + ou; uv[(i * n1 + j) * 2 + 1] = v * k;
      }
    }
    for (let i = 0; i < steps; i++) for (let j = 0; j < seg; j++) { const a0 = i * n1 + j, b0 = a0 + n1; idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.push(mat, g, _ident4);
    if (o.cap) { const e = pts[pts.length - 1], d = pts[pts.length - 2]; this.log(mat, e[0], e[1], e[2], e[0] + (e[0] - d[0]) * 0.02, e[1] + (e[1] - d[1]) * 0.02, e[2] + (e[2] - d[2]) * 0.02, e[3], { seg }); }
    return this;
  }
  /** Wall of stacked round logs from (ax, az) to (bx, bz), with optional openings [from, to, y0, y1] measured along the wall. */
  logWall(ax: number, az: number, bx: number, bz: number, y0: number, h: number, r = 0.16, openings: [number, number, number, number][] = [], mat: MatId = 'logs'): this {
    const len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len; const n = Math.round(h / (r * 1.82));
    for (let i = 0; i < n; i++) {
      const y = y0 + r + i * r * 1.82; const over = 0.28 + (i % 2) * 0.1;
      // split the course around openings
      let segs: [number, number][] = [[-over, len + over]];
      for (const [f, t, oy0, oy1] of openings) if (y + r > y0 + oy0 && y - r < y0 + oy1) { const next: [number, number][] = []; for (const [s, e] of segs) { if (t <= s || f >= e) next.push([s, e]); else { if (f > s) next.push([s, f]); if (t < e) next.push([t, e]); } } segs = next; }
      this.noLens = true;
      for (const [s, e] of segs) if (e - s > 0.15) this.log(mat, ax + ux * s, y, az + uz * s, ax + ux * e, y, az + uz * e, r * (0.94 + rnd() * 0.1), { seg: 7 });
      this.noLens = false;
    }
    // colliders: one box per solid span (full height), plus lintels above openings
    const yaw = Math.atan2(bx - ax, bz - az);
    const spans: [number, number, number, number][] = [];
    const cuts = [0, len, ...openings.flatMap((o) => [o[0], o[1]])].sort((p, q) => p - q);
    for (let i = 0; i + 1 < cuts.length; i++) { const s = cuts[i], e = cuts[i + 1]; if (e - s < 0.05) continue; const op = openings.find((o) => o[0] <= s + 0.01 && o[1] >= e - 0.01); if (!op) spans.push([s, e, 0, h]); else { if (op[2] > 0.3) spans.push([s, e, 0, op[2]]); if (op[3] < h - 0.1) spans.push([s, e, op[3], h]); } }
    for (const [s, e, ya, yb] of spans) { const mx = ax + ux * (s + e) / 2, mz = az + uz * (s + e) / 2; const local = new THREE.Matrix4().compose(_p.set(mx, y0 + (ya + yb) / 2, mz), _q.setFromAxisAngle(_up, yaw), _s.set(1, 1, 1)); this.boxes.push({ m: new THREE.Matrix4().multiplyMatrices(this.base, local), hx: r, hy: (yb - ya) / 2, hz: (e - s) / 2, tag: 'wood' }); }
    return this;
  }
  /** Arbitrary quad (counter-clockwise seen from the front), UVs in metres. */
  quad(mat: MatId, p: number[][], twoSided = false, panelUV?: number[][]): this {
    const a = this.a(mat); const k = 1 / SPECS[mat].uv;
    const pts = p.map((q) => this.world(q[0], q[1], q[2]));
    const e1 = pts[1].clone().sub(pts[0]), e2 = pts[3].clone().sub(pts[0]);
    // normal from the diagonals: a quad pinched to a point at one edge (a disc sector) still has one
    const n = pts[2].clone().sub(pts[0]).cross(pts[3].clone().sub(pts[1])).normalize();
    const w = Math.max(e1.length(), pts[2].distanceTo(pts[3])), h = e2.length(); const uvs = panelUV ?? [[0, 0], [w * k, 0], [w * k, h * k], [0, h * k]];
    const emit = (flip: boolean) => { const b = a.pos.length / 3; pts.forEach((q, i) => { a.pos.push(q.x, q.y, q.z); a.nor.push(flip ? -n.x : n.x, flip ? -n.y : n.y, flip ? -n.z : n.z); a.uv.push(uvs[i][0], uvs[i][1]); }); if (flip) a.idx.push(b, b + 2, b + 1, b, b + 3, b + 2); else a.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    emit(false); if (twoSided) emit(true);
    this.lensSheet(mat, pts, n);
    return this;
  }
  /** lane R4-A: a cloth, an awning, a hide on a frame (a quad or a triangle): the lens keeps off it as off
   *  a thin box round it. A sheet over 6 m² is a wall or a floor, left to the colliders. */
  private lensSheet(mat: MatId, pts: THREE.Vector3[], n: THREE.Vector3): void {
    if (this.noLens || NO_LENS.has(mat) || n.lengthSq() < 0.5) return;
    const c = new THREE.Vector3(); for (const q of pts) c.add(q); c.multiplyScalar(1 / pts.length);
    let e = pts[1].clone().sub(pts[0]); if (e.lengthSq() < 1e-8) e = pts[2].clone().sub(pts[1]);
    if (e.lengthSq() < 1e-8) return;
    const u = e.normalize(), v = n.clone().cross(u).normalize();
    let hu = 0, hv = 0; for (const q of pts) { const d = q.clone().sub(c); hu = Math.max(hu, Math.abs(d.dot(u))); hv = Math.max(hv, Math.abs(d.dot(v))); }
    if (hu * hv < 1.5) this.lensBoxes.push({ m: new THREE.Matrix4().makeBasis(u, v, n).setPosition(c), hx: hu, hy: hv, hz: 0.01 });
  }
  tri(mat: MatId, p: number[][], twoSided = true): this {
    const a = this.a(mat); const k = 1 / SPECS[mat].uv; const pts = p.map((q) => this.world(q[0], q[1], q[2]));
    const n = pts[1].clone().sub(pts[0]).cross(pts[2].clone().sub(pts[0])).normalize();
    for (const flip of twoSided ? [false, true] : [false]) { const b = a.pos.length / 3; pts.forEach((q, i) => { a.pos.push(q.x, q.y, q.z); a.nor.push(flip ? -n.x : n.x, flip ? -n.y : n.y, flip ? -n.z : n.z); a.uv.push(p[i][0] * k, p[i][1] * k); }); if (flip) a.idx.push(b, b + 2, b + 1); else a.idx.push(b, b + 1, b + 2); }
    this.lensSheet(mat, pts, n);
    return this;
  }
  /** Gable roof over a w (x) by d (z) footprint centred at (cx, cz); ridge runs along z. Thick, with overhang. */
  gable(cx: number, y: number, cz: number, w: number, d: number, rise: number, o: { over?: number; mat?: MatId; gableMat?: MatId; thick?: number; solid?: boolean } = {}): this {
    const ov = o.over ?? 0.5, mat = o.mat ?? 'roof', t = o.thick ?? 0.14; const hw = w / 2 + ov, hd = d / 2 + ov;
    { const c = this.world(cx, y, cz); FOOTPRINTS.push({ kind: 'roof', x: c.x, y: c.y, z: c.z, yaw: this.yaw, hw, hd }); }
    const slope = Math.atan2(rise, w / 2), run = hw / Math.cos(slope), tan = rise / (w / 2);
    for (const s of [-1, 1]) this.box(mat, cx + s * hw / 2, y + rise - (hw / 2) * tan + t * 0.5, cz, run, t, hd * 2, { roll: -s * slope, solid: o.solid ?? true });
    this.log('dark', cx, y + rise + t + 0.03, cz - hd - 0.05, cx, y + rise + t + 0.03, cz + hd + 0.05, 0.1, { seg: 6 });
    if (o.gableMat) for (const s of [-1, 1]) this.tri(o.gableMat, [[cx - w / 2, y, cz + s * d / 2], [cx + w / 2, y, cz + s * d / 2], [cx, y + rise, cz + s * d / 2]]);
    return this;
  }
  /** Straight flight of steps from (x0, y0, z0) up to (x1, y1, z1), with a ramp collider so characters glide up. */
  stairs(mat: MatId, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, width: number, o: { rail?: boolean; walk?: boolean } = {}): this {
    const run = Math.hypot(x1 - x0, z1 - z0), rise = y1 - y0; const n = Math.max(2, Math.round(Math.abs(rise) / 0.2)); const yaw = Math.atan2(x1 - x0, z1 - z0);
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; this.box(mat, x0 + (x1 - x0) * t, y0 + rise * ((i + 1) / n) - 0.05, z0 + (z1 - z0) * t, width, 0.1, run / n + 0.04, { yaw, solid: false }); }
    const len = Math.hypot(run, rise); const pitch = -Math.atan2(rise, run);
    const local = new THREE.Matrix4().compose(_p.set((x0 + x1) / 2, (y0 + y1) / 2 - 0.12, (z0 + z1) / 2), _q.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ')), _s.set(1, 1, 1));
    this.boxes.push({ m: new THREE.Matrix4().multiplyMatrices(this.base, local), hx: width / 2, hy: 0.1, hz: len / 2, tag: SPECS[mat].tag, deck: o.walk });
    // stringers
    const sx = Math.cos(yaw) * width / 2, sz = -Math.sin(yaw) * width / 2;
    if (Math.abs(rise) > 1.2) for (const s of [-1, 1]) this.beam(mat, x0 + s * sx, y0 - 0.12, z0 + s * sz, x1 + s * sx, y1 - 0.12, z1 + s * sz, 0.08, 0.26);
    else this.box('stone', (x0 + x1) / 2, (y0 + y1) / 2 - 0.5, (z0 + z1) / 2, width, Math.abs(rise) + 0.6, run, { yaw, solid: false });
    if (o.rail) for (const s of [-1, 1]) { this.beam(mat, x0 + s * sx, y0 + 0.95, z0 + s * sz, x1 + s * sx, y1 + 0.95, z1 + s * sz, 0.07, 0.07); for (let i = 0; i <= 3; i++) { const t = i / 3; this.beam(mat, x0 + (x1 - x0) * t + s * sx, y0 + rise * t, z0 + (z1 - z0) * t + s * sz, x0 + (x1 - x0) * t + s * sx, y0 + rise * t + 0.95, z0 + (z1 - z0) * t + s * sz, 0.07); } }
    return this;
  }
  /** Post-and-rail fence / railing along a polyline of local [x, y, z] points. */
  fence(mat: MatId, pts: number[][], h = 1, o: { rails?: number; post?: number; solid?: boolean } = {}): this {
    const post = o.post ?? 0.07;
    for (let i = 0; i < pts.length; i++) {
      const [x, y, z] = pts[i]; this.log(mat, x, y - 0.15, z, x, y + h + 0.06, z, post, { seg: 6 });
      if (i + 1 < pts.length) { const [x2, y2, z2] = pts[i + 1]; for (let r = 0; r < (o.rails ?? 2); r++) { const hh = h * (1 - r * 0.45); this.beam(mat, x, y + hh, z, x2, y2 + hh, z2, 0.05, 0.09); }
        if (o.solid !== false) { const len = Math.hypot(x2 - x, z2 - z); const local = new THREE.Matrix4().compose(_p.set((x + x2) / 2, (y + y2) / 2 + h / 2, (z + z2) / 2), _q.setFromAxisAngle(_up, Math.atan2(x2 - x, z2 - z)), _s.set(1, 1, 1)); this.boxes.push({ m: new THREE.Matrix4().multiplyMatrices(this.base, local), hx: 0.05, hy: h / 2, hz: len / 2, tag: 'wood' }); } }
    }
    return this;
  }
  /** Glowing pane (window, lantern glass). Faces +normal given by yaw; no collider. */
  pane(mat: MatId, x: number, y: number, z: number, w: number, h: number, yaw: number): this { return this.box(mat, x, y, z, w, h, 0.03, { yaw, solid: false }); }
  /** A lit window with frame and mullions on a wall facing `yaw`. */
  window(x: number, y: number, z: number, w: number, h: number, yaw: number, lit = true): this {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    this.pane(lit ? 'window' : 'black', x, y, z, w, h, yaw);
    for (const k of [-1, 1]) { this.box('dark', x + c * k * w / 2, y, z - s * k * w / 2, 0.09, h + 0.16, 0.12, { yaw, solid: false }); this.box('dark', x, y + k * h / 2, z, w + 0.16, 0.09, 0.12, { yaw, solid: false }); }
    this.box('dark', x, y, z, 0.045, h, 0.07, { yaw, solid: false }); this.box('dark', x, y, z, w, 0.045, 0.07, { yaw, solid: false });
    return this;
  }
  /** Hanging / standing lantern: small glowing box plus a pooled light. */
  lantern(x: number, y: number, z: number, o: { color?: number; intensity?: number; dist?: number; mat?: MatId; size?: number } = {}): this {
    const sz = o.size ?? 0.16;
    this.box(o.mat ?? 'glow', x, y, z, sz * 0.72, sz * 1.2, sz * 0.72, { solid: false }); for (const [ax, az] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.box('black', x + ax * sz * 0.5, y, z + az * sz * 0.5, sz * 0.09, sz * 1.5, sz * 0.09, { solid: false }); this.box('black', x, y + sz * 0.8, z, sz * 1.3, 0.04, sz * 1.3, { solid: false }); this.box('black', x, y - sz * 0.75, z, sz * 1.2, 0.04, sz * 1.2, { solid: false });
    return this.lamp(x, y, z, o.color ?? 0xffa040, o.intensity ?? 9, o.dist ?? 13, 0.12);
  }
  lamp(x: number, y: number, z: number, color: number, intensity: number, dist: number, flicker = 0, bare = false): this { const w = this.world(x, y, z); this.lamps.push({ x: w.x, y: w.y, z: w.z, color, intensity, dist, flicker, ...(bare ? { bare } : {}) }); return this; }
  /** A standing stone: a rough four-sided pillar from its foot at (x, y, z), lumpy, narrowing to a broken sloped top.
   *  Solid as a box of its size. It draws from the kit's dice as the boxes it replaces did (`draws`: 4 for two, 2 for one). */
  menhir(mat: MatId, x: number, y: number, z: number, w: number, h: number, d: number, o: { yaw?: number; pitch?: number; roll?: number; taper?: number; draws?: 2 | 4; solid?: boolean; /** a low rounded lump, not a pillar */ dome?: boolean } = {}): this {
    const ph = rnd() * 40, ou = rnd(), four = (o.draws ?? 4) === 4, ov = four ? rnd() : (ph * 0.37) % 1, tilt = four ? rnd() - 0.5 : ((ph * 0.61) % 1) - 0.5;
    const NS = 12, NL = 9, pos: number[] = [], uv: number[] = [], idx: number[] = [], k = 1 / SPECS[mat].uv, tp = o.taper ?? 0.34, row = NS + 1;
    for (let j = 0; j <= NL; j++) {
      const t = j / NL, tap = o.dome ? Math.pow(1 - 0.55 * t * t * t, 0.6) : 1 - tp * t * t - 0.08 * t, top = j === NL ? (o.dome ? 0.62 : 0.5) : 1;
      for (let i = 0; i <= NS; i++) {
        const a = ((i % NS) / NS) * 6.283, c = Math.cos(a), sn = Math.sin(a);
        const q = Math.pow(Math.pow(Math.abs(c), 4) + Math.pow(Math.abs(sn), 4), -0.25);   // a squared section, not a round post
        const lump = 1 + 0.1 * Math.sin(a * 3 + ph + t * 4.1) + 0.07 * Math.sin(a * 5 - t * 7.3 + ph * 1.7) + 0.05 * Math.sin(t * 13 + a * 2 + ph * 0.4);
        const r = q * tap * lump * top, px = c * r * w / 2, pz = sn * r * d / 2;
        pos.push(px + Math.sin(t * 2.6 + ph) * w * 0.04, t * h + (j === NL ? tilt * c * w * 0.45 : 0), pz);
        uv.push((i / NS) * (w + d) * 2 * k + ou, t * h * k + ov);
      }
    }
    for (let j = 0; j < NL; j++) for (let i = 0; i < NS; i++) { const a = j * row + i, b = a + 1, c = a + row, e = c + 1; idx.push(a, c, b, b, c, e); }
    const ci = pos.length / 3; pos.push(Math.sin(2.6 + ph) * w * 0.04, h + (o.dome ? 0.01 : 0.12) * w, 0); uv.push(ou + 0.5 * w * k, ov + (h + d * 0.3) * k);
    for (let i = 0; i < NS; i++) { const a = NL * row + i; idx.push(a, ci, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    { const n = g.getAttribute('normal') as THREE.BufferAttribute; for (let j = 0; j <= NL; j++) { const a = j * row, b = a + NS; _n.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, _n.x, _n.y, _n.z); n.setXYZ(b, _n.x, _n.y, _n.z); } }   // (the seam is one edge)
    const local = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(o.pitch ?? 0, o.yaw ?? 0, o.roll ?? 0, 'YXZ')), _s.set(1, 1, 1));
    this.push(mat, g, local);
    if (o.solid !== false) this.boxes.push({ m: new THREE.Matrix4().multiplyMatrices(this.base, local).multiply(new THREE.Matrix4().makeTranslation(0, h / 2, 0)), hx: w * 0.45, hy: h / 2, hz: d * 0.45, tag: SPECS[mat].tag, deck: false });
    return this;
  }
  /** A field stone: a rounded lump, half sunk where it lies. Sizes are its full width, height and depth. */
  stone(mat: MatId, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0): this {
    const g = new THREE.SphereGeometry(0.5, 9, 6), pos = g.getAttribute('position') as THREE.BufferAttribute, uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const ph = rnd() * 40, k = 1 / SPECS[mat].uv, ou = rnd(), ov = rnd();
    for (let i = 0; i < pos.count; i++) {
      // lumps from the point's own place on the ball, so the seam and the poles stay closed; a flatter underside
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const d = 1 + 0.16 * Math.sin(px * 7.1 + ph) * Math.sin(pz * 6.3 + ph * 1.7) + 0.1 * Math.sin(py * 9.2 + px * 4.4 + ph * 0.6);
      pos.setXYZ(i, px * d, (py < 0 ? py * 0.7 : py) * d, pz * d);
      uv.setXY(i, (px * sx + py * sy * 0.6) * k + ou, (pz * sz + py * sy * 0.6) * k + ov);   // laid on from above, sheared down the sides
    }
    g.computeVertexNormals();
    _q.setFromAxisAngle(_up, yaw);
    this.push(mat, g, new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)));
    return this;
  }
  /** Camp fire: stone ring, logs, embers; flames come from the Fires system. */
  campfire(x: number, y: number, z: number, size = 1): this {
    for (let i = 0; i < 11; i++) { const a = (i / 11) * 6.283 + rnd() * 0.12, w = (0.3 + rnd() * 0.12) * size; this.stone('rock', x + Math.cos(a) * 0.64 * size, y + 0.06, z + Math.sin(a) * 0.64 * size, w, 0.2 + rnd() * 0.1, w * (0.7 + rnd() * 0.25), -a + rnd()); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283 + 0.4; this.log('char', x + Math.cos(a) * 0.42 * size, y + 0.08, z + Math.sin(a) * 0.42 * size, x - Math.cos(a) * 0.1, y + 0.36 * size, z - Math.sin(a) * 0.1, 0.07 * size, { seg: 6 }); }
    // a bed of coals: dark lumps with a few alight
    for (let i = 0; i < 7; i++) { const a = i * 2.4, r = (i ? 0.1 + 0.05 * (i % 3) : 0) * size, w = (0.16 + 0.07 * ((i * 3) % 4) / 3) * size; this.stone(i % 3 === 0 ? 'coals' : 'char', x + Math.cos(a) * r, y + 0.05, z + Math.sin(a) * r, w, 0.1 * size, w * 0.8, a); }
    const w = this.world(x, y + 0.25, z); this.fires.push({ x: w.x, y: w.y, z: w.z, size });
    this.cyls.push({ x: w.x, y: w.y, z: w.z, hh: 0.25, r: 0.7 * size, tag: 'stone' });
    return this.lamp(x, y + 0.7, z, 0xff8a3a, 26 * size, 20 * size, 0.35);
  }
  /** chimney / vent smoke source */
  smoke(x: number, y: number, z: number, size = 1): this { const w = this.world(x, y, z); this.smokes.push({ x: w.x, y: w.y, z: w.z, size }); return this; }
  /** A-frame canvas tent, ridge along local z. */
  tent(x: number, y: number, z: number, w: number, d: number, h: number, yaw = 0, mat: MatId = 'canvas'): this {
    if (y === 0) y = this.seat(x, z, Math.min(w, d) / 2); // on the terrain: seat on the lowest ground under it
    const c = Math.cos(yaw), s = Math.sin(yaw); const P = (lx: number, ly: number, lz: number) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c];
    { const wc = this.world(x, y, z); FOOTPRINTS.push({ kind: 'tent', x: wc.x, y: wc.y, z: wc.z, yaw: this.yaw + yaw, hw: w / 2, hd: d / 2 }); }
    // the cloth: a grid over the ridge, sagging between ridge and hem, the hem pegged down in scallops
    const NZ = 8, NS = 6, k = 1 / SPECS[mat].uv, L = Math.hypot(w / 2, h);
    const prof = (t: number, zt: number): [number, number] => {      // t -1 the left hem .. 0 the ridge .. 1 the right hem
      const sg = Math.sign(t), u = Math.abs(t), sag = 0.055 * L * Math.sin(u * Math.PI) * (0.45 + 0.55 * Math.sin(zt * Math.PI));
      const peg = Math.abs(Math.cos(zt * Math.PI * NZ / 2)), lift = u > 0.99 ? (1 - peg) * 0.07 : 0;   // pegs at every other station
      return [sg * ((w / 2) * u - (h / L) * sag - lift * 0.6), h * (1 - u) - (w / 2 / L) * sag + lift - 0.012 * d * Math.sin(zt * Math.PI) * (1 - u)];
    };
    {
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (let i = 0; i <= NZ; i++) for (let j = -NS; j <= NS; j++) {
        const zt = i / NZ, [px, py] = prof(j / NS, zt), q = P(px, py, -d / 2 + d * zt);
        pos.push(q[0], q[1], q[2]); uv.push(zt * d * k, (j / NS) * L * k);
      }
      const row = 2 * NS + 1;
      for (let i = 0; i < NZ; i++) for (let j = 0; j < 2 * NS; j++) { const a0 = i * row + j; idx.push(a0, a0 + row, a0 + 1, a0 + 1, a0 + row, a0 + row + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      this.push(mat, g, new THREE.Matrix4());
    }
    // the back wall, and the front: one flap hanging closed, the other tied back to the corner
    for (let j = -NS; j < NS; j++) { const [ax, ay] = prof(j / NS, 0), [bx, by] = prof((j + 1) / NS, 0); this.tri(mat, [P(ax, ay, -d / 2), P(bx, by, -d / 2), P(0, 0, -d / 2 - 0.06)]); }
    for (let j = -NS; j < 0; j++) { const [ax, ay] = prof(j / NS, 1), [bx, by] = prof((j + 1) / NS, 1); this.tri(mat, [P(ax, ay, d / 2), P(bx, by, d / 2), P(0.04 * w, 0, d / 2 + 0.1)]); }
    this.tri(mat, [P(0, h, d / 2), P(w * 0.2, h * 0.52, d / 2 + 0.07), P(w * 0.3, h * 0.4, d / 2)]); this.tri(mat, [P(w * 0.2, h * 0.52, d / 2 + 0.07), P(w * 0.4, h * 0.08, d / 2 + 0.1), P(w * 0.3, h * 0.4, d / 2)]);
    this.tri(mat, [P(w * 0.3, h * 0.4, d / 2), P(w * 0.4, h * 0.08, d / 2 + 0.1), P(w / 2 - 0.03, 0.02, d / 2)]);
    { const t0 = P(w * 0.25, h * 0.47, d / 2 + 0.05), t1 = P(w * 0.3, h * 0.39, d / 2 - 0.02); this.log('rope', t0[0], t0[1], t0[2], t1[0], t1[1], t1[2], 0.012, { seg: 4 }); }
    // inside: a groundsheet and a bedroll, so the open door shows a place someone sleeps
    { const g0 = [P(-w * 0.4, 0.03, -d * 0.44), P(w * 0.4, 0.03, -d * 0.44), P(w * 0.4, 0.03, d * 0.4), P(-w * 0.4, 0.03, d * 0.4)]; this.quad('hide', g0, true);
      const r0 = P(w * 0.16, 0.13, -d * 0.3), r1 = P(w * 0.16, 0.13, d * 0.16), r2 = P(w * 0.05, 0.14, -d * 0.36), r3 = P(w * 0.3, 0.14, -d * 0.36);
      this.log('canvas', r0[0], r0[1], r0[2], r1[0], r1[1], r1[2], 0.11, { seg: 7 }); this.log('hide', r2[0], r2[1], r2[2], r3[0], r3[1], r3[2], 0.12, { seg: 7 }); }
    // poles, ridge pole, guy ropes fore and aft, and a peg at each scallop of the hem
    const a = P(0, 0, -d / 2 - 0.05), b = P(0, h + 0.16, -d / 2 - 0.05), a2 = P(0, 0, d / 2 + 0.05), b2 = P(0, h + 0.16, d / 2 + 0.05);
    this.log('old', a[0], a[1], a[2], b[0], b[1], b[2], 0.045, { seg: 6 }); this.log('old', a2[0], a2[1], a2[2], b2[0], b2[1], b2[2], 0.045, { seg: 6 }); this.log('old', b[0], b[1] - 0.14, b[2], b2[0], b2[1] - 0.14, b2[2], 0.04, { seg: 6 });
    for (const [end, top] of [[-1, b], [1, b2]] as const) for (const sx of [-0.55, 0.55]) {
      const g1 = P(sx * w * 0.5, 0.04, end * (d / 2 + 1.35));
      this.rope(top[0], top[1] - 0.06, top[2], g1[0], g1[1], g1[2], 0.05, 0.012);
      this.log('old', g1[0], g1[1] - 0.12, g1[2], g1[0] + (g1[0] - top[0]) * 0.08, g1[1] + 0.16, g1[2] + (g1[2] - top[2]) * 0.08, 0.022, { seg: 5 });
    }
    for (let i = 0; i <= NZ; i += 2) for (const sx of [-1, 1]) { const [hx, hy] = prof(sx, i / NZ), q0 = P(hx + sx * 0.03, hy - 0.1, -d / 2 + d * i / NZ), q1 = P(hx + sx * 0.1, hy + 0.12, -d / 2 + d * i / NZ); this.log('old', q0[0], q0[1], q0[2], q1[0], q1[1], q1[2], 0.02, { seg: 5 }); }
    const local = new THREE.Matrix4().compose(_p.set(x, y + h * 0.4, z), _q.setFromAxisAngle(_up, yaw), _s.set(1, 1, 1)); this.boxes.push({ m: new THREE.Matrix4().multiplyMatrices(this.base, local), hx: w * 0.36, hy: h * 0.4, hz: d / 2, tag: 'leaf' });
    return this;
  }
  /** A signboard pointing along `yaw` from a post at (x, z), its middle at height y: a plank cut to a point,
   *  the name painted on both faces. */
  signArm(x: number, y: number, z: number, yaw: number, text: string, len = 1.05, h = 0.21): this {
    const row = signRow(text), a = this.a('sign'), dx = Math.sin(yaw), dz = Math.cos(yaw), nx = Math.cos(yaw), nz = -Math.sin(yaw), T = 0.022, L0 = -0.023, L1 = len + .23;
    const outline: [number, number][] = [[L0, -h / 2], [L1 - 0.13, -h / 2], [L1, 0], [L1 - 0.13, h / 2], [L0, h / 2]];
    for (const side of [1, -1]) {
      const b = a.pos.length / 3;
      for (const [l, v] of outline) {
        const w = this.world(x + dx * l + nx * T * side, y + v, z + dz * l + nz * T * side), wn = this.world(x + nx * side, y, z + nz * side).sub(this.world(x, y, z));
        const t = (l - L0) / (L1 - L0); a.pos.push(w.x, w.y, w.z); a.nor.push(wn.x, wn.y, wn.z); a.uv.push(side > 0 ? 1 - t : t, 1 - (row + 0.5 - v / h * 0.92) / SIGN_ROWS);
      }
      if (side > 0) a.idx.push(b, b + 2, b + 1, b, b + 3, b + 2, b, b + 4, b + 3); else a.idx.push(b, b + 1, b + 2, b, b + 2, b + 3, b, b + 3, b + 4);
    }
    // the plank's edges, in plain old wood
    for (let i = 0; i < outline.length; i++) { const [l0, v0] = outline[i], [l1, v1] = outline[(i + 1) % outline.length]; this.quad('old', [[x + dx * l0 + nx * T, y + v0, z + dz * l0 + nz * T], [x + dx * l0 - nx * T, y + v0, z + dz * l0 - nz * T], [x + dx * l1 - nx * T, y + v1, z + dz * l1 - nz * T], [x + dx * l1 + nx * T, y + v1, z + dz * l1 + nz * T]], true); }
    return this;
  }
  /** A circular saw blade standing in the plane across local x, centred at (x, y, z): raked teeth round the rim. */
  sawblade(x: number, y: number, z: number, r: number, teeth = 44, thick = 0.016, mat: MatId = 'steel'): this {
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], n = teeth * 2, step = (Math.PI * 2) / n;
    const rim = (i: number): [number, number] => { const tip = i % 2 === 0, a = i * step + (tip ? step * 0.55 : 0), rr = tip ? r : r * 0.925; return [Math.cos(a) * rr, Math.sin(a) * rr]; };
    for (const sx of [-1, 1]) {
      const b = pos.length / 3; pos.push(sx * thick / 2, 0, 0); nor.push(sx, 0, 0); uv.push(0.5, 0.5);
      for (let i = 0; i < n; i++) { const [py, pz] = rim(i); pos.push(sx * thick / 2, py, pz); nor.push(sx, 0, 0); uv.push(0.5 + py / (2 * r), 0.5 + pz / (2 * r)); }
      for (let i = 0; i < n; i++) { const a0 = b + 1 + i, a1 = b + 1 + ((i + 1) % n); if (sx > 0) idx.push(b, a0, a1); else idx.push(b, a1, a0); }
    }
    for (let i = 0; i < n; i++) {      // the edge, so the blade has a thickness seen edge-on
      const [ay, az] = rim(i), [by, bz] = rim((i + 1) % n), b = pos.length / 3, ny = bz - az, nz = -(by - ay), nl = Math.hypot(ny, nz) || 1;
      pos.push(-thick / 2, ay, az, thick / 2, ay, az, thick / 2, by, bz, -thick / 2, by, bz); for (let q = 0; q < 4; q++) { nor.push(0, ny / nl, nz / nl); uv.push(q & 1, q >> 1); }
      idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    this.push(mat, g, new THREE.Matrix4().makeTranslation(x, y, z));
    return this;
  }
  /** Sagging rope / chain between two local points. */
  rope(ax: number, ay: number, az: number, bx: number, by: number, bz: number, sag = 0.3, r = 0.025, mat: MatId = 'rope'): this {
    const n = 8; let px = ax, py = ay, pz = az;
    for (let i = 1; i <= n; i++) { const t = i / n; const x = ax + (bx - ax) * t, y = ay + (by - ay) * t - Math.sin(t * Math.PI) * sag, z = az + (bz - az) * t; this.log(mat, px, py, pz, x, y, z, r, { seg: 4 }); px = x; py = y; pz = z; }
    return this;
  }
  /**
   * A hinged door filling an opening `w` wide and `h` tall whose foot-middle is at local (x, y, z), in a
   * wall `wall` thick whose outward face looks along local `yaw` (toward (sin yaw, cos yaw)). The leaf
   * swings either way, away from whoever opens it (src/world/hinges.ts). `ward`: the doorway is shut
   * to enemies (a safe settlement's building). `flip` puts the hinge on the other jamb.
   */
  hinge(id: string, x: number, y: number, z: number, yaw: number, w: number, h: number, o: { ward?: boolean; wall?: number; flip?: boolean } = {}): this {
    const c = this.world(x, y, z), phi = this.yaw + yaw + (o.flip ? Math.PI : 0), lw = w - 0.1;
    // the hinge stands 5 cm in from the jamb, so the leaf never meets the wall at any angle
    const hx = c.x - Math.cos(phi) * lw / 2, hz = c.z + Math.sin(phi) * lw / 2;
    this.hinges.push({ id, hx, y: c.y, hz, yaw: phi, w: lw, h: h - 0.04, ward: o.ward ?? true, wall: o.wall ?? 0.3, cx: c.x, cz: c.z });
    return this;
  }
  /** Convex collider with no geometry: the hull of local points (a gable end, a wedge). */
  hull(pts: number[][], tag = 'wood'): this {
    const out = new Float32Array(pts.length * 3); pts.forEach((q, i) => { const w = this.world(q[0], q[1], q[2]); out.set([w.x, w.y, w.z], i * 3); });
    this.hulls.push({ pts: out, tag }); return this;
  }
  /** Extra collider with no geometry (invisible floor, blocker). */
  collider(x: number, y: number, z: number, sx: number, sy: number, sz: number, tag = 'wood', yaw = 0, pitch = 0): this {
    const local = new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e.set(pitch, yaw, 0, 'YXZ')), _s.set(1, 1, 1)); this.boxes.push({ m: new THREE.Matrix4().multiplyMatrices(this.base, local), hx: sx / 2, hy: sy / 2, hz: sz / 2, tag, deck: sy <= 0.65 && Math.abs(pitch) <= 0.7 }); return this;
  }

  /** Merge into meshes (one per material) and register colliders. */
  finish(physics: Physics | null, name = 'site'): THREE.Group {
    const g = new THREE.Group(); g.name = name;
    for (const [mat, a] of this.acc) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(a.pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(a.nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
      geo.setIndex(a.idx); geo.computeBoundingSphere(); geo.computeBoundingBox();
      const m = new THREE.Mesh(geo, kitMaterial(mat)); const sh = SPECS[mat].shadow !== false; m.castShadow = sh; m.receiveShadow = sh; m.name = name + ':' + mat;
      g.add(m);
    }
    if (physics) {
      const was = physics.label;
      physics.label = name + ':box';
      for (const b of this.boxes) { b.m.decompose(_p, _q, _s); const h = physics.addBox(_p.x, _p.y, _p.z, b.hx, b.hy, b.hz, { x: _q.x, y: _q.y, z: _q.z, w: _q.w }, b.tag, Layer.World); if (b.deck) DECKS.add(h); if (b.roof) physics.noStand.add(h); }
      physics.label = name + ':post';
      for (const c of this.cyls) {
        const fades = !!c.mat && thinFadeMaterials.has(kitMaterial(c.mat));
        physics.addCylinder(c.x,c.y,c.z,c.hh,c.r,c.tag,Layer.World,fades);
      }
      physics.label = name + ':hull';
      for (const h of this.hulls) physics.addHull(h.pts, h.tag, Layer.World);
      physics.label = was;
      for (const b of this.lensBoxes) { b.m.decompose(_p, _q, _s); LENS_PROPS.add(_p.x, _p.y, _p.z, b.m.elements, b.hx, b.hy, b.hz, name); }
    }
    for (const d of this.hinges) {
      const pivot = doorLeaf(d.hx, d.y, d.hz, d.yaw, d.w, d.h, this.lamps);
      pivot.name = name + ':door:' + d.id; g.add(pivot);
      if (!physics) continue;
      const hg = addHinge(physics, name + ':' + d.id, pivot, d.hx, d.y, d.hz, d.yaw, d.w, d.h, LEAF_T, name + ':door');
      // the plug: while the door is shut the whole doorway is as solid as the wall (a thin leaf alone
      // leaves slits at the jambs and can be stepped over by a query that samples in strides)
      { const was = physics.label; physics.label = name + ':plug';
        hg.plug = physics.addBox(d.cx, d.y + d.h / 2, d.cz, d.w / 2 + 0.05, d.h / 2, d.wall / 2, { x: 0, y: Math.sin(d.yaw / 2), z: 0, w: Math.cos(d.yaw / 2) }, 'wood', Layer.World);
        physics.moving.add(hg.plug);
        physics.label = was; }
      if (d.ward) {
        const was = physics.label; physics.label = name + ':ward';
        physics.addBox(d.cx, d.y + d.h / 2, d.cz, d.w / 2 + 0.05, d.h / 2, d.wall / 2, { x: 0, y: Math.sin(d.yaw / 2), z: 0, w: Math.cos(d.yaw / 2) }, 'ward', Layer.Ward);
        physics.label = was;
      }
    }
    return g;
  }
}

const LEAF_T = 0.07;
/** A plank door leaf (four boards, two ledges and a brace on its back, iron straps and a ring pull on
 *  both faces), drawn in its own frame (hinge at the origin, the leaf along +x) under a pivot placed at
 *  the hinge. Lamp light is baked where it stands shut, then the geometry is taken into the pivot's frame. */
function doorLeaf(hx: number, y: number, hz: number, yaw: number, w: number, h: number, lamps: Lamp[]): THREE.Object3D {
  const k = new Kit(hx, y, hz, yaw), t = LEAF_T, n = 4, bw = w / n;
  for (let i = 0; i < n; i++) k.box(i % 2 ? 'dark' : 'old', bw * (i + 0.5), h / 2, 0, bw - 0.012, h, t, { solid: false });
  for (const s of [-1, 1]) {
    for (const yy of [0.32, h - 0.38]) k.box('dark', w / 2, yy, s * (t / 2 + 0.018), w - 0.06, 0.13, 0.036, { solid: false });
    for (const yy of [0.32, h - 0.38]) k.box('rust', w * 0.32, yy, s * (t / 2 + 0.04), w * 0.62, 0.05, 0.012, { solid: false });
    k.log('rust', w - 0.16, 1.0, s * (t / 2 + 0.01), w - 0.16, 1.0, s * (t / 2 + 0.05), 0.022, { seg: 5 });
    k.log('bronze', w - 0.16, 0.94, s * (t / 2 + 0.06), w - 0.16, 0.86, s * (t / 2 + 0.06), 0.05, { seg: 8, r2: 0.05 });
  }
  k.beam('dark', 0.12, 0.42, -(t / 2 + 0.018), w - 0.12, h - 0.48, -(t / 2 + 0.018), 0.1, 0.034);
  const g = k.finish(null, 'leaf');
  g.updateMatrixWorld(true);
  bakeLampLight(g, lamps);
  const inv = new THREE.Matrix4().compose(new THREE.Vector3(hx, y, hz), new THREE.Quaternion().setFromAxisAngle(_up, yaw), new THREE.Vector3(1, 1, 1)).invert();
  const pivot = new THREE.Group(); pivot.position.set(hx, y, hz);
  for (const m of [...g.children] as THREE.Mesh[]) {
    const geo = m.geometry; geo.applyMatrix4(inv);
    // always carry the attribute, so the site-wide bake (which reads world positions) leaves it alone
    if (!geo.getAttribute('aLampLit')) geo.setAttribute('aLampLit', new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3), 3));
    geo.computeBoundingSphere(); geo.computeBoundingBox(); pivot.add(m);
  }
  return pivot;
}

const _ident = new THREE.Matrix4();
/**
 * Bakes the lamps into a piece that was built at the origin and then set in place (a quest prop, a
 * cache, a trophy). Without it such a piece has no lamp light at all and draws black underground and
 * indoors. Its geometry is made its own first, since clones of one prop share theirs.
 */
const placedGeometry = new WeakMap<THREE.Mesh, THREE.BufferGeometry>();
export function bakePlaced(obj: THREE.Object3D, lights: { x: number; y: number; z: number; color: number; intensity: number; dist: number }[]): void {
  obj.updateWorldMatrix(true,true);
  obj.traverse((ob) => {
    const m = ob as THREE.Mesh;
    if (!m.isMesh || (m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh ||
      !m.geometry.getAttribute('normal') || m.geometry.getAttribute('aCvLit') || placedGeometry.get(m) === m.geometry) return;
    m.geometry = m.geometry.clone(); placedGeometry.set(m,m.geometry);
  });
  bakeLampLight(obj, lights, { rebake: true });
}

/** Lamp light baked per vertex (`aLampLit`, read by every textured material): many lanterns light the
 *  built pieces round them though only a handful of point lights are live at once. `solid` tests for
 *  rock between a lamp and a surface; `wrap` softens the terminator on thin many-sided pieces. */
type BakeLamp = Pick<Lamp,'x'|'y'|'z'|'color'|'intensity'|'dist'>;
interface BakeOptions {
  rebake?: boolean;
  miss?: (name: string, ms: number) => void;
  restored?: (geometry: THREE.BufferGeometry) => boolean;
  wrap?: number;
  solid?: (x: number, y: number, z: number) => boolean;
}

export function bakeLampLight(root: THREE.Object3D, lights: BakeLamp[], o: BakeOptions = {}): void {
  for (const _ of lampWork(root,lights,o,false)) { /* synchronous surface build */ }
}

/** Give the loading screen a turn during large prop fingerprint misses. */
export async function bakeLampLightSliced(root: THREE.Object3D, lights: BakeLamp[],
    o: BakeOptions, pause: () => Promise<void>): Promise<number> {
  let start = performance.now(), longest = 0;
  for (const _ of lampWork(root,lights,o,true)) {
    const elapsed = performance.now()-start;
    if (elapsed < 6) continue;
    longest = Math.max(longest,elapsed);
    await pause();
    start = performance.now();
  }
  return Math.max(longest,performance.now()-start);
}

function* lampWork(root: THREE.Object3D, lights: BakeLamp[], o: BakeOptions, sliced: boolean) {
  const col = new THREE.Color(), wrap = o.wrap ?? 0.15, solid = o.solid;
  const meshes: THREE.Mesh[] = [];
  root.traverse(ob => { if ((ob as THREE.Mesh).isMesh) meshes.push(ob as THREE.Mesh); });
  for (const m of meshes) {
    if (sliced) yield;
    if ((m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh || (m as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) continue;
    const g = m.geometry, P = g.getAttribute('position'), N = g.getAttribute('normal');
    if (!P || !N || P.itemSize !== 3 || g.getAttribute('aCvLit') || (!o.rebake && g.getAttribute('aLampLit')) || o.restored?.(g)) continue;
    if (!g.boundingBox) g.computeBoundingBox();
    const started = o.miss ? performance.now() : 0;
    let b = g.boundingBox!, p = P.array as Float32Array, n = N.array as Float32Array;
    const existing = o.rebake ? g.getAttribute('aLampLit') as THREE.BufferAttribute | undefined : undefined;
    const out = existing ? (existing.array as Float32Array).fill(0) : new Float32Array(P.count * 3);
    // a piece set in place by its group (a quest prop, a door leaf): its vertices are read where they stand
    if (!m.matrixWorld.equals(_ident)) {
      const wp = new Float32Array(p.length), wn = new Float32Array(n.length), nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld), t = new THREE.Vector3();
      for (let v = 0; v < p.length; v += 3) {
        t.set(p[v], p[v + 1], p[v + 2]).applyMatrix4(m.matrixWorld); wp[v] = t.x; wp[v + 1] = t.y; wp[v + 2] = t.z;
        t.set(n[v], n[v + 1], n[v + 2]).applyMatrix3(nm).normalize(); wn[v] = t.x; wn[v + 1] = t.y; wn[v + 2] = t.z;
      }
      p = wp; n = wn; b = b.clone().applyMatrix4(m.matrixWorld);
    }
    let any = false;
    for (const L of lights) {
      const Rr = L.dist * 1.5, R2 = Rr * Rr;
      const dx0 = Math.max(b.min.x - L.x, 0, L.x - b.max.x), dy0 = Math.max(b.min.y - L.y, 0, L.y - b.max.y), dz0 = Math.max(b.min.z - L.z, 0, L.z - b.max.z);
      if (dx0 * dx0 + dy0 * dy0 + dz0 * dz0 > R2) continue;
      col.setHex(L.color);
      const cr = col.r * L.intensity, cg = col.g * L.intensity, cb = col.b * L.intensity;
      for (let v = 0; v < out.length; v += 3) {
        if (sliced && (v & 255) === 0) yield;
        const lx = L.x - p[v], ly = L.y - p[v + 1], lz = L.z - p[v + 2];
        const d2 = lx * lx + ly * ly + lz * lz;
        if (d2 > R2) continue;
        const d = Math.sqrt(d2) || 1e-3;
        const ndl = ((n[v] * lx + n[v + 1] * ly + n[v + 2] * lz) / d) * (1 - wrap) + wrap;
        if (ndl <= 0.02) continue;
        let vis = 1;
        if (solid && d > 4) {
          for (const t of [0.35, 0.65]) { const s = t * (d - 1.0) / d; if (solid(p[v] + lx * s, p[v + 1] + ly * s, p[v + 2] + lz * s)) vis -= 0.5; }
          if (vis <= 0) continue;
        }
        const w = 1 - d2 / R2, k = ndl * vis * w * w / (1 + d2 * 0.35);
        out[v] += cr * k; out[v + 1] += cg * k; out[v + 2] += cb * k; any = true;
      }
    }
    if (existing) existing.needsUpdate = true;
    else if (any) g.setAttribute('aLampLit', new THREE.BufferAttribute(out, 3));
    o.miss?.(m.name,performance.now()-started);
  }
}
