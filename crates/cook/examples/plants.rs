//! `plants <file.wshard or pack.wspack> [every]`; of a pack the fields alone are cooked, which takes seconds: every step of every plant of the fields: triangles, error, and how wide what isn't green is.
use format::{Page, PAGE_SIZE};
use glam::Vec3;
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&args[0])?;
    let made;
    let (chunk, m, n) = if args[0].ends_with(".wspack") {
        use cook::{look::Looks, scene, texture::Pictures};
        let pack = cook::wspack::Pack::read(&file)?;
        let src = scene::sources(&pack)?;
        let mut sets = scene::sets(&pack)?;
        scene::mark_wood(&mut sets, |s| pack.json.meshes[s.mesh].leaves.is_some());
        let shade = scene::shade(&pack, &src, &sets);
        let pictures = Pictures::new(&pack)?;
        let looks = Looks::new(&pack, &pictures)?;
        let (bytes, warnings) = cook::fields::fields(&pack, &src, &looks, &shade, &cook::Options::default())?;
        warnings.iter().for_each(|w| eprintln!("{w}"));
        made = bytes;
        (&made[..], pack.json.materials.len() as u32, pack.json.spaces.len() as u32)
    } else {
        let s = format::Shard::parse(&file)?;
        (s.fields, s.materials.len() as u32, s.spaces.len() as u32)
    };
    let f = format::field::Fields::parse(chunk, m, n)?;
    if f.rows.is_empty() {
        println!("no fields");
        return Ok(());
    }
    let pages = f.unpack_pages(m, n)?;
    // Two files with this line in common draw the same plants at every step.
    println!("{} shapes, their rows {:02x?}, {} pages, their bytes {:02x?}", f.shapes.len(), format::hash16(bytemuck::cast_slice(f.shapes)), pages.len() / PAGE_SIZE, format::hash16(&pages));
    let mut words = vec![0u128; pages.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut words)[..pages.len()].copy_from_slice(&pages);
    let bytes: &[u8] = bytemuck::cast_slice(&words);
    for (i, r) in f.rows.iter().enumerate() {
        println!("field {i}: reach {}, size {:?}, {} a m2", r.reach, r.size, r.per_m2);
        for k in 0..r.shapes * r.steps {
            let w = f.shapes[(r.first_shape + k) as usize];
            let p = Page::parse(&bytes[w.page as usize * PAGE_SIZE..][..PAGE_SIZE])?;
            let (mut tris, mut area, mut head, mut heads, mut lo, mut hi, mut told) = (0, 0.0, 0.0, 0, Vec3::MAX, Vec3::MIN, vec![]);
            for c in p.clusters.iter().skip(w.first_cluster.into()).take(w.clusters.into()) {
                let scale = 2f32.powi(-(c.grid_log2 as i32));
                for t in &p.triangles[c.first_triangle as usize..][..c.triangle_count as usize] {
                    let q = [t[0], t[1], t[2]].map(|v| &p.points[c.first_point as usize + v as usize]);
                    let at = q.map(|q| Vec3::from(c.origin) + Vec3::from(q.pos().map(|v| v as f32)) * scale);
                    let a = (at[1] - at[0]).cross(at[2] - at[0]).length() / 2.0;
                    let col = q.map(|q| q.color());
                    // A stalk is green in all three corners.
                    let green = col.iter().all(|c| c[1] > c[0] && c[1] > c[2]);
                    tris += 1;
                    area += a;
                    if !green {
                        heads += 1;
                        head += a;
                        at.iter().for_each(|v| { lo = lo.min(*v); hi = hi.max(*v); });
                    }
                    if args.len() > 1 { told.push(format!("      {:?} {:?}", at.map(|v| v.to_array().map(|v| (v * 1000.0).round() / 1000.0)), col)); }
                }
            }
            let wide = if heads > 0 { (hi - lo).to_array() } else { [0.0; 3] };
            println!("  shape {} step {}: {tris} triangles in {} clusters, error {:.4}, area {:.5}; not green: {heads} triangles, {:.5} m2, {:.3} x {:.3} x {:.3} m", k / r.steps, k % r.steps, w.clusters, w.error, area, head, wide[0], wide[1], wide[2]);
            told.iter().for_each(|t| println!("{t}"));
        }
    }
    Ok(())
}
