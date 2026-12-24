// The three pieces made for this world. Each is a whole number of bars and ends where it begins: `stage.ts` lets the
// last notes ring on into the first ones. All three stand near D, like the rooms' music, so that one can fade into
// another without a clash.
import { chords, Kit, tune, type Note } from './kit.ts';

export interface Piece { beats: number; bars: number; tempo: number; write(ctx: BaseAudioContext, out: AudioNode, t0: number): void }

const seconds = (p: Piece) => (p.bars * p.beats * 60) / p.tempo;
export { seconds };

/** The roads: one is a spirit and travels. D major, a string that never stops walking, a flute with wide steps. */
export const roads: Piece = {
  beats: 4, bars: 40, tempo: 88,
  write(ctx, out, t0) {
    const beat = 60 / this.tempo, k = new Kit(ctx, out, { seed: 11, room: 3.4, echo: beat * 0.75 });
    const HOME = 'D3 A3 E4 F#4 A4 | D3 A3 E4 F#4 A4 | G2 D3 B3 D4 A4 | G2 D3 B3 D4 A4 | B2 F#3 D4 E4 A4 | B2 F#3 D4 E4 A4 | A2 E3 B3 D4 E4 | A2 E3 A3 C#4 E4';
    const AWAY = 'G2 D3 B3 F#4 A4 | G2 E3 C#4 E4 A4 | F#2 C#3 A3 E4 A4 | B2 F#3 D4 F#4 C#5 | E2 B2 G3 D4 F#4 | A2 E3 B3 D4 G4 | D3 A3 E4 F#4 A4 | D3 A3 E4 F#4 A4';
    const harmony = [HOME, HOME, AWAY, HOME, AWAY].flatMap(chords);
    const CALL = `D5:1 A5:2 G5:0.5 F#5:0.5 | E5:2 r:1 F#5:1 | G5:1 D5:2 E5:1 | B4:3 r:1 |
      D5:1 F#5:2 E5:1 | D5:1.5 C#5:0.5 B4:2 | A4:1 D5:1 E5:2 | C#5:1 E5:2 r:1`;
    const HIGH = `B5:2 A5:1 F#5:1 | A5:2 E5:2 | F#5:1 A5:1 E5:2 | F#5:3 r:1 |
      E5:1 B5:1 A5:1 F#5:1 | E5:2 D5:2 | E5:1 F#5:1 A5:2 | A5:3 r:1`;
    const UNDER = 'A5:4 | F#5:3 r:1 | D5:4 | G5:2 D5:2 | F#5:4 | F#5:2 D5:2 | E5:2 D5:2 | C#5:3 r:1';
    const LAST = 'D5:4 | C#5:3 r:1 | E5:4 | B4:3 r:1 | B4:2 D5:2 | E5:3 r:1 | F#5:4 | E5:3 r:1';
    const at = (bar: number, b: number) => t0 + (bar * 4 + b) * beat;
    const human = () => (k.rnd() - 0.5) * 0.014;
    // How much goes on in each part: strings, bass, shaker, drum.
    const PARTS = [[1.5, 0.55, 0.3, 0], [1.15, 0.8, 0.6, 0], [1, 1, 1, 1], [1.05, 0.9, 0.8, 0.7], [1.3, 0.65, 0.35, 0]] as const;
    const STEPS = [0, 2, 3, 4, 3, 2, 4, 3], ROUND = [0, 1, 3, 2, 4, 3, 2, 1];
    harmony.forEach((chord, bar) => {
      const [strings, low, shake, drum] = PARTS[Math.floor(bar / 8)]!, turn = bar % 2 ? ROUND : STEPS;
      const again = bar % 8 && String(harmony[bar - 1]) === String(chord);
      const next = harmony[bar + 1], long = bar % 8 < 7 && String(next) === String(chord) ? 8 : 4;
      if (!again) k.pad(at(bar, 0), [chord[1]!, chord[2]!, chord[3]!, chord[4]!], long * beat, 0.11, 1700);
      turn.forEach((n, i) => {
        if (i && k.rnd() > 0.93) return;
        const up = i % 4 === 3 && k.rnd() < 0.35 ? 12 : 0;
        k.pluck(at(bar, i / 2) + human(), chord[n]! + (n ? 12 : 0) + (n ? up : 0), (i ? 0.24 : 0.34) * strings * (0.85 + k.rnd() * 0.3), { pan: i % 2 ? 0.32 : -0.28, nail: 0.5, wet: 0.35, echo: i % 4 === 3 ? 0.35 : 0.08 });
      });
      if (low) {
        const root = chord[0]! >= 47 ? chord[0]! - 12 : chord[0]!;
        k.bass(at(bar, 0), root, beat * 2.6, 0.15 * low);
        k.bass(at(bar, 3), chord[1]! - 12, beat * 0.8, 0.09 * low);
      }
      if (shake) for (let i = 0; i < 8; i++) k.shaker(at(bar, i / 2) + human(), 0.06 * shake * (i % 4 === 2 ? 1 : i % 2 ? 0.45 : 0.6));
      if (drum) {
        k.drum(at(bar, 0), 0.2 * drum);
        if (bar % 2) k.drum(at(bar, 2.5), 0.11 * drum, 118);
      }
      // A light now and then, high up.
      if (bar % 4 === 3 || (bar < 8 && bar % 2)) k.bell(at(bar, 2) + human(), chord[bar % 3 + 2]! + 24, 0.045, { pan: bar % 8 === 3 ? 0.5 : -0.5, echo: 0.6 });
    });
    const sing = (notes: Note[], from: number, play: (t: number, n: Note) => void) => { for (const n of notes) play(at(from + n.bar, n.beat) + human(), n); };
    sing(tune(CALL, 4), 8, (t, n) => k.flute(t, n.midi, n.beats * beat * 0.96, 0.13, { pan: 0.06, echo: 0.2 }));
    sing(tune(HIGH, 4), 16, (t, n) => k.flute(t, n.midi, n.beats * beat * 0.96, 0.12, { pan: 0.06, echo: 0.22 }));
    sing(tune(CALL, 4), 24, (t, n) => {
      k.mallet(t, n.midi, 0.17, { pan: -0.15, wet: 0.45, echo: 0.25 });
      if (n.beats >= 2) k.mallet(t + beat, n.midi - 12, 0.07, { pan: 0.2, wet: 0.45 });
    });
    sing(tune(UNDER, 4), 24, (t, n) => k.flute(t, n.midi, n.beats * beat * 0.96, 0.065, { pan: 0.2 }));
    sing(tune(LAST, 4), 32, (t, n) => k.flute(t, n.midi, n.beats * beat * 0.96, 0.1, { pan: 0.06, echo: 0.25 }));
  },
};

/** The village in the middle: grass roofs in the late morning. G major, a slow waltz on soft strings. */
export const village: Piece = {
  beats: 3, bars: 64, tempo: 100,
  write(ctx, out, t0) {
    const beat = 60 / this.tempo, k = new Kit(ctx, out, { seed: 23, room: 2.4, echo: beat });
    const A = 'G2 D3 B3 G4 | C3 G3 C4 E4 | G2 D3 B3 G4 | F#2 D3 A3 F#4 | E2 E3 B3 G4 | C3 G3 C4 E4 | A2 E3 C4 G4 | D3 A3 C4 F#4';
    const A2 = 'G2 D3 B3 G4 | C3 G3 C4 E4 | B2 G3 B3 D4 | C3 G3 C4 E4 | A2 E3 C4 G4 | D3 A3 C4 F#4 | G2 D3 B3 G4 | G2 D3 B3 D4';
    const B = 'C3 G3 C4 E4 | C3 A3 D4 F#4 | B2 F#3 A3 D4 | E2 E3 B3 G4 | A2 E3 C4 G4 | D3 A3 C4 F#4 | G2 D3 B3 G4 | G2 D3 B3 D4';
    const C = 'E2 E3 B3 G4 | B2 F#3 A3 D4 | C3 G3 C4 E4 | G2 D3 B3 G4 | A2 E3 C4 G4 | B2 G3 B3 D4 | C3 G3 C4 E4 | D3 A3 D4 F#4';
    const harmony = [A2, A, A2, B, C, A, B, A2].flatMap(chords);
    const ONE = 'B4:2 D5:1 | E5:1.5 D5:0.5 C5:1 | B4:2 G4:1 | A4:3 | G4:1 B4:1 E5:1 | D5:1 C5:1 G4:1 | A4:1.5 B4:0.5 C5:1 | A4:2 r:1';
    const TWO = 'B4:2 D5:1 | E5:1.5 D5:0.5 C5:1 | D5:1 G5:1.5 F#5:0.5 | E5:3 | C5:1 E5:1 D5:1 | C5:1 B4:1 A4:1 | G4:3 | r:2 D5:1';
    const MID = 'E5:1 G5:1 E5:1 | F#5:1.5 E5:0.5 D5:1 | D5:1 F#5:1 D5:1 | E5:2 r:1 | C5:1 E5:1 A5:1 | F#5:1 E5:1 C5:1 | B4:2 A4:1 | G4:2 r:1';
    const FAR = 'r:1 B4:1 E5:1 | D5:2 A4:1 | G4:1 C5:1 E5:1 | D5:2 B4:1 | C5:1 A4:1 C5:1 | B4:1 D5:1 G5:1 | E5:2 C5:1 | D5:2 r:1';
    const LOW = 'G4:3 | A4:2 F#4:1 | F#4:3 | G4:2 r:1 | E4:2 C5:1 | A4:2 F#4:1 | D4:3 | B3:2 r:1';
    const at = (bar: number, b: number) => t0 + (bar * 3 + b) * beat;
    const human = () => (k.rnd() - 0.5) * 0.02;
    // Strings, bass, hand percussion, pad.
    const PARTS = [[1.25, 0.5, 0.2, 0.9], [1, 0.8, 0.4, 0.8], [1, 1, 0.7, 0.8], [1, 1, 1, 1], [0.85, 0.6, 0.3, 0.9], [1, 1, 0.8, 0.8], [1, 1, 1, 1], [1.05, 0.6, 0.2, 0.9]] as const;
    harmony.forEach((chord, bar) => {
      const [strings, low, hands, warm] = PARTS[Math.floor(bar / 8)]!, soft = { nail: 0.25, wet: 0.22 };
      const s = (b: number, n: number, v: number, pan: number) => k.pluck(at(bar, b) + human(), chord[n]!, 1.6 * v * strings * (0.85 + k.rnd() * 0.3), { ...soft, pan });
      // The thumb on one, the fingers on two and three, and between them when it feels like it.
      s(0, 0, 0.3, -0.12);
      s(1, 2, 0.17, 0.2);
      s(1.02, 3, 0.15, 0.3);
      s(2, 1, 0.17, 0.1);
      if (k.rnd() < 0.6) s(1.5, 1, 0.1, 0.05);
      if (k.rnd() < 0.5) s(2.5, k.rnd() < 0.5 ? 2 : 3, 0.12, 0.25);
      if (bar % 2 === 0 || String(harmony[bar]) !== String(harmony[bar - 1])) k.pad(at(bar, 0), [chord[1]!, chord[2]!, chord[3]!], beat * 3, 0.075 * warm, 1100, 0.9);
      if (low) k.bass(at(bar, 0), chord[0]! >= 47 ? chord[0]! - 12 : chord[0]!, beat * 1.7, 0.12 * low);
      if (hands) {
        k.shaker(at(bar, 1) + human(), 0.045 * hands);
        k.shaker(at(bar, 2) + human(), 0.06 * hands);
        if (bar % 2 === 0) k.drum(at(bar, 0), 0.13 * hands, 96);
      }
      if (bar % 8 === 7) k.bell(at(bar, 1), chord[2]! + 24, 0.04, { pan: 0.4, echo: 0.4 });
    });
    const sing = (text: string, from: number, play: (t: number, n: Note) => void) => { for (const n of tune(text, 3)) play(at(from + n.bar, n.beat) + human(), n); };
    const flute = (v: number, pan = 0) => (t: number, n: Note) => k.flute(t, n.midi, n.beats * beat * 0.95, v, { pan, breath: 1.3, wet: 0.35 });
    const wood = (v: number) => (t: number, n: Note) => {
      k.mallet(t, n.midi, v, { pan: -0.2, wet: 0.3 });
      k.pluck(t + 0.01, n.midi, v * 0.6, { pan: -0.1, nail: 0.5, wet: 0.3 });
    };
    sing(ONE, 8, flute(0.15));
    sing(TWO, 16, flute(0.15));
    sing(MID, 24, flute(0.15));
    sing(FAR, 32, wood(0.2));
    sing(ONE, 40, wood(0.2));
    sing(MID, 48, flute(0.14, 0.08));
    sing(LOW, 48, flute(0.07, -0.25));
    sing(TWO, 56, (t, n) => k.bell(t, n.midi, 0.09, { pan: 0.12, wet: 0.5 }));
  },
};

/** Glowfen: lanterns on black water. B minor with a bright sixth now and then, glass in the dark and a slow pulse. */
export const glowfen: Piece = {
  beats: 4, bars: 28, tempo: 56,
  write(ctx, out, t0) {
    const beat = 60 / this.tempo, k = new Kit(ctx, out, { seed: 47, room: 5, echo: beat * 0.75 });
    // Two bars each.
    const harmony = chords(`B2 F#3 A3 C#4 D4 | G2 D3 A3 B3 F#4 | D3 A3 C#4 E4 F#4 | A2 E3 B3 C#4 F#4 | B2 F#3 A3 C#4 D4 | E2 B2 G3 D4 F#4 | G2 D3 B3 C#4 F#4 |
      F#2 C#3 B3 C#4 E4 | B2 F#3 A3 C#4 D4 | E2 B2 G#3 D4 F#4 | G2 D3 A3 B3 F#4 | E2 B2 G3 D4 F#4 | A2 E3 B3 D4 F#4 | F#2 C#3 A3 C#4 E4`);
    const FIRST = `r:1 B4:1 C#5:1 D5:1 | F#5:3 E5:1 | D5:2 B4:2 | A4:3 r:1 | r:1 D5:1 F#5:2 | E5:1 C#5:3 | B4:2 A4:1 B4:1 | F#4:3 r:1`;
    const THEN = 'D5:3 B4:1 | F#5:4 | E5:2 F#5:2 | B4:3 r:1 | D5:2 E5:1 C#5:1 | A4:3 r:1';
    // The lanterns: where in two bars one lights up, and which note of the chord it is.
    const LIGHTS = [[0, 4], [1.5, 3], [2.5, 2], [4.5, 4], [5.5, 3]] as const, OTHER = [[0.5, 3], [2, 4], [3.5, 2], [5, 3], [6.5, 4]] as const;
    const at = (bar: number, b: number) => t0 + (bar * 4 + b) * beat;
    const human = () => (k.rnd() - 0.5) * 0.03;
    harmony.forEach((chord, i) => {
      const bar = i * 2, sung = (bar >= 8 && bar < 16) || (bar >= 20 && bar < 26);
      k.pad(at(bar, 0), [chord[1]!, chord[2]!, chord[3]!, chord[4]!], beat * 8, 0.17, 1100, 2.6);
      k.bass(at(bar, 0), chord[0]! >= 47 ? chord[0]! - 12 : chord[0]!, beat * 6.5, 0.075);
      for (const [b, n] of i % 2 ? OTHER : LIGHTS) {
        if (k.rnd() > (sung ? 0.6 : 0.95)) continue;
        k.glass(at(bar, b) + human(), chord[n]! + 12, (sung ? 0.1 : 0.15) * (0.8 + k.rnd() * 0.4), { pan: k.rnd() * 1.2 - 0.6, echo: 0.5 });
      }
      // Far off, very high.
      if (k.rnd() < 0.7) k.bell(at(bar, 3 + Math.floor(k.rnd() * 8) / 2), chord[2 + Math.floor(k.rnd() * 3)]! + 24, 0.05, { pan: k.rnd() < 0.5 ? -0.75 : 0.75, wet: 1, echo: 0.7 });
      // Something under the water, on wood.
      for (const [b, v] of [[0, 1], [1.5, 0.55], [4, 0.85], [5.5, 0.5], [7, 0.4]] as const) {
        k.mallet(at(bar, b) + human(), chord[b === 1.5 || b === 7 ? 1 : 0]! + (chord[0]! < 43 ? 12 : 0), 0.13 * v, { pan: -0.25, wet: 0.5, echo: 0.12 });
      }
    });
    const sing = (text: string, from: number, v: number) => { for (const n of tune(text, 4)) k.flute(at(from + n.bar, n.beat) + human(), n.midi, n.beats * beat * 0.97, v, { pan: 0.1, breath: 1.9, wet: 0.75, echo: 0.22 }); };
    sing(FIRST, 8, 0.1);
    sing(THEN, 20, 0.09);
  },
};
