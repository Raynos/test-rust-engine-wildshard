//! What a kind of zone takes of every table that has a budget. The budgets are those of `format::limits`; the streamer adds the
//! needs up and says who sits.

use format::field::FieldRow;
use format::limits as most;
use gpu::rows::PlacedRow;
use gpu::wgsl::{Alpha, Variant};
use stream::seats::{FILE, MODELS, Needs, PLAIN, PLANTS, RUNGS, SHADERS, TABLES, THROUGH};

use crate::maps;
use crate::zone::{FAR, Facts, SKY};

const PAGE_WORDS: usize = gpu::rows::PAGE_BYTES as usize / 4;

/// Kinds that may sit on each rung. On the last four the budgets say how many really do.
pub const SEATS: [u32; RUNGS] = [640, 24, 16, 96, 24, 24, 24];
/// The rungs with shaders, which are one budget.
pub const OWN: [usize; 3] = [SHADERS, THROUGH, PLAIN];

/// On `FILE`.
pub const SPACES: usize = 0;
/// On `TABLES`.
pub const MATERIALS: usize = 0;
pub const LAMPS: usize = 1;
pub const LIVE: usize = 2;
pub const TEX_WORDS: usize = 3;
pub const KEPT: usize = 4;
pub const SKIES: usize = 5;
pub const FAR_LOOKS: usize = 6;
/// On `PLANTS`.
pub const FIELDS: usize = 0;
pub const PLANT_SHAPES: usize = 1;
pub const PLANT_PAGES: usize = 2;
pub const MAP_BLOCKS: usize = 3;
/// On `MODELS`.
pub const MODEL_ROWS: usize = 0;
pub const PART_SHAPES: usize = 1;

/// Bytes of the engine's own text in a job's shader, at most. `KEPT` has only the zone's part, so its budget is less by this
/// for every job that may sit.
pub const ENGINE_TEXT: u32 = 72 << 10;
const JOBS: u32 = most::SHADERS.most + most::SKIES.most + SEATS[TABLES];

/// Facts and shader text of all kinds with a seat, together with the engine's own text. The city alone has 15.2 MB, and one of each
/// of the ten other kinds up to 12.5, and a twelfth of the budget is kept free (`fits`). Main memory, taken only as far as it is needed.
const FACTS: u32 = (40 << 20) + JOBS * (8 << 10);
/// What low graphics and phones allow: they take the plainer city (`params::files_for`).
const FACTS_SMALL: u32 = most::KEPT.most + JOBS * ENGINE_TEXT;

/// On a computer. What fits in other pools: `budgets`.
pub const BUDGETS: Needs = [
    [most::SPACES.most, 0, 0, 0, 0, 0, 0, 0],
    [
        most::MATERIALS.most,
        most::LAMPS.most,
        most::LIVE.most,
        most::TEXTURE_WORDS.most,
        FACTS - JOBS * ENGINE_TEXT,
        most::SKIES.most,
        SEATS[TABLES],
        0,
    ],
    [most::FIELDS.most, most::PLANT_SHAPES.most, most::PLANT_PAGES.most, most::MAP_BLOCKS.most, 0, 0, 0, 0],
    [most::MODELS.most, most::PARTS_SEATED[0], 0, 0, 0, 0, 0, 0],
    // These three are one budget: `OWN`.
    [most::SHADERS.most, 0, 0, 0, 0, 0, 0, 0],
    [most::SHADERS.most, 0, 0, 0, 0, 0, 0, 0],
    [most::SHADERS.most, 0, 0, 0, 0, 0, 0, 0],
];

/// What fits in these pools. `own`: `Params::own`, so many shaders of zones instead.
pub fn budgets(own: Option<u32>, sizes: &gpu::rows::PoolSizes) -> Needs {
    let mut all = BUDGETS;
    all[MODELS][PART_SHAPES] = sizes.parts_seated();
    if sizes.parts_seated() < gpu::rows::PARTS_SEATED[0] {
        all[TABLES][KEPT] -= FACTS - FACTS_SMALL;
    }
    for rung in OWN {
        all[rung][0] = own.map_or(all[rung][0], |n| n.min(all[rung][0]));
    }
    all
}

pub fn of(f: &Facts) -> Needs {
    let n = |len: usize| len as u32;
    let mut needs = Needs::default();
    needs[FILE][SPACES] = n(f.spaces.len());
    let t = &mut needs[TABLES];
    t[MATERIALS] = n(f.materials.len());
    t[LAMPS] = n(f.lamps.len());
    t[LIVE] = n(f.live.len());
    // In fours, as textures are counted in rows of four words.
    t[TEX_WORDS] = n((f.textures.len() + f.mips.len()) * 4) + f.head.tiles.next_multiple_of(4);
    t[KEPT] = n(kept(f) + f.head.text as usize);
    t[SKIES] = n(f.jobs.iter().filter(|j| j.kind == SKY).count());
    t[FAR_LOOKS] = n(f.jobs.iter().filter(|j| j.kind & FAR != 0).count());
    let p = &mut needs[PLANTS];
    p[FIELDS] = n(f.fields.len());
    p[PLANT_SHAPES] = n(f.plant_shapes.len());
    p[PLANT_PAGES] = n(f.plant_pages.len() / PAGE_WORDS);
    p[MAP_BLOCKS] = f.fields.iter().map(blocks).sum();
    needs[MODELS][MODEL_ROWS] = n(f.models.len());
    needs[MODELS][PART_SHAPES] = n(f.parts.len());
    for rung in OWN {
        needs[rung][0] = n((0..f.jobs.len()).filter(|&job| rung_of(f, job) == rung).count());
    }
    needs
}

/// Which of the zones' own shaders are made. What has none draws as baked, in the painted look.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Shaders {
    All,
    /// Skies, which one sees most of, and what is cut out of its picture: painted, a leaf would be the whole square that
    /// it lies on. On an iPhone 13 each shader takes 1 to 3 s in which nothing is drawn, and one zone's own ones
    /// took more than half of every frame.
    Few,
    /// Those too that the ground wears. One stands on it and looks at it from a metre and a half, and its picture has
    /// far more in it than its points know: without it a floor of cut wood lost its rings.
    Ground,
    /// Those of `Few`, and of what one looks through, as water is. Painted, a sea was one flat colour: no
    /// waves, no light on its floor and no foam.
    Water,
    /// Those of both.
    GroundAndWater,
    /// They were blamed for a lost card.
    None,
}

impl Shaders {
    /// `painted`: 0 for all of them, 1 for few, 2 for the ground's too, 3 for the water's instead, 4 for both.
    pub fn of(may: bool, painted: u32) -> Shaders {
        match (may, painted) {
            (false, _) => Shaders::None,
            (true, 0) => Shaders::All,
            (true, 1) => Shaders::Few,
            (true, 2) => Shaders::Ground,
            (true, 3) => Shaders::Water,
            (true, _) => Shaders::GroundAndWater,
        }
    }

    /// The ground's as well, for a zone that asks for them.
    pub fn and_ground(self) -> Shaders {
        match self {
            Shaders::Few => Shaders::Ground,
            Shaders::Water => Shaders::GroundAndWater,
            _ => self,
        }
    }

    /// Is this one of its jobs made?
    pub fn has(self, f: &Facts, job: usize) -> bool {
        let kind = f.jobs[job].kind;
        let cut_out = || kind != FAR && Variant::from_bits(kind as u8).alpha == Alpha::Mask;
        let afar = || f.afar_in_low && kind != SKY && kind & FAR != 0;
        let few = || kind == SKY || cut_out() || afar() || wears(f, &f.never_painted, job as u32);
        let seen_through = || kind != SKY && kind != FAR && Variant::from_bits(kind as u8).alpha == Alpha::Blend;
        match self {
            Shaders::All => true,
            Shaders::Few => few(),
            Shaders::Ground => few() || wears(f, &f.grounds, job as u32),
            Shaders::Water => few() || seen_through(),
            Shaders::GroundAndWater => few() || wears(f, &f.grounds, job as u32) || seen_through(),
            Shaders::None => false,
        }
    }

    /// A shader is made for up to eight looks at once. Is this material no more than the neighbour in one, of the ground or
    /// of what is never painted, and stays painted though the shader is there?
    pub fn passes_by(self, f: &Facts, material: usize) -> bool {
        let (look, me) = (&f.looks[material], material as u32);
        let ground = matches!(self, Shaders::Ground | Shaders::GroundAndWater);
        let water = matches!(self, Shaders::Water | Shaders::GroundAndWater);
        let its_kind = match Variant::from_bits(look.variant as u8).alpha {
            Alpha::Mask => true,
            Alpha::Blend => water,
            _ => false,
        };
        let there = wears(f, &f.never_painted, look.job) || ground && wears(f, &f.grounds, look.job);
        let its_own = f.never_painted.contains(&me) || ground && f.grounds.contains(&me);
        !matches!(self, Shaders::All | Shaders::None) && !its_kind && there && !its_own
    }

    /// Whether a material ends with its own look, `PlacedRow::ENDS`. It goes by the shaders that are asked for and not by
    /// those that are there, so a zone with a seat and one without look the same from afar. Where none is asked for, as in
    /// Low graphics, the thing stays there painted.
    pub fn ends(self, f: &Facts, material: usize, cut_by_picture: bool) -> bool {
        let look = &f.looks[material];
        let is_asked_for = || (look.job as usize) < f.jobs.len() && self.has(f, look.job as usize) && !self.passes_by(f, material);
        look.bits & PlacedRow::ENDS != 0 && !cut_by_picture && is_asked_for()
    }
}

/// Is this the job of one of these materials?
fn wears(f: &Facts, these: &[u32], job: u32) -> bool {
    these.iter().any(|&m| f.looks[m as usize].job == job)
}

/// With which seat a kind's shader is asked for. A sky is what one sees most of, and coming to a zone nobody should
/// wait for it: so it goes with the tables, for the 5 x 5 cells around and further, not with the plants of the 3 x 3.
///
/// So does the look of a zone from afar, its houses' windows or the beds of its rock. It is one shader of a zone and all
/// that anybody sees of its own ones past 240 m. In one line with the near ones, a zone far down in that line had none.
///
/// The near ones go by how far away they still draw, as cull.wgsl has it: what is cut out by a picture at any distance, and so
/// does what has two sides in a zone with a haze of its own. What one sees through does in the 3 x 3 cells round the camera, and
/// the solid rest up to 240 m. Beyond that they wear the painted look with a shader or without. But the one look that is
/// never painted wears its near shader far away too, in low graphics: `CellRow::BY_NEAR`.
pub fn rung_of(f: &Facts, job: usize) -> usize {
    let kind = f.jobs[job].kind;
    if kind == SKY || kind & FAR != 0 {
        return TABLES;
    }
    let look = Variant::from_bits(kind as u8);
    let stays = || look.double_sided && f.hazes() || f.never_far().is_some_and(|m| f.looks[m as usize].job == job as u32);
    match look.alpha {
        Alpha::Blend | Alpha::Add => THROUGH,
        Alpha::Solid if !stays() => PLAIN,
        _ => SHADERS,
    }
}

/// All of a kind's own shaders that a view close by needs.
pub fn shaders(needs: &Needs) -> u32 {
    OWN.iter().map(|&rung| needs[rung][0]).sum()
}

/// A phone makes a zone's look from afar together with its near shaders, as it always has, and it counts as one of them:
/// each shader stays in the memory of Safari's graphics process, which ends the page at 300 MB. See `params::OnBrowser`.
pub fn on_phone(mut needs: Needs) -> Needs {
    needs[SHADERS][0] += std::mem::take(&mut needs[TABLES][FAR_LOOKS]);
    needs
}

fn blocks(f: &FieldRow) -> u32 {
    maps::blocks([f.w, f.h])
}

/// Bytes that stay in main memory while a kind sits: what a frame looks at, and what goes to the card
/// again when a zone gets room for its models.
fn kept(f: &Facts) -> usize {
    size_of_val(&f.head)
        + size_of_val(&f.spaces[..])
        + size_of_val(&f.grades[..])
        + size_of_val(&f.skies[..])
        + size_of_val(&f.looks[..])
        + size_of_val(&f.jobs[..])
        + size_of_val(&f.lamps[..])
        + size_of_val(&f.lamp_movers[..])
        + size_of_val(&f.movers[..])
        + size_of_val(&f.mounts[..])
        + size_of_val(&f.keys[..])
        + size_of_val(&f.parts[..])
        + size_of_val(&f.fields[..])
        + size_of_val(&f.field_tiles[..])
        + size_of_val(&f.field_blocks[..])
        + size_of_val(&f.costs[..])
        + f.costs_read.as_ref().map_or(0, |c| c.bytes())
        + size_of_val(&f.stands[..])
}

/// What the numbers count, in plain words.
pub const NAMES: [[&str; 8]; RUNGS] = [
    ["spaces", "", "", "", "", "", "", ""],
    [
        "materials",
        "lamps",
        "live values",
        "words about textures",
        "bytes of facts",
        "skies",
        "looks from afar",
        "",
    ],
    [
        "fields of plants",
        "shapes of plants",
        "pages of plants",
        "blocks of field maps",
        "",
        "",
        "",
        "",
    ],
    ["models", "parts of models", "", "", "", "", "", ""],
    ["shaders", "", "", "", "", "", "", ""],
    ["shaders", "", "", "", "", "", "", ""],
    ["shaders", "", "", "", "", "", "", ""],
];

#[cfg(test)]
mod tests {
    use super::*;
    use crate::zone::{Job, Look};

    #[test]
    fn every_size_of_pools_has_the_rows_that_its_budget_allows() {
        use crate::held::ROWS_FOR_TWO;
        use gpu::rows::PoolSizes;
        let own = |s: &PoolSizes| budgets(None, s)[MODELS][PART_SHAPES];
        for s in [PoolSizes::LAPTOP, PoolSizes::MIDDLE, PoolSizes::SMALL, PoolSizes::PHONE, PoolSizes::IPHONE, PoolSizes::TINY] {
            assert_eq!(own(&s) / 2 * ROWS_FOR_TWO, s.part_shapes);
            assert_eq!(crate::steering::config(&s, 0, 1.0, (0.8, true)).budgets, budgets(None, &s), "the streamer is told so");
        }
        assert_eq!(budgets(None, &PoolSizes::LAPTOP), BUDGETS);
        // What the cook and the authors go by is what a phone's pools have. Only an iPhone's shaders are fewer: `OnBrowser::own`.
        let (small, l) = (budgets(None, &PoolSizes::IPHONE), &most::LIMITS);
        let rows = [small[FILE][0], small[MODELS][0], small[MODELS][1], small[SHADERS][0], small[TABLES][KEPT], small[TABLES][SKIES]];
        assert_eq!(rows, [l[1].most, l[12].most, l[13].most, l[10].most, l[5].most, l[11].most]);
        assert_eq!(small[TABLES][..4], [0, 2, 3, 4].map(|i| l[i].most));
        assert_eq!(small[PLANTS][..4], [6, 7, 8, 9].map(|i| l[i].most));
        // The whole city beside the fullest of its neighbours, as `tables` weighed them on 28 December, a twelfth kept free, and a tenth more.
        assert!(BUDGETS[TABLES][KEPT] / 12 * 11 > 27_621_413 / 10 * 11);
        assert_eq!([own(&PoolSizes::LAPTOP), own(&PoolSizes::IPHONE)], gpu::rows::PARTS_SEATED);
        // Only computers with high graphics open the whole city.
        let facts = |s: &PoolSizes| budgets(None, s)[TABLES][KEPT] + JOBS * ENGINE_TEXT;
        assert_eq!([PoolSizes::LAPTOP, PoolSizes::MIDDLE, PoolSizes::SMALL, PoolSizes::IPHONE].map(|s| facts(&s) >> 20), [41, 41, 37, 37]);
    }

    #[test]
    fn a_sky_is_asked_for_long_before_its_zone_is_near() {
        let job = |kind| Job {
            kind,
            ..Default::default()
        };
        let f = Facts {
            jobs: vec![job(0), job(SKY), job(1), job(FAR)],
            ..Default::default()
        };
        assert_eq!([0, 1, 2, 3].map(|i| rung_of(&f, i)), [PLAIN, TABLES, SHADERS, TABLES]);
        let needs = of(&f);
        assert_eq!((needs[TABLES][SKIES], needs[TABLES][FAR_LOOKS], needs[SHADERS][0], needs[PLAIN][0]), (1, 1, 1, 1));
        let phone = on_phone(needs);
        assert_eq!((phone[TABLES][SKIES], phone[TABLES][FAR_LOOKS], phone[SHADERS][0], shaders(&phone)), (1, 0, 2, 3));
        assert_eq!(needs[PLANTS], [0; 8], "plants only sit in the 3 x 3 cells");
        // All that have a seat for their tables can have their skies.
        assert_eq!([SKIES, FAR_LOOKS].map(|n| BUDGETS[TABLES][n]), [SEATS[TABLES]; 2]);
    }

    #[test]
    fn shaders_sit_by_how_far_away_they_draw() {
        // Solid, cut out, seen through, adding light, and all of them from both sides.
        let jobs = |more: &[u32]| [&[0, 1, 2, 3, 4, 5, 6, 7][..], more].concat().iter().map(|&kind| Job { kind, ..Default::default() }).collect::<Vec<_>>();
        let rungs = |f: &Facts| (0..8).map(|j| rung_of(f, j)).collect::<Vec<_>>();
        let f = Facts { jobs: jobs(&[]), ..Default::default() };
        assert_eq!(rungs(&f), [PLAIN, SHADERS, THROUGH, THROUGH, PLAIN, SHADERS, THROUGH, THROUGH]);
        // The painted look for what has two sides knows no haze but the world's.
        let hazed = Facts { jobs: jobs(&[crate::zone::FAR_HAZED]), ..Default::default() };
        assert!(hazed.hazes() && rungs(&hazed)[4] == SHADERS && rungs(&hazed)[0] == PLAIN);
        // Neither does it know the one look that is never painted, and low graphics wear its near shader far away too.
        let look = |job| Look { job, variant: 0, bits: 0 };
        let water = Facts { looks: vec![look(0), look(4)], keeps: vec![1], never_painted: vec![1], ..f.clone() };
        assert_eq!((rungs(&water)[0], rungs(&water)[4]), (PLAIN, SHADERS));
        assert_eq!([&f, &hazed, &water].map(|f| shaders(&of(f))), [8; 3]);
        assert!(OWN.iter().all(|&rung| BUDGETS[rung] == BUDGETS[SHADERS]), "they share one");
    }

    #[test]
    fn a_painted_world_keeps_its_skies_and_its_leaves() {
        // Solid, cut out, seen through, adding light, cut out and seen from both sides, a sky, a far look, and what the
        // ground wears together with a wall.
        let kinds = [0, 1, 2, 3, 5, SKY, FAR, 0];
        let look = |job, variant| Look { job, variant, bits: 0 };
        let f = Facts {
            jobs: kinds.map(|kind| Job { kind, ..Default::default() }).to_vec(),
            looks: vec![look(0, 0), look(7, 0), look(7, 0), look(1, 1)],
            grounds: vec![2],
            ..Default::default()
        };
        let has = |s: Shaders| std::array::from_fn(|job| s.has(&f, job));
        let few = [false, true, false, false, true, true, false, false];
        assert_eq!(has(Shaders::of(true, 0)), [true; 8]);
        assert_eq!(has(Shaders::of(true, 1)), few);
        assert_eq!(has(Shaders::of(false, 1)), [false; 8], "a card that was lost over them gets none");
        let mut with_ground = few;
        with_ground[7] = true;
        assert_eq!(has(Shaders::of(true, 2)), with_ground);
        let and_water = |mut has: [bool; 8]| {
            has[2] = true;
            has
        };
        assert_eq!([has(Shaders::of(true, 3)), has(Shaders::of(true, 4))], [and_water(few), and_water(with_ground)]);
        assert_eq!([1, 2, 3, 4].map(|n| Shaders::of(true, n).and_ground()), [2, 2, 4, 4].map(|n| Shaders::of(true, n)));
        assert_eq!([true, false].map(|may| Shaders::of(may, 0).and_ground()), [Shaders::All, Shaders::None]);
        // A town asks for its windows, and nothing else comes with them.
        let town = Facts { afar_in_low: true, ..f.clone() };
        let mut with_afar = few;
        with_afar[6] = true;
        assert_eq!(std::array::from_fn(|job| Shaders::Few.has(&town, job)), with_afar);
        assert_eq!(std::array::from_fn(|job| Shaders::None.has(&town, job)), [false; 8]);
        // The wall shares the ground's shader and stays painted all the same.
        let passes_by = |s: Shaders| [0, 1, 2, 3].map(|m| s.passes_by(&f, m));
        assert_eq!(passes_by(Shaders::Ground), [false, true, false, false]);
        assert_eq!(passes_by(Shaders::GroundAndWater), passes_by(Shaders::Ground));
        assert_eq!([Shaders::All, Shaders::Few, Shaders::Water].map(passes_by), [[false; 4]; 3]);

        // The author says of the wall that it is never painted: then it is the ground that stays so, but for `painted` 2.
        let f = Facts { never_painted: vec![1], ..f };
        let has = |s: Shaders| std::array::from_fn(|job| s.has(&f, job));
        assert_eq!([1, 2, 3].map(|n| has(Shaders::of(true, n))), [with_ground, with_ground, and_water(with_ground)]);
        assert_eq!(has(Shaders::of(false, 1)), [false; 8]);
        let passes_by = |s: Shaders| [0, 1, 2, 3].map(|m| s.passes_by(&f, m));
        assert_eq!([Shaders::Few, Shaders::Water].map(passes_by), [[false, false, true, false]; 2]);
        assert_eq!([Shaders::Ground, Shaders::GroundAndWater, Shaders::All].map(passes_by), [[false; 4]; 3]);
    }

    /// Whoever has been in a zone and left it, until its shaders are gone, sees it from afar as before: the answer has no way
    /// to ask for a seat or for a shader that is there.
    #[test]
    fn what_ends_with_its_own_look_ends_with_and_without_a_seat() {
        let look = |job, bits| Look { job, variant: 0, bits };
        let mut f = Facts {
            jobs: vec![Job::default(); 2],
            looks: vec![look(0, PlacedRow::ENDS | 9), look(0, 9), look(1, PlacedRow::ENDS), look(u32::MAX, PlacedRow::ENDS)],
            grounds: vec![1],
            ..Default::default()
        };
        let ends = |f: &Facts, s: Shaders| [0, 1, 2, 3].map(|m| s.ends(f, m, false));
        assert_eq!(ends(&f, Shaders::All), [true, false, true, false]);
        assert!(!Shaders::All.ends(&f, 0, true), "cut by another zone's shader it is painted");
        // Low graphics and phones: nothing ends, and what only shares the ground's shader is painted and stays.
        for s in [Shaders::None, Shaders::Few, Shaders::Ground, Shaders::Water, Shaders::GroundAndWater] {
            assert_eq!(ends(&f, s), [false; 4]);
        }
        f.never_painted = vec![0];
        assert_eq!(ends(&f, Shaders::Few), [true, false, false, false]);
    }

    #[test]
    fn all_that_a_heavy_zone_takes_has_a_name() {
        let map = FieldRow {
            w: 501,
            h: 501,
            ..Default::default()
        };
        let mut f = Facts {
            fields: vec![map; 8],
            ..Default::default()
        };
        f.materials.resize(136, bytemuck::Zeroable::zeroed());
        f.lamps.resize(550, bytemuck::Zeroable::zeroed());
        f.head.text = 500_000;
        let needs = of(&f);
        // The zone's own text counts, and nothing else that isn't in its tables.
        f.head.text = 0;
        assert_eq!(needs[TABLES][KEPT] - of(&f)[TABLES][KEPT], 500_000);
        assert_eq!(needs[PLANTS][MAP_BLOCKS], 256);
        for (rung, needs) in needs.iter().enumerate() {
            for (what, &need) in needs.iter().enumerate() {
                assert!(need == 0 || !NAMES[rung][what].is_empty(), "{rung} {what}");
            }
        }
    }
}
