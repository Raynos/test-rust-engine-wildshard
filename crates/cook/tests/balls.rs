//! What the page leaves out by a ball has to lie outside it, whatever the file rounds.

use ::cook::wspack::{IDENTITY, Kind, PackBuilder};
use ::cook::{Options, cook, prove::Prover};
use glam::{Mat3, Quat, Vec3};

/// So many copies stand on pages of their own.
fn copies(file: &[u8]) -> usize {
    let s = format::Shard::parse(file).unwrap();
    let pages = s.decode_all_pages().unwrap();
    pages.as_chunks::<{ format::PAGE_SIZE }>().0.iter().filter_map(|p| format::Page::parse_instances(p).ok()).map(|p| p.1.len()).sum()
}

/// A shape drawn 250 m from its own middle: the file rounds a copy's size to 11 bits and its turn to 15, and out there that
/// moves it by centimetres. In Driftwood such a copy stuck out of its page's ball.
#[test]
fn a_copy_far_from_its_own_middle_is_in_its_pages_ball() {
    let mut b = PackBuilder::new("balls", [-250.0, -1.0, -250.0, 250.0, 60.0, 250.0]);
    let land = b.mesh("land", &[[-250.0, 0.0, -250.0], [-250.0, 0.0, 250.0], [250.0, 0.0, 250.0], [250.0, 0.0, -250.0]], &[[0, 1, 2], [0, 2, 3]], &[[0.3, 0.5, 0.2, 1.0]; 4]);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    // A round post, 6 m high, bulging a little so that it stays round.
    let middle = Vec3::new(180.0, 3.0, -170.0);
    let (n, rings) = (48u32, 12u32);
    let at = |i: u32, k: u32| {
        let (a, y) = (i as f32 / n as f32 * std::f32::consts::TAU, k as f32 / rings as f32 * 2.0 - 1.0);
        (middle + Vec3::new(a.cos() * (1.3 - 0.3 * y * y), y * 3.0, a.sin() * (1.3 - 0.3 * y * y))).to_array()
    };
    let pos: Vec<[f32; 3]> = (0..=rings).flat_map(|k| (0..n).map(move |i| at(i, k))).collect();
    let side = |i: u32, k: u32| { let (a, b) = (k * n + i, k * n + (i + 1) % n); [[a, a + n, b + n], [a, b + n, b]] };
    let tris: Vec<[u32; 3]> = (0..rings).flat_map(|k| (0..n).flat_map(move |i| side(i, k))).collect();
    let post = b.mesh("post", &pos, &tris, &vec![[0.4, 0.3, 0.2, 1.0]; pos.len()]);
    let places: Vec<[f32; 12]> = (0..160).map(|i| {
        let size = 0.7003 + i as f32 * 0.00213;
        let m = Mat3::from_quat(Quat::from_rotation_y(0.137 + i as f32 * 0.7019)) * size;
        let to = Vec3::new((i % 16) as f32 * 28.0 - 210.0, 3.0, (i / 16) as f32 * 40.0 - 180.0) - m * middle;
        let r = m.transpose();
        [r.x_axis.x, r.x_axis.y, r.x_axis.z, to.x, r.y_axis.x, r.y_axis.y, r.y_axis.z, to.y, r.z_axis.x, r.z_axis.y, r.z_axis.z, to.z]
    }).collect();
    b.place(post, 0, Kind::Static, &places);
    let pack = b.finish();
    for rounded in [false, true] {
        let file = cook(&pack, &Options { rounded, ..Default::default() }).unwrap().file;
        assert!(copies(&file) >= 100, "only {} copies", copies(&file));
        Prover::new(&file).unwrap();
    }
}
