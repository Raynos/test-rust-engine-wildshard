// The zone's rocks (docs/REMASTER-ZONE.md, thing 5): three rocks built in Blender by script
// (tools/rocks/blender/rocks.py), each a block of bedded stone at three levels, and the material that paints them.
// Their shape is in the mesh, bed by bed (the graphics bible 5.7); their colour is painted on them in the world's
// own frame, from the same soil tile the ground is painted from, so a rock and the rock ground under it are one stone
// (4.2). The mesh's colour carries what Blender measured: r how open the place is to the sky, g its bed's tone, b how
// far it stands out (a bed's lip, a fracture's arris).
//
// Where they stand: the boulders and the talus are the flora's (src/world/flora.ts, its rock scatter); the outcrops,
// runs of blocks standing out of the zone's rock walls (5.6), are placed here (outcrops); the cliffs over 60 degrees
// and the scree below the rock are src/world/cliffs.ts's (5.13), from cliffs.bin (after the title).
// The file is three: rocks.bin, the rocks' middle and far builds, which the world waits for; cliffs.bin, the cliffs',
// the scree's and the ledges' tuft's, and the ledges' marks, fetched once the world is built (off the title's path);
// and rocks-near.bin, the full builds, which only the desktop fetches (the phone draws no near rock).

import { fetch } from '../../cuts/files.ts';
import * as THREE from 'three';
import { GLSL_COMMON, GLSL_LIGHT, GLSL_SHADOW, globalUniforms } from '../gfx/globals.ts';
import { groundMaps } from './ground-paint.ts';
import { newSurface } from './layout.ts';
import type { Zone } from './layout.ts';
import { hash2 } from '../core/math.ts';
import { pickQuality } from '../../cuts/engine.ts';
import { unpacked } from '../core/packed.ts';

/** (lite: a lighter far build, the phone's; only the cliffs' walls have one) */
export type RockLevel = 'near' | 'mid' | 'far' | 'lite';
export const ROCK_NAMES = ['boulder', 'block', 'slab'] as const;
/** Every piece in the file by name (the rocks, the cliffs' walls, the scree, the ledges' tuft), each at its levels. */
export type RockKit = Record<(typeof ROCK_NAMES)[number], Record<RockLevel, THREE.BufferGeometry>> & Record<string, Record<RockLevel, THREE.BufferGeometry> | undefined>;
/** A wall's ledges, in the wall's own frame (x along, y up, z out): where a tuft of grass grows. */
export type RockMarks = Record<string, Array<[number, number, number]>>;

let kit: RockKit | null = null;
let marks: RockMarks = {};
let loading: Promise<RockKit | null> | null = null;

/** The rocks, once loadRockKit has fetched them (null before, or where there is no file: the old rocks stand). */
export function rockKit(): RockKit | null {
  return kit;
}

interface Head {
  name: string;
  level: RockLevel;
  verts: number;
  tris: number;
  pos: number;
  nor: number;
  col: number;
  idx: number;
}

/** The walls' ledges (with the kit). */
export function rockMarks(): RockMarks {
  return marks;
}

/** Read the rocks' file (tools/rocks/blender/rocks.py writes it), into `into` if given. */
export function parseRocks(buf: ArrayBuffer, into?: RockKit): RockKit {
  const hl = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as { rocks: Head[]; marks?: RockMarks };
  if (head.marks) marks = head.marks;
  const base = 4 + hl;
  const out = into ?? ({} as RockKit);
  for (const h of head.rocks) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf.slice(base + h.pos, base + h.pos + h.verts * 12)), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(buf.slice(base + h.nor, base + h.nor + h.verts * 12)), 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(new Uint8Array(buf.slice(base + h.col, base + h.col + h.verts * 4)), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf.slice(base + h.idx, base + h.idx + h.tris * 6)), 1));
    g.computeBoundingSphere();
    (out[h.name] ??= {} as Record<RockLevel, THREE.BufferGeometry>)[h.level] = g;
  }
  return out;
}

/**
 * Fetch the rocks (public/rocks/rocks.bin) before the world is built, and on the desktop their full builds
 * (rocks-near.bin). Without the full builds a piece's near level is its middle one.
 */
const get = (f: string): Promise<ArrayBuffer | null> =>
  fetch(`${'/'}rocks/${f}`)
    .then((res) => (res.ok ? unpacked(res) : null))
    .catch(() => null);

let cliffLoading: Promise<RockKit | null> | null = null;

/** The cliffs, the scree and the tuft (public/rocks/cliffs.bin), into the kit: after the world is built. */
export function loadCliffKit(): Promise<RockKit | null> {
  cliffLoading ??= Promise.all([loadRockKit(), get('cliffs.bin')])
    .then(([k, buf]) => {
      if (!k || !buf) return null;
      parseRocks(buf, k);
      for (const lv of Object.values(k)) if (lv && !lv.near) lv.near = lv.mid;
      return k;
    })
    .catch(() => null);
  return cliffLoading;
}

export function loadRockKit(near = typeof location === 'undefined' || pickQuality().tier !== 'phone'): Promise<RockKit | null> {
  loading ??= Promise.all([get('rocks.bin'), near ? get('rocks-near.bin') : Promise.resolve(null)])
    .then(([buf, nearBuf]) => {
      if (!buf) return null;
      const k = parseRocks(buf);
      if (nearBuf) parseRocks(nearBuf, k);
      for (const lv of Object.values(k)) if (lv && !lv.near) lv.near = lv.mid;
      return k;
    })
    .catch(() => null)
    .then((k) => (kit = k));
  return loading;
}

// where the Veil falls: the wall under it is wet (set when the water is built)
const WET_TOP = new THREE.Vector3(0, -9999, 0);
const WET_FOOT = new THREE.Vector3(0, -9999, 0);

/** The Veil's lip and foot (src/world/water.ts): the stone below and beside the line between them is wet. */
export function setWetFall(top: THREE.Vector3, foot: THREE.Vector3): void {
  WET_TOP.copy(top);
  WET_FOOT.copy(foot);
}

/** A rocks file of its own (the Snow Crag's two: tools/rocks/blender/crag.py), read when it is asked for. */
export function loadRockFile(f: string): Promise<RockKit | null> {
  return get(f).then((buf) => (buf ? parseRocks(buf) : null));
}

/**
 * The rocks' paint: dark quiet stone in three colours by the mottle, its beds' tones, lichen, moss on the tops; and
 * snow where a build carries it (its colour's a: 0 snow, 1 bare). `granite` (0 to 1) is the Snow Crag's stone: a
 * cool speckled grey with no beds of its own, its cracks dark.
 */
export function rockMaterial(granite = 0, joints = 1): THREE.ShaderMaterial {
  // (lit by the light that shades by the normal, src/gfx/light.ts: the rocks have had their pass, so not the hand's)
  return new THREE.ShaderMaterial({
    uniforms: {
      ...globalUniforms(),
      uSoilTex: { value: groundMaps.soil },
      uWetTop: { value: WET_TOP },
      uWetFoot: { value: WET_FOOT },
      uGranite: { value: granite },
      uJoints: { value: joints },
    },
    vertexShader: /* glsl */ `
      ${GLSL_COMMON}
      attribute vec4 aColor;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec4 vColor;
      varying vec3 vOrigin;
      varying float vSize;
      void main() {
        mat4 m = modelMatrix;
        #ifdef USE_INSTANCING
          m = modelMatrix * instanceMatrix;
        #endif
        vec4 wp = m * vec4(position, 1.0);
        vec3 origin = m[3].xyz;
        vOrigin = origin;
        vSize = length(m[1].xyz);
        vNormal = normalize(mat3(m) * normal);
        vColor = aColor;
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      ${GLSL_SHADOW}
      ${GLSL_LIGHT}
      uniform sampler2D uSoilTex;
      uniform vec3 uWetTop;
      uniform vec3 uWetFoot;
      uniform float uGranite;
      uniform float uJoints;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying vec4 vColor;
      varying vec3 vOrigin;
      varying float vSize;
      // the soil tile read on the three planes, weighted by the facing (no stretch down a face)
      vec4 tri(vec3 p, vec3 w, float tile) {
        return texture2D(uSoilTex, p.zy / tile) * w.x + texture2D(uSoilTex, p.xz / tile + 0.31) * w.y + texture2D(uSoilTex, p.xy / tile + 0.67) * w.z;
      }
      // the stone's second joints (cliffs, pass 6), on one plane of the face (u across, v up): the beds split again
      // into blocks of 0.4 to 1.1 m, each a plane leaning its own way, its arrises worn round where a joint is open,
      // now and then a corner spalled off. Half the joints are shut, so blocks run on into the next and no course is
      // laid; a bed's cross joints are one set, slanting together, each bed's its own way. The slabs (2 m) are the
      // build's; these are the stone's own, at any wall. Returns the lean in u and v (xy), how dark the joint is here
      // (z), the block's tone (w); spall: 0 to 1. (The face's relief was the soil tile's: its pebbles read as dents
      // and its stones' crowns as ochre blots. A first try of this, every joint open in even courses, was brickwork.)
      // (The lead's note on pass 6: at 5 and 10 m it was still a mason's wall, long straight courses of even blocks
      // with plumb cross joints. Now a bed's line wanders and steps where a cross joint lets it, its split opens and
      // pinches out along its length, two blocks in five split again at their own height, the cross joints lean 10
      // to 30 degrees, and most joints are shut or hairlines.)
      float bedAt(float k) { return k * 0.5 + (hash12(vec2(k, 4.13)) - 0.5) * 0.28; }
      // a smooth noise along a line, 0 to 1
      float vn1(float x, float s) { float i = floor(x), f = fract(x); return mix(hash12(vec2(i, s)), hash12(vec2(i + 1.0, s)), f * f * (3.0 - 2.0 * f)); }
      vec4 joints(vec2 p, float fw, out float spall) {
        // the beds wander, and step up or down by a hand every metre or so along
        float sg = floor(p.x + vn1(p.y * 0.7, 3.3) * 0.8);
        p.y += 0.09 * sin(p.x * 0.9 + p.y * 1.3) + 0.04 * sin(p.x * 3.3 - p.y * 2.1) + (hash12(vec2(sg, 7.7)) - 0.5) * 0.22;
        // the bed's splits: each row its own height (0.3 to 0.7 m)
        float ri = floor(p.y / 0.5);
        if (p.y < bedAt(ri)) ri -= 1.0;
        else if (p.y >= bedAt(ri + 1.0)) ri += 1.0;
        float y0 = bedAt(ri), rh = bedAt(ri + 1.0) - y0;
        float fy = (p.y - y0) / rh;
        float h1 = hash12(vec2(ri, 17.31));
        float cw = 0.45 + 0.75 * h1;
        // a bed's cross joints lean together, 10 to 30 degrees one way or the other
        float hs = hash12(vec2(ri, 8.83));
        float slant = (hs < 0.5 ? -1.0 : 1.0) * (0.18 + 0.4 * fract(hs * 7.31));
        float cx = (p.x + h1 * 5.3 + slant * (p.y - y0) + 0.05 * sin(p.y * 4.7 + ri)) / cw;
        float ci = floor(cx), fx = fract(cx);
        vec2 id = vec2(ci, ri);
        float c1 = hash12(id + 3.1), c2 = hash12(id + 9.7), c3 = hash12(id + 21.9);
        float sx = fx < 0.5 ? -1.0 : 1.0, sy = fy < 0.5 ? -1.0 : 1.0;
        // metres to the nearest joint across and up
        float ex = min(fx, 1.0 - fx) * cw, ey = min(fy, 1.0 - fy) * rh;
        // the bed's split opens and pinches out along its length: none, a hairline, at most 2 cm
        float wy = max(0.0, vn1(p.x / 0.9, ri + step(0.5, fy) + 0.5) - 0.5) * 0.05;
        // two blocks in five split again across, at their own height and tipped: that split a hairline or shut
        if (c3 < 0.4) {
          float fc = 0.3 + 0.4 * c2 + (fx - 0.5) * (c1 - 0.5) * 0.5;
          float dc = abs(fy - fc) * rh;
          float cut = c1 < 0.55 ? 0.002 : 0.0;
          if (fy > fc) {
            c1 = hash12(id + 41.3);
            c2 = hash12(id + 47.9);
          }
          if (dc < ey) {
            ey = dc;
            sy = fy > fc ? -1.0 : 1.0;
            wy = cut;
          }
        }
        // each cross joint its own: most shut or a hairline, one in twelve open 0.6 to 1.8 cm
        float jx = hash12(vec2(ci + step(0.5, fx), ri) + 5.5);
        float wx = jx < 0.55 ? 0.0 : (jx < 0.92 ? 0.002 : 0.006 + 0.012 * (jx - 0.92) / 0.08);
        float aa = max(fw, 1e-4) * 1.5;
        // (a joint thinner than the pixel is drawn as wide as the pixel and as faint as it covers it)
        float dx = (1.0 - smoothstep(wx, wx + aa, ex)) * step(1e-4, wx) * min(1.0, 4.0 * wx / (2.0 * wx + aa)) * mix(0.5, 1.0, smoothstep(0.004, 0.01, wx));
        float dy = (1.0 - smoothstep(wy, wy + aa, ey)) * step(1e-4, wy) * min(1.0, 4.0 * wy / (2.0 * wy + aa)) * mix(0.5, 1.0, smoothstep(0.004, 0.01, wy));
        // the arris worn round beside a joint, more where it is open: the face turns down into it, so a joint is a
        // lit edge and a shaded one more than a dark line
        float bw = 0.05 + 0.08 * c3;
        float bx = (1.0 - smoothstep(0.0, bw, ex - wx)) * (0.35 * step(1e-4, wx) + 0.65 * smoothstep(0.004, 0.012, wx));
        float by = (1.0 - smoothstep(0.0, bw, ey - wy)) * (0.35 * step(1e-4, wy) + 0.65 * smoothstep(0.004, 0.012, wy));
        vec2 g = (vec2(c1, c2) - 0.5) * 0.42 + vec2(sx * bx, sy * by) * 0.8;
        // one block in four has lost a corner: a fresh break, paler, leaning out toward where the corner was
        float csx = c1 < 0.5 ? -1.0 : 1.0, csy = c3 < 0.5 ? -1.0 : 1.0;
        float size = 0.1 + 0.16 * c3;
        spall = step(c2, 0.25) * step(0.5, sx * csx) * step(0.5, sy * csy) * (1.0 - smoothstep(size - aa, size + aa, ex + ey * 1.3));
        g = mix(g, vec2(sx, sy) * 0.45 + (vec2(c2, c1) - 0.5) * 0.3, spall);
        return vec4(g, max(dx, dy), c1 * 0.6 + c2 * 0.4);
      }
      void main() {
        vec3 N = normalize(vNormal);
        vec3 w = abs(N);
        w = pow(w, vec3(4.0));
        w /= w.x + w.y + w.z;
        float dist = length(vWorld - uCamPos);
        vec4 sF = tri(vWorld, w, 2.4);
        vec4 sM = tri(vWorld, w, 11.0);
        // the second joints, read on the plane the stone faces most (sharper than the paint's weights, so a face's
        // blocks are one set, not two crossed), fading out where a block is under a few pixels (not on granite)
        vec3 wj = pow(abs(N), vec3(10.0));
        wj /= wj.x + wj.y + wj.z;
        // (gone by 28 m: further, a block a few pixels across, they read as a brick wall's tiling)
        float fk = uJoints * (1.0 - uGranite) * (1.0 - smoothstep(12.0, 28.0, dist));
        float fwX = length(fwidth(vWorld.zy)), fwZ = length(fwidth(vWorld.xy)), fwY = length(fwidth(vWorld.xz));
        vec3 jN = vec3(0.0);
        float jDark = 0.0, jTone = 0.0, jSpall = 0.0;
        if (fk > 0.001) {
          float sp;
          vec4 a = joints(vWorld.zy, fwX, sp);
          jN += vec3(0.0, a.y, a.x) * wj.x;
          jDark += a.z * wj.x; jTone += (a.w - 0.5) * wj.x; jSpall += sp * wj.x;
          a = joints(vWorld.xy + vec2(31.7, 0.0), fwZ, sp);
          jN += vec3(a.x, a.y, 0.0) * wj.z;
          jDark += a.z * wj.z; jTone += (a.w - 0.5) * wj.z; jSpall += sp * wj.z;
          // (the tops split too, more quietly: a ledge is the same stone)
          a = joints(vWorld.xz + vec2(57.1, 13.3), fwY, sp);
          jN += vec3(a.x, 0.0, a.y) * wj.y * 0.55;
          jDark += a.z * wj.y * 0.6; jTone += (a.w - 0.5) * wj.y * 0.6;
          jN *= fk; jDark *= fk; jTone *= fk; jSpall *= fk;
        }
        float mot = mix(sM.r, sF.r * 0.45 + sM.r * 0.55, 1.0 - smoothstep(30.0, 90.0, dist));
        // the stone's own shade drifts over the land, tens of metres a swing (Gate 4, B7: each piece its own shade by a
        // hash of where it stood made a face of many walls a quilt, one patch a wall)
        float own = smoothstep(0.2, 0.8, texture2D(uCloudTex, vWorld.xz * 0.0035 + vec2(0.37, 0.11) + vWorld.y * 0.0021).r);
        // three colours by the mottle, the bed's tone shifting them: grey-brown, a paler weathered grey, ochre
        // (granite: a dark grey, a pale cool grey, and where the others go ochre only a faint rust)
        vec3 dark = mix(hex(70., 66., 62.), hex(62., 64., 68.), uGranite);
        vec3 mid = mix(mix(hex(118., 112., 102.), hex(128., 122., 114.), own), mix(hex(150., 152., 154.), hex(174., 175., 174.), vColor.g), uGranite);
        vec3 warm = mix(hex(136., 108., 76.), hex(158., 142., 124.), uGranite);
        // (a mass's own tone from the build is a quiet one: the light, not a tint, tells one mass from the next)
        float bedK = 0.5 + (vColor.g - 0.5) * 0.45 + (own - 0.5) * 0.4;
        // (granite weathers in broad soft patches: the fine read's pebbled mottle is the bedded stone's)
        mot = mix(mot, sM.r, uGranite * 0.75);
        // (the bedded stone's broad patches follow the mottle, not the soil's stones: those were ochre blots on a
        // face; granite keeps its pass's read)
        float sMg = mix(1.0 - sM.r, sM.g, uGranite);
        vec3 alb = mix(dark, mid, smoothstep(0.2, 0.72, mot + (bedK - 0.5) * 0.35));
        alb = mix(alb, warm, smoothstep(0.62, 0.9, sMg + bedK * 0.3) * (0.45 - 0.3 * uGranite));
        // each block of the second joints a little its own tone, and a spalled corner fresh and pale
        alb *= 1.0 + jTone * 0.3;
        alb = mix(alb, alb * 1.12 + vec3(0.012, 0.01, 0.008), jSpall * 0.6);
        // (granite's own grain, near: light and dark crystals a finger's width across)
        if (uGranite > 0.0) alb *= mix(1.0, 0.8 + 0.42 * tri(vWorld, w, 0.55).g, uGranite * (1.0 - smoothstep(14.0, 40.0, dist)));
        // a bed's lip and a fracture's arris catch the weather: paler; the creases hold the dark
        alb *= mix(0.55, 1.0, smoothstep(0.15, 0.85, vColor.r));
        alb = mix(alb, alb * 1.28 + 0.015, smoothstep(0.25, 0.8, vColor.b) * 0.7);
        // lichen: pale grey-green rosettes, now and then orange, where the stone faces the sky or the weather
        // (a rosette is one of the soil tile's stones read at 0.9 m, a few centimetres across: read at 2.4 m they
        // were blots a hand wide with stepped rims)
        vec4 sL = uGranite > 0.5 ? sF : tri(vWorld, w, 0.9);
        float lich = smoothstep(0.08, 0.3, sL.a) * step(0.55, fract(sL.b * 5.7)) * smoothstep(0.45, 0.7, sMg) * (1.0 - smoothstep(25.0, 60.0, dist));
        vec3 lc = mix(hex(150., 154., 120.), hex(176., 120., 58.), step(0.86, fract(sL.b * 3.1)) * (1.0 - uGranite));
        alb = mix(alb, lc, lich * smoothstep(-0.2, 0.5, N.y + vColor.r * 0.4) * 0.8);
        // moss on the tops, in the open and out of the sun's full glare: dark green in patches
        float moss = smoothstep(0.55, 0.85, N.y + (sF.r - 0.5) * 0.5 + (sMg - 0.5) * 0.6) * smoothstep(0.5, 0.9, vColor.r);
        alb = mix(alb, mix(hex(62., 78., 38.), hex(92., 104., 52.), sF.r), moss * (0.85 - 0.5 * uGranite));
        // and in the joints and under the ledges, where the sky barely reaches, moss and dark lichen in the cracks
        // (granite's cracks at the snow line hold black lichen, little moss)
        float crack = (1.0 - smoothstep(0.2, 0.5, vColor.r)) * smoothstep(0.3, 0.62, sF.r * 0.7 + sMg * 0.5);
        alb = mix(alb, mix(mix(hex(44., 58., 32.), hex(76., 90., 46.), sF.g), hex(30., 32., 34.), uGranite * 0.85), crack * 0.75);
        // the second joints' own dark: an open joint is a line of shadow
        alb *= 1.0 - 0.5 * jDark;
        // where it meets the ground it is stained with the earth it sits in
        float foot = 1.0 - smoothstep(0.0, 0.35 * vSize, vWorld.y - (vOrigin.y + 0.0));
        alb = mix(alb, alb * vec3(0.78, 0.72, 0.62), foot * 0.6);
        // snow on the tops above the snow line
        float bn = sM.r;
        float snowLine = smoothstep(96.0, 124.0, vWorld.y + (bn - 0.5) * 30.0);
        alb = mix(alb, hex(244., 247., 255.), snowLine * smoothstep(0.35, 0.65, N.y + (bn - 0.5) * 0.4));
        // streaks down a face where the rain runs off the ledges: the soil tile read long and thin down the face
        float steep = 1.0 - smoothstep(0.35, 0.7, abs(N.y));
        vec2 hz = normalize(N.xz + vec2(1e-4));
        float along = dot(vWorld.xz, vec2(-hz.y, hz.x));
        float sr = texture2D(uSoilTex, vec2(along * 0.31, vWorld.y * 0.012 + along * 0.02)).r;
        float streak = smoothstep(0.5, 0.78, sr) * steep;
        // the mountain's beds run through every wall of a face, dipping a little: bands of paler and darker stone a
        // few metres thick with a dark parting between them, read from the world and not from the wall, so a face
        // built of many walls is one face (cliffs, pass 3)
        float dipY = vWorld.y + vWorld.x * 0.11 + vWorld.z * 0.05 + (sM.r - 0.5) * 1.4;
        float bedT = texture2D(uSoilTex, vec2(dipY * 0.047, 0.37)).g;
        float part = 1.0 - smoothstep(0.0, 0.07, abs(fract(dipY * 0.31 + bedT * 0.9) - 0.5));
        // (granite is not bedded: a quarter of the bands, no partings)
        alb *= mix(1.0, mix(0.8, 1.16, smoothstep(0.3, 0.7, bedT)), steep * (0.8 - 0.6 * uGranite));
        // (near the eye the second joints are the beds' splits, so the partings give way to them)
        alb *= 1.0 - 0.3 * part * steep * (1.0 - uGranite) * (1.0 - fk);
        // and under the Veil the wall is wet through: dark, and where it is wettest the stone shines
        vec2 fl = uWetFoot.xz - uWetTop.xz;
        float ft = clamp(dot(vWorld.xz - uWetTop.xz, fl) / max(dot(fl, fl), 1e-3), 0.0, 1.0);
        float fd = length(vWorld.xz - (uWetTop.xz + fl * ft));
        float wet = (1.0 - smoothstep(2.5, 9.0, fd + (sM.r - 0.5) * 4.0)) * (1.0 - smoothstep(uWetTop.y, uWetTop.y + 2.0, vWorld.y));
        // (in the spray the streaks run close and dark: the stone between them only damp)
        float wetK = max(wet * mix(0.55, 1.0, smoothstep(0.35, 0.6, sr)), streak * 0.45);
        alb = mix(alb, alb * vec3(0.26, 0.29, 0.28), wetK);
        // green-black where it never dries, at the edge of the spray
        alb = mix(alb, hex(34., 44., 34.), wet * smoothstep(0.3, 0.7, sF.r) * 0.45);
        // the snow a build carries (its colour's a: 0 snow, 1 bare; only the Snow Crag's has any): it lies whole where
        // it is deep and breaks up where it thins, white where the sky sees it and blue in its hollows
        float lies = 1.0 - vColor.a;
        float snowK = smoothstep(0.3, 0.62, lies + (sF.r - 0.5) * 0.3 * step(lies, 0.97));
        alb = mix(alb, mix(hex(206., 220., 242.), hex(248., 250., 254.), smoothstep(0.3, 0.9, vColor.r) * (0.5 + 0.5 * smoothstep(0.25, 0.7, sM.r))), snowK);
        // the stone's grain: the fine read's height as relief, on the desktop's tier only (snow lies smooth
        // but for the wind's crust on it, broad and shallow)
        // (the bedded stone's relief is its second joints' leans, and only a broad swell from the mottle: the soil
        // tile's height, its pebbles and the steps of its bytes, read on a face as dents and contour lines)
        float rough = mix(0.0, sF.g * 0.03 + sM.g * 0.08, uGranite);
        float grain = (rough * (1.0 - snowK) * (1.0 - 0.6 * uGranite) + sM.r * 0.035 * snowK) * uDetail;
        vec3 Nm = nrmHeight(N, vWorld, grain, 1.0);
        Nm = normalize(Nm + jN * (1.0 - snowK));
        Surface s = surface(alb, Nm);
        s.shadow = cloudShadow(vWorld) * sunShadow(vWorld + N * 0.06, dot(N, uSunDir));
        s.ao = mix(0.35, 1.0, vColor.r) * (1.0 - 0.55 * jDark);
        // dry rock 0.9; moss a touch softer; old snow 0.6
        s.rough = mix(mix(mix(0.9, 0.95, moss), 0.38, wet * (0.6 + 0.4 * streak)), 0.6, snowK);
        vec3 col = lightSurface(s, vWorld);
        gl_FragColor = vec4(applyHaze(col, vWorld), 1.0);
      }`,
  });
}

/** One rock where it stands: as the flora's scatter takes it (sx across, sy up). */
export interface RockInst {
  x: number;
  y: number;
  z: number;
  rot: number;
  sx: number;
  sy: number;
  tilt: number;
}

/**
 * The outcrops (the bible 5.6): on the zone's rock walls, runs of two to four blocks standing out of the face along
 * its contour, their beds on one dip, the lowest sunk into the slope. Only where the face is steep (over about 36
 * degrees) and is rock, off the crests (5.8: the ground a few metres either side across the run must not fall away,
 * or a block hangs like a claw), and away from the roads and the places people stand.
 * Returns the blocks by kind (block, boulder, slab) and a collider for each.
 */
export function outcrops(zone: Zone, keepOut: (x: number, z: number) => boolean): { insts: RockInst[][]; solids: Array<{ x: number; y: number; z: number; r: number; h: number }> } {
  const insts: RockInst[][] = [[], [], []];
  const solids: Array<{ x: number; y: number; z: number; r: number; h: number }> = [];
  const s = newSurface();
  const step = 9;
  const lim = 300;
  for (let z = -lim; z < lim; z += step) {
    for (let x = -lim; x < lim; x += step) {
      const ix = Math.round(x / step);
      const iz = Math.round(z / step);
      const jx = x + (hash2(ix, iz, 301) - 0.5) * step * 0.8;
      const jz = z + (hash2(ix, iz, 302) - 0.5) * step * 0.8;
      const slope = zone.slopeAt(jx, jz);
      if (slope < 0.72 || slope > 3.2) continue;
      zone.surfaceAt(jx, jz, s);
      if (s.rock < 0.45) continue;
      if (hash2(ix, iz, 303) > 0.55) continue;
      if (keepOut(jx, jz)) continue;
      // the fall line and the contour
      const e = 1.5;
      const gx = (zone.heightAt(jx + e, jz) - zone.heightAt(jx - e, jz)) / (2 * e);
      const gz = (zone.heightAt(jx, jz + e) - zone.heightAt(jx, jz - e)) / (2 * e);
      const gl = Math.hypot(gx, gz) || 1;
      const dx = gx / gl;
      const dz = gz / gl;
      const cx = -dz;
      const cz = dx;
      // off the crests: along the run the ground keeps its line (5.8)
      let bent = false;
      for (const d of [3, 6, 9]) {
        const h0 = zone.heightAt(jx, jz);
        const curve = zone.heightAt(jx + cx * d, jz + cz * d) + zone.heightAt(jx - cx * d, jz - cz * d) - 2 * h0;
        if (Math.abs(curve) > 2.4) bent = true;
        // and not on a crest across it either: the ground above must stand over this place
        if (zone.heightAt(jx + dx * d, jz + dz * d) < h0 + d * 0.4) bent = true;
      }
      if (bent) continue;
      const n = 2 + Math.floor(hash2(ix, iz, 304) * 3);
      const heading = Math.atan2(cx, cz);
      let along = -((n - 1) / 2) * 3.6;
      for (let k = 0; k < n; k++) {
        // (a third missing, so a run is broken rock and not a wall laid along the hill)
        if (hash2(ix * 7 + k, iz, 305) < 0.33) {
          along += 3.6;
          continue;
        }
        const w = 1.4 + hash2(ix + k, iz, 306) * 1.3;
        const h = 3.2 + hash2(ix, iz + k, 307) * 2.0;
        const bx = jx + cx * along;
        const bz = jz + cz * along;
        if (keepOut(bx, bz)) {
          along += w * 2.3;
          continue;
        }
        // standing out of the face: its back in the hill, its foot a little below the ground at its front
        const fx = bx - dx * w * 0.35;
        const fz = bz - dz * w * 0.35;
        const y = zone.heightAt(fx - dx * w, fz - dz * w);
        const kind = hash2(ix + k, iz + k, 308) < 0.6 ? 1 : hash2(ix + k, iz + k, 309) < 0.5 ? 0 : 2;
        // half buried in the slope, leaning its own way, so it crops out of the hill and is not stacked on it
        const sink = 0.4 + h * (0.25 + hash2(ix + k, iz, 313) * 0.2);
        insts[kind].push({ x: fx, y: y - sink, z: fz, rot: heading + (hash2(ix + k, iz, 310) - 0.5) * 0.6, sx: w, sy: h, tilt: 0.08 + hash2(ix + k, iz, 314) * 0.17 });
        solids.push({ x: fx, y, z: fz, r: w * 0.85, h });
        // a second course on some, stepped back into the hill
        if (hash2(ix + k, iz, 311) < 0.25) {
          const y2 = zone.heightAt(bx + dx * w * 0.6, bz + dz * w * 0.6);
          insts[1].push({ x: bx + dx * w * 0.7, y: Math.max(y2, y + h * 0.7) - h * 0.45, z: bz + dz * w * 0.7, rot: heading + (hash2(ix + k, iz, 312) - 0.5) * 0.4, sx: w * 0.85, sy: h * 0.8, tilt: 0.05 });
        }
        along += w * 2.0 + 0.2;
      }
    }
  }
  return { insts, solids };
}
