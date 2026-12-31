//! Copies of plain boxes from one finished file of a zone, put into another, plainer one: railings, posts and parapets that the
//! computers' file draws and the phones' file lacks. Both must be made from the same zone.
//!
//! Every box stays what it is there: a copy of one box of 12 triangles, with its own place, size, colour and light. New groups
//! stand behind all others, so nothing that the file had gets another number, and [`put`] proves that all of it is still there
//! to the byte. No scene pack is needed, and no graphics card.

use crate::cook::ball_of_copy;
use crate::mesh::sphere_around;
use crate::renew::{aligned, place_group};
use format::batch::Batch;
use format::group::{Cluster, Group, NO_SOURCE, Worn, parts};
use format::types::{Instance, InstanceRun, Model, group_flags};
use format::zone::today::Row;
use format::zone::{
    GroupPacks, Reach, Record, Unpacker, ZoneFile, ZoneParts, half, record_flags, table,
};
use format::{NEVER, NONE, Shard, tag};
use glam::{Mat3, Quat, Vec3};
use std::collections::{BTreeMap, HashMap};

/// Most copies in one list: with runs of eight models they fill the 16 KB of a page, and of a block on the card.
const FULL: usize = 506;
/// Metres from which a phone loads what has one metre of error: `Config::reach` of its 327.68 rows. A computer has 1,000. A list
/// must be there before the first of its copies is to be seen on the smaller of the two, or all of them pop up together.
const PHONE_REACH: f32 = 166.0;
/// Metres that a copy's middle may stand beside its box, and an edge may differ.
const MIDDLE: f32 = 0.02;
const EDGE: f32 = 0.03;

fn text(e: format::Error) -> String {
    e.to_string()
}

/// A box that is wanted: what it is, its middle in zone metres, whole sizes, and its turn.
#[derive(Clone, Debug, PartialEq)]
pub struct Wanted {
    pub kind: String,
    pub at: Vec3,
    pub size: Vec3,
    pub turn: Quat,
}

/// The list of boxes: a line for each, `kind x y z width height depth qx qy qz qw`.
pub fn read_list(list: &str) -> Result<Vec<Wanted>, String> {
    let one = |(i, line): (usize, &str)| {
        let (kind, rest) = line
            .split_once(' ')
            .ok_or_else(|| format!("line {}: a kind and ten numbers", i + 1))?;
        let n: Vec<f32> = rest
            .split_whitespace()
            .map(|v| {
                v.parse()
                    .map_err(|_| format!("line {}: {v} isn't a number", i + 1))
            })
            .collect::<Result<_, _>>()?;
        let [x, y, z, w, h, d, a, b, c, e] = n[..] else {
            return Err(format!("line {}: a kind and ten numbers", i + 1));
        };
        Ok(Wanted {
            kind: kind.into(),
            at: Vec3::new(x, y, z),
            size: Vec3::new(w, h, d),
            turn: Quat::from_xyzw(a, b, c, e).normalize(),
        })
    };
    list.lines()
        .enumerate()
        .filter(|(_, l)| !l.trim().is_empty())
        .map(one)
        .collect()
}

/// The three edges of a copy of the unit box.
fn edges(i: &Instance) -> Mat3 {
    let [x, y, z] = i.rot.map(|v| f32::from(v) / 32767.0);
    let turn = Quat::from_xyzw(x, y, z, (1.0 - x * x - y * y - z * z).max(0.0).sqrt());
    Mat3::from_quat(turn) * Mat3::from_diagonal(Vec3::from(i.scale.map(half::decode)))
}
/// Do two boxes with one middle have the same edges, whichever is called the first and whichever end is its front?
fn alike(a: &Mat3, b: &Mat3) -> bool {
    (0..3).all(|k| {
        (0..3).any(|j| {
            (a.col(j) - b.col(k))
                .length()
                .min((a.col(j) + b.col(k)).length())
                < EDGE
        })
    })
}

/// The wanted boxes, by place.
struct Places<'a> {
    list: &'a [Wanted],
    cells: HashMap<[i32; 3], Vec<usize>>,
}
impl<'a> Places<'a> {
    fn new(list: &'a [Wanted]) -> Self {
        let mut cells: HashMap<[i32; 3], Vec<usize>> = HashMap::new();
        for (i, w) in list.iter().enumerate() {
            cells.entry(Self::cell(w.at)).or_default().push(i);
        }
        Self { list, cells }
    }
    fn cell(at: Vec3) -> [i32; 3] {
        (at * 4.0).floor().as_ivec3().to_array()
    }
    /// The number of the box that this copy is.
    fn find(&self, i: &Instance) -> Option<usize> {
        let (at, own) = (Vec3::from(i.pos), edges(i));
        let c = Self::cell(at);
        (0..27)
            .filter_map(|n| {
                self.cells
                    .get(&[c[0] + n % 3 - 1, c[1] + n / 3 % 3 - 1, c[2] + n / 9 - 1])
            })
            .flatten()
            .copied()
            .filter(|&k| {
                let w = &self.list[k];
                w.at.distance(at) < MIDDLE
                    && alike(
                        &own,
                        &(Mat3::from_quat(w.turn) * Mat3::from_diagonal(w.size)),
                    )
            })
            .min_by(|&a, &b| {
                self.list[a]
                    .at
                    .distance(at)
                    .total_cmp(&self.list[b].at.distance(at))
            })
    }
}

/// A box model: the numbers that are the same in both files, and its shape at full detail.
struct Shape {
    model: Model,
    reach: Reach,
    record: Record,
    group: Group,
}

/// The one group of 12 triangles that is a model at full detail, if the model is the unit box. What it looks like from near by
/// is laid into it, and it leads to nothing coarser: twelve triangles are as few as four.
fn shape(z: &ZoneFile<'_>, model: u16, u: &mut Unpacker) -> Result<Option<Shape>, String> {
    let finest = |r: &Record| {
        r.model == model && r.flags & group_flags::BATCH == 0 && r.flags & record_flags::FINEST != 0
    };
    let mut all = z
        .groups
        .records
        .iter()
        .enumerate()
        .filter(|(_, r)| finest(r));
    let (Some((g, record)), None) = (all.next(), all.next()) else {
        return Ok(None);
    };
    if record.triangles != 12 || record.clusters != 1 {
        return Ok(None);
    }
    let mut group = Group::default();
    z.read_group(g as u32, None, u, &mut group).map_err(text)?;
    let step = 2f32.powi(i32::from(group.clusters[0].unit));
    if group.points.len() != 8
        || group.points.iter().any(|p| {
            p.fine_bits != 0
                || p.place
                    .iter()
                    .any(|v| *v as f32 * step != (*v as f32).signum() * 0.5)
        })
    {
        return Ok(None);
    }
    if record.near != format::zone::NO_NEAR {
        let mut near = Group::default();
        z.read_group(g as u32, Some(&group), u, &mut near)
            .map_err(text)?;
        lay_in(&mut group, &near)?;
    }
    let c = &mut group.clusters[0];
    c.parts &= !parts::AIM;
    c.source = NO_SOURCE;
    group.points.iter_mut().for_each(|p| p.aim = 0);
    group.slots.clear();
    let (models, reaches) = (z.models().map_err(text)?, z.reaches().map_err(text)?);
    let at = usize::from(model);
    Ok(Some(Shape {
        model: models[at],
        reach: reaches[at],
        record: *record,
        group,
    }))
}

/// Lays the live values of a near part into its group.
fn lay_in(group: &mut Group, near: &Group) -> Result<(), String> {
    let (c, n) = (
        &mut group.clusters[0],
        near.clusters.first().ok_or("an empty near part")?,
    );
    if c.parts & n.parts != 0
        || n.parts & !(parts::AUTHOR | parts::EXTRA) != 0
        || near.points.len() != group.points.len()
    {
        return Err("a near part of a box that holds more than its live values".into());
    }
    c.parts |= n.parts;
    for (p, q) in group.points.iter_mut().zip(&near.points) {
        (p.author, p.extra) = (q.author, q.extra);
    }
    group.ranges = near.ranges;
    Ok(())
}

/// Metres by which the distances of a kind are multiplied: those of the richer file may be too far for a phone.
#[derive(Clone, Debug, PartialEq)]
pub struct Nearer {
    pub kind: String,
    pub share: f32,
}

struct Copy {
    /// Which of the box models, not counting how often it is there.
    shape: usize,
    run: InstanceRun,
    one: Instance,
    ball: [f64; 4],
}

/// Cuts copies in halves by place until each list has room.
fn cut(mut list: Vec<Copy>, out: &mut Vec<Vec<Copy>>) {
    let kinds = |l: &[Copy]| {
        let mut k: Vec<usize> = l.iter().map(|c| c.shape).collect();
        k.sort_unstable();
        k.dedup();
        k.len()
    };
    if list.len() <= FULL && kinds(&list) <= stream::meta::MAX_PARENTS {
        out.extend((!list.is_empty()).then_some(list));
        return;
    }
    let side = |k: usize| {
        let of =
            |f: fn(f32, f32) -> f32, from: f32| list.iter().map(|c| c.one.pos[k]).fold(from, f);
        of(f32::max, f32::MIN) - of(f32::min, f32::MAX)
    };
    let k = (0..3)
        .max_by(|&a, &b| side(a).total_cmp(&side(b)))
        .unwrap_or(0);
    list.sort_by(|a, b| a.one.pos[k].total_cmp(&b.one.pos[k]));
    // So that all but the last are as full as they can be.
    let half = if list.len() <= FULL {
        list.len() / 2
    } else {
        (list.len().div_ceil(FULL) / 2 * FULL).max(1)
    };
    let rest = list.split_off(half);
    cut(list, out);
    cut(rest, out);
}

/// The bytes of `file` with the wanted boxes that `richer` draws as copies, and a few lines about it.
pub fn put(
    file: &[u8],
    richer: &[u8],
    wanted: &[Wanted],
    nearer: &[Nearer],
) -> Result<(Vec<u8>, String), String> {
    let (words, more_words) = (aligned(file), aligned(richer));
    let z = ZoneFile::read(&bytemuck::cast_slice(&words)[..file.len()]).map_err(text)?;
    let rich = ZoneFile::read(&bytemuck::cast_slice(&more_words)[..richer.len()]).map_err(text)?;
    if z.front.head.zone_id != rich.front.head.zone_id {
        return Err("these are files of two zones".into());
    }
    let zip = |b: &[u8]| crate::store::packed(b, 19);
    let mut all = z.parts().map_err(text)?;
    if all.write(&zip).map_err(text)? != file {
        return Err(
            "this packer doesn't write the file as it is, so it can't say what it changed".into(),
        );
    }

    let (copies, shapes) = take(&rich, wanted, nearer)?;
    let shapes = shapes
        .into_iter()
        .map(|s| dress(&z, &rich, s))
        .collect::<Result<Vec<_>, _>>()?;
    let mut found = vec![0usize; wanted.len()];
    copies.iter().for_each(|c| found[c.0] += 1);
    let count = copies.len();
    let mut by: BTreeMap<u32, Vec<Copy>> = BTreeMap::new();
    for (_, c) in copies {
        by.entry(c.run.gone_at.to_bits()).or_default().push(c);
    }
    let mut lists = Vec::new();
    by.into_values().for_each(|l| cut(l, &mut lists));
    let models = append(&z, &mut all, &shapes, &lists)?;

    // What a reader makes of it: the counts of the new pages, then what the zone needs of a seat.
    let first = all.write(&zip).map_err(text)?;
    let full = crate::back::count(&first, &mut all.pages)?;
    if !full.is_empty() {
        return Err(format!("{} pages are too full", full.len()));
    }
    let made = crate::back::back(&all.write(&zip).map_err(text)?)?;
    let now = needs_of(&made)?;
    all.head.needs[..now.len()].copy_from_slice(&now);
    let new = all.write(&zip).map_err(text)?;
    same_before(&z, &new)?;

    let mut kinds: BTreeMap<&str, [usize; 2]> = BTreeMap::new();
    for (w, n) in wanted.iter().zip(&found) {
        let k = kinds.entry(&w.kind).or_default();
        *k = [k[0] + n, k[1] + 1];
    }
    let kinds: Vec<_> = kinds
        .iter()
        .map(|(k, [n, of])| format!("{n} of {of} {k}"))
        .collect();
    Ok((
        new,
        format!(
            "{count} copies in {} lists of {models} box models: {}. All {} groups, tiles and solid pages of before are the same to the byte.",
            lists.len(),
            kinds.join(", "),
            z.groups.records.len(),
        ),
    ))
}
fn needs_of(shard: &[u8]) -> Result<[u32; 14], String> {
    let words = aligned(shard);
    crate::needs::needs(&Shard::parse(&aligned_bytes(&words)[..shard.len()]).map_err(text)?)
}
fn aligned_bytes(words: &[u128]) -> &[u8] {
    bytemuck::cast_slice(words)
}

/// The copies that are wanted, each with the number of its box, and the models that they are of.
type Taken = (Vec<(usize, Copy)>, Vec<Shape>);
fn take(rich: &ZoneFile<'_>, wanted: &[Wanted], nearer: &[Nearer]) -> Result<Taken, String> {
    let places = Places::new(wanted);
    let (mut u, mut batch) = (Unpacker::default(), Batch::default());
    let (mut copies, mut shapes) = (Vec::new(), Vec::new());
    let mut known: HashMap<u16, Option<usize>> = HashMap::new();
    let mut done = vec![false; wanted.len()];
    for (g, _) in rich
        .groups
        .records
        .iter()
        .enumerate()
        .filter(|(_, r)| r.flags & group_flags::BATCH != 0)
    {
        batch
            .read_line(rich.group(g as u32, false, &mut u).map_err(text)?)
            .map_err(text)?;
        if batch.mover >= 0 {
            continue;
        }
        for run in &batch.runs {
            for one in &batch.list[run.first as usize..][..run.count as usize] {
                // A box that is there twice looks as it does once.
                let Some(which) = places.find(one).filter(|w| !done[*w]) else {
                    continue;
                };
                let model = run.model;
                let shape = match known.get(&model) {
                    Some(s) => *s,
                    None => {
                        let s = shape(rich, model, &mut Unpacker::default())?;
                        let at = s.is_some().then_some(shapes.len());
                        shapes.extend(s);
                        known.insert(model, at);
                        at
                    }
                };
                let Some(shape) = shape else { continue };
                let share = nearer
                    .iter()
                    .find(|n| n.kind == wanted[which].kind)
                    .map_or(1.0, |n| n.share);
                let run = InstanceRun {
                    thin_from: run.thin_from * share,
                    gone_at: run.gone_at * share,
                    ..*run
                };
                if run.gone_at <= 0.0 {
                    return Err(format!(
                        "the box at {} is drawn at every distance, which no list here is made for",
                        wanted[which].at
                    ));
                }
                let ball = ball_of_copy(one, shapes[shape].model.sphere.map(f64::from));
                done[which] = true;
                copies.push((
                    which,
                    Copy {
                        shape,
                        run,
                        one: *one,
                        ball,
                    },
                ));
            }
        }
    }
    Ok((copies, shapes))
}

/// A shape as this file has to have it: its material is the one with the same name, shader and numbers, and it wears that one's
/// textures.
fn dress(z: &ZoneFile<'_>, rich: &ZoneFile<'_>, mut s: Shape) -> Result<Shape, String> {
    let (here, there) = (z.things().map_err(text)?, rich.things().map_err(text)?);
    let c: &mut Cluster = &mut s.group.clusters[0];
    let was = there
        .materials
        .get(usize::from(c.material))
        .ok_or("a box without a material")?;
    let same = |m: &format::Material| {
        let shader = |t: &format::read::Things<'_>, m: &format::Material| {
            t.shader_functions.get(m.shader as usize).map(|f| f.name)
        };
        (m.name, m.kind, m.flags, m.params) == (was.name, was.kind, was.flags, was.params)
            && shader(&here, m) == shader(&there, was)
    };
    let to = here
        .materials
        .iter()
        .position(same)
        .ok_or("a box whose material this file doesn't have")?;
    c.material = to as u16;
    if usize::from(c.space) >= here.spaces.len() {
        return Err("a box in a space that this file doesn't have".into());
    }
    s.group.textures = here.materials[to]
        .textures
        .iter()
        .filter(|t| **t != NONE)
        .map(|t| Worn {
            texture: *t as u16,
            mip: 0,
        })
        .collect();
    s.group.textures.sort_unstable_by_key(|w| w.texture);
    Ok(s)
}

/// Puts models and lists behind all that is there. Returns how many models they became: one may lead to so many lists only.
fn append(
    z: &ZoneFile<'_>,
    all: &mut ZoneParts,
    shapes: &[Shape],
    lists: &[Vec<Copy>],
) -> Result<usize, String> {
    let (mut models, mut reaches) = (
        z.models().map_err(text)?.to_vec(),
        z.reaches().map_err(text)?.to_vec(),
    );
    let words = aligned(&all.tables);
    let bundle =
        format::read::Bundle::parse(&aligned_bytes(&words)[..all.tables.len()]).map_err(text)?;
    let edges: Vec<u32> = bundle.get(tag::EDGE).map_err(text)?.to_vec();
    let mut roots: Vec<Vec<u32>> = models
        .iter()
        .map(|m| edges[m.first_root as usize..][..m.root_count as usize].to_vec())
        .collect();
    let (end, mut balls, tints) = read_pages(all, z)?;
    let mut rows = end;

    // Which lists each shape stands in, and from that the models. Their groups come first, since the lists lead to them.
    let mut number: HashMap<(usize, usize), u16> = HashMap::new();
    let mut models_of: Vec<Vec<u16>> = vec![vec![]; shapes.len()];
    let first_model = models.len();
    for (l, list) in lists.iter().enumerate() {
        let mut kinds: Vec<usize> = list.iter().map(|c| c.shape).collect();
        kinds.sort_unstable();
        kinds.dedup();
        for k in kinds {
            let used = number.keys().filter(|(s, _)| *s == k).count();
            if used == models_of[k].len() * stream::meta::MAX_KIDS {
                models_of[k].push(u16::try_from(models.len()).map_err(|_| "too many models")?);
                models.push(Model {
                    name: format::name_hash(&format!(
                        "{:08x} {}",
                        shapes[k].model.name,
                        models_of[k].len()
                    )),
                    ..shapes[k].model
                });
                reaches.push(Reach {
                    low: [f32::MAX; 3],
                    high: [f32::MIN; 3],
                    big: 0.0,
                    least: f32::MAX,
                    error: 0.0,
                    ..shapes[k].reach
                });
            }
            number.insert((k, l), *models_of[k].last().ok_or("a box without a model")?);
        }
    }
    let mut group_of: HashMap<u16, u16> = HashMap::new();
    let next = |all: &ZoneParts| {
        u16::try_from(all.groups.len())
            .ok()
            .filter(|n| *n < u16::MAX - 1)
            .ok_or("too many groups")
    };
    for (m, model) in models.iter_mut().enumerate().skip(first_model) {
        let g = next(all)?;
        let k = models_of
            .iter()
            .position(|l| l.contains(&(m as u16)))
            .ok_or("a model of no shape")?;
        let s = &shapes[k];
        let mut card = Vec::new();
        let kb = s.group.write_card(g, &mut card).map_err(text)?;
        let record = Record {
            error: NEVER,
            model: m as u16,
            flags: record_flags::FINEST,
            step: 0,
            kb: kb as u8,
            near_kb: 0,
            replaces: 0,
            ..s.record
        };
        all.groups.push(GroupPacks {
            record,
            parents: vec![],
            base: crate::renew::pack_alone(&s.group)?,
            near: None,
        });
        group_of.insert(m as u16, g);
        (model.top, model.triangle_count) = (u32::from(g), 12);
        roots.push(vec![u32::from(g)]);
        balls.push(model.sphere);
        rows.push(Row {
            groups: 1,
            clusters: 1,
            points: 8,
            triangles: 12,
            ..Default::default()
        });
    }
    for (l, list) in lists.iter().enumerate() {
        let g = next(all)?;
        let mut kinds: BTreeMap<(u16, [u32; 2], u8, u8), Vec<Instance>> = BTreeMap::new();
        for c in list {
            let r = &c.run;
            kinds
                .entry((
                    number[&(c.shape, l)],
                    [r.thin_from.to_bits(), r.gone_at.to_bits()],
                    r.space,
                    r.flags,
                ))
                .or_default()
                .push(c.one);
        }
        let mut b = Batch {
            mover: -1,
            ..Default::default()
        };
        for ((model, far, space, flags), copies) in &kinds {
            let [thin_from, gone_at] = far.map(f32::from_bits);
            b.runs.push(InstanceRun {
                model: *model,
                first: b.list.len() as u16,
                count: copies.len() as u16,
                space: *space,
                flags: *flags,
                thin_from,
                gone_at,
            });
            b.list.extend(copies);
        }
        let b = b.whole().ok_or("a copy stands too far out")?;
        let error = b.runs.iter().map(|r| r.gone_at).fold(0.0, f32::max) / PHONE_REACH;
        let ball =
            sphere_around(&list.iter().map(|c| c.ball).collect::<Vec<_>>()).map(|v| v as f32);
        let mut parents: Vec<u16> = b.runs.iter().map(|r| group_of[&(r.model)]).collect();
        parents.sort_unstable();
        parents.dedup();
        for r in &b.runs {
            let to = &mut reaches[r.model as usize];
            for i in &b.list[r.first as usize..][..r.count as usize] {
                let big = i
                    .scale
                    .map(|v| half::decode(v).abs())
                    .into_iter()
                    .fold(0.0, f32::max);
                (to.big, to.least) = (to.big.max(big), to.least.min(big));
            }
            for k in 0..3 {
                to.low[k] = to.low[k].min(ball[k] - ball[3]);
                to.high[k] = to.high[k].max(ball[k] + ball[3]);
            }
            to.error = to.error.max(error);
        }
        // In the frame of the zone's own boxes, a step wider than the ball.
        let frame = &reaches[0];
        let step = |v: f32, k: usize, up: f32| {
            (((v - frame.frame_low[k]) / frame.frame_step + up).clamp(0.0, 65535.0)) as u16
        };
        let low =
            std::array::from_fn(|k| step((ball[k] - ball[3]).max(frame.frame_low[k]), k, -1.0));
        let high = std::array::from_fn(|k| step(ball[k] + ball[3], k, 2.0));
        let kb = b.write_card(g, &mut Vec::new());
        let flags = group_flags::BATCH | group_flags::FADES;
        let record = Record {
            low,
            high,
            error,
            clusters: b.runs.len() as u8,
            flags,
            step: 0,
            kb: kb as u8,
            ..Default::default()
        };
        all.groups.push(GroupPacks {
            record,
            parents,
            base: place_group(&b, true)?,
            near: None,
        });
        roots[0].push(u32::from(g));
        balls.push(ball);
        rows.push(Row {
            groups: 1,
            points: list.len() as u16,
            ..Default::default()
        });
        all.head.instances += list.len() as u32;
    }

    let mut list: Vec<u32> = Vec::new();
    for (m, r) in models.iter_mut().zip(&roots) {
        (m.first_root, m.root_count) = (list.len() as u32, r.len() as u32);
        list.extend(r);
    }
    all.tables = with_tables(
        &all.tables,
        &[
            table(tag::MODL, &models),
            table(tag::REAC, &reaches),
            table(tag::EDGE, &list),
        ],
    )?;
    let new = models.len() - first_model;
    all.head.models = models.len() as u32;
    all.head.model_pages += new as u32;
    all.pages = (
        rows.len() as u32,
        format::zone::today::write_part(&rows, &balls, &tints),
    );
    Ok(new)
}

/// The bundle with these tables in the place of its own.
pub(crate) fn with_tables(
    bundle: &[u8],
    new: &[([u8; 4], usize, Vec<u8>)],
) -> Result<Vec<u8>, String> {
    let word = |at: usize| {
        bundle
            .get(at..at + 4)
            .map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]]) as usize)
            .ok_or("a bundle that ends too early")
    };
    let count = word(0)?;
    let mut at = 4 + count * 12;
    let mut list = Vec::with_capacity(count);
    for i in 0..count {
        let row = 4 + i * 12;
        let (tag, stride, len) = (
            word(row)? as u32,
            word(row + 4)?,
            word(row + 4)? * word(row + 8)?,
        );
        let bytes = bundle
            .get(at..at + len)
            .ok_or("a table that ends too early")?
            .to_vec();
        at += len.next_multiple_of(4);
        let own = (tag.to_le_bytes(), stride, bytes);
        list.push(new.iter().find(|n| n.0 == own.0).cloned().unwrap_or(own));
    }
    Ok(format::read::write_bundle(&list))
}

type Pages = (Vec<Row>, Vec<[f32; 4]>, Vec<[u16; 4]>);
/// The part `PAGE`, taken apart as `today::write_part` puts it together.
fn read_pages(all: &ZoneParts, z: &ZoneFile<'_>) -> Result<Pages, String> {
    let words = aligned(&all.pages.1);
    let bytes = aligned_bytes(&words);
    let (n, rows) = (
        z.groups.records.len(),
        all.pages.0 as usize * size_of::<Row>(),
    );
    let tints = z.things().map_err(text)?.materials.len();
    let part = |from: usize, len: usize| {
        bytes
            .get(from..from + len)
            .ok_or("the part of pages is too short")
    };
    let lanes: Vec<u16> = bytemuck::pod_collect_to_vec(part(rows, n * 16)?);
    let ball = |g: usize| {
        std::array::from_fn(|k| {
            f32::from_bits(
                u32::from(lanes[2 * k * n + g]) << 16 | u32::from(lanes[(2 * k + 1) * n + g]),
            )
        })
    };
    Ok((
        bytemuck::pod_collect_to_vec(part(0, rows)?),
        (0..n).map(ball).collect(),
        bytemuck::pod_collect_to_vec(part(rows + n * 16, tints * 8)?),
    ))
}

/// All that the old file has, is in the new one too, under the same numbers.
fn same_before(z: &ZoneFile<'_>, new: &[u8]) -> Result<(), String> {
    let words = aligned(new);
    let y = ZoneFile::read(&aligned_bytes(&words)[..new.len()]).map_err(text)?;
    let (a, b) = (z.parts().map_err(text)?, y.parts().map_err(text)?);
    if a.look != b.look
        || a.tiles != b.tiles
        || a.solids != b.solids
        || a.more != b.more
        || a.fields != b.fields
    {
        return Err("something else changed too".into());
    }
    for (g, p) in a.groups.iter().enumerate() {
        let q = b.groups.get(g).ok_or("a group is gone")?;
        // Where its parents begin in the list isn't said by itself.
        if (p.record, &p.parents, &p.base, &p.near) != (q.record, &q.parents, &q.base, &q.near) {
            return Err(format!("group {g} changed"));
        }
    }
    let (old, now) = (z.models().map_err(text)?, y.models().map_err(text)?);
    let places = |m: &Model| Model {
        first_root: 0,
        root_count: 0,
        ..*m
    };
    if old.iter().zip(now).any(|(a, b)| places(a) != places(b))
        || z.reaches().map_err(text)? != &y.reaches().map_err(text)?[..old.len()]
    {
        return Err("a model changed".into());
    }
    let (rows, balls, tints) = read_pages(&a, z)?;
    let (rows_now, balls_now, tints_now) = read_pages(&b, &y)?;
    if rows_now.get(..rows.len()) != Some(&rows[..])
        || balls_now.get(..balls.len()) != Some(&balls[..])
        || tints != tints_now
    {
        return Err("a page changed".into());
    }
    Ok(())
}
