import * as THREE from 'three';
import type { Reflector } from 'three/addons/objects/Reflector.js';
import type { Game } from '../../cuts/types.ts';
import { addCaustics } from './caustics.ts';
import { boundWater } from './ssr.ts';
import { lightWater, liquidMat } from './energy.ts';

const WATER_LAYER = 6;

/** The coolant basin. Its water mirrors the yard by a march through the frame (gfx/ssr.ts); on the
 * high tiers an obliquely clipped planar probe of the surrounding machinery fills in what is off
 * screen. On the low tier the same water reflects the sky. */
export function vatWater(game: Game, x: number, y: number, z: number, width: number, depth: number, bedDepth: number) {
  const water = liquidMat(0, 0x547467, 0x28544f, undefined, bedDepth, [1.5, 0.5, 0.62]);
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), water);
  surface.name = 'Movers Run coolant';
  surface.rotation.x = -Math.PI / 2;
  surface.position.set(x,y,z);
  boundWater(surface);
  // (water is drawn over the finished frame, which it bends and mirrors: gfx/ssr.ts)
  game.renderer.frame.water.add(surface);
  addCaustics(x, z, width / 2, depth / 2, y, false, 0.8, bedDepth + 0.6);

  const bounds = new THREE.Box3(new THREE.Vector3(x-width/2-4,y-2,z-depth/2-5),
    new THREE.Vector3(x+width/2+4,y+13,z+depth/2+5));
  const box = new THREE.Box3(), clear = new THREE.Color();
  let probe: Reflector | undefined, loading: Promise<void> | undefined;
  let retryAfter = 0;
  async function prepare() {
    const { Reflector } = await import('three/addons/objects/Reflector.js');
    const mirror = new Reflector(surface.geometry, {textureWidth:256,textureHeight:256,multisample:0});
    const shader = mirror.material as THREE.ShaderMaterial;
    water.uniforms.textureMatrix = shader.uniforms.textureMatrix;
    water.uniforms.tDiffuse = shader.uniforms.tDiffuse;
    water.uniforms.uMirrorFade = {value:0};
    water.defines = {ENCLOSED_WATER:1};
    water.needsUpdate = true;
    shader.dispose();
    for (const object of game.chunks.group.children) {
      const geom = (object as THREE.Mesh).geometry;
      if (geom?.boundingBox && box.copy(geom.boundingBox).applyMatrix4(object.matrixWorld).intersectsBox(bounds))
        object.layers.enable(WATER_LAYER);
    }
    game.scene.traverse(o=>{if ((o as THREE.Light).isLight) o.layers.enable(WATER_LAYER);});
    mirror.getReflectionCamera(game.camera).layers.set(WATER_LAYER);
    probe = mirror;
  }
  surface.onBeforeRender = (renderer,_waterScene,camera,geometry,material,group) => {
    // (the surface is drawn from the water's own scene; what it mirrors is the world's)
    const scene = game.scene;
    if (camera !== game.camera) return;
    // The phone tier and the low tier do without the probe: on medium the water's own march through the
    // frame (gfx/ssr.ts) shows the yard, and the probe's second pass over it cost a fifth of the frame.
    // Above that the probe fills in what the march cannot see: whatever stands off screen.
    const tier = game.renderer.quality.name;
    const fade = tier === 'low' || tier === 'medium' ? 0 : 1-THREE.MathUtils.smoothstep(bounds.distanceToPoint(camera.position),36,64);
    if (!probe) {
      if (fade > 0 && performance.now() >= retryAfter) {
        loading ??= prepare().catch(()=>{
          retryAfter = performance.now() + 30000;
          loading = undefined;
        });
      }
      return;
    }
    water.uniforms.uMirrorFade.value = fade;
    if (fade <= 0) return;
    probe.matrixWorld.copy(surface.matrixWorld);
    const background = scene.background, alpha = renderer.getClearAlpha();
    renderer.getClearColor(clear);
    scene.background = null;
    renderer.setClearColor(0,0);
    surface.visible = false;
    try { probe.onBeforeRender(renderer,scene,camera,geometry,material,group); }
    finally {
      surface.visible = true;
      scene.background = background;
      renderer.setClearColor(clear,alpha);
    }
  };
  return {
    include(object: THREE.Object3D) { object.layers.enable(WATER_LAYER); },
    update() { lightWater(water,game.env); },
  };
}
