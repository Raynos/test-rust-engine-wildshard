// Colours that go together, and the light they stand in. Chosen by hand, then moved a little by the seed.
import { blend, hex, type RGB, type Rng } from './core.ts';
import type { Land, Level } from './plan.ts';

export interface Palette {
  name: string; grass: RGB[]; dry: RGB; dirt: RGB; rock: RGB[]; sand: RGB; snow: RGB; leaf: RGB[]; flower: RGB[]; bark: RGB;
  shallow: RGB; deep: RGB; wall: RGB[]; roof: RGB[]; metal: RGB; accent: RGB[]; tree: TreeKind[];
}
export type TreeKind = 'conifer' | 'round' | 'palm' | 'cypress' | 'acacia' | 'birch' | 'dead' | 'mushroom' | 'cactus' | 'blossom' | 'crystal';
type Row = [grass: string, dry: string, dirt: string, rock: string, sand: string, snow: string, leaf: string, flower: string, bark: string, water: string, wall: string, roof: string, metal: string, accent: string, tree: string];
const ROWS: Record<string, Row> = {
  meadow: ['#5f8f35 #87ab43 #4a7a34', '#c3b35a', '#8a6a42', '#8d8a7e #a59f8c', '#dcc894', '#f4f6f8', '#3f7a33 #5c9440 #7fae4a', '#f2d24a #e8607a #f6f2e6', '#6b4a30', '#58c0b4 #1d5f7e', '#efe4cc #e0c8a0 #c98f6a', '#b5533a #8d3f34 #6d5a50', '#5f6b70', '#d8452f #2f6fa8', 'round birch cypress'],
  autumn: ['#8c8a3c #a99a45 #6f7a38', '#d0a44a', '#7a5436', '#86796c #9d8d7a', '#d2b782', '#f2f0ea', '#c8602a #dd9030 #a83c28', '#e8c04a #d86a3a #f0e0c0', '#54382a', '#5aa39a #24505e', '#e8d9bd #b98a62 #8d6a50', '#5a4a48 #7c3a2c #40505a', '#6a5a4a', '#d8902f #7a2f3a', 'round birch conifer'],
  desert: ['#a8a860 #b9ac68 #96985a', '#d8b878', '#b87a4a', '#c07a50 #d89a68', '#eac48c', '#f8efe0', '#7c9450 #98a860 #5f7f48', '#f0a050 #e05a5a #f5e6c0', '#7a5a3c', '#4fc4b8 #17687c', '#ecd2a4 #dcae7c #c98a5c', '#c8683c #4a8a94 #e0b070', '#a0784a', '#2f8a96 #d8502c', 'palm cactus acacia'],
  redrock: ['#8f9a50 #a8a058 #74884a', '#d49a5c', '#a8502f', '#b8502e #dc8450', '#e4a870', '#fbf0e6', '#5c8a4a #7f9c50 #46703e', '#f2c04a #e86a4a #fff0d8', '#6a4630', '#46b8a8 #1c6470', '#dca47a #c07850 #ecd0a8', '#7a3a2c #4f7f80 #b06038', '#8a5a3c', '#30949a #f0b840', 'acacia conifer dead'],
  savanna: ['#b5a24c #c9b45a #98964a', '#dcc070', '#a0643a', '#9a8468 #b89c78', '#e2c088', '#f6f0e2', '#7a9440 #94a64a #5f7c3a', '#f0c850 #d8683c #f8ecd0', '#6c4c34', '#5ab4a0 #2a6068', '#e4c090 #c8905c #a86c44', '#c0a060 #8c5a38 #d8b878', '#806040', '#d85a2c #f0c040', 'acacia round palm'],
  alpine: ['#6a9446 #86a850 #54803e', '#b4ac60', '#7c6650', '#7f858c #a0a4a6', '#cfc8b4', '#f6f9fc', '#2f5f42 #3f7450 #56875a', '#b478d0 #f4e060 #ffffff', '#5a4232', '#6cc4cc #1f5a86', '#ece4d6 #a07850 #cfc0a8', '#5c6470 #7a4634 #3f5058', '#667078', '#c83c34 #f0c448', 'conifer birch'],
  tropical: ['#4f9c3c #74b444 #35803c', '#b8bc58', '#96684a', '#6f7468 #8c9080', '#f4e2b4', '#ffffff', '#2f8a3c #4fa844 #1f6f44', '#f05a7c #ffb03c #fff4e0', '#806044', '#5fe0cc #0f7aa0', '#fff4e0 #f4c89c #a8dcd4', '#e8803c #3c8c9c #c84c3c', '#7a8a8c', '#f05048 #18a0a8', 'palm round'],
  volcanic: ['#5a7040 #74803e #44603c', '#8c7c4c', '#4a3a34', '#3c383a #575053', '#4e484a', '#d8d0c8', '#3c6440 #587848 #7a8440', '#f07030 #f0c040 #f0e0d0', '#3a2c28', '#3aa49c #123e50', '#8c7c74 #5c5050 #b09c8c', '#c0442c #3c3c44 #7c3428', '#58545c', '#ff7030 #ffc040', 'dead round conifer'],
  blossom: ['#7fae50 #9abf5c #649a4c', '#cfc070', '#947050', '#90889a #aca2b0', '#ecd8c0', '#faf6fa', '#f0a0bc #f8c4d4 #e47ca4', '#ffffff #f06c98 #ffd860', '#5c4038', '#7cccc8 #2c6c90', '#f8f0e8 #d8b8b0 #a86c60', '#5c4c60 #3c5868 #a04450', '#70687c', '#d83c50 #5c6cc0', 'blossom round cypress'],
  lavender: ['#8aa85c #a4b86c #749a58', '#d4c488', '#a08064', '#b4aca0 #ccc4b4', '#e8d8b8', '#fafafa', '#5c7c4c #7c9860 #48684c', '#8c6cc8 #a888dc #7050b4', '#6c5440', '#70c0c0 #2c6488', '#f4e8d0 #e4c8a4 #dcb088', '#d07c54 #bc6444 #e0a070', '#7c8088', '#7050b4 #f0c050', 'cypress round birch'],
  arctic: ['#8c9c7c #a4ac84 #788c74', '#b8b498', '#78706c', '#6c7884 #98a4b0', '#dce4e8', '#f8fcff', '#3c5c54 #547468 #2c4c4c', '#f0f8ff #a8c8f0 #ffd8e0', '#4c4440', '#a0e4ec #2c6c9c', '#c8505c #e8e4dc #4c7c9c', '#344450 #5c6c78 #8c3c3c', '#7c8c98', '#f06048 #f8c840', 'conifer dead birch'],
  glow: ['#3c7c6c #58987c #2c6460', '#7c9c88', '#544c5c', '#5c587c #7c749c', '#a49cb4', '#e8e8f8', '#30a090 #50c0a0 #8c60c0', '#ff80d0 #80f0ff #ffe080', '#4c3c54', '#50e0d8 #203c80', '#c4b8d8 #8c7cac #e4d4e8', '#6c4c9c #307c8c #a04c80', '#6c70a0', '#ff70c0 #60e8ff', 'mushroom crystal round'],
};
const FIT: Record<Land, string[]> = {
  plain: ['meadow', 'autumn', 'lavender', 'savanna', 'blossom', 'alpine'], islands: ['tropical', 'meadow', 'blossom', 'arctic', 'glow', 'volcanic'],
  canyon: ['redrock', 'desert', 'savanna', 'alpine', 'glow'], forest: ['autumn', 'alpine', 'glow', 'blossom', 'meadow', 'tropical', 'arctic'],
  city: ['meadow', 'desert', 'blossom', 'autumn', 'arctic', 'glow', 'tropical'], dunes: ['desert', 'redrock', 'savanna', 'volcanic', 'glow'],
  mountains: ['alpine', 'arctic', 'autumn', 'volcanic', 'blossom', 'redrock'], stacked: ['blossom', 'meadow', 'glow', 'lavender', 'autumn', 'tropical', 'redrock'], seacaves: ['meadow', 'tropical', 'lavender', 'volcanic', 'arctic', 'redrock'],
};

export function paletteOf(land: Land, r: Rng): Palette {
  const name = r.pick(FIT[land]), row = ROWS[name], other = ROWS[r.pick(FIT[land])];
  // A share of a sister palette and a small push on each colour, so no two zones have the same green.
  const lean = r.range(0, 0.22), push: RGB = [r.range(0.9, 1.1), r.range(0.93, 1.07), r.range(0.9, 1.1)];
  const list = (i: number): RGB[] => { const b = other[i].split(' '); return row[i].split(' ').map((s, k) => { const c = blend(hex(s), hex(b[k % b.length]), lean), j = r.range(0.92, 1.08); return [Math.min(0.95, c[0] * push[0] * j), Math.min(0.95, c[1] * push[1] * j), Math.min(0.95, c[2] * push[2] * j)] as const; }); };
  const [shallow, deep] = list(9);
  return { name, grass: list(0), dry: list(1)[0], dirt: list(2)[0], rock: list(3), sand: list(4)[0], snow: list(5)[0], leaf: list(6), flower: list(7), bark: list(8)[0], shallow, deep, wall: list(10), roof: list(11), metal: list(12)[0], accent: list(13), tree: r.shuffle(row[14].split(' ') as TreeKind[]) };
}

export interface Mood {
  name: string; azimuth: number; elevation: number; sun: RGB; sunPower: number; up: RGB; down: RGB; zenith: RGB; horizon: RGB; below: RGB;
  fog: RGB; fogDensity: number; low: number; exposure: number; halo: RGB; /** 0 by day to 1 at night: how brightly lamps and windows shine. */ lit: number; glow: number; stars: number; clouds: number;
}
type MoodRow = [elevation: [number, number], sun: string, power: number, up: string, upPower: number, down: string, downPower: number, zenith: string, horizon: string, below: string, fog: number, exposure: number, lit: number, stars: number, clouds: number];
const MOODS: Record<string, MoodRow> = {
  noon: [[42, 60], '#fff3dc', 4.8, '#8fb8f0', 1.5, '#7a7048', 0.5, '#2f6cc4', '#b4d4ee', '#8c9a90', 0.0006, 1, 0, 0, 0.45],
  morning: [[24, 36], '#ffe4bc', 4.6, '#92b4e8', 1.4, '#80684c', 0.5, '#3c78c8', '#dce0dc', '#94948c', 0.0008, 1, 0, 0, 0.3],
  breezy: [[34, 48], '#fff0d4', 4.4, '#9cc0ec', 1.6, '#707850', 0.5, '#3f86cc', '#c8dcec', '#8c9c98', 0.0007, 1, 0, 0, 0.75],
  golden: [[13, 20], '#ffc078', 5.4, '#8c98d0', 2, '#a06c4c', 0.9, '#4870b4', '#fbc890', '#a07c6c', 0.0006, 1.05, 0.25, 0, 0.5],
  dusk: [[7, 11], '#ff9060', 5, '#8c84c8', 2.4, '#a06470', 1.1, '#38468c', '#f89878', '#785068', 0.0006, 1.15, 0.65, 0.25, 0.6],
  rose: [[10, 16], '#ffb0a0', 4.8, '#a094d0', 2, '#a06c78', 0.9, '#6c7cc8', '#fcc4b8', '#a4808c', 0.0006, 1.05, 0.35, 0.05, 0.4],
  moon: [[34, 52], '#a4c0ff', 1.5, '#5c74b8', 1.5, '#38405c', 0.9, '#0c1638', '#2c4478', '#141c34', 0.0006, 1.35, 1, 1, 0.3],
  mist: [[22, 34], '#fff0d8', 3.6, '#b0c4d8', 1.7, '#808478', 0.7, '#88a4c0', '#d8e0e0', '#a8b0ac', 0.0009, 1.05, 0.3, 0, 0.6],
  aurora: [[24, 38], '#90e0e8', 1.4, '#5480ac', 1.6, '#38506c', 0.9, '#0a1c38', '#286478', '#10202c', 0.0006, 1.35, 1, 1, 0.15],
};
const BY_LEVEL: Record<Level, string[]> = { 0: ['noon', 'morning', 'breezy'], 1: ['golden', 'dusk', 'rose', 'golden'], 2: ['moon', 'mist', 'aurora', 'moon', 'aurora'] };

export function moodOf(level: Level, r: Rng): Mood {
  const name = r.pick(BY_LEVEL[level]), m = MOODS[name], wash = (s: string, k = 1): RGB => { const c = hex(s); return [c[0] * k * r.range(0.93, 1.07), c[1] * k * r.range(0.95, 1.05), c[2] * k * r.range(0.93, 1.07)]; };
  // The sun stands behind or beside whoever arrives from the south-east, so shapes show their light side and their shade.
  const horizon = wash(m[8]);
  return {
    name, azimuth: r.pick([r.range(35, 85), r.range(195, 245), r.range(95, 125)]), elevation: r.range(...m[0]), sun: wash(m[1]), sunPower: m[2] * r.range(0.95, 1.08), up: wash(m[3], m[4]), down: wash(m[5], m[6]),
    zenith: wash(m[7]), horizon, below: wash(m[9]), fog: horizon, fogDensity: m[10] * r.range(0.7, 1.1), low: r.chance(0.4) ? r.range(0.0002, 0.0006) : 0, exposure: m[11], halo: horizon, lit: m[12], glow: m[12] > 0.5 ? r.range(0.3, 0.6) : r.range(0, 0.15), stars: m[13], clouds: m[14] * r.range(0.6, 1.3),
  };
}
