// How the words of a painted board are fitted to it. Every board in the zone is
// a piece of one page (props/prints.ts), painted lines round it; this says what
// size each line of words is lettered at, so that none is ever wider than the
// room inside those lines. No canvas in here: whoever paints gives the width of
// a word, so a test can ask the same question of every sign there is.

/** Sizes are told on a board 512 by 128, whatever the real one's size: its height, and the width its words may take. */
export const SIGN_H = 128;
export const SIGN_ROOM = 512 - 56;

export interface SignLine {
  text: string;
  /** Letter size, on a board SIGN_H high. */
  size: number;
  /** Middle of the line, down from the top of the board. */
  y: number;
}

/** How wide some words come out at a size. */
export type WidthOf = (text: string, px: number) => number;

/** The largest size, `from` or under, at which `text` keeps to the room. */
export function fitSize(text: string, from: number, width: WidthOf): number {
  let size = from;
  while (size > 6 && width(text, size) > SIGN_ROOM) size--;
  return size;
}

/** Under this the small line is hard to read off a board from the road: it is broken in two instead. */
const SMALL = 17;

/** The two halves of a line broken as near its middle as it will go, at a dot if there is one near enough. */
export function halves(text: string): [string, string] | null {
  let best: [string, string] | null = null;
  let least = Infinity;
  for (let i = text.indexOf(' '); i >= 0; i = text.indexOf(' ', i + 1)) {
    const a = text.slice(0, i).replace(/\s*·$/, '');
    const b = text.slice(i + 1).replace(/^·\s*/, '');
    if (!a || !b) continue;
    const dot = a.length < i || b.length < text.length - i - 1;
    const off = Math.abs(a.length - b.length) - (dot ? 12 : 0);
    if (off < least) {
      least = off;
      best = [a, b];
    }
  }
  return best;
}

/** The lines of a board: its name, and under it what it adds, in one line or two. */
export function letterSign(text: string, sub: string | undefined, width: WidthOf): SignLine[] {
  const label = text.toUpperCase();
  if (!sub) return [{ text: label, size: fitSize(label, 74, width), y: SIGN_H * 0.54 }];
  const small = sub.toUpperCase();
  const one = fitSize(small, 24, width);
  const two = one < SMALL ? halves(small) : null;
  if (!two) return [{ text: label, size: fitSize(label, 58, width), y: SIGN_H * 0.42 }, { text: small, size: one, y: SIGN_H * 0.8 }];
  const size = Math.min(fitSize(two[0], 20, width), fitSize(two[1], 20, width));
  return [
    { text: label, size: fitSize(label, 48, width), y: SIGN_H * 0.34 },
    { text: two[0], size, y: SIGN_H * 0.65 },
    { text: two[1], size, y: SIGN_H * 0.83 },
  ];
}
