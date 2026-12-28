// What the game asks of the lighting: a lit material for a surface (`makeLit`,
// built by the render base, src/base/mat.ts), the point lights (street lamps,
// fires, muzzle flashes) that the base turns into real lights, the light on
// things held in first person, and the baked sky-visibility probe.
import * as THREE from 'three';

/** The baked sky-visibility probe volume: the terrain loads it, the base reads it (src/base/light.ts). */
export const lighting = {
  /** The height the sun reaches down to over each column, and the ground there (world/haze.ts). */
  uSunLine: { value: null as THREE.Texture | null },
  uSunLineO: { value: new THREE.Vector2() },
  uSunLineInv: { value: new THREE.Vector2(1, 1) },
  uProbe: { value: null as THREE.Texture | null },
  uProbeO: { value: new THREE.Vector3() },
  uProbeInv: { value: new THREE.Vector3(1, 1, 1) },
  /** The two mouths of the train's bore on the map (world/rail.ts): x, z and x, z. Its cold begins inside them. */
  uMouths: { value: new THREE.Vector4(1e6, 1e6, 1e6, 1e6) },
};

export interface LitOpts {
  /** Multiplies vertex colour. */
  color?: THREE.ColorRepresentation;
  /** Use the normal attribute instead of faceted normals. */
  smooth?: boolean;
  /** Albedo texture (sRGB), multiplied with the vertex colour; needs a uv attribute. */
  map?: THREE.Texture;
  /** Built things: timber takes a grain along each piece and masonry cracks (needs the builder's `grain` attribute). */
  grain?: boolean;
  /** Built, and it moves (a train car): it leaves the picture as built things do where it is in the camera's way. `grain` has this already. */
  lens?: boolean;
  /** Wrap lighting amount (soft terminator on characters / foliage). */
  wrap?: number;
  /** Back-light rim strength. */
  rim?: number;
  /** Sway in the wind: metres of travel at 1 m above the pivot. */
  wind?: number;
  /** Held at the eye in first person: lit by `hand`, no shadow-map lookups. */
  hand?: boolean;
  /** Extra uniform gloss on top of the per-vertex alpha. */
  gloss?: number;
  side?: THREE.Side;
  /** Baked sky visibility override (else read from the probe volume). */
  transparent?: boolean;
  /** Fixed emissive colour added on top (HDR). */
  emissive?: THREE.ColorRepresentation;
  emissiveStrength?: number;
  depthWrite?: boolean;
}

/**
 * The room nearest the camera that a body can walk into (world/places/rooms.ts sets it): a box in
 * the world, and how much of the sky's fill gets to its front and to its back. The probes stand ten
 * metres apart and know nothing of roofs. The base reads it (src/base/light.ts `roofed`).
 */
export const indoors = {
  mid: new THREE.Vector3(0, -9999, 0),
  half: new THREE.Vector3(),
  /** From its middle toward its front, over half its depth: its dot with an offset is -1 at the back wall, 1 at the door. */
  front: new THREE.Vector3(),
  /** x at the front, y at the back. */
  fill: new THREE.Vector2(1, 1),
  /** The colour of that light once it has been round the walls. */
  tint: new THREE.Vector3(1, 1, 1),
  /** What the sun is multiplied by in there: an eye used to a dim room sees a window's light on its floor as bright and gold. */
  beam: new THREE.Vector3(1, 1, 1),
};

/** Lighting for things held in first person, set by whoever owns the view model. */
export const hand = { sun: { value: 1 }, key: { value: new THREE.Vector3(0, 1, 0) } };

/**
 * Set by the render base when it starts (src/base/gfx.ts `installBase`): it
 * builds every lit surface. Without it (the unit tests, in node, where the
 * base cannot load) `makeLit` hands out a stand-in that holds the same handles.
 */
export const litBase: { make: ((opts: LitOpts) => THREE.Material) | null; thin: ((m: THREE.Material, on: boolean) => void) | null } = { make: null, thin: null };

/** Draw a body's material as thin as its `uOpacity` says (somebody in the lens's way), or whole again. */
export function thinLit(m: THREE.Material, on: boolean): void {
  if (litBase.thin && (m as { isNodeMaterial?: boolean }).isNodeMaterial) litBase.thin(m, on);
  else m.transparent = on;
}

/** A lit, faceted material. Vertex colours are albedo (alpha = gloss). */
export function makeLit(opts: LitOpts = {}): THREE.ShaderMaterial {
  if (litBase.make) return litBase.make(opts) as unknown as THREE.ShaderMaterial;
  return new THREE.ShaderMaterial({
    // the handles the game pokes (tint, flash, opacity), as the base's material has them
    uniforms: {
      uTint: { value: new THREE.Color(opts.color ?? 0xffffff) },
      uGloss: { value: opts.gloss ?? 0 },
      uEmissive: { value: new THREE.Color(opts.emissive ?? 0x000000).multiplyScalar(opts.emissiveStrength ?? 1) },
      uFlashCol: { value: new THREE.Color(3, 2.6, 2.2) },
      uFlash: { value: 0 },
      uOpacity: { value: 1 },
      uWrap: { value: opts.wrap ?? 0 },
      uRim: { value: opts.rim ?? 0 },
      uWind: { value: opts.wind ?? 0 },
    },
    vertexColors: true,
    side: opts.side ?? THREE.FrontSide,
    transparent: opts.transparent ?? false,
    depthWrite: opts.depthWrite ?? true,
  });
}

// ---------------------------------------------------------------- point lights

export interface PointLight {
  pos: THREE.Vector3;
  color: THREE.Color;
  radius: number;
  /** Multiplier, animated by flicker / fades. */
  intensity: number;
  /** Seconds left; Infinity for fixed lights. */
  ttl: number;
  life: number;
  flicker: number;
  /** Radius of the air glow relative to a street lantern. Zero for a fill without a wick. */
  haloScale?: number;
  priority: number;
  /** It goes about: a phone, which bakes its small lasting lamps where they stand, must not bake this one. */
  moves?: boolean;
  /** The one body whose edge it draws (its material's uniforms), whatever lamp hangs nearer; no other body takes an edge from it. */
  edges?: object;
}

/** A light added for no longer than this is a flash, seconds. */
const FLASH = 0.1;

/** The game's point lights; the base draws them (src/base/light.ts `Lamps`). */
class LightPool {
  readonly lights: PointLight[] = [];
  /** Raised by whoever turns a fixed lamp up or down: a phone has those baked, and bakes them again. */
  turned = 0;

  add(pos: THREE.Vector3, color: THREE.ColorRepresentation, radius: number, opts: Partial<PointLight> = {}): PointLight {
    const l: PointLight = {
      pos: pos.clone(),
      color: new THREE.Color(color),
      radius,
      intensity: 1,
      ttl: Infinity,
      life: 0,
      flicker: 0,
      priority: 0,
      ...opts,
    };
    if (l.ttl !== Infinity) l.life = l.ttl;
    this.lights.push(l);
    return l;
  }

  remove(l: PointLight): void {
    const i = this.lights.indexOf(l);
    if (i >= 0) this.lights.splice(i, 1);
  }

  /**
   * Age the short-lived lights and drop the spent ones. `real`: seconds on the clock on the wall. A flash
   * is a flash however slow the game runs: held by a duel's slow time it burnt whoever stood in it white
   * for half a second.
   */
  update(dt: number, _cam: THREE.Vector3, _time: number, real = dt): void {
    const ls = this.lights;
    for (let i = ls.length - 1; i >= 0; i--) {
      const l = ls[i]!;
      if (l.ttl !== Infinity) {
        l.ttl -= l.life <= FLASH ? Math.max(dt, real) : dt;
        if (l.ttl <= 0) ls.splice(i, 1);
      }
    }
  }
}

export const lights = new LightPool();
