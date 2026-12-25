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
        // Without it mountains stay cones after a turn, on a phone too. But in a phone's pool what comes back during a turn
        // takes the room of something else: models in Sky Reach lost 15 % of their distance. So there it waits until the
        // camera rests, and takes only what is free. Nobody has tried the middle pool.
        fill_gaps: match sizes.pages {
            n if n >= PoolSizes::LAPTOP.pages => Fill::InTurns,
            n if n <= PoolSizes::SMALL.pages => Fill::AtRest,
            _ => Fill::Moved,
        },
        // Nine tenths of the card's own lists. When they are full all the same, they leave out the
        // farthest things by themselves.
        view_tris: 0.9 * 96.0 * sizes.placed as f32,
        seen_tris: 0.9 * sizes.triangles() as f32,
        lists_drop: true,
        // A page can take as long as its download. The loaders answer every question in the end.
        timeout_s: f64::INFINITY,
        // The rest is for the zones' records and what comes and goes.
        entries: sizes.entries / 8 * 7,
        // A zone with a hundred textures fills a quarter of this by itself. 52 bytes each.
        tex_chunks: 131_072,
        seats: SEATS,
        budgets: BUDGETS,
        ..usual
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_phone_fills_gaps_only_at_rest() {
        let fills = |sizes: &PoolSizes| config(sizes, 0, 1.0, (0.0, true)).fill_gaps;
        assert_eq!([&PoolSizes::SMALL, &PoolSizes::MIDDLE, &PoolSizes::LAPTOP].map(fills), [Fill::AtRest, Fill::Moved, Fill::InTurns]);
    }
}
