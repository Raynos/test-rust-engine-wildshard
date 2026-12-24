// The rooms' own music, each room's code as it is: which piece is taken, and the wires behind it. The rooms are
// folders beside this repo (`<zone>-clean-room`, and `showcase-zone-clean-room` for Cratefall); `render.ts` serves
// them under /rooms/ and never writes there. What their mixers do to a whole mix (compressors, limiters) is left
// out: then the end of a loop can be laid over its beginning without a trace.
import type { Running } from './stage.ts';

/** A room's module. Their types stay in the rooms. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Room = any;
const load = (path: string): Promise<Room> => import(`/rooms/${path}`);

export interface RoomPiece {
  room: string;
  piece: string;
  /** Seconds of the loop: whole rounds of its harmony. */
  secs: number;
  /** Decibels to take from what is under 150 Hz, where a piece is made for more bass than small speakers have. */
  less?: number;
  /** Brings loud and quiet parts closer together, as the room's own mixer does. */
  even?: boolean;
  start(ctx: OfflineAudioContext, out: AudioNode): Promise<Running>;
}

const gain = (ctx: BaseAudioContext, v: number, to?: AudioNode) => {
  const g = ctx.createGain();
  g.gain.value = v;
  if (to) g.connect(to);
  return g;
};
/** A fade-in that is over before it begins: a loop starts at its full level. */
const full = (p: AudioParam, v: number) => {
  p.cancelScheduledValues(0);
  p.setValueAtTime(v, 0);
};
function hall(ctx: BaseAudioContext, impulse: AudioBuffer, back: number, out: AudioNode, normalize = true): GainNode {
  const c = ctx.createConvolver(), into = gain(ctx, 1);
  c.normalize = normalize;
  c.buffer = impulse;
  into.connect(c).connect(gain(ctx, back, out));
  return into;
}

export const rooms: Record<string, RoomPiece> = {
  'pine-hollow': {
    room: 'pine-hollow-clean-room', piece: 'stillwater, the calm theme of Stillwater Woods', secs: (32 * 4 * 60) / 68,
    async start(ctx, out) {
      const { Music } = await load('pine-hollow-clean-room/src/audio/music'), { Bank } = await load('pine-hollow-clean-room/src/audio/dsp');
      const bank = new Bank(ctx), m = new Music(ctx, bank, out, bank.ir('music', { dur: 4.5, decay: 3.6, pre: 0.025, damp: 0.9, bright: 0.55, early: 6, spread: 0.06, density: 1 }));
      m.set('stillwater', 0);
      full(m.gains.stillwater.gain, 0.5);
      return { from: m.next, go: (now) => m.update(now) };
    },
  },
  driftwood: {
    room: 'driftwood-clean-room', piece: 'driftwood/day, exploring the isle by day', secs: (48 * 4 * 60) / 104,
    async start(ctx, out) {
      const { Music } = await load('driftwood-clean-room/src/audio/music'), { Res } = await load('driftwood-clean-room/src/audio/dsp');
      const res = new Res(ctx), high = ctx.createBiquadFilter();
      high.type = 'highpass';
      high.frequency.value = 220;
      high.connect(hall(ctx, res.impulse(1.8, 3, 0.55), 0.3, out, false));
      const m = new Music(ctx, res, out, high);
      m.region = 'driftwood';
      m.set('explore_day', true, 0);
      return { from: m.tracks[0].nextBarT, go: (now) => m.pump(now + 0.5) };
    },
  },
  'signal-dunes': {
    room: 'signal-dunes-clean-room', piece: 'explore, on the road, with all four voices of the road', secs: (32 * 4 * 60) / 65,
    async start(ctx, out) {
      const { Music, FIRST_SCORE_SCENE } = await load('signal-dunes-clean-room/src/audio/music');
      const { renderInstrument } = await load('signal-dunes-clean-room/src/audio/instruments');
      const made = new Map<string, { buf: AudioBuffer; loop: boolean } | null>();
      const get = (key: string) => {
        if (!made.has(key)) {
          const [, name, n] = key.split(':'), r = renderInstrument(name, Number(n));
          const buf = r && ctx.createBuffer(1, r.data.length, r.sr);
          buf?.copyToChannel(r.data, 0);
          made.set(key, buf ? { buf, loop: !!r.loop } : null);
        }
        return made.get(key) ?? undefined;
      };
      // Its bank makes sounds in a worker and lets the first notes wait. Here each is there when it is asked for.
      const bank = { get, has: (key: string) => !!get(key), request: (_: string, name: string, n: number, _p: number, done?: () => void) => { if (get(`i:${name}:${n}`)) done?.(); } };
      const m = new Music(ctx, out, hall(ctx, canyon(ctx), 0.7, out), bank);
      m.setScene({ ...FIRST_SCORE_SCENE, voices: 15 });
      m.set('explore', 0.05);
      const p = m.perfs[0];
      full(p.out.gain, p.arr.gain);
      full(p.wet.gain, p.arr.gain * 0.36);
      const levels = [p.arr.sub, p.arr.drone].filter(Boolean).map((of) => of[1]);
      return { from: p.next, go: () => m.tick(), beds: p.persistGains.map((g: GainNode, i: number) => ({ gain: g.gain, level: levels[i] })) };
    },
  },
  brasscap: {
    room: 'brasscap-clean-room', piece: 'explore, the whistler in the canyon', secs: (32 * 4 * 60) / 76, even: true,
    async start(ctx, out) {
      const { Music } = await load('brasscap-clean-room/src/audio/music'), { Core } = await load('brasscap-clean-room/src/audio/core');
      const core = new Core(ctx), m = new Music(core, out, hall(ctx, core.ir(2.8, 3, { early: 6, dark: 0.45, pre: 0.02 }), 0.6, out));
      m.set('explore', 0);
      full(m.runs[0].gain.gain, 1);
      return { from: m.runs[0].next, go: (now) => m.update(now) };
    },
  },
  mossgate: {
    room: 'mossgate-clean-room', piece: 'explore in the meadow, two tunes with a rest after each', secs: 40 * 8 * 0.36,
    async start(ctx, out) {
      const { Music } = await load('mossgate-clean-room/src/audio/music'), { impulseBuffer } = await load('mossgate-clean-room/src/audio/bake');
      const verb = hall(ctx, impulseBuffer(ctx, 3.2, 'hall'), 0.55 / 0.55, out);
      const m = new Music(ctx, out, { low: gain(ctx, 0.12 * 0.55, verb), high: gain(ctx, 0.35 * 0.55, verb) });
      // A rest of two bars after each tune, where the room leaves four to eight.
      const { newPiece } = m;
      m.newPiece = function (...of: unknown[]) {
        newPiece.apply(this, of);
        while (this.bars.at(-3) === 'rest') this.bars.pop();
      };
      m.setScene({ zone: 'meadow', under: false, timeOfDay: 8.5 / 24, morning: 1, rain: 0, mist: 0, combat: 0, boss: false, hub: false });
      m.newPiece('explore', 'meadow');
      m.nextBar = 0.1;
      return { from: 0.1, go: (now) => m.update(now) };
    },
  },
  'sky-reach': {
    room: 'sky-reach-clean-room', piece: 'explore, the main theme and then its second voice', secs: (32 * 4 * 60) / 84,
    async start(ctx, out) {
      const { Engine } = await load('sky-reach-clean-room/src/core/audio/engine'), { Sequencer } = await load('sky-reach-clean-room/src/core/audio/music/sequencer');
      // Its engine brings the mixer along: the compressors become plain wires.
      const own = ctx as unknown as Record<string, unknown>;
      own.createDynamicsCompressor = () => Object.assign(gain(ctx, 1), Object.fromEntries(['threshold', 'knee', 'ratio', 'attack', 'release'].map((n) => [n, { value: 0 }])));
      Object.defineProperty(ctx, 'destination', { value: out, configurable: true });
      const eng = new Engine(ctx);
      Reflect.deleteProperty(ctx, 'destination');
      delete own.createDynamicsCompressor;
      for (const g of [eng.master, eng.musicBus, eng.musicRevIn, eng.musicDlyIn]) full(g.gain, 1);
      const m = new Sequencer(eng);
      m.setMood('explore', true);
      const [track] = m.tracks;
      for (const { param, level } of track.faders) full(param, level);
      full(eng.musicDelay.delayTime, 0.75 * (60 / 84));
      return { from: track.nextBar, go: (now) => m.update(now) };
    },
  },
  nalati: {
    room: 'nalati-clean-room', piece: 'explore_day with the theme of the open valley', secs: (36 * 4 * 60) / 72,
    async start(ctx, out) {
      const { MusicDirector, THEMES } = await load('nalati-clean-room/src/audio/music.ts'), { renderKey } = await load('nalati-clean-room/src/audio/synth/render.ts');
      const made = new Map<string, AudioBuffer>();
      const get = (key: string) => {
        let b = made.get(key);
        if (!b) {
          const r = renderKey(key, ctx.sampleRate);
          b = ctx.createBuffer(r.ch.length, r.ch[0].length, r.sr);
          r.ch.forEach((c: Float32Array<ArrayBuffer>, i: number) => b!.copyToChannel(c, i));
          made.set(key, b);
        }
        return b;
      };
      // Six bars a phrase, so that the loop ends with one.
      THEMES.valley.bars = [6];
      const m = new MusicDirector({ ctx, get, want() {} }, out, hall(ctx, get('ir:open'), 0.9, out), gain(ctx, 0));
      m.setTheme('valley');
      m.setState('explore_day', 0);
      full(m.cur.bus.gain, 1);
      // The deep tone under it all, `startDrones` with a gain that can be reached.
      const { cur } = m, beds = cur.def.drones.map(([note, loud]: [number, number]) => {
        const src = ctx.createBufferSource(), g = gain(ctx, 0, cur.bus);
        src.buffer = get(`m:drone:${note}:0`);
        src.loop = true;
        src.connect(g);
        src.start(0);
        return { gain: g.gain, level: loud * 0.5 };
      });
      cur.dronesStarted = true;
      return { from: cur.nextT, beds, go: (now) => m.update(now ? 0.1 : 0) };
    },
  },
  cratefall: {
    room: 'showcase-zone-clean-room', piece: 'wild, the open field by day', secs: (40 * 4 * 60) / 84, less: 9,
    async start(ctx, out) {
      const { Music } = await load('showcase-zone-clean-room/src/core/audio/music'), { Graph } = await load('showcase-zone-clean-room/src/core/audio/graph');
      const graph = new Graph(ctx, out, false), m = new Music(ctx, graph.music, graph.revIn);
      m.setState('wild', 0);
      full(m.layers[0].main.gain, 1);
      return { from: m.layers[0].t, go: (now) => m.advance(now + 0.5) };
    },
  },
};

/** Signal Dunes' canyon, `makeImpulse` in its audio.ts, which can't be loaded without the whole game. */
function canyon(ctx: BaseAudioContext): AudioBuffer {
  const sr = ctx.sampleRate, buf = ctx.createBuffer(2, Math.round(2.8 * sr), sr), tau = 0.85, pre = Math.round(0.02 * sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let s = 0;
    for (let i = pre; i < d.length; i++) {
      const t = (i - pre) / sr, cut = 900 + 5100 * Math.exp(-t / (tau * 0.8));
      s += (1 - Math.exp((-2 * Math.PI * cut) / sr)) * (Math.random() * 2 - 1 - s);
      d[i] = s * Math.exp(-t / tau) * Math.min(1, (i - pre) / 64);
    }
    for (const [t, g] of [[0.07, 0.5], [0.14, 0.35], [0.23, 0.28], [0.36, 0.2], [0.52, 0.12]] as const) {
      const i = Math.round((t * (ch ? 1.07 : 1)) * sr) + pre;
      for (let k = 0; k < 24; k++) d[i + k]! += g * (Math.random() * 2 - 1) * (1 - k / 24);
    }
    const fade = Math.round(0.05 * sr);
    for (let i = 0; i < fade; i++) d[d.length - 1 - i]! *= i / fade;
  }
  return buf;
}
