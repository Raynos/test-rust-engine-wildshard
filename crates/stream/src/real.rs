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

/// A group, as far as its links go.
#[derive(Clone, Debug)]
struct Piece {
    bx: Box3,
    error: f32,
    parents: Vec<u32>,
    model: usize,
    batch: bool,
    pages: usize,
}

/// Where a model stands, how big at most, and the largest error of the batches placing it.
#[derive(Clone, Copy, Debug)]
struct Use {
    bx: Box3,
    scale: f32,
    error: f32,
}

/// Ties every group to coarser ones, and checks the promises the brain relies on. Returns
/// each group's finer groups, and how many pieces had to be hung somewhere.
fn link(p: &mut [Piece], top: usize, uses: &[Option<Use>]) -> Result<(Vec<Vec<u32>>, u32), String> {
    let n = p.len();
    let unused = |g: &Piece| g.model > 0 && uses[g.model].is_none();
    for g in p.iter_mut().filter(|g| g.model > 0) {
        let Some(u) = uses[g.model] else { continue };
        // Any part of the model can be as near as the nearest placement.
        g.bx = u.bx;
        g.error = if g.error == NEVER { u.error * 1.01 / BAND } else { g.error * u.scale };
    }
    let mut kids: Vec<Vec<u32>> = vec![Vec::new(); n];
    for (i, g) in p.iter().enumerate() {
        for &q in &g.parents {
            kids.get_mut(q as usize).ok_or("a coarser group that isn't there")?.push(i as u32);
        }
    }
    let mut hung = 0;
    for i in 0..n {
        if i == top || !p[i].parents.is_empty() || unused(&p[i]) {
            continue;
        }
        let fits = |q: usize| {
            q != i && p[q].model == 0 && !p[q].batch && kids[q].len() < MAX_KIDS
                && p[i].error <= p[q].error * BAND && inside(&p[i].bx, &p[q].bx)
        };
        // The smallest error that will do: it then isn't looked at until it's close.
        let home = (0..n).filter(|&q| fits(q)).min_by(|&a, &b| p[a].error.total_cmp(&p[b].error));
        let home = home.ok_or_else(|| format!("group {i} vanishes at a distance, and no coarser group has room for it"))?;
        p[i].parents.push(home as u32);
        kids[home].push(i as u32);
        hung += 1;
    }
    for (i, g) in p.iter().enumerate() {
        for (what, have, most) in
            [("finer groups", kids[i].len(), MAX_KIDS), ("coarser groups", g.parents.len(), MAX_PARENTS), ("pages", g.pages, MAX_PAGES)]
        {
            if have > most {
                return Err(format!("group {i} has {have} {what}; {most} is the most"));
            }
        }
        for &k in &kids[i] {
            let k = &p[k as usize];
            if k.error > g.error * BAND || !inside(&k.bx, &g.bx) {
                return Err(format!("a group with error {} isn't nested in group {i}, with error {}", k.error, g.error));
            }
        }
    }
    Ok((kids, hung))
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
        let top = t.models.first().map_or(NONE, |m| m.top);
        if top == NONE {
            return Err("the zone has no top group".into());
        }
        let mut pieces: Vec<Piece> = groups
            .iter()
            .map(|g| Piece {
                bx: sphere_box(g.sphere),
                error: g.error,
                parents: t.parents(g).to_vec(),
                model: usize::from(g.model),
                batch: g.flags & group_flags::BATCH != 0,
                pages: usize::from(g.page_count),
            })
            .collect();

        // Where each model stands, how big at most, and the largest error of its batches.
        let raw = shard.decode_all_pages().map_err(|e| format!("{e:?}"))?;
        let mut words = vec![0u32; raw.len() / 4];
        bytemuck::cast_slice_mut::<u32, u8>(&mut words).copy_from_slice(&raw);
        let mut uses: Vec<Option<Use>> = vec![None; t.models.len()];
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
                let at = pieces.get(batch).ok_or("a batch without a group")?;
                let u = uses[m].get_or_insert(Use { bx: at.bx, scale: 0.0, error: 0.0 });
                join(&mut u.bx, &at.bx);
                u.scale = u.scale.max(big);
                u.error = u.error.max(at.error);
                // Without a top group the model vanishes far off, so there's nothing to wait for.
                if model.top != NONE && !pieces[batch].parents.contains(&model.top) {
                    pieces[batch].parents.push(model.top);
                }
            }
        }
        let (kids, hung) = link(&mut pieces, top as usize, &uses)?;
        let describe = |i: u32| {
            let g = groups[i as usize];
            let below: u32 = t.children(g).iter().map(|&k| groups[k as usize].triangle_count).sum();
            // Triangles this group's clusters lose when they are replaced aren't stored; the
            // usual half is close enough for the list estimate.
            let coarse = if below > 0 || g.model == 0 { 127 } else { 0 };
            ChildRef {
                bounds: ChildRef::pack_bounds(&pieces[i as usize].bx),
                group: i,
                first_page: g.first_page,
                error: pieces[i as usize].error,
                tris: g.triangle_count.min(65_535) as u16,
                pages: g.page_count as u8,
                parents: if i == top { 1 } else { pieces[i as usize].parents.len() as u8 },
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
            parents: pieces.into_iter().map(|p| p.parents).collect(),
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

#[cfg(test)]
mod tests {
    use super::*;

    fn piece(half: f32, error: f32, parents: &[u32], model: usize, batch: bool) -> Piece {
        let bx = [-half, -half, -half, half, half, half];
        Piece { bx, error, parents: parents.to_vec(), model, batch, pages: 1 }
    }

    /// Top, two steps below it, a piece that vanishes, a batch, and its model in two steps.
    fn zone() -> (Vec<Piece>, Vec<Option<Use>>) {
        let p = vec![
            piece(300.0, 32.0, &[], 0, false),
            piece(200.0, 16.0, &[0], 0, false),
            piece(100.0, 8.0, &[1], 0, false),
            piece(50.0, 1.0, &[], 0, false),
            piece(60.0, 2.0, &[2, 5], 0, true),
            piece(1.0, NEVER, &[], 1, false),
            piece(1.0, 0.25, &[5], 1, false),
        ];
        let bx = p[4].bx;
        (p, vec![None, Some(Use { bx, scale: 2.0, error: 2.0 })])
    }

    #[test]
    fn everything_can_be_found_from_the_top() {
        let (mut p, uses) = zone();
        let (kids, hung) = link(&mut p, 0, &uses).unwrap();
        assert_eq!(hung, 2, "the vanishing piece and the model");
        assert_eq!(p[3].parents, [2], "the smallest that encloses it");
        assert_eq!((p[6].error, p[6].bx), (0.5, uses[1].unwrap().bx), "scaled, and wherever it stands");
        let mut seen = vec![false; p.len()];
        let mut next = vec![0u32];
        while let Some(i) = next.pop() {
            seen[i as usize] = true;
            next.extend(&kids[i as usize]);
        }
        assert!(seen.iter().all(|&s| s), "{seen:?}");
    }

    #[test]
    fn broken_promises_are_refused() {
        let refuse = |change: &dyn Fn(&mut Vec<Piece>)| {
            let (mut p, uses) = zone();
            change(&mut p);
            link(&mut p, 0, &uses).expect_err("must be refused")
        };
        assert!(refuse(&|p| p[2].error = 13.0).contains("isn't nested"), "too little error between steps");
        assert!(refuse(&|p| p[2].bx[3] = 201.0).contains("isn't nested"), "sticks out");
        assert!(refuse(&|p| p[1].pages = 17).contains("17 pages"));
        assert!(refuse(&|p| p[3].bx[3] = 400.0).contains("vanishes"), "nothing encloses it");
        assert!(refuse(&|p| p.extend(vec![piece(9.0, 0.1, &[2], 0, false); 32])).contains("finer groups"));
        assert!(refuse(&|p| p[2].parents = vec![1; 9]).contains("9 coarser"));
        assert!(refuse(&|p| p[2].parents = vec![99]).contains("isn't there"));
    }
}
