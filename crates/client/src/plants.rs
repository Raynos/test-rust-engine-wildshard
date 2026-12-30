//! Which blocks of a field's plants the graphics card should look at. It works out every plant
//! by itself (`wgsl/grow.wgsl`); this only names the tiles that are near enough, in view and
//! not bare, with as many plants of each as can still be standing that far away.

use bytemuck::{Pod, Zeroable};
use format::field::{FieldRow, Sample, ShapeRow, TILE};
use format::{PAGE_SIZE, Page};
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

/// What a field needs to look as in the room it comes from. The zone says it at the field, `zone.field` in its
/// TypeScript, and it comes with the zone's traits. Without it a field stands whole to an eighth of its reach.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Needs {
    /// How far it stands whole, in metres. Not where the card has room only for the maps near the camera, as on
    /// phones: nobody has timed more plants there.
    pub whole: Option<f32>,
    /// Only on phones: metres at which the last plant is gone, if less than elsewhere. At 0 the field isn't there at all. A
    /// sparse field costs the card as much search as a thick one: of six kinds of flowers it looked through 627 blocks for
    /// 18 plants.
    pub phone_reach: Option<f32>,
    /// Only on phones: how far it stands whole there. Without it that is an eighth of its reach.
    pub phone_whole: Option<f32>,
    /// Only on phones: `shapes` there. Without it phones draw all steps: a bell is a few petals without a stalk then, and a tuft of grass one
    /// triangle, so that more grass is only more specks. Each zone that forbids those has to be timed on one.
    pub phone_shapes: u32,
    /// How many of its steps, finest first, still show the whole plant; 0 for all of them. The coarser ones may have lost
    /// a flower's petals, or its stalk.
    pub shapes: u32,
    /// How much light its painted look loses in shade, as `ModelRow::dark` has it, or 0. Far plants know only that look,
    /// and without a number they stand on dark ground as bright as in the sun.
    pub dark: u32,
}

impl Needs {
    /// Words and their numbers, two and two. A word of a later version is left out.
    pub fn read(words: &[&str]) -> Option<Needs> {
        let mut own = Needs::default();
        let metres = |n: &str| n.parse().ok().filter(|m: &f32| m.is_finite() && *m >= 0.0);
        let (pairs, []) = words.as_chunks::<2>() else { return None };
        for [what, n] in pairs {
            match *what {
                "whole" => own.whole = Some(n.parse().ok().filter(|m: &f32| m.is_finite() && *m > 0.0)?),
                "phone_reach" => own.phone_reach = Some(metres(n)?),
                "phone_whole" => own.phone_whole = Some(metres(n).filter(|m| *m > 0.0)?),
                "shapes" => own.shapes = n.parse().ok()?,
                "phone_shapes" => own.phone_shapes = n.parse().ok()?,
                "dark" => own.dark = u32::from_str_radix(n, 16).ok()?,
                _ => {}
            }
        }
        Some(own)
    }
}

/// The word that says how much light a field loses in shade. A zone's tables may have it, and then it stays.
const DARK: usize = 0;
/// The word of `FieldRow::reserved` that says how many times as far out as an eighth of its reach a field
/// stands whole. The files have 0 there, which counts as once. `wgsl/grow.wgsl` reads it as well. (It has no
/// name in crates/format because the tables of all zones go by the files there.)
const FURTHER: usize = 1;
/// The word that says how many steps of a field's plants may be drawn, 0 for all. Read by `wgsl/grow.wgsl` too.
const STEPS: usize = 2;

/// Which of its numbers a field goes by.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Room {
    /// All that the zone says for computers.
    Full,
    /// A lean computer, `Trials::lean`: every kind of plant that a computer has, as far out as there and in the same shapes. Only what stands
    /// thick stands whole no further than on phones, for its triangles. What shows only its finest step is sparse: flowers.
    Lean,
    /// What it says for phones.
    Phone,
}

impl Room {
    pub fn of(sizes: &gpu::rows::PoolSizes) -> Room {
        match (sizes.trials.lean, sizes.is_few()) {
            (true, _) => Room::Lean,
            (_, true) => Room::Phone,
            _ => Room::Full,
        }
    }
}

/// Tells a zone's fields how far they stand whole, and how dark they are in shade. `needs`: by their seeds.
pub fn stand_whole(needs: &[(u32, Needs)], room: Room, fields: &mut [FieldRow]) {
    let small = room == Room::Phone;
    for f in fields {
        let own = needs.iter().find(|n| n.0 == f.seed).map_or(Needs::default(), |n| n.1);
        let far = match room {
            Room::Full => own,
            Room::Lean if own.shapes == 1 => own,
            Room::Lean => Needs { whole: own.whole.map(|w| w.min(own.phone_whole.unwrap_or(f.reach / 8.0).max(f.reach / 8.0))), ..own },
            Room::Phone => Needs { whole: own.phone_whole, shapes: own.phone_shapes, ..own },
        };
        match own.phone_reach.filter(|_| small) {
            Some(0.0) => f.per_m2 = 0.0,
            Some(metres) => f.reach = f.reach.min(metres),
            None => {}
        }
        f.reserved[FURTHER] = far.whole.map_or(0, |metres| (metres * 8.0 / f.reach).to_bits());
        f.reserved[STEPS] = far.shapes;
        if f.reserved[DARK] == 0 {
            f.reserved[DARK] = own.dark;
        }
    }
}

/// How wide the blades of a plant are in the mean, in metres, or 0. `pages`: those of its zone's plants.
pub fn blade(pages: &[u32], shape: &ShapeRow) -> f32 {
    let page = pages.as_chunks::<{ PAGE_SIZE / 4 }>().0.get(shape.page as usize);
    let Some(Ok(page)) = page.map(|p| Page::parse(bytemuck::cast_slice(p))) else { return 0.0 };
    let (mut sum, mut all) = (0.0, 0.0);
    let own = page.clusters.iter().skip(shape.first_cluster.into()).take(shape.clusters.into());
    for c in own {
        let scale = 2f32.powi(-i32::from(c.grid_log2));
        let at = |v: u8| Vec3::from(page.points[c.first_point as usize + usize::from(v)].pos().map(|v| v as f32)) * scale;
        for t in &page.triangles[c.first_triangle as usize..][..usize::from(c.triangle_count)] {
            let [a, b, c] = [at(t[0]), at(t[1]), at(t[2])];
            let area = (b - a).cross(c - a).length();
            let long = (b - a).length().max((c - b).length()).max((a - c).length());
            (sum, all) = (sum + area * area / long.max(1e-6), all + area);
        }
    }
    if all > 0.0 { sum / all } else { 0.0 }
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

    /// A meadow of grass and three kinds of flowers, with what a zone says of each.
    const NEEDS: [(u32, Needs); 4] = [
        (2026, Needs { whole: Some(45.0), phone_reach: None, phone_whole: None, phone_shapes: 0, shapes: 0, dark: 0xed9a_d4e3 }),
        (2027, Needs { whole: Some(45.0), phone_reach: None, phone_whole: None, phone_shapes: 0, shapes: 1, dark: 0xff84_a0ae }),
        (2028, Needs { whole: Some(45.0), phone_reach: None, phone_whole: None, phone_shapes: 0, shapes: 2, dark: 0xff84_a0ae }),
        (2029, Needs { whole: Some(45.0), phone_reach: None, phone_whole: None, phone_shapes: 0, shapes: 1, dark: 0xff84_a0ae }),
    ];
    fn rows(reaches: &[f32]) -> Vec<FieldRow> {
        let row = |(i, &reach)| FieldRow { reach, seed: 2026 + i as u32, steps: 3, ..meadow().0 };
        reaches.iter().enumerate().map(row).collect()
    }

    #[test]
    fn a_field_stands_whole_as_far_as_it_says() {
        let mut moss = rows(&[60.0, 160.0, 160.0, 160.0]);
        let phone = moss.clone();
        stand_whole(&NEEDS, Room::Full, &mut moss);
        for f in &moss {
            assert_eq!(f.thin_more(44.9, further(f)).keep, 1.0);
            assert!(f.thin_more(45.5, further(f)).keep < 1.0);
            assert_eq!(f.thin_more(f.reach, further(f)).keep, 0.0);
        }
        assert_eq!(moss.iter().map(|f| f.reserved[STEPS]).collect::<Vec<_>>(), [0, 1, 2, 1]);
        // Who says nothing stays as the file has it.
        let was = rows(&[160.0, 90.0, 80.0, 220.0, 170.0, 130.0, 130.0, 130.0, 130.0]);
        let mut now = was.clone();
        stand_whole(&[], Room::Full, &mut now);
        assert_eq!(now, was);
        assert!(now.iter().all(|f| further(f) == 1.0));
        stand_whole(&NEEDS, Room::Phone, &mut moss);
        assert!(moss.iter().all(|f| further(f) == 1.0 && f.reserved[STEPS] == 0));
        for (f, was) in moss.iter_mut().zip(&phone) {
            assert_ne!(f.reserved[DARK], 0, "bright in shade");
            f.reserved[DARK] = 0;
            assert_eq!(f, was);
        }
        // What the zone's tables say goes first.
        moss[0].reserved[DARK] = 7;
        stand_whole(&NEEDS, Room::Full, &mut moss);
        assert_eq!(moss[0].reserved[DARK], 7);
    }

    /// A phone need not look for flowers where none can be told from the ground.
    #[test]
    fn on_phones_a_field_may_end_sooner_or_not_be_there() {
        let say = |words: &[&str]| Needs::read(words).unwrap();
        let needs = [(2026, say(&["whole", "48", "phone_reach", "16", "phone_whole", "7.5"])), (2027, say(&["phone_reach", "0"]))];
        let (mut phone, mut other) = (rows(&[60.0, 11.0]), rows(&[60.0, 11.0]));
        for _ in 0..2 {
            stand_whole(&needs, Room::Phone, &mut phone);
            stand_whole(&needs, Room::Full, &mut other);
            assert_eq!([phone[0].reach, other[0].reach, other[1].reach], [16.0, 60.0, 11.0]);
            assert_eq!(phone[0].reach / 8.0 * further(&phone[0]), 7.5);
            assert_eq!([phone[1].plants(), (other[1].plants() > 0) as u32], [0, 1]);
        }
        assert_eq!(Needs::read(&["phone_whole", "0"]), None);
        // Which shapes a phone leaves out is said for phones alone.
        let bells = [(2026, say(&["shapes", "1", "phone_shapes", "2"])), (2027, say(&["shapes", "1"]))];
        stand_whole(&bells, Room::Phone, &mut phone);
        stand_whole(&bells, Room::Full, &mut other);
        assert_eq!([&phone, &other].map(|f| [f[0].reserved[STEPS], f[1].reserved[STEPS]]), [[2, 0], [1, 1]]);
    }

    /// A lean computer has every kind that a computer has: its flowers keep their petals and stand as far out. Only thick grass is whole no
    /// further than on phones.
    #[test]
    fn a_lean_computer_leaves_out_no_kind_of_plant() {
        let say = |words: &[&str]| Needs::read(words).unwrap();
        let needs = [(2026, say(&["whole", "48", "shapes", "1", "phone_reach", "16", "phone_whole", "7.5"])), (2027, say(&["whole", "48", "shapes", "2", "phone_reach", "0"]))];
        let (mut lean, mut other) = (rows(&[60.0, 60.0]), rows(&[60.0, 60.0]));
        stand_whole(&needs, Room::Lean, &mut lean);
        stand_whole(&needs, Room::Full, &mut other);
        assert_eq!(lean[0], other[0]);
        assert_eq!([lean[1].plants(), lean[1].reserved[STEPS]], [other[1].plants(), 2]);
        assert_eq!([60.0 / 8.0 * further(&lean[1]), 60.0 / 8.0 * further(&other[1])], [7.5, 48.0]);
    }

    /// What a field needs goes with the field, wherever it stands in the list.
    #[test]
    fn the_order_of_the_fields_changes_nothing() {
        let (mut one, mut other) = (rows(&[60.0, 160.0, 90.0, 80.0]), rows(&[60.0, 160.0, 90.0, 80.0]));
        other.reverse();
        stand_whole(&NEEDS, Room::Full, &mut one);
        stand_whole(&NEEDS, Room::Full, &mut other);
        other.reverse();
        assert_eq!(one, other);
    }

    /// Far off, grass on dark ground was as bright as in the sun.
    #[test]
    fn far_grass_in_shade_is_a_third_as_bright_as_in_the_sun_at_most() {
        let mut moss = rows(&[60.0]);
        stand_whole(&NEEDS, Room::Full, &mut moss);
        let [red, green, blue, away] = moss[0].reserved[DARK].to_le_bytes().map(|b| b as f32 / 255.0);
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
    fn grass_that_stands_whole_to_45_metres_is_thick_from_the_eye_to_there() {
        let mut f = [FieldRow {
            reach: 60.0,
            per_m2: 13.8,
            seed: 2026,
            ..meadow().0
        }];
        // Judged at a tree 37 m away, as in a trial picture, the far slope was thick and the hill
        // under the camera bare. That was the test's doing: a player's detail is judged from the eye.
        assert_eq!(thins_at(&f[0], 37.0), Some(1));
        assert_eq!(f[0].thin(0.0).keep, 1.0);
        let before = thins_at(&f[0], 0.0).unwrap();
        assert!((7..10).contains(&before), "{before}");
        stand_whole(&NEEDS, Room::Full, &mut f);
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
