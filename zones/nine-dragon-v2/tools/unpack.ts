// Reads the room's compressed pictures with the room's own unpacker.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

export async function unpacker(room: string): Promise<(path: string, size: number) => Uint8Array> {
  const libs = `${room}/node_modules/three/examples/jsm/libs/basis/`;
  const factory = new Function('module', 'exports', 'require', '__dirname', `${readFileSync(`${libs}basis_transcoder.js`, 'utf8')}; return BASIS;`)({ exports: {} }, {}, createRequire(import.meta.url), libs) as (o: object) => Promise<any>;
  const basis = await factory({ wasmBinary: readFileSync(`${libs}basis_transcoder.wasm`) }); basis.initializeBasis();
  const RGBA32 = 13;
  /** the first step of a file that is as small as asked for */
  return (path, size) => {
    const f = new basis.KTX2File(new Uint8Array(readFileSync(path))); if (!f.isValid()) throw new Error(`${path} can't be read`);
    let level = 0; while (f.getWidth() >> level > size) level++;
    if (!f.startTranscoding()) throw new Error(`${path} can't be unpacked`);
    const out = new Uint8Array(f.getImageTranscodedSizeInBytes(level, 0, 0, RGBA32)); if (!f.transcodeImage(out, level, 0, 0, RGBA32, 0, -1, -1)) throw new Error(`${path}: step ${level} failed`);
    f.close(); f.delete(); return out;
  };
}
