//! `fars bake <finished.wshard> <out.trees> [pixels across]`: like `cook trees`, with pictures of another size.
//! `fars fits <finished.wshard> <its.trees> [swap]`: whether each picture has the outline of its own trees. Ends with 1 if not.
//! With `swap` two kinds are exchanged, one pair after the other, and it ends with 1 unless that is noticed for all.
//! `fars count <finished.wshard> <x> <y> <z> <yaw> <pitch> [rows] [wide]`: what a view draws of far trees.
use cook::{fars, sheet::Zone};
fn main() -> Result<(), String> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let read = |p: &str| std::fs::read(p).map_err(|e| format!("{p}: {e}"));
    let file = read(&a[1])?;
    if a[0] == "bake" {
        let wide = a.get(3).map_or(fars::TILE[0], |v| v.parse().expect("a number"));
        let name = std::path::Path::new(&a[1]).file_stem().expect("a file").to_string_lossy();
        let out = fars::trees(&name, &file, fars::LEAST, [wide, wide * 2])?.ok_or("no trees")?;
        println!("{} bytes", out.len());
        return std::fs::write(&a[2], &out).map_err(|e| e.to_string());
    }
    let large = cook::back::back(&file)?;
    let z = Zone::read(&large)?;
    if a[0] == "fits" {
        let pictures = read(&a[2])?;
        if a.get(3).is_none() {
            let ok = fars::fits(&z, &large, pictures, None)?.is_empty();
            println!("{}", if ok { "all fit" } else { "NOT ALL FIT" });
            std::process::exit(!ok as i32);
        }
        let many = u32::from_le_bytes(pictures[4..8].try_into().unwrap()) as usize;
        let mut missed = 0;
        for x in 0..many {
            for y in x + 1..many {
                let mut wrong = fars::fits(&z, &large, pictures.clone(), Some([x, y]))?;
                wrong.sort_unstable();
                let ok = wrong == [x, y];
                println!("{x} and {y} swapped: {wrong:?} {}", if ok { "JUST THOSE" } else { "MISSED" });
                missed += !ok as i32;
            }
        }
        println!("{missed} of {} swaps not seen as just those two", many * (many - 1) / 2);
        std::process::exit((missed > 0) as i32);
    }
    let n = |i: usize, or: f32| a.get(i).map_or(or, |v| v.parse().expect("a number"));
    let eye = fars::Eye { at: glam::vec3(n(2, 0.0), n(3, 0.0), n(4, 0.0)), yaw: n(5, 0.0), pitch: n(6, 0.0), rows: n(7, 1670.0), wide: n(8, 2938.0) };
    match a[0].as_str() {
        "count" => fars::count(&z, &eye),
        _ => return Err("bake, fits or count?".into()),
    }
    Ok(())
}
