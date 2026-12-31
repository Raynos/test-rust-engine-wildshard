//! Railings that a plainer file of a zone gets from the richer one, first drawn and then solid. None of it needs a graphics card.

use ::cook::borrow::{self, Nearer, Wanted, read_list};
use ::cook::wspack::{Collider, Far, IDENTITY, Kind, PackBuilder};
use ::cook::{Options, bvh::Bvh, cook, floor, holds, renew};
use format::batch::Batch;
use format::group::Group;
use format::types::group_flags;
use format::zone::{Unpacker, ZoneFile};
use glam::{Mat3, Quat, Vec3};
use std::sync::LazyLock;

/// The faces of a box, seen from outside.
const BOX: [[u32; 3]; 12] = [
    [0, 5, 4],
    [0, 1, 5],
    [2, 7, 3],
    [2, 6, 7],
    [0, 3, 1],
    [0, 2, 3],
    [4, 7, 6],
    [4, 5, 7],
    [0, 6, 2],
    [0, 4, 6],
    [1, 7, 5],
    [1, 3, 7],
];

/// A box from corner to corner.
fn corners(low: [f32; 3], high: [f32; 3]) -> Vec<[f32; 3]> {
    (0..8)
        .map(|i| std::array::from_fn(|k| if i >> k & 1 == 0 { low[k] } else { high[k] }))
        .collect()
}

/// 900 rails, some of them turned, in rows over a floor.
fn rails() -> Vec<Wanted> {
    let one = |i: usize| Wanted {
        kind: if i.is_multiple_of(3) { "post" } else { "rail" }.into(),
        at: Vec3::new(
            (i % 30) as f32 * 6.0 - 87.0,
            1.0,
            (i / 30) as f32 * 6.0 - 87.0,
        ),
        size: Vec3::new(2.4, 0.08, 0.06 + (i % 5) as f32 * 0.02),
        turn: Quat::from_rotation_y(i as f32 * 0.37),
    };
    (0..900).map(one).collect()
}

/// An unseen wall that only the plain file has, and one that both have: as a barrier before a gate, and one before a pit.
const GATE: [[f32; 3]; 2] = [[-30.0, 0.0, 120.0], [30.0, 1.4, 120.1]];
const PIT: [[f32; 3]; 2] = [[-30.0, 0.0, 140.0], [30.0, 1.4, 140.1]];

/// An unseen wall of the plain file, at whose foot the rich one has a low one of its own.
const KERB: [[f32; 3]; 2] = [[-30.0, 0.0, 190.0], [30.0, 1.4, 190.1]];
const LOW: [[f32; 3]; 2] = [[-30.0, 0.0, 190.2], [30.0, 0.35, 190.3]];
/// The ground's own edge at the foot of the gate, in both files: no wall.
const EDGE: [[f32; 3]; 2] = [[-30.0, -0.4, 120.2], [30.0, 0.05, 120.3]];
/// Both files draw a fence and a step, and only the rich one has them solid.
const FENCE: [[f32; 3]; 2] = [[-30.0, 0.0, 160.0], [30.0, 1.2, 160.1]];
const STEP: [[f32; 3]; 2] = [[-30.0, 0.0, 180.0], [30.0, 0.4, 180.1]];

fn zone(rich: bool) -> Vec<u8> {
    let mut b = PackBuilder::new("fenced", [-200.0, -20.0, -200.0, 200.0, 40.0, 200.0]);
    // Hills, so that the land has coarse steps from which lists that vanish can hang. Around the walls it is flat.
    let side = 97u32;
    let hill = |i: u32| {
        let [x, z] = [i % side, i / side].map(|v| v as f32 / (side - 1) as f32 * 400.0 - 200.0);
        let wild = ((100.0 - z) / 10.0).clamp(0.0, 1.0);
        [
            x,
            wild * (-6.0 + 3.0 * (x * 0.05).sin() * (z * 0.04).cos() + (x * 0.31 + z * 0.23).sin()),
            z,
        ]
    };
    let points: Vec<[f32; 3]> = (0..side * side).map(hill).collect();
    let squares = (0..side * (side - 1)).filter(|i| i % side < side - 1);
    let faces: Vec<[u32; 3]> = squares
        .flat_map(|i| [[i, i + side, i + side + 1], [i, i + side + 1, i + 1]])
        .collect();
    let ground = b.mesh("ground", &points, &faces, &[]);
    b.place(ground, 0, Kind::Static, &[IDENTITY]);
    let solid = |mesh: usize| Collider {
        mesh,
        instances: None,
        surface: "stone".into(),
        mover: None,
        always: true,
        on_foot: false,
    };
    let walls: &[_] = if rich {
        &[PIT, LOW, EDGE]
    } else {
        &[GATE, PIT, KERB, EDGE]
    };
    for [low, high] in walls {
        let wall = b.mesh("wall", &corners(*low, *high), &BOX, &[]);
        b.json.colliders.push(solid(wall));
    }
    for [low, high] in [FENCE, STEP] {
        let shape = b.mesh("fence", &corners(low, high), &BOX, &[]);
        let i = b.place(shape, 0, Kind::Static, &[IDENTITY]);
        b.json.instances[i].solid = Some(false);
        if rich {
            b.json.colliders.push(solid(shape));
        }
    }
    let unit = b.mesh("unit", &corners([-0.5; 3], [0.5; 3]), &BOX, &[]);
    let place = |w: &Wanted| {
        let m = Mat3::from_quat(w.turn) * Mat3::from_diagonal(w.size);
        let r = |k: usize| [m.col(0)[k], m.col(1)[k], m.col(2)[k], w.at[k]];
        <[f32; 12]>::try_from([r(0), r(1), r(2)].concat()).unwrap()
    };
    // Lamps, which both have.
    let lamp = |i: usize| Wanted {
        kind: "lamp".into(),
        at: Vec3::new(
            (i % 30) as f32 * 6.0 - 84.0,
            9.0,
            (i / 30) as f32 * 6.0 - 84.0,
        ),
        size: Vec3::splat(0.5),
        turn: Quat::IDENTITY,
    };
    let mut sets = vec![(0..900).map(lamp).collect::<Vec<_>>()];
    sets.extend(rich.then(rails));
    for set in sets {
        let i = b.place(
            unit,
            0,
            Kind::Static,
            &set.iter().map(place).collect::<Vec<_>>(),
        );
        (
            b.json.instances[i].far,
            b.json.instances[i].thin,
            b.json.instances[i].gone,
        ) = (Some(Far::None), Some(90.0), Some(120.0));
    }
    if rich {
        for w in rails() {
            let turned: Vec<[f32; 3]> =
                corners((-w.size / 2.0).to_array(), (w.size / 2.0).to_array())
                    .iter()
                    .map(|p| (w.at + w.turn * Vec3::from(*p)).to_array())
                    .collect();
            let shape = b.mesh("rail", &turned, &BOX, &[]);
            b.json.colliders.push(solid(shape));
        }
    }
    let file = cook(&b.finish(), &Options::default()).expect("cooks").file;
    renew::renew(&file).expect("the new form").0
}

static PLAIN: LazyLock<Vec<u8>> = LazyLock::new(|| zone(false));
static RICH: LazyLock<Vec<u8>> = LazyLock::new(|| zone(true));
static DRAWN: LazyLock<Vec<u8>> = LazyLock::new(|| {
    borrow::put(
        &PLAIN,
        &RICH,
        &rails(),
        &[Nearer {
            kind: "rail".into(),
            share: 0.5,
        }],
    )
    .expect("borrows")
    .0
});

fn with<T>(file: &[u8], ask: impl Fn(&ZoneFile<'_>) -> T) -> T {
    let mut words = vec![0u128; file.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..file.len()].copy_from_slice(file);
    ask(&ZoneFile::read(&bytemuck::cast_slice(&words)[..file.len()]).expect("a zone file"))
}
/// Every copy of a file: its place, the metres at which it is gone, and whether its model leads to a group of twelve triangles.
fn copies(file: &[u8]) -> Vec<(Vec3, f32, bool)> {
    with(file, |z| {
        let (mut u, mut batch, mut out) = (Unpacker::default(), Batch::default(), vec![]);
        for (g, _) in z
            .groups
            .records
            .iter()
            .enumerate()
            .filter(|(_, r)| r.flags & group_flags::BATCH != 0)
        {
            batch
                .read_line(z.group(g as u32, false, &mut u).unwrap())
                .unwrap();
            for r in &batch.runs {
                let model = z.models().unwrap()[r.model as usize];
                let mut shape = Group::default();
                z.read_group(model.top, None, &mut Unpacker::default(), &mut shape)
                    .unwrap();
                let whole = shape.points.len() == 8 && model.triangle_count == 12;
                out.extend(
                    batch.list[r.first as usize..][..r.count as usize]
                        .iter()
                        .map(|c| (Vec3::from(c.pos), r.gone_at, whole)),
                );
            }
        }
        out
    })
}

#[test]
fn a_plain_file_gets_the_rails_of_the_rich_one() {
    let (before, now) = (copies(&PLAIN), copies(&DRAWN));
    assert_eq!((before.len(), now.len()), (900, 1800));
    for w in rails() {
        let own: Vec<_> = now.iter().filter(|c| c.0.distance(w.at) < 0.02).collect();
        assert_eq!(own.len(), 1, "{w:?}");
        assert!(own[0].2, "a box of twelve triangles");
        assert_eq!(
            own[0].1,
            if w.kind == "rail" { 60.0 } else { 120.0 },
            "a kind that is to go sooner does, and no other"
        );
    }
}

#[test]
fn what_nobody_wants_stays_away_and_no_box_comes_twice() {
    let first: Vec<_> = rails().into_iter().take(100).collect();
    let (some, _) = borrow::put(&PLAIN, &RICH, &first, &[]).expect("borrows");
    assert_eq!(copies(&some).len(), 1000);
    // Nothing of the rich file is there where these stand.
    let none: Vec<_> = first
        .iter()
        .cloned()
        .map(|w| Wanted {
            at: w.at + Vec3::Y * 3.0,
            ..w
        })
        .collect();
    assert_eq!(
        copies(
            &borrow::put(&PLAIN, &RICH, &none, &[])
                .expect("does nothing")
                .0
        )
        .len(),
        900
    );
}

/// Solid triangles of a file around a place.
fn solid_at(file: &[u8], at: Vec3, near: f32) -> bool {
    let all: Vec<_> = with(file, |z| holds::solid_in(z).unwrap())
        .iter()
        .map(|t| t.0)
        .collect();
    Bvh::new(&all).nearest(at, near).is_some()
}

#[test]
fn rails_hold_people_only_once_they_are_drawn() {
    // Nothing to be seen, nothing to stop at.
    let (blind, _) = holds::put(&PLAIN, &RICH, &rails()).expect("holds");
    let (held, _) = holds::put(&DRAWN, &RICH, &rails()).expect("holds");
    let tree = |f: &[u8]| {
        Bvh::new(
            &with(f, |z| holds::solid_in(z).unwrap())
                .iter()
                .map(|t| t.0)
                .collect::<Vec<_>>(),
        )
    };
    let (blind, held) = (tree(&blind), tree(&held));
    for w in rails() {
        assert!(
            held.nearest(w.at, 0.1).is_some(),
            "{w:?} lets people through"
        );
        assert!(
            blind.nearest(w.at, 0.1).is_none(),
            "{w:?} holds people, and nobody sees it"
        );
    }
}

#[test]
fn an_unseen_wall_goes_if_the_rich_file_has_none() {
    let (held, _) = holds::put(&DRAWN, &RICH, &rails()).expect("holds");
    let (gate, pit) = (Vec3::new(3.0, 1.0, 120.0), Vec3::new(3.0, 1.0, 140.0));
    assert!(solid_at(&PLAIN, gate, 0.1) && solid_at(&PLAIN, pit, 0.1));
    assert!(!solid_at(&held, gate, 0.1), "the gate stands open");
    assert!(solid_at(&held, pit, 0.1), "nobody falls into the pit");
    let kerb = Vec3::new(3.0, 1.0, 190.0);
    assert!(
        solid_at(&PLAIN, kerb, 0.1) && solid_at(&held, kerb, 0.1),
        "computers have a wall there too, if a low one"
    );
    assert!(
        solid_at(&held, gate.with_y(0.0), 0.1),
        "the ground is still there"
    );
}

#[test]
fn a_barrier_beside_a_floor_holds_without_being_listed() {
    let (held, _) = holds::put(&PLAIN, &RICH, &[]).expect("holds");
    let (fence, step) = (Vec3::new(3.0, 1.0, 160.0), Vec3::new(3.0, 0.38, 180.0));
    assert!(
        !solid_at(&PLAIN, fence, 0.1) && solid_at(&RICH, fence, 0.1) && solid_at(&RICH, step, 0.1)
    );
    assert!(solid_at(&held, fence, 0.1), "one leans on it");
    assert!(!solid_at(&held, step, 0.1), "one steps over it anyway");
}

#[test]
fn the_floor_of_before_serves_only_a_file_made_from_that_one() {
    use format::coder::floor::{Row, mips, read, write};
    let root = |f: &[u8]| with(f, |z| z.front.head.root_hash);
    let picture = write(
        &root(&PLAIN),
        &[Row::default()],
        &vec![7; mips().map(|m| m.1).sum()],
    );
    let new = floor::still(&picture, &PLAIN, &DRAWN).expect("the same ground");
    assert_eq!(read(&new).unwrap().of, root(&DRAWN));
    assert_eq!(new[48..], picture[48..]);
    assert!(
        floor::still(&picture, &DRAWN, &DRAWN).is_err(),
        "it was made for another file"
    );
    assert!(
        floor::still(&picture, &PLAIN, &RICH).is_err(),
        "that one isn't made from it"
    );
}

#[test]
fn a_list_says_which_line_is_wrong() {
    let list = read_list("rail 1 2 3 4 5 6 0 0 0 1\n\npost 1 2 3 4 5 6 0 0 0 2\n").unwrap();
    assert_eq!(
        (list.len(), &list[1].kind[..], list[1].turn),
        (2, "post", Quat::IDENTITY)
    );
    assert!(read_list("rail 1 2 3\n").unwrap_err().contains("line 1"));
    assert!(
        read_list("rail 1 2 3 4 5 6 0 0 0 1\nrail 1 2 x 4 5 6 0 0 0 1\n")
            .unwrap_err()
            .contains("line 2: x")
    );
}
