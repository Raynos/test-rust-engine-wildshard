//! Packed pages of shapes give the card the very same words as plain ones: every point, what it turns into, and every triangle, read by
//! the text that all shaders read them with. On this machine's own card; without one the test says so and passes. `ZONES`: zone files,
//! with a comma between them, whose pages are read as well as the made up ones, every `NTH`.

use format::tight::{Packer, same};
use format::types::{Cluster, PageHeader, page_kind};
use format::zone::today::{PAGE_WORDS, Today};
use gpu::wgsl::{WORLD, in_two, tight};
use wgpu::util::DeviceExt as _;

/// For each cluster: 64 points with five words, the same of their ends, four yes or no about the end, and 96 triangles. What a point outside
/// the cluster turns into isn't asked: no shader reads it, and packed it turns into itself.
const ROW: usize = 64 * 11 + 96;
const _: () = assert!(ROW >= 800);
const READ: &str = "
@group(0) @binding(30) var<storage, read> asks: array<u32>;
@group(0) @binding(31) var<storage, read_write> told: array<u32>;
fn put(at: u32, r: Raw) {
  told[at] = r.grid.x | (r.grid.y << 18u);
  told[at + 1u] = (r.grid.y >> 14u) | (r.grid.z << 4u);
  told[at + 2u] = r.look; told[at + 3u] = r.light; told[at + 4u] = r.uv;
}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let c = ws_cluster(asks[id.x]);
  let row = id.x * ROW;
  for (var i = 0u; i < c.points; i++) {
    let r = ws_raw(c, i);
    put(row + i * 11u, r);
    put(row + i * 11u + 5u, ws_raw(c, r.end));
    let next = ws_raw(c, min(i + 1u, c.points - 1u));
    told[row + i * 11u + 10u] = select(0u, 1u, r.end == next.end) | select(0u, 2u, ws_end(c, i) == r.end)
      | select(0u, 4u, r.end < c.points && ws_raw(c, r.end).end == r.end) | select(0u, 8u, all(ws_grid(c, i) == vec3f(r.grid)));
  }
  for (var t = 0u; t < c.triangles; t++) { told[row + 64u * 11u + t] = ws_tri(c, t); }
}
// For near pages: each ask is a page and how many points it has, and a row holds 200 of them.
@compute @workgroup_size(1) fn near(@builtin(global_invocation_id) id: vec3u) {
  let row = id.x * ROW;
  for (var i = 0u; i < 200u; i++) {
    let v = ws_near_point(asks[id.x] & 0xfffff000u, (asks[id.x] & 4095u) + i);
    for (var k = 0u; k < 4u; k++) { told[row + i * 4u + k] = v[k]; }
  }
}
";

fn read(device: &wgpu::Device, queue: &wgpu::Queue, entry: &str, code: &str, halves: Option<usize>, pages: &[u32], asks: &[u32]) -> Vec<u32> {
    let code = format!("const ROW = {ROW}u;\n{code}{READ}");
    let code = halves.map_or(code.clone(), |first| in_two(&code, first as u32));
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: None, source: wgpu::ShaderSource::Wgsl(code.into()) });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor { label: None, layout: None, module: &module, entry_point: Some(entry), compilation_options: Default::default(), cache: None });
    let store = |words: &[u32]| device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents: bytemuck::cast_slice(words), usage: wgpu::BufferUsages::STORAGE });
    let size = (asks.len() * ROW * 4) as u64;
    let told = device.create_buffer(&wgpu::BufferDescriptor { label: None, size, usage: wgpu::BufferUsages::STORAGE | wgpu::BufferUsages::COPY_SRC, mapped_at_creation: false });
    let back = device.create_buffer(&wgpu::BufferDescriptor { label: None, size, usage: wgpu::BufferUsages::MAP_READ | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false });
    let parts = pages.split_at(halves.map_or(pages.len(), |n| n * PAGE_WORDS));
    let (first, second, asks_in) = (store(parts.0), (!parts.1.is_empty()).then(|| store(parts.1)), store(asks));
    let mut entries = vec![
        wgpu::BindGroupEntry { binding: 1, resource: first.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 30, resource: asks_in.as_entire_binding() },
        wgpu::BindGroupEntry { binding: 31, resource: told.as_entire_binding() },
    ];
    entries.extend(second.iter().map(|b| wgpu::BindGroupEntry { binding: gpu::wgsl::PAGES_ON, resource: b.as_entire_binding() }));
    let group = device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout: &pipeline.get_bind_group_layout(0), entries: &entries });
    let mut encoder = device.create_command_encoder(&Default::default());
    {
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(asks.len() as u32, 1, 1);
    }
    encoder.copy_buffer_to_buffer(&told, 0, &back, 0, size);
    queue.submit([encoder.finish()]);
    back.slice(..).map_async(wgpu::MapMode::Read, |r| r.expect("reads back"));
    device.poll(wgpu::PollType::wait_indefinitely()).expect("the card answers");
    bytemuck::pod_collect_to_vec(&back.slice(..).get_mapped_range().expect("mapped"))
}

/// A page of made up clusters, as a zone's file gives it. `spread`: how many bits its numbers have.
fn made_up(clusters: &[(u8, u8)], spread: u32) -> [u32; PAGE_WORDS] {
    let mut out = [0; PAGE_WORDS];
    let mut last = 7 + spread;
    let mut any = move |n: u32| {
        last = last.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
        last.rotate_left(9) >> (32 - n)
    };
    let count = |k: fn(&(u8, u8)) -> u8| clusters.iter().map(|c| k(c) as usize).sum::<usize>();
    let (points, triangles) = (count(|c| c.0), count(|c| c.1));
    let at_points = 16 + clusters.len() * 16;
    let at_triangles = at_points + points * 5;
    let head = PageHeader { kind: page_kind::GEOMETRY, version: 1, cluster_count: clusters.len() as u16, cluster_offset: 64, point_offset: at_points as u16 * 4, triangle_offset: at_triangles as u16 * 4, point_count: points as u16, triangle_count: triangles as u16, ..Default::default() };
    out[..16].copy_from_slice(bytemuck::cast_slice(&[head]));
    let (mut p, mut t) = (0, 0);
    for (i, &(n, m)) in clusters.iter().enumerate() {
        let c = Cluster { point_count: n, triangle_count: m, first_point: p as u16, first_triangle: t as u16, ..Default::default() };
        out[16 + i * 16..][..16].copy_from_slice(bytemuck::cast_slice(&[c]));
        for k in 0..n as usize {
            let v: [u32; 5] = std::array::from_fn(|_| any(spread) << (i as u32 % (33 - spread)));
            let at = at_points + (p + k) * 5;
            out[at..at + 5].copy_from_slice(&v);
            // Now and then two neighbours end in one point, and some stay.
            let end = if i % 3 == 2 { p + k } else { (any(16) as usize / 3 * 3 + k / 2) % points };
            out[at + 1] = v[1] & 0x3f_ffff | (end as u32) << 22;
        }
        for k in 0..m as usize {
            out[at_triangles + t + k] = (0..3).fold(0, |w, b| w | (any(16) % n as u32) << (8 * b));
        }
        (p, t) = (p + n as usize, t + m as usize);
    }
    out
}

/// Near pages: made up ones, and those of `ZONES`.
fn all_near() -> Vec<[u32; PAGE_WORDS]> {
    let made = [3u32, 11, 16, 27, 32].map(|spread| {
        let mut out = [0; PAGE_WORDS];
        let head = PageHeader { kind: page_kind::NEAR, version: 1, point_offset: 64, point_count: 803, ..Default::default() };
        out[..16].copy_from_slice(bytemuck::cast_slice(&[head]));
        let mut last = spread;
        for w in &mut out[16..16 + 803 * 4] {
            last = last.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            *w = last.rotate_left(9) >> (32 - spread);
        }
        out
    });
    pages_of(page_kind::NEAR, made.to_vec())
}
fn all_pages() -> Vec<[u32; PAGE_WORDS]> {
    let made = [1, 5, 13, 22, 32].iter().map(|&s| made_up(&[(64, 96), (1, 1), (3, 1), (33, 40), (2, 9), (64, 30)], s)).collect();
    pages_of(page_kind::GEOMETRY, made)
}
fn pages_of(kind: u8, mut all: Vec<[u32; PAGE_WORDS]>) -> Vec<[u32; PAGE_WORDS]> {
    let nth = std::env::var("NTH").ok().and_then(|n| n.parse().ok()).unwrap_or(97);
    for path in std::env::var("ZONES").iter().flat_map(|z| z.split(',')) {
        let bytes = std::fs::read(path).expect("reads the zone");
        let mut read = |at: u64, to: &mut [u8]| {
            to.copy_from_slice(&bytes[at as usize..][..to.len()]);
            Ok(())
        };
        let (_, mut zone) = Today::open(&mut read, bytes.len() as u64).map_err(|e| e.to_string()).expect("a zone");
        let list: Vec<u32> = zone.pages().iter().enumerate().filter(|p| p.1.kind == kind).map(|p| p.0 as u32).collect();
        for &page in list.iter().step_by(nth) {
            let mut out = [0; PAGE_WORDS];
            zone.page(page, &mut read, &mut out).map_err(|e| e.to_string()).expect("a page");
            all.push(out);
        }
    }
    all
}

#[test]
fn the_card_reads_the_same_from_packed_pages() {
    let instance = wgpu::Instance::default();
    let open = pollster::block_on(async {
        let adapter = instance.request_adapter(&Default::default()).await.ok()?;
        adapter.request_device(&Default::default()).await.ok()
    });
    let Some((device, queue)) = open else {
        eprintln!("no graphics card here: nothing was tested");
        return;
    };
    let (mut packer, mut plain, mut packed, mut asks) = (Packer::default(), vec![], vec![], vec![]);
    for mut page in all_pages() {
        gpu::rows::number_clusters(&mut page);
        // One of a page of several belongs to another group.
        let count = page[3] >> 16;
        if count > 4 {
            page[16 + 3 * 16 + 12] &= !0xff00;
        }
        let mut tight = page;
        packer.shape(&mut tight).expect("room");
        assert!(same(&page, &tight));
        let from = plain.len() as u32;
        asks.extend((0..count).filter(|c| page[16 + *c as usize * 16 + 12] & 0xff00 != 0).map(|c| from + 16 + c * 16));
        plain.extend(page);
        packed.extend(tight);
    }
    let half = plain.len() / PAGE_WORDS / 2;
    let mut clusters = 0;
    for asks in asks.chunks(20_000) {
        let from_plain = read(&device, &queue, "main", WORLD, None, &plain, asks);
        for halves in [None, Some(half)] {
            let from_packed = read(&device, &queue, "main", &tight(WORLD), halves, &packed, asks);
            let wrong = from_plain.iter().zip(&from_packed).position(|(a, b)| a != b);
            let said = wrong.map(|w| (w / ROW, w % ROW, from_plain[w], from_packed[w]));
            assert_eq!(said, None, "cluster, word, plain and packed, in {halves:?}");
        }
        // What the plain text reads is what the page says.
        for (k, &at) in asks.iter().enumerate() {
            let (page, c) = ((at as usize) / PAGE_WORDS * PAGE_WORDS, &plain[at as usize..][..16]);
            let first = page + (plain[page + 4] >> 16) as usize / 4;
            for i in 0..(c[12] & 255) as usize {
                let own = &plain[first + ((c[11] & 1023) as usize + i) * 5..][..5];
                let end = &plain[first + (own[1] >> 22) as usize * 5..][..5];
                let look = |p: &[u32]| [p[0], p[1] & 0x3f_ffff, p[2], p[3], p[4]];
                let told = &from_plain[k * ROW + i * 11..][..11];
                assert_eq!((&told[..5], &told[5..10]), (&look(own)[..], &look(end)[..]));
                assert_eq!(told[10] & 10, 10);
            }
        }
        clusters += asks.len();
    }
    println!("{clusters} clusters of {} pages read alike", plain.len() / PAGE_WORDS);

    // Near pages: a thousand at most, or a buffer would be too large.
    let (mut plain, mut packed, mut asks) = (vec![], vec![], vec![]);
    for page in all_near().into_iter().take(1_000) {
        let mut tight = page;
        packer.near(&mut tight).expect("room");
        assert!(format::tight::same_near(&page, &tight));
        let points = page[5] >> 16;
        asks.extend((0..points).step_by(200).map(|i| plain.len() as u32 | i));
        plain.extend(page);
        packed.extend(tight);
    }
    let points = |k: usize| (plain[(asks[k] & !4095) as usize + 5] >> 16) - (asks[k] & 4095);
    let from_plain = read(&device, &queue, "near", WORLD, None, &plain, &asks);
    for halves in [None, Some(plain.len() / PAGE_WORDS / 2)] {
        let from_packed = read(&device, &queue, "near", &tight(WORLD), halves, &packed, &asks);
        for (k, &ask) in asks.iter().enumerate() {
            let many = points(k).min(200) as usize * 4;
            let at = (ask & !4095) as usize + 16 + (ask & 4095) as usize * 4;
            assert_eq!(from_packed[k * ROW..][..many], plain[at..][..many], "{k} in {halves:?}");
            assert_eq!(from_plain[k * ROW..][..many], plain[at..][..many]);
        }
    }
    println!("{} near pages read alike", plain.len() / PAGE_WORDS);
}
