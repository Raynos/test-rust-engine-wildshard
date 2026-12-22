//! What a shard costs, in words an author can use.

use crate::dag::Dag;
use crate::pages::Packed;
use crate::scene::{Set, Source};
use crate::wspack::Pack;
use format::types::{page_flags, page_kind};
use format::write::ShardParts;
use format::{NONE, PAGE_SIZE};
use std::fmt::Write as _;

pub const WARN_BYTES: usize = 52_000_000;

#[derive(Clone, Debug, Default)]
struct Tier {
    pages: usize,
    near: usize,
    batches: usize,
    triangles: usize,
    points: usize,
    stored: usize,
    used: usize,
}

#[derive(Clone, Debug, Default)]
pub struct Report {
    head: String,
    tiers: Vec<Tier>,
    parts: Vec<(String, usize)>,
    costly: Vec<(String, usize, usize)>,
    /// For each error: triangles and pages of the zone's own shape, then the same for
    /// models, counting every copy's triangles.
    cuts: Vec<[usize; 4]>,
    notes: Vec<String>,
    pub text: String,
}

impl Report {
    pub fn new(pack: &Pack, dags: &[Dag], packed: &Packed, sets: &[Set], src: &[Source]) -> Self {
        let mut r = Self { tiers: vec![Tier::default(); 12], ..Default::default() };
        let z = &pack.json.zone;
        let placed: usize = sets.iter().map(|s| s.list.len() * src[s.mesh].tris.len()).sum();
        let unique: usize = src.iter().map(|s| s.tris.len()).sum();
        let own = crate::cook::finest_triangles(&dags[0]);
        let models: usize = dags[1..].iter().map(crate::cook::finest_triangles).sum();
        let _ = writeln!(r.head, "{} ({}), source {}", z.name, z.slug, z.source);
        let _ = writeln!(
            r.head,
            "  source: {unique} triangles, {placed} with every copy counted\n  \
             finest level: {own} in the zone's own shape, {models} in {} models",
            dags.len() - 1,
        );
        for (i, p) in packed.pages.iter().enumerate() {
            let t = &mut r.tiers[p.tier.min(11) as usize];
            match p.kind {
                page_kind::GEOMETRY => {
                    t.pages += 1;
                    t.triangles += p.triangle_count as usize;
                    t.points += p.point_count as usize;
                    t.used += 64
                        + p.cluster_count as usize * 64
                        + p.point_count as usize * 20
                        + p.triangle_count as usize * 4;
                }
                page_kind::NEAR => t.near += 1,
                _ => t.batches += 1,
            }
            let _ = i;
        }
        r.cuts = (0..12).map(|t| full_cut(dags, packed, format::lod::tier_error(t))).collect();
        // What each mesh costs, by its unique triangles and by every copy.
        let mut by_mesh: Vec<(String, usize, usize)> = src
            .iter()
            .zip(&pack.json.meshes)
            .enumerate()
            .map(|(i, (s, m))| {
                let copies: usize = sets.iter().filter(|x| x.mesh == i).map(|x| x.list.len()).sum();
                (m.name.clone(), s.tris.len(), copies)
            })
            .collect();
        by_mesh.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
        by_mesh.truncate(8);
        r.costly = by_mesh;
        for l in &pack.json.losses {
            r.notes.push(format!("lost on the way into the pack: {l}"));
        }
        let c = crate::records::colliders_left_out(pack);
        if c > 0 {
            r.notes.push(format!("{c} colliders are left out until walking arrives"));
        }
        r
    }

    pub fn warn(&mut self, list: Vec<String>) {
        self.notes.extend(list.into_iter().map(|w| format!("WARNING: {w}")));
    }

    pub fn finish(&mut self, shard: &ShardParts, file: &[u8], clock: Vec<(String, f64)>) {
        for (s, first) in shard.segments.iter().scan(0usize, |at, s| {
            let first = *at;
            *at += s.page_count as usize;
            Some((s, first))
        }) {
            self.tiers[shard.pages[first].tier.min(11) as usize].stored += s.stored.len();
        }
        if let Ok(root) = format::Root::parse(file) {
            for c in root.chunks {
                let mut name = c.tag.escape_ascii().to_string();
                if c.part > 0 {
                    name += " near";
                }
                self.parts.push((name, c.len as usize));
            }
        }
        self.parts.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
        let mut t = std::mem::take(&mut self.head);
        let mb = |n: usize| n as f64 / 1e6;
        let _ = writeln!(
            t,
            "  file: {:.2} MB, {} pages of 16 KiB ({:.1} MB unpacked)",
            mb(file.len()),
            shard.pages.len(),
            mb(shard.pages.len() * PAGE_SIZE)
        );
        let _ = writeln!(t, "\n  tier  error to    pages  near  batch  triangles  tri/page  full   stored MB");
        for (i, tier) in self.tiers.iter().enumerate().rev() {
            if tier.pages + tier.near + tier.batches == 0 {
                continue;
            }
            let n = tier.pages.max(1);
            let _ = writeln!(
                t,
                "  T{i:<4} {:>7.3} m  {:>6}  {:>4}  {:>5}  {:>9}  {:>8}  {:>3}%  {:>10.3}",
                format::lod::tier_error(i as u8 + 1),
                tier.pages,
                tier.near,
                tier.batches,
                tier.triangles,
                tier.triangles / n,
                tier.used * 100 / (n * PAGE_SIZE),
                mb(tier.stored),
            );
        }
        let _ = writeln!(
            t,
            "\n  the whole zone at one level (it can be no finer than this at that distance)\n  \
             error up to     from    own triangles  pages   copies' triangles  pages"
        );
        for (i, c) in self.cuts.iter().enumerate().rev() {
            let error = format::lod::tier_error(i as u8);
            let _ = writeln!(
                t,
                "  cut {error:>7.3} m {:>7.0} m  {:>13}  {:>5}  {:>18}  {:>5}",
                error * format::lod::K_OVER_LIMIT,
                c[0],
                c[1],
                c[2],
                c[3],
            );
        }
        let far = shard.far.as_ref();
        if let Some(f) = far {
            let _ = writeln!(
                t,
                "  far record: {} triangles, {} points, {:.1} m from the source",
                f.header.triangle_count, f.header.point_count, f.header.error
            );
        }
        let pinned = shard.pages.iter().filter(|p| p.flags & page_flags::PINNED != 0).count();
        if pinned > 0 {
            let top = shard.models.first().and_then(|m| (m.top != NONE).then_some(m.top));
            let error = top.map_or(0.0, |g| shard.groups[g as usize].error);
            let _ = writeln!(
                t,
                "  better far shape: {pinned} pages stay loaded, since the far record alone is \
                 good only past {:.1} km",
                error * format::lod::K_OVER_LIMIT / 1000.0
            );
        }
        let _ = writeln!(t, "\n  bytes by part:");
        for (name, n) in self.parts.iter().filter(|p| p.1 > 0) {
            let _ = writeln!(t, "    {name:<10} {n:>10}");
        }
        let _ = writeln!(t, "\n  largest meshes (triangles, copies):");
        for (name, tris, copies) in &self.costly {
            let _ = writeln!(t, "    {name:<32} {tris:>8} x {copies}");
        }
        if file.len() > WARN_BYTES {
            let _ = writeln!(t, "\n  WARNING: over 52 MB. The parts above are in order of cost.");
        }
        for n in &self.notes {
            let _ = writeln!(t, "  note: {n}");
        }
        let _ = writeln!(t, "\n  time:");
        let mut before = 0.0;
        for (name, at) in clock {
            let _ = writeln!(t, "    {name:<24} {:>7.2} s", at - before);
            before = at;
        }
        self.text = t;
    }
}

/// What is drawn when everything is as coarse as `error` allows, and the pages that must be
/// loaded for it. The far record is free, since it is always there.
fn full_cut(dags: &[Dag], packed: &Packed, error: f32) -> [usize; 4] {
    let mut out = [0; 4];
    let on = |m: usize, g: usize| {
        let d = &dags[m];
        d.groups[g].error == format::NEVER || d.groups[g].error * d.scale > error
    };
    let hidden = |m: usize, source: u32| source != NONE && on(m, source as usize);
    let drawn = |m: usize| -> usize {
        let groups = dags[m].groups.iter().enumerate().filter(|(g, _)| on(m, *g));
        let clusters = groups.flat_map(|(_, g)| &g.clusters);
        clusters.filter(|c| !hidden(m, c.source)).map(|c| c.tris.len()).sum()
    };
    out[0] = drawn(0);
    // Copies count only while their batch is drawn.
    let mut near: rustc_hash::FxHashSet<usize> = Default::default();
    for (g, group) in dags[0].groups.iter().enumerate() {
        if let Some(b) = group.batch.filter(|_| on(0, g)) {
            for run in &packed.runs[b] {
                near.insert(run.model as usize);
                out[2] += run.count as usize * drawn(run.model as usize);
            }
        }
    }
    let mut pages: [rustc_hash::FxHashSet<u32>; 2] = Default::default();
    for (m, d) in dags.iter().enumerate().filter(|(m, _)| *m == 0 || near.contains(m)) {
        for g in (0..d.groups.len()).filter(|&g| on(m, g)) {
            let f = &packed.groups[packed.numbers[m][g] as usize];
            pages[(m > 0) as usize].extend(f.first_page..f.first_page + f.page_count as u32);
        }
    }
    (out[1], out[3]) = (pages[0].len(), pages[1].len());
    out
}
