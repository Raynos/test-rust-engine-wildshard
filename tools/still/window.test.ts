import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pictureOf, sizeOf, sizeWindow } from './window.ts';

/** The first 24 bytes of a PNG, more of it nobody reads here. */
const png = (w: number, h: number) => { const b = Buffer.alloc(24); b.write('\x89PNG\r\n\x1a\n', 0, 'latin1'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b.toString('base64'); };
/** Chrome as it answers: no to a half point, and the picture has the size that the window really has. */
const chrome = () => { let is = [1512, 826]; return async (method: string, p: any = {}) => {
  if (method === 'Page.captureScreenshot') return { result: { data: png(is[0]!, is[1]!) } };
  if (!Number.isInteger(p.width) || !Number.isInteger(p.height)) return { error: { message: 'Invalid parameters, int32 value expected' } };
  is = [p.width * p.deviceScaleFactor, p.height * p.deviceScaleFactor]; return { result: {} };
}; };

test('a size is two even numbers', () => {
  assert.deepEqual(sizeOf('1266x584'), [1266, 584]);
  for (const bad of ['1266x585', '633x584', '1266', '1266x', '0x584', 'x', '2x2x2']) assert.throws(() => sizeOf(bad), /two even numbers/, bad);
});

test('what Chrome refuses is an error', async () => {
  await assert.rejects(sizeWindow(chrome(), [1266, 585]), /doesn't take 1266 x 585: Invalid parameters/);
  await assert.rejects(sizeWindow(async () => undefined, [1266, 584]), /no answer/);
});

test('a picture of another size than was asked for is an error', async () => {
  const send = chrome();
  await assert.rejects(pictureOf(send, [1266, 584]), /1512 x 826 and not 1266 x 584/);
  await sizeWindow(send, [1266, 584]);
  assert.equal((await pictureOf(send, [1266, 584])).length, 24);
  await assert.rejects(pictureOf(async () => ({ error: { message: 'closed' } }), [2, 2]), /no picture: closed/);
});
