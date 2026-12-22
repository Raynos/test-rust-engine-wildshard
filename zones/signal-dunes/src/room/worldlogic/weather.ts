// A local desert day continues underneath authored light and weather.
import { G } from '../core/g.ts';
import { GLASS_CONDUCTOR_TIP } from '../world/spireAccess.ts';
import { QUEST_SITES } from './sites.ts';
import { MOODS, setMood } from '../render/atmosphere.ts';
import type { Mood } from '../render/atmosphere.ts';

export type WeatherKind = 'clear' | 'wind' | 'storm' | 'lightning';
type SkyKey = 'dawn' | 'noon' | 'golden' | 'dusk' | 'night' | 'boss' | 'storm';
type Conditions = { kind: WeatherKind; intensity: number };
const MOOD_KEY = 'worldlogic';
export const DAY_SECONDS = 36 * 60;
const CLEAR = { kind: 'clear', intensity: 0 } as const;
const SKY: readonly [hour: number, key: SkyKey][] = [
  [0, 'night'], [4.6, 'night'], [6, 'dawn'], [9.2, 'noon'], [14.2, 'noon'], [17.1, 'golden'], [18.7, 'dusk'], [20.4, 'night'], [24, 'night'],
];
const MOOD_NAMES: Record<string, SkyKey | null> = { day: null, dread: 'boss', dawn: 'dawn', night: 'night', dusk: 'dusk', noon: 'noon', golden: 'golden', storm: 'storm', boss: 'boss' };

export function clockMood(hour: number): { from: SkyKey; to: SkyKey; fraction: number } {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 1; i < SKY.length; i++) {
    const next = SKY[i], last = SKY[i - 1];
    if (h > next[0]) continue;
    const a = (h - last[0]) / (next[0] - last[0]);
    return { from: last[1], to: next[1], fraction: a * a * (3 - 2 * a) };
  }
  return { from: 'night', to: 'night', fraction: 0 };
}

export class Weather {
  kind: WeatherKind = 'clear';
  intensity = 0;
  override: SkyKey | null = null;
  /** Pinned scene lighting for the media kit. Never part of the save. */
  preview: { mood: SkyKey; kind: WeatherKind; intensity: number } | null = null;
  base: SkyKey = 'dawn';
  hour = 6;
  /** Normalized lamp demand. Residents take shelter or switch work by `shift`. */
  night = 0;
  get shift(): 'morning' | 'heat' | 'evening' | 'night' {
    if (this.night > 0.55) return 'night';
    if (this.hour >= 10.5 && this.hour < 15) return 'heat';
    if (this.hour >= 15) return 'evening';
    return 'morning';
  }
  private readonly mix: Mood;
  private readonly clock: Mood;
  private story: Conditions = CLEAR;
  private event: Conditions = CLEAR;
  private scene: { key: SkyKey; seconds: number } | null = null;
  private emitting = false;
  private strikeT = 3;
  private stepT = 0;
  private announced = '';
  private offs: (() => void)[] = [];
  strikeSite: { x: number; z: number } | null = null;

  constructor() {
    this.mix = structuredClone(MOODS.golden);
    this.clock = structuredClone(MOODS.golden);
    MOODS[MOOD_KEY] = this.mix;
    const ev = G.events;
    if (ev) {
      this.offs.push(ev.on('world:weather', (p) => { if (!this.emitting) this.set(p.kind, p.intensity); }));
      this.offs.push(ev.on('world:timeOfDay', (p) => {
        if (this.emitting) return;
        this.override = MOOD_NAMES[p.mood] ?? null;
        this.apply(10);
      }));
      this.offs.push(ev.on('quest:step', () => this.apply(8)));
      this.offs.push(ev.on('quest:completed', () => this.apply(8)));
      this.offs.push(ev.on('story:flag', ({ flag }) => {
        if (flag === 'sleeper_awake' || flag === 'sleeper_defeated' || flag === 'game_complete') this.apply(8);
      }));
    }
    this.apply(0);
  }

  dispose(): void {
    for (const off of this.offs) off();
    this.offs.length = 0;
  }

  lock(key: SkyKey, seconds: number): void {
    this.scene = { key, seconds };
    this.apply(3);
  }

  set(kind: WeatherKind, intensity: number, blend = 8): void {
    this.story = conditions({ kind, intensity });
    this.apply(blend);
  }

  setEvent(kind: WeatherKind, intensity: number): void {
    this.event = conditions({ kind, intensity });
    this.apply(8);
  }

  apply(seconds = 8): void {
    const story = G.story;
    const early = G.quests?.currentStep('main_01_dead_air')?.id;
    const vigil = G.quests?.currentStep('side_vigil')?.id;
    const armed = !!story?.has?.('sleeper_awake') && !story?.has?.('sleeper_defeated');
    const dawn = !!story?.has?.('sleeper_defeated') && !story?.has?.('game_complete');
    const storyNight = vigil === 'hold' || vigil === 'breath' || vigil === 'dawn';
    const firstRoad = early === 'wreck' || early === 'imra' || early === 'first_sight';
    const lock = this.preview?.mood ?? (armed ? 'boss' : dawn ? 'dawn' : storyNight ? 'night' : firstRoad ? 'dawn' : this.scene?.key);
    const override = this.override === 'boss' || this.override === 'dawn' || this.override === 'night' ? null : this.override;
    const cycle = clockMood(this.hour);
    this.base = lock ?? override ?? (cycle.fraction < 0.5 ? cycle.from : cycle.to);
    const k = lock || override ? MOODS[this.base] : this.clock;
    if (!lock && !override) blendMood(this.clock, MOODS[cycle.from], MOODS[cycle.to], cycle.fraction);
    const inGlassScene = ['cores', 'rig', 'conductors', 'strike'].includes(G.quests?.currentStep('main_06_third_voice')?.id ?? '');
    const condition = this.preview ? conditions(this.preview) : armed ? { kind: 'storm', intensity: 0.5 } as const
      : dawn || storyNight || firstRoad ? CLEAR
      : inGlassScene ? { kind: 'lightning', intensity: 0.8 } as const
      : this.event.kind !== 'clear' && !G.happenings?.frozen ? this.event
      : this.story.kind === 'lightning' || this.story.kind === 'storm' ? CLEAR : this.story;
    const i = condition.intensity;
    const mix = condition.kind === 'storm' ? i : condition.kind === 'lightning' ? 0.55 * i : condition.kind === 'wind' ? 0.12 * i : 0;
    blendMood(this.mix, k, MOODS.storm, mix);
    // Grit stays low in the Sleeper's storm. Keep distant stone and the
    // four spires visible in the light above it as the horizon changes.
    if (armed && !this.preview) this.mix.fogDensity *= .55;
    if (condition.kind === 'wind') this.mix.wind = Math.max(k.wind, 0.4 + 0.6 * i);
    if (condition.kind === 'lightning') this.mix.wind = Math.max(this.mix.wind, 0.6);
    this.night = k.stars;
    const changed = condition.kind !== this.kind || Math.abs(i - this.intensity) > 0.01;
    const label = this.base !== this.announced;
    if (condition.kind === 'lightning' && this.kind !== 'lightning') this.strikeT = 1.5;
    this.kind = condition.kind;
    this.intensity = i;
    const first = this.announced === '';
    this.announced = this.base;
    if (label || changed || seconds === 0) setMood(MOOD_KEY, first ? 0 : seconds);
    if ((changed || label) && !first) {
      this.emitting = true;
      try {
        if (changed) G.events?.emit('world:weather', { kind: this.kind, intensity: this.intensity });
        if (label) G.events?.emit('world:timeOfDay', { mood: this.base });
      } finally { this.emitting = false; }
    }
  }

  update(dt: number): void {
    this.hour = (this.hour + dt * (24 / DAY_SECONDS)) % 24;
    if (this.scene) {
      this.scene.seconds -= dt;
      if (this.scene.seconds <= 0) { this.scene = null; this.apply(8); }
    }
    this.stepT -= dt;
    if (this.stepT <= 0) { this.stepT = 0.5; this.apply(6); }
    if (this.kind !== 'lightning' || this.intensity <= 0) return;
    this.strikeT -= dt;
    if (this.strikeT > 0) return;
    this.strikeT = (3 + Math.random() * 6) / (0.5 + this.intensity);
    const p = G.motor?.pos;
    if (!p) return;
    const site = this.strikeSite;
    const near = Math.random() < 0.35 * this.intensity;
    const a = Math.random() * Math.PI * 2;
    const r = site ? 8 + Math.random() * 23 : near ? 28 + Math.random() * 28 : 80 + Math.random() * 140;
    this.strike((site?.x ?? p.x) + Math.sin(a) * r, (site?.z ?? p.z) + Math.cos(a) * r, near);
  }

  strike(x: number, z: number, near: boolean): void {
    const y = G.terrain?.heightAt?.(x, z) ?? 0;
    const ev = G.events;
    if (!ev) return;
    const rod=QUEST_SITES.some(p=>p.kind==='spire_conductor'&&x===p.x&&z===p.z);
    const contact=y+(rod?GLASS_CONDUCTOR_TIP:.12);
    ev.emit('fx:spawn',{kind:'sky_fork',x,y:contact,z});
    ev.emit('fx:spawn', { kind: 'spark', x, y: rod?contact:y+1, z, scale: 6, color: 0xcfe6ff });
    ev.emit('fx:spawn', { kind: 'shock', x, y, z, scale: near ? 1.6 : 1 });
    if (near) ev.emit('camera:shake', { amount: 0.25, duration: 0.4, x, y, z });
    this.emitting = true;
    try { ev.emit('world:weather', { kind: 'lightning', intensity: near ? 0.9 : 0.35 }); }
    finally { this.emitting = false; }
  }

  serialize(): unknown {
    return { hour: this.hour, story: this.story };
  }

  deserialize(data: unknown): void {
    const d = data as { hour?: number; story?: Conditions; kind?: WeatherKind; intensity?: number } | null;
    this.story = conditions(d?.story ?? d);
    this.event = CLEAR;
    this.scene = null;
    this.override = null;
    this.hour = Number.isFinite(d?.hour) ? ((d!.hour! % 24) + 24) % 24 : 6;
    this.announced = '';
    this.apply(0);
  }

  reset(): void { this.deserialize(null); }
}

function conditions(data: { kind?: WeatherKind; intensity?: number } | null): Conditions {
  const k = data?.kind;
  return { kind: k === 'wind' || k === 'storm' || k === 'lightning' ? k : 'clear', intensity: Math.max(0, Math.min(1, Number(data?.intensity) || 0)) };
}

const L = (a: number, b: number, t: number) => a + (b - a) * t;
const L3 = (o: [number, number, number], a: [number, number, number], b: [number, number, number], t: number) => {
  o[0] = L(a[0], b[0], t);
  o[1] = L(a[1], b[1], t);
  o[2] = L(a[2], b[2], t);
};

function blendMood(o: Mood, a: Mood, b: Mood, t: number): void {
  let dAz = b.sunAz - a.sunAz;
  while (dAz > Math.PI) dAz -= Math.PI * 2;
  while (dAz < -Math.PI) dAz += Math.PI * 2;
  o.sunAz = a.sunAz + dAz * t;
  o.sunEl = L(a.sunEl, b.sunEl, t);
  L3(o.sun, a.sun, b.sun, t);
  o.sunIntensity = L(a.sunIntensity, b.sunIntensity, t);
  L3(o.zenith, a.zenith, b.zenith, t);
  L3(o.horizon, a.horizon, b.horizon, t);
  L3(o.fog, a.fog, b.fog, t);
  L3(o.fogSun, a.fogSun, b.fogSun, t);
  o.fogDensity = L(a.fogDensity, b.fogDensity, t);
  L3(o.ambSky, a.ambSky, b.ambSky, t);
  L3(o.ambGround, a.ambGround, b.ambGround, t);
  o.exposure = L(a.exposure, b.exposure, t);
  o.saturation = L(a.saturation, b.saturation, t);
  o.contrast = L(a.contrast, b.contrast, t);
  L3(o.tint, a.tint, b.tint, t);
  o.bloom = L(a.bloom, b.bloom, t);
  o.stars = L(a.stars, b.stars, t);
  o.wind = L(a.wind, b.wind, t);
  o.storm = L(a.storm, b.storm, t);
}
