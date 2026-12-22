// The global game context. Filled in by main.ts during boot, in order. Import `G` anywhere.
// Fields are assigned once; do not replace them after boot.

import type * as THREE from 'three';
import type RAPIER from '@dimforge/rapier3d-compat';
import type { Events } from './events.ts';
import type { InputApi, AudioApi, PlayerMotorApi, CameraRigApi, VisualFactory, CombatApi } from '../../cuts/types.ts';
import type { TerrainData } from '../world/height.ts';
import type { ActorManager } from '../../cuts/types.ts';

export interface GameTime {
  /** Scaled seconds since boot (pauses with the game, slows in hit-stop / slow-mo). */
  now: number;
  /** Scaled delta for this frame, seconds. Clamped to 1/20. */
  dt: number;
  /** Unscaled delta. */
  rawDt: number;
  /** Unscaled seconds since boot. */
  real: number;
  /** Global time scale (1 = normal). Use `G.hitStop()` / `G.slowMo()` rather than writing this. */
  scale: number;
  frame: number;
}

export interface Quality {
  /** 0 = low, 1 = medium, 2 = high, 3 = ultra. */
  tier: number;
  /** Device pixel ratio actually used for the 3D canvas. */
  pixelRatio: number;
  isMobile: boolean;
  isTouch: boolean;
  shadows: boolean;
  bloom: boolean;
  /** Particle budget multiplier. */
  particles: number;
}

export interface Updatable {
  update(dt: number): void;
}

export interface GameContext {
  bootProgress?: (fraction: number, task: string) => void;
  titleActive?: boolean;
  canvas: HTMLCanvasElement;
  uiRoot: HTMLElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  RAPIER: typeof RAPIER;
  physics: RAPIER.World;
  events: Events;
  time: GameTime;
  quality: Quality;
  terrain: TerrainData;
  input: InputApi;
  audio: AudioApi;
  motor: PlayerMotorApi;
  cam: CameraRigApi;
  actors: ActorManager;
  /** Body factory for every creature (render side). */
  visuals: VisualFactory;
  combat: CombatApi;
  /** True while a modal UI panel / dialog / cutscene has taken gameplay input. */
  paused: boolean;
  /** Freeze gameplay for `seconds` of real time (impact frames). Stacks by max. */
  hitStop(seconds: number): void;
  /** Ease global time scale to `scale` for `seconds` of real time, then back. */
  slowMo(scale: number, seconds: number): void;
  /** Loosely-typed slots for systems added by later slices (rpg, quests, ui, vfx, world...). */
  [key: string]: any;
}

export const G = {} as GameContext;

// Expose for the automated playtest harness and for debugging from the console.
(globalThis as any).G = G;
