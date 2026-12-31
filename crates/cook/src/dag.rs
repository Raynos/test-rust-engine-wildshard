//! The tree of detail of one model.
//!
//! Level by level: gather clusters into groups that fill a page, lock every point a group
//! shares with another, simplify the inside, cut the result into new clusters, and go
//! again. Groups are different each time, so what was locked once is free the next time.

use stream::meta::{MAX_KIDS, MAX_PARENTS};
use crate::rim::Rim;
use crate::cluster::{GROUP_BYTES, GROUP_VANISHED, Spread, clusterize, clusterize_leaves, gather};
use crate::mesh::{Cluster, Grid, Mesh, Piece, Plan, Surface, Vert, grid_vec, pos_key, sphere_around};
use crate::simplify::{Goal, gathered_looks, Squares, simplify_kept};
use format::lod::tier_error;
use format::world::{FAR_POINTS, FAR_TRIANGLES};
use crate::ground::Ground;
use format::{BAKED, NEVER, NONE, PAGE_SIZE};
use glam::DVec3;
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};

/// Room for clusters in a page.
pub const PAGE_ROOM: usize = PAGE_SIZE - size_of::<format::PageHeader>();
/// Steps at or past this one make shapes that are first seen from at least 250 m, where
/// only the baked look is drawn. So their surfaces can be joined.
pub const BAKED_STEP: u8 = 4;
/// As the last step of `Builder::build`: no step at all, if what there is fits one group.
pub const NO_STEP: u8 = u8::MAX;
/// From here on, seen from at least 500 m, only space and light tell surfaces apart: flat
/// and smooth, one side and two, become one.
const JOIN_STEP: u8 = 5;
/// From here on, seen from at least 1 km, separate pieces may join.
const REACH_STEP: u8 = 6;
/// Farthest that a corner of a loose leaf may be from its middle, in errors of the step. An
/// error is seen from 1,000 times as far, so no leaf is wider than 1/100 of its distance.
pub const CARD: f64 = 5.0;
/// Colours are averaged from this step on.
const GATHER_STEP: u8 = 3;
pub const LAST_TIER: u8 = 9;
/// The first step in which `Options::sooner` holds loose pieces: with an error of 0.5 m, seen from 500 m on. It takes lamp posts 0.2 m
/// thin and 6.5 m high, which stand in the land.
const SOONER: u8 = 5;
/// Triangles that a zone's shape may have when it is first seen at this error. A zone is
/// 562 m wide, so that is one for every two pixels. More can't be seen, and costs pages.
fn most_triangles(error: f32) -> usize {
    (160_000.0 / (error as f64 * error as f64)) as usize
}
/// How far the zone's far record may be from the shape before it, in metres: what a large world
/// allows (`stream`'s limit for a zone's last group).
const FAR_STRAY: f32 = 36.0;
/// Of an error, which is 1.7 pixels: what is slimmer needn't be kept.
const FAINT: f64 = 0.05;
/// Half a pixel: branches that are slimmer may go.
const FAR_FAINT: f64 = 0.5 / 1.7;
/// Metres: steps with a larger error don't look after slim parts, since hardly any are wide enough to be seen. A zone may
/// have a few hundred triangles then.
const OLD_RULES: f32 = 2.0;
/// Up to this one no light may jump where a group gives way: such a step is drawn up to 4 km, and a lamp's reach is a few
/// pixels there.
const LIT_UNTIL: f32 = 2.0;
/// Up to this one everything slim is looked after, see `Goal::near`: such a step is drawn up to 1 km.
const NEAR: f32 = 0.5;
/// From this step on, which is drawn from 500 m, only parts and gaps at least two pixels wide are looked after. With all of
/// them a zone alone took up to 43 % more clusters from 1 km than release 37, and nobody could tell what they were. With
/// `Options::posts` what carries something large stays with it, however slim, or a roof hangs in the air: see `Goal::carries`.
const FAR_CARE: f32 = 0.5;
/// The same for a model that stands once or a few times, and whether what lies side by side counts as one there. With 1.0 and
/// `true` a hall's rings of beams stay, 26 m wide and made of faces of 0.4 m, but a fan of beams went but for its hub and
/// six bent ones came apart from 257 m on. So both are off until nothing breaks by them: see `docs/next-cook.md`, number 36.
const FEW_CARE: f64 = 2.0;
const FEW_TOGETHER: bool = false;
/// From this one on, which is drawn from 250 m, a gap counts only in what is a pixel wide, before that in half a pixel.
const HALF_CARE: f32 = 0.25;
/// From this one on a bush of cards has fewer and larger ones with every step: such a step begins at 125 m.
const THIN_CARDS: f32 = 0.125;
/// From this one on nobody looks after what is slim in a crowd of small plants: such a step begins at 62 m.
const CROWDED: f32 = 0.0625;
/// The beads of a hanging plant go with the step of `HALF_CARE`, which then begins where its budget says and no nearer.
/// They are this many errors large at most, two pixels, and reach out from their strand by half a pixel to either side.
const BEADS: f64 = 1.2;
/// The same as `NEAR` for branches, which are hidden among leaves.
const HIDDEN: f32 = 0.25;
/// The side of the squares whose highest places make the skyline, in metres.
const SKYLINE: f64 = 60.0;
/// How often the far record is made again with more places held.
const FAR_ROUNDS: usize = 24;
/// Triangles of the zone's own shape that cover fewer pixels than this, on average, where their
/// step begins to be drawn, keep less of their looks: see `Goal::fair`.
const FAIR_PIXELS: f64 = 8.0;
/// How far past its error a step may go to get there. The last step has to.
pub const STRETCH: f64 = 3.0;
pub const LAST_STRETCH: f64 = 12.0;
/// The largest loose piece that a zone keeps in its last ordinary step without being asked to, in errors. What is larger can't go
/// as a whole, since no step strays that far.
const LONGEST: f64 = 16.0;
/// So full, in percent, may pieces that nobody asked for make a zone's last group.
const FILL: usize = 85;
/// Finer groups that a model's last group has at most, besides the batches that place it.
pub const MODEL_SOURCES: usize = 10;
/// The same for a model that leaves early and stands in one batch: loose thin pieces go group by
/// group, and each group that is gone takes a place. Waiting for fewer would take steps whose
/// error doubles each time, long past where the model is gone.
const FEW_SOURCES: usize = MAX_KIDS - 4;
/// Bytes in a group, by step. Points that groups share are locked, so larger groups get
/// simpler by more. Far zones change detail as a whole anyway.
pub fn group_room(step: u8) -> usize {
    PAGE_ROOM * match step {
        0..=3 => 1,
        4 | 5 => 2,
        6 => 4,
        _ => 8,
    }
}

#[derive(Clone, Debug)]
pub struct Options {
    /// Metres the finest level may differ from the source.
    pub source_error: f32,
    /// Colour change (0..1) that counts as a full detail error.
    pub color_tolerance: f64,
    /// Print a line as each stage finishes.
    pub progress: bool,
    /// Keep places only as fine as they can be seen: see `round`. For the new form of the files.
    pub rounded: bool,
    /// Where the outline along the border and the road ring has to stay by the finest one: see `rim`.
    pub open: Vec<crate::prove::Gap>,
    /// A pack whose shapes throw the shade instead of this one's: for shapes cut closer that shade as much as before.
    pub light: Option<std::sync::Arc<Vec<u8>>>,
    /// A quick look: only what lies round one place.
    pub near: Option<crate::near::Near>,
    /// Only asks whether everything finds a place to hang from, and writes no file: see `cook::places`.
    pub places: bool,
    /// Only makes the zone's last shape, and writes no file: see `cook::far`.
    pub far: bool,
    /// More than `MANY_SHAPES` shapes leave here, so pages are what is short. The cook sets it by itself.
    pub crowded: bool,
    /// How far what a list has of one shape may reach from its middle, as a part of the distance at which its copies are
    /// gone. And how many pages may be held for nobody, on average, for each shape that a list takes in: the fewer, the more
    /// lists there are, each with a group and a page. Only for zones with more than `MANY_SHAPES`. See `cook::fill_up`.
    pub lists: [f64; 2],
    /// Copies of one model become part of the zone's own shape at the step where they have so few triangles together, and those with fewer than
    /// the second number at their finest are part of it from the start. The lower, the smaller the file, since a copy costs only its place, and
    /// the more copies are drawn one by one.
    pub merged: [usize; 2],
    /// Shapes whose long edges stay longer than usual, see [`Calm`]. Empty for all but a zone that asks for it.
    pub calm: Vec<Calm>,
    /// In the zone's last shape a cliff that stands on the line where the road ring begins closes that line: see `rim::Shore::parted`.
    /// For zones with mountains, whose summits are held with what that saves. In a wood the same holds single treetops, so it is off.
    pub cliffs: bool,
    /// Hold the inner corners of a ring in the zone's last shape, and let its edges only get shorter along themselves: see `rim::ring`. For zones whose land doesn't reach the road.
    pub ring: bool,
    /// Loose pieces of 8 m and more stay in the last ordinary step as far as there is room, the longest first: see `Builder::with_pieces`.
    /// Before them come those whose middle and longest side are named here, x, y, z and metres. For a zone that is many islands.
    pub pieces: Option<Vec<[f32; 4]>>,
    /// Loose pieces that stay in the steps from `SOONER` up to the one with an error of 2 m, named like those of `pieces`. Those steps
    /// aren't one group, so all find room. In the next one, with 4 m, only those stay that `pieces` names in the same words: small ones
    /// have to stay as fine as they came there, and many such would take the room of `pieces` in the last ordinary step.
    pub sooner: Vec<[f32; 4]>,
    /// What stays by `pieces` or `sooner` gets simpler until it's wrong by its longest side through this. 3: some ten triangles are left of an island.
    pub piece: f64,
    /// Loose pieces named as in `pieces`, which come before those and are judged by their outline from all sides, apart from the crowns
    /// of trees on them. Where less than `bodies::LEAST` of one is left in the last ordinary step it gets a plain body of a few of its
    /// own points, and a zone that loses one all the same isn't cooked. For a rock whose trees stay while it goes.
    pub bodies: Vec<[f32; 4]>,
    /// Off unless asked for. What leaves by itself and fits one page has no coarser step, however far off it is: a step more
    /// would take a page more, and draw a few triangles less. Not for shapes whose copies come to many triangles. And what is
    /// gone near by isn't joined with its neighbours, see `cook::Few::NEAR`. For a zone of thousands of different small things.
    pub single: bool,
    /// Off unless asked for. A roof's posts stay as long as the roof up to the step for 2 km, however slim they are: see
    /// `simplify::Goal::carries`. It is off because it adds triangles far away, and nobody has counted them for each zone.
    pub posts: bool,
    /// Off unless asked for. A cluster keeps one of its places for points free, so that `renew` can always give it a ball that the
    /// same lamps reach (`keep_lamps`). For a zone that `renew` refuses because a cluster gets other lamps.
    pub spare: bool,
    /// How finely the places of a stand-in that starts far away are stored, as `Grid::log2`. 8 is 4 mm, which nobody sees from
    /// there, and makes them smaller. `FINEST`, as for all else, unless asked for.
    pub far_grid: i32,
    /// Small things that leave by themselves never share a shape, see `cook::Few`: for packs whose things lie in blocks already.
    /// The variable COOK_ALONE says the same, also to `renew`: see `Options::apart`.
    pub alone: bool,
}
/// Shapes that keep long edges where their look changes along them. The points that such a cut makes are only for the
/// painted look, which begins far off, but they lie in the finest step, which is drawn close by. A wall that falls away
/// below a zone's rim had 624,000 triangles there out of 36,000, and nobody stands before it.
#[derive(Clone, Debug, PartialEq)]
pub struct Calm {
    /// How the names of the shapes begin.
    pub name: String,
    /// Edges up to so many metres aren't cut, instead of `scene::LONG_EDGE`.
    pub metres: f32,
    /// Only those that lie wholly below this height.
    pub below: f32,
}
impl Calm {
    /// `<how the shapes' names begin>:<metres>[:<below this height>]`
    pub fn read(said: &str) -> std::result::Result<Self, String> {
        let bad = || format!("calm={said}: <how the names of shapes begin>:<metres>[:<only below this height>] is expected");
        let number = |s: &str| s.parse::<f32>().ok().filter(|v| v.is_finite());
        let (rest, last) = said.rsplit_once(':').and_then(|(r, l)| Some((r, number(l)?))).ok_or_else(bad)?;
        let (name, metres, below) = match rest.rsplit_once(':').and_then(|(r, l)| Some((r, number(l)?))) {
            Some((name, metres)) => (name, metres, last),
            None => (rest, last, f32::INFINITY),
        };
        if name.is_empty() || metres < crate::scene::LONG_EDGE {
            return Err(bad());
        }
        Ok(Self { name: name.into(), metres, below })
    }
}

impl Options {
    /// Points in a cluster at most.
    pub fn most_points(&self) -> usize {
        format::MAX_CLUSTER_POINTS - usize::from(self.spare)
    }
    /// `alone`, by the word or by the variable.
    pub fn apart(&self) -> bool {
        self.alone || std::env::var_os("COOK_ALONE").is_some()
    }
}
impl Default for Options {
    fn default() -> Self {
        Self { source_error: 0.002, color_tolerance: 0.12, progress: false, rounded: false, open: vec![], light: None, near: None, places: false, far: false, crowded: false, lists: [0.75, 0.15], merged: [crate::cook::MERGED_TRIANGLES, crate::cook::LIGHT_COPIES], calm: vec![], cliffs: false, ring: false, pieces: None, sooner: vec![], piece: 3.0, bodies: vec![], single: false, posts: false, spare: false, far_grid: crate::mesh::FINEST, alone: false }
    }
}

/// A group as the cook sees it. Its number is its place in `Dag::groups`.
#[derive(Clone, Debug, PartialEq)]
pub struct GroupOut {
    pub clusters: Vec<Cluster>,
    /// What each point of each cluster becomes in the coarser form.
    pub targets: Vec<Vec<Vert>>,
    pub error: f32,
    pub own_error: f32,
    /// In the model's metres.
    pub sphere: [f64; 4],
    /// Set for groups of placements, which have no clusters here.
    pub batch: Option<usize>,
    /// Finer groups that shrank to nothing. They have no coarser form, so this is what
    /// leads to them.
    pub vanished: Vec<usize>,
}

impl GroupOut {
    pub fn triangles(&self) -> usize {
        self.clusters.iter().map(|c| c.tris.len()).sum()
    }
    pub fn pinned(&self) -> bool {
        // A hair more, since errors double with a little on top.
        self.error != NEVER && self.error > tier_error(LAST_TIER + 1) * 1.01
    }
}

impl Dag {
    /// Counts every error `times` as large as it is, a power of two, so each step is drawn from that much further off
    /// and stays in the middle of a band.
    pub fn later(&mut self, times: f32) {
        if times == 1.0 {
            return;
        }
        for g in self.groups.iter_mut().filter(|g| g.error != NEVER) {
            g.error *= times;
            g.own_error *= times;
            for c in &mut g.clusters {
                c.source_error *= times;
                c.own_error *= times;
            }
        }
    }
}

/// The tier whose band `(E(t), E(t + 1)]` holds an error.
pub fn tier_of(error: f32) -> u8 {
    (0..11).find(|&t| error <= tier_error(t + 1)).unwrap_or(11)
}

#[derive(Clone, PartialEq)]
pub struct Dag {
    pub grid: Grid,
    pub groups: Vec<GroupOut>,
    /// What is left at the top: the far record of a zone.
    pub top: Vec<Cluster>,
    /// The group the far record is the coarser form of, or the one that stays.
    pub top_group: Option<usize>,
    /// `Builder::scale`.
    pub scale: f32,
    /// The model's sphere by its points, once `tighten` ran.
    pub ball: Option<[f64; 4]>,
    /// How full a zone's last group is, for the report.
    pub note: String,
    /// Where the zone's own shape has gaps in the line at which the road ring begins, see `rim::Shore::holes`.
    pub holes: Vec<(&'static str, f64, f64)>,
    /// Where a zone's last shape is furthest from what it stands for.
    pub far_left: Option<FarLeft>,
}

/// The worst place of a zone's last shape.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct FarLeft {
    /// How many times what is allowed: over 1 is too much.
    pub times: f32,
    /// Metres in the zone.
    pub at: [f64; 3],
    /// The two sides of the line where the road ring begins part there. Otherwise a peak or some other place is left behind.
    pub line: bool,
}

impl Dag {
    /// The last shape takes over no nearer than where an error of so many metres shows, though it may be better than that.
    pub fn last_from(&mut self, error: f32) {
        let Some(top) = self.top_group else { return };
        let error = error.min(tier_error(LAST_TIER + 1));
        if self.groups[top].error < error {
            self.groups[top].error = error;
            self.top.iter_mut().for_each(|c| c.source_error = error);
        }
    }

    /// Puts the spheres of a model's groups inside the sphere around its points. A sphere around spheres is wider than what
    /// they hold, more so with every step, and the page takes the model's own for its size: a wall of 500 m that ends far away
    /// began to shrink at 288 m instead of 314. Spheres stay nested, and each still holds all its group has.
    /// The model's has `room` metres more.
    pub fn tighten(&mut self, room: f64) {
        let at = |v: &Vert| {
            let p = self.grid.decode(v.pos);
            [p.x, p.y, p.z, 0.0]
        };
        let own: Vec<Vec<[f64; 4]>> = self.groups.iter().map(|g| g.clusters.iter().flat_map(|c| &c.verts).chain(g.targets.iter().flatten()).map(at).collect()).collect();
        let points: Vec<_> = own.iter().flatten().copied().chain(self.top.iter().flat_map(|c| &c.verts).map(at)).collect();
        if points.is_empty() || self.groups.iter().any(|g| g.batch.is_some()) {
            return;
        }
        let mut ball = sphere_around(&points);
        // Each step up adds a hair, and there are a dozen of them.
        ball[3] = ball[3] * 1.0002 + 0.013;
        let mut new: Vec<Option<[f64; 4]>> = vec![None; self.groups.len()];
        for first in 0..self.groups.len() {
            let mut todo = vec![first];
            while let Some(&g) = todo.last() {
                let group = &self.groups[g];
                let mut below: Vec<usize> = group.clusters.iter().filter(|c| c.source != NONE).map(|c| c.source as usize).chain(group.vanished.iter().copied()).collect();
                below.sort_unstable();
                below.dedup();
                let open: Vec<usize> = below.iter().copied().filter(|&b| new[b].is_none()).collect();
                if new[g].is_none() && !open.is_empty() {
                    todo.extend(open);
                    continue;
                }
                todo.pop();
                let list: Vec<_> = below.iter().filter_map(|&b| new[b]).chain(own[g].iter().copied()).collect();
                new[g].get_or_insert_with(|| sphere_within(&list, ball));
            }
        }
        for g in &mut self.groups {
            for c in g.clusters.iter_mut().filter(|c| c.source != NONE) {
                c.source_sphere = new[c.source as usize].unwrap_or(ball);
            }
        }
        for c in self.top.iter_mut().filter(|c| c.source != NONE) {
            c.source_sphere = new[c.source as usize].unwrap_or(ball);
        }
        for (g, s) in self.groups.iter_mut().zip(new) {
            g.sphere = s.unwrap_or(ball);
        }
        ball[3] += room;
        self.ball = Some(ball);
    }

    /// `ball`, or a wider one if groups have come that reach out of it.
    pub fn around(&self) -> [f64; 4] {
        let inside = |s: &[f64; 4], b: &[f64; 4]| (0..3).map(|k| (s[k] - b[k]).powi(2)).sum::<f64>().sqrt() + s[3] <= b[3] + 1e-9;
        match self.ball {
            Some(b) if self.groups.iter().all(|g| inside(&g.sphere, &b)) => b,
            _ => sphere_around(&self.groups.iter().map(|g| g.sphere).collect::<Vec<_>>()),
        }
    }
}

/// A sphere around spheres that lie inside `ball`, and itself inside it: `ball` where no smaller one was found.
fn sphere_within(list: &[[f64; 4]], ball: [f64; 4]) -> [f64; 4] {
    let at = |s: &[f64; 4]| DVec3::new(s[0], s[1], s[2]);
    let (from, to) = (at(&sphere_around(list)), at(&ball));
    let tried = |t: f64| {
        let c = from.lerp(to, t);
        // So that rounding to f32 can't put a finer sphere outside.
        let r = list.iter().map(|s| at(s).distance(c) + s[3]).fold(0.0, f64::max) * 1.00001 + 1e-3;
        (c.distance(to) + r <= ball[3]).then_some([c.x, c.y, c.z, r])
    };
    if let Some(s) = tried(0.0) {
        return s;
    }
    // What fits stays so all the way to the middle, but for the hair.
    let (mut out, mut fits) = (0.0, 0.97);
    let Some(mut best) = tried(fits) else { return ball };
    for _ in 0..24 {
        let t = (out + fits) / 2.0;
        match tried(t) {
            Some(s) => (fits, best) = (t, s),
            None => out = t,
        }
    }
    best
}

/// Merged copies of placements that join the zone's shape at step `step`.
#[derive(Clone)]
pub struct Joining {
    /// Groups that may share it. The streamer also ties a batch to each model it places.
    pub most: usize,
    pub step: u8,
    pub clusters: Vec<Cluster>,
}

pub struct Builder<'a> {
    pub grid: Grid,
    pub surfaces: &'a Surfaces,
    pub options: &'a Options,
    /// Largest scale the shape is placed at. Error limits apply at that size; the errors
    /// that come out are for size 1.
    pub scale: f32,
    /// For a zone's own shape: lines that its outlines keep to, see `Goal`.
    pub squares: Squares,
    /// What of those outlines has to stay at which step.
    pub rim: Rim,
    /// The zone's ground, for its own shape. Models have none.
    pub ground: Option<&'a Ground>,
    /// A model that stands in a few batches at most: its last group has room for more finer ones.
    pub few: bool,
    /// The wood of a tree, see `scene::Set::hidden`.
    pub hidden: bool,
    /// A plant of a field. There are thousands of them, they hide one another, and each stands for several from further
    /// off, so none is looked after like a post or a rope: a flower's head that may not go becomes a flat scrap.
    pub plant: bool,
    /// One of a crowd of small plants, see `scene::mark_small`. From 62 m on it's treated like a field's.
    pub small: bool,
    /// See `scene::Set::hangs`.
    pub hangs: bool,
    /// A bush of loose cards, see `thin_cards`.
    pub cards: bool,
    /// For a zone's own shape, if it has lamps: see `light_jumps`.
    pub lamps: Option<&'a crate::records::Lamps>,
}

/// An author's colour above this is a light: one zone has one at 27. The small form packs the colours of a group
/// between its darkest and its brightest, in 255 steps of the root, so what is dark beside a light would be stored
/// too coarsely. Lights get groups of their own, as long as their shader runs.
pub const BRIGHT: f32 = 4.0;

/// The surfaces of a zone, each followed by its baked twin.
#[derive(Clone, Debug, Default)]
pub struct Surfaces {
    pub list: Vec<Surface>,
    pub baked: Vec<u32>,
    /// The twin that isn't loose leaves.
    solid: Vec<u32>,
    /// The one that stands for all that look alike from far away.
    alike: Vec<u32>,
    /// How each crown of loose leaves gets simpler.
    pub plans: Vec<Plan>,
    index: FxHashMap<Surface, u32>,
    puffs: Vec<bool>,
    /// By material: which look that keeps its picture far away it is. See `format::far`.
    keeps: Vec<Option<u8>>,
    /// By `Vert::near`: how much more of each colour a point shows from near than its baked colour says, in 127ths of
    /// the screen's range. A zone's own shader may fade into haze, and then the bake is one colour everywhere.
    pub more: Vec<[i8; 3]>,
    /// By `Vert::near`: whether its author made it brighter than `BRIGHT`.
    pub bright: Vec<bool>,
    /// By material: which of its shader's extra numbers name a kind (`kinds` in the zone).
    pub named: Vec<[bool; 4]>,
    /// By `Vert::near`: its extra numbers, as stored.
    pub extra: Vec<[u16; 4]>,
}
impl Surfaces {
    /// Whether something in a cluster is brighter than `BRIGHT`.
    fn is_bright(&self, c: &Cluster) -> bool {
        c.verts.iter().any(|v| self.bright.get(v.near as usize).is_some_and(|b| *b))
    }
    /// `puffs` by material, see `marks::puffs`.
    pub fn new(puffs: Vec<bool>, keeps: Vec<Option<u8>>) -> Self {
        Self { puffs, keeps, ..Self::default() }
    }
    /// What a point of this surface says of such looks once it wears the painted one.
    fn kept(&self, surface: u32) -> i32 {
        let look = self.keeps.get(self.list[surface as usize].material as usize).copied().flatten();
        format::far::join(std::array::from_fn(|k| if look == Some(k as u8) { format::far::WHOLE } else { 0 }))
    }
    pub fn is_puff(&self, surface: u32) -> bool {
        self.puffs.get(self.list[surface as usize].material as usize).is_some_and(|p| *p)
    }
    pub fn add(&mut self, s: Surface) -> u32 {
        if let Some(&i) = self.index.get(&s) {
            return i;
        }
        let i = self.list.len() as u32;
        self.list.push(s);
        self.baked.push(i);
        self.solid.push(i);
        self.alike.push(i);
        self.index.insert(s, i);
        self.baked[i as usize] = self.add(s.baked());
        let flags = s.flags & !format::types::cluster_flags::LOOSE;
        self.solid[i as usize] = self.add(Surface { flags, ..s });
        let baked = s.baked();
        let flags = baked.flags & !format::types::cluster_flags::FLAT;
        let flags = flags | format::types::cluster_flags::DOUBLE_SIDED;
        self.alike[i as usize] = self.add(Surface { flags, ..baked });
        i
    }
    /// `more` of these points, or nothing if none has any.
    fn more_of(&self, points: &[Vert]) -> Vec<[i8; 3]> {
        let of = |v: &Vert| self.more.get(v.near as usize).copied().unwrap_or_default();
        if points.iter().all(|v| of(v) == [0; 3]) { vec![] } else { points.iter().map(of).collect() }
    }
    /// What kinds this point's own numbers name, or 0 if none does: a shader may choose its picture by such a number, and
    /// between two of them lie all the others.
    fn kind_of(&self, v: &Vert) -> u64 {
        let named = self.named.get(self.list[v.surface as usize].material as usize).copied().unwrap_or_default();
        let extra = self.extra.get(v.near as usize).copied().unwrap_or_default();
        (0..4).fold(0, |all, k| all << 16 | if named[k] { extra[k] as u64 } else { 0 })
    }
    /// `kind_of` these points, or nothing if none has any.
    fn kinds_of(&self, points: &[Vert]) -> Vec<u64> {
        if points.iter().all(|v| self.kind_of(v) == 0) { vec![] } else { points.iter().map(|v| self.kind_of(v)).collect() }
    }
    /// The baked twin of a surface, or one that stands for several: 1 for all that look
    /// alike, 2 for a whole space, 3 for everything.
    fn joined(&self, surface: u32, join: u8) -> u32 {
        let alike = self.alike[surface as usize];
        let s = self.list[alike as usize];
        // Finished light isn't lit again, and another finish shines otherwise: neither can stand for the rest.
        let unlit = |s: &Surface| s.flags & (format::types::cluster_flags::UNLIT | format::far::FINISH);
        let same = |o: &Surface| {
            o.material == format::BAKED
                && (join > 2 || o.space == s.space && unlit(o) == unlit(&s))
        };
        match join {
            0 => self.baked[surface as usize],
            1 => alike,
            _ => self.list.iter().position(same).map_or(alike, |i| i as u32),
        }
    }
}

#[derive(Clone, Copy)]
struct Step<'a> {
    tier: u8,
    /// Triangles that may be left of all those in this step, and how many there are. 0 for
    /// no such limit.
    aim: usize,
    of: usize,
    /// Largest error allowed after this step, metres.
    error: f32,
    /// Smallest error a group of this step gets, metres.
    least: f32,
    baked: bool,
    /// Points and triangles to reach whatever the error.
    target: Option<(usize, usize)>,
    /// See `Surfaces::joined`.
    join: u8,
    /// Halve every group whatever the error, to have fewer of them.
    halve: bool,
    /// Lines to keep to instead of the builder's.
    squares: Option<Squares>,
    /// See `Goal::whole`.
    whole: bool,
    /// Points of loose pieces that may not go, sorted: see `simplify`.
    keeps: &'a [u64],
    /// The same of those that get a plain body where too little of them is left, and how much that shows: see `bodies`.
    bodies: (&'a [u64], f64),
}

/// A piece that hangs together with nothing else: its longest side and its middle in metres, and its points.
struct Loose {
    long: f64,
    middle: DVec3,
    keys: Vec<u64>,
}

/// What is still open between steps.
#[derive(Clone, Default)]
struct Open {
    /// Groups that vanished and hang from nothing yet.
    orphans: Vec<usize>,
    spread: Spread,
}

struct Result_ {
    targets: Vec<Vec<Vert>>,
    coarse: Vec<Cluster>,
    error: f32,
    /// Error of the coarser shape itself.
    own_error: f32,
}

impl Builder<'_> {
    /// Whether light would jump where these clusters give way to their coarser form. The renderer adds up eight lamps on
    /// a cluster, those that come first in the file, so where more reach it the two forms can count different ones. Such a
    /// group waits for a larger step, and falls in with others there.
    fn light_jumps(&self, members: &[&Cluster], targets: &[Vec<Vert>], coarse: &[Cluster]) -> bool {
        use format::zone::light::{SHOWN, falling, finish, lamps_shown};
        let Some(all) = self.lamps else { return false };
        let _span = crate::clock::span("lamps");
        // The renderer gives no lamps to what lights itself.
        let unlit = |v: &Vert| self.surfaces.list[v.surface as usize].flags & format::types::cluster_flags::UNLIT != 0;
        if targets.iter().flatten().all(unlit) {
            return false;
        }
        let ball = |points: &mut dyn Iterator<Item = &Vert>| {
            let list: Vec<[f64; 4]> = points.map(|v| self.grid.decode(v.pos)).map(|p| [p.x, p.y, p.z, 0.0]).collect();
            sphere_around(&list).map(|v| v as f32)
        };
        let shown = |ball: [f32; 4]| -> Vec<usize> { lamps_shown(&all.lights, ball).map(|l| l.0).collect() };
        let fine: Vec<Vec<usize>> = members.iter().zip(targets).map(|(c, t)| shown(ball(&mut c.verts.iter().chain(t)))).collect();
        let next: Vec<Vec<usize>> = coarse.iter().map(|c| shown(ball(&mut c.verts.iter()))).collect();
        // With fewer lamps than it can show, a cluster has all that reach any of its points.
        if fine.iter().chain(&next).all(|l| l.len() < SHOWN) {
            return false;
        }
        // Its sun and sky are the same on both sides.
        let dark: format::Space = bytemuck::Zeroable::zeroed();
        let lit = |v: &Vert, lamps: &[usize]| {
            let space = self.surfaces.list[v.surface as usize].space as usize;
            let at = self.grid.decode(v.pos).as_vec3().to_array();
            let falls = falling(&dark, lamps.iter().map(|&l| &all.lights[l]), &all.live, at, v.normal, v.light);
            // Some daylight, since a jump shows less in it.
            finish(v.color, falls.map(|f| f + 0.1), 0.0, all.exposure.get(space).copied().unwrap_or(1.0))
        };
        let mut there: FxHashMap<Vert, Vec<usize>> = FxHashMap::default();
        for (i, c) in coarse.iter().enumerate() {
            for v in &c.verts {
                there.entry(*v).or_default().push(i);
            }
        }
        // More than 8 of 255 steps of the screen, in the 63 that finished light has.
        const JUMP: u8 = 2;
        targets.iter().zip(&fine).any(|(t, mine)| {
            t.iter().any(|v| {
                if unlit(v) {
                    return false;
                }
                let Some(l) = there.get(v) else { return false };
                let was = lit(v, mine);
                // A corner of several clusters: one of them goes on from here.
                l.iter().all(|&i| lit(v, &next[i]).iter().zip(was).any(|(a, b)| a.abs_diff(b) > JUMP))
            })
        })
    }
    /// The finest level: the source with what can't be seen taken out.
    pub fn finest(&self, mesh: &Mesh) -> Vec<Cluster> {
        let clusters = clusterize(mesh, self.wide(0.0), self.options.most_points());
        if self.options.source_error <= 0.0 {
            return clusters;
        }
        let step = Step {
            tier: 0,
            error: self.options.source_error / self.scale,
            least: 0.0,
            baked: false,
            target: None,
            aim: 0,
            of: 0,
            join: 0,
            halve: false,
            squares: None,
            whole: false,
            keeps: &[],
            bodies: (&[], 0.0),
        };
        let mut pending = clusters;
        for _ in 0..2 {
            let before: usize = pending.iter().map(|c| c.tris.len()).sum();
            let (done, mut rest) = self.simplify_all(pending, &step, &Spread::default());
            for (_, _, r) in done {
                rest.extend(r.coarse);
            }
            pending = rest;
            for c in &mut pending {
                (c.source, c.source_error, c.source_sphere) = (NONE, 0.0, [0.0; 4]);
            }
            let after: usize = pending.iter().map(|c| c.tris.len()).sum();
            if after * 10 > before * 9 {
                break;
            }
        }
        pending
    }

    /// All levels above `pending`, up to and with `last_step`. Without `far_record` what
    /// is left becomes groups that nothing replaces.
    pub fn build(
        &self,
        pending: Vec<Cluster>,
        mut joining: Vec<Joining>,
        mut groups: Vec<GroupOut>,
        last_step: u8,
        far_record: bool,
    ) -> Result<Dag, String> {
        // Nobody sees a puff from where the far record stands for the zone.
        let mut source = if far_record { pending.clone() } else { vec![] };
        source.retain(|c| !self.surfaces.is_puff(c.surface));
        let mut pending = pending;
        let mut step = 0;
        let mut open = Open::default();
        // The last group takes all that is left, so there must be little enough of it. A
        // model's is tied to every batch that places it, too.
        let most = match (far_record, self.few) {
            (true, _) => MAX_KIDS,
            (_, true) => FEW_SOURCES,
            _ => MODEL_SOURCES,
        };
        let room = |pending: &[Cluster], open: &Open| {
            let mut from: Vec<u32> = pending.iter().map(|c| c.source).collect();
            from.sort_unstable();
            from.dedup();
            (from.len() + open.orphans.len(), pending.iter().map(Cluster::room).sum::<usize>())
        };
        let fits = |pending: &[Cluster], open: &Open| {
            let (from, bytes) = room(pending, open);
            from <= most && bytes <= GROUP_BYTES
        };
        let whole = last_step == NO_STEP && joining.is_empty() && fits(&pending, &open);
        let last_step = if last_step == NO_STEP { 1 } else { last_step };
        loop {
            if whole {
                break;
            }
            for j in joining.iter_mut().filter(|j| j.step <= step) {
                // No shader opens the puffs of copies that merge once all is painted.
                if step >= BAKED_STEP {
                    j.clusters.retain(|c| !self.surfaces.is_puff(c.surface));
                }
                if far_record {
                    source.extend(j.clusters.iter().cloned());
                }
                open.spread.open(&j.clusters, j.most);
                pending.append(&mut j.clusters);
            }
            // A model that is still too large goes on in proper steps: a crown of wide leaves
            // may not have had any yet.
            if step > last_step && (far_record || step >= LAST_TIER || fits(&pending, &open)) {
                break;
            }
            if step > last_step && std::env::var_os("COOK_TRACE").is_some() {
                eprintln!("a model of {} triangles goes on to step {step}", count(&pending));
            }
            let kept = (pending.len() <= 64 || step >= REACH_STEP).then(|| pending.clone());
            let (had, had_orphans) = (groups.len(), open.orphans.clone());
            let of = about(count(&pending));
            let this = Step {
                tier: step,
                error: tier_error(step + 1) / self.scale,
                least: tier_error(step) * 1.0001 / self.scale,
                baked: step >= BAKED_STEP,
                target: None,
                aim: if far_record { most_triangles(tier_error(step + 1)) } else { 0 },
                of,
                join: (step >= JOIN_STEP) as u8,
                halve: false,
                squares: None,
                whole: false,
                keeps: &[],
                bodies: (&[], 0.0),
            };
            let bodies = &self.options.bodies;
            if (self.options.pieces.is_some() || !bodies.is_empty()) && far_record && step + 1 == LAST_TIER {
                // Those that get a body come first, and nobody is named twice.
                let at = |p: &[f32; 4]| glam::Vec3::new(p[0], p[1], p[2]);
                let twice = |p: &&[f32; 4]| bodies.iter().any(|b| at(b).distance(at(p)) <= b[3].min(p[3]) / 4.0);
                let asked: Vec<[f32; 4]> = bodies.iter().chain(self.options.pieces.iter().flatten().filter(|p| !twice(p))).copied().collect();
                pending = self.with_pieces(pending, &mut groups, &this, &mut open, &asked, &|p, o| {
                    let (from, bytes) = room(p, o);
                    (from as f64 / most as f64).max(bytes as f64 / GROUP_BYTES as f64)
                })?;
            } else if !self.options.sooner.is_empty() && far_record && step + 1 >= SOONER && step + 1 < LAST_TIER {
                pending = self.with_sooner(pending, &mut groups, &this, &mut open);
            } else {
                pending = self.step(pending, &mut groups, &this, &mut open);
            }
            let more = joining.iter().any(|j| !j.clusters.is_empty());
            if let Some(kept) = kept
                && pending.is_empty()
                && !kept.is_empty()
                && !more
            {
                // Something must be left to stand for it.
                groups.truncate(had);
                (pending, open.orphans) = (kept, had_orphans);
                break;
            }
            step += 1;
        }
        let ((from, bytes), left, mut added) = (room(&pending, &open), count(&pending), 0);
        for _ in 0..8 {
            if fits(&pending, &open) {
                break;
            }
            added += 1;
            // Straight to what one group can hold, since each time doubles the error.
            let left = most_triangles(tier_error(LAST_TIER));
            let of = about(count(&pending));
            pending = self.step(pending, &mut groups, &Step {
                tier: LAST_TIER,
                error: f32::INFINITY,
                least: if far_record { 0.0 } else { tier_error(step) / self.scale },
                baked: step > BAKED_STEP,
                target: None,
                aim: left,
                of,
                join: 0,
                halve: true,
                squares: None,
                whole: false,
                keeps: &[],
                bodies: (&[], 0.0),
            }, &mut open);
        }
        let Open { orphans, .. } = open;
        let top_group = (!pending.is_empty()).then_some(groups.len());
        let mut far_left = None;
        if far_record {
            (pending, far_left) = self.finish(pending, &mut groups, orphans, &source)?;
        } else if !pending.is_empty() {
            let least = pending.iter().map(|c| c.source_error).fold(0.0, f32::max);
            let own_error = pending.iter().map(|c| c.own_error).fold(0.0, f32::max);
            debug_assert!(least < NEVER);
            let targets = pending.iter().map(|c| c.verts.clone()).collect();
            let own = self.sphere(&pending.iter().collect::<Vec<_>>());
            let sphere = around(own, &orphans, &groups);
            groups.push(GroupOut {
                sphere,
                clusters: std::mem::take(&mut pending),
                targets,
                error: NEVER,
                own_error,
                batch: None,
                vanished: orphans,
            });
        }
        let holes = self.squares[1].filter(|_| far_record).map_or(vec![], |s| {
            let tris = source.iter().flat_map(|c| c.tris.iter().map(|t| t.map(|v| c.verts[v as usize].pos)));
            crate::rim::Shore::of(tris, s, self.grid.step()).holes()
        });
        let mut note = String::new();
        if let Some(top) = top_group.filter(|_| far_record) {
            let full = (bytes as f32 / GROUP_BYTES as f32).max(from as f32 / most as f32);
            let km = groups[top].error * format::lod::K_OVER_LIMIT / 1000.0;
            let sign = if added > 0 || full >= 0.9 { "WARNING: " } else { "" };
            let then = match added {
                0 if full >= 0.9 => ". A little more and a coarser step is added, which makes a full grid of such zones much heavier".into(),
                0 => String::new(),
                n => format!(". TOO MUCH: {n} coarser step(s) were added, so the far shape takes over only at {km:.0} km, and a full grid of such zones is much heavier"),
            };
            note = format!("{sign}the zone's last group is {:.0}% full after the last regular step: {left} triangles in {bytes} bytes of {GROUP_BYTES}, from {from} groups of {most}{then}", full * 100.0);
        }
        Ok(Dag { grid: self.grid, groups, top: pending, top_group, scale: self.scale, ball: None, note, holes, far_left })
    }

    /// A zone's last ordinary step with as many of its loose pieces as its last group has room for: first those that are asked
    /// for, then the longest. The step strays up to twelve errors, so alone it loses islands of fifty metres. But each that
    /// stays takes room, and without room a coarser step would come. That one goes by its number of triangles alone, and has
    /// put islands of the open air onto others 240 m away. `full` says how full the last group is, 1 when nothing more fits.
    fn with_pieces(
        &self,
        all: Vec<Cluster>,
        groups: &mut Vec<GroupOut>,
        step: &Step,
        open: &mut Open,
        asked: &[[f32; 4]],
        full: &dyn Fn(&[Cluster], &Open) -> f64,
    ) -> Result<Vec<Cluster>, String> {
        let error = f64::from(step.error * self.scale);
        let (pieces, first) = self.loose_pieces(&all, asked, error);
        let had = groups.len();
        let mut tries = 0;
        let sorted = |n: usize| {
            let mut keys: Vec<u64> = pieces[..n].iter().flat_map(|p| p.keys.iter().copied()).collect();
            keys.sort_unstable();
            keys.dedup();
            keys
        };
        // They come first in what is asked for, so if all of them are found they come first here as well.
        let own = self.options.bodies.len();
        if own > 0 {
            let found = self.loose_pieces(&all, &asked[..own], error).1;
            if found < own {
                return Err(format!("{} of {own} pieces that shall keep a body aren't there in the step before the last ordinary one, so nobody can say what is left of them", own - found));
            }
        }
        let bodies = sorted(own);
        let mut with = |n: usize, good: f64| {
            tries += 1;
            let keeps = sorted(n);
            let (mut made, mut left) = (groups[..had].to_vec(), open.clone());
            let coarse = self.step(all.clone(), &mut made, &Step { keeps: &keeps, bodies: (&bodies, good), ..*step }, &mut left);
            let is = full(&coarse, &left);
            (n, is, coarse, made, left)
        };
        // All that are asked for, or as many of them as there is room for.
        let mut good = crate::bodies::GOOD;
        let (mut best, mut most) = (with(first, good), pieces.len());
        if best.1 > 1.0 && !bodies.is_empty() {
            good = crate::bodies::LEAST;
            best = with(first, good);
        }
        let mut limit = FILL as f64 / 100.0;
        if best.1 > 1.0 {
            (limit, most) = (1.0, first);
            best = with(own, good);
            if own > 0 && best.1 > 1.0 {
                return Err(format!("{own} pieces with a body each don't fit into the zone's last group: it would be {:.1}% full. Name fewer", best.1 * 100.0));
            }
        }
        while most > best.0 {
            let next = with((best.0 + most).div_ceil(2), good);
            if next.1 <= limit { best = next } else { most = next.0 - 1 }
        }
        let (n, is, coarse, made, left) = best;
        let there = |p: &&Loose| {
            let reach = p.long / 2.0 + error;
            coarse.iter().any(|c| c.tris.iter().any(|t| t.iter().all(|&v| (self.grid.decode(c.verts[v as usize].pos) - p.middle).abs().max_element() <= reach)))
        };
        if self.options.progress || std::env::var_os("COOK_TRACE").is_some() {
            let sign = if n < first || first < asked.len() { "WARNING: " } else { "" };
            let least = pieces[first.min(n)..n].last().map_or(String::new(), |p| format!(", the shortest of them {:.0} m", p.long));
            eprintln!(
                "cook: {sign}loose pieces in the last ordinary step: {} of {} asked for were found and {} stay. {} others stay too{least}. {} of {:.0} m and more go as they come. {} of the {n} that stay have triangles there. {} triangles, its group is {:.0}% full, {tries} tries",
                first, asked.len(), n.min(first), n - n.min(first), pieces.len() - n, error, pieces[..n].iter().filter(there).count(), count(&coarse), is * 100.0
            );
        }
        if own > 0 {
            self.judge(&pieces[..own], &all, &coarse, good)?;
        }
        (*groups, *open) = (made, left);
        Ok(coarse)
    }

    /// Whether enough is left of each named piece, by its own triangles alone: a crown that stands where a rock was is no rock.
    fn judge(&self, pieces: &[Loose], all: &[Cluster], coarse: &[Cluster], good: f64) -> Result<(), String> {
        use crate::bodies::{LEAST, bounds, left, outline};
        let tris = |list: &[Cluster]| -> Vec<([u64; 3], [DVec3; 3])> {
            let of = |c: &Cluster, t: &[u8; 3]| t.map(|v| c.verts[v as usize].pos);
            let list = list.iter().filter(|c| !c.crown).flat_map(|c| c.tris.iter().map(move |t| of(c, t)));
            list.map(|t| (t.map(crate::mesh::pos_key), t.map(|p| self.grid.decode(p)))).collect()
        };
        let (was, is) = (tris(all), tris(coarse));
        let mut gone = Vec::new();
        let (mut least, mut triangles) = (1.0f64, 0);
        for p in pieces {
            let own: FxHashSet<u64> = p.keys.iter().copied().collect();
            let of = |l: &[([u64; 3], [DVec3; 3])]| -> Vec<[DVec3; 3]> { l.iter().filter(|t| t.0.iter().all(|k| own.contains(k))).map(|t| t.1).collect() };
            let (was, is) = (of(&was), of(&is));
            if was.is_empty() {
                continue;
            }
            let share = left(&outline(&was, bounds(&was)), &outline(&is, bounds(&was))).0;
            (least, triangles) = (least.min(share), triangles + is.len());
            if std::env::var_os("COOK_TRACE").is_some() || share < LEAST {
                eprintln!("cook: the loose piece of {:.0} m at {:.0} {:.0} {:.0} shows {:.0}% of its outline from its worst side, with {} triangles of {}", p.long, p.middle.x, p.middle.y, p.middle.z, share * 100.0, is.len(), was.len());
            }
            if share < LEAST {
                gone.push(format!("{:.0} {:.0} {:.0}", p.middle.x, p.middle.y, p.middle.z));
            }
        }
        if self.options.progress {
            eprintln!("cook: {} pieces were judged by their outline: {} show less than {:.0}%, the least {:.0}%; bodies were made for {:.0}%; {triangles} triangles", pieces.len(), gone.len(), LEAST * 100.0, least * 100.0, good * 100.0);
        }
        if gone.is_empty() { Ok(()) } else { Err(format!("{} pieces show less than {:.0}% of their outline in the last ordinary step, at {}", gone.len(), LEAST * 100.0, gone.join(", "))) }
    }

    /// Gives each loose piece of which too little is left a plain body of a few of its own points.
    fn embody(&self, mesh: &Mesh, locked: &[u64], (named, good): (&[u64], f64), s: &mut crate::simplify::Simplified) {
        use crate::bodies::{LEAST, bounds, left, outline, stand_in};
        let keys: Vec<[u64; 3]> = mesh.tris.iter().map(|t| t.map(|v| pos_key(mesh.verts[v as usize].pos))).collect();
        let mut news = false;
        for piece in crate::mesh::hanging(&keys) {
            if !piece.iter().all(|&t| keys[t].iter().all(|k| named.binary_search(k).is_ok())) {
                continue;
            }
            // Its places, and which of them each point of the mesh is at.
            let mut ids: FxHashMap<u64, u32> = FxHashMap::default();
            let (mut points, mut fixed, mut at) = (Vec::new(), Vec::new(), Vec::<Vec<u32>>::new());
            let mut verts: Vec<u32> = piece.iter().flat_map(|&t| mesh.tris[t]).collect();
            verts.sort_unstable();
            verts.dedup();
            for &v in &verts {
                let key = pos_key(mesh.verts[v as usize].pos);
                let id = *ids.entry(key).or_insert_with(|| {
                    points.push(grid_vec(mesh.verts[v as usize].pos));
                    fixed.push(locked.binary_search(&key).is_ok());
                    at.push(Vec::new());
                    points.len() as u32 - 1
                });
                at[id as usize].push(v);
            }
            let tris: Vec<[u32; 3]> = piece.iter().map(|&t| keys[t].map(|k| ids[&k])).collect();
            let was: Vec<[DVec3; 3]> = tris.iter().map(|t| t.map(|p| points[p as usize])).collect();
            let own = |t: &[u32; 3]| t.iter().all(|v| verts.binary_search(v).is_ok());
            let is: Vec<[DVec3; 3]> = s.tris.iter().filter(|t| own(t)).map(|t| t.map(|v| grid_vec(s.pos[v as usize]))).collect();
            if left(&outline(&was, bounds(&was)), &outline(&is, bounds(&was))).0 >= LEAST {
                continue;
            }
            let Some(to) = stand_in(&points, &tris, &fixed, good) else { continue };
            // Onto a point that looks alike, where there is one.
            for (from, &end) in at.iter().zip(&to) {
                for &v in from {
                    let alike = |b: &&u32| mesh.verts[**b as usize].surface == mesh.verts[v as usize].surface;
                    let there = &at[end as usize];
                    s.to[v as usize] = if there.contains(&v) { v } else { *there.iter().find(alike).unwrap_or(&there[0]) };
                    s.pos[v as usize] = mesh.verts[v as usize].pos;
                }
            }
            let far = points.iter().zip(&to).map(|(p, &q)| p.distance(points[q as usize])).fold(0.0, f64::max);
            s.error = s.error.max(far);
            news = true;
        }
        if news {
            // What had slid onto such a piece before goes on to where that place went.
            for v in 0..s.to.len() {
                s.to[v] = s.to[s.to[v] as usize];
            }
            // All triangles anew, each where its corners end. Some corner of a piece may have slid onto another piece before, and several
            // triangles may end in the same three places: whoever slides has to find itself in the coarser form, once for each.
            let ends = mesh.tris.iter().map(|t| t.map(|v| s.to[v as usize]));
            s.tris = ends
                .filter(|t| {
                    let [a, b, c] = t.map(|v| s.pos[v as usize]);
                    a != b && b != c && c != a
                })
                .collect();
        }
    }

    /// A far step before the last ordinary one, with the loose pieces that `Options::sooner` names.
    fn with_sooner(&self, all: Vec<Cluster>, groups: &mut Vec<GroupOut>, step: &Step, open: &mut Open) -> Vec<Cluster> {
        let last_too = |a: &&[f32; 4]| step.tier + 2 < LAST_TIER || self.options.pieces.as_ref().is_some_and(|p| p.contains(a));
        let asked: Vec<[f32; 4]> = self.options.sooner.iter().filter(last_too).copied().collect();
        let error = f64::from(step.error * self.scale);
        let (pieces, first) = self.loose_pieces(&all, &asked, error);
        let mut keeps: Vec<u64> = pieces[..first].iter().flat_map(|p| p.keys.iter().copied()).collect();
        keeps.sort_unstable();
        keeps.dedup();
        let coarse = self.step(all, groups, &Step { keeps: &keeps, ..*step }, open);
        if self.options.progress || std::env::var_os("COOK_TRACE").is_some() {
            let sign = if first < asked.len() { "WARNING: " } else { "" };
            eprintln!("cook: {sign}loose pieces in the step with an error of {error} m: {first} of {} asked for were found and stay. {} triangles in all", asked.len(), count(&coarse));
        }
        coarse
    }

    /// The loose pieces of a zone that may stay, and how many of them were asked for: those come first, in their order.
    fn loose_pieces(&self, list: &[Cluster], asked: &[[f32; 4]], error: f64) -> (Vec<Loose>, usize) {
        let tris: Vec<[[u32; 3]; 3]> = list.iter().flat_map(|c| c.tris.iter().map(|t| t.map(|v| c.verts[v as usize].pos))).collect();
        let keys: Vec<[u64; 3]> = tris.iter().map(|t| t.map(crate::mesh::pos_key)).collect();
        let mut all: Vec<Loose> = crate::mesh::hanging(&keys)
            .into_iter()
            .map(|p| {
                let points = p.iter().flat_map(|&t| tris[t]).map(|p| self.grid.decode(p));
                let (lo, hi) = points.fold((DVec3::INFINITY, DVec3::NEG_INFINITY), |(a, b), p| (a.min(p), b.max(p)));
                Loose { long: (hi - lo).max_element(), middle: (lo + hi) / 2.0, keys: p.iter().flat_map(|&t| keys[t]).collect() }
            })
            .collect();
        let mut out = Vec::new();
        for &[x, y, z, long] in asked {
            // The step before may have made it shorter, and moved its middle.
            let (at, long) = (DVec3::new(x.into(), y.into(), z.into()), f64::from(long));
            let near = all
                .iter()
                .enumerate()
                .filter(|(_, p)| p.middle.distance(at) <= long / 4.0 + error / 2.0 && p.long >= long / 2.0 && p.long <= long * 2.0)
                .min_by(|a, b| a.1.middle.distance(at).total_cmp(&b.1.middle.distance(at)))
                .map(|p| p.0);
            match near {
                Some(i) => out.push(all.swap_remove(i)),
None => {
                    let mut near: Vec<&Loose> = all.iter().filter(|p| p.long >= long / 4.0).collect();
                    near.sort_by(|a, b| a.middle.distance(at).total_cmp(&b.middle.distance(at)));
                    let near: Vec<String> = near.iter().take(2).map(|p| format!("{:.2} {:.2} {:.2} {:.2}", p.middle.x, p.middle.y, p.middle.z, p.long)).collect();
                    eprintln!("cook: no loose piece of about {long:.0} m has its middle at {x} {y} {z} in the step before the one with an error of {error} m. Next to it: {}", near.join(", and "));
                }
            }
        }
        let first = out.len();
        all.retain(|p| p.long >= error && p.long <= LONGEST * error);
        all.sort_by(|a, b| b.long.total_cmp(&a.long).then(a.keys[0].cmp(&b.keys[0])));
        out.extend(all);
        (out, first)
    }

    /// Makes the last form of a model simpler still: down to about so many triangles, if that
    /// can be done within an error of `limit`, or `STRETCH` times that as in the far steps of a
    /// zone. `own_error` says how much it is.
    pub fn trim(&self, dag: &mut Dag, triangles: usize, limit: f32) -> bool {
        let Some(top) = dag.top_group else { return false };
        let (crown, solid): (Vec<Cluster>, Vec<Cluster>) =
            std::mem::take(&mut dag.groups[top].clusters).into_iter().partition(|c| c.crown);
        let parts = [solid, crown];
        let all = count(&parts[0]) + count(&parts[1]);
        let step = Step {
            tier: LAST_TIER,
            error: f32::INFINITY,
            least: tier_error(0) / self.scale,
            baked: true,
            target: None,
            aim: 0,
            of: 0,
            join: 1,
            halve: false,
            squares: None,
            whole: false,
            keeps: &[],
            bodies: (&[], 0.0),
        };
        // Leaves and the rest get simpler apart, and stay together where they touch.
        let joined: Vec<Cluster> = parts.iter().flatten().cloned().collect();
        let n = parts[0].len() as u32;
        let locked = shared_places(&joined, &[(0..n).collect(), (n..joined.len() as u32).collect()]);
        let below = joined.iter().map(|c| c.source_error).fold(0.0, f32::max);
        let done: Vec<Option<Result_>> = parts
            .iter()
            .map(|part| {
                let most = (triangles * count(part) / all.max(1)).max(4);
                if count(part) <= most {
                    return None;
                }
                let list: Vec<&Cluster> = part.iter().collect();
                let step = Step { target: Some((most, most)), ..step };
                self.simplify_group(&list, &locked, &step).filter(|d| {
                    count(&d.coarse) > 0
                        && d.own_error <= limit * STRETCH as f32
                })
            })
            .collect();
        let left = |(part, d): (&Vec<Cluster>, &Option<Result_>)| count(d.as_ref().map_or(part, |d| &d.coarse));
        let left: usize = parts.iter().zip(&done).map(left).sum();
        let id = top as u32;
        let g = &mut dag.groups[top];
        let sphere = g.sphere;
        if left * 4 >= all * 3 {
            // As it was, in the order the targets have.
            g.clusters = joined;
            g.targets = g.clusters.iter().map(|c| c.verts.clone()).collect();
            return false;
        }
        let gone = g.vanished.clone();
        g.targets = Vec::new();
        let mut error = 0f32;
        let mut own_error = 0f32;
        let mut clusters = Vec::new();
        for (part, d) in parts.iter().zip(done) {
            match d {
                Some(d) => {
                    g.targets.extend(d.targets);
                    clusters.extend(d.coarse);
                    error = error.max(d.error);
                    own_error = own_error.max(d.own_error);
                }
                None => {
                    g.targets.extend(part.iter().map(|c| c.verts.clone()));
                    clusters.extend(part.iter().cloned());
                    own_error = part.iter().map(|c| c.own_error).fold(own_error, f32::max);
                }
            }
        }
        g.clusters = joined;
        let below = gone.iter().map(|&v| dag.groups[v].error).fold(below, f32::max);
        let error = error.min(limit).max(2.0002 * below);
        dag.groups[top].error = error;
        for c in &mut clusters {
            (c.source, c.source_error, c.source_sphere, c.own_error) = (id, error, sphere, own_error);
        }
        dag.top_group = Some(dag.groups.len());
        dag.groups.push(GroupOut {
            sphere,
            targets: clusters.iter().map(|c| c.verts.clone()).collect(),
            clusters,
            error: NEVER,
            own_error,
            batch: None,
            vanished: vec![],
        });
        true
    }

    /// Why the far record can't be made: what the border of the cell holds.
    fn too_full(&self, all: &[&Cluster]) -> String {
        let counts = |square: Option<[[u32; 2]; 2]>| {
            let mut on: [Vec<u64>; 4] = Default::default();
            for v in all.iter().flat_map(|c| &c.verts) {
                if let Some([x, z]) = square {
                    let within = x[0] <= v.pos[0] && v.pos[0] <= x[1] && z[0] <= v.pos[2] && v.pos[2] <= z[1];
                    let sides = [v.pos[0] == x[0], v.pos[0] == x[1], v.pos[2] == z[0], v.pos[2] == z[1]];
                    on.iter_mut().zip(sides).filter(|s| within && s.1).for_each(|s| s.0.push(v.key()));
                }
            }
            let [west, east, north, south] = on.map(|mut l| {
                l.sort_unstable();
                l.dedup();
                l.len()
            });
            format!("{west} west, {east} east, {north} north, {south} south")
        };
        let lies = self.keep_last(all).map_or(String::new(), |to| format!(". That step lies in {to}"));
        format!(
            "the zone's far record can't be brought down to {FAR_POINTS} points and {FAR_TRIANGLES} \
             triangles. Its last step has {} triangles, points on the border of its cell: {}, \
             and on the line at {} m where the ring begins: {}{lies}",
            all.iter().map(|c| c.tris.len()).sum::<usize>(),
            counts(self.squares[0]),
            crate::cook::HALF_LAND,
            counts(self.squares[1])
        )
    }

    /// What can't be brought down, beside the finished shapes, to look into: in metres, as any 3D program reads it.
    fn keep_last(&self, all: &[&Cluster]) -> Option<String> {
        use std::fmt::Write;
        let to = std::path::Path::new(&std::env::var_os("COOK_STORE")?).join("refused-last.obj");
        let (mut text, mut first) = (String::new(), 1);
        for c in all {
            for v in &c.verts {
                let p = self.grid.decode(v.pos);
                writeln!(text, "v {} {} {}", p.x, p.y, p.z).ok()?;
            }
            for t in &c.tris {
                let [a, b, c] = t.map(|v| v as usize + first);
                writeln!(text, "f {a} {b} {c}").ok()?;
            }
            first += c.verts.len();
        }
        std::fs::write(&to, text).ok()?;
        Some(to.display().to_string())
    }

    /// Brings everything down to one far record. All of it moves together, so nothing
    /// has to be locked.
    fn finish(
        &self,
        pending: Vec<Cluster>,
        groups: &mut Vec<GroupOut>,
        orphans: Vec<usize>,
        source: &[Cluster],
    ) -> Result<(Vec<Cluster>, Option<FarLeft>), String> {
        if pending.is_empty() {
            return Ok((pending, None));
        }
        let _span = crate::clock::span("far record");
        let last = tier_error(LAST_TIER + 1);
        let step = Step {
            tier: LAST_TIER,
            error: last,
            least: 0.0,
            baked: true,
            target: Some((FAR_POINTS, FAR_TRIANGLES)),
            aim: 0,
            of: 0,
            join: 0,
            halve: false,
            squares: None,
            whole: false,
            keeps: &[],
            bodies: (&[], 0.0),
        };
        let all: Vec<&Cluster> = pending.iter().collect();
        let size = |r: &Result_| {
            let mut v: Vec<_> = r
                .coarse
                .iter()
                .flat_map(|c| &c.verts)
                .map(|v| Vert { surface: 0, ..*v })
                .collect();
            v.sort_unstable();
            v.dedup();
            (v.len(), r.coarse.iter().map(|c| c.tris.len()).sum::<usize>())
        };
        let fits = |r: &Result_| size(r).0 <= FAR_POINTS && size(r).1 <= FAR_TRIANGLES;
        // With the outline held where it opened, or without if so many points don't leave room.
        let rim = self.rim.far(last);
        let seeds = if rim.is_empty() { vec![vec![]] } else { vec![rim, vec![]] };
        let shape = |list: &[Cluster]| -> Vec<[[u32; 3]; 3]> { list.iter().flat_map(|c| c.tris.iter().map(|t| t.map(|v| c.verts[v as usize].pos))).collect() };
        let finest = shape(source);
        // Points can't leave their surface, so many surfaces can stand in the way. Then they are joined: first the ways of
        // shading, then the spaces. The line where the road ring begins goes only if the zone's own shape has gaps in it.
        // Without it the last shape would be open from end to end, so then there is no file.
        let shore = self.squares[1].map(|s| crate::rim::Shore::of(finest.iter().copied(), s, self.grid.step()).cliffs(self.options.cliffs));
        let squares = [self.squares, [self.squares[0], None]];
        let squares = &squares[..if shore.as_ref().is_some_and(|s| s.holes().is_empty()) { 1 } else { 2 }];
        // A ring round open air stays one, whatever else is given up.
        let ring = self.squares[0].filter(|_| self.options.ring).map_or(vec![], |s| crate::rim::ring(&shape(&pending), s));
        let seeds: Vec<Vec<u64>> = if ring.is_empty() { seeds } else { seeds.into_iter().map(|l| l.into_iter().chain(ring.iter().copied()).collect::<std::collections::BTreeSet<_>>().into_iter().collect()).collect() };
        if std::env::var_os("COOK_TRACE").is_some() && self.options.ring {
            eprintln!("far shape: {} inner corners of rings held: {:?}", ring.len(), ring.iter().map(|&k| self.grid.decode(crate::mesh::key_pos(k)).to_array()).collect::<Vec<_>>());
        }
        let ways = squares.iter().flat_map(|&s| seeds.iter().flat_map(move |rim| (1..4).map(move |join| (s, rim, join))));
        let mut best: Option<(f32, Result_, Option<FarLeft>)> = None;
        let mut with = &seeds[0];
        for (s, rim, join) in ways {
            // What holds the outline is better than what doesn't, if it is made at all.
            if best.is_some() && rim != with {
                break;
            }
            with = rim;
            // Giving up that line opens it from end to end, which no peak is worth.
            if best.is_some() && s != self.squares {
                break;
            }
            // Left to itself this may flatten a mountain, since each slide down its side looks
            // cheap. So what would be left furthest behind is held, and the rest tried again.
            let mut held: Vec<u64> = rim.clone();
            for round in 0..FAR_ROUNDS {
                let step = Step { join, squares: Some(s), whole: true, ..step };
                let r = self.simplify_group(&all, &held, &step);
                if std::env::var_os("COOK_TRACE").is_some() {
                    let line = s[1].is_some();
                    match r.as_ref().map(&size) {
                        Some((points, tris)) => eprintln!("far shape, line {line}, way {join}, round {round}: {} held, {points} points and {tris} triangles", held.len()),
                        None => eprintln!("far shape, line {line}, way {join}, round {round}: {} held, no shape", held.len()),
                    }
                }
                let Some(r) = r.filter(&fits) else { break };
                let mut left = self.left_behind(&all, &r.coarse);
                let mut parts = 0.0;
                // Where the ring's line is given up there is nothing to part.
                if let Some(shore) = shore.as_ref().filter(|_| s[1].is_some()) {
                    let parted = shore.parted(shape(&r.coarse).iter().copied(), &held);
                    parts = parted.first().map_or(0.0, |p| p.0);
                    left.extend(parted);
                    left.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
                }
                let worst = left.first().map_or(0.0, |l| l.0);
                if std::env::var_os("COOK_TRACE").is_some() {
                    eprintln!("far shape, way {join}, round {round}: {} held, worst {worst:.2} of what is allowed", held.len());
                }
                if best.as_ref().is_none_or(|b| worst < b.0) {
                    let told = left.first().map(|l| FarLeft { times: worst, at: self.grid.decode(l.1).to_array(), line: parts == worst });
                    best = Some((worst, r, told));
                }
                if worst <= 1.0 {
                    break;
                }
                let mut near: Vec<DVec3> = Vec::new();
                let before = held.len();
                for (_, pos) in left.iter().take_while(|l| l.0 > worst * 0.6 && l.0 > 1.0) {
                    let at = self.grid.decode(*pos);
                    if near.iter().all(|n| n.distance(at) > SKYLINE) {
                        near.push(at);
                        held.push(pos_key(*pos));
                    }
                    if near.len() == 4 {
                        break;
                    }
                }
                held.sort_unstable();
                held.dedup();
                // Nothing new to hold: another try would be the same.
                if held.len() == before {
                    break;
                }
            }
            if best.as_ref().is_some_and(|b| b.0 <= 1.0) {
                break;
            }
        }
        let (_, r, far_left) = best.ok_or_else(|| self.too_full(&all))?;
        let id = groups.len() as u32;
        let sphere = around(self.sphere(&all), &orphans, groups);
        // Errors add up on the way here, though shapes stray to and fro. This one is worth
        // measuring against the source itself.
        let halfway: Vec<Cluster> = pending
            .iter()
            .zip(&r.targets)
            .map(|(c, to)| {
                let mid = |(v, t): (&Vert, &Vert)| {
                    Vert { pos: [0, 1, 2].map(|k| (v.pos[k] + t.pos[k]) / 2), ..*v }
                };
                Cluster { verts: c.verts.iter().zip(to).map(mid).collect(), ..c.clone() }
            })
            .collect();
        let started = source.iter().map(|c| c.own_error).fold(0.0, f32::max);
        let measured = self.far_from(&r.coarse, source, true);
        let measured = measured.max(self.far_from(&halfway, source, false)) + started;
        let own_error = measured.min(r.own_error);
        // The far record takes over at a fixed distance, however far it strays: by then a zone
        // is small, and the change slides. Its own header states the real error.
        let before = pending.iter().map(|c| c.source_error).fold(0.0, f32::max);
        let below = orphans.iter().map(|&o| groups[o].error).fold(before, f32::max);
        let error = own_error.min(tier_error(LAST_TIER + 1)).max(2.0002 * below);
        groups.push(GroupOut {
            vanished: orphans,
            targets: r.targets,
            error,
            own_error: pending.iter().map(|c| c.own_error).fold(0.0, f32::max),
            sphere,
            clusters: pending,
            batch: None,
        });
        let last = r.coarse.into_iter().map(|c| Cluster {
            source: id,
            source_error: error,
            source_sphere: sphere,
            own_error,
            ..c
        });
        Ok((last.collect(), far_left))
    }

    /// The places of a shape by how far they are from its far form, as a part of what is allowed
    /// there, the worst first. The highest place of each square of land is the skyline, all that
    /// shows of a zone from far away: it may sink by a tenth of its height, or one last error.
    fn left_behind(&self, fine: &[&Cluster], coarse: &[Cluster]) -> Vec<(f32, [u32; 3])> {
        let at = |p: [u32; 3]| grid_vec(p).as_vec3();
        let shape: Vec<_> = coarse
            .iter()
            .flat_map(|c| c.tris.iter().map(|t| t.map(|v| at(c.verts[v as usize].pos))))
            .collect();
        if shape.is_empty() {
            return Vec::new();
        }
        let tree = crate::bvh::Bvh::new(&shape);
        let mut all: Vec<[u32; 3]> = fine.iter().flat_map(|c| c.verts.iter().map(|v| v.pos)).collect();
        all.sort_unstable();
        all.dedup();
        let mut tops: FxHashMap<[i64; 2], [u32; 3]> = FxHashMap::default();
        for &p in &all {
            let d = self.grid.decode(p);
            let top = tops.entry([d.x, d.z].map(|v| (v / SKYLINE).floor() as i64)).or_insert(p);
            if p[1] > top[1] {
                *top = p;
            }
        }
        let mut tops: Vec<_> = tops.into_values().collect();
        tops.sort_unstable();
        let last = tier_error(LAST_TIER + 1);
        let mut left: Vec<(f32, [u32; 3])> = all
            .into_iter()
            .map(|p| {
                let far = tree.nearest(at(p), 1e9).map_or(1e9, |n| n.0) * self.grid.step() as f32;
                let high = self.grid.decode(p).y as f32;
                let top = tops.binary_search(&p).is_ok();
                (far / if top { last.max(high * 0.1) } else { FAR_STRAY }, p)
            })
            .collect();
        left.sort_by(|a, b| b.0.total_cmp(&a.0).then(a.1.cmp(&b.1)));
        left
    }

    /// Largest distance from a coarse shape to the source and, if asked, back.
    fn far_from(&self, coarse: &[Cluster], source: &[Cluster], both: bool) -> f32 {
        let shape = |list: &[Cluster]| -> Vec<[glam::Vec3; 3]> {
            let at = |v: &Vert| grid_vec(v.pos).as_vec3();
            let tris = list.iter().flat_map(|c| {
                c.tris.iter().map(|t| t.map(|v| at(&c.verts[v as usize])))
            });
            tris.collect()
        };
        let (a, b) = (shape(coarse), shape(source));
        if a.is_empty() || b.is_empty() {
            return f32::INFINITY;
        }
        let tb = crate::bvh::Bvh::new(&b);
        let from = |list: &[[glam::Vec3; 3]], tree: &crate::bvh::Bvh, n: usize| {
            list.par_iter()
                .map(|t| {
                    let mut worst = 0f32;
                    for x in 0..=n {
                        for y in 0..=n - x {
                            let (u, v) = (x as f32 / n as f32, y as f32 / n as f32);
                            let p = t[0] + (t[1] - t[0]) * u + (t[2] - t[0]) * v;
                            worst = worst.max(tree.nearest(p, 1e6).map_or(1e6, |d| d.0));
                        }
                    }
                    worst
                })
                .reduce(|| 0.0, f32::max)
        };
        // Between the places looked at it can be a little more.
        let there = from(&a, &tb, if both { 24 } else { 3 });
        let back = if both { from(&b, &crate::bvh::Bvh::new(&a), 2) } else { 0.0 };
        there.max(back) * 1.02 * self.grid.step() as f32
    }

    /// `cluster::width` for a step's error, in grid steps.
    fn wide(&self, error: f32) -> f64 {
        crate::cluster::width(error * self.scale) / self.scale as f64 / self.grid.step()
    }

    fn sphere(&self, clusters: &[&Cluster]) -> [f64; 4] {
        let mut list = Vec::new();
        for c in clusters {
            if c.source != NONE {
                list.push(c.source_sphere);
            }
            list.extend(c.verts.iter().map(|v| {
                let p = self.grid.decode(v.pos);
                [p.x, p.y, p.z, 0.0]
            }));
        }
        let mut s = sphere_around(&list);
        // So that rounding to f32 can't put a finer sphere outside.
        s[3] = s[3] * 1.00001 + 1e-3;
        s
    }

    fn step(
        &self,
        pending: Vec<Cluster>,
        groups: &mut Vec<GroupOut>,
        step: &Step,
        open: &mut Open,
    ) -> Vec<Cluster> {
        let before = count(&pending);
        let (done, mut rest) = self.simplify_all(pending, step, &open.spread);
        if std::env::var_os("COOK_TRACE").is_some() && self.scale == 1.0 {
            let fine: usize = done.iter().map(|d| count(&d.0)).sum();
            let coarse: usize = done.iter().map(|d| count(&d.2.coarse)).sum();
            eprintln!(
                "step {}: {before} triangles, {} groups went from {fine} to {coarse}, {} stayed",
                step.tier,
                done.len(),
                count(&rest)
            );
        }
        // Groups that vanished hang from the nearest group that is at least twice as coarse.
        let mut below: Vec<Vec<usize>> = vec![Vec::new(); done.len()];
        open.orphans.retain(|&o| {
            let g = &groups[o];
            if 2.0002 * g.error > step.error {
                return true;
            }
            let at = |s: &[f64; 4]| DVec3::new(s[0], s[1], s[2]);
            let out = |s: &[f64; 4]| (at(s).distance(at(&g.sphere)) + g.sphere[3] - s[3]).max(0.0);
            let near = done
                .iter()
                .enumerate()
                .filter(|(_, d)| !d.2.coarse.is_empty())
                .map(|(i, d)| (out(&d.1), i))
                .filter(|(far, i)| *far <= done[*i].1[3] * 0.25 && below[*i].len() < GROUP_VANISHED)
                .min_by(|a, b| a.0.total_cmp(&b.0).then(a.1.cmp(&b.1)));
            match near {
                Some((_, i)) => below[i].push(o),
                None => return true,
            }
            false
        });
        for ((members, sphere, r), vanished) in done.into_iter().zip(below) {
            let id = groups.len() as u32;
            if r.coarse.is_empty() {
                open.orphans.push(id as usize);
            }
            let sphere = around(sphere, &vanished, groups);
            let error = vanished.iter().map(|&o| groups[o].error * 2.0002).fold(r.error, f32::max);
            open.spread.take(&members);
            open.spread.open(&r.coarse.iter().map(|c| Cluster { source: id, ..c.clone() }).collect::<Vec<_>>(), MAX_PARENTS);
            groups.push(GroupOut {
                own_error: members.iter().map(|c| c.own_error).fold(0.0, f32::max),
                clusters: members,
                targets: r.targets,
                error,
                sphere,
                batch: None,
                vanished,
            });
            rest.extend(r.coarse.into_iter().map(|c| Cluster {
                source: id,
                source_error: error,
                source_sphere: sphere,
                own_error: r.own_error,
                ..c
            }));
        }
        rest
    }

    /// Build a support surface for a broad crown from the outer leaves.
    fn round(&self, pending: &[Cluster], src: Vec<&Vert>) -> Option<(Vec<Vert>, Vec<[usize; 3]>)> {
        let pos = |v: &Vert| grid_vec(v.pos);
        let (lo, hi) = src
            .iter()
            .fold((DVec3::INFINITY, DVec3::NEG_INFINITY), |(a, b), v| (a.min(pos(v)), b.max(pos(v))));
        let center = (lo + hi) * 0.5;
        let extent = (hi - lo) * 0.5;
        if extent.min_element() < 1. {
            return None;
        }
        let mut vertices = Vec::new();
        let surface = self.surfaces.solid[self.surfaces.joined(pending[0].surface, 1) as usize];
        // Three staggered rings. Mix support points with regular directions to
        // follow the outer leaves but avoid turning their longest tips into spikes.
        const N: usize = 8;
        let mut faces = Vec::new();
        for i in 0..N {
            let j = (i + 1) % N;
            faces.extend([
                [3 * N, j, i],
                [i, j, N + i],
                [j, N + j, N + i],
                [N + i, N + j, 2 * N + j],
                [N + i, 2 * N + j, 2 * N + i],
                [3 * N + 1, 2 * N + i, 2 * N + j],
            ]);
        }
        let energy = |v: &Vert, k: usize| (v.color[k] as f64).powi(2);
        for i in 0..3 * N + 2 {
            let d = if i == 3 * N {
                DVec3::Y
            } else if i == 3 * N + 1 {
                -DVec3::Y
            } else {
                let a = (i as f64 + if i / N == 1 { 0.5 } else { 0. }) * std::f64::consts::TAU / N as f64;
                DVec3::new(a.cos(), [0.85, 0., -0.85][i / N], a.sin()).normalize()
            };
            let mut vs = src.to_vec();
            let score = |v: &Vert| ((pos(v) - center) / extent).dot(d);
            vs.sort_by(|u, v| score(v).total_cmp(&score(u)));
            let n = (vs.len() / 64).clamp(4, 24).min(vs.len());
            let best = &vs[..n];
            let support = best.iter().map(|v| pos(v)).sum::<DVec3>() / n as f64;
            let mut point = support * 0.66 + (center + extent * d) * 0.34;
            point = center + (point - center) * (0.93 + 0.065 * ((i * 17 + 5) as f64).cos());
            if i == 3 * N {
                point.y = hi.y;
            }
            if i == 3 * N + 1 {
                point.y = lo.y;
            }
            // A leaf transmits light from behind. Turn the horizontal component
            // inward, keeping up for the top and down for the underside.
            let radial = ((point - center) / extent).normalize();
            let normal =
                crate::mesh::pack_normal((radial * DVec3::new(-1., 1., -1.) + DVec3::Y * 0.28).as_vec3());
            let mut v = Vert {
                pos: point.round().as_uvec3().to_array(),
                surface,
                normal,
                near: NONE,
                uv: [0, 0],
                ..*best[0]
            };
            for k in 0..4 {
                v.color[k] = (best.iter().map(|v| energy(v, k)).sum::<f64>() / n as f64).sqrt().round() as u8;
            }
            for k in 0..2 {
                v.light[k] = (best.iter().map(|v| v.light[k] as usize).sum::<usize>() / n) as u8;
            }
            v.light[0] = (v.light[0] as f64 * 0.42).round() as u8;
            vertices.push(v);
        }
        // Retain the mean linear colour while giving the top and underside their
        // own values. Each corner is weighted by the area of its incident faces.
        let mut areas = vec![0.; vertices.len()];
        for f in &faces {
            let [a, b, c] = f.map(|i| pos(&vertices[i]));
            let area = (b - a).cross(c - a).length();
            for &i in f {
                areas[i] += area;
            }
        }
        let total = areas.iter().sum::<f64>();
        if total <= 0. {
            return None;
        }
        for k in 0..3 {
            let mean = src.iter().map(|v| energy(v, k)).sum::<f64>() / src.len() as f64;
            let weighted: Vec<_> = vertices
                .iter()
                .map(|v| {
                    let h = (pos(v).y - center.y) / extent.y;
                    energy(v, k) * (1. + 0.22 * h)
                })
                .collect();
            let scale = mean * total / weighted.iter().zip(&areas).map(|(c, a)| c * a).sum::<f64>().max(1.);
            for (v, c) in vertices.iter_mut().zip(weighted) {
                v.color[k] = (c * scale).sqrt().round() as u8;
            }
        }

        for f in &mut faces {
            let [a, b, c] = f.map(|i| pos(&vertices[i]));
            if (b - a).cross(c - a).dot((a + b + c) / 3. - center) < 0. {
                f.swap(1, 2);
            }
        }
        Some((vertices, faces))
    }
    /// The bound the file's geometric check applies to the last live boughs.
    fn gap(&self, source: &[Vert], m: &Mesh) -> f32 {
        let shape: Vec<_> =
            m.tris.iter().map(|t| t.map(|i| grid_vec(m.verts[i as usize].pos).as_vec3())).collect();
        let tree = crate::bvh::Bvh::new(&shape);
        source
            .iter()
            .map(|p| tree.nearest(grid_vec(p.pos).as_vec3(), 1e6).map_or(1e6, |d| d.0))
            .fold(0f32, f32::max)
            * self.grid.step() as f32
    }
    /// The final cards can occupy less than the conservative leaf estimate:
    /// all the corners of an unused piece share one target on the same page.
    pub fn whole_crown(&self, clusters: Vec<Cluster>) -> Dag {
        let sphere = self.sphere(&clusters.iter().collect::<Vec<_>>());
        let g = GroupOut {
            sphere,
            targets: vec![],
            clusters,
            error: NEVER,
            own_error: 0.,
            batch: None,
            vanished: vec![],
        };
        Dag { grid: self.grid, groups: vec![g], top: vec![], top_group: Some(0), scale: self.scale, ball: None, note: String::new(), holes: vec![], far_left: None }
    }
    /// A foliage mesh can mix quads, curved sprays and an entire leader.
    /// Leave its live levels to ordinary edge collapse. Only the last model group
    /// moves together. Each open piece supplies one triangle, a closed one a small cap.
    fn island_shell(
        &self,
        pending: &[Cluster],
        error: f32,
        middle: bool,
        earliest: f32,
    ) -> Option<(Option<Result_>, Result_, Option<Result_>)> {
        use std::collections::{BTreeMap, BTreeSet};
        let first = pending.first()?;
        if pending.iter().any(|c| {
            self.surfaces.joined(c.surface, 1) != self.surfaces.joined(first.surface, 1)
                || 2.0002 * c.source_error > error
        }) || pending.iter().map(Cluster::bytes).sum::<usize>() > PAGE_ROOM * stream::meta::MAX_PAGES
        {
            return None;
        }
        let surface = self.surfaces.solid[self.surfaces.joined(first.surface, 1) as usize];
        let mut ids = BTreeMap::new();
        let mut v = Vec::new();
        let mut tris = Vec::new();
        let mut adj = Vec::<Vec<usize>>::new();
        let mut edges = BTreeMap::new();
        for c in pending {
            let map: Vec<_> = c
                .verts
                .iter()
                .map(|&a| {
                    *ids.entry(a.pos).or_insert_with(|| {
                        v.push(a);
                        adj.push(Vec::new());
                        v.len() - 1
                    })
                })
                .collect();
            for t in &c.tris {
                let t = t.map(|i| map[i as usize]);
                tris.push(t);
                for i in 0..3 {
                    let (a, b) = (t[i], t[(i + 1) % 3]);
                    adj[a].push(b);
                    adj[b].push(a);
                    *edges.entry((a.min(b), a.max(b))).or_insert(0u32) += 1;
                }
            }
        }
        let pos = |i: usize| grid_vec(v[i].pos);
        let mut incident = vec![vec![]; v.len()];
        for (i, t) in tris.iter().enumerate() {
            for &a in t {
                incident[a].push(i);
            }
        }
        let mut islands = Vec::new();
        let mut seen = BTreeSet::new();
        for i in 0..v.len() {
            if !seen.insert(i) {
                continue;
            }
            let mut list = vec![i];
            let mut k = 0;
            let mut boundary = None;
            while k < list.len() {
                let a = list[k];
                k += 1;
                for &b in &adj[a] {
                    if seen.insert(b) {
                        list.push(b)
                    }
                    if edges[&(a.min(b), a.max(b))] == 1 {
                        boundary = Some((a, b))
                    }
                }
            }
            let mid = list.iter().map(|&a| pos(a)).sum::<DVec3>() / list.len() as f64;
            // Closed pieces have no boundary edge. Their first face maps to
            // the outside and all remaining points to a slightly inset fourth corner.
            let seed = tris[*incident[i].first()?];
            let edge = boundary.unwrap_or((seed[0], seed[1]));
            islands.push((mid, list, Some(edge), boundary.is_none().then_some(seed)));
        }
        let (lo, hi) = v.iter().fold((DVec3::INFINITY, DVec3::NEG_INFINITY), |(l, h), p| {
            let a = grid_vec(p.pos);
            (l.min(a), h.max(a))
        });
        let center = (hi + lo) * 0.5;
        let extent = (hi - lo) * 0.5;
        if extent.min_element() < 1. {
            return None;
        }
        let height = |p: DVec3| (p.y - lo.y) / (hi.y - lo.y);
        let radial = |p: DVec3| {
            let d = (p - center) / extent;
            DVec3::new(d.x, 0., d.z).length()
        };
        let radius = |h: f64| {
            let mut r: Vec<_> =
                (0..v.len()).map(pos).filter(|&p| (height(p) - h).abs() < 0.13).map(radial).collect();
            r.sort_by(f64::total_cmp);
            r.get(r.len() * 9 / 10).copied().unwrap_or(0.5).clamp(0.1, 1.1)
        };
        // A sparse lower trunk can carry a few isolated moss cards. Count
        // the dense upper boughs separately when fitting very tall trees.
        let metres = extent * (2. * self.grid.step() * self.scale as f64);
        let tall = metres.y > 45. && metres.y > metres.x.max(metres.z) * 1.3 && islands.len() >= 100;
        let pointed = radius(0.67) < 0.8 * radius(0.12) && extent.y > extent.x.max(extent.z);
        if middle {
            if !pointed || tall {
                return None;
            }
            // A spray bends at its middle. Two consecutive open edges supply its
            // two faces, the rest of the island moves to the root. Avoid a
            // shortcut across the bend, which would keep an extra triangle.
            let mut available = Vec::new();
            let mut dest = v.clone();
            for (mid, list, _, _) in &islands {
                for &a in list {
                    dest[a] = Vert {
                        pos: mid.round().as_uvec3().to_array(),
                        surface,
                        near: NONE,
                        uv: [0; 2],
                        ..v[list[0]]
                    };
                }
                let bend = list.iter().find_map(|&b| {
                    let mut rim = adj[b].iter().copied().filter(|&a| edges[&(a.min(b), a.max(b))] == 1);
                    let a = rim.next()?;
                    let c = rim.next()?;
                    (a != c && !adj[a].contains(&c)).then_some([a, b, c])
                });
                if let Some(abc) = bend {
                    let tip = *list.iter().max_by(|&&a, &&b| radial(pos(a)).total_cmp(&radial(pos(b))))?;
                    available.push((tip, list, abc));
                }
            }
            let width = 0.50f64;
            let drop = 0.079f64;
            let gain = 0.98f64;
            // Sample the outside of each tier at staggered azimuths. Each chosen
            // spray supplies four corners. 94 sprays use 376 of the 384 points
            // in six clusters. The longest ones are near the foot.
            let bands = [7, 7, 7, 7, 7, 7, 7, 7, 6, 6, 6, 5, 5, 4, 3, 3];
            for (j, n) in bands.into_iter().enumerate() {
                let h = (j as f64 + 0.19) / 16.;
                for k in 0..n {
                    let angle = std::f64::consts::TAU
                        * (k as f64 / n as f64 + 0.381966 * j as f64 + 0.023 * (j as f64 * 5.7).sin());
                    let dir = DVec3::new(angle.cos(), 0., angle.sin());
                    let want = center + extent * (dir * radius(h) + DVec3::Y * (2. * h - 1.));
                    let score = |i: usize| pos(i).distance_squared(want);
                    let at = available
                        .iter()
                        .enumerate()
                        .min_by(|(_, a), (_, b)| score(a.0).total_cmp(&score(b.0)))?
                        .0;
                    let (tip, list, abc) = available.swap_remove(at);
                    let picked = (pos(tip) - center) / extent;
                    let dir = (dir * 0.62 + DVec3::new(picked.x, 0., picked.z) * 0.38).normalize_or_zero();
                    let side = DVec3::new(-dir.z, 0., dir.x);
                    let size = (radius(h) * 0.62 + radial(pos(tip)) * 0.48)
                        .clamp(0.08, 1.10)
                        .min(1.22 * (1. - h).powf(0.70));
                    let roll = (k as f64 * 8.336 + j as f64 * 12.78 + picked.z * 3.).sin();
                    let y = (h + (height(pos(tip)) - h).clamp(-0.06, 0.06) * 0.35 + 0.010 * roll)
                        .clamp(0.016, 0.952);
                    let lift = if j == 15 { 1. - y } else { (drop * (1. + 0.16 * dir.x)).min(0.99 - y) };
                    let start = center + extent.y * DVec3::Y * (2. * y - 1.);
                    let point = |along: f64, across: f64, rise: f64, f: f64| {
                        let p =
                            start + extent * ((dir * along + side * across) * size + 2. * DVec3::Y * rise);
                        let mut a = v[tip];
                        a.pos = p.round().as_uvec3().to_array();
                        a.near = NONE;
                        a.uv = [0; 2];
                        a.surface = surface;
                        a.normal = crate::mesh::pack_normal(
                            (DVec3::Y * 0.56 - dir - side * across).normalize_or_zero().as_vec3(),
                        );
                        for i in 0..3 {
                            let mean = list.iter().map(|&l| (v[l].color[i] as f64).powi(2)).sum::<f64>()
                                / list.len() as f64;
                            a.color[i] = ((mean.sqrt() * gain * f * [0.905, 1.0, 1.005][i]).round()) as u8;
                        }
                        a
                    };
                    let root = point(0.01, 0., lift, 1.02);
                    for &a in list {
                        dest[a] = root;
                    }
                    dest[abc[0]] = point(0.53, -width, 0.022 + 0.029 * roll, 0.86);
                    dest[abc[1]] = point(1.02 + 0.06 * roll, 0., 0.009, 1.12);
                    dest[abc[2]] = point(0.57, width, 0.018 - 0.028 * roll, 0.94);
                }
            }
            let targets: Vec<Vec<Vert>> =
                pending.iter().map(|c| c.verts.iter().map(|a| dest[ids[&a.pos]]).collect()).collect();
            let m = Mesh::build(
                pending
                    .iter()
                    .zip(&targets)
                    .flat_map(|(c, to)| c.tris.iter().map(move |t| t.map(|i| to[i as usize]))),
            );
            if m.tris.len() != 188 {
                return None;
            }
            let mut coarse = clusterize(&m, f64::INFINITY, self.options.most_points());
            if coarse.len() > 6 {
                return None;
            }
            for c in &mut coarse {
                c.crown = true;
            }
            let own_error = self.far_from(&coarse, pending, true)
                + pending.iter().map(|c| c.own_error).fold(0f32, f32::max);
            // Live boughs are ordinary geometry. Their most distant corner must
            // fit the same bound as any other solid before the sprays take over.
            let stretch = if pending.iter().all(|c| c.crown) { CARD } else { STRETCH } as f32;
            let error = error.max(self.gap(&v, &m) / stretch);
            let next = (tier_error(6) * 0.9997 / self.scale).max(2.0002 * error);
            let (_, a, b) = self.island_shell(&coarse, next, false, f32::INFINITY)?;
            return Some((Some(Result_ { targets, coarse, error, own_error }), a, b));
        }

        let rows = if pointed { [0.12, 0.37, 0.67] } else { [0.18, 0.51, 0.83] };
        const N: usize = 6;
        let mut shell = Vec::new();
        let mut faces = Vec::new();
        let tris_len = tris.len();
        let mut area = vec![0.; v.len()];
        for &t in &tris {
            let [a, b, c] = t.map(pos);
            let w = (b - a).cross(c - a).length();
            for k in t {
                area[k] += w
            }
        }
        let mut add = |p: DVec3| {
            let mut q = Vec::new();
            let h = height(p);
            for (i, &w) in area.iter().enumerate() {
                if (height(pos(i)) - h).abs() < 0.19 {
                    q.push((i, w))
                }
            }
            let mut a = v[0];
            a.surface = surface;
            a.near = NONE;
            a.uv = [0; 2];
            a.pos = p.round().as_uvec3().to_array();
            let weight = q.iter().map(|t| t.1).sum::<f64>().max(1.);
            for k in 0..4 {
                a.color[k] = (q.iter().map(|&(i, w)| w * (v[i].color[k] as f64).powi(2)).sum::<f64>()
                    / weight)
                    .sqrt()
                    .round() as u8;
            }
            for k in 0..2 {
                a.light[k] =
                    (q.iter().map(|&(i, w)| w * v[i].light[k] as f64).sum::<f64>() / weight).round() as u8;
            }
            a.normal = crate::mesh::pack_normal(
                (((p - center) / extent) * DVec3::new(-1., 1., -1.) + DVec3::Y * 0.35)
                    .normalize_or_zero()
                    .as_vec3(),
            );
            shell.push(a);
        };
        for (j, h) in rows.into_iter().enumerate() {
            let r = radius(h) * 0.96;
            for i in 0..N {
                let angle = (i as f64 + 0.35 * (j % 2) as f64) * std::f64::consts::TAU / N as f64;
                let d = DVec3::new(angle.cos() * r, 2. * h - 1., angle.sin() * r);
                add(center + extent * d);
                let a = j * N + i;
                let b = j * N + (i + 1) % N;
                if j == 0 {
                    faces.push([3 * N, a, b]);
                }
                if j == 2 {
                    faces.push([3 * N + 1, b, a]);
                } else {
                    faces.extend([[a, b, a + N], [b, b + N, a + N]]);
                }
            }
        }
        add(center - extent * DVec3::Y);
        add(center + extent * DVec3::Y);
        let broad = !tall && !pointed && islands.len() >= 48 && pending.iter().any(|c| !c.leaves.is_empty());
        // Before taking the eight-triangle shape, each clump contracts to
        // the same corner as its root. No loose edge can span the cap.
        let mut clumps = vec![];
        if broad {
            (shell, faces) = self.round(pending, v.iter().collect())?;
            let count = (islands.len().saturating_sub(faces.len()) / 4).min(24);
            if count >= 8 {
                // The solid part is in the shade, well inside the sprays.
                // Put the bright tips back on their real outer envelope.
                let original = shell.clone();
                clumps.extend(0..shell.len());
                for (j, a) in shell.iter_mut().enumerate() {
                    let t = 0.83 + 0.085 * (j as f64 * 31.71 + 0.3).cos();
                    a.pos = center.lerp(grid_vec(a.pos), t).round().as_uvec3().to_array();
                    for x in &mut a.color[..3] {
                        *x = (*x as f64 * (0.81 + 0.12 * (j as f64 * 7.2).sin())).round() as u8;
                    }
                }
                for k in 0..count {
                    // Walk the 24 ring points and top pole in a coprime stride.
                    let top = original.len() - 2;
                    let root = (k * 11 + top) % (top + 1);
                    let a = original[root];
                    let unit = (grid_vec(a.pos) - center) / extent;
                    let n = unit.try_normalize()?;
                    let (u, w) = n.any_orthonormal_pair();
                    let theta = (root as f64 * 2.39996 + unit.x * 7.).rem_euclid(std::f64::consts::TAU);
                    let (s, c) = theta.sin_cos();
                    let (right, up) = (u * c + w * s, w * c - u * s);
                    let radius = 0.35 + 0.065 * (theta * 17.).sin();
                    let start = shell.len();
                    for j in 0..6 {
                        let t = j as f64 * std::f64::consts::TAU / 6.;
                        let (y, x) = t.sin_cos();
                        let jitter = (j as f64 * 27.23 + theta * 11.).sin();
                        let point = n * (0.926 + 0.087 * jitter + 0.072 * x)
                            + radius * (1. + 0.18 * jitter) * (right * x + up * y * 0.82);
                        let mut q = a;
                        q.pos = (center + point * extent).clamp(lo, hi).round().as_uvec3().to_array();
                        let d = (n + right * (0.5 * x + 0.36 * jitter) + up * (0.35 * y)).normalize();
                        q.normal = crate::mesh::pack_normal(
                            (d * DVec3::new(-1., 1., -1.) + DVec3::Y * 0.32).as_vec3(),
                        );
                        for b in &mut q.color[..3] {
                            *b = (*b as f64 * (0.86 + 0.16 * jitter + 0.12 * x + 0.12 * c)).round() as u8;
                        }
                        shell.push(q);
                        clumps.push(root);
                    }
                    for f in [[0, 1, 5], [5, 1, 2], [5, 2, 4], [4, 2, 3]] {
                        faces.push(f.map(|i| start + i));
                    }
                }
            }
        }
        if tall {
            // Seven separate whorls. The first starts at the lower tail
            // of the dense foliage, never at the base of the trunk.
            let mut levels: Vec<_> = islands.iter().map(|r| height(r.0)).collect();
            levels.sort_by(f64::total_cmp);
            let low = levels[levels.len() / 40].min(0.8);
            let band = (1. - low) / 7.;
            shell.clear();
            faces.clear();
            for j in 0..7 {
                let h = low + band * (j as f64 + 0.11);
                let near: Vec<_> = islands.iter().filter(|r| (height(r.0) - h).abs() < band * 0.78).collect();
                let origin = if near.is_empty() {
                    center
                } else {
                    near.iter().map(|r| r.0).sum::<DVec3>() / near.len() as f64
                };
                let axis = center.lerp(origin, 0.36);
                let base = shell.len();
                let mut vertex = |p: DVec3, f: f64| {
                    let n = (0..v.len())
                        .min_by(|&a, &b| pos(a).distance_squared(p).total_cmp(&pos(b).distance_squared(p)))
                        .unwrap();
                    let mut a = Vert {
                        pos: p.round().as_uvec3().to_array(),
                        surface,
                        near: NONE,
                        uv: [0; 2],
                        ..v[n]
                    };
                    for channel in &mut a.color[..3] {
                        *channel = (*channel as f64 * f).round() as u8;
                    }
                    shell.push(a);
                };
                let at = |h: f64| DVec3::new(axis.x, lo.y + 2. * extent.y * h, axis.z);
                vertex(at(if j == 6 { 1. } else { h + 0.69 * band }), 1.25);
                vertex(at(h - 0.095 * band), 0.84);
                for k in 0..7 {
                    let angle = (k as f64 / 7. + j as f64 * 0.381966) * std::f64::consts::TAU;
                    let dir = DVec3::new(angle.cos(), 0., angle.sin());
                    let lobe = near.iter().map(|r| ((r.0 - axis) / extent).dot(dir)).fold(0f64, f64::max);
                    let roll = (13.1 * j as f64 + 8.3 * k as f64).cos();
                    let width = (lobe * 0.68 + radius(h) * 0.29) * (0.94 + 0.12 * roll);
                    vertex(at(h + band * 0.16 * roll) + dir * extent * width, 1.10);
                    let a = base + 2 + k;
                    let b = base + 2 + (k + 1) % 7;
                    faces.extend([[base, b, a], [base + 1, a, b]]);
                }
            }
        }
        if !tall && pending.iter().any(|c| !c.leaves.is_empty()) && islands.iter().any(|r| r.1.len() > 4) {
            // Match the normals and direct light of the local leaf surfaces.
            for a in &mut shell {
                let p = grid_vec(a.pos);
                let mut close: Vec<_> = (0..v.len()).map(|i| (i, pos(i).distance_squared(p))).collect();
                close.select_nth_unstable_by(8.min(v.len() - 1), |a, b| a.1.total_cmp(&b.1));
                let sample = &close[..8.min(v.len())];
                let n = sample.iter().min_by(|a, b| a.1.total_cmp(&b.1))?.0;
                a.normal = v[n].normal;
                for k in 0..2 {
                    a.light[k] = (sample.iter().map(|&(i, _)| v[i].light[k] as usize).sum::<usize>()
                        / sample.len()) as u8;
                }
                for k in 0..3 {
                    a.color[k] = (sample.iter().map(|&(i, _)| (v[i].color[k] as f64).powi(2)).sum::<f64>()
                        / sample.len() as f64)
                        .sqrt()
                        .round() as u8;
                }
            }
        }
        if islands.len() < faces.len() {
            // Each open piece can give one outer face. Spend only as many
            // faces as the pieces can supply, still fewer than the original.
            if islands.len() < 4 {
                return None;
            }
            shell = vec![shell[0], shell[2], shell[4], shell[3 * N + 1]];
            faces = vec![[0, 1, 2], [0, 3, 1], [1, 3, 2], [2, 3, 0]];
        }
        let mut dest = vec![shell[0]; v.len()];
        for &(mid, ref list, _, _) in &islands {
            for &a in list {
                dest[a].pos = mid.round().as_uvec3().to_array();
            }
        }
        for f in &faces {
            let corners = f.map(|i| shell[i]);
            let mid = corners.iter().map(|a| grid_vec(a.pos)).sum::<DVec3>() / 3.;
            let (i, _) =
                islands.iter().enumerate().filter(|(_, r)| r.2.is_some()).min_by(|(_, a), (_, b)| {
                    a.0.distance_squared(mid).total_cmp(&b.0.distance_squared(mid))
                })?;
            let (_, ref list, ref mut edge, closed) = islands[i];
            let (a, b) = edge.take()?;
            for &p in list {
                dest[p] = corners[2];
            }
            if let Some(seed) = closed {
                let mut back = corners[2];
                back.pos = mid.lerp(center, 0.04).round().as_uvec3().to_array();
                for &p in list {
                    dest[p] = back;
                }
                dest[seed[2]] = corners[2];
            }
            dest[a] = corners[0];
            dest[b] = corners[1];
        }
        if tall {
            // Keep the isolated low sprays, including the lowest actual leaf.
            let mut low: Vec<_> = (0..islands.len()).filter(|&i| islands[i].2.is_some()).collect();
            low.sort_by(|&i, &j| islands[i].0.y.total_cmp(&islands[j].0.y));
            for &i in low.iter().take(3) {
                for &a in &islands[i].1 {
                    dest[a] = Vert { surface, near: NONE, uv: [0; 2], ..v[a] };
                }
            }
        }
        // A fringe of actual tips keeps a broad crown uneven. Budget in
        // triangles so strips and single triangles cost the same as quads.
        if broad && clumps.is_empty() {
            let mut left = 32;
            for i in 0..16 {
                let a = (i as f64 + 0.25 + 0.33 * (i / 8) as f64) * std::f64::consts::TAU / 8.;
                let d = DVec3::new(a.cos(), [1.15, 0.0][i / 8], a.sin());
                let score = |k: usize| ((islands[k].0 - center) / extent).dot(d);
                let Some(k) = (0..islands.len())
                    .filter(|&k| islands[k].2.is_some())
                    .max_by(|&a, &b| score(a).total_cmp(&score(b)))
                else {
                    break;
                };
                islands[k].2 = None;
                let cost = islands[k].1.iter().map(|&a| incident[a].len()).sum::<usize>() / 3;
                if cost > left {
                    continue;
                }
                left -= cost;
                for &a in &islands[k].1 {
                    dest[a] = Vert { surface, near: NONE, uv: [0; 2], ..v[a] };
                }
                if left == 0 {
                    break;
                }
            }
        }
        let targets: Vec<Vec<Vert>> =
            pending.iter().map(|c| c.verts.iter().map(|a| dest[ids[&a.pos]]).collect()).collect();
        let m = Mesh::build(
            pending
                .iter()
                .zip(&targets)
                .flat_map(|(c, to)| c.tris.iter().map(move |t| t.map(|i| to[i as usize]))),
        );
        if m.tris.len() < faces.len() || m.tris.len() >= tris_len {
            return None;
        }
        let mut coarse = clusterize(&m, f64::INFINITY, self.options.most_points());
        for c in &mut coarse {
            c.crown = true;
        }
        let own_error =
            self.far_from(&coarse, pending, true) + pending.iter().map(|c| c.own_error).fold(0f32, f32::max);
        let stretch = if pending.iter().all(|c| c.crown) { CARD } else { STRETCH } as f32;
        let wide_cards =
            pending.iter().any(|c| !c.leaves.is_empty()) && islands.iter().any(|r| r.1.len() > 4);
        let delay = if wide_cards && !tall { 1.45 / self.scale } else { 0. };
        let error = error.max(delay).max(self.gap(&v, &m) / stretch);
        // Put a cut between the original strips and their existing shell.
        // Only an island whose corners already meet at a single point may
        // disappear. Every triangle that supplies the shell stays unchanged.
        let thin = || -> Option<(Result_, Vec<Vec<Vert>>)> {
            let before = pending.iter().map(|c| c.source_error).fold(0f32, f32::max);
            let start = earliest.max(2.0002 * before);
            if tall
                || pointed
                || start * 2.0002 > error
                || pending.len() < 8
                || tris_len > islands.len() * 8
                || pending.iter().any(|c| c.crown || !c.leaves.is_empty())
            {
                return None;
            }
            let mut owner = vec![0; v.len()];
            let mut forced = vec![];
            for (i, (_, list, _, _)) in islands.iter().enumerate() {
                for &k in list {
                    owner[k] = i;
                }
                forced.push(list.iter().any(|&k| dest[k] != dest[list[0]]));
            }
            let keep = Self::cover(&v, &tris, &owner, &forced)?;
            let targets: Vec<Vec<Vert>> = pending
                .iter()
                .map(|c| {
                    c.verts
                        .iter()
                        .map(|&a| {
                            let k = ids[&a.pos];
                            if keep[owner[k]] { a } else { Vert { pos: dest[k].pos, ..a } }
                        })
                        .collect()
                })
                .collect();
            let m = Mesh::build(
                pending
                    .iter()
                    .zip(&targets)
                    .flat_map(|(c, t)| c.tris.iter().map(move |tr| tr.map(|k| t[k as usize]))),
            );
            let coarse = clusterize(&m, f64::INFINITY, self.options.most_points());
            if coarse.len() * 10 > pending.len() * 8 || m.tris.len() * 10 > tris_len * 8 {
                return None;
            }
            let at = start.max(self.gap(&v, &m) / STRETCH as f32);
            if 2.0002 * at > error {
                return None;
            }
            let own_error = self.far_from(&coarse, pending, true)
                + pending.iter().map(|c| c.own_error).fold(0f32, f32::max);
            let next = coarse.iter().map(|c| c.verts.iter().map(|a| dest[ids[&a.pos]]).collect()).collect();
            Some((Result_ { targets, coarse, error: at, own_error }, next))
        };
        let (mid, targets) = match thin() {
            Some((mid, next)) => (Some(mid), next),
            None => (None, targets),
        };
        if tall || shell.len() < 3 * N + 2 || !broad && m.tris.len() != faces.len() {
            return Some((mid, Result_ { targets, coarse, error, own_error }, None));
        }
        let mut next = Vec::new();
        if broad {
            // Collapse each ring to three corners, with a flat cap. A fringe
            // piece shrinks to one place and never becomes a spike on the cap.
            let mut tip = [shell[0]; 6];
            for (i, a) in tip.iter_mut().enumerate() {
                let angle = (i % 3) as f64 * std::f64::consts::TAU / 3. + 0.72;
                let d = DVec3::new(angle.cos() * 0.98, if i < 3 { 0.68 } else { -0.68 }, angle.sin() * 0.98);
                *a = shell[(i % 3) * 3 + 1 + (i / 3) * 16];
                a.pos = (center + d * extent).round().as_uvec3().to_array();
            }
            for c in &coarse {
                let mut row = Vec::new();
                for a in &c.verts {
                    let corner = match shell
                        .iter()
                        .position(|b| b == a)
                        .map(|i| clumps.get(i).copied().unwrap_or(i))
                    {
                        Some(24) => tip[0],
                        Some(25) => tip[3],
                        Some(j) => tip[(j % 8) * 3 / 8 + if j < 8 { 0 } else { 3 }],
                        None => {
                            let j = ids.get(&a.pos)?;
                            let mid = islands.iter().find(|(_, l, _, _)| l.contains(j))?.0;
                            let nearest = |v: &Vert| grid_vec(v.pos).distance_squared(mid);
                            *tip.iter().min_by(|a, b| nearest(a).total_cmp(&nearest(b)))?
                        }
                    };
                    row.push(corner);
                }
                next.push(row);
            }
        } else {
            let mut foot = [shell[0]; 3];
            for (i, a) in foot.iter_mut().enumerate() {
                let angle = (2. * i as f64 + 0.75) * std::f64::consts::TAU / N as f64;
                let r = radius(0.23) * 1.21;
                let d = DVec3::new(angle.cos() * r, -0.61, angle.sin() * r);
                *a = shell[i * 2 + N];
                a.pos = (center + d * extent).round().as_uvec3().to_array();
            }

            for c in &coarse {
                let mut corners = Vec::new();
                for a in &c.verts {
                    let i = shell.iter().position(|b| b == a)?;
                    corners.push(if i == 3 * N + 1 { *a } else { foot[i % N / 2] });
                }
                next.push(corners);
            }
        }
        let t = Mesh::build(
            coarse
                .iter()
                .zip(&next)
                .flat_map(|(c, to)| c.tris.iter().map(move |t| t.map(|i| to[i as usize]))),
        );
        if t.tris.len() != if broad { 8 } else { 4 } {
            return None;
        }
        let mut tiny = clusterize(&t, self.wide(error * 2.), self.options.most_points());
        for c in &mut tiny {
            c.crown = true;
        }
        let second = Result_ {
            own_error: self.far_from(&tiny, pending, true)
                + pending.iter().map(|c| c.own_error).fold(0f32, f32::max),
            targets: next,
            coarse: tiny,
            error: (2.0002 * error).max(self.gap(&m.verts, &t) / CARD as f32),
        };
        Some((mid, Result_ { targets, coarse, error, own_error }, Some(second)))
    }

    /// One more step on a whole crown. Nothing else shares its loose leaf corners.
    // Rank whole leaf strips by how much of the crown they actually show.
    // A second set of directions restores strips over holes.
    // A third, independent set measures the cover left.
    fn cover(v: &[Vert], tris: &[[usize; 3]], owner: &[usize], forced: &[bool]) -> Option<Vec<bool>> {
        const SIDE: i32 = 48;
        let (lo, hi) = v
            .iter()
            .map(|a| grid_vec(a.pos))
            .fold((DVec3::INFINITY, DVec3::NEG_INFINITY), |(a, b), p| (a.min(p), b.max(p)));
        let center = (lo + hi) * 0.5;
        let scale = (SIDE - 2) as f64 / (hi - lo).length();
        let mut votes = vec![0u32; forced.len()];
        let mut keep = forced.to_vec();
        let (mut hits, mut holes) = (0, 0);
        for j in 0..51 {
            if j == 16 {
                let mut order: Vec<_> = (0..keep.len()).collect();
                order.sort_by_key(|&i| std::cmp::Reverse(votes[i]));
                for &i in order.iter().take(keep.len() * 3 / 5) {
                    keep[i] = true;
                }
            }
            let y =
                if j < 32 { (j % 16) as f64 / 8. - 0.9375 } else { ((j - 32) as f64 + 0.5) * 2. / 19. - 1. };
            let (s, c) =
                (if j < 32 { j as f64 * 2.399963 } else { (j - 32) as f64 * 2.399963 + 1.2 }).sin_cos();
            let r = (1. - y * y).sqrt();
            let d = DVec3::new(c * r, y, s * r);
            let (u, w) = d.any_orthonormal_pair();
            let q: Vec<_> = v
                .iter()
                .map(|a| {
                    let p = (grid_vec(a.pos) - center) * scale;
                    DVec3::new(u.dot(p) + 0.5 * SIDE as f64, w.dot(p) + 0.5 * SIDE as f64, d.dot(p))
                })
                .collect();
            let mut pixels = vec![(f64::NEG_INFINITY, usize::MAX, false); (SIDE * SIDE) as usize];
            for &[a, b, c] in tris {
                let id = owner[a];
                let (a, b, c) = (q[a], q[b], q[c]);
                let lo = a.min(b).min(c).ceil().as_ivec3();
                let hi = a.max(b).max(c).floor().as_ivec3();
                let (b, c) = (b - a, c - a);
                let det = b.x * c.y - b.y * c.x;
                if det.abs() < 1e-10 {
                    continue;
                }
                for y in lo.y..=hi.y {
                    for x in lo.x..=hi.x {
                        let (dx, dy) = (x as f64 - a.x, y as f64 - a.y);
                        let f = (dx * c.y - dy * c.x) / det;
                        let g = (dy * b.x - dx * b.y) / det;
                        if f < 0. || g < 0. || f + g > 1. {
                            continue;
                        }
                        let at = &mut pixels[(y * SIDE + x) as usize];
                        let z = a.z + b.z * f + c.z * g;
                        at.2 |= keep[id];
                        if z > at.0 {
                            at.0 = z;
                            at.1 = id;
                        }
                    }
                }
            }
            for (_, i, covered) in pixels {
                if i == usize::MAX {
                    continue;
                }
                if j < 16 {
                    votes[i] += 1;
                } else if j < 32 {
                    if !covered {
                        keep[i] = true;
                    }
                } else {
                    hits += 1;
                    holes += usize::from(!covered);
                }
            }
        }
        // Less than half a percent of the original cover may open up.
        (hits > 0 && holes * 200 < hits).then_some(keep)
    }

    pub fn cap_crown(&self, dag: &mut Dag, middle: bool, earliest: f32) -> bool {
        let Some(top) = dag.top_group else { return false };
        // The last morph must finish on the largest copy before its batch joins.
        // The spray step finishes at 270 m or later on the largest copy. Its
        // children end by 125 m, so the two morph bands stay separate.
        let error = if middle { 0.27 / self.scale } else { tier_error(6) * 0.9997 / self.scale };
        if dag.groups[top].vanished.iter().any(|&id| 2.0002 * dag.groups[id].error > error) {
            return false;
        }
        let c = &dag.groups[top].clusters;
        let Some((mid, a, b)) = self.island_shell(c, error, middle, earliest) else { return false };
        let final_error = b.as_ref().unwrap_or(&a).error * self.scale;
        if final_error > 15.99 {
            return false;
        }
        if let Some(m) = mid {
            Self::add_shell(dag, top, m);
        }
        Self::add_shell(dag, dag.top_group.unwrap(), a);
        if let Some(b) = b {
            Self::add_shell(dag, dag.top_group.unwrap(), b);
        }
        crate::pages::crown_fits(&dag.groups[top], self.surfaces)
    }

    fn add_shell(dag: &mut Dag, top: usize, mut shell: Result_) {
        let error = shell.error;
        let g = &mut dag.groups[top];
        let sphere = g.sphere;
        g.targets = shell.targets;
        g.error = error;
        for c in &mut shell.coarse {
            c.source = top as u32;
            c.source_error = error;
            c.source_sphere = sphere;
            c.own_error = shell.own_error;
        }
        dag.top_group = Some(dag.groups.len());
        dag.groups.push(GroupOut {
            sphere,
            targets: shell.coarse.iter().map(|c| c.verts.clone()).collect(),
            clusters: shell.coarse,
            error: NEVER,
            own_error: shell.own_error,
            batch: None,
            vanished: vec![],
        });
    }

    /// Put the exposed stem and crown in one model. The endpoints
    /// come from collapsing existing triangles of the trunk.
    pub fn tree(&self, mut leaf: Dag, mut wood: Dag, stem: &Mesh, start: f64) -> Option<Dag> {
        let t = leaf.top_group?;
        if t + 1 != leaf.groups.len() || wood.top_group? + 1 != wood.groups.len() {
            return None;
        }
        let mut top = leaf.groups.pop()?;
        let g = top.clusters.first()?.source as usize;
        if g + 1 != t || top.clusters.iter().any(|c| c.source as usize != g) {
            return None;
        }
        // Do not keep the entire wood model alive until the last crown.
        // Use all ordinary simplification steps that fit below that change.
        let finish = leaf.groups[g].error * self.scale;
        let last = (BAKED_STEP..=REACH_STEP).rev().find(|&k| tier_error(k + 1) * 2.0002 <= finish);
        if let Some(last) = last {
            let finer = self.build(self.finest(stem), vec![], vec![], last, false).ok()?;
            if finer.groups.last()?.triangles() < wood.groups.last()?.triangles() {
                wood = finer;
            }
        }
        if wood.top_group? + 1 != wood.groups.len() {
            return None;
        }
        let w0 = leaf.groups.len();
        for group in &mut wood.groups {
            for c in &mut group.clusters {
                if c.source != NONE {
                    c.source += w0 as u32;
                }
            }
            for v in &mut group.vanished {
                *v += w0;
            }
        }
        let mut wood_top = wood.groups.pop()?;
        leaf.groups.extend(wood.groups);
        let mut below = 0f32;
        for &id in &wood_top.vanished {
            below = below.max(leaf.groups[id].error);
        }
        let w = &wood_top.clusters;
        if count(w) <= 8 {
            return None;
        }

        for c in w {
            below = below.max(c.source_error);
        }
        let decode = |v: &Vert| self.grid.decode(v.pos);
        let foot = stem.verts.iter().map(|v| decode(v).y).fold(f64::INFINITY, f64::min);
        let end = top.clusters.iter().flat_map(|c| &c.verts).map(|v| decode(v).y).fold(f64::INFINITY, f64::min);
        let height = start.max(end) - foot;
        let base: Vec<_> = stem.verts.iter().filter(|v| decode(v).y <= foot + 0.08 * height).collect();
        let (lo, hi) = base
            .iter()
            .map(|v| decode(v))
            .fold((DVec3::INFINITY, DVec3::NEG_INFINITY), |(a, b), p| (a.min(p), b.max(p)));
        let center = (lo + hi) / 2.;
        let r = (hi.x - lo.x + hi.z - lo.z) * 0.25;
        if r <= 0. || height < 1.1 * r {
            return None;
        }
        let surface = self.surfaces.joined(w.first()?.surface, 1);
        // Each disconnected bough closes along its own length instead of
        // flying down to the stump. Leave its two ends in place.
        let mut graph: FxHashMap<_, Vec<_>> = FxHashMap::default();
        for c in w {
            for t in &c.tris {
                let tri = t.map(|i| c.verts[i as usize].pos);
                for p in tri {
                    graph.entry(p).or_default().extend(tri);
                }
            }
        }
        let mut branch = FxHashMap::default();
        let mut tip = *base[0];
        let cutoff = foot + height * 1.25;
        let safe = w
            .iter()
            .flat_map(|c| c.tris.iter().map(|t| t.map(|i| decode(&c.verts[i as usize]).y)))
            .filter(|t| t.iter().any(|&y| y <= cutoff))
            .flatten()
            .fold(cutoff, f64::max);
        for v in w.iter().flat_map(|c| &c.verts) {
            if !graph.contains_key(&v.pos) {
                continue;
            }
            let mut points = Vec::new();
            let mut stack = vec![v.pos];
            while let Some(a) = stack.pop() {
                if let Some(adj) = graph.remove(&a) {
                    points.push(a);
                    stack.extend(adj);
                }
            }
            if points.iter().any(|&q| self.grid.decode(q).y < foot + height * 0.35) {
                for q in points {
                    if q[1] > tip.pos[1] {
                        tip.pos = q;
                    }
                }
                continue;
            }
            let far =
                |a| *points.iter().max_by_key(|&&b| grid_vec(a).distance_squared(grid_vec(b)) as u64).unwrap();
            let a = far(v.pos);
            let b = far(a);
            for q in points {
                let d = |a| grid_vec(q).distance_squared(grid_vec(a));
                branch.insert(q, if d(a) < d(b) { a } else { b });
            }
        }
        let mut fit = None;
        'section: for frac in [0.48, 0.25, 0.75, 0.12, 0.9] {
            for turn in 0..8 {
                let angle = std::f64::consts::TAU / 3.;
                let a = turn as f64 * angle / 8.;
                let mut ring = [*base[0]; 6];
                for (i, v) in ring.iter_mut().enumerate() {
                    let theta = a + (i % 3) as f64 * angle;
                    let d = DVec3::new(theta.cos(), 0., theta.sin());
                    let p = DVec3::new(center.x, foot, center.z)
                        + if i < 3 { r * d } else { r * 0.62 * d + DVec3::Y * (height + 0.5 * r) };
                    let orig = **base.iter().min_by(|v, u| {
                        (decode(v) - p).length_squared().total_cmp(&(decode(u) - p).length_squared())
                    })?;
                    *v = Vert { pos: self.grid.encode(p), surface, near: NONE, uv: [0; 2], ..orig };
                }
                let map = |v: &Vert| {
                    if let Some(&pos) = branch.get(&v.pos) {
                        return Vert { pos, ..ring[3] };
                    }
                    if decode(v).y > safe.max((cutoff + decode(&tip).y) * 0.5) {
                        return Vert { pos: tip.pos, ..ring[3] };
                    }
                    let p = decode(v) - center;
                    let n = ((p.z.atan2(p.x) - a) / angle).round() as i32;
                    let at = n.rem_euclid(3) as usize;
                    ring[if decode(v).y < foot + height * frac {
                        at
                    } else if decode(v).y > foot + height * 1.25 {
                        3
                    } else {
                        at + 3
                    }]
                };
                let targets: Vec<Vec<Vert>> = w.iter().map(|c| c.verts.iter().map(map).collect()).collect();
                let m = Mesh::build(
                    w.iter()
                        .zip(&targets)
                        .flat_map(|(c, to)| c.tris.iter().map(move |t| t.map(|i| to[i as usize]))),
                );
                if !(6..=8).contains(&m.tris.len()) || m.verts.len() != 6 {
                    continue;
                }
                let mut edges = [[0; 6]; 6];
                for tri in &m.tris {
                    let [a, b, c] = tri.map(|i| i as usize);
                    for (u, v) in [(a, b), (b, c), (c, a)] {
                        edges[u.min(v)][u.max(v)] += 1;
                    }
                }
                if (0..6).any(|i| {
                    (i + 1..6).any(|j| {
                        let n = edges[i][j];
                        let (a, b) = (&m.verts[i], &m.verts[j]);
                        if a.pos[1] == b.pos[1] { n == 0 || n > 2 } else { n != 0 && n != 2 }
                    })
                }) {
                    continue;
                }
                fit = Some((targets, m));
                break 'section;
            }
        }
        let (targets, m) = fit?;
        let uid = leaf.groups.len();
        let mut trunk = clusterize(&m, f64::INFINITY, self.options.most_points());
        let mut both = top.clusters.clone();
        both.extend(trunk.iter().cloned());
        let coarse = Mesh::build(both.iter().flat_map(|c| c.tris.iter().map(|t| t.map(|i| c.verts[i as usize]))));
        let source: Vec<_> = w.iter().flat_map(|c| c.verts.iter().copied()).collect();
        let gap = self.gap(&source, &coarse);
        // Where both sides fit in a single group and both are within the
        // solid bound, match the stem directly against the complete tree.
        let fine = &mut leaf.groups[g];
        let own = self.far_from(&trunk, w, false).max(gap) + wood_top.own_error;
        let mut joint = fine.clone();
        joint.clusters.extend(w.iter().cloned());
        joint.targets.extend(targets.iter().cloned());
        joint.vanished.extend(&wood_top.vanished);
        let kids: std::collections::BTreeSet<_> =
            joint.clusters.iter().map(|c| c.source).filter(|&v| v != NONE).collect();
        let mut error = fine.error.max(2.0002 * below).max(gap * 1.001 / STRETCH as f32);
        let one = error <= fine.error
            && kids.len() + joint.vanished.len() <= MAX_KIDS
            && crate::pages::crown_fits(&joint, self.surfaces)
            && self.gap(&fine.clusters.iter().flat_map(|c| c.verts.iter().copied()).collect::<Vec<_>>(), &coarse)
                <= error * STRETCH as f32;
        if !one {
            // Also check the wood on its own, including shrinking branches.
            let mut lines = Mesh::default();
            for (c, v) in w.iter().zip(&targets) {
                let start = lines.verts.len() as u32;
                lines.verts.extend(v);
                lines.tris.extend(c.tris.iter().map(|t| t.map(|k| start + k as u32)));
            }
            error = error.max(self.gap(&source, &lines) * 1.001 / STRETCH as f32);
        }
        if error * self.scale > 15.99 {
            return None;
        }
        for c in &mut trunk {
            c.source = uid as u32;
            c.source_sphere = wood_top.sphere;
            c.source_error = error;
            c.own_error = own;
        }
        wood_top.targets = targets;
        wood_top.error = error;
        if !crate::pages::crown_fits(&wood_top, self.surfaces) {
            return None;
        }
        top.own_error = top.own_error.max(own);
        top.sphere = sphere_around(&[top.sphere, wood_top.sphere]);
        top.clusters.extend(trunk);
        top.targets = top.clusters.iter().map(|c| c.verts.clone()).collect();
        if one {
            joint.sphere = top.sphere;
            *fine = joint;
            for c in &mut top.clusters {
                c.source = g as u32;
                c.source_sphere = top.sphere;
                c.own_error = top.own_error;
            }
        } else {
            leaf.groups.push(wood_top);
        }
        leaf.top_group = Some(leaf.groups.len());
        leaf.groups.push(top);
        Some(leaf)
    }

    /// Groups that got simpler, and the clusters of those that didn't.
    #[allow(clippy::type_complexity)]
    fn simplify_all(
        &self,
        pending: Vec<Cluster>,
        step: &Step,
        spread: &Spread,
    ) -> (Vec<(Vec<Cluster>, [f64; 4], Result_)>, Vec<Cluster>) {
        let (puffs, pending): (Vec<_>, Vec<_>) = pending.into_iter().partition(|c| self.surfaces.is_puff(c.surface));
        let (mut done, mut rest) = self.simplify_solid(pending, step, spread);
        // Their size at rest says nothing about what is seen, so they stay as they are until no shader runs. Paint
        // would show the line that they are folded to, so there they end.
        if !step.baked || puffs.is_empty() {
            rest.extend(puffs);
            return (done, rest);
        }
        let shut = shut_ends(&puffs);
        let mut sets = gather(&puffs, group_room(step.tier), step.tier, self.wide(step.error));
        spread.settle(&puffs, &mut sets);
        for set in sets.into_iter().filter(|s| !s.is_empty()) {
            let members: Vec<Cluster> = set.iter().map(|&c| puffs[c as usize].clone()).collect();
            let before = members.iter().map(|c| c.source_error).fold(0.0, f32::max);
            let limit = if step.error.is_finite() { step.error } else { 0.0 };
            let r = Result_ {
                targets: members
                    .iter()
                    .map(|c| c.verts.iter().map(|v| Vert { pos: shut.get(&v.pos).copied().unwrap_or(v.pos), ..*v }).collect())
                    .collect(),
                coarse: vec![],
                error: limit.max(2.0002 * before).max(step.least),
                own_error: members.iter().map(|c| c.own_error).fold(0.0, f32::max),
            };
            done.push((members.clone(), self.sphere(&members.iter().collect::<Vec<_>>()), r));
        }
        (done, rest)
    }

    #[allow(clippy::type_complexity)]
    fn simplify_solid(
        &self,
        pending: Vec<Cluster>,
        step: &Step,
        spread: &Spread,
    ) -> (Vec<(Vec<Cluster>, [f64; 4], Result_)>, Vec<Cluster>) {
        let (loose, pending): (Vec<_>, Vec<_>) =
            pending.into_iter().partition(|c| {
                // Far away the last few leaves join into one mesh with those round them. Else
                // whole groups vanish at once, and take a forest's colour with them.
                !c.leaves.is_empty() && !step.halve && step.tier < REACH_STEP
            });
        // Some room for points that exist only as targets.
        let room = group_room(step.tier);
        // (a group a hair too large takes two pages, and two more for its author's numbers. In a crowded zone every
        // third group of the fine steps was at most a tenth too large)
        let room = if step.tier >= GATHER_STEP { room * 19 / 20 } else if self.options.crowded { room * 9 / 10 } else { room };
        let mut sets = Vec::new();
        let kinds: Vec<[bool; 2]> = pending.iter().map(|c| [self.surfaces.is_bright(c), c.crown]).collect();
        for kind in [[false, false], [false, true], [true, false], [true, true]] {
            let of: Vec<u32> = (0..pending.len() as u32).filter(|&i| kinds[i as usize] == kind).collect();
            if of.is_empty() {
                continue;
            }
            let list: Vec<Cluster> = of.iter().map(|&i| pending[i as usize].clone()).collect();
            let _span = crate::clock::span("gather");
            let found = gather(&list, room, step.tier, self.wide(step.error));
            sets.extend(found.into_iter().map(|s| s.into_iter().map(|i| of[i as usize]).collect::<Vec<u32>>()));
        }
        spread.settle(&pending, &mut sets);
        let locked = shared_places(&pending, &sets);
        let _span = crate::clock::span("groups, on the wall");
        let results: Vec<_> = sets
            .par_iter()
            .map(|set| {
                let members: Vec<&Cluster> = set.iter().map(|&c| &pending[c as usize]).collect();
                let thin = if self.cards { self.thin_cards(&members, &locked, step) } else { None };
                let r = thin.or_else(|| self.simplify_group(&members, &locked, step))?;
                Some((self.sphere(&members), r))
            })
            .collect();
        let mut slots: Vec<Option<Cluster>> = pending.into_iter().map(Some).collect();
        let (mut done, mut rest) = (Vec::new(), Vec::new());
        for (set, r) in sets.into_iter().zip(results) {
            let members = set.into_iter().filter_map(|c| slots[c as usize].take());
            match r {
                Some((sphere, r)) => done.push((members.collect(), sphere, r)),
                None => rest.extend(members),
            }
        }
        if loose.is_empty() {
            return (done, rest);
        }
        // Leaves share nothing, so nothing is locked. Most of their targets are extra
        // points, which need room.
        let mut sets = gather(&loose, group_room(step.tier) * 6 / 10, step.tier, self.wide(step.error));
        spread.settle(&loose, &mut sets);
        let results: Vec<_> = sets
            .par_iter()
            .map(|set| {
                let members: Vec<&Cluster> = set.iter().map(|&c| &loose[c as usize]).collect();
                let r = self.thin_leaves(&members, step)?;
                Some((self.sphere(&members), r))
            })
            .collect();
        let mut slots: Vec<Option<Cluster>> = loose.into_iter().map(Some).collect();
        for (set, r) in sets.into_iter().zip(results) {
            let members = set.into_iter().filter_map(|c| slots[c as usize].take());
            match r {
                Some((sphere, r)) => done.push((members.collect(), sphere, r)),
                None => rest.extend(members),
            }
        }
        (done, rest)
    }

    /// Takes the leaves of a group as many steps on as the error allows.
    fn thin_leaves(&self, members: &[&Cluster], step: &Step) -> Option<Result_> {
        let own = members.iter().map(|c| c.own_error).fold(0.0, f32::max);
        let before = members.iter().map(|c| c.source_error).fold(0.0, f32::max);
        let limit = step.error as f64 / self.grid.step();
        if step.target.is_some() || 2.0 * before > step.error * 1.0001 {
            return None;
        }
        let pieces: Vec<Vec<Piece>> = members.iter().map(|c| c.pieces()).collect();
        let reach = |p: &Piece, m: DVec3| {
            p.verts.iter().map(|v| grid_vec(v.pos).distance(m)).fold(0.0, f64::max)
        };
        // Leaves of one crown at one step move on together, or its area would change.
        let mut kinds: FxHashMap<(u32, u8), f64> = FxHashMap::default();
        for p in pieces.iter().flatten() {
            let r = kinds.entry((p.leaf.plan, p.leaf.step)).or_default();
            *r = r.max(reach(p, p.middle()));
        }
        let next: FxHashMap<(u32, u8), u8> = kinds
            .iter()
            .map(|(&(plan, at), &r)| {
                let steps = &self.surfaces.plans[plan as usize].steps;
                let (_, scale) = steps[at as usize];
                let to = (at as usize + 1..steps.len())
                    .take_while(|&k| match steps[k].0 {
                        // The very last leaves go only when they can't be seen, as large as
                        // they have grown by then, and never just to have fewer groups.
                        0 => limit.is_finite() && r * (steps[k - 1].1 / scale) * 2.0 <= limit,
                        _ => r * (steps[k].1 / scale) <= CARD * limit,
                    })
                    .last();
                ((plan, at), to.map_or(at, |k| k as u8))
            })
            .collect();
        if next.iter().all(|(from, to)| from.1 == *to) {
            return None;
        }
        let mut kept: Vec<Piece> = Vec::new();
        // For each leaf, where its form in `kept` is, or the point it shrinks to.
        let mut ends: Vec<Vec<Result<usize, Vert>>> = Vec::new();
        let mut dropped: Vec<(DVec3, u32, [f64; 6], f64)> = Vec::new();
        for list in &pieces {
            let mut e = Vec::with_capacity(list.len());
            for p in list {
                let to = next[&(p.leaf.plan, p.leaf.step)];
                let steps = &self.surfaces.plans[p.leaf.plan as usize].steps;
                let ((_, was), (keep, is)) = (steps[p.leaf.step as usize], steps[to as usize]);
                let m = p.middle();
                let baked = |v: &Vert| {
                    let s = self.surfaces.joined(v.surface, step.join);
                    if step.baked && s != v.surface {
                        Vert { surface: s, uv: [0; 2], near: NONE, ..*v }
                    } else {
                        *v
                    }
                };
                let at = |p: DVec3| {
                    let max = format::point::COORD_MAX as f64;
                    p.to_array().map(|v| v.round().clamp(0.0, max) as u32)
                };
                if p.leaf.index >= keep {
                    dropped.push((m, p.leaf.plan, mean_look(p), piece_area(p)));
                    e.push(Err(Vert { pos: at(m), ..baked(&p.verts[0]) }));
                    continue;
                }
                let grow = is / was;
                let verts: Vec<Vert> = p
                    .verts
                    .iter()
                    .map(|v| {
                        let q = m + (grid_vec(v.pos) - m) * grow;
                        Vert { pos: at(q), ..baked(v) }
                    })
                    .collect();
                e.push(Ok(kept.len()));
                kept.push(Piece {
                    leaf: crate::mesh::Leaf { step: to, ..p.leaf },
                    verts,
                    tris: p.tris.clone(),
                });
            }
            ends.push(e);
        }
        if step.tier >= GATHER_STEP {
            gather_leaf_looks(&mut kept, &dropped);
        }
        let targets: Vec<Vec<Vert>> = pieces
            .iter()
            .zip(&ends)
            .map(|(list, ends)| {
                let of = |(p, e): (&Piece, &Result<usize, Vert>)| match e {
                    Ok(k) => kept[*k].verts.clone(),
                    Err(v) => vec![*v; p.verts.len()],
                };
                list.iter().zip(ends).flat_map(of).collect()
            })
            .collect();
        let coarse = clusterize_leaves(kept);
        let fine_bytes = members.iter().map(|c| c.bytes()).sum::<usize>();
        let coarse_bytes = coarse.iter().map(Cluster::bytes).sum::<usize>();
        if coarse_bytes * 100 > fine_bytes * 78 {
            return None;
        }
        // A crown is a cloud that keeps its area, so the way one leaf goes isn't its error: how
        // large the leaves look is. They must not be seen from closer than that allows.
        let grown = next.iter().filter(|(from, to)| from.1 != **to).map(|(&(plan, at), &to)| {
            let steps = &self.surfaces.plans[plan as usize].steps;
            let last = if steps[to as usize].0 == 0 { to as usize - 1 } else { to as usize };
            let r = kinds[&(plan, at)] * (steps[last].1 / steps[at as usize].1);
            (r / CARD * self.grid.step()) as f32
        });
        let own_error = grown.fold(own.max(step.error * 0.5), f32::max);
        // The limit may be a hair under twice the last error.
        let error = own_error.max(2.0002 * before).max(step.least).min(step.error).max(2.0 * before);
        Some(Result_ { targets, coarse, error: error.max(own_error), own_error })
    }

    /// One mesh out of clusters, and by cluster which of its points each of theirs is.
    fn one_mesh(&self, members: &[&Cluster], step: &Step) -> (Mesh, Vec<Vec<u32>>) {
        let mut index = FxHashMap::default();
        let mut mesh = Mesh::default();
        let mut places: Vec<Vec<u32>> = Vec::with_capacity(members.len());
        for c in members {
            let ids: Vec<u32> = c
                .verts
                .iter()
                .map(|v| {
                    let mut v = *v;
                    if step.baked {
                        let s = self.surfaces.joined(v.surface, step.join);
                        if s != v.surface {
                            // Asked once, before the point joins with others. After that it is
                            // averaged like the colour.
                            let uv = if self.surfaces.list[v.surface as usize].material == BAKED {
                                v.uv
                            } else {
                                let mut uv = Ground::uv(self.ground, &self.grid, &v);
                                uv[1] = self.surfaces.kept(v.surface);
                                if uv[0] > 0
                                    && let Some(g) = self.ground
                                {
                                    g.tint(&self.grid, &mut v);
                                }
                                uv
                            };
                            v = Vert { surface: s, uv, near: NONE, ..v };
                        }
                    }
                    // What comes out here is one mesh, never loose leaves.
                    v.surface = self.surfaces.solid[v.surface as usize];
                    *index.entry(v).or_insert_with(|| {
                        mesh.verts.push(v);
                        mesh.verts.len() as u32 - 1
                    })
                })
                .collect();
            mesh.tris.extend(c.tris.iter().map(|t| t.map(|v| ids[v as usize])));
            places.push(ids);
        }
        (mesh, places)
    }

    /// Every other card of a bush goes into its neighbour, which grows by as much, so that the bush neither gets thin nor
    /// vanishes at once. Such a bush is a cloud, like a crown of leaves: how far one card moves isn't its error, how large
    /// the cards look is. Its stems, which stand behind them, go where they are half a pixel wide.
    fn thin_cards(&self, members: &[&Cluster], locked: &[u64], step: &Step) -> Option<Result_> {
        let own = members.iter().map(|c| c.own_error).fold(0.0, f32::max);
        let before = members.iter().map(|c| c.source_error).fold(0.0, f32::max);
        if step.target.is_some() || step.halve || step.error * self.scale < THIN_CARDS * 0.999 || 2.0 * before > step.error * 1.0001 {
            return None;
        }
        let (mesh, places) = self.one_mesh(members, step);
        let limit = step.error as f64 / self.grid.step();
        let at = |v: u32| grid_vec(mesh.verts[v as usize].pos);
        let keys: Vec<[u64; 3]> = mesh.tris.iter().map(|t| t.map(|v| pos_key(mesh.verts[v as usize].pos))).collect();
        struct Card {
            points: Vec<u32>,
            tris: Vec<usize>,
            middle: DVec3,
            area: f64,
            reach: f64,
        }
        let (mut cards, mut stems) = (Vec::new(), Vec::new());
        for tris in crate::mesh::hanging(&keys) {
            if tris.iter().any(|&t| keys[t].iter().any(|k| locked.binary_search(k).is_ok())) {
                continue;
            }
            let mut points: Vec<u32> = tris.iter().flat_map(|&t| mesh.tris[t]).collect();
            points.sort_unstable();
            points.dedup();
            let middle = points.iter().map(|&v| at(v)).sum::<DVec3>() / points.len() as f64;
            let reach = points.iter().map(|&v| at(v).distance(middle)).fold(0.0, f64::max);
            let area = tris.iter().map(|&t| mesh.tris[t].map(at)).map(|[a, b, c]| (b - a).cross(c - a).length() / 2.0).sum::<f64>();
            let is_card = tris.len() <= crate::scene::CARD_TRIANGLES;
            if is_card { &mut cards } else { &mut stems }.push(Card { points, tris, middle, area, reach });
        }
        cards.sort_by_cached_key(|c: &Card| (crate::mesh::morton(c.middle), c.points[0]));
        let mut to = mesh.verts.clone();
        let mut gone = vec![false; mesh.tris.len()];
        let (mut widest, mut left) = (0.0f64, Vec::new());
        for pair in cards.as_chunks::<2>().0 {
            let (stays, goes) = if pair[0].area >= pair[1].area { (&pair[0], &pair[1]) } else { (&pair[1], &pair[0]) };
            let grow = ((stays.area + goes.area) / stays.area.max(1e-9)).sqrt();
            // A card may go no further than leaves may: the proof asks for it.
            let far = |v: &u32| at(*v).distance(stays.middle);
            if stays.reach * grow > CARD * limit || goes.points.iter().map(far).fold(0.0, f64::max) > CARD * limit {
                continue;
            }
            left.push(stays.middle);
            widest = widest.max(stays.reach * grow);
            for &v in &stays.points {
                let max = format::point::COORD_MAX as f64;
                to[v as usize].pos = (stays.middle + (at(v) - stays.middle) * grow).to_array().map(|v| v.round().clamp(0.0, max) as u32);
            }
            goes.tris.iter().for_each(|&t| gone[t] = true);
            // Onto a point that is there anyway.
            let end = to[stays.points[0] as usize];
            goes.points.iter().for_each(|&v| to[v as usize] = end);
        }
        // Without its cards one would see its stems.
        let near = cards.first().filter(|_| widest > 0.0)?;
        let end = to[near.points[0] as usize];
        let beside = |v: &u32| left.iter().any(|m| m.distance(at(*v)) <= CARD * limit);
        let slim = |s: &&Card| s.area / (2.0 * s.reach * std::f64::consts::PI) < FAR_FAINT * limit;
        for s in stems.iter().filter(slim).filter(|s| s.points.iter().all(beside)) {
            s.tris.iter().for_each(|&t| gone[t] = true);
            s.points.iter().for_each(|&v| to[v as usize] = end);
        }
        let left = mesh.tris.iter().zip(&gone).filter(|t| !t.1).map(|t| t.0.map(|v| to[v as usize]));
        let coarse = clusterize(&Mesh::build(left), self.wide(step.error), self.options.most_points());
        let bytes = |l: &mut dyn Iterator<Item = usize>| l.sum::<usize>();
        if bytes(&mut coarse.iter().map(Cluster::bytes)) * 100 > bytes(&mut members.iter().map(|c| c.bytes())) * 85 {
            return None;
        }
        let targets = places.iter().map(|ids| ids.iter().map(|&v| to[v as usize]).collect()).collect();
        let own_error = own.max(step.error * 0.5).max((widest / CARD * self.grid.step()) as f32);
        let error = own_error.max(2.0002 * before).max(step.least).min(step.error).max(2.0 * before);
        Some(Result_ { targets, coarse, error: error.max(own_error), own_error })
    }

    fn simplify_group(
        &self,
        members: &[&Cluster],
        locked: &[u64],
        step: &Step,
    ) -> Option<Result_> {
        let (mut mesh, places) = self.one_mesh(members, step);
        mesh.more = self.surfaces.more_of(&mesh.verts);
        mesh.kinds = self.surfaces.kinds_of(&mesh.verts);
        let grid = self.grid.step();
        let own = members.iter().map(|c| c.own_error).fold(0.0, f32::max);
        let before = members.iter().map(|c| c.source_error).fold(0.0, f32::max);
        let target = if step.halve {
            // `aim` out of `of` triangles, and half at most.
            let share = |n: usize| (n / 2).min((n * step.aim).div_ceil(step.of.max(1)).max(8));
            let share = |n: usize| if step.aim > 0 { share(n) } else { n / 2 };
            Some((share(mesh.verts.len()), share(mesh.tris.len())))
        } else {
            step.target
        };
        let nominal = if step.halve { 2.0002 * before } else { step.error };
        // A shape that had to stray further than its step allows still gets some room.
        let budget = (nominal - own).max(if step.aim > 0 { nominal * 0.5 } else { f32::MIN }) as f64 / grid;
        if target.is_none() && (budget <= 0.0 || 2.0 * before > step.error * 1.0001) {
            return None;
        }
        // Only the zone's own shape, only where its light and colour are baked. An error is about a
        // pixel where its step begins to be drawn.
        let fair = if step.baked && step.aim > 0 && !step.halve {
            let corner = |v: u32| grid_vec(mesh.verts[v as usize].pos);
            let area = |t: &[u32; 3]| {
                let [a, b, c] = t.map(corner);
                (b - a).cross(c - a).length() / 2.0
            };
            let error = step.error as f64 / grid;
            (mesh.tris.iter().map(area).sum::<f64>() / (FAIR_PIXELS * error * error)).ceil() as usize
        } else {
            0
        };
        let far = step.error * self.scale;
        let near = far <= NEAR * 1.001;
        // In pixels: what is slimmer than this out there is nobody's care.
        let wide = if far >= FAR_CARE * 0.999 { if self.few { FEW_CARE } else { 2.0 } } else { 0.0 };
        // A hanging plant is mostly strands. Without them a curtain of it covers a seventh less, so it has no step after that of its beads.
        if self.hangs && far >= FAR_CARE * 0.999 {
            return None;
        }
        let beads = self.hangs && step.target.is_none() && far >= HALF_CARE * 0.999;
        let mut goal = Goal {
            budget: budget.max(1e-3),
            color_tolerance: self.options.color_tolerance,
            target,
            enough: 0,
            reach: if step.tier >= REACH_STEP { 0.6 * budget.max(1e-3) } else { 0.0 },
            aim: if step.halve { 0 } else { (mesh.tris.len() * step.aim).div_ceil(step.of.max(1)) },
            fair,
            stretch: if step.tier + 1 == LAST_TIER { LAST_STRETCH } else { STRETCH },
            squares: step.squares.unwrap_or(self.squares),
            whole: step.whole,
            ring: step.whole && self.options.ring,
            own: own as f64 / grid,
            least: (2.0002 * before).max(step.least) as f64 / grid,
            seen: if wide > 0.0 { wide } else if far >= HALF_CARE * 0.999 { 1.0 } else { 0.5 },
            beads: if beads { BEADS } else { 0.0 },
            together: FEW_TOGETHER && wide > 0.0 && self.few,
            carries: wide > 0.0 && self.options.posts,
            carry: !step.whole,
            rough: false,
            // The far record has only so many points for a whole zone. A post that keeps its width there takes them from the land.
            parts: !self.plant && !(self.small && far >= CROWDED * 0.999) && step.target.is_none() && step.error * self.scale <= if self.hidden { HIDDEN } else { OLD_RULES } * 1.001,
            faint: if wide > 0.0 { wide / 1.7 } else { FAINT },
            stays: false,
            near,
            strip: if wide > 0.0 { wide } else if far <= CROWDED * 1.001 { 0.5 } else { 1.0 },
            tells: self.hidden && step.target.is_none() && step.error * self.scale > HIDDEN * 1.001,
            piece: 1.0 / self.options.piece,
        };
        let is_locked = |k| locked.binary_search(&k).is_ok();
        // The far record has a number of points to reach, whatever the error.
        let bound = step.target.is_none();
        let is_held = |k| bound && self.rim.holds(k, nominal);
        let keeps = |k| step.keeps.binary_search(&k).is_ok();
        let span = crate::clock::span("simplify");
        let mut s = simplify_kept(&mesh, &self.surfaces.list, &is_locked, &is_held, &keeps, goal)?;
        // The branches of a tree go where the widest of them is half a pixel. The shape's error can't say so: a branch that is
        // a line now is as near to the first shape as a line can be. While they are seen, they get the care of other slim things.
        let seen = if wide > 0.0 { wide / 1.7 } else { FAR_FAINT };
        let bare = |s: &crate::simplify::Simplified| (s.let_go * grid / seen) as f32;
        if goal.tells && bare(&s) > step.error {
            (goal.tells, goal.parts, goal.near, goal.stays, goal.faint) = (false, true, false, wide == 0.0, seen);
            s = simplify_kept(&mesh, &self.surfaces.list, &is_locked, &is_held, &keeps, goal)?;
        }
        if !step.bodies.0.is_empty() && !members.iter().any(|c| c.crown) {
            self.embody(&mesh, locked, step.bodies, &mut s);
        }
        drop(span);
        let mut verts = mesh.verts.clone();
        for (v, &pos) in verts.iter_mut().zip(&s.pos) {
            v.pos = pos;
        }
        if step.tier >= GATHER_STEP {
            for (i, c) in gathered_looks(&mesh, &s.to).into_iter().enumerate() {
                let v = &mut verts[i];
                let differs = |a: &[u8], b: &[u8]| a.iter().zip(b).any(|(a, b)| a.abs_diff(*b) > 5);
                if let Some((.., ground, kept)) = c
                    && self.surfaces.list[v.surface as usize].material == BAKED
                    && locked.binary_search(&v.key()).is_err()
                {
                    if ground.abs_diff(v.uv[0]) > 80 {
                        v.uv[0] = ground;
                    }
                    if differs(&kept, &format::far::split(v.uv[1])) {
                        v.uv[1] = format::far::join(kept);
                    }
                }
                if let Some((color, light, ..)) = c
                    && locked.binary_search(&v.key()).is_err()
                    && (differs(&color, &v.color) || differs(&light, &v.light))
                {
                    (v.color, v.light) = (color, light);
                }
            }
        }
        let coarse_mesh = Mesh::build(s.tris.iter().map(|t| t.map(|v| verts[v as usize])));
        let crown = members.iter().all(|c| c.crown);
        let coarse = clusterize(&coarse_mesh, self.wide(step.error), self.options.most_points());
        let coarse: Vec<Cluster> = coarse.into_iter().map(|c| Cluster { crown, ..c }).collect();
        let bytes = |l: &mut dyn Iterator<Item = usize>| l.sum::<usize>();
        let fine_bytes = bytes(&mut members.iter().map(|c| c.bytes()));
        let coarse_bytes = bytes(&mut coarse.iter().map(Cluster::bytes));
        // Not worth a page of its own: wait for a larger error. The wood of a tree may save less: its next step is a long way off,
        // since its branches stay while they are seen, and a zone has a thousand of each.
        if target.is_none() && coarse_bytes * 100 > fine_bytes * if self.hidden { 85 } else { 78 } {
            return None;
        }
        let targets: Vec<Vec<Vert>> =
            places.iter().map(|ids| ids.iter().map(|&v| verts[s.to[v as usize] as usize]).collect()).collect();
        if target.is_none() && step.error <= LIT_UNTIL * 1.001 && self.light_jumps(members, &targets, &coarse) {
            return None;
        }
        let moved = (s.error * grid) as f32;
        let own_error = own + moved;
        let mut error = own_error.max(2.0002 * before).max(step.least);
        if wide > 0.0 {
            // A step begins nearer than its budget says. There, too, what goes is that slim, and up to 500 m half as slim.
            error = error.max(bare(&s)).max((2.0 * bare(&s)).min(FAR_CARE / self.scale));
        } else if goal.tells {
            error = error.max(bare(&s));
        } else if beads {
            error = step.error;
        }
        Some(Result_ {
            targets,
            coarse,
            // The limit may be a hair under twice the last error. Halving is for a zone's far
            // end, where the next form takes over at a fixed distance, as in `finish`. A model
            // that has to be halved says how far it really strays.
            error: if step.halve && step.least == 0.0 {
                2.0002 * before
            } else if target.is_none() {
                error.min(step.error).max(2.0 * before)
            } else {
                error
            },
            own_error,
        })
    }
}

/// Where the places of puffs go before they end. One that is folded to next to nothing still has some area at rest,
/// and what has area may not go at once: the shortest side of each such triangle closes. Its length stays.
fn shut_ends(puffs: &[Cluster]) -> FxHashMap<[u32; 3], [u32; 3]> {
    fn end(to: &FxHashMap<[u32; 3], [u32; 3]>, mut p: [u32; 3]) -> [u32; 3] {
        while let Some(&q) = to.get(&p) {
            p = q;
        }
        p
    }
    let mut tris: Vec<[[u32; 3]; 3]> =
        puffs.iter().flat_map(|c| c.tris.iter().map(|t| t.map(|v| c.verts[v as usize].pos))).collect();
    // The same whichever cluster a triangle has come to lie in.
    tris.iter_mut().for_each(|t| t.sort_unstable());
    tris.sort_unstable();
    let mut to = FxHashMap::default();
    for t in tris {
        let [a, b, c] = t.map(|p| end(&to, p));
        if a == b || b == c || c == a {
            continue;
        }
        let long = |s: &([u32; 3], [u32; 3])| (0..3).map(|k| (s.0[k] as i64 - s.1[k] as i64).pow(2)).sum::<i64>();
        let sides = [(a, b), (b, c), (a, c)];
        if let Some((p, q)) = sides.into_iter().min_by_key(|s| (long(s), *s)) {
            to.insert(p.max(q), p.min(q));
        }
    }
    to.keys().map(|&p| (p, end(&to, p))).collect()
}

/// A sphere around another and those of some groups.
fn around(sphere: [f64; 4], list: &[usize], groups: &[GroupOut]) -> [f64; 4] {
    if list.is_empty() {
        return sphere;
    }
    let mut all = vec![sphere];
    all.extend(list.iter().map(|&o| groups[o].sphere));
    let mut s = sphere_around(&all);
    s[3] = s[3] * 1.00001 + 1e-3;
    s
}

fn piece_area(p: &Piece) -> f64 {
    let at = |v: u8| grid_vec(p.verts[v as usize].pos);
    p.tris.iter().map(|t| (at(t[1]) - at(t[0])).cross(at(t[2]) - at(t[0])).length()).sum()
}

/// Mean colour, glow and light of a leaf: squares of the stored colour, which is a root.
fn mean_look(p: &Piece) -> [f64; 6] {
    let mut s = [0.0; 6];
    for v in &p.verts {
        for k in 0..4 {
            s[k] += (v.color[k] as f64).powi(2);
        }
        s[4] += v.light[0] as f64;
        s[5] += v.light[1] as f64;
    }
    s.map(|v| v / p.verts.len() as f64)
}

/// Leaves that stay take on the look of the leaves near them that go.
fn gather_leaf_looks(kept: &mut [Piece], dropped: &[(DVec3, u32, [f64; 6], f64)]) {
    let middles: Vec<DVec3> = kept.iter().map(Piece::middle).collect();
    let mut sums: Vec<([f64; 6], f64)> = kept
        .iter()
        .map(|p| {
            let a = piece_area(p).max(1.0);
            (mean_look(p).map(|v| v * a), a)
        })
        .collect();
    for (m, plan, look, area) in dropped {
        let near = (0..kept.len())
            .filter(|&k| kept[k].leaf.plan == *plan)
            .min_by(|&a, &b| middles[a].distance(*m).total_cmp(&middles[b].distance(*m)));
        if let Some(k) = near {
            for (s, v) in sums[k].0.iter_mut().zip(look) {
                *s += v * area;
            }
            sums[k].1 += area;
        }
    }
    for (p, (sum, area)) in kept.iter_mut().zip(sums) {
        let old = mean_look(p);
        let new = sum.map(|v| v / area);
        for v in &mut p.verts {
            for k in 0..4 {
                let c = (v.color[k] as f64).powi(2) + new[k] - old[k];
                v.color[k] = c.max(0.0).sqrt().round().min(255.0) as u8;
            }
            for k in 0..2 {
                let l = v.light[k] as f64 + new[4 + k] - old[4 + k];
                v.light[k] = l.round().clamp(0.0, 255.0) as u8;
            }
        }
    }
}

/// Places used by more than one of the sets, in order.
fn shared_places(clusters: &[Cluster], sets: &[Vec<u32>]) -> Vec<u64> {
    let mut list: Vec<(u64, u32)> = sets
        .par_iter()
        .enumerate()
        .flat_map_iter(|(i, set)| {
            let verts = set.iter().flat_map(|&c| &clusters[c as usize].verts);
            verts.map(move |v| (v.key(), i as u32))
        })
        .collect();
    list.par_sort_unstable();
    list.dedup();
    list.chunk_by(|a, b| a.0 == b.0).filter(|r| r.len() > 1).map(|r| r[0].0).collect()
}

/// A number to its first five bits. How many triangles a zone has decides how many each group may keep, and one more in
/// some corner shouldn't make every group anew.
fn about(n: usize) -> usize {
    let step = 1usize << n.max(1).ilog2().saturating_sub(4);
    (n + step / 2) / step * step
}

fn count(clusters: &[Cluster]) -> usize {
    clusters.iter().map(|c| c.tris.len()).sum()
}
