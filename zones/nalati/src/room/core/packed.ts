// The game's built files (the bodies, the horse, the camp, the rocks, the trees, the bushes: .glb and .bin) are
// gzipped in place by the build (vite.config.ts "packed-files"; the load budget, docs/FEEL.md): a server sends them
// as plain bytes, and 4.6 MB fetched before the phone's title was 1.1 MB of it to spare. The game unpacks what it
// fetches. A file that is not packed (the dev server, a build without the step, a host that already undid it) is
// read as it is: a gzip stream begins 1f 8b, and none of the game's own files do.
//
// The unpacked bytes go straight into one buffer of the size the gzip's last four bytes give (no list of pieces
// joined at the end, no second copy): the page's memory is the budget that is thin.

/** A fetched file's bytes, unpacked if the build packed it. */
export async function unpacked(res: Response): Promise<ArrayBuffer> {
  const buf = await res.arrayBuffer();
  const n = buf.byteLength;
  const b = new Uint8Array(buf);
  if (n < 18 || b[0] !== 0x1f || b[1] !== 0x8b) return buf;
  // ISIZE: the unpacked length, mod 2^32 (every file is far under 4 GB)
  const size = (b[n - 4] | (b[n - 3] << 8) | (b[n - 2] << 16) | (b[n - 1] << 24)) >>> 0;
  const out = new Uint8Array(size);
  const ds = new DecompressionStream('gzip');
  const w = ds.writable.getWriter();
  // a broken file is the reader's error below
  w.write(b).then(() => w.close()).catch(() => {});
  const r = ds.readable.getReader();
  let at = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    out.set(value, at);
    at += value.byteLength;
  }
  return out.buffer;
}
