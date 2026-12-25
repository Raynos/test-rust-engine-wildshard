//! Which blocks of a field's plants the graphics card should look at. It works out every plant
//! by itself (`wgsl/grow.wgsl`); this only names the tiles that are near enough, in view and
//! not bare, with as many plants of each as can still be standing that far away.

use bytemuck::{Pod, Zeroable};
use format::field::{FieldRow, Sample, TILE};
use glam::Vec3;
use gpu::rows::FieldJob;

/// Plants in a block: threads in a workgroup of `grow`.
const BLOCK: u32 = 64;

/// What is known of a tile without looking at its samples.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct Tile {
    /// Heights of the ground.
    pub low: f32,
    pub high: f32,
    /// The most plants it has anywhere, 0 to 1.
    pub density: f32,
}

/// The first tile of a field, and how many there are along x and z.
pub fn grid(f: &FieldRow) -> ([i32; 2], [u32; 2]) {
    let first = f.origin.map(|o| (o / TILE).floor() as i32);
    let ends = [f.w, f.h];
    let size = [0, 1].map(|i| {
        let end = f.origin[i] + (ends[i] - 1) as f32 * f.step;
        ((end / TILE).ceil() as i32 - first[i]).max(1) as u32
    });
    (first, size)
}

/// A row of tiles after another, x first.
pub fn tiles(f: &FieldRow, map: &[Sample]) -> Vec<Tile> {
    let (first, size) = grid(f);
    let mut out = Vec::with_capacity((size[0] * size[1]) as usize);
    // The samples round a tile, with those just outside it.
    let span = |i: usize, tile: i32, samples: u32| {
        let at = |t: i32| (t as f32 * TILE - f.origin[i]) / f.step;
        let most = samples as f32 - 1.0;
        let from = at(tile).floor().clamp(0.0, most) as usize;
        from..=at(tile + 1).ceil().clamp(0.0, most) as usize
    };
    for z in 0..size[1] as i32 {
        for x in 0..size[0] as i32 {
            let (mut low, mut high, mut density) = (u16::MAX, 0, 0);
            for row in span(1, first[1] + z, f.h) {
                for col in span(0, first[0] + x, f.w) {
                    let s = map[row * f.w as usize + col];
                    // Samples no plant stands next to have no height.
                    if s != Sample::default() {
                        (low, high) = (low.min(s.height), high.max(s.height));
                    }
                    density = density.max(s.density);
                }
            }
            let height = |h: u16| f.height[0] + f.height[1] * h as f32 / 65535.0;
            out.push(Tile {
                low: height(low.min(high)),
                high: height(high),
                density: density as f32 / 255.0,
            });
        }
    }
    out
}

/// What a zone's fields need so that they look as in the room it comes from.
struct Meadow {
    zone: &'static str,
    /// How far each field stands whole, in metres and in the order of the zone's file.
    whole: &'static [f32],
    /// How much light the painted look of each loses in shade, as `ModelRow::dark` has it. Far plants know
    /// only that look, and without a number they stand on dark ground as bright as in the sun.
    dark: &'static [u32],
    /// How many of each field's steps, finest first, still show the whole plant; 0 for all of them.
    steps: &'static [u32],
}

/// Mossgate's room has its meadow whole to 45 m ahead of the eye and gone at 54 m; here the grass is
/// gone at 60 m. Its light comes from the zone's own shaders, run with sun and without.
/// Of its flowers' coarser steps the cook left the daisies a stalk without petals and the bells petals without a
/// stalk. Only the umbels have a second one with both.
/// Who isn't named stands whole to an eighth of its reach, and so do all where the card has room only for
/// the maps near the camera, as on phones: nobody has timed more plants there.
/// Cratefall's room draws thirty cards a square metre to 20 m and then 2.7 to 60 or 80. The field has seven
/// all over, and whole to 36 m it has as many leaves as the room between the two. Pine Hollow's room has all
/// its ferns to 60 m and all its grass to 46. Its tables say themselves how dark they are.
const MEADOWS: [Meadow; 3] = [
    Meadow {
        zone: "mossgate",
        whole: &[45.0; 4],
        dark: &[0xed9a_d4e3, 0xff84_a0ae, 0xff84_a0ae, 0xff84_a0ae],
        steps: &[0, 1, 2, 1],
    },
    Meadow {
        zone: "cratefall",
        whole: &[36.0],
        dark: &[0x3b7a_bbd7],
        steps: &[],
    },
    Meadow {
        zone: "pine-hollow",
        whole: &[60.0, 46.0],
        dark: &[],
        steps: &[],
    },
];

/// The word that says how much light a field loses in shade. A zone's tables may have it, and then it stays.
const DARK: usize = 0;
/// The word of `FieldRow::reserved` that says how many times as far out as an eighth of its reach a field
/// stands whole. The files have 0 there, which counts as once. `wgsl/grow.wgsl` reads it as well. (It has no
/// name in crates/format because the tables of all zones go by the files there.)
const FURTHER: usize = 1;
/// The word that says how many steps of a field's plants may be drawn, 0 for all. Read by `wgsl/grow.wgsl` too.
const STEPS: usize = 2;

/// Tells a zone's fields how far they stand whole, and how dark they are in shade.
pub fn stand_whole(zone: &str, near_only: bool, fields: &mut [FieldRow]) {
    let own = MEADOWS.iter().find(|m| m.zone == zone);
    for (i, f) in fields.iter_mut().enumerate() {
        let whole = own.filter(|_| !near_only).and_then(|m| m.whole.get(i));
        f.reserved[FURTHER] = whole.map_or(0, |metres| (metres * 8.0 / f.reach).to_bits());
        let steps = own.filter(|_| !near_only).and_then(|m| m.steps.get(i));
        f.reserved[STEPS] = steps.map_or(0, |&n| n);
        if let Some(&dark) = own.and_then(|m| m.dark.get(i))
            && f.reserved[DARK] == 0
        {
            f.reserved[DARK] = dark;
        }
    }
}

/// How many times as far out as an eighth of its reach it stands whole.
fn further(f: &FieldRow) -> f32 {
    let own = f32::from_bits(f.reserved[FURTHER]);
    if own > 0.0 { own } else { 1.0 }
}

/// Seconds in which a field spreads from the eye to its full reach.
const SPREAD_S: f32 = 1.0;

/// How much of its reach a field has, 0 to 1. Without the picture that cuts its plants out it has
/// none, or they would stand there as whole cards. Then it spreads, and plants grow at its edge as
/// they always do there.
pub fn spread(was: f32, pictured: bool, dt: f32) -> f32 {
    if pictured {
        (was + dt.clamp(0.0, 0.1) / SPREAD_S).min(1.0)
    } else {
        0.0
    }
}

/// Where the camera is in the zone's own metres, and what it sees.
#[derive(Clone, Copy, Debug)]
pub struct Eye {
    pub at: Vec3,
    /// From there to where detail is judged from.
    pub detail: Vec3,
    /// As in `FrameRow`: relative to the camera, facing in.
    pub planes: [[f32; 4]; 5],
    /// How much further out than usual all plants stand.
    pub more: f32,
}

/// Adds the blocks of one field in one placed zone to `out`, as far as there is room without
/// taking more memory. Returns how many found none. `has` says of a tile whether the card has its map.
pub fn blocks(
    f: &FieldRow,
    tiles: &[Tile],
    eye: &Eye,
    (field, cell): (u32, u32),
    has: impl Fn([i32; 2]) -> bool,
    out: &mut Vec<FieldJob>,
) -> u32 {
    let (first, size) = grid(f);
    let (n, more) = (f.plants(), further(f));
    let mut lost = 0;
    let from = eye.at + eye.detail;
    let range = |i: usize| {
        let at = |side: f32| ((from[i * 2] + side * f.reach) / TILE).floor() as i32 - first[i];
        at(-1.0).max(0)..(at(1.0) + 1).min(size[i] as i32)
    };
    for z in range(1) {
        for x in range(0) {
            let t = tiles[(z as u32 * size[0] + x as u32) as usize];
            if t.density <= 0.0 {
                continue;
            }
            let tile = [first[0] + x, first[1] + z];
            let min = Vec3::new(tile[0] as f32 * TILE, t.low, tile[1] as f32 * TILE);
            let max = Vec3::new(min.x + TILE, t.high, min.z + TILE);
            let away = (from - from.clamp(min, max)).length();
            // A plant stands while its rank is below this.
            let rank = f.thin_more(away, eye.more * more).keep * 1.1;
            if rank <= 0.0 {
                continue;
            }
            // Plants are taller than the ground they stand on, and wider far away.
            let ball = (max - min).length() / 2.0 + 2.0 * f.size[1] + 1.0;
            let centre = (min + max) / 2.0 - eye.at;
            let out_of_view = eye
                .planes
                .iter()
                .any(|&[a, b, c, d]| centre.dot(Vec3::new(a, b, c)) + d <= -ball);
            if out_of_view {
                continue;
            }
            if !has(tile) {
                continue;
            }
            let standing = ((rank * n as f32).ceil() as u32).min(n);
            for block in 0..standing.div_ceil(BLOCK) {
                if out.len() == out.capacity() {
                    lost += 1;
                } else {
                    out.push(FieldJob {
                        field_block: field | block << 16,
                        tile,
                        cell,
                    });
                }
            }
        }
    }
    lost
}

#[cfg(test)]
mod tests {
    use super::*;

    fn meadow() -> (FieldRow, Vec<Sample>) {
        let f = FieldRow {
            shapes: 1,
            steps: 1,
            seed: 3,
            origin: [-101.0, -51.0],
            step: 1.0,
            reach: 160.0,
            w: 203,
            h: 103,
            per_m2: 40.0,
            size: [0.5, 1.0],
            height: [-5.0, 10.0],
            ..Default::default()
        };
        // Bare in the west half.
        let map = (0..f.samples()).map(|i| Sample {
            height: 32_768,
            density: if i as u32 % f.w >= 101 { 255 } else { 0 },
            light: 255,
            ..Default::default()
        });
        (f, map.collect())
    }

    const ALL_ROUND: [[f32; 4]; 5] = [[0.0, 0.0, 0.0, 1.0]; 5];

    fn seen(f: &FieldRow, t: &[Tile], eye: &Eye, room: usize) -> (Vec<FieldJob>, u32) {
        let mut out = Vec::with_capacity(room);
        let lost = blocks(f, t, eye, (5, 9), |_| true, &mut out);
        (out, lost)
    }

    #[test]
    fn tiles_cover_the_field() {
        let (f, map) = meadow();
        let (first, size) = grid(&f);
        assert_eq!((first, size), ([-13, -7], [26, 14]));
        let t = tiles(&f, &map);
        assert_eq!(t.len(), 26 * 14);
        assert!((t[0].low - 0.0).abs() < 0.01 && t[0].density == 0.0);
        assert_eq!(t[25].density, 1.0);
    }

    #[test]
    fn only_the_named_zones_stand_whole_further_out() {
        let rows = |reaches: &[f32]| -> Vec<FieldRow> {
            let row = |&reach| FieldRow {
                reach,
                ..meadow().0
            };
            reaches.iter().map(row).collect()
        };
        let mut moss = rows(&[60.0, 160.0, 160.0, 160.0]);
        let phone = moss.clone();
        stand_whole("mossgate", false, &mut moss);
        for f in &moss {
            assert_eq!(f.thin_more(44.9, further(f)).keep, 1.0);
            assert!(f.thin_more(45.5, further(f)).keep < 1.0);
            assert_eq!(f.thin_more(f.reach, further(f)).keep, 0.0);
        }
        let was = rows(&[160.0, 90.0, 80.0, 220.0, 170.0, 130.0, 130.0, 130.0, 130.0]);
        for zone in ["village", "nalati", "a new zone", ""] {
            let mut now = was.clone();
            stand_whole(zone, false, &mut now);
            assert_eq!(now, was, "{zone}");
            assert!(now.iter().all(|f| further(f) == 1.0), "{zone}");
        }
        stand_whole("mossgate", true, &mut moss);
        assert!(moss.iter().all(|f| further(f) == 1.0));
        for (f, was) in moss.iter_mut().zip(&phone) {
            assert_ne!(f.reserved[DARK], 0, "bright in shade");
            f.reserved[DARK] = 0;
            assert_eq!(f, was);
        }
        // Phones draw the steps they always did; what the zone's tables say goes first.
        moss[0].reserved[DARK] = 7;
        stand_whole("mossgate", false, &mut moss);
        assert_eq!(moss[0].reserved[DARK], 7);
    }

    /// The files have one field in Cratefall, and in Pine Hollow the ferns before the grass.
    #[test]
    fn cratefall_and_pine_hollow_stand_whole_as_far_as_their_rooms() {
        for (zone, fields) in [
            ("cratefall", &[(130.0, 36.0)][..]),
            ("pine-hollow", &[(200.0, 60.0), (160.0, 46.0)][..]),
        ] {
            let was: Vec<FieldRow> = fields
                .iter()
                .map(|&(reach, _)| FieldRow {
                    reach,
                    ..meadow().0
                })
                .collect();
            let mut now = was.clone();
            stand_whole(zone, false, &mut now);
            for (f, &(reach, whole)) in now.iter().zip(fields) {
                assert_eq!(f.thin_more(whole - 0.1, further(f)).keep, 1.0, "{zone}");
                assert!(f.thin_more(whole + 0.5, further(f)).keep < 1.0, "{zone}");
                assert_eq!(f.thin_more(reach, further(f)).keep, 0.0, "{zone}");
            }
            stand_whole(zone, true, &mut now);
            assert!(
                now.iter().all(|f| further(f) == 1.0),
                "{zone}: a phone draws as many as before"
            );
        }
    }

    /// A daisy's coarser steps are a stalk without petals, a bell's are petals without a stalk.
    #[test]
    fn no_flower_of_mossgate_loses_its_petals_or_its_stalk() {
        let three = FieldRow {
            steps: 3,
            ..meadow().0
        };
        let mut moss = vec![three; 4];
        stand_whole("mossgate", false, &mut moss);
        assert_eq!(
            moss.iter().map(|f| f.reserved[STEPS]).collect::<Vec<_>>(),
            [0, 1, 2, 1]
        );
        for (zone, phone) in [("mossgate", true), ("village", false)] {
            stand_whole(zone, phone, &mut moss);
            assert!(moss.iter().all(|f| f.reserved[STEPS] == 0), "{zone}");
        }
    }

    /// Far off, grass on dark ground was as bright as in the sun.
    #[test]
    fn far_grass_in_shade_is_a_third_as_bright_as_in_the_sun_at_most() {
        let mut moss = vec![meadow().0];
        stand_whole("mossgate", false, &mut moss);
        let [red, green, blue, away] = moss[0].reserved[DARK]
            .to_le_bytes()
            .map(|b| b as f32 / 255.0);
        // As `ws_dark` does it, for a face that looks away from the sun: that one loses least.
        for (lost, name) in [(red, "red"), (green, "green"), (blue, "blue")] {
            assert!(1.0 - lost * away < 0.5, "{name}");
        }
        assert!(1.0 - green * away < 1.0 / 3.0);
    }

    /// How many metres ahead of the eye a tenth of the leaves is missing first, up to 60, when detail is
    /// judged from `judged` metres ahead.
    fn thins_at(f: &FieldRow, judged: f32) -> Option<u32> {
        let n = f.plants();
        (1..60).find(|&m| {
            let t = f.thin_more((m as f32 - judged).abs(), further(f));
            let grown = |i| t.grown(f.plant(3, i, n).rank).powi(2);
            (0..n).map(grown).sum::<f32>() < 0.9 * n as f32
        })
    }

    /// The hill at one's feet as much as the slope across the valley.
    #[test]
    fn mossgates_grass_is_thick_from_the_eye_to_45_metres() {
        let mut f = [FieldRow {
            reach: 60.0,
            per_m2: 13.8,
            ..meadow().0
        }];
        // Judged at a tree 37 m away, as in a trial picture, the far slope was thick and the hill
        // under the camera bare. That was the test's doing: a player's detail is judged from the eye.
        assert_eq!(thins_at(&f[0], 37.0), Some(1));
        assert_eq!(f[0].thin(0.0).keep, 1.0);
        let before = thins_at(&f[0], 0.0).unwrap();
        assert!((7..10).contains(&before), "{before}");
        stand_whole("mossgate", false, &mut f);
        let now = thins_at(&f[0], 0.0).unwrap();
        assert!((45..50).contains(&now), "{now}");
    }

    /// Every plant the shader would show is in one of the blocks.
    #[test]
    fn no_plant_that_stands_is_left_out() {
        all_that_stand_are_named(0.0);
        all_that_stand_are_named(6.0);
    }

    fn all_that_stand_are_named(own: f32) {
        let (mut f, map) = meadow();
        f.reserved[FURTHER] = own.to_bits();
        let t = tiles(&f, &map);
        let at = Vec3::new(30.0, 2.0, 0.0);
        // Looks east.
        let east = [1.0, 0.0, 0.0, 0.0];
        let eye = Eye {
            at,
            detail: Vec3::ZERO,
            planes: [east; 5],
            more: 1.0,
        };
        let (jobs, lost) = seen(&f, &t, &eye, 100_000);
        assert_eq!(lost, 0);
        assert!(
            jobs.iter()
                .all(|j| (j.field_block & 0xffff, j.cell) == (5, 9))
        );
        let (first, size) = grid(&f);
        let n = f.plants();
        let (mut standing, mut looked_at) = (0, 0);
        for z in 0..size[1] as i32 {
            for x in 0..size[0] as i32 {
                let tile = [first[0] + x, first[1] + z];
                let start = f.start(tile);
                for i in 0..n {
                    let p = f.plant(start, i, n);
                    let place = |k: usize| (tile[k] as f32 + p.at[k] as f32 / 2f32.powi(32)) * TILE;
                    let pos = Vec3::new(place(0), 0.0, place(1));
                    let bare = pos.x < 1.0 || pos.x > 100.0 || pos.z.abs() > 50.0;
                    let away = (pos - at).length();
                    if bare || pos.x < at.x || f.thin_more(away, further(&f)).grown(p.rank) <= 0.0 {
                        continue;
                    }
                    standing += 1;
                    let job = FieldJob {
                        field_block: 5 | (i / BLOCK) << 16,
                        tile,
                        cell: 9,
                    };
                    assert!(jobs.contains(&job), "plant {i} of {tile:?}, {away} m away");
                }
            }
        }
        looked_at += jobs.len() * BLOCK as usize;
        // And not many more are looked at than stand.
        assert!(
            standing > 5_000 && looked_at < standing * 3,
            "{looked_at} for {standing}"
        );
    }

    #[test]
    fn a_field_waits_for_its_picture_and_then_spreads() {
        let (f, map) = meadow();
        let t = tiles(&f, &map);
        let eye = Eye {
            at: Vec3::new(30.0, 2.0, 0.0),
            detail: Vec3::ZERO,
            planes: ALL_ROUND,
            more: 1.0,
        };
        let count = |share: f32| {
            let f = FieldRow {
                reach: f.reach * share,
                ..f
            };
            seen(&f, &t, &eye, 100_000).0.len()
        };
        let (mut share, mut last) = (spread(1.0, false, 0.016), 0);
        assert_eq!(share, 0.0, "gone at once, whatever it had");
        for _ in 0..5 {
            share = spread(share, true, 9.0);
            let now = count(share);
            assert!(now >= last && share < 1.0, "{now} after {last}");
            last = now;
        }
        for _ in 0..5 {
            share = spread(share, true, 9.0);
        }
        assert_eq!((share, count(share)), (1.0, count(1.0)));
        assert!(last > 0 && last < count(1.0));
    }

    #[test]
    fn a_full_list_says_so_and_takes_no_memory() {
        let (f, map) = meadow();
        let t = tiles(&f, &map);
        let eye = Eye {
            at: Vec3::new(30.0, 2.0, 0.0),
            detail: Vec3::ZERO,
            planes: ALL_ROUND,
            more: 1.0,
        };
        let (all, _) = seen(&f, &t, &eye, 100_000);
        let (some, lost) = seen(&f, &t, &eye, 64);
        assert_eq!((some.len(), some.capacity()), (64, 64));
        assert_eq!(lost as usize, all.len() - 64);
        let far = Eye {
            at: Vec3::new(9_000.0, 2.0, 0.0),
            ..eye
        };
        assert!(seen(&f, &t, &far, 64).0.is_empty());
    }
}
