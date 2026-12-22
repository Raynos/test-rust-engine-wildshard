// Cut: the room fetched its models and pictures over the network. Here they are files in assets/, the same on every build.
import { readFileSync } from 'node:fs';

const ASSETS = new URL('../../assets/', import.meta.url);
export async function fetch(path: string): Promise<Response> { return new Response(readFileSync(new URL(path.replace(/^\/+/, ''), ASSETS))); }
