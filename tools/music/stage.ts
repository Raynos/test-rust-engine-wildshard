// Runs in a browser without a window: plays one piece into memory and hands back one loop of it.
//
// No seam: all notes that begin within the loop's length are played, and none after it. What still rings then, the
// room and the echo too, is added to the loop's beginning, where in the endless piece it would be heard as well.
import { random } from './kit.ts';
import { glowfen, roads, seconds, village, type Piece } from './pieces.ts';
import { rooms } from './rooms.ts';

/** `from`: when the first bar begins. `go` writes the notes that are due soon. `beds`: tones that never stop. */
export interface Running { from: number; go(now: number): void; beds?: { gain: AudioParam; level: number }[] }

const pieces: Record<string, Piece> = { roads, village, glowfen };
const RATE = 48_000, STEP = 0.1, RINGS = 14;
/** A note this long before the end of the loop already belongs to the next round: players are never quite on time. */
const EARLY = 0.03;
/** Seconds in which a tone that never stops goes over into its own beginning. */
const MELT = 4;

/** The loop's length in seconds and its samples, left and right. */
export async function render(name: string, seed: number): Promise<{ secs: number; sides: Float32Array<ArrayBuffer>[] }> {
  Math.random = random(seed);
  const made = pieces[name], room = made ? undefined : rooms[name];
  // Whole samples at 48000 and at 32000 a second.
  const secs = Math.round((made ? seconds(made) : room!.secs) * 16_000) / 16_000;
  const ctx = new OfflineAudioContext(2, Math.ceil((secs + RINGS + 1) * RATE), RATE);
  let end = Infinity;
  // Whoever plays asks for more than the loop needs. What begins after its end never sounds.
  const { start, stop } = AudioScheduledSourceNode.prototype, begun = new WeakSet<AudioNode>();
  const starts = AudioBufferSourceNode.prototype.start;
  AudioScheduledSourceNode.prototype.start = function (when = 0) {
    if (when >= end - EARLY) return;
    begun.add(this);
    start.call(this, when);
  };
  AudioBufferSourceNode.prototype.start = function (when = 0, ...rest) {
    if (when >= end - EARLY) return;
    begun.add(this);
    starts.call(this, when, ...rest);
  };
  AudioScheduledSourceNode.prototype.stop = function (when = 0) { if (begun.has(this)) stop.call(this, when); };

  let out: AudioNode = ctx.destination;
  if (room?.less) {
    const low = ctx.createBiquadFilter();
    low.type = 'lowshelf';
    low.frequency.value = 150;
    low.gain.value = -room.less;
    low.connect(ctx.destination);
    out = low;
  }
  let from = 0.1;
  if (made) {
    end = from + secs;
    made.write(ctx, out, from);
  } else {
    const run = await room!.start(ctx, out);
    from = run.from;
    end = from + secs;
    const melted = new Set<AudioParam>(), wave = (up: boolean, level: number) => Float32Array.from({ length: 65 }, (_, i) => level * Math.sin((Math.PI / 2) * (up ? i : 64 - i) / 64));
    const melt = () => {
      for (const { gain, level } of run.beds ?? []) {
        if (melted.has(gain)) continue;
        melted.add(gain);
        gain.cancelScheduledValues(0);
        gain.setValueAtTime(0, 0); // or its own value, for the one sample before the curve
        gain.setValueCurveAtTime(wave(true, level), from, MELT);
        gain.setValueCurveAtTime(wave(false, level), end, MELT);
      }
    };
    run.go(0);
    melt();
    for (let t = STEP; t < end; t += STEP) {
      void ctx.suspend(t).then(() => {
        run.go(ctx.currentTime);
        melt();
        void ctx.resume();
      });
    }
  }
  const all = await ctx.startRendering(), n = Math.round(secs * RATE), first = Math.round(from * RATE);
  const sides = [0, 1].map((c) => {
    const d = all.getChannelData(c), loop = new Float32Array(n);
    for (let i = 0; i < d.length; i++) loop[(((i - first) % n) + n) % n]! += d[i]!;
    return loop;
  });
  return { secs, sides };
}
