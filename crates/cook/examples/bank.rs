//! Trial: `bank <in.wspack> <out folder> <fov> <eye x y z> <at x y z>`: for each second pixel of a 1280 x 720 picture, whether the
//! ground behind it has sun, by the cook's own rays, with and without what throws no shadow in the room.
use glam::Vec3;
use rayon::prelude::*;
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let n: Vec<f32> = a[2..].iter().map(|v| v.parse()).collect::<Result<_, _>>()?;
    let (fov, eye, at) = (
        n[0],
        Vec3::new(n[1], n[2], n[3]),
        Vec3::new(n[4], n[5], n[6]),
    );
    let file = std::fs::read(&a[0])?;
    let pack = cook::wspack::Pack::read(&file)?;
    let sources = cook::scene::sources(&pack)?;
    let name = |m: usize| pack.json.meshes[m].name.as_str();
    let mut land = Vec::new();
    for s in cook::scene::sets(&pack)?
        .iter()
        .filter(|s| name(s.mesh).contains("forest floor"))
    {
        for p in &s.list {
            let src = &sources[s.mesh];
            land.extend(
                src.tris
                    .iter()
                    .map(|t| t.map(|v| p.to.transform_point3(src.pos[v as usize]))),
            );
        }
    }
    eprintln!("{} triangles of land", land.len());
    let ground = cook::bvh::Bvh::new(&land);
    let fwd = (at - eye).normalize();
    let right = fwd.cross(Vec3::Y).normalize();
    let up = right.cross(fwd);
    let tall = (fov.to_radians() / 2.0).tan();
    let sun = Vec3::new(0.46, 0.56, -0.79).normalize();
    const W: usize = 640;
    const H: usize = 360;
    let points: Vec<Option<(Vec3, Vec3)>> = (0..W * H)
        .into_par_iter()
        .map(|i| {
            let (x, y) = ((i % W) as f32 + 0.5, (i / W) as f32 + 0.5);
            let d = (fwd
                + right * ((x / W as f32 * 2.0 - 1.0) * tall * 16.0 / 9.0)
                + up * ((1.0 - y / H as f32 * 2.0) * tall))
                .normalize();
            let (t, k) = ground.hit(eye, d, 400.0)?;
            let [p, q, r] = land[k as usize];
            let n = (q - p).cross(r - p).normalize();
            Some((eye + d * t, if n.y < 0.0 { -n } else { n }))
        })
        .collect();
    let giants = |m: usize| {
        name(m).starts_with("giant ")
            && name(m).contains("boughs")
            && !name(m).starts_with("giant tree")
    };
    let pine = |m: usize| name(m).starts_with("giant tree boughs");
    type Gone<'a> = &'a dyn Fn(usize) -> bool;
    // The same rays, but only as far towards the sun as the room's shadow picture reaches from this camera: the camera's own
    // place along the sun's line, or whatever of the view lies further that way, and one reach more.
    let at_sun = |p: Vec3| p.dot(sun);
    let mut ceiling = at_sun(eye);
    for (x, y) in [(1.0, 1.0), (1.0, -1.0), (-1.0, 1.0), (-1.0, -1.0)] {
        ceiling = ceiling.max(at_sun(
            eye + (fwd + right * (x * tall * 16.0 / 9.0) + up * (y * tall)) * 110.0,
        ));
    }
    println!(
        "the view reaches {:.0} m from the camera towards the sun",
        ceiling - at_sun(eye)
    );
    ceiling += 110.0;
    let up_to = |p: Vec3| (ceiling - at_sun(p)).max(0.0);
    let sets = cook::scene::sets(&pack)?;
    let mut near = [vec![f32::MAX; W * H], vec![f32::MAX; W * H]];
    for s in sets.iter().filter(|s| {
        s.shade
            && s.casts
            && s.mover.is_none()
            && !matches!(
                pack.json.materials[s.material].alpha,
                cook::wspack::Alpha::Blend | cook::wspack::Alpha::Add
            )
    }) {
        let src = &sources[s.mesh];
        let t: Vec<_> = src
            .tris
            .iter()
            .map(|t| t.map(|v| src.pos[v as usize]))
            .collect();
        let tree = cook::bvh::Bvh::new(&t);
        let list: Vec<_> = s.list.iter().map(|l| l.to.inverse()).collect();
        let far: Vec<f32> = points
            .par_iter()
            .enumerate()
            .map(|(i, p)| {
                let Some((p, n)) = p.filter(|_| i / W < 130) else {
                    return f32::MAX;
                };
                let p = p + n * 0.05;
                list.iter()
                    .filter_map(|to| {
                        tree.first(to.transform_point3(p), to.transform_vector3(sun), 700.0)
                    })
                    .fold(f32::MAX, f32::min)
            })
            .collect();
        let crown = giants(s.mesh) || pine(s.mesh);
        for (i, f) in far.iter().enumerate() {
            near[0][i] = near[0][i].min(*f);
            if !crown {
                near[1][i] = near[1][i].min(*f);
            }
        }
    }
    type Reach<'a> = &'a dyn Fn(Vec3) -> f32;
    let tests: [(&str, usize, Reach); 7] = [
        ("all-far", 0, &|_| 2000.0),
        ("all-room", 0, &up_to),
        ("fewer-far", 1, &|_| 2000.0),
        ("fewer-room", 1, &up_to),
        ("fewer-110", 1, &|_| 110.0),
        ("fewer-150", 1, &|_| 150.0),
        ("fewer-200", 1, &|_| 200.0),
    ];
    for (what, k, reach) in tests {
        let mut out = format!("P5 {W} {H} 255\n").into_bytes();
        out.extend(points.iter().enumerate().map(|(i, p)| {
            p.filter(|_| i / W < 130)
                .map_or(0u8, |(p, _)| if near[k][i] < reach(p) { 1 } else { 201 })
        }));
        std::fs::write(format!("{}/{what}.pgm", a[1]), out)?;
    }
    Ok(())
}
