//! Does everything in a cooked zone show when you stand at it? `leaving <file.wshard>...`
//!
//! For each thing with an end of its own: how large is it for an eye in its own middle?
//! Exits with 1 if anything is shrunk or gone there, and with 2 if a file can't be read.

use format::{PAGE_SIZE, Page, Shard};
use std::process::ExitCode;

/// A thing that is not at its full size for somebody in its middle.
struct Faulty {
    /// Metres from its origin to its middle.
    off: f32,
    thin: f32,
    gone: f32,
    radius: f32,
    /// Share of its size that is left.
    left: f32,
    origin: [f32; 3],
    space: u8,
}

/// Bytes at an address that records can be read from.
fn aligned(bytes: &[u8]) -> Vec<u128> {
    let mut words = vec![0u128; bytes.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..bytes.len()].copy_from_slice(bytes);
    words
}

fn half(h: u16) -> f32 {
    let (e, m) = (i32::from(h >> 10 & 31), f32::from(h & 1023));
    let v = if e == 0 { m / 1024.0 * 2f32.powi(-14) } else { (1.0 + m / 1024.0) * 2f32.powi(e - 15) };
    if h >> 15 == 1 { -v } else { v }
}

/// How many things have an end of their own, and those of them that are faulty, the worst first.
fn look(name: &str) -> Result<(usize, Vec<Faulty>), String> {
    let bytes = std::fs::read(name).map_err(|e| e.to_string())?;
    let words = aligned(&bytes);
    let shard = Shard::parse(&bytemuck::cast_slice::<u128, u8>(&words)[..bytes.len()])
        .map_err(|e| format!("{e:?}"))?;
    let all = shard.decode_all_pages().map_err(|e| format!("{e:?}"))?;
    let words = aligned(&all);
    let (mut things, mut faulty) = (0, vec![]);
    for page in bytemuck::cast_slice::<u128, u8>(&words)[..all.len()].chunks(PAGE_SIZE) {
        // Pages of other kinds are no concern of this.
        let Ok((runs, copies)) = Page::parse_instances(page) else { continue };
        for run in runs.iter().filter(|r| r.gone_at > 0.0) {
            let [x, y, z, radius] = shard.tables.models[run.model as usize].sphere;
            for copy in &copies[run.first as usize..][..run.count as usize] {
                things += 1;
                let size = copy.scale.map(half);
                let off = (x * size[0]).hypot(y * size[1]).hypot(z * size[2]);
                let radius = radius * size[0].max(size[1]).max(size[2]);
                // As in cut_copies.wgsl.
                let way = run.gone_at - run.thin_from;
                let share = (run.gone_at - off) / way.max(1e-3);
                let steep = (way * (run.gone_at + run.thin_from) / (450.0 * radius)).clamp(1.0, 11.0);
                let left = (share * steep - f32::from(copy.rank) / 65535.0 * (steep - 1.0)).clamp(0.0, 1.0);
                if left < 1.0 {
                    faulty.push(Faulty {
                        off,
                        thin: run.thin_from,
                        gone: run.gone_at,
                        radius,
                        left,
                        origin: copy.pos,
                        space: run.space,
                    });
                }
            }
        }
    }
    faulty.sort_by(|a, b| a.left.total_cmp(&b.left).then(b.radius.total_cmp(&a.radius)));
    Ok((things, faulty))
}

fn main() -> ExitCode {
    let files: Vec<String> = std::env::args().skip(1).collect();
    if files.is_empty() {
        eprintln!("leaving <file.wshard>...");
        return ExitCode::from(2);
    }
    let mut end = 0;
    for name in files {
        match look(&name) {
            Ok((things, faulty)) => {
                let gone = faulty.iter().filter(|f| f.left <= 0.0).count();
                println!(
                    "{name}: {things} things leave with distance; for an eye in their middle {} are shrunk, {gone} of them gone",
                    faulty.len()
                );
                for f in faulty.iter().take(12) {
                    println!(
                        "  {:.0}% left: radius {:.1} m, middle {:.0} m from its origin at {:?} in space {}, thins from {:.0} to {:.0} m",
                        f.left * 100.0,
                        f.radius,
                        f.off,
                        f.origin.map(f32::round),
                        f.space,
                        f.thin,
                        f.gone
                    );
                }
                if !faulty.is_empty() {
                    end = end.max(1);
                }
            }
            Err(e) => {
                eprintln!("{name}: can't be read: {e}");
                end = 2;
            }
        }
    }
    ExitCode::from(end)
}
