//! A number for the code that a page and its server have to share: the messages, and how things move. Two builds
//! with another one don't let each other in, so that nobody sees half of what the others do. Nobody has to
//! think of raising it.

use std::path::{Path, PathBuf};

const SHARED: [&str; 2] = ["src", "../physics/src"];

fn files(folder: &Path, all: &mut Vec<PathBuf>) {
    for entry in std::fs::read_dir(folder)
        .expect("a source folder")
        .flatten()
    {
        let path = entry.path();
        if path.is_dir() {
            files(&path, all);
        } else if path.extension().is_some_and(|e| e == "rs") {
            all.push(path);
        }
    }
}

fn main() {
    let mut all = Vec::new();
    for folder in SHARED {
        println!("cargo:rerun-if-changed={folder}");
        files(Path::new(folder), &mut all);
    }
    all.sort();
    // FNV-1a, over the names too.
    let mut print = 0x811c_9dc5_u32;
    for file in &all {
        let name = file.to_string_lossy().replace('\\', "/");
        let text = std::fs::read(file).expect("a source file");
        for b in name.bytes().chain(text) {
            print = (print ^ u32::from(b)).wrapping_mul(0x0100_0193);
        }
    }
    println!("cargo:rustc-env=RELEASE_PRINT={print}");
}
