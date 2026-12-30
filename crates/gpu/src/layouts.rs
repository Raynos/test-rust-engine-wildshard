//! What each of the engine's pipelines gets to read and write, as plain lists.
//!
//! A pipeline whose shader reads something that its layout lacks is refused by the browser, and whatever it draws is
//! missing. No shader's own check sees that. So nothing else in this crate makes a layout, a `Layout` can only come from
//! here, and `wgsl::own` says for each text which `Painter` runs it. The test below asks naga what each entry point reads
//! and compares. A new pipeline is a name in `Painter`, its lists in `groups`, and its text in `wgsl::own`.

use crate::wgsl::PAGES_ON;

/// GPUShaderStage values, from the WebGPU specification.
pub const VERTEX: u32 = 1;
pub const FRAGMENT: u32 = 2;
pub const COMPUTE: u32 = 4;
const BOTH: u32 = VERTEX | FRAGMENT;

/// What lies at a binding.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    Uniform,
    /// A buffer that is only read, and one that is written.
    Reads,
    Writes,
    Picture,
    /// One whose numbers are taken as they are.
    Unfiltered,
    /// Many of one size, one behind the other.
    Tiles,
    Volume,
    Depth,
    DepthTiles,
    /// With all samples of a pixel.
    DepthSamples,
    /// One level of a picture that a step writes, of one number each.
    Level,
    Sampler,
    /// It compares with a depth.
    Nearer,
}
use Kind::{Reads, Uniform, Writes};

/// The binding, the stages that may read it, and what it is.
pub type Part = (u32, u32, Kind);

/// One bind group's.
#[derive(Clone, Debug)]
pub struct Layout {
    parts: Vec<Part>,
}
impl Layout {
    pub fn parts(&self) -> &[Part] {
        &self.parts
    }
    pub fn has(&self, binding: u32) -> bool {
        self.parts.iter().any(|p| p.0 == binding)
    }
}

/// From binding 0 on.
fn row(parts: &[(u32, Kind)]) -> Layout {
    let parts = (0..).zip(parts).map(|(n, &(stages, kind))| (n, stages, kind));
    Layout { parts: parts.collect() }
}
/// The binding of the pages, or of their first piece, in every group that has them.
pub const PAGES: u32 = 1;

/// What a group is made of, with these pages where it has any.
pub fn with_these_pages<T: Clone>(parts: &[(u32, T)], pages: &T) -> Vec<(u32, T)> {
    parts.iter().map(|(n, what)| (*n, if *n == PAGES { pages } else { what }.clone())).collect()
}

/// The frame and the pages at 0 and 1, then these from 3 on, and at last the pages' second buffer if there are two.
fn with_pages(stage: u32, parts: &[Kind], in_two: bool) -> Layout {
    let first = [(0, Uniform), (1, Reads)];
    let parts = first.into_iter().chain((3..).zip(parts.iter().copied()));
    let on = in_two.then_some((PAGES_ON, Reads));
    Layout { parts: parts.chain(on).map(|(n, kind)| (n, stage, kind)).collect() }
}

/// What the world is drawn with. `floors`: with `Setup::floors`.
///
/// Of storage buffers each stage has 6, or 7 where the pages lie in two. The hero's corners read one more, and no card must have
/// more than 8.
fn world(in_two: bool, floors: bool) -> Layout {
    let mut parts = vec![
        (0, BOTH, Uniform),
        (1, VERTEX, Reads),
        (3, BOTH, Reads),
        (4, BOTH, Reads),
        (5, BOTH, Reads),
        (6, BOTH, Reads),
        (7, BOTH, Reads),
        (8, FRAGMENT, Reads),
        (9, FRAGMENT, Kind::Tiles),
        (10, FRAGMENT, Kind::Sampler),
        (11, FRAGMENT, Kind::Tiles),
        (12, FRAGMENT, Kind::Picture),
        (13, FRAGMENT, Kind::Picture),
        (14, FRAGMENT, Reads),
        (15, FRAGMENT, Kind::DepthTiles),
        (16, FRAGMENT, Kind::Nearer),
        (17, FRAGMENT, Kind::Tiles),
        (22, FRAGMENT, Kind::Picture),
        (23, FRAGMENT, Kind::Picture),
        (24, FRAGMENT, Kind::Tiles),
        (25, FRAGMENT, Kind::Sampler),
    ];
    if floors {
        parts.extend([(19, FRAGMENT, Kind::Tiles), (20, FRAGMENT, Kind::Tiles), (21, FRAGMENT, Kind::Sampler)]);
    }
    if in_two {
        parts.push((PAGES_ON, VERTEX, Reads));
    }
    Layout { parts }
}

/// Of `wgsl::cut_steps`, one after the other: what each reads and writes from binding 3 on. The buffer that says how much
/// work a step has may only be read by it.
const CUT: [(&str, &[Kind]); 11] = [
    ("main", &[Reads, Reads, Writes, Writes, Writes, Writes, Writes]),
    ("place", &[Reads, Reads, Writes, Writes, Writes, Reads]),
    ("choose", &[Reads, Reads, Reads, Writes, Reads, Writes, Reads]),
    ("grow", &[Reads, Reads, Reads, Writes, Writes, Writes, Writes]),
    ("cull", &[Reads, Reads, Reads, Reads, Reads, Writes, Writes]),
    ("crowd", &[Writes, Writes, Writes, Writes, Writes]),
    ("share", &[Writes, Writes, Writes, Reads, Reads, Reads]),
    ("sheets", &[Writes, Reads]),
    ("order", &[Writes, Reads, Writes]),
    ("sums", &[Writes]),
    ("fill", &[Writes, Reads, Writes, Reads, Reads]),
];

/// Who runs a shader of the engine.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Painter {
    /// All that is drawn as part of the world: zones' shaders, skies, the shadow picture, the shapes of trunks.
    World,
    /// The same with `Setup::floors`.
    Floors,
    Hero,
    /// `find` and `keep`.
    HeroLight,
    /// `heave`, with a zone's own shader in its text.
    Heave,
    /// It halves a body's picture.
    Halve,
    Crowd,
    CrowdSteps,
    /// Whatever lives in a zone, the spot under it, and it as the sun sees it.
    Bodies,
    /// Its shadow on what is there already.
    BodiesShade,
    /// `living_none` and `living_falls`: what those shadows fall on.
    BodiesFalls,
    Names,
    /// A step of the cut.
    Cut,
    /// It picks what hides other things, and draws it.
    Cover,
    CoverDraw,
    Trunks,
    /// It notes which pages a picture shows.
    Shown,
    Pyramid,
    /// The same from a picture of colours: `cover::into_light`.
    LightPyramid,
    Glow,
    /// `wgsl/shafts.wgsl`. Only its last step reads the world's depth.
    Shafts,
    /// `wgsl/beams.wgsl`: the first step reads the shadow picture, the second what the first has found.
    Beams,
    Tone,
    /// The same with dark lines where things meet, `wgsl::contact`. It reads the world's depth too.
    Contact,
    /// It measures the light for a lens that opens and closes.
    Lens,
    Warp,
}

impl Painter {
    /// Its bind groups' layouts, from group 0 on. `entry` is the entry point, which counts for the steps alone, and
    /// `in_two` says that the pages lie in two buffers.
    pub fn groups(self, entry: &str, in_two: bool) -> Vec<Layout> {
        let looks = [(FRAGMENT, Kind::Picture), (FRAGMENT, Kind::Sampler)];
        let volume = (FRAGMENT, Kind::Volume);
        let tone = [looks[0], looks[0], looks[1], (FRAGMENT, Uniform), looks[0], volume, (FRAGMENT, Uniform)];
        match self {
            Painter::World => vec![world(in_two, false)],
            Painter::Floors => vec![world(in_two, true)],
            Painter::Hero => vec![
                world(in_two, false),
                row(&[(BOTH, Uniform), (FRAGMENT, Uniform), (VERTEX, Reads)]),
                row(&[looks[0], looks[1], (FRAGMENT, Kind::Depth), (FRAGMENT, Kind::Nearer)]),
            ],
            Painter::HeroLight => vec![with_pages(COMPUTE, &[Reads, Reads, Reads, Writes, Writes, Uniform, Writes], in_two)],
            Painter::Heave => {
                // What moves the world's corners. With `Found` that makes seven, or eight with pages in two buffers. No card must have more.
                let mut world = world(in_two, false);
                world.parts.retain(|p| p.1 & VERTEX != 0);
                world.parts.iter_mut().for_each(|p| p.1 = COMPUTE);
                vec![world, row(&[(COMPUTE, Writes), (COMPUTE, Uniform)])]
            }
            Painter::Halve => vec![row(&looks)],
            Painter::Crowd => {
                // Only what a body reads of the world: all of it would be more buffers than a card allows.
                let parts = vec![
                    (0, BOTH, Uniform),
                    (5, BOTH, Reads),
                    (7, FRAGMENT, Reads),
                    (10, FRAGMENT, Kind::Sampler),
                    (12, FRAGMENT, Kind::Picture),
                    (14, FRAGMENT, Reads),
                ];
                let place = [(BOTH, Uniform), (BOTH, Reads), (BOTH, Reads), (BOTH, Reads), (VERTEX, Reads)];
                vec![Layout { parts }, row(&place), row(&looks)]
            }
            Painter::CrowdSteps => {
                let own: &[Part] = match entry {
                    "crowd_bones" => &[(0, COMPUTE, Uniform), (1, COMPUTE, Reads), (2, COMPUTE, Reads), (3, COMPUTE, Writes)],
                    _ => &[(1, COMPUTE, Reads), (4, COMPUTE, Writes), (5, COMPUTE, Writes), (6, COMPUTE, Uniform)],
                };
                vec![with_pages(COMPUTE, &[Reads, Reads, Reads], in_two), Layout { parts: own.to_vec() }]
            }
            Painter::Bodies => {
                // The world and the first five of the second are the crowd's: its shaders run here too.
                let mut all = Painter::Crowd.groups(entry, in_two);
                all[1].parts.extend([(5, BOTH, Reads), (11, BOTH, Uniform)]);
                all
            }
            Painter::BodiesShade => {
                // The triangles it lies on are the world's, and their corners are worked out again.
                // And how much sun is there, as the world's own pixels ask for it: `Pools::shade_world`.
                let mut land = vec![(0, BOTH, Uniform), (1, VERTEX, Reads), (3, VERTEX, Reads), (4, VERTEX, Reads), (5, FRAGMENT, Reads)];
                land.extend([(15, FRAGMENT, Kind::DepthTiles), (16, FRAGMENT, Kind::Nearer)]);
                land.extend(in_two.then_some((PAGES_ON, VERTEX, Reads)));
                let sun = vec![(11, FRAGMENT, Uniform), (12, VERTEX, Reads), (13, FRAGMENT, Kind::Picture), (14, FRAGMENT, Kind::Sampler)];
                vec![Layout { parts: land }, Layout { parts: sun }]
            }
            Painter::BodiesFalls => {
                let own = vec![(10, COMPUTE, Writes), (11, COMPUTE, Uniform)];
                vec![with_pages(COMPUTE, &[Reads, Reads, Reads], in_two), Layout { parts: own }]
            }
            Painter::Names => vec![row(&[(VERTEX, Uniform)]), row(&[(VERTEX, Uniform), looks[0], looks[1]])],
            Painter::Cut => {
                let step = CUT.iter().position(|s| s.0 == entry).expect("a step of the cut");
                let mut all = vec![with_pages(COMPUTE, CUT[step].1, in_two)];
                all.extend(crate::wgsl::ASKS[step].then(asked));
                all
            }
            Painter::Cover => vec![with_pages(COMPUTE, &[Reads, Reads, Writes, Writes], in_two)],
            Painter::CoverDraw => vec![with_pages(VERTEX, &[Reads, Reads], in_two)],
            Painter::Trunks => vec![with_pages(COMPUTE, &[Reads, Reads, Reads, Reads, Writes, Writes, Writes], in_two)],
            Painter::Shown => vec![with_pages(COMPUTE, &[Reads, Reads, Writes], in_two)],
            Painter::Pyramid => {
                let level = (COMPUTE, Kind::Level);
                vec![row(&[(COMPUTE, Kind::DepthSamples), level, level, level, level])]
            }
            Painter::LightPyramid => {
                let level = (COMPUTE, Kind::Level);
                vec![row(&[(COMPUTE, Kind::Picture), level, level, level, level])]
            }
            Painter::Glow => vec![row(&[looks[0], looks[1], (FRAGMENT, Uniform)])],
            Painter::Beams => {
                let mut all = vec![(0, FRAGMENT, Kind::DepthSamples), (1, FRAGMENT, Uniform)];
                if entry == "march" {
                    all.extend([(2, FRAGMENT, Kind::DepthTiles), (3, FRAGMENT, Kind::Nearer)]);
                } else {
                    all.push((4, FRAGMENT, Kind::Picture));
                }
                vec![Layout { parts: all }]
            }
            Painter::Shafts => {
                let mut all = vec![looks[0], looks[1], (FRAGMENT, Uniform)];
                all.extend((entry == "lay").then_some((FRAGMENT, Kind::DepthSamples)));
                all.extend((entry == "lay_far").then_some((FRAGMENT, Kind::Unfiltered)));
                vec![row(&all)]
            }
            Painter::Tone => vec![row(&tone)],
            Painter::Contact => {
                let mut all = tone.to_vec();
                all.extend([(FRAGMENT, Kind::DepthSamples), (FRAGMENT, Uniform)]);
                vec![row(&all)]
            }
            Painter::Lens => vec![row(&[(COMPUTE, Kind::Picture), (COMPUTE, Kind::Sampler), (COMPUTE, Uniform), (COMPUTE, Writes)])],
            Painter::Warp => vec![row(&[looks[0], (FRAGMENT, Kind::Depth), (FRAGMENT, Uniform)])],
        }
    }

    /// Does it use this entry point of its text? Some texts have others' in them: a crowd's has all of a single body's, and
    /// that of `heave` a whole group of the world.
    pub fn runs(self, entry: &str) -> bool {
        match self {
            Painter::Crowd => entry.contains("_crowd"),
            Painter::Bodies => entry.contains("_living") && !entry.ends_with("_shade"),
            Painter::BodiesShade => entry.ends_with("_living_shade") || entry == "fs_nothing",
            Painter::BodiesFalls => entry.starts_with("living_"),
            Painter::Heave => entry == "heave",
            _ => true,
        }
    }

    /// The layout of one of its groups.
    pub fn group(self, entry: &str, in_two: bool, group: usize) -> Layout {
        self.groups(entry, in_two).swap_remove(group)
    }
}

/// The second bind group of those steps of the cut that ask what is hidden.
pub fn asked() -> Layout {
    row(&[(COMPUTE, Kind::Unfiltered)])
}

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub(crate) use card::made;

#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod card {
    use super::*;
    use crate::js::{message, obj};
    use js_sys::Array;
    use wasm_bindgen::prelude::*;
    use web_sys::{GpuBindGroupLayout, GpuDevice};

    /// The only place that makes one.
    pub(crate) fn made(device: &GpuDevice, layout: &Layout) -> Result<GpuBindGroupLayout, String> {
        let all = Array::new();
        for &(binding, stages, kind) in &layout.parts {
            let (name, what) = match kind {
                Kind::Uniform => ("buffer", obj(&[])),
                Kind::Reads => ("buffer", obj(&[("type", "read-only-storage".into())])),
                Kind::Writes => ("buffer", obj(&[("type", "storage".into())])),
                Kind::Picture => ("texture", obj(&[])),
                Kind::Unfiltered => ("texture", obj(&[("sampleType", "unfilterable-float".into())])),
                Kind::Tiles => ("texture", obj(&[("viewDimension", "2d-array".into())])),
                Kind::Volume => ("texture", obj(&[("viewDimension", "3d".into())])),
                Kind::Depth => ("texture", obj(&[("sampleType", "depth".into())])),
                Kind::DepthTiles => ("texture", obj(&[("sampleType", "depth".into()), ("viewDimension", "2d-array".into())])),
                Kind::DepthSamples => ("texture", obj(&[("sampleType", "depth".into()), ("multisampled", true.into())])),
                Kind::Level => ("storageTexture", obj(&[("access", "write-only".into()), ("format", "r32float".into())])),
                Kind::Sampler => ("sampler", obj(&[])),
                Kind::Nearer => ("sampler", obj(&[("type", "comparison".into())])),
            };
            all.push(&obj(&[("binding", binding.into()), ("visibility", stages.into()), (name, what.into())]));
        }
        let d = obj(&[("entries", all.into())]);
        device.create_bind_group_layout(d.unchecked_ref()).map_err(|e| message(&e))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::wgsl::{self, Alpha, ZoneShader};
    use naga::{AddressSpace, ImageClass, ImageDimension, ShaderStage, StorageAccess, TypeInner};

    /// What the shader says that it is.
    fn kind(module: &naga::Module, v: &naga::GlobalVariable) -> Kind {
        match (v.space, &module.types[v.ty].inner) {
            (AddressSpace::Uniform, _) => Uniform,
            (AddressSpace::Storage { access }, _) if access.contains(StorageAccess::STORE) => Writes,
            (AddressSpace::Storage { .. }, _) => Reads,
            (_, TypeInner::Sampler { comparison: true }) => Kind::Nearer,
            (_, TypeInner::Sampler { .. }) => Kind::Sampler,
            (_, TypeInner::Image { dim, arrayed, class }) => match (class, dim, arrayed) {
                (ImageClass::Sampled { multi: false, .. }, ImageDimension::D2, false) => Kind::Picture,
                (ImageClass::Sampled { multi: false, .. }, ImageDimension::D2, true) => Kind::Tiles,
                (ImageClass::Sampled { multi: false, .. }, ImageDimension::D3, false) => Kind::Volume,
                (ImageClass::Depth { multi: false }, ImageDimension::D2, false) => Kind::Depth,
                (ImageClass::Depth { multi: false }, ImageDimension::D2, true) => Kind::DepthTiles,
                (ImageClass::Depth { multi: true }, ImageDimension::D2, false) => Kind::DepthSamples,
                (ImageClass::Storage { format: naga::StorageFormat::R32Float, .. }, ImageDimension::D2, false) => Kind::Level,
                other => panic!("no layout has {other:?}: give `Kind` a name for it"),
            },
            other => panic!("no layout has {other:?}: give `Kind` a name for it"),
        }
    }

    /// Whatever an entry point that this painter runs reads and these groups don't give it, in words.
    fn lacks(name: &str, code: &str, painter: Painter, groups: impl Fn(&str) -> Vec<Layout>) -> Vec<String> {
        let module = naga::front::wgsl::parse_str(code).unwrap_or_else(|e| panic!("{name}: {}", e.emit_to_string(code)));
        let (flags, all) = (naga::valid::ValidationFlags::all(), naga::valid::Capabilities::all());
        let info = naga::valid::Validator::new(flags, all).validate(&module).unwrap_or_else(|e| panic!("{name}: {e:?}"));
        let mut out = Vec::new();
        let mut seen = 0;
        for (i, entry) in module.entry_points.iter().enumerate() {
            if !painter.runs(&entry.name) {
                continue;
            }
            seen += 1;
            let groups = groups(&entry.name);
            let stage = match entry.stage {
                ShaderStage::Vertex => VERTEX,
                ShaderStage::Fragment => FRAGMENT,
                ShaderStage::Compute => COMPUTE,
                other => panic!("{other:?}"),
            };
            // No card must allow more buffers than this in one stage.
            let parts = groups.iter().flat_map(|g| &g.parts).filter(|p| p.1 & stage != 0);
            let most = 8 + parts.clone().any(|p| p.0 == PAGES_ON) as usize;
            let many = parts.filter(|p| matches!(p.2, Reads | Writes)).count();
            assert!(many <= most, "{name}: {many} buffers for {}", entry.name);
            for (h, v) in module.global_variables.iter() {
                let Some(at) = v.binding.as_ref().filter(|_| !info.get_entry_point(i)[h].is_empty()) else { continue };
                let there = groups.get(at.group as usize).and_then(|g| g.parts.iter().find(|p| p.0 == at.binding));
                let reads = kind(&module, v);
                let fits = |k: Kind| k == reads || (k, reads) == (Kind::Unfiltered, Kind::Picture);
                if !there.is_some_and(|p| p.1 & stage != 0 && fits(p.2)) {
                    let (var, entry) = (v.name.as_deref().unwrap_or("?"), &entry.name);
                    out.push(format!("{name}: {entry} reads {var}, {reads:?} at {} {}, and gets {there:?}", at.group, at.binding));
                }
            }
        }
        assert!(seen > 0, "{name} has no such entry point");
        out
    }

    /// The texts with a zone's own shaders in them. `heave` stands in one of those, whose other entry points are the world's.
    fn with_a_zone() -> Vec<(String, String, Painter)> {
        let shader = |name: &str, wgsl: &str, moves| ZoneShader { name: name.into(), wgsl: wgsl.into(), moves };
        let sea = shader(
            "sea",
            "fn move_sea(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f { return vec3f(0.0, sin(v.time) * m.p[0].x + ws_live(0u), 0.0); }
            fn surface_sea(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
              let t = ws_tex(m, 0u, p.uv, p.ddx_uv, p.ddy_uv).rgb + ws_screen(p, p.uv);
              let whole = select(0.0, ws_whole_at(m, 0u, p.uv).x, ws_whole(m, 0u));
              return Surface(t + ws_live(0u) + whole, 1.0, p.nrm, 0.5, vec3f(0.0), 0.0, 0.0); }",
            true,
        );
        let night = shader(
            "night",
            "fn surface_night(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(ws_tex(m, 0u, p.uv, p.ddx_uv, p.ddy_uv).rgb, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }",
            false,
        );
        let mut all = vec![("a zone's sky".into(), wgsl::sky(Some(&night)), Painter::World)];
        for alpha in [Alpha::Solid, Alpha::Mask, Alpha::Blend, Alpha::Add] {
            let group = wgsl::group_under(Some(&night), std::slice::from_ref(&sea), alpha);
            all.push((format!("a zone's group, {alpha:?}"), group, Painter::World));
        }
        let heave = crate::hero::heave_code(&wgsl::group(&[sea], Alpha::Solid));
        all.push(("heave".into(), heave, Painter::Heave));
        all
    }

    /// All that the engine draws and works out with: the text, who runs it, and whether the pages lie in two buffers there.
    fn everything() -> Vec<(String, String, Painter, bool)> {
        let own = wgsl::own().into_iter().map(|o| {
            let in_two = o.name.ends_with("pages in two");
            (o.name, o.code, o.painter, in_two)
        });
        let zone = with_a_zone().into_iter().flat_map(|(name, code, painter)| {
            let two = wgsl::in_two(&code, crate::rows::PAGES_A_PIECE);
            [(name.clone(), code, painter, false), (format!("{name}, pages in two"), two, painter, true)]
        });
        own.chain(zone).collect()
    }

    /// A browser refuses a pipeline that reads more than its layout has, and then what it draws is missing.
    #[test]
    fn every_pipeline_gets_all_that_its_shader_reads() {
        let mut missing = Vec::new();
        for (name, code, painter, in_two) in everything() {
            missing.extend(lacks(&name, &code, painter, |entry| painter.groups(entry, in_two)));
        }
        assert!(missing.is_empty(), "{}", missing.join("\n"));
    }

    /// `Pools` puts together the world's group by hand. When a buffer went out of the shaders and out of there but not out of the
    /// layout, every browser refused the group and nothing was drawn, while all other tests stayed green.
    #[test]
    fn the_worlds_layout_has_nothing_that_no_shader_names() {
        for floors in [false, true] {
            let mut named = std::collections::BTreeSet::new();
            for (_, code, painter, _) in everything().into_iter().filter(|e| matches!(e.2, Painter::World | Painter::Hero | Painter::Floors)) {
                let module = naga::front::wgsl::parse_str(&code).unwrap_or_else(|e| panic!("{painter:?}: {}", e.emit_to_string(&code)));
                named.extend(module.global_variables.iter().filter_map(|(_, v)| v.binding.as_ref()).filter(|b| b.group == 0).map(|b| b.binding));
            }
            let idle: Vec<u32> = world(true, floors).parts.iter().map(|p| p.0).filter(|n| !named.contains(n)).collect();
            assert!(idle.is_empty(), "no shader names {idle:?}, floors: {floors}");
        }
    }

    /// Pages that come later go into every group that has any, and change nothing else. A crowd's has none: the first page with a
    /// late pool stopped at that, at its start. The shafts of sun read none either, and are looked through all the same.
    #[test]
    fn late_pages_go_into_every_group_and_nowhere_else() {
        let (mut with, mut without) = (std::collections::BTreeSet::new(), std::collections::BTreeSet::new());
        for (name, code, painter, _) in everything().into_iter().filter(|e| e.3 || e.2 == Painter::Shafts) {
            let module = naga::front::wgsl::parse_str(&code).unwrap();
            for entry in module.entry_points.iter().filter(|e| painter.runs(&e.name)) {
                // The world's group is always the first one. Binding 1 is something else in a painter's own.
                let layout = painter.group(&entry.name, true, 0);
                let has = layout.parts.iter().any(|p| (p.0, p.2) == (PAGES, Reads));
                assert_eq!(has, layout.has(PAGES_ON), "{name}: {} has one piece of two", entry.name);
                if has { &mut with } else { &mut without }.insert(format!("{painter:?}"));
                if !has && layout.has(PAGES) {
                    continue; // a picture of its own, and `Ground` never sees it
                }
                let parts: Vec<_> = layout.parts.iter().map(|p| (p.0, format!("binding {}", p.0))).collect();
                let holders = crate::late::Holders::new("one page".to_string());
                let (before, of) = (parts.clone(), parts);
                let group = holders.hold(move |pages| with_these_pages(&of, pages));
                for now in ["one page", "the late pages"] {
                    holders.swap(now.to_string());
                    let mut should = before.clone();
                    should.iter_mut().filter(|p| p.0 == PAGES).for_each(|p| p.1 = now.to_string());
                    assert_eq!(*group.now(), should, "{name}: {}", entry.name);
                }
            }
        }
        for who in ["Crowd", "Bodies", "Shafts"] {
            assert!(without.contains(who) && !with.contains(who), "{who} has pages: {with:?}");
        }
        for who in ["World", "Hero", "HeroLight", "Heave", "CrowdSteps", "BodiesShade", "BodiesFalls", "Cut", "Cover", "CoverDraw", "Trunks"] {
            assert!(with.contains(who) && !without.contains(who), "{who} draws without the late pages: {with:?}");
        }
    }

    /// So it was when haze came to lie past a border: the crowd's layout knew nothing of the sky's picture.
    #[test]
    fn a_layout_without_what_its_shader_reads_is_found() {
        let less = |_: &str| {
            let mut groups = Painter::Crowd.groups("", false);
            groups[0].parts.retain(|p| ![10, 12].contains(&p.0));
            groups
        };
        let mut said = lacks("crowd", &crate::crowd::code(), Painter::Crowd, less);
        said.sort();
        assert_eq!(
            said,
            [
                "crowd: fs_crowd reads ws_linear, Sampler at 0 10, and gets None",
                "crowd: fs_crowd reads ws_sky_picture, Picture at 0 12, and gets None",
                "crowd: fs_crowd_spirit reads ws_linear, Sampler at 0 10, and gets None",
                "crowd: fs_crowd_spirit reads ws_sky_picture, Picture at 0 12, and gets None",
                "crowd: fs_crowd_spot reads ws_linear, Sampler at 0 10, and gets None",
                "crowd: fs_crowd_spot reads ws_sky_picture, Picture at 0 12, and gets None",
            ]
        );
        // Whoever lives in a zone takes the same of the world as a crowd: 52 would have drawn nobody without these two.
        let less = |_: &str| {
            let mut groups = Painter::Bodies.groups("", false);
            groups[0].parts.retain(|p| ![10, 12].contains(&p.0));
            groups
        };
        let mut said = lacks("bodies", &crate::bodies::code(crate::bodies::PLAIN), Painter::Bodies, less);
        said.sort();
        assert_eq!(
            said,
            [
                "bodies: fs_living reads ws_linear, Sampler at 0 10, and gets None",
                "bodies: fs_living reads ws_sky_picture, Picture at 0 12, and gets None",
                "bodies: fs_living_spot reads ws_linear, Sampler at 0 10, and gets None",
                "bodies: fs_living_spot reads ws_sky_picture, Picture at 0 12, and gets None",
            ]
        );
        // Another stage's binding is none, nor one of another kind.
        let turned = |stage, kind| {
            move |_: &str| {
                let mut groups = Painter::Crowd.groups("", false);
                groups[0].parts.iter_mut().filter(|p| p.0 == 12).for_each(|p| (p.1, p.2) = (stage, kind));
                groups
            }
        };
        let code = crate::crowd::code();
        assert_eq!(lacks("crowd", &code, Painter::Crowd, turned(VERTEX, Kind::Picture)).len(), 3);
        assert_eq!(lacks("crowd", &code, Painter::Crowd, turned(FRAGMENT, Kind::Tiles)).len(), 3);
        assert_eq!(lacks("crowd", &code, Painter::Crowd, turned(FRAGMENT, Kind::Picture)).len(), 0);
    }

    /// Nobody makes a layout past this list, and nobody is a painter whose shaders the test above doesn't ask about.
    #[test]
    fn no_layout_is_made_anywhere_else() {
        let known: Vec<_> = everything().iter().map(|e| format!("{:?}", e.2)).collect();
        let mut users = 0;
        for file in std::fs::read_dir(concat!(env!("CARGO_MANIFEST_DIR"), "/src")).unwrap() {
            let path = file.unwrap().path();
            let name = path.file_name().unwrap().to_str().unwrap().to_string();
            if !name.ends_with(".rs") || name == "layouts.rs" {
                continue;
            }
            let text = std::fs::read_to_string(&path).unwrap();
            for word in ["create_bind_group_layout", "\"visibility\"", "\"auto\""] {
                assert!(!text.contains(word), "{name} makes a layout of its own ({word}): its list belongs in layouts.rs");
            }
            for after in text.split("Painter::").skip(1) {
                let who: String = after.chars().take_while(char::is_ascii_alphanumeric).collect();
                if who.starts_with(|c: char| c.is_ascii_uppercase()) {
                    users += 1;
                    assert!(known.contains(&who), "{name} uses {who}, and `wgsl::own` has no text for it");
                }
            }
        }
        assert!(users > 20, "{users}");
    }
}
