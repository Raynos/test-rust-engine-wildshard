// When does a place stand finished? For whoever weighs it (`tools/pages/weight.ts`) or times it (`price.ts`).
/** Milliseconds for which the detail has to stand still. It climbs long after the last file is there: in the city for 40 s, in small steps. In the
 *  wood it once stood at 0.71 for 3 s and then went on to 1, and a page was weighed there with a sixth of its triangles missing. */
const STILL = 10_000, MOST = 120_000;
export interface Stream { detail: number; brain: { queued: number; in_flight: number; easing: number } }

/** Waits until nothing is on its way and the detail stands still. `rests` false: it never did. */
export async function atRest(look: () => Promise<Stream>, still = STILL, most = MOST, step = 300): Promise<{ rests: boolean; detail: number; seconds: number }> {
  const began = Date.now(), took = () => (Date.now() - began) / 1000;
  let since = began, stood = NaN;
  while (Date.now() - began < most) {
    await new Promise((r) => setTimeout(r, step));
    const { detail, brain } = await look();
    if (detail !== stood || brain.queued + brain.in_flight + brain.easing >= 20) since = Date.now();
    stood = detail;
    if (Date.now() - since >= still) return { rests: true, detail, seconds: took() };
  }
  return { rests: false, detail: stood, seconds: took() };
}
