//! fenceview <zone> <out> <source|drawn> <eye x,y,z> <to x,y,z> [more pairs]: pictures of the zone's own shape, see `sheet::paint`.
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&a[0]).unwrap();
    let z = cook::sheet::Zone::read(&file).unwrap();
    let place = |p: &str| glam::Vec3::from_array(<[f32; 3]>::try_from(p.split(',').map(|v| v.parse().unwrap()).collect::<Vec<_>>()).unwrap());
    for (i, p) in a[3..].as_chunks::<2>().0.iter().enumerate() {
        let size = [120, 60];
        let mut out = format!("P6 {} {} 255\n", size[0], size[1]).into_bytes();
        out.extend(cook::sheet::paint(&z, place(&p[0]), place(&p[1]), size, a[2] == "source").as_flattened());
        std::fs::write(format!("{}.{i:02}.ppm", a[1]), out).unwrap();
    }
}
