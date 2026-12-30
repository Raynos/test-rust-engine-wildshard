//! How the streamer is set up for the pools that the card has. The page and `bin/phone.rs`, which tries
//! smaller pools without a card, both ask here, so what the one finds out holds for the other.

use gpu::rows::PoolSizes;
use stream::seats::{MODELS, Needs};
use stream::{Config, Fill};

use crate::needs::{PART_SHAPES, SEATS, budgets};

/// Texture tiles of a computer up to release 51. With more of them a larger part may be needed at once.
const USUAL_TILES: u32 = 13_312;
/// For `Config::sharp_fine`: so many tiles hold what it keeps in a city.
const FINE_TILES: u32 = 7_000;
/// And pages of geometry.
const USUAL_PAGES: u32 = 49_152;

/// What may be needed at once. The rest is for what is on its way. `shapes`: as in `config`. `closed`: so many pages aren't there
/// yet, `Pools::first_page`.
pub fn page_limit(sizes: &PoolSizes, shapes: u32, closed: u32) -> u32 {
    // A phone has too little to leave so much idle: with 0.85, 5,000 of its 24,000 pages never got used while its land went down
    // to a few percent. And of 45,504 even 8 % are more than what may be on its way, 2,048, and what is kept free, 256, together.
    let share = match sizes.pages {
        // In a lean computer's 28,000 the other 3 % would be 840 pages that a full city lacks.
        n if n <= PoolSizes::SMALL.pages || sizes.trials.lean => 0.95,
        // Of packed ones as many are on their way, and they take less.
        n if n >= 45_504 || sizes.trials.tight => 0.92,
        _ => 0.85,
    };
    (sizes.pages.saturating_sub(shapes + closed) as f32 * share) as u32
}

/// So many pages may have a number where each takes only the pieces it needs, 9 to 13 KiB in the mean: more than ever fit into
/// this many whole ones. But each number costs the page's own memory some 300 bytes, so a large store has only a third more.
pub fn numbers(rooms: u32, tight: bool) -> u32 {
    // Packed ones take 7 to 9 KiB.
    if tight { (rooms / 2 * 5).min(80_000) } else { (rooms * 2).min(rooms.max(48_000) / 3 * 4) }
}

/// The same for tiles of pictures. `closed`: so many aren't there yet, `Pools::tiles_room`.
pub fn tile_limit(sizes: &PoolSizes, closed: u32) -> u32 {
    // In more tiles than a computer usually has, 8 % are as many on their way as 15 % are there. Phones have too few to leave so many idle.
    let share = match sizes.pages {
        _ if sizes.tiles > USUAL_TILES || sizes.trials.lean => 0.92,
        n if n <= PoolSizes::SMALL.pages => 0.95,
        _ => 0.85,
    };
    ((sizes.tiles - closed) as f32 * share) as u32
}

/// Whether the tiles that aren't there at first should come: so full are the others. They take a third of a second, and from 1 on
/// textures would get less sharp.
pub fn wants_all_tiles(full: f32) -> bool {
    full > 0.88
}

/// `Config::far_first`. In a city everything is finer than the half metre from which far detail gives way first, so houses 100 m away kept
/// 84 % of their distance while the land lost 94 %, and it never came to rest. Once so large a kind was near, `wants_all_pages`, all give way
/// alike, on every card.
pub fn far_first(is_large_near: bool) -> f32 {
    if is_large_near { 0.0 } else { Config::laptop().far_first }
}

/// A kind with more shapes of models than this needs all pages that a computer can have, `gpu::late`. Of the ordinary ones the
/// largest has 14,148 and the only one that needs them 83,698. Not in needs.rs: that is in the number of every `name.kinds`.
const LARGE: u32 = 32_768;

/// Does this kind need more pages than are there at first? Its needs are known long before its file is open.
pub fn wants_all_pages(needs: &Needs) -> bool {
    needs[MODELS][PART_SHAPES] > LARGE
}

/// On a lean computer zones' own look stays up to so many metres off, and in such a kind up to `params::LEAN_LOOK`: there signs have writing and
/// lamps light the street. Among trees each metre more takes triangles from the crowns, and with 125 m in the first zone those 40 m away
/// were flat slabs and those behind the field green boxes.
pub const LOOK: f32 = 40.0;

/// Does whoever is `cells` off such a kind take those pages now? In its cell or right beside it. A computer never gives them back, and
/// where nearly every place has a city in its 5 x 5, each visit would hold them from its first minutes on. If detail runs short of pages
/// before that, they come all the same, `World::open_pages`.
pub fn takes_all_pages(cells: i32) -> bool {
    cells <= 1
}

/// `Config::whole_round`. Counted with a computer's page for a whole round, looking two ways from two places in each of the ten zones: 0.3 %
/// more triangles, up to 34 MB more pages needed, and what moves keeps its shape at 35 of the 36 views away from a city.
///
/// `large`: how many cells off the nearest kind stands that needs all pages, if one is in the 5 x 5. In its cell and right beside, it took
/// 50 MB more, and all was sharp far later. Two cells off it stays as it `is`: each change swaps 100 to 200 shapes, and on a single line
/// whoever goes to and fro would see that each time.
pub fn whole_round(large: Option<i32>, is: bool) -> bool {
    large.is_none_or(|cells| cells > 1 && is)
}

/// `shapes`: pages that never leave. They get the last slots. `detail`: 1 as planned. `back` and `view`:
/// `Config::back_px_per_s` and `Config::view_first`.
pub fn config(sizes: &PoolSizes, shapes: u32, detail: f32, (back, view): (f32, bool)) -> Config {
    let page_slots = sizes.pages.saturating_sub(shapes);
    let usual = Config::laptop();
    // The streamer's own lists shrink with the pages, as what fills them does, down to a quarter for phones.
    let plain = sizes.as_plain(sizes.pages).max(if sizes.trials.lean { PoolSizes::SMALL.pages } else { 0 });
    let list = |n: u32| (n as u64 * plain.clamp(USUAL_PAGES / 4, USUAL_PAGES) as u64 / USUAL_PAGES as u64) as u32;
    Config {
        page_slots,
        page_limit: page_limit(sizes, shapes, 0),
        tile_slots: sizes.tiles,
        tile_limit: tile_limit(sizes, 0),
        limit_px: usual.limit_px / detail,
        back_px_per_s: back,
        view_first: view,
        card_hides: view && sizes.trials.shows > 0,
        whole_round: sizes.is_large() && !sizes.trials.lean,
        begins_least: sizes.pages == PoolSizes::SMALL.pages || sizes.trials.lean,
        far_first: far_first(false),
        // Without it mountains stay cones after a turn. But in a phone's pool what comes back during a turn takes the room
        // of something else: models among floating islands lost 15 % of their distance. So there it waits until the camera rests, and
        // takes only what is free. The middle pool fills to 85 % like the large one, and has that room. A lean computer has a small
        // one's pages, but no phone's place: there it never counted as rest while a list was too full, and nothing came back at all.
        fill_gaps: if sizes.is_few() { Fill::AtRest } else { Fill::InTurns },
        // Nine tenths of the card's own lists. When they are full all the same, they leave out the
        // farthest things by themselves.
        view_tris: 0.9 * 96.0 * sizes.placed as f32,
        seen_tris: 0.9 * if sizes.trials.lean { gpu::rows::LEAN_WORLD } else { sizes.aims() } as f32,
        lists_drop: true,
        // Few triangles, and near trees are the first thing one looks at: copies stay at half until the land has given as much as a full
        // list may ask for. Past that, in a store that is full, both give.
        land_alone: if sizes.trials.lean { 1.0 } else { usual.land_alone },
        // Few tiles: a city wants 8,700 to 9,000, and the paving before one's feet lost three steps where walls lost one. With this it takes 6,380,
        // more than the smaller store has.
        sharp_fine: if sizes.trials.lean && sizes.tiles >= FINE_TILES { 190.0 } else { usual.sharp_fine },
        // Stairs, walls and the shells of towers end at distances of their own, and nothing coarser stands for them. By the detail of a store
        // that is full those would be a third: whole towers were missing 400 m off.
        copies_stay: sizes.trials.lean,
        // A page can take as long as its download. The loaders answer every question in the end.
        timeout_s: f64::INFINITY,
        // The rest is for the zones' records and what comes and goes.
        entries: sizes.entries / 8 * 7,
        // Four runs of texture blocks each, 68 bytes. In the ten zones a group takes one to three.
        tex_chunks: list(98_304),
        nodes: list(usual.nodes),
        kid_chunks: list(usual.kid_chunks),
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

/// While the picture is drawn a good deal smaller than the canvas, detail for all of the canvas's rows is finer than its dots.
/// From `BELOW` of the canvas's height on it is chosen for `least` of the rows, and for all of them again from `ABOVE` on. Two
/// marks far apart, because less detail makes room for a larger picture: with one they would take turns.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Fewer {
    is_on: bool,
}

const BELOW: f32 = 0.76;
const ABOVE: f32 = 0.97;

impl Fewer {
    /// `part`: of the canvas's height the picture has. Of so many of its rows detail is chosen then. Never of fewer than are drawn.
    pub fn of(&mut self, part: f32, least: f32) -> f32 {
        self.is_on = if self.is_on { part < ABOVE } else { part <= BELOW };
        if self.is_on { least.max(part).min(1.0) } else { 1.0 }
    }
}

/// What the streamer hears of the triangles that the card counted. It aims for more than the list holds, see
/// `PoolSizes::aims`, and while the camera moves it would give detail away only when the list is full. So from nine tenths
/// of the list on it hears of more than there were. Below that it hears the truth, and nothing gets coarser.
pub fn told(triangles: f32, sizes: &PoolSizes) -> f32 {
    let (room, aims) = (sizes.triangles() as f32, sizes.aims() as f32);
    let [from, to] = [0.9 * room, 0.97 * room];
    let more = if aims > room { (aims - to) / (to - from) } else { 0.0 };
    triangles + more * (triangles - from).max(0.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The list of triangles got shorter, and nothing may get coarser for it.
    #[test]
    fn a_shorter_list_of_triangles_takes_no_detail() {
        let sizes = PoolSizes::LAPTOP;
        assert_eq!(config(&sizes, 0, 1.0, (0.0, true)).seen_tris, 0.9 * 13_500_416.0);
        // The most that was ever counted in one picture: on the way to Pine Hollow's wood, 3456 x 2234.
        assert_eq!(told(10_836_500.0, &sizes), 10_836_500.0);
        // It gives detail away before the list is full, in motion too.
        assert!(told(0.94 * sizes.triangles() as f32, &sizes) > config(&sizes, 0, 1.0, (0.0, true)).seen_tris);
        // Whoever aims for what there is room for hears the truth always.
        assert_eq!(told(9e6, &PoolSizes::MIDDLE), 9e6);
    }

    #[test]
    fn only_a_computers_pools_hold_a_whole_round() {
        let all = [PoolSizes::LAPTOP, PoolSizes::MIDDLE, PoolSizes::SMALL, PoolSizes::PHONE, PoolSizes::IPHONE, PoolSizes::TINY];
        assert_eq!(all.map(|s| config(&s, 0, 1.0, (0.8, true)).whole_round), [true, false, false, false, false, false]);
        // Towards a city and away again, and to and fro on both lines.
        let way = [None, Some(2), Some(1), Some(2), Some(1), Some(0), Some(1), Some(2), None, Some(2), None];
        let mut is = true;
        assert_eq!(way.map(|large| { is = whole_round(large, is); is }), [true, true, false, false, false, false, false, false, true, true, true]);
    }

    #[test]
    fn all_pages_come_beside_a_large_kind_and_not_two_cells_off() {
        assert_eq!([0, 1, 2].map(takes_all_pages), [true, true, false]);
    }

    #[test]
    fn the_streamers_lists_follow_the_pages() {
        let lists = |pages| {
            let c = config(&PoolSizes { pages, ..PoolSizes::PHONE }, 0, 1.0, (0.0, true));
            [c.nodes, c.kid_chunks, c.tex_chunks]
        };
        // A larger pool than usual needs no longer ones, and phones have a quarter whatever their pages.
        assert_eq!([PoolSizes::LAPTOP.pages, USUAL_PAGES].map(lists), [[73_728, 98_304, 98_304]; 2]);
        assert_eq!([PoolSizes::IPHONE.pages, 8_192, PoolSizes::TINY.pages].map(lists), [[18_432, 24_576, 24_576]; 3]);
    }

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
    fn a_computer_gets_a_third_of_its_tiles_later() {
        let sizes = PoolSizes::LAPTOP;
        assert_eq!((sizes.late_tiles(), tile_limit(&sizes, sizes.late_tiles())), (6_144, 9_420));
        assert_eq!([PoolSizes::MIDDLE, PoolSizes::SMALL, PoolSizes::PHONE, PoolSizes::IPHONE, PoolSizes::TINY].map(|s| s.late_tiles()), [0; 5]);
        assert_eq!([0.87, 0.9].map(wants_all_tiles), [false, true]);
    }

    #[test]
    fn more_tiles_than_usual_leave_fewer_idle() {
        let limit = |sizes: PoolSizes, tiles| config(&PoolSizes { tiles, ..sizes }, 0, 1.0, (0.0, true)).tile_limit;
        assert_eq!([13_312, 16_384].map(|n| limit(PoolSizes::LAPTOP, n)), [11_315, 15_073]);
        // The others keep theirs.
        assert_eq!([PoolSizes::MIDDLE, PoolSizes::SMALL, PoolSizes::IPHONE].map(|s| limit(s, s.tiles)), [10_444, 7_782, 5_836]);
    }

    /// Until the late pages are there all is as in a pool without them.
    #[test]
    fn more_pages_than_usual_leave_fewer_idle() {
        let [large, usual] = [PoolSizes::LAPTOP, PoolSizes { pages: PoolSizes::LAPTOP.first, ..PoolSizes::LAPTOP }];
        let closed = large.pages - usual.pages;
        assert_eq!(page_limit(&large, 40, closed), page_limit(&usual, 40, 0));
        assert_eq!([(&usual, 0), (&large, 0)].map(|(s, closed)| page_limit(s, 0, closed)), [41_863, 57_040]);
        let c = config(&large, 40, 1.0, (0.0, true));
        assert_eq!((c.page_slots, c.pages_closed, c.page_limit), (61_960, 0, page_limit(&large, 40, 0)));
        // All that may be on its way at once fits beside it, and what is kept free.
        assert!(large.pages - page_limit(&large, 0, 0) > 2 * (c.ring_pages + 256));
        assert!(usual.pages - page_limit(&usual, 0, 0) > c.ring_pages + 256);
        // The others keep theirs.
        assert_eq!([PoolSizes::MIDDLE, PoolSizes::SMALL, PoolSizes::IPHONE].map(|s| page_limit(&s, 0, 0)), [49_680, 22_800, 11_673]);
        // Before its late ones are there.
        assert_eq!(page_limit(&PoolSizes::MIDDLE, 0, 22_000), 29_440);
    }

    #[test]
    fn only_a_very_large_kind_wants_all_pages() {
        let with = |shapes| {
            let mut n = Needs::default();
            n[MODELS][PART_SHAPES] = shapes;
            wants_all_pages(&n)
        };
        assert_eq!([0, 14_148, 83_698].map(with), [false, false, true]);
    }

    #[test]
    fn how_detail_gives_way_hangs_on_the_zones_and_not_on_the_card() {
        let few = PoolSizes { pages: 49_152, ..PoolSizes::LAPTOP };
        let all = [few, PoolSizes::LAPTOP, PoolSizes::MIDDLE, PoolSizes::SMALL, PoolSizes::IPHONE];
        assert_eq!(all.map(|s| config(&s, 0, 1.0, (0.0, true)).far_first), [0.75; 5]);
        assert_eq!([false, true].map(far_first), [0.75, 0.0]);
    }

    #[test]
    fn a_phone_fills_gaps_only_at_rest() {
        let fills = |sizes: &PoolSizes| config(sizes, 0, 1.0, (0.0, true)).fill_gaps;
        assert_eq!([&PoolSizes::SMALL, &PoolSizes::MIDDLE, &PoolSizes::LAPTOP].map(fills), [Fill::AtRest, Fill::InTurns, Fill::InTurns]);
    }

    /// How many pages a lean computer has says nothing about its picture: what differs is said by `Trials::lean`, place by place.
    #[test]
    fn a_lean_computer_looks_and_loads_as_any_other_however_few_pages_it_has() {
        use crate::plants::Room;
        let trials = gpu::rows::Trials { lean: true, tight: true, ..PoolSizes::LAPTOP.trials };
        for pages in [9_760, 18_080, 24_000, 28_000, 45_504] {
            let lean = PoolSizes { pages, first: pages, ..PoolSizes { trials, ..PoolSizes::LAPTOP }.lean() };
            assert!(!lean.is_few() && lean.is_large());
            let [ours, usual] = [&lean, &PoolSizes::LAPTOP].map(|s| config(s, 0, 1.0, (0.0, true)));
            assert_eq!(ours.fill_gaps, usual.fill_gaps, "{pages}");
            assert_eq!((ours.far_first, ours.lists_drop, ours.limit_px), (usual.far_first, usual.lists_drop, usual.limit_px));
            assert_eq!(Room::of(&lean), Room::Lean);
        }
        assert_eq!([PoolSizes::LAPTOP, PoolSizes::MIDDLE, PoolSizes::SMALL, PoolSizes::PHONE, PoolSizes::IPHONE].map(|s| Room::of(&s)), [Room::Full, Room::Full, Room::Phone, Room::Phone, Room::Phone]);
    }

    #[test]
    fn a_smaller_picture_asks_for_fewer_rows_and_they_never_take_turns() {
        let mut f = Fewer::default();
        assert_eq!([1.0, 0.85, 0.77].map(|part| f.of(part, 0.8)), [1.0; 3], "not yet");
        assert_eq!([0.7, 0.55].map(|part| f.of(part, 0.8)), [0.8; 2]);
        // It has room now and grows again: no detail comes back before it is nearly whole, and never fewer rows than are drawn.
        assert_eq!([0.78, 0.9, 0.96].map(|part| f.of(part, 0.8)), [0.8, 0.9, 0.96]);
        assert_eq!([0.97, 0.9].map(|part| f.of(part, 0.8)), [1.0; 2]);
        assert_eq!([0.5, 1.0].map(|part| f.of(part, 1.0)), [1.0; 2], "off");
    }
}
