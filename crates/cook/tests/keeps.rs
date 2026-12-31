//! A look that keeps its picture far away: the mark goes from the author's material to every far point.

use ::cook::wspack::{Alpha, IDENTITY, Keeps, Kind, Material, Meanwhile, Pack, PackBuilder, ShaderModule, SurfaceUse};
use ::cook::{Options, cook as cook_pack};
use format::far::{WHOLE, split};
use format::types::material_flags::{KEEPS, MEANWHILE, NEVER_PAINTED};
use format::{BAKED, PAGE_SIZE, Page, Shard, cluster_flags};

const HALF: f32 = 250.0;
const FAR: &str = "fn far_cliff(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Far { return Far(vec3f(0.0), vec3f(1.0), 0.0); }";

/// Hills in three strips along x: two looks, and one that says nothing. `marks`: whether the two are marked.
fn builder(marks: bool) -> PackBuilder {
    let mut b = PackBuilder::new("keeps", [-HALF, -40.0, -HALF, HALF, 90.0, HALF]);
    b.json.shaders.push(ShaderModule {
        name: "cliff".into(),
        wgsl: "//@FAR
fn surface_cliff(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(p.col.rgb * m.p[0].x, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 0.0); }"
            .replace("//@FAR", if marks { FAR } else { "" }),
        hash: "cliff".into(),
        nodes: 10,
        textures: 0,
        max_offset: 0.0,
        uses_extra: vec![],
        kinds: None,
        animated: false,
    });
    let base = b.json.materials[0].clone();
    for (i, look) in [Some("red"), Some("tan"), None].into_iter().enumerate() {
        b.json.materials.push(Material {
            name: format!("strip {i}"),
            standard: None,
            surface: Some(SurfaceUse { shader: 0, params: vec![1.0 - 0.1 * i as f32], textures: vec![] }),
            far: look.filter(|_| marks).map(|l| Keeps { look: l.into(), turns: vec![] }),
            ..base.clone()
        });
    }
    let n = 96u32;
    for strip in 0..3u32 {
        let (mut pos, mut tris) = (vec![], vec![]);
        for z in 0..=n {
            for x in 0..=n / 3 {
                let [px, pz] = [x + strip * n / 3, z].map(|v| (v as f32 / n as f32 * 2.0 - 1.0) * HALF);
                pos.push([px, 25.0 * ((px * 0.05).sin() + (pz * 0.041).cos()), pz]);
                if x < n / 3 && z < n {
                    let (a, w) = (z * (n / 3 + 1) + x, n / 3 + 1);
                    tris.extend([[a, a + w, a + w + 1], [a, a + w + 1, a + 1]]);
                }
            }
        }
        let mesh = b.mesh("strip", &pos, &tris, &vec![[0.5, 0.3, 0.2, 1.0]; pos.len()]);
        b.place(mesh, strip as usize + 1, Kind::Static, &[IDENTITY]);
    }
    b
}

/// Of the points of clusters in the painted look: how many, by strip, that say all of one look, and how many are
/// between. Fails where a point says something else than its place does.
fn count(file: &[u8], marks: bool) -> ([usize; 3], usize) {
    let s = Shard::parse(file).expect("shard");
    let bytes = s.decode_all_pages().expect("pages");
    let (mut whole, mut mixed) = ([0; 3], 0);
    for (page, e) in bytes.as_chunks::<PAGE_SIZE>().0.iter().zip(s.tables.pages.iter()) {
        if e.kind != format::page_kind::GEOMETRY {
            continue;
        }
        let p = Page::parse(page).expect("page");
        for c in p.clusters.iter().filter(|c| c.material == BAKED && c.flags & cluster_flags::HAS_UV == 0) {
            let mut any = false;
            for q in &p.points[c.first_point as usize..][..c.point_count as usize] {
                let v = |q: &format::point::Point| (c.uv_offset[1] + q.uv()[1] as f32 * 2f32.powi(-(c.uv_log2[1] as i32))) * 4096.0;
                any |= [q, &p.points[q.target() as usize]].iter().any(|q| v(q) != 0.0);
                let x = c.origin[0] + q.pos()[0] as f32 * 2f32.powi(-(c.grid_log2 as i32));
                let shares = split(v(q).round() as i32);
                let strip = ((x + HALF) / (2.0 * HALF / 3.0)).clamp(0.0, 2.0) as usize;
                let edge = (0..4).map(|k| (x + HALF - k as f32 * 2.0 * HALF / 3.0).abs()).fold(f32::MAX, f32::min);
                assert!(shares[0] as u32 + shares[1] as u32 <= WHOLE as u32 + 1, "{shares:?} is more than all of a point");
                let all = [[WHOLE, 0], [0, WHOLE], [0, 0]];
                match all.iter().position(|a| *a == shares) {
                    Some(k) => {
                        assert!(if marks { k == strip || edge < 60.0 } else { k == 2 }, "at {x} m a point says {shares:?}");
                        whole[k] += 1;
                    }
                    None => {
                        assert!(edge < 60.0, "{shares:?} at {x} m, {edge} m from any edge");
                        mixed += 1;
                    }
                }
            }
            assert_eq!(any, c.flags & cluster_flags::FAR_LOOK != 0, "the cluster says so if a point does");
        }
    }
    (whole, mixed)
}

#[test]
fn far_points_say_which_look_they_keep() {
    let options = Options { rounded: true, ..Default::default() };
    let file = cook_pack(&builder(true).finish(), &options).expect("cook").file;
    let s = Shard::parse(&file).expect("shard");
    let flags: Vec<u32> = s.materials.iter().map(|m| m.flags & (KEEPS[0] | KEEPS[1])).collect();
    assert_eq!(flags[1..4], [KEEPS[0], KEEPS[1], 0]);
    assert!(s.shader_functions[0].flags & 8 != 0, "the file says that the shader has its function");
    let (whole, mixed) = count(&file, true);
    println!("{whole:?} points of one look, {mixed} between");
    assert!(whole.iter().all(|n| *n > 50), "{whole:?}");
    // And so in the form that goes over the line, and in the pages that a page makes of it.
    let (new, _) = ::cook::renew::renew(&file).expect("new form");
    ::cook::renew::same(&file, &new).expect("the same shares");
    let made = ::cook::back::back(&new).expect("pages");
    ::cook::back::same_pages(&file, &made).expect("the same shares in its pages");
    assert_eq!(count(&made, true), (whole, mixed));
}

/// Without a word, Low graphics paint a solid thing. A material without a shader has nothing else to wear.
#[test]
fn what_is_never_painted_says_so() {
    let mut b = builder(false);
    for (m, painted) in b.json.materials.iter_mut().zip([Some(false), None, Some(false), Some(true)]) {
        m.painted = painted;
    }
    let file = cook_pack(&b.finish(), &Options { rounded: true, ..Default::default() }).expect("cook").file;
    let says = |s: &Shard| s.materials.iter().map(|m| m.flags & NEVER_PAINTED != 0).collect::<Vec<_>>();
    assert_eq!(says(&Shard::parse(&file).expect("shard")), [false, false, true, false]);
    let (new, _) = ::cook::renew::renew(&file).expect("new form");
    let made = ::cook::back::back(&new).expect("pages");
    assert_eq!(says(&Shard::parse(&made).expect("shard")), [false, false, true, false], "and in the form that goes over the line");
}

/// What stands there until the shader is ready.
#[test]
fn what_stands_there_meanwhile_is_in_the_file() {
    let mut b = builder(false);
    for (m, word) in b.json.materials.iter_mut().zip([Some(Meanwhile::Whole), Some(Meanwhile::Nothing), None, Some(Meanwhile::Whole)]) {
        m.meanwhile = word;
    }
    let file = cook_pack(&b.finish(), &Options { rounded: true, ..Default::default() }).expect("cook").file;
    let says = |s: &Shard| s.materials.iter().map(|m| m.flags & (MEANWHILE[0] | MEANWHILE[1])).collect::<Vec<_>>();
    // The first has no shader to wait for.
    assert_eq!(says(&Shard::parse(&file).expect("shard")), [0, MEANWHILE[0], 0, MEANWHILE[1]]);
}

fn sum(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf2_9ce4_8422_2325, |h, b| (h ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3))
}

#[test]
fn without_a_mark_nothing_is_said_and_nothing_paid() {
    let options = Options { rounded: true, ..Default::default() };
    let pack = builder(false).finish();
    assert!(!Pack::read(&pack).expect("pack").json.materials.iter().any(|m| m.far.is_some()));
    let file = cook_pack(&pack, &options).expect("cook").file;
    let (whole, mixed) = count(&file, false);
    assert_eq!((whole[0], whole[1], mixed), (0, 0, 0));
    let (new, _) = ::cook::renew::renew(&file).expect("new form");
    let marked = cook_pack(&builder(true).finish(), &options).expect("cook").file;
    let (marked, _) = ::cook::renew::renew(&marked).expect("new form");
    // KEEPS_OUT=file writes the one without, to lay it beside another build's.
    if let Ok(to) = std::env::var("KEEPS_OUT") {
        std::fs::write(to, &new).expect("written");
    }
    println!("{} bytes without, {} with the mark; sum of the one without {:016x}; pages' file {:016x}", new.len(), marked.len(), sum(&new), sum(&file));
    assert!(new.len() < marked.len());
}

#[test]
fn a_mark_that_cannot_hold_is_refused() {
    let refused = |change: &dyn Fn(&mut PackBuilder), says: &str| {
        let mut b = builder(true);
        change(&mut b);
        let e = cook_pack(&b.finish(), &Options::default()).err().unwrap_or_else(|| panic!("cooked, but {says}")).to_string();
        assert!(e.contains(says), "{e}");
    };
    refused(&|b| b.json.shaders[0].wgsl = b.json.shaders[0].wgsl.replace("fn far_cliff", "fn cliff_far"), "no function far_cliff");
    refused(&|b| b.json.materials[3].far = Some(Keeps { look: "grey".into(), turns: vec![] }), "two such looks already");
    refused(&|b| b.json.materials[1].far = Some(Keeps { look: "red".into(), turns: vec![1.0] }), "isn't one number");
    for alpha in [Alpha::Blend, Alpha::Add] {
        refused(&|b| b.json.materials[1].alpha = alpha, "one can see through it");
    }
}

/// What has holes near by and none from afar, as its author says: its far clusters have the mark of the look and none of holes.
#[test]
fn a_mask_that_is_whole_from_afar_keeps_its_picture() {
    let options = Options { rounded: true, ..Default::default() };
    let mut b = builder(true);
    for m in &mut b.json.materials[1..3] {
        (m.alpha, m.cutoff) = (Alpha::Mask, Some(0.5));
    }
    let file = cook_pack(&b.finish(), &options).expect("cook").file;
    let (whole, _) = count(&file, true);
    assert!(whole.iter().all(|n| *n > 50), "{whole:?}");
    let clusters = |file: &[u8]| {
        let s = Shard::parse(file).expect("shard");
        let bytes = s.decode_all_pages().expect("pages");
        let (mut far, mut near) = (0, 0);
        for (page, _) in bytes.as_chunks::<PAGE_SIZE>().0.iter().zip(s.tables.pages.iter()).filter(|(_, e)| e.kind == format::page_kind::GEOMETRY) {
            for c in Page::parse(page).expect("page").clusters.iter() {
                let holes = c.flags & cluster_flags::MASK != 0;
                if c.material == BAKED {
                    assert!(!holes, "a far cluster has holes");
                    far += (c.flags & cluster_flags::FAR_LOOK != 0) as u32;
                } else if matches!(c.material, 1 | 2) {
                    assert!(holes, "a near cluster has lost its holes");
                    near += 1;
                }
            }
        }
        assert!(far > 0 && near > 0, "{far} far, {near} near");
        (far, near)
    };
    let was = clusters(&file);
    let (new, _) = ::cook::renew::renew(&file).expect("new form");
    ::cook::renew::same(&file, &new).expect("the same shares");
    let made = ::cook::back::back(&new).expect("pages");
    println!("{was:?} clusters, far and near; {:?} in the pages of the form that goes over the line", clusters(&made));
}

/// The cook asks for this first (cook.rs): once it was said after sixteen minutes.
#[test]
fn a_shader_that_is_too_big_is_refused() {
    let mut b = builder(false);
    b.json.shaders[0].nodes = 1_201;
    let said = cook_pack(&b.finish(), &Options::default()).err().expect("refused");
    assert!(said.contains("(cliff): 1201 nodes"), "{said}");
}
