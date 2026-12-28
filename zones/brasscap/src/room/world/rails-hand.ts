// Guards set by hand where the scan (rails-data.ts) left a real fall open:
// short pieces it dropped for want of footing on a straight line, and the
// breach in Perdition's coach road rail (docs/round-1/world.md, "Left out:
// rail these by hand"). Each gets the same collider as a scanned guard and a
// body of its kind (props/guards.ts). Ends are at the feet, on the ground or
// the deck, read from the game's own collision.
//
// Not here, because they are railed already by their own model: the Longrope
// top station deck (crossings.ts rails it all round, with a chain across the
// launch; the scan's pieces there were the tops of those rails) and the
// standing spans of Perdition's coach road rail.
import type { RailSegment } from './rails-data.ts';

export const HAND_RAILS: RailSegment[] = [
  // the Rim Run: a step between two scanned pieces
  { id: 'hand-brasscap-1', place: 'brasscap', a: [308.29, 250.94, 128.79], b: [307.79, 250.59, 129.79], kind: 'rocks', why: 'rim beside the Rim Run course, 71 m fall' },
  // the Rim Run: the square pit in the open ground, 27 m deep, which the scan guarded on its south side alone (brasscap-39)
  { id: 'hand-brasscap-2', place: 'brasscap', a: [316.79, 250.83, 125.21], b: [316.79, 250.8, 122.79], kind: 'rail', why: 'the pit beside the Rim Run course, 28 m fall' },
  { id: 'hand-brasscap-3', place: 'brasscap', a: [316.79, 250.8, 122.79], b: [319.21, 250.61, 122.79], kind: 'rail', why: 'the pit beside the Rim Run course, 28 m fall' },
  { id: 'hand-brasscap-4', place: 'brasscap', a: [319.21, 250.61, 122.79], b: [319.21, 250.48, 125.21], kind: 'rail', why: 'the pit beside the Rim Run course, 28 m fall' },
  // the top of Mission Butte
  { id: 'hand-mission-1', place: 'mission', a: [67.21, 335.63, 229.71], b: [66.21, 335.11, 229.71], kind: 'rocks', why: 'rim of the top of mission butte, 61 m fall' },
  { id: 'hand-mission-2', place: 'mission', a: [87.21, 334.87, 208.21], b: [87.21, 335.45, 209.21], kind: 'rocks', why: 'rim of the top of mission butte, 60 m fall' },
  // the Lazy K yard
  { id: 'hand-lazy_k-1', place: 'lazy_k', a: [455.71, 247.48, 217.21], b: [455.71, 248.52, 218.21], kind: 'fence', why: 'rim of the Lazy K yard, 39 m fall' },
  // Perdition's coach road: the span of its rail that is gone through and has nothing in it (the coach fills the upper breach, the scan guards the lower)
  { id: 'hand-perdition-breach', place: 'perdition', a: [215.4, 119.12, 247.4], b: [213.4, 120.15, 250.6], kind: 'rope', why: 'the breach in the coach road rail, 81 m fall' },
  // Perdition's terrace, along the lip itself. The scan's two pieces here (perdition-30 and 35, taken out) stood half a
  // metre and more down the slope past it, their tops at the knee of whoever walked inside, who stepped over; and there
  // was a metre open to the north of them, and more between the last scanned piece and the first post of the coach road
  { id: 'hand-perdition-lip-1', place: 'perdition', a: [211.7, 120.38, 273], b: [212, 120.14, 271.5], kind: 'rail', why: 'lookout edge (perdition), 60 m fall' },
  { id: 'hand-perdition-lip-2', place: 'perdition', a: [212, 120.14, 271.5], b: [211.85, 120.43, 268.1], kind: 'rail', why: 'lookout edge (perdition), 60 m fall' },
  { id: 'hand-perdition-lip-3', place: 'perdition', a: [211.29, 120.46, 264.71], b: [211.4, 120, 263], kind: 'rail', why: 'the head of the coach road, 60 m fall' },
  // single pieces
  { id: 'hand-perdition-1', place: 'perdition', a: [157.21, 122.45, 283.79], b: [157.71, 121.38, 284.79], kind: 'rail', why: 'lookout edge (houses from perdition), 76 m fall' },
  { id: 'hand-draw-1', place: 'draw', a: [103.79, 250.01, 174.21], b: [102.29, 250.04, 174.29], kind: 'fence', why: 'rim beside a worked yard, 65 m fall' },
  { id: 'hand-draw-2', place: 'draw', a: [221.7, 127.85, 210], b: [220.79, 128.98, 210.21], kind: 'rocks', why: 'edge by Stagecoach Draw, 45 m fall' },
  { id: 'hand-sorrow-1', place: 'sorrow', a: [292.21, 166.31, 251.79], b: [292.21, 167.19, 250.79], kind: 'rocks', why: 'rim of the top of widow, 100 m fall' },
  { id: 'hand-sorrow-2', place: 'sorrow', a: [353.92, 42.75, 124.58], b: [353.92, 42.75, 123.58], kind: 'rail', why: 'deck edge, 23 m fall' },
  // (between two scanned pieces, 33 and 35: a run south from the post went off past the open end of the first)
  { id: 'hand-boot_hill-2', place: 'boot_hill', a: [145.79, 250.16, 204.21], b: [146.7, 250.25, 207.5], kind: 'rail', why: 'edge by Boot Hill, 13 m fall' },
  { id: 'hand-boot_hill-1', place: 'boot_hill', a: [139.5, 246.6, 259.7], b: [141.79, 247.95, 257.79], kind: 'rocks', why: 'edge by Boot Hill, 63 m fall' },

  // ---- where a straight run from a post went over a rim with nothing to be seen before it (runs.world.test.ts `falls`).
  // He may still go over any of these, by jumping; he cannot fail to see it.
  // the rim south of the Needles post: 34 m of rope on stakes, a stride or two back from the lip
  { id: 'hand-needles-1', place: 'needles', a: [407.4, 249.17, 71.7], b: [410.6, 249.1, 70.7], kind: 'rope', why: 'rim south of the Needles post, 38 m fall' },
  { id: 'hand-needles-2', place: 'needles', a: [410.6, 249.1, 70.7], b: [414, 249.21, 70.1], kind: 'rope', why: 'rim south of the Needles post, 38 m fall' },
  { id: 'hand-needles-3', place: 'needles', a: [414, 249.21, 70.1], b: [417.6, 249.1, 70.5], kind: 'rope', why: 'rim south of the Needles post, 38 m fall' },
  { id: 'hand-needles-4', place: 'needles', a: [417.6, 249.1, 70.5], b: [421, 248.9, 70.6], kind: 'rocks', why: 'rim south of the Needles post, 70 m fall' },
  { id: 'hand-needles-5', place: 'needles', a: [421, 248.9, 70.6], b: [424, 250.05, 69.85], kind: 'rope', why: 'rim south of the Needles post, 70 m fall' },
  { id: 'hand-needles-6', place: 'needles', a: [424, 250.05, 69.85], b: [427, 250.3, 68.8], kind: 'rope', why: 'rim south of the Needles post, 70 m fall' },
  { id: 'hand-needles-7', place: 'needles', a: [427, 250.3, 68.8], b: [430.6, 250.28, 68.1], kind: 'rope', why: 'rim south of the Needles post, 70 m fall' },
  { id: 'hand-needles-8', place: 'needles', a: [430.6, 250.28, 68.1], b: [434.2, 250.32, 68.4], kind: 'rocks', why: 'rim south of the Needles post, 70 m fall' },
  { id: 'hand-needles-9', place: 'needles', a: [434.2, 250.32, 68.4], b: [437.4, 250.85, 67.5], kind: 'rope', why: 'rim south of the Needles post, 36 m fall' },
  { id: 'hand-needles-10', place: 'needles', a: [437.4, 250.85, 67.5], b: [441, 251.24, 67.15], kind: 'rope', why: 'rim south of the Needles post, 36 m fall' },
  // (and straight up the bank, till it is too steep to stand on. Along its foot, the ground rose inside the rope: a run
  // was lifted onto it there, or went round its last stake, and off the lip)
  { id: 'hand-needles-11', place: 'needles', a: [441, 251.24, 67.15], b: [442.6, 251.75, 65.9], kind: 'rope', why: 'rim south of the Needles post, 36 m fall' },
  { id: 'hand-needles-12', place: 'needles', a: [442.6, 251.75, 65.9], b: [443.3, 252.5, 65.1], kind: 'rope', why: 'rim south of the Needles post, 45 m fall' },
  { id: 'hand-needles-13', place: 'needles', a: [443.3, 252.5, 65.1], b: [444.2, 254, 64.1], kind: 'rope', why: 'rim south of the Needles post, 45 m fall' },
  // the east side of Boot Hill: a broken fence from the cairns to the corner of the hill
  { id: 'hand-boot_hill-3', place: 'boot_hill', a: [154.21, 248.5, 258.29], b: [158.7, 248.4, 258.2], kind: 'fence', why: 'edge by Boot Hill, 70 m fall' },
  { id: 'hand-boot_hill-4', place: 'boot_hill', a: [158.7, 248.4, 258.2], b: [161.4, 248.35, 256.9], kind: 'fence', why: 'edge by Boot Hill, 70 m fall' },
  { id: 'hand-boot_hill-5', place: 'boot_hill', a: [161.4, 248.35, 256.9], b: [165.2, 247.45, 256.6], kind: 'fence', why: 'edge by Boot Hill, 70 m fall' },
  { id: 'hand-boot_hill-6', place: 'boot_hill', a: [165.2, 247.45, 256.6], b: [168.5, 247, 255.9], kind: 'fence', why: 'edge by Boot Hill, 70 m fall' },
  { id: 'hand-boot_hill-7', place: 'boot_hill', a: [168.5, 247, 255.9], b: [170.9, 247.45, 254.6], kind: 'fence', why: 'edge by Boot Hill, 70 m fall' },
  { id: 'hand-boot_hill-8', place: 'boot_hill', a: [170.9, 247.45, 254.6], b: [173.4, 247.6, 253.3], kind: 'fence', why: 'edge by Boot Hill, 70 m fall' },
  // openings of two metres and more between scanned pieces: Boot Hill 25 and 29, and past the end of 24
  { id: 'hand-boot_hill-9', place: 'boot_hill', a: [138.29, 250.16, 201.71], b: [140.29, 250.16, 202.21], kind: 'rocks', why: 'rim beside the boot hill road, 70 m fall' },
  { id: 'hand-boot_hill-10', place: 'boot_hill', a: [135.29, 250.06, 259.79], b: [131.5, 250.85, 259.7], kind: 'rocks', why: 'edge by Boot Hill, 66 m fall' },
  // (and the metre between 38 and 43)
  { id: 'hand-boot_hill-11', place: 'boot_hill', a: [149.42, 250.36, 208.92], b: [150.04, 250.25, 207.96], kind: 'rail', why: 'edge by Boot Hill, 30 m fall' },
  // (and eight metres beside the road between 21 and 25; the first piece laps 21 on its inner side, for end to end he
  // climbed the seam)
  { id: 'hand-boot_hill-12', place: 'boot_hill', a: [128.4, 250.18, 198.3], b: [131.6, 250.15, 199.8], kind: 'rocks', why: 'rim beside the boot hill road, 70 m fall' },
  { id: 'hand-boot_hill-13', place: 'boot_hill', a: [131.6, 250.15, 199.8], b: [134.3, 250.15, 200.7], kind: 'rocks', why: 'rim beside the boot hill road, 70 m fall' },
  { id: 'hand-boot_hill-14', place: 'boot_hill', a: [134.3, 250.15, 200.7], b: [137, 250.15, 201.8], kind: 'rocks', why: 'rim beside the boot hill road, 70 m fall' },
  // (and on along the same rim, from 18 to 17 and from 17 to 16, lapped in the same way)
  { id: 'hand-boot_hill-15', place: 'boot_hill', a: [123.3, 250.2, 193.3], b: [120.9, 250.18, 190.75], kind: 'rocks', why: 'rim beside the boot hill road, 70 m fall' },
  { id: 'hand-boot_hill-16', place: 'boot_hill', a: [121.2, 250.18, 190.9], b: [118.2, 250.18, 189.5], kind: 'rocks', why: 'rim beside the boot hill road, 70 m fall' },
  { id: 'hand-boot_hill-17', place: 'boot_hill', a: [118.2, 250.18, 189.5], b: [117.45, 250.14, 186.6], kind: 'rocks', why: 'rim beside the boot hill road, 70 m fall' },
  // (and round the corner of the road, from 15 to the Draw's fence, 59)
  { id: 'hand-boot_hill-18', place: 'boot_hill', a: [117, 250.2, 186.75], b: [114.4, 250.2, 184.9], kind: 'rocks', why: 'corner of the boot hill road, 70 m fall' },
  { id: 'hand-boot_hill-19', place: 'boot_hill', a: [114.4, 250.2, 184.9], b: [111.7, 250.2, 183], kind: 'rocks', why: 'corner of the boot hill road, 70 m fall' },
  { id: 'hand-boot_hill-20', place: 'boot_hill', a: [111.7, 250.2, 183], b: [108.8, 250.2, 180.95], kind: 'fence', why: 'corner of the boot hill road, 70 m fall' },
  { id: 'hand-draw-10', place: 'draw', a: [108.2, 250.2, 180.8], b: [105.5, 250.2, 178.95], kind: 'fence', why: 'corner of the boot hill road, 70 m fall' },
  { id: 'hand-draw-11', place: 'draw', a: [105.5, 250.2, 178.95], b: [102.8, 250.15, 178.55], kind: 'fence', why: 'corner of the boot hill road, 70 m fall' },
  // (and north from that corner, where he came round the end of the Draw's hand-draw-1)
  { id: 'hand-draw-12', place: 'draw', a: [102.4, 250.15, 178.9], b: [102.4, 250.05, 174.2], kind: 'fence', why: 'edge west of the Draw, 60 m fall' },
  { id: 'hand-draw-13', place: 'draw', a: [102.4, 250.05, 174.2], b: [99.9, 250, 172.8], kind: 'fence', why: 'edge west of the Draw, 60 m fall' },
  { id: 'hand-draw-14', place: 'draw', a: [99.9, 250, 172.8], b: [97.6, 250, 171.1], kind: 'fence', why: 'edge west of the Draw, 60 m fall' },
  { id: 'hand-draw-15', place: 'draw', a: [97.6, 250, 171.1], b: [95.9, 250.08, 169.9], kind: 'fence', why: 'edge west of the Draw, 60 m fall' },
  // what the runs from the roads went over (tools/world/rims.ts): the bank north of the road east, from the Needles' 51 to
  // the first rope (hand-needles-1)
  { id: 'hand-needles-14', place: 'needles', a: [391.5, 248.6, 78.3], b: [393.3, 248.7, 75.6], kind: 'rope', why: 'rim north of the road east, 78 m fall' },
  { id: 'hand-needles-15', place: 'needles', a: [393.3, 248.7, 75.6], b: [395.4, 248.85, 73.9], kind: 'rope', why: 'rim north of the road east, 78 m fall' },
  { id: 'hand-needles-16', place: 'needles', a: [395.4, 248.85, 73.9], b: [398.5, 248.85, 73.5], kind: 'rope', why: 'rim north of the road east, 78 m fall' },
  { id: 'hand-needles-17', place: 'needles', a: [398.5, 248.85, 73.5], b: [401.5, 249.05, 73.9], kind: 'rope', why: 'rim north of the road east, 78 m fall' },
  { id: 'hand-needles-18', place: 'needles', a: [401.5, 249.05, 73.9], b: [404.1, 249.2, 73.3], kind: 'rope', why: 'rim north of the road east, 78 m fall' },
  { id: 'hand-needles-19', place: 'needles', a: [404.1, 249.2, 73.3], b: [406.2, 249.15, 72.1], kind: 'rope', why: 'rim north of the road east, 78 m fall' },
  { id: 'hand-needles-20', place: 'needles', a: [406.2, 249.15, 72.1], b: [408.2, 249.4, 71.2], kind: 'rope', why: 'rim north of the road east, 78 m fall' },
  // (and the open yard between the Needles' 40 and 42)
  { id: 'hand-needles-21', place: 'needles', a: [382.1, 248.95, 79.7], b: [385.6, 248.85, 79.7], kind: 'fence', why: 'rim beside a worked yard, 35 m fall' },
  // (the ranch track, between the Lazy K's 47 and 48)
  { id: 'hand-lazy_k-4', place: 'lazy_k', a: [432.9, 250.45, 226.8], b: [435.3, 250.45, 225.9], kind: 'fence', why: 'rim north of the Lazy K, 85 m fall' },
  { id: 'hand-lazy_k-5', place: 'lazy_k', a: [435.3, 250.45, 225.9], b: [437.8, 250.45, 224.7], kind: 'fence', why: 'rim north of the Lazy K, 85 m fall' },
  // (and west of it, over the cracks between 13, 14 and 15)
  { id: 'hand-lazy_k-6', place: 'lazy_k', a: [400.9, 248.3, 274.6], b: [401.5, 248.35, 270.4], kind: 'fence', why: 'rim west of the Lazy K, 120 m fall' },
  // (the open edge a run of seven seconds north of the coach road)
  { id: 'hand-draw-16', place: 'draw', a: [193.3, 251.1, 162.9], b: [196.6, 251.2, 165], kind: 'rocks', why: 'edge over the Draw, 100 m fall' },
  { id: 'hand-draw-17', place: 'draw', a: [196.6, 251.2, 165], b: [199.6, 251.05, 166.2], kind: 'rocks', why: 'edge over the Draw, 100 m fall' },
  { id: 'hand-draw-18', place: 'draw', a: [199.6, 251.05, 166.2], b: [203.2, 251.25, 167.6], kind: 'rocks', why: 'edge over the Draw, 100 m fall' },
  { id: 'hand-draw-19', place: 'draw', a: [201.9, 251.15, 166.9], b: [205.6, 251.1, 168.5], kind: 'rocks', why: 'edge over the Draw, 100 m fall' },
  { id: 'hand-draw-20', place: 'draw', a: [205.6, 251.1, 168.5], b: [208.4, 251, 170.3], kind: 'rocks', why: 'edge over the Draw, 100 m fall' },
  { id: 'hand-draw-21', place: 'draw', a: [208.4, 251, 170.3], b: [210.4, 250.5, 172.7], kind: 'rocks', why: 'edge over the Draw, 100 m fall' },
  { id: 'hand-draw-22', place: 'draw', a: [210.4, 250.5, 172.7], b: [213.4, 249.9, 173.4], kind: 'rocks', why: 'edge over the Draw, 100 m fall' },
  // the Lazy K 17, 22 and 20
  { id: 'hand-lazy_k-2', place: 'lazy_k', a: [402.21, 248.14, 254.21], b: [402.64, 247.69, 255.86], kind: 'fence', why: 'rim of the Lazy K yard, 49 m fall' },
  { id: 'hand-lazy_k-3', place: 'lazy_k', a: [402.64, 247.69, 256.14], b: [402.71, 248.23, 258.21], kind: 'fence', why: 'rim of the Lazy K yard, 26 m fall' },
  // Perdition: from the wall of the Last Drop to 17
  { id: 'hand-perdition-2', place: 'perdition', a: [169.3, 120.75, 286.5], b: [171, 120.72, 286.7], kind: 'rail', why: 'lookout edge (houses from perdition), 54 m fall' },
  // and the metre and a bit between 17 and 18, which three runs in 240 found
  { id: 'hand-perdition-3', place: 'perdition', a: [172, 120.45, 287.7], b: [173.21, 120.56, 287.79], kind: 'rail', why: 'edge by Perdition, 27 m fall' },
  // the end of Perdition's street: from the livery's back corner to the head of the River Stair
  { id: 'hand-perdition-4', place: 'perdition', a: [206.2, 120.65, 278.25], b: [209.4, 120.4, 277.95], kind: 'rail', why: 'the end of the street (perdition), 60 m fall' },
  // over the coach road's upper end: the crest of the bank, from the Draw's guard at the lip to the first post of the
  // road's own rail. (The scan's pieces stand at the bank's foot, two to four metres down: whoever ran at them came off
  // the crest and onto their tops)
  { id: 'hand-draw-3', place: 'draw', a: [219.79, 130.43, 210.71], b: [219.3, 131.1, 212.3], kind: 'rail', why: 'the bank over the coach road, 100 m fall' },
  { id: 'hand-draw-4', place: 'draw', a: [219.3, 131.1, 212.3], b: [219.1, 131.25, 214.8], kind: 'rail', why: 'the bank over the coach road, 100 m fall' },
  { id: 'hand-draw-5', place: 'draw', a: [219.1, 131.25, 214.8], b: [219, 130.9, 217], kind: 'rail', why: 'the bank over the coach road, 100 m fall' },
  { id: 'hand-draw-6', place: 'draw', a: [219, 130.9, 217], b: [218.5, 130.3, 219], kind: 'rail', why: 'the bank over the coach road, 90 m fall' },
  { id: 'hand-draw-7', place: 'draw', a: [218.5, 130.3, 219], b: [218, 130.1, 221], kind: 'rail', why: 'the bank over the coach road, 90 m fall' },
  { id: 'hand-draw-8', place: 'draw', a: [218, 130.1, 221], b: [217.5, 129.3, 223], kind: 'rail', why: 'the bank over the coach road, 88 m fall' },
  { id: 'hand-draw-9', place: 'draw', a: [217.5, 129.3, 223], b: [217.4, 128.95, 224.4], kind: 'rail', why: 'the bank over the coach road, 88 m fall' },
  // the bank over the river by the post in Widow's Bend: steep earth, 10 m down. (Who runs into it slides along it, and
  // went off its ends: both are turned square to the way he comes from the post)
  { id: 'hand-widow-4', place: 'sorrow', a: [336, 16.72, 287], b: [332.9, 16.43, 287.2], kind: 'rope', why: 'the bank over the river, 9 m fall' },
  { id: 'hand-widow-3', place: 'sorrow', a: [332.9, 16.43, 287.2], b: [330.2, 16.25, 288.5], kind: 'rope', why: 'the bank over the river, 9 m fall' },
  { id: 'hand-widow-1', place: 'sorrow', a: [330.2, 16.25, 288.5], b: [327.7, 16.2, 290.1], kind: 'rope', why: 'the bank over the river, 9 m fall' },
  { id: 'hand-widow-2', place: 'sorrow', a: [327.7, 16.2, 290.1], b: [325.2, 16.05, 291.9], kind: 'rope', why: 'the bank over the river, 9 m fall' },
  { id: 'hand-widow-5', place: 'sorrow', a: [325.2, 16.05, 291.9], b: [323.4, 16.28, 294.2], kind: 'rope', why: 'the bank over the river, 9 m fall' },
];
