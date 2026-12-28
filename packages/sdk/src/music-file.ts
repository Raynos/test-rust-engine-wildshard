// What the page needs of a zone's `music-<zone>.m4a`, read from the file's own tables. `wshard hand-in` asks before it packs one, and whoever
// takes it in asks again.
//
// A browser unpacks such a file as a whole, into 256 KB for each second. Silence packs so well that 3 MB can be three hours of it, and then
// everybody who comes by has 3 GB of nothing in their memory. So the packets are counted here, and no length that the file only claims is
// believed. Only the form that the README's line for ffmpeg makes is let in, and ours have: one track, one run through it, packets one behind the other,
// and no part that this doesn't know. Whatever else a browser could make of a file needn't be known then.

/** Seconds of the longest loop. Ours have 91 to 120. */
export const LONGEST = 300;
/** As in web/music.js: samples in a second, samples in a packet, and the seconds of the loop that stand before and after it once more. */
const RATE = 32_000, PACKET = 1024, EDGE = 0.25;
/** Bytes of a packet. AAC in stereo can't have more than 1,536, and ours have 832 at most. */
const LARGEST = 2048;
/** What it is packed with, as ffmpeg writes it, but for its bits a second: AAC-LC, 32,000 a second, stereo, 1,024 samples in a packet. Every length in
 *  it stands here, so a browser reads the same as this. The longer one also says that nothing doubles its rate. */
const PLAIN = /^0{8}03808080(22000100048080801440|25000100048080801740)15.{22}05808080(021290|05129056e500)068080800102$/;
/** The sound lies in this very file and nowhere else. */
const HERE = '0000001c6472656600000000000000010000000c75726c2000000001';

type Box = readonly [from: number, to: number];
/** The parts between two places, by name. */
function boxes(v: Buffer, [from, to]: Box, known: string): (tag: string) => Box {
  const all = new Map<string, Box>(), may = known.split(' ');
  for (let at = from; at < to;) {
    const long = at + 8 <= to ? v.readUInt32BE(at) : 0, tag = v.toString('latin1', at + 4, at + 8);
    if (long < 8 || at + long > to) throw new Error('it is cut off, or no .m4a');
    if (!may.includes(tag)) throw new Error(`it holds a part "${tag}", which plain music hasn't got`);
    if (all.has(tag)) throw new Error(`it holds "${tag}" twice`);
    all.set(tag, [at + 8, at + long]);
    at += long;
  }
  return (tag) => { const box = all.get(tag); if (!box) throw new Error(`it has no part "${tag}"`); return box; };
}

/** Throws what is wrong. */
function look(v: Buffer, seconds: number): void {
  if (v.toString('latin1', 4, 8) !== 'ftyp') throw new Error('it is no .m4a');
  const need = (is: boolean, no: string): void => { if (!is) throw new Error(no); }, at = (box: Box, n: number): number => { need(box[0] + n + 4 <= box[1], 'it is cut off'); return v.readUInt32BE(box[0] + n); };
  const file = boxes(v, [0, v.length], 'ftyp free moov mdat'), data = file('mdat'), movie = boxes(v, file('moov'), 'mvhd trak udta'), track = boxes(v, movie('trak'), 'tkhd edts mdia');
  const media = boxes(v, track('mdia'), 'mdhd hdlr minf'), inside = boxes(v, media('minf'), 'smhd dinf stbl'), table = boxes(v, inside('stbl'), 'stsd stts stsc stsz stco sgpd sbgp');
  const [movieHead, trackHead, head, kinds, runs, sizes, times, chunks] = [movie('mvhd'), track('tkhd'), media('mdhd'), table('stsd'), table('stsc'), table('stsz'), table('stts'), table('stco')], edit = boxes(v, track('edts'), 'elst')('elst');
  const FORM = 'one of its tables has another form';
  need([movieHead, trackHead, head, kinds, runs, sizes, times, chunks, edit].every((b) => v[b[0]] === 0), FORM);
  need(v.toString('hex', ...inside('dinf')) === HERE, 'its sound lies in another file');
  need(at(kinds, 4) === 1, 'it holds more than one kind of sound');
  const sound = boxes(v, [kinds[0] + 8, kinds[1]], 'mp4a')('mp4a'); need(at(sound, 8) === 0, FORM);
  need(PLAIN.test(v.toString('hex', ...boxes(v, [sound[0] + 28, sound[1]], 'esds btrt')('esds'))) && at(head, 12) === RATE, `it isn't plain AAC in stereo with ${RATE.toLocaleString('en-US')} samples a second`);

  // How long it is: by its packets, as each is unpacked.
  const packets = at(sizes, 8), whole = packets * PACKET, secs = (n: number): string => (n / RATE).toFixed(1);
  need(at(sizes, 4) === 0 && sizes[1] - sizes[0] === 12 + 4 * packets, FORM);
  need(whole <= (seconds + 1) * RATE, `it lasts ${secs(whole)} s, and the zone says that its loop has ${seconds}. The file may be longer by one second, for what stands before and after the loop`);
  const rows = at(times, 4); need(rows >= 1 && rows <= 2 && times[1] - times[0] === 8 + 8 * rows, FORM);
  let told = 0, samples = 0;
  for (let i = 0; i < rows; i++) {
    const n = at(times, 8 + 8 * i), each = at(times, 12 + 8 * i); told += n; samples += n * each;
    need(each === PACKET || (i === rows - 1 && n === 1 && each < PACKET), 'its packets don\'t follow each other evenly');
  }
  const first = at(edit, 12), played = samples - first;
  need(played >= (seconds + EDGE) * RATE, `it lasts ${secs(Math.max(0, played))} s, and has to have the whole loop of ${seconds} with a quarter of a second more before and after it`);

  // Every other table has to say the same, for nobody knows by which one a browser makes room. Film, track and edit count in ticks of the film's own, and round.
  const ticks = at(movieHead, 12), lasts = (told: number, from: number, to: number): boolean => told * RATE >= from * ticks - 2 * RATE && told * RATE <= to * ticks + 2 * RATE;
  need(told === packets && at(head, 16) === samples && ticks >= 600 && lasts(at(movieHead, 16), played, samples) && lasts(at(trackHead, 20), played, samples), 'its tables don\'t agree on how long it is');
  // Several edits would play the same packets again and again.
  need(at(edit, 4) === 1 && at(edit, 16) === 0x10000 && lasts(at(edit, 8), played, played), 'it doesn\'t play as a whole and once');

  // The packets lie one behind the other and fill the sound's part, so none is there twice.
  const most = at(chunks, 4), changes = at(runs, 4), WHERE = 'its packets don\'t lie one behind the other'; let have = 0, from = data[0];
  need(chunks[1] - chunks[0] === 8 + 4 * most && changes > 0 && runs[1] - runs[0] === 8 + 12 * changes, FORM);
  for (let c = 0, run = -1; c < most; c++) {
    if (run + 1 < changes && at(runs, 8 + 12 * (run + 1)) === c + 1) run++;
    need(run >= 0 && at(runs, 16 + 12 * run) === 1, FORM);
    const n = at(runs, 12 + 12 * run); need(at(chunks, 8 + 4 * c) === from && n > 0 && have + n <= packets, WHERE);
    for (const end = have + n; have < end; have++) { const size = at(sizes, 12 + 4 * have); need(size > 0 && size <= LARGEST, `it has a packet of ${size} bytes`); from += size; }
    if (c === most - 1) need(run === changes - 1, FORM);
  }
  need(have === packets && from === data[1], WHERE);
}

/** Why the page can't have this file as the music of a zone that says `zone.music(seconds)`, or nothing. */
export function musicFault(bytes: Uint8Array, seconds: number): string | undefined {
  if (!(seconds > 0 && seconds <= LONGEST)) return `the zone's loop has ${seconds} s, and ${LONGEST} is the most`;
  try { look(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength), seconds); return undefined; } catch (e) {
    return `${e instanceof RangeError ? 'it is cut off' : (e as Error).message}. Only a file as ffmpeg makes it is taken: the SDK's README has the line for it, under Music`;
  }
}
