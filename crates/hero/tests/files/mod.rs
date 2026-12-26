//! The heroes' files for the tests. They are not in git, so a clone lacks them, and a test without them says nothing: it
//! fails here and says what is missing. `HEROES=<folder>` says where they are, if not in `out/heroes`.
#![allow(dead_code)]

use hero::Hero;
use std::path::PathBuf;

pub fn folder() -> PathBuf {
    let here = concat!(env!("CARGO_MANIFEST_DIR"), "/../../out/heroes");
    std::env::var_os("HEROES").map_or_else(|| here.into(), PathBuf::from)
}

pub fn bytes(name: &str) -> Vec<u8> {
    let path = folder().join(format!("{name}.wshero"));
    std::fs::read(&path).unwrap_or_else(|e| {
        let make = if name == "moves" { "moves <folder of whole heroes>".into() } else { format!("hero {name} --room <folder>") };
        panic!(
            "{name}.wshero is missing in {}, so this test says nothing about your change ({e}). The heroes aren't in git. \
             HEROES=<the data folder of a release> has them all, and `node packages/sdk/src/cli.ts {make}` makes this one",
            folder().display()
        )
    })
}

pub fn read(name: &str) -> Hero {
    Hero::read(&bytes(name)).unwrap()
}

/// Every hero and mount that is there, by name, without the moves. The ones that every world has must be among them.
pub fn all() -> Vec<(String, Hero)> {
    for name in ["rook", "spirit", "castaway", "horse"] {
        bytes(name);
    }
    let mut names: Vec<_> = (std::fs::read_dir(folder()).unwrap())
        .map(|f| f.unwrap().path())
        .filter(|p| p.extension().is_some_and(|e| e == "wshero"))
        .map(|p| p.file_stem().unwrap().to_string_lossy().into_owned())
        .filter(|n| n != "moves")
        .collect();
    names.sort();
    names.into_iter().map(|n| (n.clone(), read(&n))).collect()
}
