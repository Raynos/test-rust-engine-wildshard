import { Counterweight } from './balance.ts';
import { G } from '../core/g.ts';
import { smoothstep } from '../core/math.ts';
import type { UndercroftLayout } from '../../cuts/types.ts';

export const VOICE_LABEL: Record<string, string> = { erg: 'Erg', marrow: 'Marrow', glass: 'Glass', high: 'High', fifth: 'empty socket' };
export const VOICE_COLOR: Readonly<Record<string, number>> = { erg: 0xeab772, marrow: 0xffe6b8, glass: 0x8fd8ff, high: 0xc7b4ff };
const READING = [
  'The frieze reads from the dunes toward the mountains. Each raised glyph carries to the next road.',
  'The echo climbs back the way the Voices came down. Follow the high mark first, then the falling pulses.',
  'The four carved mouths face an empty socket. Their loose dust leans toward the hollow.',
];

/** A chime strikes from an actual socket; the silent fifth has only dust and a pause. */
export class UndercroftSignals {
  readonly counterweight: Counterweight;
  note: { id: string; x: number; y: number; z: number; age: number; muted: boolean } | null = null;
  private t = 0;
  private sequence: { chord: number; next: number } | null = null;
  private silenceT = 0;
  private readonly orders: string[][];
  private readonly misses = [0, 0, 0];
  private readonly rackAge = [Infinity, Infinity, Infinity];

  private readonly layout: UndercroftLayout;
  constructor(layout: UndercroftLayout) { this.layout = layout;
    this.counterweight = new Counterweight(layout);
    this.orders = [1, 2, 3].map((n) => layout.chimes.filter((slot) => slot.chord === n).sort((a, b) => a.order - b.order).map((slot) => slot.voice));
  }

  /** The rail and the four castings descend on the last defeat. The
   * floor sockets can answer immediately, including the empty fifth. */
  lowerRack(index: number): void {
    const room = this.layout.chimes.find(c => c.chord === index + 1);
    if (!room) return;
    this.rackAge[index] = 0;
    const p = { x: room.x + (index === 2 ? 8 : 6), y: room.y + 3.17, z: room.z };
    G.audio?.play('choir_chain', p);
    G.ui?.hud?.caption?.('The chimes descend', p, 'signal');
  }

  rackHeight(index: number, clear: boolean): number {
    const lift = index === 0 ? 3.85 : 5.7;
    return clear ? lift * (1 - smoothstep(.035, .93, this.rackAge[index])) : lift;
  }

  get silence(): boolean { return this.silenceT > 0; }

  clues(chord: number): string[] {
    const order = this.orders[chord - 1];
    if (!order) return [];
    const text = [READING[chord - 1]];
    if (this.misses[chord - 1] >= 2) text.push(`Sketch: ${order.map((v) => VOICE_LABEL[v]).join(' → ')}.`);
    return text;
  }

  replay(chord: number): boolean {
    if (!this.orders[chord - 1]) return false;
    this.sequence = { chord, next: 0 };
    this.t = 0;
    G.events?.emit('ui:toast', { text: this.clues(chord).at(-1)!, kind: 'info' });
    return true;
  }

  strike(id: string): void {
    const ch = this.layout.chimes.find((c) => c.id === id);
    if (!ch) return;
    const { x, y, z, voice } = ch;
    const silent = voice === 'fifth';
    this.note = { id, x, y, z, age: 0, muted: silent };
    if (silent) {
      this.silenceT = Math.max(this.silenceT, 2.3);
      G.events?.emit('fx:spawn', { kind: 'sand_puff', x, y: y + 0.18, z, scale: 0.7 });
      return;
    }
    G.audio?.play(`voice_${voice}`, { x, y: y + 1.15, z, vol: 0.75 });
    G.events?.emit('fx:spawn', { kind: 'signal', x, y: y + 1.2, z, scale: 0.55, color: VOICE_COLOR[voice] });
  }

  wrong(id?: string): void {
    const c = id ? this.layout.chimes.find((ch) => ch.id === id) : undefined;
    if (!c) return;
    this.misses[c.chord - 1]++;
    const last = this.misses[c.chord - 1] === 2 ? ' A sketch is now in the journal.' : '';
    G.events?.emit('ui:toast', { text: `The return breaks at ${VOICE_LABEL[c.voice]}.${last}`, kind: 'info' });
  }

  holdSilence(): void { this.silenceT = Math.max(this.silenceT, 3); }

  update(dt: number, solved: readonly boolean[]): void {
    for (let i = 0; i < 3; i++) this.rackAge[i] += dt;
    this.silenceT = Math.max(0, this.silenceT - dt);
    if (this.note) { this.note.age += dt; if (this.note.age > 1.5) this.note = null; }
    this.counterweight.update(Number(solved[0])+Number(solved[1])+Number(solved[2]),dt);
    if (!this.sequence) return;
    this.t -= dt;
    if (this.t > 0) return;
    const { chord, next } = this.sequence;
    const voice = this.orders[chord - 1][next];
    if (!voice) { this.sequence = null; return; }
    this.strike(`uc_chime_${chord}_${voice}`);
    this.sequence.next++;
    this.t = chord === 2 ? 1.02 : 0.84;
  }

  serialize(): unknown { return [...this.misses]; }
  load(data: unknown): void {
    this.rackAge.fill(Infinity);
    this.sequence = null;
    this.note = null;
    this.silenceT = 0;
    for (let i = 0; i < 3; i++) this.misses[i] = Array.isArray(data) && Number.isFinite(data[i]) ? Math.max(0, data[i]) : 0;
  }
}
