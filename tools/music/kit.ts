// The instruments of the pieces made for this world: plucked string, flute, pad, bell, glass, mallet, bass and hand
// percussion, with one echo and one room behind them. Made as the rooms make theirs (Mossgate's harp, flute and pad,
// Driftwood's marimba and glass), so the new pieces sit beside the rooms' music. Runs in a browser, on any context.

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'F#5' is 78. */
export function midi(name: string): number {
  const m = /^([A-G])(#|b)?(\d)$/.exec(name);
  if (!m) throw new Error(`not a note: ${name}`);
  return 12 * (Number(m[3]) + 1) + LETTER[m[1]!]! + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

export interface Note { bar: number; beat: number; beats: number; midi: number }
/** A tune, `A4:1.5 r:0.5 | ...`: the note and its beats, `r` for silence, `|` between bars. */
export function tune(text: string, beats: number): Note[] {
  return text.split('|').flatMap((line, bar) => {
    let beat = 0;
    const notes: Note[] = [];
    for (const word of line.trim().split(/\s+/)) {
      const [name, long] = word.split(':'), much = Number(long);
      if (!(much > 0)) throw new Error(`bar ${bar + 1}: ${word}`);
      if (name !== 'r') notes.push({ bar, beat, beats: much, midi: midi(name!) });
      beat += much;
    }
    if (Math.abs(beat - beats) > 1e-6) throw new Error(`bar ${bar + 1} has ${beat} beats, not ${beats}`);
    return notes;
  });
}
/** Chords, one for each bar: `G2 D3 B3 | ...`, the lowest first. */
export const chords = (text: string): number[][] => text.split('|').map((bar) => bar.trim().split(/\s+/).map(midi));

interface Play { pan?: number; wet?: number; echo?: number }

export class Kit {
  readonly rnd: () => number;
  private readonly made = new Map<string, AudioBuffer>();
  private readonly dry: GainNode;
  private readonly room: GainNode;
  private readonly echoIn: GainNode;
  readonly ctx: BaseAudioContext;

  /** `echo`: seconds between its repeats. */
  constructor(ctx: BaseAudioContext, out: AudioNode, o: { seed: number; room: number; echo: number }) {
    this.ctx = ctx;
    this.rnd = random(o.seed);
    this.dry = this.gain(1, out);
    this.room = this.gain(1);
    const hall = ctx.createConvolver();
    hall.buffer = this.hall(o.room);
    this.room.connect(hall).connect(this.gain(0.5, out));
    // The repeats go from side to side and get darker.
    this.echoIn = this.gain(1);
    const left = ctx.createDelay(2), right = ctx.createDelay(2), dark = ctx.createBiquadFilter(), back = this.gain(0.34);
    left.delayTime.value = right.delayTime.value = o.echo;
    dark.type = 'lowpass';
    dark.frequency.value = 2400;
    this.echoIn.connect(left).connect(dark).connect(right).connect(back).connect(left);
    this.pan(-0.45, left);
    this.pan(0.45, right);
  }

  private gain(v: number, to?: AudioNode): GainNode {
    const g = this.ctx.createGain();
    g.gain.value = v;
    if (to) g.connect(to);
    return g;
  }
  private pan(at: number, from: AudioNode): void {
    const p = this.ctx.createStereoPanner();
    p.pan.value = at;
    from.connect(p).connect(this.gain(0.5, this.dry));
    p.connect(this.gain(0.25, this.room));
  }
  /** Where a note goes: its place from left to right, and how much of it goes into the room and the echo. */
  private out({ pan = 0, wet = 0.3, echo = 0 }: Play): AudioNode {
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(this.dry);
    p.connect(this.gain(wet, this.room));
    if (echo) p.connect(this.gain(echo, this.echoIn));
    return p;
  }

  // ---- sounds worked out once ----------------------------------------------------------------

  private buffer(name: string, seconds: number, channels: number, fill: (d: Float32Array, sr: number, channel: number) => void): AudioBuffer {
    let b = this.made.get(name);
    if (!b) {
      const sr = this.ctx.sampleRate;
      b = this.ctx.createBuffer(channels, Math.floor(seconds * sr), sr);
      for (let c = 0; c < channels; c++) fill(b.getChannelData(c), sr, c);
      this.made.set(name, b);
    }
    return b;
  }
  private hall(seconds: number): AudioBuffer {
    return this.buffer('hall', seconds, 2, (d, sr, channel) => {
      const r = random(17 + channel * 31), pre = Math.floor(0.02 * sr);
      let y = 0, power = 0;
      for (let i = pre; i < d.length; i++) {
        const t = (i - pre) / sr;
        y += (0.5 * Math.exp(-t * 1.7) + 0.05) * (r() * 2 - 1 - y);
        d[i] = y * (1 - t / seconds) ** 2.2 * Math.exp(-t * 1.5) * Math.min(1, t / 0.015);
        power += d[i]! ** 2;
      }
      for (let i = 0; i < d.length; i++) d[i]! /= Math.sqrt(power) * 1.2;
    });
  }
  private noise(): AudioBuffer {
    return this.buffer('noise', 3, 1, (d) => {
      const r = random(5);
      let a = 0, b = 0;
      for (let i = 0; i < d.length; i++) {
        const w = r() * 2 - 1;
        a = 0.99 * a + w * 0.1;
        b = 0.8 * b + w * 0.4;
        d[i] = (a + b + w * 0.2) * 0.4;
      }
    });
  }
  /** Karplus and Strong's string: a short noise that goes round and loses its highs. `soft`: thumb or nail, 0 to 1. */
  private string(m: number, nail: number): AudioBuffer {
    const f = hz(m), rings = Math.max(0.8, Math.min(4, 4 - (m - 40) * 0.055));
    return this.buffer(`string ${m} ${nail}`, rings * 0.8, 1, (d, sr) => {
      const r = random(m * 7 + 3), period = sr / f, n = Math.max(2, Math.floor(period - 0.5));
      const part = period - 0.5 - n, tune = (1 - part) / (1 + part), line = new Float32Array(n), keeps = 0.001 ** (1 / (f * rings));
      let low = 0, most = 0;
      for (let i = 0; i < n; i++) {
        low += (0.12 + nail * 0.6) * (r() * 2 - 1 - low);
        line[i] = low * 0.8 + (1 - Math.abs((i / n) * 2 - 1) * 2) * 0.4;
      }
      let at = 0, before = 0, x = 0, y = 0, body = 0, dc = 0;
      for (let i = 0; i < d.length; i++) {
        const now = line[at]!, mean = keeps * 0.5 * (now + before);
        before = now;
        y = tune * mean + x - tune * y;
        x = mean;
        line[at] = y;
        at = (at + 1) % n;
        body += (0.25 + nail * 0.2) * (now - body);
        dc += 0.004 * (body - dc);
        d[i] = (body - dc) * Math.min(1, i / (sr * 0.0015)) * Math.min(1, (d.length - i) / (sr * 0.15));
        most = Math.max(most, Math.abs(d[i]!));
      }
      for (let i = 0; i < d.length; i++) d[i]! /= most;
    });
  }

  // ---- playing -------------------------------------------------------------------------------

  /** Rises to `top` in `rise` seconds, stays until `at + long`, and fades in `fall`. Returns when it is silent. */
  private shape(p: AudioParam, at: number, rise: number, top: number, long: number, fall: number): number {
    p.setValueAtTime(0, at);
    p.linearRampToValueAtTime(top, at + rise);
    p.setValueAtTime(top, Math.max(at + rise, at + long));
    p.setTargetAtTime(0, Math.max(at + rise, at + long), fall / 4);
    return Math.max(at + rise, at + long) + fall * 2;
  }
  private tone(type: OscillatorType, f: number, at: number, end: number, to: AudioNode, cents = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = cents;
    o.connect(to);
    o.start(at);
    o.stop(end);
    return o;
  }
  /** Tones that only fade: `[how many times the pitch, how loud, seconds to a thousandth]`. */
  private struck(at: number, f: number, vel: number, parts: number[][], o: Play): void {
    const out = this.out(o);
    for (const [times, loud, rings] of parts as [number, number, number][]) {
      if (f * times > 14_000) continue;
      const g = this.gain(0, out);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(vel * loud, at + 0.004);
      g.gain.setTargetAtTime(0, at + 0.004, rings / 6.9);
      this.tone('sine', f * times, at, at + rings * 1.3, g);
    }
  }

  /** `nail` 0.25 is a thumb on a soft string, 0.75 a harp's brighter one. */
  pluck(at: number, m: number, vel: number, o: Play & { nail?: number; long?: number } = {}): void {
    const s = this.ctx.createBufferSource(), g = this.gain(vel, this.out(o));
    s.buffer = this.string(m, o.nail ?? 0.5);
    s.connect(g);
    s.start(at);
    if (o.long) {
      g.gain.setValueAtTime(vel, at + o.long);
      g.gain.setTargetAtTime(0, at + o.long, 0.12);
      s.stop(at + o.long + 0.9);
    }
  }
  flute(at: number, m: number, long: number, vel: number, o: Play & { breath?: number } = {}): void {
    const out = this.out({ wet: 0.5, ...o }), f = hz(m), g = this.gain(0, out);
    const end = this.shape(g.gain, at, Math.min(0.09, long * 0.3), vel, long - 0.05, 0.22);
    const shake = this.ctx.createOscillator(), depth = this.gain(0);
    shake.frequency.value = 4.9 + this.rnd() * 0.5;
    depth.gain.setValueAtTime(0, at + 0.25);
    depth.gain.linearRampToValueAtTime(9, at + 0.9);
    shake.connect(depth);
    for (const [times, loud] of [[1, 1], [2, 0.13], [3, 0.05]] as const) {
      const one = this.tone('sine', f * times, at, end, this.gain(loud, g));
      one.detune.setValueAtTime(-22, at);
      one.detune.linearRampToValueAtTime(0, at + 0.07);
      depth.connect(one.detune);
    }
    shake.start(at);
    shake.stop(end);
    const air = this.ctx.createBufferSource(), band = this.ctx.createBiquadFilter(), much = this.gain(0, out);
    air.buffer = this.noise();
    air.loop = true;
    band.type = 'bandpass';
    band.frequency.value = f * 1.5;
    band.Q.value = 1.6;
    air.connect(band).connect(much);
    this.shape(much.gain, at, 0.04, vel * 0.2 * (o.breath ?? 1), long * 0.6, 0.3);
    air.start(at, this.rnd() * 2);
    air.stop(end);
  }
  /** One soft chord. `light` is where its highs end, in hertz. */
  pad(at: number, notes: number[], long: number, vel: number, light: number, rise = 1.4): void {
    notes.forEach((m, i) => {
      const side = notes.length > 1 ? (i / (notes.length - 1)) * 1.1 - 0.55 : 0;
      const g = this.gain(0, this.out({ pan: side, wet: 0.5 })), low = this.ctx.createBiquadFilter();
      const end = this.shape(g.gain, at, rise, vel / Math.sqrt(notes.length), long, 2.2);
      low.type = 'lowpass';
      low.Q.value = 0.4;
      low.frequency.setValueAtTime(light * 0.6, at);
      low.frequency.linearRampToValueAtTime(light, at + long * 0.5);
      low.frequency.linearRampToValueAtTime(light * 0.65, at + long + 1);
      low.connect(g);
      for (const cents of [-7, 6]) this.tone('sawtooth', hz(m), at, end, this.gain(0.3, low), cents + this.rnd() * 3);
      this.tone('triangle', hz(m), at, end, this.gain(0.5, low));
    });
  }
  bell(at: number, m: number, vel: number, o: Play = {}): void {
    this.struck(at, hz(m), vel, [[1, 1, 3.2], [2.01, 0.3, 1.8], [3, 0.2, 1.2], [4.18, 0.1, 0.7], [5.43, 0.05, 0.4]], { wet: 0.6, ...o });
  }
  glass(at: number, m: number, vel: number, o: Play = {}): void {
    this.struck(at, hz(m), vel, [[1, 1, 4.5], [1.003, 0.5, 4.5], [2.756, 0.16, 1.6], [5.404, 0.05, 0.6]], { wet: 0.8, ...o });
  }
  mallet(at: number, m: number, vel: number, o: Play = {}): void {
    this.struck(at, hz(m), vel, [[1, 1, 1.3], [3.98, 0.22, 0.22], [9.6, 0.05, 0.06]], o);
  }
  bass(at: number, m: number, long: number, vel: number): void {
    const g = this.gain(0, this.out({ wet: 0.05 }));
    const end = this.shape(g.gain, at, 0.03, vel, long, 0.4);
    this.tone('sine', hz(m), at, end, g);
    // A phone's speaker plays only this one.
    this.tone('triangle', hz(m) * 2, at, end, this.gain(0.22, g));
  }
  private hiss(at: number, vel: number, f: number, rise: number, fall: number, o: Play): void {
    const s = this.ctx.createBufferSource(), band = this.ctx.createBiquadFilter(), g = this.gain(0, this.out(o));
    s.buffer = this.noise();
    band.type = 'bandpass';
    band.frequency.value = f;
    band.Q.value = 0.9;
    s.connect(band).connect(g);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vel, at + rise);
    g.gain.setTargetAtTime(0, at + rise, fall / 5);
    s.start(at, this.rnd() * 2, rise + fall * 2);
  }
  shaker(at: number, vel: number): void { this.hiss(at, vel, 6200, 0.018, 0.09, { pan: 0.3, wet: 0.15 }); }
  /** A frame drum: its low tone and the hand on the skin. */
  drum(at: number, vel: number, f = 88): void {
    const g = this.gain(0, this.out({ pan: -0.08, wet: 0.35 }));
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(vel, at + 0.004);
    g.gain.setTargetAtTime(0, at + 0.004, 0.13);
    const o = this.tone('sine', f, at, at + 1.1, g);
    o.frequency.setValueAtTime(f * 1.6, at);
    o.frequency.exponentialRampToValueAtTime(f, at + 0.06);
    this.hiss(at, vel * 0.35, 800, 0.002, 0.06, { pan: -0.08, wet: 0.3 });
  }
}
