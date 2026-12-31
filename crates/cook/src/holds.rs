//! Makes what a plainer file draws hold people, as it does in the richer file of the same zone.
//!
//! The shapes come out of the richer file's own solids, so nothing is simplified a second time, and no scene pack is needed.
//! A solid triangle is taken over if the plainer file draws something all along it and has nothing solid there itself. So
//! nothing becomes solid where one sees nothing. Of all such triangles only those count that belong to a box of the list, or to
//! something thin and high beside a floor: what else a phone lets one through is no barrier, and there is no room for all of it.
//!
//! And the other way round: what holds people in the plainer file where it draws nothing goes, if the richer one has nothing there
//! either. That was how the south gate of a city stood shut on phones. If the richer file is solid there it stays, though nobody
//! sees it: it may keep people out of a pit. All other solid pages stay as they are, and the new ones stand behind them.

use crate::borrow::Wanted;
use crate::bvh::Bvh;
use crate::renew::aligned;
use crate::solid::Tri;
use format::coder::{self, write::Written};
use format::solid::{COPIES, LAND, LEAF, SLOT, Solid, SolidPage, SolidView, hash8, write_tables};
use format::zone::{Pack, SOLIDS, Unpacker, ZoneFile, half, packing, table};
use format::{PAGE_SIZE, Page, Shard, page_kind, tag};
use glam::{Mat3, Quat, Vec3};
use rayon::prelude::*;
use rustc_hash::{FxHashMap, FxHashSet};

/// Metres between a solid shape and the drawn one, at most: `solid::ERROR` and the finest steps of both files' places.
const SEEN: f32 = 0.12;
/// Metres to the nearest solid shape from which on a place counts as open.
const OPEN: f32 = 0.1;
/// Metres between the points of a triangle that are looked at.
const STEP: f32 = 0.2;
/// A triangle whose sides are all shorter is the end of a bar. Nobody comes to it but along the bar, whose sides hold.
const END: f32 = 0.15;
/// Of a barrier: metres to its other side at most, and how much of it stands over the floor beside it at least.
const THIN: f32 = 0.2;
const HIGH: f32 = 0.6;
/// Metres around a place on a barrier that belong to it.
const AROUND: f32 = 0.25;
/// An unseen wall: metres around it in which nothing may be, how high it is at least, and how much of its foot doesn't count, for
/// that stands on a floor which is seen.
const BARE: f32 = 0.3;
const WALL: f32 = 0.7;
const FOOT: f32 = 0.4;
/// Metres over that foot up to which something steep is the edge of the floor, such as a kerb, and no wall.
const KERB: f32 = 0.1;

fn text(e: format::Error) -> String {
    e.to_string()
}

/// A triangle as a key: the same whichever corner comes first, since a packer turns them.
fn bits(t: &Tri) -> [[u32; 3]; 3] {
    let mut key = t.map(|p| (p + 0.0).to_array().map(f32::to_bits));
    let least = (0..3).min_by_key(|&i| key[i]).unwrap_or(0);
    key.rotate_left(least);
    key
}

/// Points all over a triangle, its corners and its middle among them.
pub fn points_on(t: &Tri) -> Vec<Vec3> {
    let long = (0..3)
        .map(|k| t[k].distance(t[(k + 1) % 3]))
        .fold(0.0, f32::max);
    let n = ((long / STEP).ceil() as usize).clamp(2, 64);
    let at = |i: usize, j: usize| {
        t[0] + (t[1] - t[0]) * (i as f32 / n as f32) + (t[2] - t[0]) * (j as f32 / n as f32)
    };
    let mut list: Vec<Vec3> = (0..=n)
        .flat_map(|i| (0..=n - i).map(move |j| (i, j)))
        .map(|(i, j)| at(i, j))
        .collect();
    list.push((t[0] + t[1] + t[2]) / 3.0);
    list
}

/// Every solid triangle of a zone file where it stands, with its kind.
pub fn solid_in(z: &ZoneFile<'_>) -> Result<Vec<(Tri, u8)>, String> {
    let Some(s) = z.solid().map_err(text)? else {
        return Ok(vec![]);
    };
    let open = |i: usize| -> Result<Box<[u32; SLOT]>, String> {
        let (mut u, mut page) = (Unpacker::default(), Box::new([0; SLOT]));
        s.unpack(i, z.pack(SOLIDS, i, &mut u).map_err(text)?, &mut page)
            .map_err(text)?;
        Ok(page)
    };
    let pages: Vec<Box<[u32; SLOT]>> = (0..s.pages.len())
        .into_par_iter()
        .map(open)
        .collect::<Result<_, _>>()?;
    let mut out = vec![];
    for (page, p) in pages.iter().zip(s.pages) {
        let v = SolidView::new(&page[..]);
        let real = |t: &[u16; 3]| !coder::solid::empty(t);
        if p.kind == LAND {
            let all = v.tris.iter().zip(v.kinds).filter(|t| real(t.0));
            out.extend(
                all.map(|(t, k)| (t.map(|p| Vec3::from(v.at(v.points[usize::from(p)]))), *k)),
            );
        } else if p.kind == COPIES {
            for c in v.copies {
                let shape = &s.shapes[c.shape as usize];
                let of = SolidView::new(&pages[shape.page as usize][..]);
                let list = shape.first_leaf as usize * LEAF
                    ..(shape.first_leaf + shape.leaves) as usize * LEAF;
                let to = |p: u16| {
                    let p = of.at(of.points[usize::from(p)]);
                    Vec3::from_array(std::array::from_fn(|r| {
                        c.m[r * 4] * p[0]
                            + c.m[r * 4 + 1] * p[1]
                            + c.m[r * 4 + 2] * p[2]
                            + c.m[r * 4 + 3]
                    }))
                };
                let all = of.tris[list.clone()]
                    .iter()
                    .zip(&of.kinds[list])
                    .filter(|t| real(t.0));
                out.extend(all.map(|(t, k)| (t.map(to), *k)));
            }
        }
    }
    Ok(out)
}

/// Every triangle that a zone file draws at full detail, where it stands, copies too.
pub fn drawn_in(file: &[u8]) -> Result<Vec<Tri>, String> {
    let made = crate::back::back(file)?;
    let mut fine: FxHashMap<u32, Vec<Tri>> = FxHashMap::default();
    for l in crate::levels::read(&made)?
        .0
        .into_iter()
        .filter(|l| l.from == 0.0)
    {
        fine.entry(l.model).or_default().extend(l.tris);
    }
    let words = aligned(&made);
    let s = Shard::parse(&bytemuck::cast_slice(&words)[..made.len()]).map_err(text)?;
    let pages = aligned(&s.decode_all_pages().map_err(text)?);
    let pages: &[u8] = bytemuck::cast_slice(&pages);
    let mut out = fine.remove(&0).unwrap_or_default();
    for (i, _) in s
        .tables
        .pages
        .iter()
        .enumerate()
        .filter(|(_, e)| e.kind == page_kind::INSTANCES)
    {
        let (runs, list) =
            Page::parse_instances(&pages[i * PAGE_SIZE..][..PAGE_SIZE]).map_err(text)?;
        for r in runs {
            let Some(shape) = fine.get(&u32::from(r.model)) else {
                continue;
            };
            for c in &list[r.first as usize..][..r.count as usize] {
                let [x, y, z] = c.rot.map(|v| f32::from(v) / 32767.0);
                let turn = Mat3::from_quat(Quat::from_xyzw(
                    x,
                    y,
                    z,
                    (1.0 - x * x - y * y - z * z).max(0.0).sqrt(),
                ));
                let (at, to) = (
                    Vec3::from(c.pos),
                    turn * Mat3::from_diagonal(Vec3::from(c.scale.map(half::decode))),
                );
                out.extend(shape.iter().map(|t| t.map(|p| at + to * p)));
            }
        }
    }
    Ok(out)
}

fn plain(list: &[(Tri, u8)]) -> Vec<Tri> {
    list.iter().map(|t| t.0).collect()
}
fn facing(t: &Tri) -> Vec3 {
    (t[1] - t[0]).cross(t[2] - t[0]).normalize_or_zero()
}

/// Which of `own` hold people where neither file has anything: high steep ones, and then what lies on them, as the top of a wall does.
/// `rich` is all that is solid in the richer file. Not even a low wall of it may stand there: only the floor and its edge don't count.
pub fn unseen(seen: &Bvh, rich: &[Tri], own: &[Tri]) -> Vec<bool> {
    let steep: Vec<Tri> = rich
        .iter()
        .filter(|t| facing(t).y.abs() <= 0.7)
        .copied()
        .collect();
    let (rich, steep) = (Bvh::new(rich), Bvh::new(&steep));
    // Whatever ends at or below the kerb's height is further from each place than that place is over it.
    let alone = |t: &Tri, low: f32| {
        let near = |p: &Vec3| (p.y - low - KERB).min(BARE);
        let bare = |p: &Vec3| near(p) <= 0.0 || steep.nearest(*p, near(p)).is_none();
        points_on(t).iter().all(bare)
    };
    let wall = |t: &Tri| {
        let (low, high) = (t[0].min(t[1]).min(t[2]).y, t[0].max(t[1]).max(t[2]).y);
        let bare = |p: &Vec3| seen.nearest(*p, BARE).is_none() && rich.nearest(*p, BARE).is_none();
        high - low >= WALL
            && facing(t).y.abs() <= 0.35
            && points_on(t).iter().filter(|p| p.y >= low + FOOT).all(bare)
            && alone(t, low)
    };
    let mut gone: Vec<bool> = own.par_iter().map(wall).collect();
    let walls = Bvh::new(
        &own.iter()
            .zip(&gone)
            .filter(|t| *t.1)
            .map(|t| *t.0)
            .collect::<Vec<_>>(),
    );
    let on = |t: &Tri| {
        let points = points_on(t);
        points.iter().all(|p| walls.nearest(*p, THIN).is_some())
            && points.iter().all(|p| seen.nearest(*p, SEEN).is_none())
            && alone(t, f32::MIN)
    };
    if !walls.is_empty() {
        gone.par_iter_mut()
            .zip(own)
            .filter(|(g, _)| !**g)
            .for_each(|(g, t)| *g = on(t));
    }
    gone
}

/// `all` is the tree of `rich`. Those of `rich` that `seen` shows all along and where `own` leaves a hole, if they are of a box of the list or of a barrier.
pub fn missing(
    seen: &Bvh,
    all: &Bvh,
    own: &[(Tri, u8)],
    rich: &[(Tri, u8)],
    boxes: &[Wanted],
) -> Vec<(Tri, u8)> {
    let own = Bvh::new(&plain(own));
    let lacks = |t: &Tri| {
        let points = points_on(t);
        (0..3).any(|k| t[k].distance(t[(k + 1) % 3]) >= END)
            && points.iter().any(|p| own.nearest(*p, OPEN).is_none())
            && points.iter().all(|p| seen.nearest(*p, SEEN).is_some())
    };
    let list: Vec<(Tri, u8)> = rich.par_iter().filter(|t| lacks(&t.0)).copied().collect();
    // Each place on a barrier as a triangle without area, so that a tree finds the nearest.
    let barrier: Vec<Tri> = list
        .par_iter()
        .flat_map_iter(|t| {
            points_on(&t.0)
                .into_iter()
                .filter(|p| bars(all, rich, &t.0, *p))
                .map(|p| [p; 3])
                .collect::<Vec<_>>()
        })
        .collect();
    let (barrier, boxes) = (Bvh::new(&barrier), Boxes::new(boxes));
    let counts = |t: &Tri| {
        boxes.hold(t)
            || points_on(t)
                .iter()
                .any(|p| barrier.nearest(*p, AROUND).is_some())
    };
    list.into_par_iter().filter(|t| counts(&t.0)).collect()
}

/// Does a triangle bar the way at this place: is it steep and thin, with a floor beside it where somebody has room to stand, over
/// which it reaches up?
fn bars(all: &Bvh, rich: &[(Tri, u8)], t: &Tri, p: Vec3) -> bool {
    let n = facing(t);
    if n == Vec3::ZERO || n.y.abs() > 0.35 || all.first(p - n * 0.005, -n, THIN).is_none() {
        return false;
    }
    let out = n.with_y(0.0).normalize();
    let stand = p + out * 0.35;
    let Some((down, floor)) = all.hit(stand, -Vec3::Y, 1.5) else {
        return false;
    };
    let up = facing(&rich[floor as usize].0).y;
    let head = stand.with_y(stand.y - down + 1.75);
    up >= 0.7
        && p.y - (stand.y - down) >= HIGH
        && all.first(head, -out, 0.8).is_none()
        && all.first(stand, Vec3::Y, 1.2).is_none()
}

/// Finds the box that holds a triangle.
struct Boxes<'a> {
    list: &'a [Wanted],
    cells: FxHashMap<[i32; 3], Vec<usize>>,
}
impl<'a> Boxes<'a> {
    const CELL: f32 = 2.0;
    fn new(list: &'a [Wanted]) -> Self {
        let mut cells: FxHashMap<[i32; 3], Vec<usize>> = FxHashMap::default();
        for (i, b) in list.iter().enumerate() {
            let half = Vec3::AXES
                .iter()
                .zip(b.size.to_array())
                .map(|(a, s)| (b.turn * *a * s / 2.0).abs())
                .sum::<Vec3>()
                + SEEN;
            let (low, high) = (
                ((b.at - half) / Self::CELL).floor().as_ivec3(),
                ((b.at + half) / Self::CELL).floor().as_ivec3(),
            );
            for x in low.x..=high.x {
                for y in low.y..=high.y {
                    (low.z..=high.z).for_each(|z| cells.entry([x, y, z]).or_default().push(i));
                }
            }
        }
        Self { list, cells }
    }
    fn hold(&self, t: &Tri) -> bool {
        let middle = (t[0] + t[1] + t[2]) / 3.0;
        let near = self
            .cells
            .get(&(middle / Self::CELL).floor().as_ivec3().to_array());
        near.into_iter().flatten().any(|&i| {
            let b = &self.list[i];
            t.iter().all(|p| {
                (b.turn.inverse() * (*p - b.at))
                    .abs()
                    .cmple(b.size / 2.0 + 0.03)
                    .all()
            })
        })
    }
}

/// The pages of land without the triangles that `goes` names, by the number of the page. All that stays, stays where it is.
fn without(z: &ZoneFile<'_>, goes: &dyn Fn(&Tri) -> bool) -> Result<Vec<(usize, Vec<u8>)>, String> {
    let s = z
        .solid()
        .map_err(text)?
        .ok_or("the zone has nothing solid")?;
    let mut out = vec![];
    for (i, _) in s.pages.iter().enumerate().filter(|(_, p)| p.kind == LAND) {
        let (mut u, mut page) = (Unpacker::default(), Box::new([0; SLOT]));
        s.unpack(i, z.pack(SOLIDS, i, &mut u).map_err(text)?, &mut page)
            .map_err(text)?;
        let v = SolidView::new(&page[..]);
        let at = |t: &[u16; 3]| t.map(|p| Vec3::from(v.at(v.points[usize::from(p)])));
        let stay: Vec<bool> = v
            .tris
            .iter()
            .map(|t| !coder::solid::empty(t) && !goes(&at(t)))
            .collect();
        let real = v.tris.iter().filter(|t| !coder::solid::empty(t)).count();
        let left = stay.iter().filter(|s| **s).count();
        if left == real {
            continue;
        }
        if left == 0 {
            return Err(format!("solid page {i} would be empty"));
        }
        // The leaves stay as they are, with holes in them, and the points in the order in which they are first used.
        let mut all =
            coder::solid::triangles(&page[..]).ok_or("a page of land without triangles")?;
        let (old, mut number) = (std::mem::take(&mut all.points), FxHashMap::default());
        for ((t, kind), stays) in all.tris.iter_mut().zip(&mut all.kinds).zip(stay) {
            if !stays {
                (*t, *kind) = ([0; 3], 0);
                continue;
            }
            *t = t.map(|p| {
                *number.entry(p).or_insert_with(|| {
                    all.points.push(old[usize::from(p)]);
                    all.points.len() as u16 - 1
                })
            });
        }
        out.push((
            i,
            Written::solid(&all)
                .and_then(|w| w.pack_solid(coder::Tables::ours()))
                .map_err(text)?,
        ));
    }
    Ok(out)
}

/// These packs with some changed and with the triangles on new pages behind them, and the tables of all.
fn with_more(
    z: &ZoneFile<'_>,
    own: &[Pack],
    changed: Vec<(usize, Vec<u8>)>,
    more: Vec<(Tri, u8)>,
) -> Result<(Vec<Pack>, Vec<u8>), String> {
    let s = z
        .solid()
        .map_err(text)?
        .ok_or("the zone has nothing solid")?;
    let (mut packs, mut pages) = (own.to_vec(), s.pages.to_vec());
    for (i, stored) in changed {
        packs[i] = Pack {
            packing: packing::SOLID,
            stored,
        };
    }
    let mut offset = 0;
    for (p, pack) in pages.iter_mut().zip(&packs) {
        (p.offset, p.stored, p.hash) = (offset, pack.stored.len() as u32, hash8(&pack.stored));
        offset += p.stored;
    }
    for (page, raw) in crate::solid::land(more) {
        let stored = pack(&raw)?;
        pages.push(SolidPage {
            offset,
            stored: stored.len() as u32,
            hash: hash8(&stored),
            ..page
        });
        offset += stored.len() as u32;
        packs.push(Pack {
            packing: packing::SOLID,
            stored,
        });
    }
    let tables = write_tables(s.head.error, &pages, s.shapes, s.needs);
    if tables.len() > format::solid::MAX_TABLES || pages.len() > format::solid::MAX_PAGES {
        return Err(format!("{} solid pages are too many", pages.len()));
    }
    let words = aligned(&tables);
    let t = Solid::parse(
        &bytemuck::cast_slice(&words)[..tables.len()],
        u64::from(offset),
    )
    .map_err(text)?;
    packs.iter().enumerate().try_for_each(|(i, p)| {
        t.unpack(i, &p.stored, &mut Box::new([0; SLOT]))
            .map_err(text)
    })?;
    Ok((packs, tables))
}

/// A page as a file stores it, by whichever packer makes it shorter.
fn pack(raw: &[u8]) -> Result<Vec<u8>, String> {
    let zipped = crate::store::packed(&format::solid::filter(raw).map_err(text)?, 19);
    let page = SolidPage {
        stored: zipped.len() as u32,
        hash: hash8(&zipped),
        ..Default::default()
    };
    let words = aligned(&write_tables(1.0, &[page], &[], &[]));
    let mut room = Box::new([0; SLOT]);
    Solid::trusted(bytemuck::cast_slice(&words))
        .and_then(|s| s.unpack(0, &zipped, &mut room))
        .map_err(text)?;
    let Some(tris) = coder::solid::triangles(&room[..]) else {
        return Ok(zipped);
    };
    let short = Written::solid(&tris)
        .and_then(|w| w.pack_solid(coder::Tables::ours()))
        .map_err(text)?;
    Ok(if short.len() < zipped.len() {
        short
    } else {
        zipped
    })
}

/// The bytes of `file` with the boxes and barriers that it draws solid where they are in `richer`, and a line about it.
pub fn put(file: &[u8], richer: &[u8], boxes: &[Wanted]) -> Result<(Vec<u8>, String), String> {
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
    let (own, theirs) = (solid_in(&z)?, solid_in(&rich)?);
    let (seen, there) = (Bvh::new(&drawn_in(file)?), Bvh::new(&plain(&theirs)));
    let gone: FxHashSet<[[u32; 3]; 3]> = own
        .iter()
        .zip(unseen(&seen, &plain(&theirs), &plain(&own)))
        .filter(|t| t.1)
        .map(|(t, _)| bits(&t.0))
        .collect();
    let changed = without(&z, &|t| gone.contains(&bits(t)))?;
    let new_pages: Vec<usize> = changed.iter().map(|c| c.0).collect();
    let more = missing(&seen, &there, &own, &theirs, boxes);
    let (count, before) = (more.len(), all.solids.len());
    let (solids, tables) = with_more(&z, &all.solids, changed, more)?;
    all.solids = solids;
    all.tables = crate::borrow::with_tables(&all.tables, &[table(tag::SOLI, &tables)])?;
    let new = all.write(&zip).map_err(text)?;

    let words = aligned(&new);
    let y = ZoneFile::read(&bytemuck::cast_slice(&words)[..new.len()]).map_err(text)?;
    let (a, b) = (z.parts().map_err(text)?, y.parts().map_err(text)?);
    let same = |(p, q): (&format::zone::GroupPacks, &format::zone::GroupPacks)| {
        (p.record, &p.parents, &p.base, &p.near) == (q.record, &q.parents, &q.base, &q.near)
    };
    let groups = a.groups.len() == b.groups.len() && a.groups.iter().zip(&b.groups).all(same);
    if !groups
        || a.look != b.look
        || a.tiles != b.tiles
        || a.more != b.more
        || a.fields != b.fields
        || a.pages != b.pages
    {
        return Err("something else changed too".into());
    }
    let changed: Vec<usize> = (0..before)
        .filter(|&i| b.solids[i] != a.solids[i])
        .collect();
    if changed != new_pages || b.solids.len() != all.solids.len() {
        return Err("another solid page of before changed".into());
    }
    // All of before is still there but what was to go, and all that is new is what was to come.
    let now: FxHashSet<_> = solid_in(&y)?.iter().map(|t| bits(&t.0)).collect();
    if own
        .iter()
        .map(|t| bits(&t.0))
        .any(|t| now.contains(&t) == gone.contains(&t))
    {
        return Err("another solid triangle of before changed".into());
    }
    let size = |p: &[Pack]| p.iter().map(|p| p.stored.len()).sum::<usize>();
    let (pages, bytes) = (
        b.solids.len() - before,
        size(&b.solids) as i64 - size(&a.solids) as i64,
    );
    let (gone, touched) = (gone.len(), changed.len());
    Ok((
        new,
        format!(
            "{count} solid triangles more, on {pages} new pages. {gone} went that stood unseen, on {touched} of the {before} pages of before. {bytes} bytes more. All else is the same to the byte."
        ),
    ))
}
