//! A zone's eye on this machine's own card, beside the same rule worked out here; without a card the test says so and passes.
//! The numbers are those of two zones' originals: one that only closes under the open sky and opens in the dark, and one that goes
//! by a single brightness both ways.

use gpu::eye::{Eye, Side, Step};
use wgpu::util::DeviceExt as _;

const SIZE: [usize; 2] = [160, 100];

fn picture(which: usize, x: usize, y: usize) -> f32 {
    match which {
        // Sunlit sand, all of it.
        0 => 0.75,
        // A dark hall with few lamps.
        1 if x / 10 == 3 && y / 10 == 4 => 4.0,
        1 => 0.03125,
        // As one likes it.
        2 => 0.25,
        // Shade below a bright strip of sky.
        3 if y < 20 => 3.0,
        3 => 0.0625,
        // A field that is no number.
        _ if x < 10 && y < 10 => f32::NAN,
        _ => 0.75,
    }
}

/// What the picture would like the light to be multiplied by, in stops.
fn wants(eye: &Eye, which: usize) -> f32 {
    let mut fields: Vec<(f32, f32)> = Vec::new();
    for y in 0..10 {
        for x in 0..16 {
            // Each field is of one colour.
            let light = picture(which, x * 10 + 5, y * 10 + 5).clamp(0.001, 8.0);
            let middle = (4..12).contains(&x) && (2..8).contains(&y);
            fields.push((light.log2(), if middle { 2.0 } else { 1.0 }));
        }
    }
    let seen = fields.iter().map(|f| f.0 * f.1).sum::<f32>() / fields.iter().map(|f| f.1).sum::<f32>();
    fields.sort_by(|a, b| b.0.total_cmp(&a.0));
    let top = fields[..20].iter().map(|f| f.0).sum::<f32>() / 20.0;
    let (b, d) = (eye.bright, eye.dark);
    let closes = (b.from - seen).min(b.top - top);
    let opens = (d.from - seen).min(d.top - top);
    0f32.max(opens.min(closes)).min(closes).clamp(b.to, d.to)
}

struct Card {
    device: wgpu::Device,
    queue: wgpu::Queue,
    pipeline: wgpu::ComputePipeline,
    views: Vec<wgpu::TextureView>,
    smooth: wgpu::Sampler,
    now: wgpu::Buffer,
    eye: wgpu::Buffer,
    back: wgpu::Buffer,
}

fn card() -> Option<Card> {
    let instance = wgpu::Instance::default();
    let adapter = pollster::block_on(instance.request_adapter(&Default::default())).ok()?;
    let (device, queue) = pollster::block_on(adapter.request_device(&Default::default())).ok()?;
    let module = device.create_shader_module(wgpu::ShaderModuleDescriptor { label: None, source: wgpu::ShaderSource::Wgsl(gpu::wgsl::EYE.into()) });
    let pipeline = device.create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
        label: None,
        layout: None,
        module: &module,
        entry_point: Some("main"),
        compilation_options: Default::default(),
        cache: None,
    });
    let views = (0..5).map(|which| {
        let texels: Vec<[u16; 4]> = (0..SIZE[0] * SIZE[1]).map(|i| [half(picture(which, i % SIZE[0], i / SIZE[0])); 4]).collect();
        let d = wgpu::TextureDescriptor {
            label: None,
            size: wgpu::Extent3d { width: SIZE[0] as u32, height: SIZE[1] as u32, depth_or_array_layers: 1 },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba16Float,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
            texture_binding_view_dimension: None,
        };
        let bytes = bytemuck::cast_slice(texels.as_flattened());
        device.create_texture_with_data(&queue, &d, wgpu::util::TextureDataOrder::LayerMajor, bytes).create_view(&Default::default())
    });
    let views = views.collect();
    let smooth = device.create_sampler(&wgpu::SamplerDescriptor { mag_filter: wgpu::FilterMode::Linear, min_filter: wgpu::FilterMode::Linear, ..Default::default() });
    let buffer = |size, usage| device.create_buffer(&wgpu::BufferDescriptor { label: None, size, usage, mapped_at_creation: false });
    use wgpu::BufferUsages as U;
    let (now, eye) = (buffer(48, U::UNIFORM | U::COPY_DST), buffer(16, U::STORAGE | U::COPY_SRC));
    let back = buffer(16, U::MAP_READ | U::COPY_DST);
    Some(Card { device, queue, pipeline, views, smooth, now, eye, back })
}

impl Card {
    /// One picture. Gives what the shader keeps.
    fn sees(&self, which: usize, eye: Eye, rate: f32, measures: bool, lens: f32) -> [f32; 4] {
        let row = Step { eye, rates: [rate; 2], measures }.row([1.0; 2], lens);
        self.queue.write_buffer(&self.now, 0, bytemuck::cast_slice(&row));
        let parts = [
            wgpu::BindingResource::TextureView(&self.views[which]),
            wgpu::BindingResource::Sampler(&self.smooth),
            self.now.as_entire_binding(),
            self.eye.as_entire_binding(),
        ];
        let entries: Vec<_> = parts.into_iter().zip(0..).map(|(resource, binding)| wgpu::BindGroupEntry { binding, resource }).collect();
        let group = self.device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout: &self.pipeline.get_bind_group_layout(0), entries: &entries });
        let mut encoder = self.device.create_command_encoder(&Default::default());
        let mut pass = encoder.begin_compute_pass(&Default::default());
        pass.set_pipeline(&self.pipeline);
        pass.set_bind_group(0, &group, &[]);
        pass.dispatch_workgroups(1, 1, 1);
        drop(pass);
        encoder.copy_buffer_to_buffer(&self.eye, 0, &self.back, 0, 16);
        self.queue.submit([encoder.finish()]);
        self.back.slice(..).map_async(wgpu::MapMode::Read, |r| r.expect("map"));
        self.device.poll(wgpu::PollType::wait_indefinitely()).expect("poll");
        let kept = *bytemuck::from_bytes::<[f32; 4]>(&self.back.slice(..).get_mapped_range().expect("mapped"));
        self.back.unmap();
        kept
    }
}

/// These few numbers have few digits, so all of them fit a 16-bit float.
fn half(v: f32) -> u16 {
    if v.is_nan() { 0x7e00 } else { ((v.to_bits() - (112 << 23)) >> 13) as u16 }
}

#[test]
fn it_goes_where_the_originals_do_and_never_in_one_step() {
    let Some(card) = card() else {
        eprintln!("no graphics card here");
        return;
    };
    let two = Eye { bright: Side::new([0.42, 0.0, 0.66]), dark: Side::new([0.16, 0.24, 1.7]), speed: [1.5; 2] };
    let one = Eye { bright: Side::new([0.155, 0.496, 0.7]), dark: Side::new([0.155, 0.496, 1.2]), speed: [1.5, 2.25] };
    for eye in [two, one] {
        for which in 0..4 {
            let (kept, want) = (card.sees(which, eye, 1.0, true, 0.0), wants(&eye, which));
            assert!((kept[1].log2() - want).abs() < 0.01, "picture {which}: {} stops and not {want}", kept[1].log2());
        }
    }
    // By hand: sand closes it to its limit, a hall opens it as far as its lamps allow, and what is right stays right.
    let factor = |which| card.sees(which, two, 1.0, true, 0.0)[1];
    assert!((factor(0) - 0.66).abs() < 0.001 && factor(1) > 1.6 && factor(2) == 1.0);
    // One field that is no number doesn't spoil it for good.
    assert!(card.sees(4, two, 1.0, true, 0.0).iter().all(|n| n.is_finite()));
    // Out of the dark into the light: a small step in each picture, also in those that aren't measured.
    let mut was = factor(1);
    for i in 0..200 {
        let now = card.sees(0, two, 0.025, i % 8 == 0, 0.0)[1];
        assert!(now < was && was / now < 1.03, "{i}: {was} to {now}");
        was = now;
    }
    assert!((was - 0.66).abs() < 0.01);
    // A lens that takes over finds the same light: it goes half of its way.
    let kept = card.sees(0, two, 0.0, false, 0.5);
    assert!(((kept[0] * 0.5).exp2() - was).abs() < 1e-3 && (kept[1] - was).abs() < 1e-4);
    // At the border there is nothing of it left.
    assert_eq!(card.sees(0, two.here(0.0, None), 1.0, true, 0.0)[1], 1.0);
}
