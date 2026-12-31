// The quarry's piece, worked out note by note: `node quarry-tarn/music/score.ts` writes out/music/score.wav, a loop of 96 seconds without a
// seam. The README has the line that makes the zone's .m4a of it. A few plucked strings over two long, soft chords. No recording, no sample and no melody of anybody else is in it.
import { mkdirSync, writeFileSync } from 'node:fs';

const RATE = 44_100, BEAT = 1.5, BARS = 16, SECONDS = BARS * 4 * BEAT, long = SECONDS * RATE;
const left = new Float32Array(long), right = new Float32Array(long);
const hertz = (key: number): number => 440 * 2 ** ((key - 69) / 12);

/** One tone. What still sounds at the loop's end goes on at its beginning, so nothing is ever cut. */
function tone(at: number, key: number, loud: number, side: number, lasts: number, wave: (phase: number, t: number) => number): void {
  const from = Math.round(at * RATE), f = hertz(key);
  for (let i = 0; i < lasts * RATE; i++) {
    const t = i / RATE, v = loud * wave(2 * Math.PI * f * t, t), k = (from + i) % long;
    left[k]! += v * (1 - side) / 2; right[k]! += v * (1 + side) / 2;
  }
}
/** A string: its higher tones fade first. */
const string = (p: number, t: number): number => Math.min(1, t * 250) * (Math.sin(p) * Math.exp(-t * 1.1) + 0.4 * Math.sin(2 * p) * Math.exp(-t * 2.2) + 0.15 * Math.sin(3 * p) * Math.exp(-t * 4)) * Math.min(1, (5 - t) * 2);
/** Air: it comes and goes over the two bars that it lasts. */
const breath = (p: number, t: number): number => Math.sin(Math.PI * t / 14) ** 2 * (Math.sin(p) + 0.5 * Math.sin(p * 1.003) + 0.2 * Math.sin(2 * p));

// D minor, B flat, F, C: two bars each, twice over.
const CHORDS = [[50, 57, 62, 65], [46, 53, 58, 62], [41, 53, 57, 60], [48, 55, 60, 64]], SCALE = [62, 65, 67, 69, 72, 74, 77];
let seed = 41; const chance = (): number => (seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0) / 2 ** 32;
let step = 3;
for (let bar = 0; bar < BARS; bar++) {
  const chord = CHORDS[(bar >> 1) % 4]!, at = bar * 4 * BEAT;
  if (bar % 2 === 0) chord.forEach((key, i) => tone(at, key, 0.045, i / 3 - 0.5, 14, breath));
  tone(at, chord[0]!, 0.16, -0.2, 5, string);
  for (let half = 1; half < 8; half++) {
    if (chance() < 0.45) continue;
    // Never far from the tone before.
    step = Math.max(0, Math.min(SCALE.length - 1, step + Math.floor(chance() * 5) - 2));
    tone(at + half * BEAT / 2 + chance() * 0.02, SCALE[step]!, 0.08 + chance() * 0.06, chance() * 1.2 - 0.6, 5, string);
  }
}

const most = Math.max(...[left, right].map((s) => s.reduce((a, v) => Math.max(a, Math.abs(v)), 0))), out = Buffer.alloc(44 + long * 4);
out.write('RIFF', 0); out.writeUInt32LE(36 + long * 4, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22);
out.writeUInt32LE(RATE, 24); out.writeUInt32LE(RATE * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34); out.write('data', 36); out.writeUInt32LE(long * 4, 40);
for (let i = 0; i < long; i++) { out.writeInt16LE(Math.round(left[i]! / most * 26_000), 44 + i * 4); out.writeInt16LE(Math.round(right[i]! / most * 26_000), 46 + i * 4); }
mkdirSync('out/music', { recursive: true }); writeFileSync('out/music/score.wav', out);
console.log(`out/music/score.wav: a loop of ${SECONDS} seconds`);
