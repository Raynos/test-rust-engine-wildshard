// PNG in and out, comparing two pictures, and finding holes (pure magenta pixels).
import { crc32, deflateSync, inflateSync } from "node:zlib";

export interface Picture { width: number; height: number; rgba: Uint8Array }

export function decodePng(file: Uint8Array): Picture {
  const b = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  if (b.readUInt32BE(0) !== 0x89504e47) throw new Error("not a PNG");
  let width = 0, height = 0, channels = 0;
  const parts: Buffer[] = [];
  for (let at = 8; at < b.length;) {
    const size = b.readUInt32BE(at), type = b.toString("latin1", at + 4, at + 8), data = b.subarray(at + 8, at + 8 + size);
    if (type === "IHDR") {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      channels = ({ 0: 1, 2: 3, 4: 2, 6: 4 } as Record<number, number>)[data[9]] ?? 0;
      if (data[8] !== 8 || !channels || data[12]) throw new Error("only 8-bit PNGs without a palette or interlacing");
    } else if (type === "IDAT") parts.push(data);
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts)), stride = width * channels;
  if (raw.length !== (stride + 1) * height) throw new Error("the PNG is cut short");
  const px = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], from = y * (stride + 1) + 1, row = y * stride;
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? px[row + i - channels] : 0, up = y ? px[row + i - stride] : 0;
      const corner = y && i >= channels ? px[row + i - stride - channels] : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = up;
      else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner, a = Math.abs(p - left), c = Math.abs(p - up), d = Math.abs(p - corner);
        add = a <= c && a <= d ? left : c <= d ? up : corner;
      }
      px[row + i] = raw[from + i] + add;
    }
  }
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const s = i * channels, grey = channels < 3;
    rgba[i * 4] = px[s]; rgba[i * 4 + 1] = px[grey ? s : s + 1]; rgba[i * 4 + 2] = px[grey ? s : s + 2];
    rgba[i * 4 + 3] = channels === 4 ? px[s + 3] : channels === 2 ? px[s + 1] : 255;
  }
  return { width, height, rgba };
}

export function encodePng(p: Picture): Buffer {
  const stride = p.width * 4, raw = Buffer.alloc((stride + 1) * p.height);
  for (let y = 0; y < p.height; y++) raw.set(p.rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const chunk = (type: string, data: Buffer) => {
    const c = Buffer.alloc(data.length + 12);
    c.writeUInt32BE(data.length, 0); c.write(type, 4, "latin1"); data.copy(c, 8);
    c.writeUInt32BE(crc32(c.subarray(4, data.length + 8)), data.length + 8);
    return c;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(p.width, 0); head.writeUInt32BE(p.height, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw, { level: 6 })), chunk("IEND", Buffer.alloc(0))]);
}

export interface Difference { max: number; mean: number; changed: number; at: [number, number]; image: Picture }

/** max and mean are of the three colours, 0 to 255; `changed` is the share of pixels off
 *  by more than 2. The image shows the difference, eight times brighter. */
export function compare(a: Picture, b: Picture): Difference {
  if (a.width !== b.width || a.height !== b.height) throw new Error(`pictures differ in size: ${a.width}x${a.height} and ${b.width}x${b.height}`);
  const image = { width: a.width, height: a.height, rgba: new Uint8Array(a.rgba.length) };
  let max = 0, sum = 0, changed = 0, worst = 0;
  for (let i = 0; i < a.rgba.length; i += 4) {
    let most = 0;
    for (let c = 0; c < 3; c++) {
      const d = Math.abs(a.rgba[i + c] - b.rgba[i + c]);
      sum += d; if (d > most) most = d;
      image.rgba[i + c] = Math.min(255, d * 8);
    }
    image.rgba[i + 3] = 255;
    if (most > 2) changed++;
    if (most > max) { max = most; worst = i / 4; }
  }
  const n = a.width * a.height;
  return { max, mean: sum / (n * 3), changed: changed / n, at: [worst % a.width, Math.floor(worst / a.width)], image };
}

/** Pure magenta, with a little room for the display's colour conversion. */
export const isHole = (r: number, g: number, b: number) => r >= 245 && g <= 20 && b >= 245;

/** Pure cyan: the back side of closed rock, in pages whose testMode knows `backs`. One sees it where a piece is missing. */
export const isBack = (r: number, g: number, b: number) => r <= 20 && g >= 245 && b >= 245;

export interface Holes { pixels: number; box: [number, number, number, number] | null }
export function findHoles(p: Picture, is = isHole): Holes {
  let pixels = 0, x0 = p.width, y0 = p.height, x1 = -1, y1 = -1;
  for (let i = 0; i < p.width * p.height; i++) {
    if (!is(p.rgba[i * 4], p.rgba[i * 4 + 1], p.rgba[i * 4 + 2])) continue;
    const x = i % p.width, y = (i - x) / p.width;
    pixels++;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { pixels, box: pixels ? [x0, y0, x1, y1] : null };
}
/** Slits and pinholes thinner than a pixel, which `findHoles` can't see: at half size their magenta is mixed with what is
 *  beside it. Counts pixels that are clearly tinted with it while the picture two pixels away on both sides isn't. */
export function findSlits(p: Picture): Holes {
  const { width, height, rgba } = p, tint = (i: number) => Math.min(rgba[i * 4], rgba[i * 4 + 2]) - rgba[i * 4 + 1];
  let pixels = 0, x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 2; y < height - 2; y++) for (let x = 2; x < width - 2; x++) {
    const i = y * width + x;
    if (tint(i) <= 90 || Math.abs(rgba[i * 4] - rgba[i * 4 + 2]) >= 60) continue;
    if (!(tint(i - 2) < 45 && tint(i + 2) < 45) && !(tint(i - 2 * width) < 45 && tint(i + 2 * width) < 45)) continue;
    pixels++;
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  return { pixels, box: pixels ? [x0, y0, x1, y1] : null };
}

/** The share of the picture taken by its commonest colour (in steps of 8), leaving out
 *  the frame counter's strip. Near 1 means there is nothing in it. */
export function flatness(p: Picture, skipRows = 0): number {
  const count = new Map<number, number>();
  let n = 0, most = 0;
  for (let i = skipRows * p.width; i < p.width * p.height; i++) {
    const k = ((p.rgba[i * 4] >> 3) << 10) | ((p.rgba[i * 4 + 1] >> 3) << 5) | (p.rgba[i * 4 + 2] >> 3);
    const c = (count.get(k) ?? 0) + 1;
    count.set(k, c); n++;
    if (c > most) most = c;
  }
  return n ? most / n : 1;
}
