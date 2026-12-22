//! The picture of the ground: it goes in and comes out, files without one still load, and
//! a reader takes only the kind that the renderer can draw.

use format::types::*;
use format::write::{PackedSegment, ShardParts};
use format::{Error, PAGE_SIZE, Shard};

fn parts() -> ShardParts {
    let mut first_tile = 0;
    let mips = GROUND_MIPS.map(|m| {
        let across = m.div_ceil(120);
        let at = first_tile;
        first_tile += (across * across) as u32;
        TextureMip { first_tile: at, tiles_x: across, tiles_y: across, x: 4, y: 4, width: m, height: m }
    });
    ShardParts {
        far: Some(Box::new(bytemuck::Zeroable::zeroed())),
        models: vec![Model { top: format::NONE, ..Default::default() }],
        textures: vec![Texture { width: 240, height: 240, layers: 1, mips: 3, flags: 1, ..Default::default() }],
        texture_mips: mips.to_vec(),
        tile_segments: vec![PackedSegment {
            stored: vec![0; first_tile as usize * PAGE_SIZE],
            page_count: first_tile as u16,
            codec: codec_id::RAW,
            tier: 0,
        }],
        ground: Some(Ground {
            width: GROUND_CELL,
            corner: [-GROUND_CELL / 2.0; 2],
            share: 0.5,
            light: [1.0; 3],
            ..Default::default()
        }),
        ..Default::default()
    }
}

#[test]
fn it_is_96_kib_and_comes_back() {
    let p = parts();
    let file = p.write().expect("written");
    let s = Shard::parse(&file).expect("read");
    assert_eq!(s.ground.copied(), p.ground);
    assert_eq!(s.root.header.tile_count as usize * PAGE_SIZE, 96 * 1024);
    // Not required, so older readers skip it.
    assert_eq!(s.root.find(tag::GRND, 0).expect("chunk").flags & chunk_flags::REQUIRED, 0);
}

#[test]
fn a_file_without_one_loads() {
    let file = ShardParts { ground: None, ..parts() }.write().expect("written");
    let s = Shard::parse(&file).expect("read");
    assert!(s.ground.is_none() && s.root.find(tag::GRND, 0).is_none());
}

#[test]
fn other_kinds_are_refused() {
    let refused = |change: &dyn Fn(&mut ShardParts)| {
        let mut p = parts();
        change(&mut p);
        matches!(p.write(), Err(Error::Bad(_)))
    };
    let ground = |p: &mut ShardParts, f: fn(&mut Ground)| f(p.ground.as_mut().expect("ground"));
    assert!(refused(&|p| ground(p, |g| g.width = 500.0)));
    assert!(refused(&|p| ground(p, |g| g.corner[1] = 0.0)));
    assert!(refused(&|p| ground(p, |g| g.width = f32::NAN)));
    assert!(refused(&|p| ground(p, |g| g.texture = 1)));
    assert!(refused(&|p| p.textures[0].flags = 3));
    assert!(refused(&|p| p.textures[0].mips = 2));
    assert!(refused(&|p| p.texture_mips[2].width = 30));
}
