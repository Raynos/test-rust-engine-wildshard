//! Whether each thing of a zone is still whole at every distance: a score by number, worst first.
//!
//! A thing is what hangs together at the finest step: a lamp, a tree, a hut; of what is larger, a cell of 8 m. It is
//! drawn as an outline from three sides at twelve distances, once from the finest step, which is the source to within
//! 2 mm, and once with the steps the engine itself has there (`format::lod`, settled, at 1,964 rows and 60 degrees).
//! A thing may get coarser. It may not break: what counts most is outline that is gone while its ends stay, and pieces
//! that hang free. Land, walls of rock and water are lists of their own.
//!
//! The wood of a tree is looked at together with its leaves: what they hide in the source isn't missed. Whatever else
//! is red is looked at a second time, finer and with all that stands beside it and in front of it. What is cut out of a
//! picture hides nothing here, so what stands behind that can score worse than it looks. The rock behind a post doesn't
//! stand for the post: a surface counts where the source has the thing, or where it's nearer to it than to anything
//! else. How things slide from step to step isn't looked at.

use crate::bvh::Bvh;
use format::lod::{K_OVER_LIMIT, distance};
use format::types::{Group, cluster_flags, group_flags};
use format::zone::half;
use format::{NONE, Page, Shard, page_kind};
use glam::{Affine3A, IVec3, Quat, Vec2, Vec3};
use rayon::prelude::*;
use rustc_hash::FxHashMap;
use serde::Serialize;

/// Pixels to a metre at a metre: 1,964 rows at 60 degrees.
pub const FOCAL: f32 = 1701.0;
pub const DISTANCES: usize = 12;
/// Samples to a pixel each way, unless the thing is so near that the picture would get larger than `WIDEST`.
const SAMPLES: f32 = 3.0;
const WIDEST: f32 = 576.0;
/// The same for the second look at what is red: with less than a sample to a pixel thin things seem torn.
const FINEST: f32 = 1600.0;
/// Metres: what lies closer together is in one plane.
const ONE_PLANE: f32 = 0.005;
/// Metres: a hand's width. What is no further behind counts as in sight.
const HAND: f32 = 0.1;
/// Pixels: how far a border between two colours may move, which is a little more than a step may stray.
const MOVED: f32 = 2.0;
/// Of 255: what is less off isn't another colour.
const OFF: f32 = 24.0;
/// Metres: what is larger is looked at by cells of `CELL`.
const LARGE: f32 = 12.0;
const CELL: f32 = 8.0;
/// Metres: one piece that is larger is land, rock or water.
const LAND: f32 = 60.0;
/// Errors that a shape may stray and still be taken for a part of the thing. The cook allows two and a half.
const REACH: f32 = 2.5;
/// Pixels round a place that are looked at together. An error is 1.7, so an edge may move that far.
const ROUND: f32 = 2.5;
/// Of the outline round a place, so much has to be left, or the place counts as gone.
const LEFT: f32 = 1.0 / 3.0;
/// From this score on a thing is broken for everybody to see.
pub const RED: f32 = 25.0;
/// Of things that look alike, so many are looked at.
const ALIKE: usize = 6;

type Tri = [Vec3; 3];
type Colors = [[u8; 4]; 3];

struct Part {
    group: u32,
    source: u32,
    flags: u32,
    leaves: bool,
    lo: Vec3,
    hi: Vec3,
    tris: Vec<Tri>,
    colors: Vec<Colors>,
}

/// The leaves that stand where a thing stands. What they hide in the source isn't missed.
struct Veil {
    model: u32,
    batch: u32,
    gone: f32,
    /// From the leaves' metres to the thing's.
    to: Affine3A,
    tris: Vec<Tri>,
    colors: Vec<Colors>,
    near: Bvh,
}

#[derive(Clone, Copy)]
struct Copy {
    model: u32,
    batch: u32,
    to: Affine3A,
    size: f32,
    gone: f32,
}

/// A zone file as the engine draws it.
pub struct Zone {
    groups: Vec<Group>,
    models: Vec<Vec<Part>>,
    copies: Vec<Copy>,
    /// Leaves out this share of all coarser clusters, to see that the score notices.
    pub break_one_in: u32,
    /// Everything gets the second look: slow, to prove that nothing is missed otherwise.
    pub all: bool,
    /// So many of the things that are well at the first look get the second all the same.
    pub check: usize,
    /// If there are any: only the things whose middle is at one of these places.
    pub at: Vec<Vec3>,
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Hash, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub enum List {
    Things,
    Crowns,
    Land,
    Water,
}

/// What one look from one side says. Shares are of the source's outline, lengths in pixels at 1,964 rows.
#[derive(Clone, Copy, Debug, Default, Serialize)]
pub struct Look {
    pub distance: f32,
    pub score: f32,
    pub lost: f32,
    pub added: f32,
    /// Pieces that hang free and don't in the source.
    pub loose: u32,
    /// How much of the outline they are.
    pub adrift: f32,
    /// The largest stretch that is gone: how long, and how wide the source is there.
    pub gap: f32,
    pub width: f32,
    /// Difference of the mean colours of the common outline, of 255.
    pub color: f32,
    /// Of a model, the best seen patch of a wrong colour: how good it is to see, 0 to 1, how long it is, and how far
    /// off, of 255. It's a list of its own and not in the score, whose `color` is of the whole outline.
    pub patched: f32,
    pub patch: f32,
    pub patch_off: f32,
    pub angle: u8,
    /// The coarsest step drawn, by its group.
    pub tier: u8,
    pub group: u32,
}

#[derive(Clone, Debug, Serialize)]
pub struct Row {
    pub list: List,
    /// Things that look alike have the same number here.
    pub like: u32,
    /// 0 for the zone's own shape.
    pub model: u32,
    /// How often it stands in the zone, or things that look like it.
    pub count: u32,
    pub at: [f32; 3],
    pub size: [f32; 3],
    pub longest: f32,
    /// Triangles at the finest step.
    pub triangles: u32,
    /// Metres: how wide the source is where it is worst.
    pub width_m: f32,
    pub worst: Look,
    /// The worst side at each distance.
    pub looks: Vec<Look>,
}

impl Zone {
    pub fn read(file: &[u8]) -> Result<Self, String> {
        let say = |e| format!("{e:?}");
        let s = Shard::parse(file).map_err(say)?;
        let raw = s.decode_all_pages().map_err(say)?;
        let mut words = vec![0u128; raw.len().div_ceil(16)];
        bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..raw.len()].copy_from_slice(&raw);
        let bytes: &[u8] = bytemuck::cast_slice(&words);
        let groups: Vec<Group> = s.tables.groups.iter().copied().collect();
        let mut models: Vec<Vec<Part>> = (0..s.tables.models.len()).map(|_| vec![]).collect();
        let mut copies = vec![];
        for (i, e) in s.tables.pages.iter().enumerate() {
            let b = &bytes[i * format::PAGE_SIZE..][..format::PAGE_SIZE];
            if e.kind == page_kind::INSTANCES {
                let (runs, list) = Page::parse_instances(b).map_err(say)?;
                for r in runs {
                    for c in &list[r.first as usize..][..r.count as usize] {
                        let [x, y, z] = c.rot.map(|v| v as f32 / 32767.0);
                        let turn = Quat::from_xyzw(x, y, z, (1.0 - x * x - y * y - z * z).max(0.0).sqrt());
                        let size = Vec3::from(c.scale.map(half::decode));
                        copies.push(Copy {
                            model: r.model as u32,
                            batch: e.first_group,
                            to: Affine3A::from_scale_rotation_translation(size, turn, c.pos.into()),
                            size: size.max_element(),
                            gone: r.gone_at,
                        });
                    }
                }
            }
            if e.kind != page_kind::GEOMETRY {
                continue;
            }
            let p = Page::parse(b).map_err(say)?;
            for c in p.clusters {
                let g = &groups[c.group as usize];
                let scale = 2f32.powi(-(c.grid_log2 as i32));
                let point = |v: u8| &p.points[c.first_point as usize + v as usize];
                let at = |v: u8| Vec3::from(c.origin) + Vec3::from(point(v).pos().map(|v| v as f32)) * scale;
                let list = &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize];
                let tris: Vec<Tri> = list.iter().map(|t| [at(t[0]), at(t[1]), at(t[2])]).collect();
                let (lo, hi) = bounds(&tris);
                models[g.model as usize].push(Part {
                    group: c.group,
                    source: c.source,
                    flags: c.flags,
                    leaves: c.flags & cluster_flags::LOOSE != 0 || g.flags & group_flags::LEAVES != 0,
                    lo,
                    hi,
                    colors: list.iter().map(|t| [t[0], t[1], t[2]].map(|v| point(v).color())).collect(),
                    tris,
                });
            }
        }
        Ok(Self { groups, models, copies, break_one_in: 0, all: false, check: 0, at: vec![] })
    }

    /// Whether a group is drawn, seen from `eye` in the metres of its model. The way to its ball and its error grow
    /// alike with a copy, so that its size falls out.
    fn drawn(&self, group: u32, eye: Vec3) -> bool {
        let g = &self.groups[group as usize];
        distance(g.sphere, eye.to_array()) < g.error * K_OVER_LIMIT
    }

    fn shown(&self, p: &Part, eye: Vec3) -> bool {
        let there = self.drawn(p.group, eye) && (p.source == NONE || !self.drawn(p.source, eye));
        there
            && !(self.break_one_in > 0
                && p.source != NONE
                && mix(p.group ^ p.tris.len() as u32 ^ p.lo.x.to_bits()).is_multiple_of(self.break_one_in))
    }
}

fn mix(v: u32) -> u32 {
    let v = (v ^ (v >> 16)).wrapping_mul(0x045d_9f3b);
    let v = (v ^ (v >> 16)).wrapping_mul(0x045d_9f3b);
    v ^ (v >> 16)
}

fn bounds(tris: &[Tri]) -> (Vec3, Vec3) {
    tris.iter().flatten().fold((Vec3::MAX, Vec3::MIN), |b, p| (b.0.min(*p), b.1.max(*p)))
}

/// One thing to look at, in the metres of the zone, or of its model if it is a model.
struct Thing {
    list: List,
    model: u32,
    count: u32,
    size: f32,
    /// A copy that the zone's own shape takes over from this batch.
    batch: Option<u32>,
    /// Which of the zone's copies it is then.
    place: Option<(u32, Affine3A)>,
    gone: f32,
    /// Only a tree's wood has some.
    veils: Vec<Veil>,
    tris: Vec<Tri>,
    colors: Vec<Colors>,
    /// The piece of the zone's own shape that it is, or is cut from.
    owner: u32,
    /// Alike things have one number.
    like: u32,
    /// Only what is inside counts.
    lo: Vec3,
    hi: Vec3,
    cut: bool,
}

/// What hangs together: a number for each triangle, and how many numbers.
fn pieces(tris: &[Tri]) -> (Vec<u32>, usize) {
    let mut ids: FxHashMap<IVec3, u32> = FxHashMap::default();
    let mut up: Vec<u32> = vec![];
    fn top(up: &mut [u32], mut a: u32) -> u32 {
        while up[a as usize] != a {
            up[a as usize] = up[up[a as usize] as usize];
            a = up[a as usize];
        }
        a
    }
    let first: Vec<u32> = tris
        .iter()
        .map(|t| {
            let k = t.map(|p| {
                *ids.entry((p * 256.0).round().as_ivec3()).or_insert_with(|| {
                    up.push(up.len() as u32);
                    up.len() as u32 - 1
                })
            });
            let r = k.map(|k| top(&mut up, k));
            up[r[1] as usize] = r[0];
            let c = top(&mut up, r[2]);
            up[c as usize] = r[0];
            k[0]
        })
        .collect();
    let mut names = FxHashMap::default();
    let out = first
        .iter()
        .map(|&k| {
            let r = top(&mut up, k);
            let n = names.len() as u32;
            *names.entry(r).or_insert(n)
        })
        .collect();
    (out, names.len())
}

/// The finest step of the zone's own shape, and which thing each of its triangles belongs to.
struct Whole {
    tree: Bvh,
    tris: Vec<Tri>,
    colors: Vec<Colors>,
    owner: Vec<u32>,
    /// By triangle: whether it hides what is behind it, for certain.
    solid: Vec<bool>,
    /// The triangles in each cube of `BLOCK` metres, and those that are in too many.
    blocks: FxHashMap<IVec3, Vec<u32>>,
    large: Vec<u32>,
    /// The boxes of the zone's copies, in their order.
    copies: Vec<(Vec3, Vec3)>,
}
const BLOCK: f32 = 4.0;

fn apart(a: (Vec3, Vec3), b: (Vec3, Vec3)) -> bool {
    a.0.cmpgt(b.1).any() || a.1.cmplt(b.0).any()
}

impl Whole {
    /// `clear`: by owner, whether one can see through it.
    fn new(z: &Zone, tris: Vec<Tri>, colors: Vec<Colors>, owner: Vec<u32>, clear: &[bool], solid: Vec<bool>) -> Self {
        let (mut blocks, mut large) = (FxHashMap::<IVec3, Vec<u32>>::default(), vec![]);
        for (i, t) in tris.iter().enumerate().filter(|t| !clear[owner[t.0] as usize]) {
            let (a, b) = bounds(std::slice::from_ref(t));
            let (a, b) = ((a / BLOCK).floor().as_ivec3(), (b / BLOCK).floor().as_ivec3());
            if (b - a + 1).as_vec3().element_product() > 64.0 {
                large.push(i as u32);
                continue;
            }
            for x in a.x..=b.x {
                for y in a.y..=b.y {
                    (a.z..=b.z).for_each(|z| blocks.entry(IVec3::new(x, y, z)).or_default().push(i as u32));
                }
            }
        }
        let boxes: Vec<_> = z.models.iter().map(|m| bounds(&finest(m).0)).collect();
        let place = |c: &Copy| {
            let (lo, hi) = boxes[c.model as usize];
            let ends = (0..8).map(|i| {
                c.to.transform_point3(Vec3::select(glam::BVec3::new(i & 1 != 0, i & 2 != 0, i & 4 != 0), hi, lo))
            });
            ends.fold((Vec3::MAX, Vec3::MIN), |b, p| (b.0.min(p), b.1.max(p)))
        };
        let copies = z.copies.iter().map(place).collect();
        Self { tree: Bvh::new(&tris), tris, colors, owner, solid, blocks, large, copies }
    }

    /// What stands in a box besides one thing, in the source, and whether it hides what is behind it. Through water and
    /// glass one can see: they are left out.
    fn beside<'a>(&'a self, z: &'a Zone, box_: (Vec3, Vec3), but: &Thing) -> Vec<(Tri, &'a Colors, bool)> {
        let (a, b) = ((box_.0 / BLOCK).floor().as_ivec3(), (box_.1 / BLOCK).floor().as_ivec3());
        let mut list = self.large.clone();
        for x in a.x..=b.x {
            for y in a.y..=b.y {
                let line = (a.z..=b.z).filter_map(|z| self.blocks.get(&IVec3::new(x, y, z)));
                line.for_each(|l| list.extend(l));
            }
        }
        list.sort_unstable();
        list.dedup();
        let list = list.into_iter().map(|i| i as usize).filter(|&i| self.owner[i] != but.owner);
        let mut out: Vec<_> = list.map(|i| (self.tris[i], &self.colors[i], self.solid[i])).collect();
        for (c, _) in z.copies.iter().zip(&self.copies).filter(|c| !apart(*c.1, box_)) {
            if but.place == Some((c.model, c.to)) {
                continue;
            }
            for p in z.models[c.model as usize].iter().filter(|p| p.source == NONE && !see_through(p)) {
                let tris = p.tris.iter().map(|t| t.map(|p| c.to.transform_point3(p)));
                out.extend(tris.zip(&p.colors).map(|(t, paint)| (t, paint, solid(p))));
            }
        }
        out
    }

    /// All that hides something in a box, as the engine draws it for an eye.
    fn front<'a>(&'a self, z: &'a Zone, box_: (Vec3, Vec3), eye: Vec3) -> Drawn<'a> {
        let mut out = vec![];
        for p in z.models[0].iter().filter(|p| solid(p) && !apart((p.lo, p.hi), box_) && z.shown(p, eye)) {
            out.extend(p.tris.iter().copied().zip(&p.colors));
        }
        // Once its batch isn't drawn any more, the zone's own shape has a copy.
        let there = |c: &(&Copy, &(Vec3, Vec3))| !apart(*c.1, box_) && z.drawn(c.0.batch, eye);
        for (c, _) in z.copies.iter().zip(&self.copies).filter(there) {
            let from = c.to.inverse().transform_point3(eye);
            for p in z.models[c.model as usize].iter().filter(|p| solid(p) && z.shown(p, from)) {
                out.extend(p.tris.iter().map(|t| t.map(|p| c.to.transform_point3(p))).zip(&p.colors));
            }
        }
        out
    }
}

fn things(z: &Zone) -> (Vec<Thing>, Whole) {
    let mut out: Vec<Thing> = vec![];
    let (mut whole, mut paints, mut owner, mut clear, mut firm, mut like) =
        (Vec::<Tri>::new(), Vec::<Colors>::new(), Vec::<u32>::new(), vec![], vec![], z.models.len() as u32);
    // Models: each once, as large as most of its copies are. Then a few of its copies, for what the zone's own
    // shape makes of them.
    let mut of: FxHashMap<u32, Vec<&Copy>> = FxHashMap::default();
    z.copies.iter().for_each(|c| of.entry(c.model).or_default().push(c));
    let mut same = FxHashMap::<(usize, IVec3), u32>::default();
    // As the cook tells a tree's wood: it stands wherever loose leaves stand. A thing that stands only once doesn't
    // count, or a whole village would pair up with its leaves.
    let place = |c: &Copy| c.to.translation.to_array().map(f32::to_bits);
    let mut crowns: FxHashMap<[u32; 3], Vec<&Copy>> = FxHashMap::default();
    let leafy: Vec<bool> = z.models.iter().map(|m| finest(m).3).collect();
    for c in z.copies.iter().filter(|c| leafy[c.model as usize] && of[&c.model].len() > 1) {
        crowns.entry(place(c)).or_default().push(c);
    }
    let veils = |c: &Copy, back: Affine3A| -> Vec<Veil> {
        let list = crowns.get(&place(c)).map_or(&[][..], |l| l);
        list.iter()
            .map(|l| {
                let to = back * l.to;
                // What is cut out of a picture has holes, so it hides nothing for certain.
                let parts = z.models[l.model as usize].iter().filter(|p| p.source == NONE && hides(p));
                let tris: Vec<Tri> =
                    parts.clone().flat_map(|p| &p.tris).map(|t| t.map(|p| to.transform_point3(p))).collect();
                let colors = parts.flat_map(|p| p.colors.iter().copied()).collect();
                Veil { model: l.model, batch: l.batch, gone: l.gone, to, near: Bvh::new(&tris), tris, colors }
            })
            .filter(|v| !v.tris.is_empty())
            .collect()
    };
    for (m, parts) in z.models.iter().enumerate().skip(1) {
        let Some(list) = of.get(&(m as u32)) else { continue };
        let (tris, colors, see, leaves) = finest(parts);
        if tris.is_empty() {
            continue;
        }
        let (lo, hi) = bounds(&tris);
        let twin = *same.entry((tris.len(), ((hi - lo) * 50.0).round().as_ivec3())).or_insert(m as u32);
        let kind = if see {
            List::Water
        } else if leaves {
            List::Crowns
        } else {
            List::Things
        };
        let mut sizes: Vec<f32> = list.iter().map(|c| c.size).collect();
        sizes.sort_unstable_by(f32::total_cmp);
        let gone = list.iter().map(|c| c.gone).fold(0.0, f32::max);
        let (lo, hi) = bounds(&tris);
        let under = list.iter().filter(|c| crowns.contains_key(&place(c))).count();
        let wood = kind == List::Things && list.len() > 1 && under * 10 >= list.len() * 9;
        let of_wood = |c: &Copy, back: Affine3A| if wood { veils(c, back) } else { vec![] };
        let first = list.iter().find(|c| crowns.contains_key(&place(c))).unwrap_or(&list[0]);
        let veils = of_wood(first, first.to.inverse());
        out.push(Thing {
            list: kind,
            model: m as u32,
            count: list.len() as u32,
            size: sizes[sizes.len() / 2],
            batch: None,
            place: None,
            gone,
            veils,
            tris: tris.clone(),
            colors: colors.clone(),
            owner: NONE,
            like: twin,
            lo,
            hi,
            cut: false,
        });
        if gone > 0.0 {
            // Nothing takes over.
            continue;
        }
        for k in 0..ALIKE.min(list.len()) {
            let c = list[k * list.len() / ALIKE.min(list.len())];
            let tris: Vec<Tri> = tris.iter().map(|t| t.map(|p| c.to.transform_point3(p))).collect();
            let (lo, hi) = bounds(&tris);
            let veils = of_wood(c, Affine3A::IDENTITY);
            out.push(Thing {
                list: kind,
                model: m as u32,
                count: list.len() as u32,
                size: 1.0,
                batch: Some(c.batch),
                place: Some((c.model, c.to)),
                gone: 0.0,
                veils,
                tris,
                colors: colors.clone(),
                owner: NONE,
                like: twin,
                lo,
                hi,
                cut: false,
            });
        }
    }
    // The zone's own shape, by what hangs together.
    for (leaves, see) in [(false, false), (true, false), (false, true)] {
        let of_it: Vec<&Part> = z.models[0]
            .iter()
            .filter(|p| p.source == NONE && see == see_through(p) && (see || p.leaves == leaves))
            .collect();
        let tris: Vec<Tri> = of_it.iter().flat_map(|p| p.tris.iter().copied()).collect();
        let colors: Vec<Colors> = of_it.iter().flat_map(|p| p.colors.iter().copied()).collect();
        let hiding: Vec<bool> = of_it.iter().flat_map(|p| p.tris.iter().map(|_| solid(p))).collect();
        let (piece, n) = pieces(&tris);
        let mut boxes = vec![(Vec3::MAX, Vec3::MIN); n];
        for (t, &k) in tris.iter().zip(&piece) {
            let b = &mut boxes[k as usize];
            t.iter().for_each(|p| *b = (b.0.min(*p), b.1.max(*p)));
        }
        let home = together(&boxes);
        let mut lists: FxHashMap<u32, Vec<u32>> = FxHashMap::default();
        piece.iter().enumerate().for_each(|(t, &k)| lists.entry(home[k as usize]).or_default().push(t as u32));
        let mut lists: Vec<_> = lists.into_iter().collect();
        lists.sort_unstable_by_key(|l| l.0);
        let mut alike: FxHashMap<(usize, IVec3), Vec<Thing>> = FxHashMap::default();
        for (_, list) in lists {
            let own: Vec<Tri> = list.iter().map(|&t| tris[t as usize]).collect();
            let paint: Vec<Colors> = list.iter().map(|&t| colors[t as usize]).collect();
            let (lo, hi) = bounds(&own);
            let (long, lo_all) = ((hi - lo).max_element(), lo);
            let kind = if see {
                List::Water
            } else if long > LAND {
                List::Land
            } else if leaves {
                List::Crowns
            } else {
                List::Things
            };
            let name = clear.len() as u32;
            whole.extend(&own);
            paints.extend(&paint);
            owner.resize(whole.len(), name);
            clear.push(see);
            firm.extend(list.iter().map(|&t| hiding[t as usize]));
            let thing = |tris, colors, lo, hi, cut| Thing {
                list: kind,
                model: 0,
                count: 1,
                size: 1.0,
                batch: None,
                place: None,
                gone: 0.0,
                veils: vec![],
                tris,
                colors,
                owner: name,
                like: 0,
                lo,
                hi,
                cut,
            };
            if long <= LARGE {
                let mut dims = ((hi - lo) * 10.0).round().as_ivec3();
                if dims.x > dims.z {
                    // Turned by a quarter.
                    dims = IVec3::new(dims.z, dims.y, dims.x);
                }
                alike.entry((own.len(), dims)).or_default().push(thing(own, paint, lo, hi, false));
                continue;
            }
            let mut cells: FxHashMap<IVec3, Vec<u32>> = FxHashMap::default();
            for (i, t) in own.iter().enumerate() {
                let (a, b) = bounds(std::slice::from_ref(t));
                let (a, b) = ((a / CELL).floor().as_ivec3(), (b / CELL).floor().as_ivec3());
                if (b - a).max_element() > 40 {
                    // One triangle of over 300 m: sea or sky.
                    continue;
                }
                // Land is cut into columns: it may move up and down by an error, and has to stay in its cell.
                let (a, b) = if kind == List::Land { (a.with_y(0), b.with_y(0)) } else { (a, b) };
                for x in a.x..=b.x {
                    for y in a.y..=b.y {
                        for w in a.z..=b.z {
                            cells.entry(IVec3::new(x, y, w)).or_default().push(i as u32);
                        }
                    }
                }
            }
            let mut cells: Vec<_> = cells.into_iter().collect();
            cells.sort_unstable_by_key(|c| c.0.to_array());
            // Land is large and all alike: every fourth cell is enough to find what is torn.
            let step = if kind == List::Land && cells.len() > 4000 { 4 } else { 1 };
            for (c, list) in cells.into_iter().step_by(step) {
                let mut lo = c.as_vec3() * CELL;
                let mut top = lo + CELL;
                if kind == List::Land {
                    let own: Vec<Vec3> = list.iter().flat_map(|&t| own[t as usize]).collect();
                    lo.y = own.iter().map(|p| p.y).fold(f32::MAX, f32::min).max(lo_all.y);
                    top.y = own.iter().map(|p| p.y).fold(f32::MIN, f32::max);
                }
                let tris = list.iter().map(|&t| own[t as usize]).collect();
                like += 1;
                out.push(Thing {
                    like,
                    ..thing(tris, list.iter().map(|&t| paint[t as usize]).collect(), lo, top, true)
                });
            }
        }
        for (_, mut list) in alike {
            like += 1;
            let n = list.len();
            let keep = ALIKE.max(if n <= 64 { n } else { 0 }).min(n);
            for k in (0..keep).rev() {
                let mut t = list.swap_remove(k * n / keep);
                (t.count, t.like) = (n as u32, like);
                out.push(t);
            }
        }
    }
    (out, Whole::new(z, whole, paints, owner, &clear, firm))
}

fn hides(p: &Part) -> bool {
    p.leaves && !see_through(p) && p.flags & cluster_flags::MASK == 0
}

/// Whether it hides for certain what is behind it.
fn solid(p: &Part) -> bool {
    !see_through(p) && p.flags & cluster_flags::MASK == 0
}

fn see_through(p: &Part) -> bool {
    p.flags & (cluster_flags::BLEND | cluster_flags::ADD) != 0
}

fn finest(parts: &[Part]) -> (Vec<Tri>, Vec<Colors>, bool, bool) {
    let list: Vec<&Part> = parts.iter().filter(|p| p.source == NONE).collect();
    let n = |f: &dyn Fn(&Part) -> bool| list.iter().filter(|p| f(p)).map(|p| p.tris.len()).sum::<usize>();
    let all = n(&|_| true);
    (
        list.iter().flat_map(|p| p.tris.iter().copied()).collect(),
        list.iter().flat_map(|p| p.colors.iter().copied()).collect(),
        n(&see_through) * 2 > all,
        n(&|p| p.leaves) * 2 > all,
    )
}

/// Pieces whose boxes touch belong to one thing, as long as that doesn't get large.
fn together(boxes: &[(Vec3, Vec3)]) -> Vec<u32> {
    let near = Vec3::splat(0.03);
    let mut cells: FxHashMap<IVec3, Vec<u32>> = FxHashMap::default();
    for (i, b) in boxes.iter().enumerate() {
        if (b.1 - b.0).max_element() > LARGE {
            continue;
        }
        let (a, c) = (((b.0 - near) / 4.0).floor().as_ivec3(), ((b.1 + near) / 4.0).floor().as_ivec3());
        for x in a.x..=c.x {
            for y in a.y..=c.y {
                for z in a.z..=c.z {
                    cells.entry(IVec3::new(x, y, z)).or_default().push(i as u32);
                }
            }
        }
    }
    let mut up: Vec<u32> = (0..boxes.len() as u32).collect();
    let mut all = boxes.to_vec();
    let mut keys: Vec<_> = cells.into_iter().collect();
    keys.sort_unstable_by_key(|k| k.0.to_array());
    for (_, list) in keys {
        for (n, &a) in list.iter().enumerate() {
            for &b in &list[n + 1..] {
                let (p, q) = (&boxes[a as usize], &boxes[b as usize]);
                if (p.0 - near).cmpgt(q.1).any() || (q.0 - near).cmpgt(p.1).any() {
                    continue;
                }
                let root = |mut a: u32| {
                    while up[a as usize] != a {
                        a = up[a as usize];
                    }
                    a
                };
                let (r, s) = (root(a), root(b));
                if r == s {
                    continue;
                }
                let sum = (all[r as usize].0.min(all[s as usize].0), all[r as usize].1.max(all[s as usize].1));
                if (sum.1 - sum.0).max_element() <= LARGE {
                    let (r, s) = (r.min(s), r.max(s));
                    up[s as usize] = r;
                    all[r as usize] = sum;
                }
            }
        }
    }
    (0..boxes.len() as u32)
        .map(|mut a| {
            while up[a as usize] != a {
                a = up[a as usize];
            }
            a
        })
        .collect()
}

/// A picture of what covers what, with the colour of the nearest.
#[derive(Clone)]
struct Mask {
    w: usize,
    h: usize,
    depth: Vec<f32>,
    color: Vec<[f32; 3]>,
}

struct View {
    right: Vec3,
    up: Vec3,
    /// From the thing to the eye.
    back: Vec3,
    corner: Vec2,
    scale: f32,
    w: usize,
    h: usize,
}

fn mixed(c: &Colors, by: [f32; 3]) -> [f32; 3] {
    [0, 1, 2].map(|k| (0..3).map(|v| c[v][k] as f32 * by[v]).sum())
}

impl View {
    fn new(angle: usize, lo: Vec3, hi: Vec3, scale: f32) -> Self {
        // From three sides: about level, a little from above, and nearly level again.
        let (turn, high) = [(0.45f32, 0.12f32), (2.6, 0.45), (4.4, 0.04)][angle];
        let back = Vec3::new(turn.cos() * high.cos(), high.sin(), turn.sin() * high.cos());
        let right = Vec3::Y.cross(back).normalize();
        let up = back.cross(right);
        let ends = (0..8).map(|i| {
            let p = Vec3::select(glam::BVec3::new(i & 1 != 0, i & 2 != 0, i & 4 != 0), hi, lo);
            Vec2::new(p.dot(right), p.dot(up))
        });
        let (a, b) = ends.fold((Vec2::MAX, Vec2::MIN), |b, p| (b.0.min(p), b.1.max(p)));
        let edge = 4.0;
        let size = (b - a) * scale + 2.0 * edge;
        Self {
            right,
            up,
            back,
            corner: a - edge / scale,
            scale,
            w: size.x.ceil() as usize + 1,
            h: size.y.ceil() as usize + 1,
        }
    }

    /// Every sample of a triangle, with its three shares.
    fn samples(&self, t: &Tri, mut each: impl FnMut(usize, [f32; 3])) {
        let p = t.map(|p| (Vec2::new(p.dot(self.right), p.dot(self.up)) - self.corner) * self.scale);
        let area = (p[1] - p[0]).perp_dot(p[2] - p[0]);
        if area.abs() < 1e-9 {
            return;
        }
        let (lo, hi) = (p[0].min(p[1]).min(p[2]), p[0].max(p[1]).max(p[2]));
        if hi.x < 0.0 || hi.y < 0.0 || lo.x >= self.w as f32 || lo.y >= self.h as f32 {
            return;
        }
        let (x0, x1) =
            ((lo.x - 0.5).ceil().max(0.0) as usize, ((hi.x - 0.5).floor().max(-1.0) + 1.0).min(self.w as f32) as usize);
        let (y0, y1) =
            ((lo.y - 0.5).ceil().max(0.0) as usize, ((hi.y - 0.5).floor().max(-1.0) + 1.0).min(self.h as f32) as usize);
        let (da, db) = ((p[1].y - p[2].y) / area, (p[2].y - p[0].y) / area);
        for y in y0..y1 {
            let q = Vec2::new(0.5, y as f32 + 0.5);
            let a0 = (p[1] - q).perp_dot(p[2] - q) / area;
            let b0 = (p[2] - q).perp_dot(p[0] - q) / area;
            // Where along the line all three are at least 0.
            let (mut from, mut to) = (x0 as f32, x1 as f32);
            for (v, d) in [(a0, da), (b0, db), (1.0 - a0 - b0, -da - db)] {
                if d > 0.0 {
                    from = from.max((-v / d).ceil());
                } else if d < 0.0 {
                    to = to.min((-v / d).floor() + 1.0);
                } else if v < 0.0 {
                    to = 0.0;
                }
            }
            for x in from as usize..to.max(0.0) as usize {
                let (a, b) = (a0 + da * x as f32, b0 + db * x as f32);
                let g = 1.0 - a - b;
                each(y * self.w + x, [a, b, g]);
            }
        }
    }

    fn draw(&self, into: &mut Mask, t: &Tri, c: &Colors, keep: &dyn Fn(Vec3) -> bool) {
        self.samples(t, |i, by| {
            let at = t[0] * by[0] + t[1] * by[1] + t[2] * by[2];
            let near = at.dot(self.back);
            if near > into.depth[i] && keep(at) {
                (into.depth[i], into.color[i]) = (near, mixed(c, by));
            }
        });
    }

    /// Where surfaces lie in one another, or at most `before` in front, nobody can say which is in sight: takes the one
    /// most like the other side's.
    fn alike(&self, into: &mut Mask, other: &Mask, t: &Tri, c: &Colors, before: f32) {
        self.samples(t, |i, by| {
            if !other.has(i) || !into.has(i) {
                return;
            }
            let near = (t[0] * by[0] + t[1] * by[1] + t[2] * by[2]).dot(self.back);
            let off = |v: &[f32; 3]| (0..3).map(|k| (v[k] - other.color[i][k]).abs()).fold(0.0, f32::max);
            if (-ONE_PLANE..=before).contains(&(near - into.depth[i])) {
                let v = mixed(c, by);
                if off(&v) < off(&into.color[i]) {
                    into.color[i] = v;
                }
            }
        });
    }

    /// The point of a sample at a depth.
    fn at(&self, i: usize, depth: f32) -> Vec3 {
        let q = self.corner + (Vec2::new((i % self.w) as f32, (i / self.w) as f32) + 0.5) / self.scale;
        self.right * q.x + self.up * q.y + self.back * depth
    }

    fn empty(&self) -> Mask {
        Mask { w: self.w, h: self.h, depth: vec![f32::MIN; self.w * self.h], color: vec![[0.0; 3]; self.w * self.h] }
    }
}

impl Mask {
    /// What stays in sight behind something that is nearer by more than a hand's width.
    fn under(&self, front: &Mask) -> Mask {
        let mut seen = self.clone();
        for i in (0..self.depth.len()).filter(|&i| front.has(i) && front.depth[i] > self.depth[i] + HAND) {
            (seen.depth[i], seen.color[i]) = (f32::MIN, [0.0; 3]);
        }
        seen
    }
    /// What stays in sight behind `veil`, and both together.
    fn behind(&self, veil: &Mask) -> (Mask, Mask) {
        let (mut seen, mut both) = (self.clone(), self.clone());
        for i in 0..self.depth.len() {
            if veil.has(i) && veil.depth[i] >= self.depth[i] {
                (seen.depth[i], seen.color[i]) = (f32::MIN, [0.0; 3]);
                (both.depth[i], both.color[i]) = (veil.depth[i], veil.color[i]);
            }
        }
        (seen, both)
    }
    fn has(&self, i: usize) -> bool {
        self.depth[i] > f32::MIN
    }
    /// The mean colour round each place, of the places that are `on`.
    fn blurred(&self, on: &[bool], r: usize) -> Vec<[f32; 3]> {
        if r == 0 {
            return self.color.clone();
        }
        let (w, h) = (self.w as isize, self.h as isize);
        // First along the lines, then across them.
        let mut sum: Vec<[f32; 4]> =
            self.color.iter().zip(on).map(|(c, &on)| if on { [c[0], c[1], c[2], 1.0] } else { [0.0; 4] }).collect();
        for step in [1, w] {
            let from = sum.clone();
            for i in 0..from.len() {
                let (x, y) = (i as isize % w, i as isize / w);
                let (at, end) = if step == 1 { (x, w) } else { (y, h) };
                let r = r as isize;
                let (a, b) = ((-r).max(-at), r.min(end - 1 - at));
                sum[i] = [0.0; 4];
                for d in a..=b {
                    let v = from[(i as isize + d * step) as usize];
                    (0..4).for_each(|k| sum[i][k] += v[k]);
                }
            }
        }
        sum.iter().map(|v| [0, 1, 2].map(|k| v[k] / v[3].max(1.0))).collect()
    }
    /// How many of the places round each one hold something.
    fn round(&self, r: usize) -> Vec<f32> {
        let w = self.w + 1;
        let mut sum = vec![0u32; w * (self.h + 1)];
        for y in 0..self.h {
            let mut line = 0;
            for x in 0..self.w {
                line += self.has(y * self.w + x) as u32;
                sum[(y + 1) * w + x + 1] = sum[y * w + x + 1] + line;
            }
        }
        let mut out = Vec::with_capacity(self.w * self.h);
        for y in 0..self.h {
            for x in 0..self.w {
                let (a, b) = (x.saturating_sub(r), (x + r + 1).min(self.w));
                let (c, d) = (y.saturating_sub(r), (y + r + 1).min(self.h));
                out.push((sum[d * w + b] + sum[c * w + a] - sum[c * w + b] - sum[d * w + a]) as f32);
            }
        }
        out
    }
}

/// The largest patch of a wrong colour: how good it is to see (0 to 1), its length in pixels, and how far off it is.
/// Blurred to a pixel, as one sees it. A place is right if the other side has its colour within `MOVED`, so that a
/// border may move, but a stripe that wasn't there, or is gone, is wrong however small its share of the whole is.
fn patch(s: &Mask, own: &Mask, dot: f32) -> (f32, f32, f32) {
    let on: Vec<bool> = (0..s.depth.len()).map(|i| s.has(i) && own.has(i)).collect();
    let far = |a: &[f32; 3], b: &[f32; 3]| (0..3).map(|k| (a[k] - b[k]).abs()).fold(0.0, f32::max);
    if !(0..on.len()).any(|i| on[i] && far(&s.color[i], &own.color[i]) > OFF) {
        return (0.0, 0.0, 0.0);
    }
    let sides = [s.blurred(&on, (dot / 2.0) as usize), own.blurred(&on, (dot / 2.0) as usize)];
    let r = (MOVED * dot).round().max(1.0) as usize;
    let mut off = vec![0.0f32; on.len()];
    for i in (0..on.len()).filter(|&i| on[i] && far(&sides[0][i], &sides[1][i]) > OFF) {
        let (x, y) = (i % s.w, i / s.w);
        for (a, b) in [(0, 1), (1, 0)] {
            let mut least = f32::MAX;
            'round: for v in y.saturating_sub(r)..(y + r + 1).min(s.h) {
                for j in v * s.w + x.saturating_sub(r)..v * s.w + (x + r + 1).min(s.w) {
                    if on[j] {
                        least = least.min(far(&sides[a][i], &sides[b][j]));
                        if least <= OFF {
                            break 'round;
                        }
                    }
                }
            }
            off[i] = off[i].max(if least > OFF { least } else { 0.0 });
        }
    }
    let (name, size) = islands(&|i| off[i] > 0.0, s.w, s.h, 1);
    let mut of = vec![([usize::MAX, usize::MAX, 0, 0], 0.0f32); size.len()];
    for (i, &n) in name.iter().enumerate().filter(|n| *n.1 > 0) {
        let ((b, sum), x, y) = (&mut of[n as usize], i % s.w, i / s.w);
        *b = [b[0].min(x), b[1].min(y), b[2].max(x + 1), b[3].max(y + 1)];
        *sum += off[i];
    }
    let mut worst = (0.0, 0.0, 0.0);
    for ((b, sum), n) in of.iter().zip(&size).skip(1) {
        let long = Vec2::new((b[2] - b[0]) as f32, (b[3] - b[1]) as f32).length();
        let (wide, off) = (*n as f32 / long / dot, sum / *n as f32);
        let long = long / dot;
        let seen = ((long - 3.0) / 5.0).clamp(0.0, 1.0) * wide.min(1.0) * ((off - 16.0) / 48.0).clamp(0.0, 1.0);
        if seen > worst.0 {
            worst = (seen, long, off);
        }
    }
    worst
}

/// Numbers what hangs together, counting places at most `gap` apart as touching. 0 is nothing.
fn islands(on: &dyn Fn(usize) -> bool, w: usize, h: usize, gap: isize) -> (Vec<u32>, Vec<u32>) {
    let (mut name, mut size) = (vec![0u32; w * h], vec![0u32]);
    let mut todo = vec![];
    for s in 0..w * h {
        if name[s] != 0 || !on(s) {
            continue;
        }
        size.push(0);
        let n = size.len() as u32 - 1;
        name[s] = n;
        todo.push(s);
        while let Some(i) = todo.pop() {
            size[n as usize] += 1;
            let (x, y) = ((i % w) as isize, (i / w) as isize);
            for dy in -gap..=gap {
                for dx in -gap..=gap {
                    let (a, b) = (x + dx, y + dy);
                    if a < 0 || b < 0 || a >= w as isize || b >= h as isize {
                        continue;
                    }
                    let j = b as usize * w + a as usize;
                    if name[j] == 0 && on(j) {
                        name[j] = n;
                        todo.push(j);
                    }
                }
            }
        }
    }
    (name, size)
}

/// `dot`: samples to a pixel. `crown`: leaves get fewer and larger on purpose, so only the whole outline counts.
///
/// `s`: the source. `round`: the source with what lies beside the cell. `c`: what is drawn there and stands for the
/// thing. `own`: what of it is nearer to this thing than to any other. What neither has is lost; only `own` can
/// be added or have a wrong colour. `tree`: the source and the step together with their leaves, if it's the wood of a
/// tree. The shares are then of that outline, and `s` and `own` hold only what the leaves leave in sight. The same goes
/// for whatever stands in front of other things, only that the first is then the whole thing. The third of `tree` is
/// what of the step is the thing itself: only that can hang free.
#[allow(clippy::too_many_arguments)]
fn judge(
    s: &Mask,
    round: &Mask,
    c: &Mask,
    own: &Mask,
    dot: f32,
    list: List,
    count_added: bool,
    tree: Option<[&Mask; 3]>,
) -> Look {
    let crown = list == List::Crowns;
    let (w, h) = (s.w, s.h);
    let r = ((ROUND * dot * if crown { 3.0 } else { 1.0 }).round() as usize).max(2);
    let (rs, rc, ro, rw) = (s.round(r), c.round(r), own.round(r), round.round(r));
    let (mut all, mut lost, mut added, mut both, mut color) = (0u32, 0u32, 0u32, 0u32, 0.0f32);
    let mut sums = [[0.0f32; 3]; 2];
    let mut gone = vec![false; w * h];
    for i in 0..w * h {
        let (a, b) = (s.has(i), own.has(i));
        all += a as u32;
        if a && rc[i] < rs[i] * LEFT && !tree.is_some_and(|t| t[1].has(i)) {
            gone[i] = true;
            lost += 1;
        }
        added += (count_added && b && rw[i] < ro[i] * LEFT) as u32;
        if a && b {
            both += 1;
            for k in 0..3 {
                sums[0][k] += s.color[i][k];
                sums[1][k] += own.color[i][k];
            }
        }
    }
    let mut out = Look::default();
    if all == 0 {
        return out;
    }
    if let Some([source, ..]) = tree {
        all = (0..w * h).filter(|&i| source.has(i)).count() as u32;
    }
    if both > 0 {
        for k in 0..3 {
            color = color.max((sums[0][k] - sums[1][k]).abs() / both as f32);
        }
    }
    (out.lost, out.added, out.color) = (lost as f32 / all as f32, added as f32 / all as f32, color);
    // The largest stretch that is gone.
    let (name, size) = islands(&|i| gone[i], w, h, 1);
    let mut boxes = vec![[usize::MAX, usize::MAX, 0, 0]; size.len()];
    for (i, &n) in name.iter().enumerate().filter(|n| *n.1 > 0) {
        let (b, x, y) = (&mut boxes[n as usize], i % w, i / w);
        *b = [b[0].min(x), b[1].min(y), b[2].max(x + 1), b[3].max(y + 1)];
    }
    for (n, b) in boxes.iter().enumerate().skip(1) {
        let long = Vec2::new((b[2] - b[0]) as f32, (b[3] - b[1]) as f32).length();
        let wide = size[n] as f32 / long;
        if (long * wide.min(dot)) > out.gap * dot * (out.width * dot).min(dot) {
            (out.gap, out.width) = (long / dot, wide / dot);
        }
    }
    // Pieces that hang free, of what was one in the source.
    if !crown {
        let touch = (dot * 0.7).round().max(1.0) as isize;
        let [before, after, firm] = tree.unwrap_or([s, c, c]);
        let (whole, _) = islands(&|i| before.has(i), w, h, touch + 1);
        let (bits, size) = islands(&|i| after.has(i), w, h, touch);
        let least = (1.5 * dot * dot).max(3.0) as u32;
        // Leaves alone may hang free; wood may not. What it has in sight is what counts of a piece.
        let mut wood = size.clone();
        if tree.is_some() {
            wood = vec![0; size.len()];
            (0..w * h).filter(|&i| bits[i] > 0 && firm.has(i)).for_each(|i| wood[bits[i] as usize] += 1);
        }
        let mut homes: FxHashMap<u32, Vec<u32>> = FxHashMap::default();
        for i in (0..w * h).filter(|&i| bits[i] > 0 && whole[i] > 0 && size[bits[i] as usize] >= least) {
            let l = homes.entry(whole[i]).or_default();
            if !l.contains(&bits[i]) {
                l.push(bits[i]);
            }
        }
        for l in homes.values() {
            let Some(&most) = l.iter().max_by_key(|n| size[**n as usize]) else { continue };
            for &n in l.iter().filter(|n| **n != most && wood[**n as usize] >= least) {
                out.loose += 1;
                out.adrift += wood[n as usize] as f32 / all as f32;
            }
        }
    }
    // What nobody can make out counts little: 6 pixels long and half a pixel wide is seen by everybody.
    // The rule for zones: what is lost under about 6 pixels doesn't count. Of land one sees a sliver as little.
    let seen =
        ((out.gap - 3.0) / 5.0).clamp(0.0, 1.0) * (out.width / if list == List::Land { 2.0 } else { 0.5 }).min(1.0);
    let torn = if out.loose > 0 { 0.2 + 0.4 * (out.adrift / 0.1).min(1.0) } else { 0.0 };
    let gap = 0.35 * (out.gap / 20.0).min(1.0);
    let broken = seen * (0.5 * out.lost + gap + torn).min(1.0);
    let grown = 0.3 * out.added.min(1.0) * ((all as f32).sqrt() / dot / 6.0).min(1.0);
    let paint = 0.4 * ((color - 8.0).max(0.0) / 60.0).min(1.0) * ((both as f32).sqrt() / dot / 6.0).min(1.0);
    out.score = 100.0 * (broken + grown + paint).min(1.0);
    out
}

type Drawn<'a> = Vec<(Tri, &'a Colors)>;

/// What is in front of a thing, in the source and in the step.
enum Front<'a> {
    Leaves([Drawn<'a>; 2]),
    /// Anything.
    All(&'a [(Tri, &'a Colors, bool)], Drawn<'a>),
}

/// Draws and judges one thing from one side. `widest`: samples across the picture, at most. `place`: with things beside
/// it, how far a surface may stray, and whether one that isn't where the source has the thing is it all the same.
/// Without that the rock behind a post would stand for the post.
#[allow(clippy::too_many_arguments)]
fn look(
    source: &[Tri],
    paint: &[Colors],
    drawn: &[(&Tri, &Colors, bool)],
    near: &dyn Fn(Vec3, bool) -> bool,
    own: Option<&dyn Fn(Vec3) -> bool>,
    place: Option<(f32, &dyn Fn(Vec3) -> bool)>,
    inside: &dyn Fn(Vec3) -> bool,
    box_: (Vec3, Vec3),
    angle: usize,
    away: f32,
    list: List,
    count_added: bool,
    front: Option<Front>,
    widest: f32,
    quick: bool,
) -> (Look, [Mask; 2]) {
    let long = (box_.1 - box_.0).length().max(1e-3);
    // Land is many cells, and what tears there is large.
    let (samples, widest) = if list == List::Land { (SAMPLES * 0.67, widest * 0.2) } else { (SAMPLES, widest) };
    let scale = (samples * FOCAL / away).min(widest / long);
    let dot = scale * away / FOCAL;
    let view = View::new(angle, box_.0, box_.1, scale);
    let (mut s, mut c) = (view.empty(), view.empty());
    source.iter().zip(paint).for_each(|(t, p)| view.draw(&mut s, t, p, inside));
    let mut round = view.empty();
    source.iter().zip(paint).for_each(|(t, p)| view.draw(&mut round, t, p, &|q| near(q, true)));
    drawn.iter().for_each(|(t, p, sure)| view.draw(&mut c, t, p, &|q| near(q, *sure)));
    drawn.iter().for_each(|(t, p, _)| view.alike(&mut c, &s, t, p, ONE_PLANE));
    let mask = |l: &Drawn| {
        let mut m = view.empty();
        l.iter().for_each(|(t, p)| view.draw(&mut m, t, p, &|_| true));
        m
    };
    // The rest of `c` is what is drawn beside it or behind it.
    let mut stands = c.clone();
    if let Some((stray, its)) = place {
        let r = ((ROUND * dot * if list == List::Crowns { 3.0 } else { 1.0 }).round() as usize).max(2);
        let there = |i: usize| s.has(i) && c.depth[i] >= s.depth[i] - stray;
        let drop = |m: &mut Mask, i: usize| (m.depth[i], m.color[i]) = (f32::MIN, [0.0; 3]);
        (0..c.depth.len()).filter(|&i| c.has(i) && !there(i)).for_each(|i| drop(&mut stands, i));
        // The first look asks only where something is missing without the rest.
        let asked: Vec<f32> = if quick {
            let (rs, rc) = (s.round(r), stands.round(r));
            let mut open = view.empty();
            (0..rs.len()).filter(|&i| s.has(i) && rc[i] < rs[i] * LEFT).for_each(|i| open.depth[i] = 0.0);
            open.round(r)
        } else {
            // What is further away stands for nothing here and joins nothing.
            s.round(2 * r)
        };
        for i in (0..c.depth.len()).filter(|&i| asked[i] > 0.0 && c.has(i)) {
            if !stands.has(i) && its(view.at(i, c.depth[i])) {
                (stands.depth[i], stands.color[i]) = (c.depth[i], c.color[i]);
            }
        }
    }
    // Whose the surface in sight is: asked once for a sample, and not for every triangle over it.
    let ours = |own: &dyn Fn(Vec3) -> bool| {
        let mut o = c.clone();
        let ask = |i: usize| own(view.at(i, c.depth[i]));
        // It asks once for `block` samples each way, and again only where another surface begins.
        let block = if place.is_some() { 3 } else { 1 };
        let mut asked: Vec<Option<bool>> = vec![None; if block > 1 { c.depth.len() } else { 0 }];
        for i in (0..o.depth.len()).filter(|&i| c.has(i)) {
            let (x, y) = (i % c.w, i / c.w);
            let one = (y / block * block + block / 2).min(c.h - 1) * c.w + (x / block * block + block / 2).min(c.w - 1);
            let same = block > 1 && c.has(one) && (c.depth[one] - c.depth[i]).abs() < 2.0 * block as f32 / scale;
            let mine = if same { *asked[one].get_or_insert_with(|| ask(one)) } else { ask(i) };
            if !(mine && inside(view.at(i, c.depth[i]))) {
                (o.depth[i], o.color[i]) = (f32::MIN, [0.0; 3]);
            }
        }
        o
    };
    let (mut l, c) = match (front, own) {
        (Some(Front::Leaves(leaves)), own) => {
            let [before, after] = leaves.map(|l| mask(&l));
            let ((seen, whole), (left, drawn)) = (s.behind(&before), stands.behind(&after));
            let left = own.map_or(left, |own| ours(own).behind(&after).0);
            let l = judge(&seen, &whole, &drawn, &left, dot, list, count_added, Some([&whole, &drawn, &left]));
            s = whole;
            (l, drawn)
        }
        (Some(Front::All(beside, front)), Some(own)) => {
            let (mut before, after, o) = (view.empty(), mask(&front), ours(own));
            beside.iter().filter(|b| b.2).for_each(|(t, p, _)| view.draw(&mut before, t, p, &|_| true));
            let (mut seen, mut left) = (s.under(&before), o.under(&after));
            // A board a hand's width behind a beam counts as in sight, but the colour there is the beam's.
            for i in 0..seen.depth.len() {
                if seen.has(i) && before.depth[i] > seen.depth[i] {
                    seen.color[i] = before.color[i];
                }
            }
            drawn.iter().for_each(|(t, p, _)| view.alike(&mut left, &seen, t, p, ONE_PLANE));
            // Leaves with holes in them may be what one sees there, or not.
            beside.iter().filter(|b| !b.2).for_each(|(t, p, _)| view.alike(&mut seen, &left, t, p, HAND));
            // Where the thing was, something may stand in front now that didn't quite before.
            let mut drawn = stands.clone();
            for i in 0..drawn.depth.len() {
                if !drawn.has(i) && s.has(i) && after.has(i) && after.depth[i] > s.depth[i] {
                    (drawn.depth[i], drawn.color[i]) = (after.depth[i], after.color[i]);
                }
            }
            let l =
                judge(&seen, &round, &stands, &left, dot, list, count_added, Some([&s, &drawn, &stands.under(&after)]));
            s = s.behind(&before).1;
            (l, o.behind(&after).1)
        }
        (_, Some(own)) => {
            let o = ours(own);
            (judge(&s, &round, &stands, &o, dot, list, count_added, None), if count_added { o } else { c })
        }
        _ => (judge(&s, &round, &stands, &c, dot, list, count_added, None), c),
    };
    (l.distance, l.angle) = (away, angle as u8);
    // Beside other things nobody can say whose a small patch is.
    if place.is_none() && list == List::Things {
        (l.patched, l.patch, l.patch_off) = patch(&s, &c, dot);
    }
    (l, [s, c])
}

impl Thing {
    /// The leaves round it: the source's, or with `reach` those the engine draws from there.
    fn leaves<'a>(&'a self, reach: Option<f32>, eye: Vec3, away: f32, z: &'a Zone) -> Drawn<'a> {
        let mut out = vec![];
        for v in &self.veils {
            let Some(reach) = reach else {
                out.extend(v.tris.iter().copied().zip(&v.colors));
                continue;
            };
            if v.gone > 0.0 && away > v.gone {
                continue;
            }
            // As a copy, while its batch is drawn; after that the zone's own shape has them.
            if self.batch.is_none() || z.drawn(v.batch, eye) {
                let from = v.to.inverse().transform_point3(eye);
                for p in z.models[v.model as usize].iter().filter(|p| hides(p) && z.shown(p, from)) {
                    out.extend(p.tris.iter().map(|t| t.map(|p| v.to.transform_point3(p))).zip(&p.colors));
                }
            } else if let Some((lo, hi)) = v.near.bounds() {
                let there = |p: &&Part| {
                    hides(p) && !(p.lo - reach).cmpgt(hi).any() && !(p.hi + reach).cmplt(lo).any() && z.shown(p, eye)
                };
                for p in z.models[0].iter().filter(there) {
                    let ours = |t: &Tri| v.near.near_enough((t[0] + t[1] + t[2]) / 3.0, reach, reach * 0.9).is_some();
                    out.extend(p.tris.iter().copied().zip(&p.colors).filter(|(t, _)| ours(t)));
                }
            }
        }
        out
    }

    /// With `only`, the two pictures at that distance and angle. With what the first
    /// look gave, finer, behind what stands in front of
    /// it, and with nothing taken for it that is nearer to something beside it.
    fn row(
        &self,
        z: &Zone,
        whole: &Whole,
        first: Option<&Row>,
        only: Option<(f32, u8)>,
        shot: &mut Option<[Mask; 2]>,
    ) -> Option<Row> {
        let (mid, long) = ((self.lo + self.hi) / 2.0, (self.hi - self.lo).length());
        let shapes = &z.models[if self.batch.is_some() { 0 } else { self.model as usize }];
        // From where the coarsest step can begin to where it's four pixels long, and no further than anybody sees.
        let (long_m, near) = (long * self.size, (long * self.size).max(4.0));
        let mut far = (long_m * FOCAL / 4.0).clamp(near * 4.0, 4000.0f32.max(near * 4.0));
        if self.gone > 0.0 {
            far = far.min(self.gone).max(near * 1.5);
        }
        let most = REACH * far / K_OVER_LIMIT / self.size;
        let close: Vec<&Part> = shapes
            .iter()
            .filter(|p| !(p.lo - most).cmpgt(self.hi).any() && !(p.hi + most).cmplt(self.lo).any())
            .collect();
        let see = self.list == List::Water;
        let mut tree = None;
        let (widest, again) = (
            if first.is_some() { FINEST } else { WIDEST },
            first.is_some() && (self.model == 0 || self.batch.is_some()),
        );
        let room = |reach: f32| {
            let room = Vec3::splat((long / 2.0).max(2.0).max(2.0 * reach));
            (self.lo - room, self.hi + room)
        };
        let beside = if again { whole.beside(z, room(most), self) } else { vec![] };
        let others = again.then(|| Bvh::new(&beside.iter().map(|b| b.0).collect::<Vec<_>>()));
        let mut looks = vec![];
        // How far each triangle of a part is from the thing: its middle, and how far that is from its corners.
        let mut ways: FxHashMap<usize, Vec<(f32, f32)>> = FxHashMap::default();
        for k in 0..DISTANCES {
            let away = near * (far / near).powf(k as f32 / (DISTANCES - 1) as f32);
            let reach = REACH * away / K_OVER_LIMIT / self.size + 0.01;
            let mut worst = Look { distance: away, ..Look::default() };
            // The first look takes more for missing than the second. Where it was as fine and found nothing, all is well.
            let fine = SAMPLES * FOCAL / away * self.size * long <= WIDEST;
            let well = |f: &Row| f.looks.iter().any(|l| l.distance == away && l.score < 5.0);
            if fine && !z.all && first.is_some_and(well) {
                looks.push(worst);
                continue;
            }
            for angle in 0..3 {
                if only.is_some_and(|o| o != (away, angle as u8)) {
                    continue;
                }
                let eye = mid + View::new(angle, self.lo, self.hi, 1.0).back * (away / self.size);
                // While its batch is drawn, it is a copy of its model and judged as that.
                if self.batch.is_some_and(|b| z.drawn(b, eye)) {
                    continue;
                }
                let there: Vec<(usize, &&Part)> = close
                    .iter()
                    .enumerate()
                    .filter(|(_, p)| {
                        z.shown(p, eye) && !(p.lo - reach).cmpgt(self.hi).any() && !(p.hi + reach).cmplt(self.lo).any()
                    })
                    .filter(|(_, p)| self.veils.is_empty() || !p.leaves)
                    .filter(|(_, p)| see == see_through(p) || p.source != NONE && z.groups[p.group as usize].tier > 4)
                    .collect();
                if self.batch.is_none() && z.break_one_in == 0 && there.iter().all(|(_, p)| p.source == NONE) {
                    // The source itself.
                    continue;
                }
                let tree = tree.get_or_insert_with(|| Bvh::new(&self.tris));
                let inside = |q: Vec3| !self.cut || q.cmpge(self.lo).all() && q.cmple(self.hi).all();
                // A model has nothing beside it.
                let alone = self.batch.is_none() && self.model > 0;
                let wide = |q: Vec3| !self.cut || q.cmpge(self.lo - reach).all() && q.cmple(self.hi + reach).all();
                let mut drawn: Vec<(&Tri, &Colors, bool)> = vec![];
                for (n, p) in &there {
                    if alone {
                        drawn.extend(p.tris.iter().zip(&p.colors).map(|(t, c)| (t, c, true)));
                        continue;
                    }
                    let ways = ways.entry(*n).or_insert_with(|| {
                        let way = |t: &Tri| {
                            let mid = (t[0] + t[1] + t[2]) / 3.0;
                            let round = t.iter().map(|p| p.distance(mid)).fold(0.0, f32::max) + 1e-3;
                            (tree.nearest(mid, most + round + 0.02).map_or(f32::MAX, |n| n.0), round)
                        };
                        p.tris.iter().map(way).collect()
                    });
                    for ((t, c), (d, round)) in p.tris.iter().zip(&p.colors).zip(ways) {
                        if *d < reach + *round {
                            // Most are near throughout, or nowhere.
                            drawn.push((t, c, *d + *round < reach));
                        }
                    }
                }
                // From the front to the back, so that little is asked about what lies behind.
                let back = View::new(angle, self.lo, self.hi, 1.0).back;
                drawn.sort_by_cached_key(|(t, ..)| ((t[0] + t[1] + t[2]).dot(back) * -64.0) as i64);
                let near = |q: Vec3, sure: bool| wide(q) && (sure || tree.near_enough(q, reach, reach * 0.9).is_some());
                let mine = |q: Vec3| {
                    let Some((d, _)) = tree.nearest(q, reach) else { return false };
                    whole
                        .tree
                        .nearest(q, d + 1e-3)
                        .is_none_or(|n| whole.owner[n.1 as usize] == self.owner || n.0 > d - 1e-3)
                };
                let nearest = |q: Vec3| {
                    let Some((d, _)) = tree.nearest(q, reach) else { return false };
                    others.as_ref().is_none_or(|o| o.nearest(q, d + 1e-3).is_none_or(|n| n.0 > d - 1e-3))
                };
                let own: Option<&dyn Fn(Vec3) -> bool> = match self.model {
                    _ if again => Some(&nearest),
                    0 => Some(&mine),
                    _ => None,
                };
                // Of a copy nobody knows at the first look what stands beside it: only its own place counts.
                let its: &dyn Fn(Vec3) -> bool = own.unwrap_or(&|_| false);
                let stray = if self.list == List::Crowns { reach } else { reach / REACH * 1.25 };
                let place = (!alone && matches!(self.list, List::Things | List::Crowns)).then_some((stray, its));
                // Beside a copy that the zone's own shape has taken over stand other copies, which are in no tree.
                let count_added = self.batch.is_none();
                let front = if !self.veils.is_empty() {
                    let source = self.leaves(None, eye, away, z);
                    Some(Front::Leaves([source, self.leaves(Some(reach * 2.0), eye, away, z)]))
                } else if again {
                    Some(Front::All(&beside, whole.front(z, room(reach), eye)))
                } else {
                    None
                };
                let (mut l, both) = look(
                    &self.tris,
                    &self.colors,
                    &drawn,
                    &near,
                    own,
                    place,
                    &inside,
                    (self.lo, self.hi),
                    angle,
                    away / self.size,
                    self.list,
                    count_added,
                    front,
                    widest,
                    first.is_none(),
                );
                l.distance = away;
                if only.is_some() {
                    *shot = Some(both);
                }
                if let Some(p) = there.iter().map(|t| t.1).max_by_key(|p| z.groups[p.group as usize].tier) {
                    (l.tier, l.group) = (z.groups[p.group as usize].tier, p.group);
                }
                let patch = if l.patched > worst.patched { l } else { worst };
                if l.score > worst.score || angle == 0 {
                    worst = l;
                }
                (worst.patched, worst.patch, worst.patch_off) = (patch.patched, patch.patch, patch.patch_off);
            }
            looks.push(worst);
        }
        let worst = *looks.iter().max_by(|a, b| a.score.total_cmp(&b.score))?;
        Some(Row {
            list: self.list,
            like: self.like,
            model: self.model,
            count: self.count,
            at: mid.to_array(),
            size: ((self.hi - self.lo) * self.size).to_array(),
            longest: (self.hi - self.lo).max_element() * self.size,
            triangles: self.tris.len() as u32,
            width_m: worst.width * worst.distance / FOCAL,
            worst,
            looks,
        })
    }
}

/// What a zone may have at most: so many red things, and none of them red from nearer than so many metres.
pub const RED_AT_MOST: usize = 3;
pub const RED_NOT_BEFORE: f32 = 600.0;

/// The red things and crowns, each with the nearest distance it is red from, nearest first; and whether a zone may have
/// them. Land and water are for looking at.
pub fn verdict(rows: &[Row]) -> (bool, Vec<(f32, &Row)>) {
    let near = |r: &Row| r.looks.iter().find(|l| l.score > RED).map(|l| l.distance);
    let seen = rows.iter().filter(|r| matches!(r.list, List::Things | List::Crowns));
    let mut red: Vec<(f32, &Row)> = seen.filter_map(|r| Some((near(r)?, r))).collect();
    red.sort_by(|a, b| a.0.total_cmp(&b.0));
    (red.len() <= RED_AT_MOST && red.iter().all(|r| r.0 >= RED_NOT_BEFORE), red)
}

/// A thing as the source has it and as it is drawn, where it's worst: width, height, and the colours of each, stored as
/// the points have them. Black is nothing.
pub struct Shot {
    pub row: usize,
    /// Of a thing that only the first look finds broken: which look this is, 1 or 2.
    pub cleared: Option<u8>,
    pub size: [usize; 2],
    pub source: Vec<[u8; 3]>,
    pub drawn: Vec<[u8; 3]>,
}

/// Every thing of a zone, worst first, and pictures of the worst of each list. Of a model and its copies the worst
/// stands for all. `cleared`: pictures of so many, evenly spread, that were red at the first look and aren't any more.
/// Last, how many of the well ones were checked, and how many of those are red after all.
pub fn sheet(z: &Zone, shots: usize, cleared: usize) -> (Vec<Row>, Vec<Shot>, [usize; 2]) {
    let (mut list, whole) = things(z);
    let here = |t: &Thing| z.at.iter().any(|p| p.distance((t.lo + t.hi) / 2.0) < 0.6);
    list.retain(|t| z.at.is_empty() || here(t));
    // What is red is looked at again, finer, with what stands beside it and in front of it: a tree that stands once has
    // its leaves there, and a tree at a cliff isn't taken for the cliff.
    let small = |t: &Thing| matches!(t.list, List::Things | List::Crowns);
    let one_in = list.iter().filter(|t| small(t)).count().checked_div(z.check).map_or(0, |n| n.max(1) as u32);
    let score = |(i, t): (usize, &Thing)| {
        let first = t.row(z, &whole, None, None, &mut None)?;
        let red = first.worst.score > RED;
        let check = !red && one_in > 0 && mix(i as u32).is_multiple_of(one_in) && small(t);
        if !(small(t) && (red || check || z.all)) {
            return Some(((first, (i, None)), None));
        }
        let second = t.row(z, &whole, Some(&first), None, &mut None)?;
        let missed = check.then_some(second.worst.score > RED);
        Some(((second, (i, Some(first))), missed))
    };
    let scored: Vec<_> = list.par_iter().enumerate().filter_map(score).collect();
    let checked = scored.iter().filter_map(|s| s.1).fold([0, 0], |n, missed| [n[0] + 1, n[1] + missed as usize]);
    let mut rows: Vec<(Row, (usize, Option<Row>))> = scored.into_iter().map(|s| s.0).collect();
    rows.sort_by(|(a, _), (b, _)| b.worst.score.total_cmp(&a.worst.score).then(a.at[0].total_cmp(&b.at[0])));
    let mut seen = rustc_hash::FxHashSet::default();
    rows.retain(|(r, _)| r.model == 0 || seen.insert(r.model));
    let (mut kinds, mut each) = (rustc_hash::FxHashSet::default(), FxHashMap::<List, usize>::default());
    let mut out = vec![];
    let picture = |row, i: usize, first: Option<&Row>, at: &Look, cleared| {
        let mut shot = None;
        list[i].row(z, &whole, first, Some((at.distance, at.angle)), &mut shot);
        let [s, d] = shot?;
        let plain = |m: &Mask| {
            (0..m.h * m.w).map(|i| if m.has(i) { m.color[i].map(|v| (v as u8).max(40)) } else { [0; 3] }).collect()
        };
        Some(Shot { row, cleared, size: [s.w, s.h], source: plain(&s), drawn: plain(&d) })
    };
    let well = |(_, (r, (_, first))): &(usize, &(Row, (usize, Option<Row>)))| {
        first.as_ref().is_some_and(|f| f.worst.score > RED) && r.worst.score <= RED
    };
    let all: Vec<_> = rows.iter().enumerate().filter(well).collect();
    for (row, (_, (i, first))) in all.iter().step_by((all.len() / cleared.max(1)).max(1)).take(cleared) {
        let Some(f) = first else { continue };
        out.extend(picture(*row, *i, None, &f.worst, Some(1)));
        out.extend(picture(*row, *i, Some(f), &f.worst, Some(2)));
    }
    for (row, (r, (i, first))) in rows.iter().enumerate() {
        let n = each.entry(r.list).or_default();
        if *n >= shots || !kinds.insert(r.like) {
            continue;
        }
        *n += 1;
        out.extend(picture(row, *i, first.as_ref(), &r.worst, None));
    }
    (rows.into_iter().map(|r| r.0).collect(), out, checked)
}

/// The zone's own shape as an eye at `eye` has it that looks at `to`, `size` pixels large at 1,964 rows, each pixel the mean of
/// 8 by 8 looks. With `source` as the author made it.
pub fn paint(z: &Zone, eye: Vec3, to: Vec3, size: [usize; 2], source: bool) -> Vec<[u8; 3]> {
    const FINE: usize = 8;
    let front = (to - eye).normalize();
    let right = front.cross(Vec3::Y).normalize();
    let up = right.cross(front);
    let (w, h) = (size[0] * FINE, size[1] * FINE);
    let f = FOCAL * FINE as f32;
    let mut depth = vec![f32::MAX; w * h];
    let mut color = vec![[150.0f32, 175.0, 205.0]; w * h];
    for p in z.models[0].iter().filter(|p| if source { p.source == NONE } else { z.shown(p, eye) }) {
        for (t, c) in p.tris.iter().zip(&p.colors) {
            let q = t.map(|v| v - eye).map(|v| Vec3::new(v.dot(right), v.dot(up), v.dot(front)));
            if q.iter().any(|v| v.z < 1.0) {
                continue;
            }
            let s = q.map(|v| [w as f32 / 2.0 + f * v.x / v.z, h as f32 / 2.0 - f * v.y / v.z]);
            let lo = |k: usize| s.iter().map(|v| v[k]).fold(f32::MAX, f32::min).floor().max(0.0) as usize;
            let hi = |k: usize, most: usize| (s.iter().map(|v| v[k]).fold(f32::MIN, f32::max).ceil().max(0.0) as usize).min(most);
            let area = (s[1][0] - s[0][0]) * (s[2][1] - s[0][1]) - (s[1][1] - s[0][1]) * (s[2][0] - s[0][0]);
            // Down the picture is up in the numbers, so what faces the eye has a negative area.
            if area >= 0.0 {
                continue;
            }
            for y in lo(1)..hi(1, h) {
                for x in lo(0)..hi(0, w) {
                    let (px, py) = (x as f32 + 0.5, y as f32 + 0.5);
                    let e = |a: usize, b: usize| ((s[b][0] - s[a][0]) * (py - s[a][1]) - (s[b][1] - s[a][1]) * (px - s[a][0])) / area;
                    let l = [e(1, 2), e(2, 0), e(0, 1)];
                    if l.iter().any(|l| *l < 0.0) {
                        continue;
                    }
                    let away = 1.0 / (0..3).map(|k| l[k] / q[k].z).sum::<f32>();
                    if away < depth[y * w + x] {
                        depth[y * w + x] = away;
                        color[y * w + x] = std::array::from_fn(|i| (0..3).map(|k| l[k] * c[k][i] as f32).sum());
                    }
                }
            }
        }
    }
    (0..size[0] * size[1])
        .map(|i| {
            let (x, y) = (i % size[0] * FINE, i / size[0] * FINE);
            // The mean of the light, not of its roots.
            std::array::from_fn(|k| {
                let sum: f32 = (0..FINE * FINE).map(|j| color[(y + j / FINE) * w + x + j % FINE][k].powi(2)).sum();
                (sum / (FINE * FINE) as f32).sqrt().round() as u8
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn post(from: f32, to: f32, wide: f32) -> Vec<Tri> {
        let (a, b) = (Vec3::new(-wide / 2.0, from, -wide / 2.0), Vec3::new(wide / 2.0, to, wide / 2.0));
        let p = |i: usize| Vec3::select(glam::BVec3::new(i & 1 != 0, i & 2 != 0, i & 4 != 0), b, a);
        [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
            .iter()
            .flat_map(|q| [[p(q[0]), p(q[1]), p(q[2])], [p(q[0]), p(q[2]), p(q[3])]])
            .collect()
    }
    fn against(source: &[Tri], drawn: &[Tri], away: f32) -> Look {
        let paint = vec![[[128; 4]; 3]; source.len().max(drawn.len())];
        let list: Vec<_> = drawn.iter().zip(&paint).map(|(t, c)| (t, c, true)).collect();
        let all = |_: Vec3| true;
        (0..3)
            .map(|a| {
                look(
                    source,
                    &paint,
                    &list,
                    &|_, _| true,
                    None,
                    None,
                    &all,
                    bounds(source),
                    a,
                    away,
                    List::Things,
                    true,
                    None,
                    WIDEST,
                    false,
                )
                .0
            })
            .max_by(|a, b| a.score.total_cmp(&b.score))
            .unwrap()
    }

    #[test]
    fn a_post_with_a_gap_is_red_and_a_coarser_one_is_not() {
        let whole = post(0.0, 8.0, 0.16);
        let torn = [post(0.0, 1.5, 0.16), post(7.0, 8.0, 0.16)].concat();
        let l = against(&whole, &torn, 100.0);
        assert!(l.score > RED && l.loose == 1 && l.lost > 0.5, "{l:?}");
        // A little slimmer, and moved by less than an error.
        let coarse: Vec<Tri> = post(0.0, 8.0, 0.12).iter().map(|t| t.map(|p| p + Vec3::new(0.05, 0.0, 0.0))).collect();
        let l = against(&whole, &coarse, 100.0);
        assert!(l.score < 5.0 && l.loose == 0, "{l:?}");
        assert_eq!(against(&whole, &whole, 100.0).score, 0.0);
    }

    #[test]
    fn what_is_gone_whole_counts_by_what_one_could_see_of_it() {
        let whole = post(0.0, 8.0, 0.16);
        assert!(against(&whole, &[], 100.0).score > RED);
        assert!(against(&post(0.0, 0.1, 0.05), &[], 300.0).score < 5.0);
    }

    #[test]
    fn wood_counts_as_far_as_the_leaves_leave_it_in_sight() {
        // A trunk of 8 m with a crown from 4 m up.
        let (trunk, crown) = (post(0.0, 8.0, 0.3), post(4.0, 9.0, 4.0));
        let paint = vec![[[128; 4]; 3]; 48];
        let score = |drawn: &[Tri], leaves: &[Tri]| {
            let list: Vec<_> = drawn.iter().zip(&paint).map(|(t, c)| (t, c, true)).collect();
            let all = |_: Vec3| true;
            let of = |l: &[Tri]| -> Drawn { l.iter().copied().zip(&paint).collect() };
            let one = |a| {
                look(
                    &trunk,
                    &paint,
                    &list,
                    &|_, _| true,
                    None,
                    None,
                    &all,
                    bounds(&trunk),
                    a,
                    100.0,
                    List::Things,
                    true,
                    Some(Front::Leaves([of(&crown), of(leaves)])),
                    WIDEST,
                    false,
                )
                .0
            };
            (0..3).map(one).max_by(|a, b| a.score.total_cmp(&b.score)).unwrap()
        };
        assert_eq!(score(&trunk, &crown).score, 0.0);
        let l = score(&post(0.0, 4.2, 0.3), &crown);
        assert!(l.score < 1.0, "hidden in the crown: {l:?}");
        let l = score(&[post(0.0, 1.5, 0.3), post(3.5, 8.0, 0.3)].concat(), &crown);
        assert!(l.score > RED && l.loose == 1, "torn below the crown: {l:?}");
        assert!(score(&[], &crown).score > RED, "no trunk at all");
        // The leaves have moved away, and the wood behind them is still what it was: nothing is broken.
        assert!(score(&trunk, &post(6.0, 9.0, 4.0)).score < RED);
    }

    #[test]
    fn what_stands_in_front_hides_what_is_torn_behind_it() {
        // Walls all round the upper half of a post, and none of them touches it.
        let (whole, walls) = (post(0.0, 8.0, 0.3), post(4.0, 9.0, 4.0));
        let paint = vec![[[128; 4]; 3]; 48];
        let score = |drawn: &[Tri], front: [&[Tri]; 2]| {
            let list: Vec<_> = drawn.iter().zip(&paint).map(|(t, c)| (t, c, true)).collect();
            let all = |_: Vec3| true;
            let one = |a| {
                let beside: Vec<_> = front[0].iter().zip(&paint).map(|(t, c)| (*t, c, true)).collect();
                let front = Front::All(&beside, front[1].iter().copied().zip(&paint).collect());
                let box_ = bounds(&whole);
                let own: Option<&dyn Fn(Vec3) -> bool> = Some(&all);
                look(
                    &whole,
                    &paint,
                    &list,
                    &|_, _| true,
                    own,
                    Some((0.05, &all)),
                    &all,
                    box_,
                    a,
                    100.0,
                    List::Things,
                    true,
                    Some(front),
                    WIDEST,
                    false,
                )
                .0
            };
            (0..3).map(one).max_by(|a, b| a.score.total_cmp(&b.score)).unwrap()
        };
        let above = [post(0.0, 4.5, 0.3), post(7.0, 8.0, 0.3)].concat();
        assert!(against(&whole, &above, 100.0).score > RED, "nothing in front");
        let l = score(&above, [&walls, &walls]);
        assert!(l.score < 5.0, "torn behind the walls: {l:?}");
        let below = [post(0.0, 1.0, 0.3), post(3.5, 8.0, 0.3)].concat();
        let l = score(&below, [&walls, &walls]);
        assert!(l.score > RED, "torn in sight: {l:?}");
        // What stands right behind it doesn't stand for it.
        let wall: Vec<Tri> = post(0.0, 9.0, 0.3).iter().map(|t| t.map(|p| p * Vec3::new(0.9, 1.0, 0.9))).collect();
        let l = score(&[], [&wall, &wall]);
        assert!(l.score > RED, "gone, and only what was behind it is left: {l:?}");
        // Itself in front of itself hides nothing.
        let l = score(&below, [&[], &below]);
        assert!(l.score > RED, "{l:?}");
    }

    #[test]
    fn the_ground_behind_a_post_does_not_stand_for_it() {
        let whole = post(0.0, 6.0, 0.3);
        let p = |x: f32, z: f32| Vec3::new(x, 0.0, z);
        let ground: [Tri; 2] =
            [[p(-40.0, -40.0), p(40.0, -40.0), p(40.0, 40.0)], [p(-40.0, -40.0), p(40.0, 40.0), p(-40.0, 40.0)]];
        let paint = vec![[[128; 4]; 3]; 48];
        let score = |drawn: &[Tri], mine: bool| {
            let list: Vec<_> = drawn.iter().zip(&paint).map(|(t, c)| (t, c, true)).collect();
            let (all, its) = (|_: Vec3| true, move |_: Vec3| mine);
            let place: Option<(f32, &dyn Fn(Vec3) -> bool)> = Some((0.2, &its));
            // From above, so that there is ground behind it.
            let near = |_: Vec3, _: bool| true;
            look(
                &whole,
                &paint,
                &list,
                &near,
                None,
                place,
                &all,
                bounds(&whole),
                1,
                100.0,
                List::Things,
                false,
                None,
                WIDEST,
                false,
            )
            .0
        };
        let l = score(&ground, false);
        assert!(l.score > RED && l.lost > 0.8, "{l:?}");
        assert_eq!(score(&ground, true).lost, 0.0, "if it were its own");
        let l = score(&[&whole[..], &ground].concat(), false);
        assert!(l.score < 5.0, "{l:?}");
    }

    #[test]
    fn of_two_surfaces_in_one_plane_either_may_be_in_sight() {
        let wall = post(0.0, 8.0, 2.0);
        let (red, blue) = (vec![[[200, 40, 40, 255]; 3]; 12], vec![[[40, 40, 200, 255]; 3]; 12]);
        // A skin of another colour round it, that belongs to something else.
        let score = |by: f32| {
            let skin: Vec<Tri> = wall.iter().map(|t| t.map(|p| p * (1.0 + by))).collect();
            let own = wall.iter().zip(&red);
            let list: Vec<_> = own.chain(skin.iter().zip(&blue)).map(|(t, c)| (t, c, true)).collect();
            let all = |_: Vec3| true;
            let near = |_: Vec3, _: bool| true;
            let box_ = bounds(&wall);
            look(&wall, &red, &list, &near, None, None, &all, box_, 0, 100.0, List::Things, true, None, WIDEST, false).0
        };
        let l = score(0.0001);
        assert!(l.color < 5.0, "in one plane: {l:?}");
        assert!(score(0.05).color > 100.0, "well in front of it");
    }

    #[test]
    fn a_board_just_behind_a_beam_has_the_colour_one_sees_there() {
        let (board, beam) = (post(0.0, 8.0, 1.0), post(-0.05, 8.05, 1.1));
        let (red, blue) = (vec![[[200, 40, 40, 255]; 3]; 12], vec![[[40, 40, 200, 255]; 3]; 12]);
        let score = |now: &[Colors]| {
            let list: Vec<_> = board.iter().zip(&blue).chain(beam.iter().zip(now)).map(|(t, c)| (t, c, true)).collect();
            let beside: Vec<_> = beam.iter().zip(&red).map(|(t, c)| (*t, c, true)).collect();
            let all = |_: Vec3| true;
            let near = |_: Vec3, _: bool| true;
            let front = Front::All(&beside, beam.iter().copied().zip(now).collect());
            let (box_, list_) = (bounds(&board), List::Things);
            let own: Option<&dyn Fn(Vec3) -> bool> = Some(&all);
            look(&board, &blue, &list, &near, own, None, &all, box_, 0, 100.0, list_, true, Some(front), WIDEST, false)
                .0
        };
        assert!(score(&red).color < 1.0, "as it was");
        assert!(score(&blue).color > 100.0, "the beam has turned blue");
    }

    #[test]
    fn a_stripe_of_a_wrong_colour_is_listed_and_a_border_that_moves_a_little_is_not() {
        // A red wall of 34 by 136 pixels, blue from 4 m up.
        let paint = |c: [u8; 3]| vec![[[c[0], c[1], c[2], 255]; 3]; 12];
        let (red, blue, orange) = (paint([255, 70, 40]), paint([40, 40, 200]), paint([255, 160, 80]));
        let wall = |border: f32| [post(0.0, border, 2.0), post(border, 8.0, 2.0)].concat();
        let two = [red, blue].concat();
        let score = |border: f32, stripe: &[Tri]| {
            let now = wall(border);
            let list: Vec<_> =
                now.iter().zip(&two).chain(stripe.iter().zip(&orange)).map(|(t, c)| (t, c, true)).collect();
            let all = |_: Vec3| true;
            let (box_, near) = (bounds(&now), |_: Vec3, _: bool| true);
            let source = wall(4.0);
            look(&source, &two, &list, &near, None, None, &all, box_, 0, 100.0, List::Things, true, None, WIDEST, false)
                .0
        };
        let l = score(4.0, &[]);
        assert!(l.score == 0.0, "{l:?}");
        let l = score(4.08, &[]);
        assert!(l.score < 1.0 && l.patched == 0.0, "moved by 1.4 pixels: {l:?}");
        let l = score(4.0, &post(2.0, 2.2, 2.02));
        assert!(l.patched > 0.8 && l.patch > 30.0 && l.color < 10.0, "a stripe of 3 pixels: {l:?}");
        let l = score(4.5, &[]);
        assert!(l.patched > 0.8, "moved by 8 pixels: {l:?}");
    }

    #[test]
    fn a_zone_may_have_three_red_things_and_none_near_by() {
        let row = |list, scores: &[(f32, f32)]| {
            let looks: Vec<Look> =
                scores.iter().map(|&(distance, score)| Look { distance, score, ..Look::default() }).collect();
            let worst = *looks.iter().max_by(|a, b| a.score.total_cmp(&b.score)).unwrap();
            let (at, size) = ([0.0; 3], [1.0; 3]);
            Row { list, like: 0, model: 0, count: 1, at, size, longest: 1.0, triangles: 1, width_m: 0.1, worst, looks }
        };
        let far = row(List::Things, &[(300.0, 0.0), (900.0, 40.0)]);
        // Worst far away, but red from near by on.
        let near = row(List::Things, &[(300.0, 26.0), (900.0, 90.0)]);
        let land = row(List::Land, &[(100.0, 100.0)]);
        let three = [far.clone(), far.clone(), far.clone(), land];
        assert!(verdict(&three).0 && verdict(&three).1.len() == 3);
        assert!(!verdict(&[far.clone(), far.clone(), far.clone(), far.clone()]).0);
        assert!(!verdict(std::slice::from_ref(&near)).0);
        assert_eq!(verdict(&[far, near]).1[0].0, 300.0);
    }

    #[test]
    fn what_hangs_together_is_one_piece() {
        let both = [post(0.0, 1.0, 0.2), post(3.0, 4.0, 0.2)].concat();
        assert_eq!(pieces(&both).1, 2);
        let boxes =
            [(Vec3::ZERO, Vec3::ONE), (Vec3::splat(1.01), Vec3::splat(2.0)), (Vec3::splat(5.0), Vec3::splat(6.0))];
        assert_eq!(together(&boxes), [0, 0, 2]);
    }
}
