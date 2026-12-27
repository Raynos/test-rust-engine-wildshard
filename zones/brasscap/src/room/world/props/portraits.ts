// Four rows of four woodcuts, 200 pixels to the side. See pack-wanted.sh.
export const PORTRAITS: Record<string, readonly number[]> = {
  bounty_dandy_jim: [0], bounty_coyote_kate: [1], bounty_deacon: [2],
  bounty_one_eyed_ezra: [3], bounty_three_finger_hale: [4], bounty_whitlock_twins: [5, 6],
  bounty_bess: [7], bounty_ma_hobb: [8], bounty_lariat_lou: [9], bounty_sawbones_mccready: [10],
  bounty_crowe: [11], bounty_gentleman_ash: [12],
};

let ink: HTMLImageElement | undefined;
export async function loadPortraits(): Promise<boolean> {
  if (ink) return true;
  const image = new Image();
  image.fetchPriority = 'low';
  image.src = '/' + 'wanted.png';
  try { await image.decode(); } catch { return false; }
  ink = image;
  document.documentElement.classList.add('portraits');
  return true;
}

export function portrait(c: CanvasRenderingContext2D, i: number, W: number, H: number): boolean {
  if (!ink) return false;
  const edge = H * 0.385;
  c.save();
  c.globalCompositeOperation = 'multiply';
  c.drawImage(ink, i % 4 * 200, (i >> 2) * 200, 200, 200, (W - edge) / 2, H * 0.295, edge, edge);
  c.restore();
  return true;
}
