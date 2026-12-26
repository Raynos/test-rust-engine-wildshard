//! `steps <pack.wspack> <field> [step]`: the triangles of a field's plants with normals, picture places and light, to see why a coarse step looks wrong.
use format::point::decode_normal;
use format::{PAGE_SIZE, Page};
use glam::Vec3;
fn main() -> Result<(), Box<dyn std::error::Error>> {
    use cook::{look::Looks, scene, texture::Pictures};
    let args: Vec<String> = std::env::args().skip(1).collect();
    let (field, step): (usize, Option<u32>) = (
        args[1].parse()?,
        args.get(2).map(|s| s.parse()).transpose()?,
    );
    let pack = cook::wspack::Pack::read(&std::fs::read(&args[0])?)?;
    let src = scene::sources(&pack)?;
    let mut sets = scene::sets(&pack)?;
    scene::mark_wood(&mut sets, |s| pack.json.meshes[s.mesh].leaves.is_some());
    let shade = scene::shade(&pack, &src, &sets);
    let pictures = Pictures::new(&pack)?;
    let looks = Looks::new(&pack, &pictures)?;
    let chunk = cook::fields::fields(&pack, &src, &looks, &shade, &cook::Options::default())?.0;
    let (m, n) = (
        pack.json.materials.len() as u32,
        pack.json.spaces.len() as u32,
    );
    let f = format::field::Fields::parse(&chunk, m, n)?;
    let pages = f.unpack_pages(m, n)?;
    let mut words = vec![0u128; pages.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..pages.len()].copy_from_slice(&pages);
    let bytes: &[u8] = bytemuck::cast_slice(&words);
    let r = &f.rows[field];
    for k in (0..r.shapes * r.steps).filter(|k| step.is_none_or(|s| k % r.steps == s)) {
        let w = f.shapes[(r.first_shape + k) as usize];
        println!(
            "shape {} step {}: error {:.3}",
            k / r.steps,
            k % r.steps,
            w.error
        );
        let p = Page::parse(&bytes[w.page as usize * PAGE_SIZE..][..PAGE_SIZE])?;
        for c in p
            .clusters
            .iter()
            .skip(w.first_cluster.into())
            .take(w.clusters.into())
        {
            let scale = 2f32.powi(-(c.grid_log2 as i32));
            println!("  cluster: material {}, flags {:#x}", c.material, c.flags);
            for t in &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize] {
                let q = [t[0], t[1], t[2]].map(|v| &p.points[c.first_point as usize + v as usize]);
                let at =
                    q.map(|q| Vec3::from(c.origin) + Vec3::from(q.pos().map(|v| v as f32)) * scale);
                let own = (at[1] - at[0]).cross(at[2] - at[0]).normalize_or_zero();
                println!("    own normal {own:.2}");
                for (q, at) in q.iter().zip(at) {
                    println!(
                        "      at {at:.2} normal {:.2} uv {:?} colour {:?} light {:?}",
                        Vec3::from(decode_normal(q.normal())),
                        q.uv(),
                        q.color(),
                        q.light()
                    );
                }
            }
        }
    }
    Ok(())
}
