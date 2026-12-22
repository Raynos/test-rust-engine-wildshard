// Places the scattered flora should keep clear of, so trees and boulders do not
// grow through the dressing's set pieces: [x, z, radius]. Pure data, no
// imports, so flora.ts can spread it into its CLEARINGS:
//   import { DRESSING_CLEARINGS } from './dressing-clearings';
//   export const CLEARINGS = [ ...existing, ...DRESSING_CLEARINGS ];
// dressing.test.ts checks every set piece's colliders are covered.
export const DRESSING_CLEARINGS: [number, number, number][] = [
  // the Great Oak's roots and canopy reach beyond the oak clearing
  [-177, -35, 24],
  // the Canopy Walk: decks, bridges, ladder and net
  [-118, 51, 11], [-119, 42, 11], [-122, 34, 11], [-129, 29, 11], [-141, 25, 11], [-149, 27, 11], [-158, 30, 11], [-164, 35, 11],
  [-170, 41, 11], [-167, 49, 11], [-161, 56, 11], [-156, 62, 11], [-149, 67, 11], [-141, 69, 11], [-133, 69, 11], [-111, 62, 11],
  [-119, 65, 11], [-113, 36, 11], [-159, 22, 11], [-177, 46, 11], [-145, 77, 11], [-124, 73, 11],
  // the old oaks standing round the walk
  [-147, 44, 8], [-104, 50, 8], [-166, 72, 8],
  // the mill tower and wheelhouse
  [134, 64, 11],
  // the Millrace below the pond: the chute, the weir, the bridges
  [118, 99, 11], [110, 105, 11], [101, 110, 11], [91, 130, 11], [122, 82, 11], [109, 96, 11], [118, 109, 11], [95, 102, 11], [103, 118, 11],
  // the Boar Run's loop
  [15, 96, 11], [44, 101, 11], [63, 121, 11], [66, 148, 11], [61, 176, 11], [42, 197, 11], [12, 204, 11], [-15, 193, 11], [-26, 167, 11],
  [-17, 114, 11], [3, 102, 11], [30, 98, 11], [55, 109, 11], [47, 117, 11], [64, 162, 11], [54, 188, 11], [44, 180, 11], [28, 200, 11],
  [-23, 180, 11], [48, 163, 11], [-8, 112, 11], [-26, 139, 11], [-26, 153, 11], [20, 186, 11],
  // the boardwalk to the Sinkhole
  [149, 155, 11], [146, 165, 11],
  // Hob's Crag: ledges and the goat path
  [-47, -98, 11], [-60, -125, 11], [-74, -123, 11], [-54, -115, 11],
  // the Thistledown Leap and the shepherd's shelter under the High Beacon
  [-144, -173, 11], [-178, -199, 11], [-186, -203, 11],
  // the Tumbledown's loop
  [-39, 137, 11], [-46, 149, 11], [-36, 164, 11], [-41, 174, 11], [-51, 191, 11], [-54, 199, 11], [-70, 198, 11], [-81, 208, 11],
  [-83, 184, 11], [-69, 164, 11], [-66, 155, 11],
];
