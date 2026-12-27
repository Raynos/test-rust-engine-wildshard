//! How the streamer is set up for the pools that the card has. The page and `bin/phone.rs`, which tries
//! smaller pools without a card, both ask here, so what the one finds out holds for the other.

use gpu::rows::PoolSizes;
use stream::{Config, Fill};

use crate::needs::{BUDGETS, SEATS};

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
    let part = |n: u32| (n as f32 * share) as u32;
    let usual = Config::laptop();
    Config {
        page_slots,
        page_limit: part(page_slots),
        tile_slots: sizes.tiles,
        tile_limit: part(sizes.tiles),
        limit_px: usual.limit_px / detail,
        back_px_per_s: back,
        view_first: view,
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
        budgets: BUDGETS,
        ..usual
    }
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
    fn a_phone_fills_gaps_only_at_rest() {
        let fills = |sizes: &PoolSizes| config(sizes, 0, 1.0, (0.0, true)).fill_gaps;
        assert_eq!([&PoolSizes::SMALL, &PoolSizes::MIDDLE, &PoolSizes::LAPTOP].map(fills), [Fill::AtRest, Fill::InTurns, Fill::InTurns]);
    }
}
