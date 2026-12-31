// The window that pictures and milliseconds are taken in. Chrome takes no half point: asked for 1266 x 585 at 2 dots a point it says no, and keeps the
// window it had. Whoever doesn't look at the answer gets every picture in a wrong size, without an error. So these two look.

type Send = (method: string, params?: object) => Promise<any>;

/** `1266x584`, in dots. Both have to be even, as a point has two. */
export function sizeOf(text: string): [number, number] {
  const [w, h, more] = text.split('x').map(Number) as [number, number, number?];
  if (more !== undefined || !(w > 0) || !(h > 0) || w % 2 || h % 2) throw new Error(`size ${text}: two even numbers, such as 1266x584. A point has two dots, and Chrome takes no half point`);
  return [w, h];
}

/** Gives the window its size, or throws. */
export async function sizeWindow(send: Send, [w, h]: [number, number], mobile = false): Promise<void> {
  const said = await send('Emulation.setDeviceMetricsOverride', { width: w / 2, height: h / 2, deviceScaleFactor: 2, mobile });
  if (!said || said.error) throw new Error(`Chrome doesn't take ${w} x ${h}: ${said?.error?.message ?? 'no answer'}`);
}

/** The size that a PNG says it has. */
export function sizeOfPng(png: Uint8Array): [number, number] {
  const b = Buffer.from(png.buffer, png.byteOffset, png.byteLength);
  if (b.length < 24 || b.toString('latin1', 1, 4) !== 'PNG') throw new Error('that is no PNG');
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
}

/** What the page shows, as a PNG of just that size, or throws. */
export async function pictureOf(send: Send, [w, h]: [number, number]): Promise<Buffer> {
  const said = await send('Page.captureScreenshot', { format: 'png' });
  if (!said?.result?.data) throw new Error(`Chrome gives no picture: ${said?.error?.message ?? 'no answer'}`);
  const png = Buffer.from(said.result.data, 'base64'), is = sizeOfPng(png);
  if (is[0] !== w || is[1] !== h) throw new Error(`the picture is ${is[0]} x ${is[1]} and not ${w} x ${h}`);
  return png;
}
