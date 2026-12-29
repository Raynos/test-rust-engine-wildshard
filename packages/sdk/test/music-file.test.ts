// A zone's music: what a page can play and hold in its memory, whatever the file says of itself.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { LONGEST, musicFault } from '../src/music-file.ts';
import { be32, m4a, part } from './helpers.ts';

const ROOT = join(import.meta.dirname, '../../..');
/** A part's insides with another number at that place. */
const put = (at: number, n: number) => (own: Buffer): Buffer => { const b = Buffer.from(own); b.writeUInt32BE(n, at); return b; };

test('what ffmpeg writes is fine, for the shortest loop and the longest', () => {
  for (const s of [1, 96, 112.9411, LONGEST]) assert.equal(musicFault(m4a(s), s), undefined, `${s} s`);
  // Longer, with nothing about the rate being doubled: what ffmpeg's own encoder says.
  const longer = (own: Buffer): Buffer => Buffer.from(own.toString('hex').replace('0380808022', '0380808025').replace('0480808014', '0480808017').replace('05808080021290', '0580808005129056e500'), 'hex');
  assert.equal(musicFault(m4a(96, { esds: longer }), 96), undefined);
});

test('hours of silence in a small file are refused, however short it says it is', () => {
  const hours = m4a(10_800); assert.ok(hours.length < 3e6, 'it would fit into a parcel');
  assert.match(musicFault(hours, 96)!, /lasts 1080\d\.\d s, and the zone says that its loop has 96/);
  assert.match(musicFault(hours, 10_800)!, /300 is the most/); assert.match(musicFault(m4a(96), NaN)!, /300 is the most/);
  assert.match(musicFault(m4a(10_800, { mdhd: put(16, 3e6), elst: put(8, 96_500) }), 96)!, /lasts 1080/);
  const heads: Parameters<typeof m4a>[1][] = [{ mvhd: put(16, 1e8) }, { tkhd: put(20, 1e8) }, { mdhd: put(16, 9e8) }, { mdhd: put(16, 32_000) }, { mvhd: put(12, 0) }];
  for (const head of heads) assert.match(musicFault(m4a(96, head), 96)!, /don't agree/);
  // Fewer sizes than packets, or one size for all of them.
  assert.match(musicFault(m4a(96, { stsz: put(8, 3000) }), 96)!, /form/); assert.match(musicFault(m4a(96, { stsz: () => be32(0, 4, 3000) }), 96)!, /form/);
  // The same bytes for every packet: a phone would copy each.
  const many = Math.ceil((1024 + 96.5 * 32_000) / 1024), alike = (size: number): Buffer => m4a(96, { mdat: () => Buffer.alloc(size), stsz: () => Buffer.concat([be32(0, 0, many), Buffer.alloc(4 * many, be32(size))]), stsc: () => be32(0, 1, 1, 1, 1), stco: (own) => Buffer.concat([be32(0, many), Buffer.alloc(4 * many, own.subarray(8, 12))]) });
  assert.match(musicFault(alike(2.9e6), 96)!, /a packet of 2900000 bytes/); assert.match(musicFault(alike(2000), 96)!, /one behind the other/);
  assert.match(musicFault(m4a(96, { stsz: (own) => Buffer.concat([own.subarray(0, 12), Buffer.alloc(own.length - 12)]) }), 96)!, /a packet of 0 bytes/);
  // The same packets again and again, by the list of what plays, or by the list of where they lie.
  assert.match(musicFault(m4a(96, { elst: () => be32(0, 2, 96_500, 1024, 0x10000, 96_500, 1024, 0x10000) }), 96)!, /whole and once/);
  for (const ms of [0, 1, 95_000, 9e6]) assert.match(musicFault(m4a(96, { elst: put(8, ms) }), 96)!, /whole and once/, `${ms} ms`);
  assert.match(musicFault(m4a(96, { stsc: put(12, 4e9) }), 96)!, /one behind the other/); assert.match(musicFault(m4a(96, { stts: put(12, 900_000) }), 96)!, /evenly/);
});

test('one that is too short for its loop would click, and is refused', () => assert.match(musicFault(m4a(95), 96)!, /a quarter of a second more/));

test('only the parts that plain music has are let in, each once', () => {
  const more = (tag: string) => (own: Buffer): Buffer => Buffer.concat([own, part(tag, Buffer.alloc(8))]);
  for (const [odd, why] of [
    [{ moov: more('mvex') }, /"mvex", which plain music hasn't got/], [{ moov: more('trak') }, /"trak" twice/], [{ stbl: more('stz2') }, /"stz2"/], [{ stbl: more('stsz') }, /"stsz" twice/], [{ stbl: more('co64') }, /"co64"/],
    [{ dinf: (b: Buffer): Buffer => put(24, 0)(b) }, /another file/], [{ stsd: put(4, 2) }, /more than one kind/], [{ stco: put(8, 0) }, /one behind the other/], [{ stco: put(8, 4e9) }, /one behind the other/], [{ stsc: put(16, 7) }, /another form/], [{ stsc: put(8, 0) }, /another form/], [{ tkhd: put(0, 0x01000000) }, /another form/],
    [{ mdhd: put(12, 48_000) }, /plain AAC/], [{ esds: (b: Buffer): Buffer => Buffer.from(b.toString('hex').replace('1290', '2b11'), 'hex') }, /plain AAC/], [{ esds: (b: Buffer): Buffer => Buffer.from(b.toString('hex').replace('05808080', '05808081'), 'hex') }, /plain AAC/], [{ mdat: (b: Buffer): Buffer => Buffer.concat([b, Buffer.from('more')]) }, /one behind the other/], [{ stbl: (b: Buffer): Buffer => b.subarray(0, 60) }, /cut off/],
  ] as [Parameters<typeof m4a>[1], RegExp][]) assert.match(musicFault(m4a(96, odd), 96) ?? 'nothing', why);
  const behind = Buffer.concat([m4a(96), part('moof', Buffer.alloc(8))]); assert.match(musicFault(behind, 96)!, /"moof"/);
  assert.equal(musicFault(Buffer.concat([m4a(96), part('free')]), 96), undefined); assert.match(musicFault(Buffer.concat([m4a(96), part('free'), part('free')]), 96)!, /"free" twice/);
  for (const b of ['', '#!/bin/sh and more', '\0\0\0\x08ftyp']) assert.match(musicFault(Buffer.from(b), 96)!, /README has the line/, b);
  const whole = m4a(1); for (let n = 0; n < whole.length; n += 7) assert.ok(musicFault(whole.subarray(0, n), 1), `cut after ${n} bytes`);
});

const ours = join(ROOT, 'out/music');
test("our own zones' music passes", { skip: !existsSync(ours) && 'no out/music here' }, () => {
  for (const zone of ['brasscap', 'cratefall', 'driftwood', 'glowfen', 'mossgate', 'nalati', 'pine-hollow', 'signal-dunes', 'sky-reach', 'village']) {
    const loop = Number(/zone\.music\(([\d.]+)\)/.exec(readFileSync(join(ROOT, 'zones', zone, 'zone.ts'), 'utf8'))![1]);
    assert.equal(musicFault(readFileSync(join(ours, `music-${zone}.m4a`)), loop), undefined, zone);
  }
});
