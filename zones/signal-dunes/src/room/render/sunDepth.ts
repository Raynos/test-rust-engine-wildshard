// Directional shadow beyond the character camera. The town and bedrock are static. The
// mountain can walk, so only its palette is redrawn during a step, even during the reveal.
import * as THREE from 'three';
import { plateauGeometry } from './plateau.ts';
import { oldLight, replaceChunk } from './air.ts';
import { PIECE_PARS } from './stoneBatch.ts';
import type { StoneBatch } from './stoneBatch.ts';
import { G } from '../core/g.ts';

const options = new URLSearchParams(globalThis.location?.search);
export const farLight = !oldLight && options.get('shadows') !== 'near';
const mountainLight = options.get('shadows') !== 'static';
const landLight = options.get('shadows') !== 'mountain';
export const SUN_UNIFORMS = {
  uFarLight: {value:new THREE.Matrix4()},
  uPeakLight: {value:new THREE.Matrix4()},
  uFarTexel: {value:new THREE.Vector4()},
  uPeakTexel: {value:new THREE.Vector4()},
  uFarDepth: {value:null as THREE.DepthTexture|null},
  uPeakDepth: {value:null as THREE.DepthTexture|null}
};
export const SUN_PARS = !farLight ? /* glsl */ `
float surfaceShadow(vec3 wp, vec3 n, float ground) { return terrainShadow(wp,ground); }
float objectShadow(vec3 wp, vec3 n) { return terrainShadow(wp,wp.y-.4); }
` : /* glsl */ `
uniform mat4 uFarLight;
uniform mat4 uPeakLight;
uniform highp sampler2DShadow uFarDepth;
uniform highp sampler2DShadow uPeakDepth;
uniform vec4 uFarTexel;
uniform vec4 uPeakTexel;
uniform highp sampler2D uHeightTex;

float sunPCF(highp sampler2DShadow depth, mat4 light, vec4 texel, vec3 wp, vec3 normal) {
  if (texel.w == 0.) return 1.;
  // Displace grazing receivers along the normal in world units before projection.
  float grazing = 1. - abs(dot(uSunDir,normal));
  vec3 coord = .5 + .5*(light*vec4(wp+normal*texel.y*(.4+.9*grazing),1.)).xyz;
  if (any(greaterThan(abs(coord-.5),vec3(.499)))) return 1.;
  coord.z -= texel.z;
  vec2 t = vec2(texel.x*.6,texel.x*.29);
  return (texture(depth,coord+vec3(t,0.)) + texture(depth,coord-vec3(t,0.))
    + texture(depth,coord+vec3(t.y,-t.x,0.)) + texture(depth,coord+vec3(-t.y,t.x,0.)))*.25;
}
float surfaceShadow(vec3 wp, vec3 n, float ground) {
  if (uUnderground>.99) return 1.;
  float terrain = terrainShadow(wp,ground);
  float land = sunPCF(uFarDepth,uFarLight,uFarTexel,wp,n);
  float mountain = sunPCF(uPeakDepth,uPeakLight,uPeakTexel,wp,n);
  return min(terrain,min(land,mountain));
}
float objectShadow(vec3 wp, vec3 n) {
  ivec2 dim = textureSize(uHeightTex,0) - ivec2(1);
  ivec2 cell = clamp(ivec2((wp.xz*.002+.5)*vec2(dim)+.5),ivec2(0),dim);
  return surfaceShadow(wp,n,texelFetch(uHeightTex,cell,0).r);
}
`;

// Use Three's own direct lighting path. Combining the two visibilities here leaves point
// lights, emissive parts, bounce and sky untouched, including inside a lantern-lit room.
export function directLightChunk() {
  const chunk = THREE.ShaderChunk.lights_fragment_begin;
  const lines = chunk.split('\n');
  const line = lines.find(x=>x.includes('directLight.color *=') && x.includes('getShadow( directionalShadowMap'));
  if (!line) throw Error('Directional light patch needs a new anchor');
  const expr = line.slice(line.indexOf('*=')+2,line.lastIndexOf(';')).trim();
  return /* glsl */ `
    float sdVisibility = 1.;
    #ifdef USE_FOG
      sdVisibility = objectShadow(vAtmoWorld,normalize((vec4(normal,0.) * viewMatrix).xyz));
    #endif
    ${replaceChunk(chunk,line,'directLight.color *= min(sdVisibility, '+expr+');\n#else\n directLight.color *= sdVisibility;')}
  `;
}

const up = new THREE.Vector3(0,1,0);
const xAxis = new THREE.Vector3(), yAxis = new THREE.Vector3();
export function snapLight(centre: THREE.Vector3, light: THREE.Vector3, unit: number, out: THREE.Vector3) {
  if (Math.abs(light.y) > .9999) xAxis.set(1,0,0);
  else xAxis.crossVectors(up,light).normalize();
  yAxis.crossVectors(light,xAxis).normalize();
  const x = centre.dot(xAxis), y = centre.dot(yAxis);
  return out.copy(centre)
    .addScaledVector(xAxis,Math.round(x/unit)*unit-x)
    .addScaledVector(yAxis,Math.round(y/unit)*unit-y);
}

function depthMaterial(batch?: StoneBatch) {
  const vert = batch ? PIECE_PARS + /* glsl */ `
    void main() {
      mat4 piece = stoneTransform();
      if (piece[3].w == 0.) { gl_Position = vec4(2.,2.,2.,1.); return; }
      gl_Position = projectionMatrix * modelViewMatrix * piece * vec4(position,1.);
    }
  ` : 'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
  return new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: 'void main(){ gl_FragColor=vec4(0.); }',
    uniforms: batch ? {uPieceMatrices:{value:batch.texture}} : {},
    colorWrite:false, depthWrite:true, fog:false, side:THREE.DoubleSide,
    polygonOffset:true, polygonOffsetFactor:1.1, polygonOffsetUnits:4,
  });
}

class SunView {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.OrthographicCamera;
  readonly target: THREE.WebGLRenderTarget;
  readonly centre = new THREE.Vector3();
  private prev = new THREE.Vector3(0,-1,0);
  private snaps = new THREE.Vector3();
  private unit: number;
  private lastVersion = -1;
  updates = 0;

  private light: THREE.Matrix4;
  constructor(size: number, span: number, name: string, light: THREE.Matrix4,
    step: THREE.Vector4, active: boolean) { this.light = light;
    this.camera = new THREE.OrthographicCamera(-span/2,span/2,span/2,-span/2,1,1025);
    const depth = new THREE.DepthTexture(size,size,THREE.UnsignedIntType);
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    depth.name = name;
    this.target = new THREE.WebGLRenderTarget(size,size,{
      depthTexture:depth,format:THREE.RedFormat,type:THREE.UnsignedByteType,
      minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,
    });
    this.target.texture.name = name;
    this.unit = span/size;
    step.set(1/size, this.unit, this.unit*.36/1024, active?1:0);
  }

  draw(sun: THREE.Vector3, version: number) {
    if (sun.dot(this.prev)>.999996 && version === this.lastVersion) return;
    this.prev.copy(sun);
    this.lastVersion = version;
    this.updates++;
    const cam = this.camera;
    snapLight(this.centre,sun,this.unit,this.snaps);
    cam.position.copy(this.snaps).addScaledVector(sun,513);
    cam.lookAt(this.snaps);
    cam.updateMatrixWorld();
    this.light.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    const r = G.renderer, dest = r.getRenderTarget();
    r.setRenderTarget(this.target);
    r.clear(false,true,false);
    r.render(this.scene,cam);
    r.setRenderTarget(dest);
  }
}

export class SunDepth {
  private land?: SunView;
  private plateau?: THREE.BufferGeometry;
  private peak?: SunView;
  private layout = 0;
  private built = false;
  private followers: {source:StoneBatch; proxy:THREE.Mesh}[] = [];
  get counts() { return [this.land?.updates??0,this.peak?.updates??0]; }

  invalidate() { this.built = false; this.layout++; }

  private build() {
    const u = SUN_UNIFORMS;
    const tier = G.quality.tier;
    const size = [1024,1536,2048,4096][tier];
    const active = G.quality.shadows && landLight;
    const follow = G.quality.shadows && mountainLight;
    const land = this.land ??= new SunView(active?size:4,724,'sun • plateau',u.uFarLight.value,u.uFarTexel.value,active);
    const peak = this.peak ??= new SunView(follow?size/2:4,268,'sun • Sleeper',u.uPeakLight.value,u.uPeakTexel.value,follow);
    u.uFarDepth.value = land.target.depthTexture;
    u.uPeakDepth.value = peak.target.depthTexture;
    land.scene.clear();
    peak.scene.clear();
    this.followers.length = 0;
    land.centre.set(0,42,0);
    const mat = depthMaterial();
    const compact = tier <= 2 && options.get('shadows') !== 'full' &&
      !['all','plateau'].includes(options.get('nocull')??'');
    this.plateau?.dispose();
    this.plateau=undefined;
    const fixed:THREE.Mesh[]=[];
    if (active) G.scene.traverseVisible(o=>{
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.userData.sunCaster) return;
      m.updateWorldMatrix(true,false);
      if (compact) { fixed.push(m); return; }
      const proxy = new THREE.Mesh(m.geometry,mat);
      proxy.matrixAutoUpdate = false;
      proxy.matrix.copy(m.matrixWorld);
      proxy.name = m.name;
      land.scene.add(proxy);
    });
    if(fixed.length) {
      this.plateau=plateauGeometry(fixed,u.uFarTexel.value.y);
      if(this.plateau) {
        const proxy=new THREE.Mesh(this.plateau,mat);
        proxy.matrixAutoUpdate=false;
        proxy.name='plateau';
        land.scene.add(proxy);
      }
    }
    if (follow) for (const batch of G.sleeperRig.stone as StoneBatch[]) {
      const reduced = tier <= 2 && options.get('shadows') !== 'full';
      const proxy = new THREE.Mesh(reduced ? batch.shadow : batch.mesh.geometry,depthMaterial(batch));
      proxy.matrixAutoUpdate = false;
      proxy.name = batch.mesh.name;
      this.followers.push({source:batch,proxy});
      peak.scene.add(proxy);
    }
    this.built = true;
  }

  update(sun: THREE.Vector3) {
    if (!farLight) return;
    if (!this.built) this.build();
    this.land!.draw(sun,this.layout);
    const peak = this.peak!;
    const root = G.sleeperRig.root;
    peak.centre.copy(root.position);
    peak.centre.y += 54;
    let version = this.layout;
    for (const {source,proxy} of this.followers) {
      proxy.matrix.copy(source.mesh.matrixWorld);
      proxy.matrixWorldNeedsUpdate = true;
      proxy.visible = source.mesh.visible && root.visible;
      version += source.revision;
    }
    peak.draw(sun,version);
  }
}
