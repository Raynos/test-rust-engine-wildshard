// What the game asks of the lighting: a lit material for a surface (`makeLit`,
// built by the render base, src/base/mat.ts), the point lights (street lamps,
// fires, muzzle flashes) that the base turns into real lights, the light on
// things held in first person, and the baked sky-visibility probe.
import * as THREE from 'three';

/** The baked sky-visibility probe volume: the terrain loads it, the base reads it (src/base/light.ts). */
export const lighting = {
  uProbe: { value: null as THREE.Texture | null },
  uProbeO: { value: new THREE.Vector3() },
  uProbeInv: { value: new THREE.Vector3(1, 1, 1) },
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

/** Lighting for things held in first person, set by whoever owns the view model. */
export const hand = { sun: { value: 1 }, key: { value: new THREE.Vector3(0, 1, 0) } };

/**
 * Set by the render base when it starts (src/base/gfx.ts `installBase`): it
 * builds every lit surface. Without it (the unit tests, in node, where the
 * base cannot load) `makeLit` hands out a stand-in that holds the same handles.
 */
export const litBase: { make: ((opts: LitOpts) => THREE.Material) | null } = { make: null };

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
  priority: number;
}

/** The game's point lights; the base draws them (src/base/light.ts `Lamps`). */
class LightPool {
  readonly lights: PointLight[] = [];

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

  /** Age the short-lived lights and drop the spent ones. */
  update(dt: number, _cam: THREE.Vector3, _time: number): void {
    const ls = this.lights;
    for (let i = ls.length - 1; i >= 0; i--) {
      const l = ls[i]!;
      if (l.ttl !== Infinity) {
        l.ttl -= dt;
        if (l.ttl <= 0) ls.splice(i, 1);
      }
    }
  }
}

export const lights = new LightPool();
