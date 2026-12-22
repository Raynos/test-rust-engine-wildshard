// Cut: the room fetched its baked rock over the network. Here it is files in assets/, packed by tools/import-rock.ts.
import { readFileSync } from 'node:fs';
import { brotliDecompressSync } from 'node:zlib';

const ASSETS = new URL('../../assets/', import.meta.url);
export async function fetch(path: string): Promise<Response> { return new Response(brotliDecompressSync(readFileSync(new URL(`${path.replace(/^\/+/, '')}.br`, ASSETS)))); }
