// Uniforms shared (by reference) by every material in the game.
import * as THREE from 'three';

export const MAX_LIGHTS = 4;

export const G = {
  uTime: { value: 0 },
  /** Clear first light reaching the landscape, including the fade into rain or a cavern. */
  uDawn: { value: 0 },
  uCloudLit: { value: new THREE.Color() },
  uCloudShade: { value: new THREE.Color() },
  uCloudCover: { value: 0.4 },
  uCloudVeil: { value: 0 },
  /** Direct western light through clear air as the sun nears the horizon. */
  uAfterglow: { value: 0 },
  uEveningShelter: { value: null as THREE.Texture | null },
  uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3).normalize() },
  uSunColor: { value: new THREE.Color(1, 0.9, 0.7) },
  uSkyColor: { value: new THREE.Color(0.4, 0.5, 0.7) },
  uGroundColor: { value: new THREE.Color(0.2, 0.25, 0.2) },
  uFogColor: { value: new THREE.Color(0.6, 0.7, 0.8) },
  uFogSun: { value: new THREE.Color(1, 0.8, 0.6) },
  /** x: distance density, y: mist strength in unwoken land, z: Mistfall 0..1, w: rain wetness 0..1 */
  uFog: { value: new THREE.Vector4(0.0015, 1, 0, 0) },
  /** cave ambient colour (rgb) */
  uCaveAmb: { value: new THREE.Color(0.05, 0.08, 0.1) },
  uCaveFog: { value: new THREE.Color(0.01, 0.03, 0.04) },
  uCameraCave: { value: 0 },
  uCaveVolume: { value: null as THREE.DataTexture | null },
  uCamPos: { value: new THREE.Vector3() },
  uShadowMap: { value: null as THREE.Texture | null },
  uShadowMatrix: { value: new THREE.Matrix4() },
  /** x: texel size, y: strength, z: fade start (m), w: fade end (m) */
  uShadow: { value: new THREE.Vector4(1 / 2048, 1, 60, 75) },
  /** Alpha stores how awake the land above is. */
  uWorldTex: { value: null as THREE.Texture | null },
  /** RGB indirect light below the hills, sampled above the local cave floor. */
  uCaveLightTex: { value: null as THREE.Data3DTexture | null },
  /** r: surface height, g: blurred surface height, b: hollowness (mist pools here) */
  uHeightTex: { value: null as THREE.Texture | null },
  /** Rooted meadow shade and the grassy skirt below each planted copse. */
  uCopseTex: { value: null as THREE.Texture | null },
  uNoiseTex: { value: null as THREE.Texture | null },
  /** rgb: lamp and fire light lying on the surface (x2), world/lampmap.ts */
  uLampTex: { value: null as THREE.Texture | null },
  /** World position and irradiance of the strongest fixed lamp at each point of wet ground. */
  uWetLampTex: { value: null as THREE.Texture | null },
  /** x: how much lamps count now (1 by night, little by day) */
  uLamp: { value: new THREE.Vector4(0, 0, 0, 0) },
  uLightPos: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector4(0, -999, 0, 1)) },
  uLightCol: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Color(0, 0, 0)) },
  /** The eight nearest bodies that stand on the ground (render/contact.ts). xy: where (x, z), z: reach, w: strength. Grass darkens under them. */
  uBodies: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 0)) },
  /** xyz: player position, w: unused */
  uPlayer: { value: new THREE.Vector4() },
  /** xy: wind direction, z: strength, w: gust phase */
  uWind: { value: new THREE.Vector4(0.8, 0.6, 1, 0) },
  /** a front of first light walking over the land. xy: where it started (x, z), z: how far it has come (m), w: strength */
  uWave: { value: new THREE.Vector4(0, 0, 0, 0) },
};

export type Globals = typeof G;

/** Per-frame dynamic point lights (the flame you carry, bursts, lanterns close by). */
export class LightPool {
  private n = 0;
  begin(): void { this.n = 0; }
  add(x: number, y: number, z: number, radius: number, r: number, g: number, b: number): void {
    if (this.n >= MAX_LIGHTS) return;
    G.uLightPos.value[this.n].set(x, y, z, radius);
    G.uLightCol.value[this.n].setRGB(r, g, b);
    this.n++;
  }
  end(): void {
    for (let i = this.n; i < MAX_LIGHTS; i++) { G.uLightPos.value[i].set(0, -999, 0, 1); G.uLightCol.value[i].setRGB(0, 0, 0); }
  }
}
