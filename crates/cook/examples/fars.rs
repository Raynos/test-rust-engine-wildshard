//! `fars bake <large.wshard> <out.bin> <out.rgba> [copies at least]`: pictures of every kind of tree.
//! `fars count <large.wshard> <x> <y> <z> <yaw> <pitch> [rows] [wide]`: what a view draws of far trees.
use cook::{fars, sheet::Zone};
fn main() -> Result<(), String> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let z = Zone::read(&std::fs::read(&a[1]).map_err(|e| e.to_string())?)?;
    if a[0] == "bake" {
        let kinds = fars::kinds(&z, a.get(4).map_or(20, |v| v.parse().expect("a number")));
        let (out, pictures) = fars::bake(&std::fs::read(&a[1]).map_err(|e| e.to_string())?, &kinds)?;
        std::fs::write(&a[2], &out).map_err(|e| e.to_string())?;
        for (i, (w, h, bytes)) in pictures.iter().enumerate() {
            println!("{}.{i}.{w}x{h}", a[3]);
            std::fs::write(format!("{}.{i}.{w}x{h}", a[3]), bytes).map_err(|e| e.to_string())?;
        }
        println!("{} bytes", out.len());
        return Ok(());
    }
    let n = |i: usize, or: f32| a.get(i).map_or(or, |v| v.parse().expect("a number"));
    let eye = fars::Eye { at: glam::vec3(n(2, 0.0), n(3, 0.0), n(4, 0.0)), yaw: n(5, 0.0), pitch: n(6, 0.0), rows: n(7, 1670.0), wide: n(8, 2938.0) };
    match a[0].as_str() {
        "count" => fars::count(&z, &eye),
        _ => return Err("count?".into()),
    }
    Ok(())
}
