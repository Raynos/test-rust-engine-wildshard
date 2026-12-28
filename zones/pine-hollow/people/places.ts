// Where everybody is at home, in metres of the zone: x, the floor's height, z. The room's builders say it while they build
// (`ANCHORS` in its src/world/kit.ts); this is what they said for the version that the zone is made from.
export type P3 = readonly [x: number, y: number, z: number];
export const HOMES: Record<string, P3> = {
  cook: [-51.06, 9.89, 122.49], skinner: [-51.56, 10.03, 129.91], woodcutter: [-56.88, 7.5, 132.22],
  stablehand: [-43.57, 9.54, 124.21], fletcher: [-50.33, 9.98, 118.59], carter: [70.5, -58, -13.5], sweeper: [62, -58, -23.5],
  tinker: [73.5, -58, -19.5], runner: [50.5, -58, -21], silkgatherer: [9.3, 130.5, 25.4], lamptender: [-13.6, 130.5, 22.2],
  acolyte: [4.2, 130.5, 15.6], boughwarden: [-4.8, 130.5, 23.5], warden: [-57.47, 10.75, 120.05],
  huntmaster: [-55.98, 9.77, 126.91], quartermaster: [-46.84, 9.77, 121.06], tanner: [72.91, 8.87, 200.31],
  ranger: [60.62, 8.41, 86.53], jory: [-146.6, 2.99, 209.6], sawyer: [-173.42, 8.12, 43.22], miller: [130.86, 6.44, 31.82],
  lifttender: [67.14, 4.69, -47.4], speaker: [-7.09, 131.1, 15.89], weaver: [11.74, 130.5, 14.81],
  herbalist: [-14.03, 130.5, 10.46], songkeeper: [1.75, 130.5, 14.47], sentinel: [15.96, 130.5, 20.82],
  archivist: [-8.28, 133, 107.41], sorrel: [-63.35, 137, -93.89], fishwife: [41.77, -58, -10.17],
  orefactor: [46.33, -58, -1.96], brewer: [68.13, -58, -6.39], lampwright: [74.94, -58, -28.5], porter: [64.6, -58, -30.8],
  oldminer: [51.8, -58, -30.2], thane: [33, -56.95, -22], cartmaster: [97, -57.65, 8], delver: [44.5, -84, 42.6],
  smith: [-20, -84, 47.2], striker: [-36.7, -84, 47.2], bellowshand: [-31.2, -84, 57.2], prentice: [-19.1, -84, 65.2],
};
