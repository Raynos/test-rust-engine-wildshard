//! Tells the cook which commit it was built from, for the header of every file it writes.

use std::process::Command;

fn git(args: &[&str]) -> Option<String> {
    let out = Command::new("git").args(args).output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).trim().to_string())
}

fn main() {
    // The log of HEAD grows with every commit.
    for path in ["build.rs", "src", "Cargo.toml", "../format/src", "../../.git/logs/HEAD"] {
        println!("cargo:rerun-if-changed={path}");
    }
    let commit = git(&["rev-parse", "--short=8", "HEAD"]).and_then(|s| u32::from_str_radix(s.get(..8)?, 16).ok());
    let changed = git(&["status", "--porcelain", "--", ".", "../format"]).is_none_or(|s| !s.is_empty());
    println!("cargo:rustc-env=COOK_COMMIT={}", commit.unwrap_or(0));
    println!("cargo:rustc-env=COOK_CHANGED={}", u32::from(changed));
}
