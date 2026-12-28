//! How the streamer is set up for the pools that the card has. The page and `bin/phone.rs`, which tries
//! smaller pools without a card, both ask here, so what the one finds out holds for the other.

use gpu::rows::PoolSizes;
use stream::seats::{MODELS, Needs};
use stream::{Config, Fill};

use crate::needs::{PART_SHAPES, SEATS, budgets};

/// Texture tiles of a computer up to release 51. With more of them a larger part may be needed at once.
const USUAL_TILES: u32 = 13_312;
/// And pages of geometry. More of them are there for a city beside other zones.
const USUAL_PAGES: u32 = 49_152;

/// `shapes`: pages that never leave. They get the last slots. `detail`: 1 as planned. `back` and `view`:
/// `Config::back_px_per_s` and `Config::view_first`.
pub fn config(sizes: &PoolSizes, shapes: u32, detail: f32, (back, view): (f32, bool)) -> Config {
    let page_slots = sizes.pages.saturating_sub(shapes);
    // What may be needed at once. The rest is for what is on its way. A phone has too little to leave so much idle:
    // with 0.85, 5,000 of its 24,000 pages never got used while its land went down to a few percent.
    let share = if sizes.pages <= PoolSizes::SMALL.pages {
        0.95
    } else {
        0.85
    };
    // In larger pools than a computer usually has, 8 % are as many on their way as 15 % are there.
    let pages = if sizes.pages > USUAL_PAGES { 0.92 } else { share };
    let tiles = if sizes.tiles > USUAL_TILES { 0.92 } else { share };
    let usual = Config::laptop();
    Config {
        page_slots,
        page_limit: (page_slots as f32 * pages) as u32,
        tile_slots: sizes.tiles,
        tile_limit: (sizes.tiles as f32 * tiles) as u32,
        limit_px: usual.limit_px / detail,
        back_px_per_s: back,
        view_first: view,
        // In a city everything is finer than the half metre from which far detail gives way first, so houses 100 m away kept
        // 84 % of their distance while the land lost 94 %, and it never came to rest. There all give way alike.
        far_first: if sizes.pages > USUAL_PAGES { 0.0 } else { usual.far_first },
        // Without it mountains stay cones after a turn. But in a phone's pool what comes back during a turn takes the room
        // of something else: models among floating islands lost 15 % of their distance. So there it waits until the camera rests, and
        // takes only what is free. The middle pool fills to 85 % like the large one, and has that room.
        fill_gaps: if sizes.pages > PoolSizes::SMALL.pages { Fill::InTurns } else { Fill::AtRest },
        // Nine tenths of the card's own lists. When they are full all the same, they leave out the
        // farthest things by themselves.
        view_tris: 0.9 * 96.0 * sizes.placed as f32,
        seen_tris: 0.9 * sizes.triangles() as f32,
        lists_drop: true,
        // A page can take as long as its download. The loaders answer every question in the end.
        timeout_s: f64::INFINITY,
        // The rest is for the zones' records and what comes and goes.
        entries: sizes.entries / 8 * 7,
        // Four runs of texture blocks each, 68 bytes. In the ten zones a group takes one to three.
        tex_chunks: 98_304,
        seats: SEATS,
        budgets: budgets(None, sizes),
        ..usual
    }
}

/// Can't this kind fit into a pool of which so many pages may be needed at once? Then detail begins low there and grows. Its
/// models alone tell: each part of one takes a page or more. In most kinds there are far fewer parts than pages.
pub fn is_too_large(needs: &Needs, page_limit: u32) -> bool {
    needs[MODELS][PART_SHAPES] > page_limit
}

/// Detail for so many rows of pixels, of a picture that has `height` of them. More than the largest canvas the zones are
/// planned for, or than the pools hold (`most`: `PoolSizes::rows`), get no more detail.
pub fn rows(height: f32, most: f32) -> f32 {
    let full = Config::laptop().rows;
    let counted = if most >= full { height * full / FULL_FROM } else { height };
    counted.min(full).min(most)
}

/// Most computers have 1080 rows. Counted as such, zones' own shaders ended 132 m away there, and every cliff behind that was
/// bare paint. Where the pools hold the detail of the largest canvas anyway, so many rows count as that one, and fewer by the
/// same share. It costs triangles, but such a canvas has a quarter of the pixels.
const FULL_FROM: f32 = 1080.0;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_computer_sees_as_far_with_1080_rows_as_with_the_largest_canvas() {
        let laptop = PoolSizes::LAPTOP.rows();
        assert_eq!(rows(1080.0, laptop), 1964.0);
        assert_eq!(rows(2234.0, laptop), 1964.0);
        assert!((rows(720.0, laptop) - 1309.0).abs() < 1.0);
        // Phones and low graphics keep what they had.
        let phone = PoolSizes::IPHONE.rows();
        assert_eq!(rows(400.0, phone), 400.0);
        assert_eq!(rows(2532.0, phone), phone);
    }

    #[test]
    fn only_a_kind_with_more_parts_than_pages_is_too_large() {
        let is = |parts: u32| {
            let mut needs = Needs::default();
            needs[MODELS][PART_SHAPES] = parts;
            [PoolSizes::LAPTOP, PoolSizes::SMALL].map(|s| is_too_large(&needs, config(&s, 0, 1.0, (0.0, true)).page_limit))
        };
        assert_eq!([0, 14_148, 30_000, 83_698].map(is), [[false, false], [false, false], [false, true], [true, true]]);
    }

    #[test]
    fn more_tiles_than_usual_leave_fewer_idle() {
        let limit = |sizes: PoolSizes, tiles| config(&PoolSizes { tiles, ..sizes }, 0, 1.0, (0.0, true)).tile_limit;
        assert_eq!([13_312, 16_384].map(|n| limit(PoolSizes::LAPTOP, n)), [11_315, 15_073]);
        // The others keep theirs.
        assert_eq!([PoolSizes::MIDDLE, PoolSizes::SMALL, PoolSizes::IPHONE].map(|s| limit(s, s.tiles)), [10_444, 7_782, 5_836]);
    }

    #[test]
    fn more_pages_than_usual_leave_fewer_idle_and_all_detail_gives_way_alike() {
        let of = |sizes: PoolSizes, pages| {
            let c = config(&PoolSizes { pages, ..sizes }, 0, 1.0, (0.0, true));
            (c.page_limit, c.far_first)
        };
        assert_eq!([49_152, 62_000].map(|n| of(PoolSizes::LAPTOP, n)), [(41_779, 0.75), (57_040, 0.0)]);
        // The others keep theirs.
        assert_eq!([PoolSizes::MIDDLE, PoolSizes::SMALL, PoolSizes::IPHONE].map(|s| of(s, s.pages).1), [0.75; 3]);
    }

    #[test]
    fn a_phone_fills_gaps_only_at_rest() {
        let fills = |sizes: &PoolSizes| config(sizes, 0, 1.0, (0.0, true)).fill_gaps;
        assert_eq!([&PoolSizes::SMALL, &PoolSizes::MIDDLE, &PoolSizes::LAPTOP].map(fills), [Fill::AtRest, Fill::InTurns, Fill::InTurns]);
    }
}
