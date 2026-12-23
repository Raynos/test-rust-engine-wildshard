// Pictures that hold nothing finer than half their size: sand, rubber, plain paint. Kept at full size they only cost room.

/** Numbers of 255 that a pixel may come back wrong by, and how many of all may be further off. */
const NEAR = 5, REST = .0025;

/** A repeating picture at half its size, again and again while nobody can tell. */
export function noFiner(d: Uint8Array, w: number, h: number): { d: Uint8Array; w: number; h: number } {
  while (w >= 64 && h >= 64 && w % 2 === 0 && h % 2 === 0) {
    const W = w / 2, H = h / 2, half = new Uint8Array(W * H * 4); let far = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) {
      const o = (2 * y * w + 2 * x) * 4 + c; half[(y * W + x) * 4 + c] = Math.round((d[o] + d[o + 4] + d[o + w * 4] + d[o + w * 4 + 4]) / 4);
    }
    // Seen as the graphics card draws it from the half: each pixel mixes the four nearest.
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const X = x >> 1, Y = y >> 1, X2 = (X + (x & 1 ? 1 : W - 1)) % W, Y2 = (Y + (y & 1 ? 1 : H - 1)) % H;
      for (let c = 0; c < 4; c++) {
        const v = (half[(Y * W + X) * 4 + c] * 9 + half[(Y * W + X2) * 4 + c] * 3 + half[(Y2 * W + X) * 4 + c] * 3 + half[(Y2 * W + X2) * 4 + c]) / 16;
        if (Math.abs(v - d[(y * w + x) * 4 + c]) > NEAR) far++;
      }
    }
    if (far > w * h * 4 * REST) break;
    d = half; w = W; h = H;
  }
  return { d, w, h };
}
