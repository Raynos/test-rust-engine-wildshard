// Cut: the room fetched its baked rock and its packs of models over the network. Here they are files in assets/, put there by tools/import-rock.ts.
import { existsSync, readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

/** Paths as the room asks for them, '/world/height.bin' or '/packs/street.pack'. The packs are zipped already and stay as they are. */
export async function fetch(path: string): Promise<Response> {
  const file = new URL(`../../assets${path}`, import.meta.url), packed = new URL(`${file.href}.br`);
  if (existsSync(packed)) return new Response(new Uint8Array(brotliDecompressSync(readFileSync(packed))));
  return existsSync(file) ? new Response(new Uint8Array(readFileSync(file))) : new Response(null, { status: 404 });
}
