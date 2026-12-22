//! Turns a cooked `.wshard` into what the brain reads: one record per group.
//!
//! Three things in the file have no direct place in the brain's world, and are mapped here:
//! - **Pieces that vanish** have no coarser group, so no group would ever mention them.
//!   Each is hung from the smallest coarser group that encloses it.
//! - **Models** (one shape, many placements) become groups that reach over every placement.
//!   Their weight then means "how much of this may be used"; each placement takes the
//!   smaller of that and its own weight by distance.
//! - **Batches** of placements wait for the top group of every model they place.

use crate::meta::{BAND, ChildRef, MAX_KIDS, MAX_PAGES, MAX_PARENTS, Record, ZoneInfo};
use crate::pos::Box3;
use format::{NEVER, NONE, Page, Shard, group_flags, page_kind};

type Sphere = [f32; 4];

pub struct RealZone {
    pub info: ZoneInfo,
    pub ground: f32,
    pub pages: u32,
    /// By group number.
    kids: Vec<Vec<ChildRef>>,
    pub parents: Vec<Vec<u32>>,
    pub group_pages: Vec<u8>,
    /// Pieces that were hung from a group the file doesn't tie them to.
    pub hung: u32,
}

fn sphere_box(s: Sphere) -> Box3 {
    std::array::from_fn(|k| if k < 3 { s[k] - s[3] } else { s[k - 3] + s[3] })
}

fn inside(a: &Box3, b: &Box3) -> bool {
    (0..3).all(|k| a[k] >= b[k] && a[k + 3] <= b[k + 3])
}

fn join(a: &mut Box3, b: &Box3) {
    for k in 0..3 {
        a[k] = a[k].min(b[k]);
        a[k + 3] = a[k + 3].max(b[k + 3]);
    }
}

fn half_to_f32(h: u16) -> f32 {
    let (e, m) = (i32::from(h >> 10 & 31), f32::from(h & 1023));
    let v = if e == 0 { m / 1024.0 * 2f32.powi(-14) } else { (1.0 + m / 1024.0) * 2f32.powi(e - 15) };
    if h >> 15 == 1 { -v } else { v }
}

impl RealZone {
    /// Reads and checks a file. Allocates; the game does this work in the loading worker.
    pub fn read(file: &[u8]) -> Result<Self, String> {
        // Records inside must start on a 4-byte boundary.
        let mut words = vec![0u32; file.len().div_ceil(4)];
        bytemuck::cast_slice_mut::<u32, u8>(&mut words)[..file.len()].copy_from_slice(file);
        let bytes = &bytemuck::cast_slice::<u32, u8>(&words)[..file.len()];
        let shard = Shard::parse(bytes).map_err(|e| format!("{e:?}"))?;
        Self::build(&shard)
    }

    fn build(shard: &Shard<'_>) -> Result<Self, String> {
        let t = &shard.tables;
        let h = shard.root.header;
        let groups: Vec<_> = t.groups.iter().collect();
        let n = groups.len();
        let top = t.models.first().map_or(NONE, |m| m.top);
        if top == NONE {
            return Err("the zone has no top group".into());
        }
        let mut boxes: Vec<Box3> = groups.iter().map(|g| sphere_box(g.sphere)).collect();
        let mut error: Vec<f32> = groups.iter().map(|g| g.error).collect();
        let mut parents: Vec<Vec<u32>> = groups.iter().map(|g| t.parents(g).to_vec()).collect();

        // Where each model stands, how big at most, and the largest error of its batches.
        let raw = shard.decode_all_pages().map_err(|e| format!("{e:?}"))?;
        let mut words = vec![0u32; raw.len() / 4];
        bytemuck::cast_slice_mut::<u32, u8>(&mut words).copy_from_slice(&raw);
        let mut uses: Vec<Option<(Box3, f32, f32)>> = vec![None; t.models.len()];
        for (page, e) in bytemuck::cast_slice::<u32, u8>(&words).as_chunks::<{ format::PAGE_SIZE }>().0.iter().zip(t.pages.iter()) {
            if e.kind != page_kind::INSTANCES {
                continue;
            }
            let (runs, placed) = Page::parse_instances(page).map_err(|e| format!("{e:?}"))?;
            let batch = e.first_group as usize;
            for r in runs {
                let m = usize::from(r.model);
                let model = t.models.get(m).filter(|_| m > 0).ok_or("a batch places a model that isn't there")?;
                let run = placed.get(usize::from(r.first)..usize::from(r.first) + usize::from(r.count)).ok_or("placements out of range")?;
                let big = run.iter().flat_map(|i| i.scale).map(|s| half_to_f32(s).abs()).fold(0.0, f32::max);
                let u = uses[m].get_or_insert((boxes[batch], 0.0, 0.0));
                join(&mut u.0, &boxes[batch]);
                u.1 = u.1.max(big);
                u.2 = u.2.max(groups[batch].error);
                // Without a top group the model vanishes far off, so there's nothing to wait for.
                if model.top != NONE && !parents[batch].contains(&model.top) {
                    parents[batch].push(model.top);
                }
            }
        }
        for (i, g) in groups.iter().enumerate().filter(|(_, g)| g.model > 0) {
            let Some((bx, big, batch_error)) = uses[usize::from(g.model)] else { continue };
            // Any part of the model can be as near as the nearest placement.
            boxes[i] = bx;
            error[i] = if g.error == NEVER { batch_error * 1.01 / BAND } else { g.error * big };
        }

        // Batches with FADES have no error but a distance; whatever has none stays with top.
        for i in 0..n {
            if i != top as usize && error[i] >= error[top as usize] * BAND {
                if groups[i].model > 0 && uses[usize::from(groups[i].model)].is_none() {
                    continue;
                }
                return Err(format!(
                    "group {i} (tier {}, flags {:#x}) has error {}, too near its zone's {}",
                    groups[i].tier, groups[i].flags, error[i], error[top as usize]
                ));
            }
        }
        let mut kids: Vec<Vec<u32>> = vec![Vec::new(); n];
        for (i, p) in parents.iter().enumerate() {
            p.iter().for_each(|&p| kids[p as usize].push(i as u32));
        }
        let mut hung = 0;
        for i in 0..n {
            let unused = groups[i].model > 0 && uses[usize::from(groups[i].model)].is_none();
            if i == top as usize || !parents[i].is_empty() || unused {
                continue;
            }
            let fits = |p: usize| {
                p != i && groups[p].model == 0 && groups[p].flags & group_flags::BATCH == 0
                    && kids[p].len() < MAX_KIDS && error[i] <= error[p] * BAND && inside(&boxes[i], &boxes[p])
            };
            // The smallest error that will do: it then isn't looked at until it's close.
            let home = (0..n).filter(|&p| fits(p)).min_by(|&a, &b| error[a].total_cmp(&error[b]));
            let home = home.ok_or_else(|| format!("group {i} vanishes, and no coarser group has room for it"))?;
            parents[i].push(home as u32);
            kids[home].push(i as u32);
            hung += 1;
        }

        for (i, g) in groups.iter().enumerate() {
            for (what, have, most) in [
                ("finer groups", kids[i].len(), MAX_KIDS),
                ("coarser groups", parents[i].len(), MAX_PARENTS),
                ("pages", usize::from(g.page_count), MAX_PAGES),
            ] {
                if have > most {
                    return Err(format!("group {i} has {have} {what}; {most} is the most"));
                }
            }
            for &k in &kids[i] {
                if error[k as usize] > error[i] * BAND || !inside(&boxes[k as usize], &boxes[i]) {
                    return Err(format!("group {k} isn't nested in group {i}: error {} in {}", error[k as usize], error[i]));
                }
            }
        }
        let describe = |i: u32| {
            let g = groups[i as usize];
            let below: u32 = t.children(g).iter().map(|&k| groups[k as usize].triangle_count).sum();
            // Triangles this group's clusters lose when they are replaced aren't stored; the
            // usual half is close enough for the list estimate.
            let coarse = if below > 0 || g.model == 0 { 127 } else { 0 };
            ChildRef {
                bounds: ChildRef::pack_bounds(&boxes[i as usize]),
                group: i,
                first_page: g.first_page,
                error: error[i as usize],
                tris: g.triangle_count.min(65_535) as u16,
                pages: g.page_count as u8,
                parents: if i == top { 1 } else { parents[i as usize].len() as u8 },
                coarse,
                space: 0,
                shader: 255,
                tier: g.tier,
            }
        };
        let lists = kids.iter().map(|l| l.iter().map(|&k| describe(k)).collect()).collect();
        let info = ZoneInfo {
            bounds: std::array::from_fn(|k| if k < 3 { h.bounds_min[k] } else { h.bounds_max[k - 3] }),
            top: describe(top),
            far_pages: 0,
            shader_groups: shard.shader_groups.len() as u8,
        };
        Ok(Self {
            info,
            ground: h.ground,
            pages: h.page_count,
            kids: lists,
            parents,
            group_pages: groups.iter().map(|g| g.page_count as u8).collect(),
            hung,
        })
    }

    /// Finer groups, in the order of the bits in [`crate::DrawEntry::hidden`].
    pub fn kids(&self, group: u32) -> &[ChildRef] {
        &self.kids[group as usize]
    }
    /// Texture blocks aren't mapped yet: the file doesn't say how near each mip is needed.
    pub fn record(&self, group: u32) -> Record<'_> {
        Record { kids: self.kids(group), tex: &[] }
    }
}
