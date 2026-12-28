// Who is at a post in the town: behind each counter, at a bench or a pump, and the guests of the hotel, the bank and the assay office.
// The places are the game's own as it builds the town once the story is over (stage 4): its src/world/places/spots.ts, `ROOM_MARKS` and `WORK_SPOTS`,
// of which src/chars/shopWorkers.ts picks these. A place is x, y, z in that game's metres, and the way they face.
export type Post = readonly [id: string, does: string, x: number, y: number, z: number, yaw: number, /** what they work at, over the floor; for `paper` the seat */ top?: number];
export const POSTS: readonly Post[] = [
  ['saloon-bar', 'wipe', 245.65, 250.74, 78.36, -3.142, 1.09],
  ['saloon-cards', 'cards', 244.462, 250.74, 73.524, -1.112, 0.768],
  ['sheriff-floor', 'sweep', 215.0, 250.74, 60.6, 2.071, 0.0],
  ['guns-bench', 'hammer', 209.58, 250.74, 91.18, -1.571, 0.92],
  ['store-stock', 'crate', 247.5, 250.74, 100.1, 0.0, 0.0],
  ['telegraph-bench', 'paper', 240.5, 250.74, 49.02, 0.0, 0.475],
  ['fitch-pump', 'pump', 221.8, 250.4, 86.72, 3.142, 1.21],
  ['joiner-trestles', 'saw', 216.9, 250.4, 126.22, 3.142, 0.92],
  ['saloon-rail', 'smoke', 234.716, 250.4, 79.2, -1.571, 1.1],
  ['livery-yard', 'horse', 206.9, 250.4, 112.4, -1.571, 0.0],
  ['street-wagon', 'crate', 225.7, 250.4, 100.1, -1.321, 0.0],
  ['street-wagon-tail', 'crate', 223.68, 250.4, 98.05, 0.25, 0.0],
  ['mesa-porch', 'sweep', 218.7, 250.74, 79.6, 0.0, 0.0],
  ['bank-porch', 'sweep', 237.3, 250.74, 64.1, 3.142, 0.0],
  ['depot-wagon', 'crate', 234.15, 250.4, 117.6, -1.571, 0.0],
  ['depot-porch', 'crate', 236.85, 250.74, 118.4, 1.571, 0.0],
  ['railroad-house-porch', 'sweep', 218.8, 250.74, 47.4, 0.0, 0.0],
  ['bakery-porch', 'sweep', 218.9, 250.74, 32.6, 3.142, 0.0],
];
/** Whoever came back to their own house: Constance Ivey, Lemuel Pike and Dorothea Quill. */
export const KEEPERS: readonly Post[] = [
  ['hotel', 'talk', 210.4, 250.74, 80.45, 1.571],
  ['bank', 'talk', 244.3, 250.74, 61.05, -1.571],
  ['assay', 'talk', 242.95, 250.74, 108.19, -1.571],
];
/** Their guests, in the order in which the game lays their places. */
export const GUESTS: readonly Post[] = [
  ['hotel-guest-0', 'sit_cards', 214.527, 250.74, 80.659, 0.729],
  ['hotel-guest-1', 'sit', 214.538, 250.74, 81.951, 2.429],
  ['hotel-guest-2', 'sit_lean', 213.894, 250.74, 80.775, -2.854],
  ['hotel-guest-3', 'talk', 214.7, 250.74, 77.05, 2.471],
  ['hotel-guest-4', 'lean', 215.3, 250.74, 76.25, -0.671],
  ['bank-guest-0', 'talk', 242.52, 250.74, 61.05, 1.571],
  ['bank-guest-1', 'lean', 241.55, 250.74, 60.95, 1.371],
  ['bank-guest-2', 'talk', 240.7, 250.74, 60.05, -0.871],
  ['bank-guest-3', 'lean', 240.15, 250.74, 60.65, 2.271],
  ['assay-guest-1', 'lean', 240.95, 250.74, 109.05, 2.071],
  ['assay-guest-0', 'talk', 241.0, 250.74, 108.39, 1.571],
  ['assay-guest-2', 'talk', 240.35, 250.74, 111.9, 0.0],
];
