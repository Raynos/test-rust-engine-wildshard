//! The worst shapes of a world: how many pixels each copy and part could move in one step, worked out from
//! its zone files alone. This never runs the streamer or the card's shaders, so it is a list of where to look
//! and NO PROOF that nothing jumps: `no_jump_turns.rs` and `pace.rs` run the streamer.
//! NO_JUMPS_WORLD=/path/world.wsworld cargo test --release -p stream --test no_jumps -- --ignored --nocapture
//! By Astra.
#[path = "no_jumps/contract.rs"]
mod contract;

use format::{
    NONE, PAGE_SIZE, Page, Shard, cluster_flags as cf, codec::Decoder, field::Fields, page_kind,
    world::World,
};
use std::{collections::BTreeMap, fs, path::PathBuf};
use stream::real::half_to_f32;

const F: f32 = 1504.0 * 0.8660254; // display, 60 degrees vertical
const REACH: f32 = 960.0 * 0.8660254 / 1.7; // small, full line
const KINDS: [&str; 5] = ["land", "static", "plant", "tree", "rock"];

#[derive(Clone, Copy, Default)]
struct Span {
    radial: f32,
    linear: f32,
    dropped: f32,
    loose: f32,
    xz: f32,
}

#[derive(Default)]
struct Peaks(BTreeMap<(&'static str, String, usize), (f32, String)>);

impl Peaks {
    fn put(
        &mut self,
        test: &'static str,
        zone: &str,
        (model, kind): (usize, u8),
        group: usize,
        d: f32,
        px: f32,
    ) {
        assert!(px.is_finite());
        if px <= 0.0 {
            return;
        }
        let p = self.0.entry((test, zone.to_owned(), model)).or_default();
        if px > p.0 {
            *p = (
                px,
                format!(
                    "{zone} {} model {model} group {group} at {d:.3} m",
                    KINDS[kind as usize]
                ),
            );
        }
    }
    fn show(self) {
        let mut cases = BTreeMap::<_, Vec<_>>::new();
        for ((what, _, _), v) in self.0 {
            cases.entry(what).or_default().push(v);
        }
        for (what, mut rows) in cases {
            rows.sort_by(|a, b| b.0.total_cmp(&a.0));
            println!("{what} ({} distinct models)", rows.len());
            for (px, who) in rows.iter().take(10) {
                println!("  {px:.4} px  {who}");
            }
        }
    }
}

fn norm(a: [f32; 3]) -> f32 {
    a.into_iter().map(|x| x * x).sum::<f32>().sqrt()
}

fn scan(name: &str, s: &Shard<'_>, peaks: &mut Peaks) -> usize {
    let t = &s.tables;
    let gs: Vec<_> = t.groups.iter().collect();
    let mut spans = vec![Span::default(); gs.len()];
    let mut copies = Vec::new();
    let mut decoder = Decoder::new();
    let mut scratch = Vec::<u32>::new();
    let mut cards = 0;
    for seg in t.segments.iter() {
        scratch.resize(seg.raw as usize / 4, 0);
        let bytes = bytemuck::cast_slice_mut(&mut scratch);
        decoder
            .decode(seg, s.segment_bytes(seg).unwrap(), bytes)
            .unwrap();
        assert!(bytes.len().is_multiple_of(PAGE_SIZE));
        for b in bytes.as_chunks::<PAGE_SIZE>().0 {
            let h = Page::header(b).unwrap();
            match h.kind {
                page_kind::INSTANCES => {
                    let (runs, all) = Page::parse_instances(b).unwrap();
                    for r in runs {
                        for i in &all[r.first as usize..][..r.count as usize] {
                            copies.push((h.first_group as usize, *r, *i, h.mover));
                        }
                    }
                }
                page_kind::GEOMETRY => {
                    let p = Page::parse(b).unwrap();
                    for c in p.clusters {
                        let span = &mut spans[c.group as usize];
                        let unit = 2f32.powi(-i32::from(c.grid_log2));
                        let points = &p.points[c.first_point as usize..][..c.point_count as usize];
                        let loose = c.flags & cf::LOOSE != 0;
                        let stride = if loose {
                            ((c.flags >> 8) & 255) as usize
                        } else {
                            0
                        };
                        cards += usize::from(c.flags & cf::MASK != 0);
                        for piece in points.chunks(if stride >= 3 {
                            stride
                        } else {
                            points.len().max(1)
                        }) {
                            let ratio = (c.flags >> 16) as f32 / 4096.;
                            let gone = stride >= 3
                                && (ratio == 0. || piece[0].target() == piece[1].target());
                            let middle = if stride >= 3 {
                                std::array::from_fn(|k| {
                                    piece.iter().map(|v| v.pos()[k] as f32).sum::<f32>()
                                        / piece.len() as f32
                                })
                            } else if loose {
                                std::array::from_fn(|k| (c.center[k] - c.origin[k]) / unit)
                            } else {
                                c.origin.map(|x| -x / unit)
                            };
                            for v in piece {
                                let q = v.pos();
                                let z = p.points[v.target() as usize].pos();
                                let delta =
                                    norm(std::array::from_fn(|k| q[k] as f32 - z[k] as f32)) * unit;
                                let radial =
                                    norm(std::array::from_fn(|k| q[k] as f32 - middle[k])) * unit;
                                span.radial = span.radial.max(radial);
                                for end in [q, z] {
                                    let x = c.origin[0] + end[0] as f32 * unit;
                                    let z = c.origin[2] + end[2] as f32 * unit;
                                    span.xz = span.xz.max((x * x + z * z).sqrt());
                                }
                                let a = if gone {
                                    &mut span.dropped
                                } else if stride >= 3 {
                                    &mut span.loose
                                } else {
                                    &mut span.linear
                                };
                                // Max derivative of the kept-leaf width interpolation.
                                let slope = if stride >= 3 && !gone {
                                    (1. + ratio) / (2. * ratio.min(1.))
                                } else {
                                    1.
                                };
                                *a = a.max(delta * slope);
                            }
                        }
                    }
                }
                _ => {}
            }
        }
    }
    let mut size = vec![0f32; t.models.len()];
    size[0] = 1.0;
    let mut radial = vec![0f32; t.models.len()];
    let mut xz = vec![0f32; t.models.len()];
    let mut floor_size = vec![0f32; t.models.len()];
    let mut top = vec![0f32; t.models.len()];
    for (g, span) in gs.iter().zip(&spans) {
        let m = g.model as usize;
        xz[m] = xz[m].max(span.xz);
        radial[m] = radial[m].max(span.radial);
        if g.error < 1e30 {
            top[m] = top[m].max(g.error)
        }
    }
    let mut feet = BTreeMap::new();
    let mut kinds = [0usize; 5];
    let mut thins = [0usize; 4];
    let mut ways = [0usize; 4];
    for (group, r, i, mover) in &copies {
        let m = r.model as usize;
        let big = i.scale.map(half_to_f32).into_iter().fold(0.0, f32::max);
        size[m] = size[m].max(big);
        kinds[t.models[m].kind as usize] += 1;
        let way = if *mover >= 0 {
            3
        } else if r.gone_at > 0.0 {
            0
        } else if top[m] > 0.0 {
            1
        } else {
            2
        };
        ways[way] += 1;
        contract::exercise(F * radial[m] * big / 2.);
        if r.gone_at <= 0.0 {
            floor_size[m] = floor_size[m].max(big);
            continue;
        }
        let width = (r.gone_at - r.thin_from).max(0.001);
        // At the full-size edge, where this rank starts shrinking on retreat.
        let d = r.gone_at - (f32::from(i.rank) / 65535.0 + 0.1) * width / 1.1;
        let px = F * radial[m] * big / d.max(0.1);
        let model = t.models[m];
        let [x, y, z, radius] = model.sphere;
        let high = radius > 10. && y > 0.8 * radius && x.hypot(z) < 0.35 * radius;
        let tree = model.kind == format::model_kind::TREE
            || high && model.kind == format::model_kind::STATIC;
        thins[0] += 1;
        thins[1] += usize::from(model.top != NONE);
        thins[2] += usize::from(tree);
        thins[3] += usize::from(tree && model.top != NONE);
        if tree && model.kind == format::model_kind::STATIC {
            *feet.entry(i.pos.map(f32::to_bits)).or_insert(0usize) += 1;
        }
        if tree {
            let wide = F * xz[m] * big / d.max(0.1);
            for (test, step) in [
                ("crown u8", 1. / 255.),
                ("crown 2 s 30 Hz", 5. / 255.),
                ("crown 2 s 120 Hz", 2. / 255.),
                (
                    "crown distance 40 m/s 30 Hz",
                    (11. * 40. / 30. / width).min(1.),
                ),
            ] {
                peaks.put(test, name, (m, model.kind), *group, d, wide * step);
            }
        }
        for (test, step) in [
            ("batch 1/32", 1.0 / 32.0),
            ("growth u8", 1.0 / 255.0),
            ("batch 1/32 after u8", 8. / 255.),
            (
                "distance 100 m/s 30 Hz",
                (11.0 * 100.0 / 30.0 / width).min(1.0),
            ),
            (
                "distance 100 m/s 120 Hz",
                (11.0 * 100.0 / 120.0 / width).min(1.0),
            ),
        ] {
            peaks.put(test, name, (m, t.models[m].kind), *group, d, px * step);
        }
    }
    for (id, (g, span)) in gs.iter().zip(&spans).enumerate() {
        let m = g.model as usize;
        let travel = span.linear.max(span.dropped).max(span.loose);
        contract::exercise(travel * size[m] * F / 2.);
        if g.error >= 1e30 || g.error <= 0. || size[m] == 0.0 {
            continue;
        }
        let full = g.error * size[m] * REACH;
        if m == 0 {
            peaks.put("land 1/32", name, (m, 0), id, full, travel * F / full / 32.);
            continue;
        }
        // One .014 octave shift of model softness, from full quality. Test at the outer edge.
        let h = 0.014f32;
        let soft = full
            * (-0.25 * h - (0.75 * h).min(0.5 * (full / (REACH * 0.5)).max(1.0).log2())).exp2();
        let d = soft.max(full.min(15.0 * (full / 15.0).powf(0.415)));
        let scale = F * size[m] / d.max(0.1);
        let delta = 1.0 - d / full.max(1e-9);
        let ordinary = span.linear * scale;
        let leaf = span.dropped * scale;
        let kept = span.loose * scale;
        // Only runs that join the land ever carry AWAY. Measure one
        // local half interval at the part threshold, at full quality.
        if floor_size[m] > 0. {
            let reach = g.error * floor_size[m] * REACH;
            let half = 2f32.powf(reach.log2().floor() - 10.) / reach;
            let proj = F * floor_size[m] / reach;
            for (test, px) in [
                (
                    "half floor local spacing linear",
                    span.linear * proj * half / 0.25,
                ),
                (
                    "half floor local spacing dropped",
                    span.dropped * proj * (half / 0.445).sqrt(),
                ),
                (
                    "half floor kept slope bound",
                    span.loose * proj * half / 0.445,
                ),
                ("half relative ceiling linear", span.linear * proj / 256.),
                (
                    "half relative ceiling dropped",
                    span.dropped * proj * (1f32 / 1024. / 0.445).sqrt(),
                ),
            ] {
                peaks.put(test, name, (m, t.models[m].kind), id, reach, px);
            }
        }
        for (test, px) in [
            ("SHOWN kept slope bound", kept * delta / 0.445),
            ("part page 1/32", (ordinary / 32.).max(leaf / 32f32.sqrt())),
            ("kept u16 slope bound", kept / 65535.),
            ("SHOWN linear", ordinary * delta / 0.25),
            ("SHOWN dropped", leaf * (delta / 0.445).sqrt()),
            ("morph u16 linear", ordinary / 65535.0),
            ("morph u16 dropped", leaf / 65535.0f32.sqrt()),
        ] {
            peaks.put(test, name, (m, t.models[m].kind), id, d, px);
        }
        let late = 0.75 * full;
        for (test, count) in [("late 0.4 s 30 Hz", 12f32), ("late 0.4 s 120 Hz", 48.)] {
            let step = (span.linear.max(span.loose) / count).max(span.dropped / count.sqrt());
            peaks.put(
                test,
                name,
                (m, t.models[m].kind),
                id,
                late,
                step * F * size[m] / late,
            );
        }
    }
    let fields = Fields::parse(s.fields, s.materials.len() as u32, s.spaces.len() as u32).unwrap();
    let near = t.pages.iter().filter(|p| p.near_page != NONE).count();
    println!(
        "{name} models={} placed={} copies={ways:?} mask_clusters={cards} near={near} textures={} lights={} fields={} shaders={}",
        t.models.len() - 1,
        size.iter().skip(1).filter(|x| **x > 0.0).count(),
        s.textures.len(),
        s.lights.len(),
        fields.rows.len(),
        s.shader_groups.len()
    );
    println!(
        "{name} kinds={kinds:?} thins={thins:?} high things={}",
        feet.len()
    );
    assert!(size.iter().all(|v| *v > 0.));
    assert_eq!(copies.len(), s.root.header.instance_count as usize);
    copies.len()
}

#[test]
#[ignore = "reads all ten release shards"]
fn all_ten_zones() {
    let path = PathBuf::from(
        std::env::var_os("NO_JUMPS_WORLD").expect("set NO_JUMPS_WORLD to world.wsworld"),
    );
    let file = fs::read(&path).unwrap();
    let w = World::parse(&file).unwrap();
    assert_eq!(w.shards.len(), 10);
    println!(
        "{} cells, {} blocks, {} supers, {} maps",
        w.cells.len(),
        w.blocks.len(),
        w.super_blocks.len(),
        w.far_morphs.len()
    );
    assert_eq!(
        (w.cells.len(), w.blocks.len(), w.super_blocks.len()),
        (6561, 729, 81)
    );
    let mut seen = [false; 5];
    let mut peaks = Peaks::default();
    let mut checked = 0;
    for zone in w.shards {
        let name = std::str::from_utf8(&zone.name)
            .unwrap()
            .trim_end_matches('\0');
        let file = fs::read(path.with_file_name(format!("{name}.wshard"))).unwrap();
        let shard = Shard::parse(&file).unwrap();
        assert_eq!(zone.root_hash, shard.root.header.root_hash);
        for m in shard.tables.models {
            seen[m.kind as usize] = true;
        }
        checked += scan(name, &shard, &mut peaks);
    }
    assert!(checked > 0);
    peaks.show();
    assert_eq!(seen, [true; 5]);
}
