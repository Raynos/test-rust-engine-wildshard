import { crc32, deflateSync, inflateSync } from 'node:zlib';

export interface Pixels { data: Uint8Array; width: number; height: number }
const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

/** Reads PNG files, with or without a palette, as 8 bit RGBA with the top row first. */
export function decodePng(file: Uint8Array): Pixels {
  const buf = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  if (!buf.subarray(0, 8).equals(SIGNATURE)) throw new Error('it is not a PNG file');
  let width = 0, height = 0, depth = 8, type = 6, palette: Buffer | null = null, clear: Buffer | null = null;
  const parts: Buffer[] = [];
  for (let at = 8; at + 8 <= buf.length;) {
    const size = buf.readUInt32BE(at), name = buf.toString('latin1', at + 4, at + 8), body = buf.subarray(at + 8, at + 8 + size);
    if (name === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4); depth = body[8]; type = body[9];
      if (body[12] !== 0) throw new Error('it is an interlaced PNG; save it again without interlacing');
    } else if (name === 'PLTE') palette = body;
    else if (name === 'tRNS') clear = body;
    else if (name === 'IDAT') parts.push(body);
    else if (name === 'IEND') break;
    at += 12 + size;
  }
  const channels = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[type];
  if (!channels || width === 0 || height === 0) throw new Error('its PNG header is damaged');
  const raw = inflateSync(Buffer.concat(parts)), stride = Math.ceil((width * channels * depth) / 8), step = Math.max(1, (channels * depth) >> 3);
  if (raw.length < (stride + 1) * height) throw new Error('it ends too early');
  const lines = new Uint8Array(stride * height), data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)], from = y * (stride + 1) + 1, to = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= step ? lines[to + i - step] : 0, b = y > 0 ? lines[to + i - stride] : 0, c = i >= step && y > 0 ? lines[to + i - stride - step] : 0;
      let add = 0;
      if (filter === 1) add = a;
      else if (filter === 2) add = b;
      else if (filter === 3) add = (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        add = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      lines[to + i] = raw[from + i] + add;
    }
  }
  const sample = (x: number, y: number, c: number): number => {
    if (depth === 8) return lines[y * stride + x * channels + c];
    if (depth === 16) return lines[y * stride + (x * channels + c) * 2];
    const bit = x * depth;
    return (lines[y * stride + (bit >> 3)] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
  };
  const grey = depth < 8 ? 255 / ((1 << depth) - 1) : 1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const o = (y * width + x) * 4, v = sample(x, y, 0);
    if (type === 3) {
      if (!palette || v * 3 + 2 >= palette.length) throw new Error('its palette is damaged');
      data[o] = palette[v * 3]; data[o + 1] = palette[v * 3 + 1]; data[o + 2] = palette[v * 3 + 2]; data[o + 3] = clear?.[v] ?? 255;
    } else if (channels <= 2) {
      data[o] = data[o + 1] = data[o + 2] = v * grey;
      data[o + 3] = channels === 2 ? sample(x, y, 1) : clear && depth <= 8 && clear.readUInt16BE(0) === v ? 0 : 255;
    } else {
      data[o] = v; data[o + 1] = sample(x, y, 1); data[o + 2] = sample(x, y, 2); data[o + 3] = channels === 4 ? sample(x, y, 3) : 255;
    }
  }
  return { data, width, height };
}

export function encodePng({ data, width, height }: Pixels): Buffer {
  const chunk = (name: string, body: Buffer): Buffer => {
    const out = Buffer.alloc(12 + body.length);
    out.writeUInt32BE(body.length, 0); out.write(name, 4, 'latin1'); body.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = 8; head[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) raw.set(data.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
  return Buffer.concat([SIGNATURE, chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
