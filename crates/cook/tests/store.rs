//! What the cook keeps from one time to the next may make it faster and nothing else. Each cook is a process of its own, as
//! a store is chosen once for each.

use ::cook::wspack::{IDENTITY, Kind, PackBuilder};
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

/// Rough land with a few hundred blocks and a tower on it. `raise` lifts one corner of the land, `aside` one block.
fn town(raise: f32, aside: f32, paint: f32) -> Vec<u8> {
    let mut b = PackBuilder::new("town", [-250.0, 0.0, -250.0, 250.0, 60.0, 250.0]);
    let n = 160u32;
    let at = |v: u32| (v as f32 / n as f32 - 0.5) * 500.0;
    let height = |x: u32, z: u32| ((x * 7919 + z * 104_729 + x * z * 31) % 97) as f32 * 0.02 + (x as f32 * 0.21).sin() * 4.0 + if x < 8 && z < 8 { raise } else { 0.0 };
    let pos: Vec<[f32; 3]> = (0..=n).flat_map(|z| (0..=n).map(move |x| (x, z))).map(|(x, z)| [at(x), height(x, z), at(z)]).collect();
    let tris: Vec<[u32; 3]> = (0..n * n).flat_map(|k| { let a = k / n * (n + 1) + k % n; [[a, a + n + 1, a + n + 2], [a, a + n + 2, a + 1]] }).collect();
    let col: Vec<[f32; 4]> = pos.iter().map(|p| if p[0] > 200.0 && p[2] > 200.0 { [paint, 0.4, 0.3, 1.0] } else { [0.5, 0.45, 0.3, 1.0] }).collect();
    let land = b.mesh("land", &pos, &tris, &col);
    b.place(land, 0, Kind::Static, &[IDENTITY]);
    let block = |w: f32, h: f32| -> (Vec<[f32; 3]>, Vec<[u32; 3]>) {
        let pos = (0..8).map(|k| [if k & 1 == 0 { -w } else { w }, if k & 2 == 0 { -1.0 } else { h }, if k & 4 == 0 { -w } else { w }]).collect();
        (pos, vec![[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5], [2, 6, 7], [2, 7, 3], [0, 1, 5], [0, 5, 4]])
    };
    let (pos, tris) = block(1.5, 4.0);
    let small = b.mesh("block", &pos, &tris, &[]);
    let places: Vec<[f32; 12]> = (0..300u32)
        .map(|k| {
            let mut m = IDENTITY;
            (m[3], m[7], m[11]) = ((k * 37 % 230) as f32 - 115.0 + if k == 7 { aside } else { 0.0 }, 3.0, (k * 91 % 210) as f32 - 105.0);
            m
        })
        .collect();
    b.place(small, 0, Kind::Static, &places);
    let (pos, tris) = block(6.0, 40.0);
    let tower = b.mesh("tower", &pos, &tris, &[]);
    b.place(tower, 0, Kind::Static, &[IDENTITY]);
    b.finish()
}

struct Folder(PathBuf);
impl Folder {
    fn new(name: &str) -> Self {
        let f = std::env::temp_dir().join(format!("cook-test-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&f);
        std::fs::create_dir_all(&f).expect("a folder");
        Self(f)
    }
    fn cook(&self, store: Option<&Path>, pack: &[u8], how: &[&str]) -> (Vec<u8>, String) {
        let (from, to) = (self.0.join("in.wspack"), self.0.join("out.wshard"));
        std::fs::write(&from, pack).expect("written");
        let mut c = Command::new(env!("CARGO_BIN_EXE_cook"));
        let out = c.args([&from, &to]).args(how).env("COOK_STORE", store.map(Path::as_os_str).unwrap_or_default()).output().expect("the cook runs");
        let said = String::from_utf8_lossy(&out.stderr).into_owned();
        assert!(out.status.success(), "{said}");
        (std::fs::read(&to).expect("read"), said)
    }
}
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
/// Of this kind, how many came from the store, and how many were asked for.
fn had(said: &str, kind: &str) -> [usize; 2] {
    let lists = said.lines().filter_map(|l| l.split_once("from the store: ")).flat_map(|l| l.1.split(", "));
    let of = lists.filter_map(|p| p.strip_prefix(kind)?.trim().split_once(" of ")).map(|(a, b)| [a, b].map(|n| n.parse::<usize>().expect("a number")));
    of.fold([0; 2], |s, n| [s[0] + n[0], s[1] + n[1]])
}

#[test]
fn a_store_changes_nothing_but_the_time() {
    let f = Folder::new("store");
    let store = f.0.join("store");
    let (first, said) = f.cook(Some(&store), &town(0.0, 0.0, 0.5), &["rounded"]);
    let [old, all] = had(&said, "shapes");
    assert!(all > 50 && old * 10 < all, "{old} of {all}:\n{said}");
    assert!(first == f.cook(None, &town(0.0, 0.0, 0.5), &["rounded"]).0, "with an empty store or without");
    let (again, said) = f.cook(Some(&store), &town(0.0, 0.0, 0.5), &["rounded"]);
    let [old, all] = had(&said, "shapes");
    assert!(first == again && old == all && said.contains("light: 0 of "), "{old} of {all}:\n{said}");
    for (what, pack) in [("land", town(1.5, 0.0, 0.5)), ("copy", town(0.0, 9.0, 0.5)), ("paint", town(0.0, 0.0, 0.9))] {
        let (with, said) = f.cook(Some(&store), &pack, &["rounded"]);
        assert!(with != first, "{what}: that was no change");
        assert!(with == f.cook(None, &pack, &["rounded"]).0, "{what}: another file than without a store");
        // So small a town is one block for `gather`, in which one change may regroup all. A real zone has dozens of them.
        let [old, all] = had(&said, "shapes");
        println!("{what}: {old} of {all} shapes were there");
        assert!(old * 4 > all, "{what}: only {old} of {all} shapes were there");
    }
}

#[test]
fn a_quick_look_is_no_zone() {
    let f = Folder::new("near");
    let (whole, _) = f.cook(None, &town(0.0, 0.0, 0.5), &["rounded"]);
    let (near, said) = f.cook(None, &town(0.0, 0.0, 0.5), &["rounded", "near=20,10,60"]);
    assert!(near.len() * 3 < whole.len(), "{} bytes, and the whole zone has {}:\n{said}", near.len(), whole.len());
    let s = format::Shard::parse(&near).expect("a file");
    let start = s.things.spawns.first().expect("a place to start").pos;
    // On the land, which goes from 4 m under zero to 6 m above it, and not on the tower beside it.
    assert!(start[0] == 20.0 && start[2] == 10.0 && (-4.0..6.0).contains(&start[1]), "{start:?}");
    let run = |args: &[&str]| -> Output { Command::new(env!("CARGO_BIN_EXE_cook")).args(args).output().expect("the cook runs") };
    let (file, small) = (f.0.join("out.wshard"), f.0.join("small.wshard"));
    let (file, small) = (file.to_str().expect("a name"), small.to_str().expect("a name"));
    for args in [&["check", file][..], &["renew", file, small]] {
        let out = run(args);
        assert!(!out.status.success() && String::from_utf8_lossy(&out.stderr).contains("a trial"), "{args:?} took it: {out:?}");
    }
    let out = run(&["renew", file, small, "--trial"]);
    assert!(out.status.success(), "{}", String::from_utf8_lossy(&out.stderr));
}
