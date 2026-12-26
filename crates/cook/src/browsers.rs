//! Whether every browser takes a zone's shaders. Chrome, Safari and Firefox read WGSL each with a reader of their own, and
//! Firefox's and the Mac app's, naga, refuses some shaders that the others take. The author hears of it here, with the line,
//! and not from a visitor whose zone stays in the painted look.

use crate::wspack::{Alpha, Pack, Result, ShaderModule};
use gpu::wgsl::{self, Uses, ZoneShader};
use naga::back::msl;
use naga::back::pipeline_constants::{PipelineConstantError, process_overrides};
use naga::valid::{Capabilities, ValidationFlags, Validator};
use rayon::prelude::*;

/// Takes each shader in every way the zone uses it, together with the engine's text around it, as far as a pipeline goes.
pub fn take(pack: &Pack) -> Result<()> {
    let j = &pack.json;
    let shader_of = |m: usize| j.materials.get(m)?.surface.as_ref().map(|s| s.shader);
    let skies: Vec<usize> = j.spaces.iter().filter_map(|s| shader_of(s.sky.material?)).collect();
    let first_sky = j.spaces.first().and_then(|s| shader_of(s.sky.material?)).and_then(|s| j.shaders.get(s)).map(part);
    let said: Vec<String> = (0..j.shaders.len())
        .into_par_iter()
        .filter_map(|i| {
            let (s, own) = (&j.shaders[i], part(&j.shaders[i]));
            let mut codes = Vec::new();
            for (alpha, as_is) in [
                (Alpha::Opaque, wgsl::Alpha::Solid),
                (Alpha::Mask, wgsl::Alpha::Mask),
                (Alpha::Blend, wgsl::Alpha::Blend),
                (Alpha::Add, wgsl::Alpha::Add),
            ] {
                if j.materials.iter().any(|m| m.alpha == alpha && m.surface.as_ref().is_some_and(|s| s.shader == i)) {
                    // The sky that its mirrors show, unless it is that sky.
                    let sky = first_sky.as_ref().filter(|sky| sky.name != own.name);
                    codes.push(wgsl::group_under(sky, std::slice::from_ref(&own), as_is));
                }
            }
            if skies.contains(&i) {
                codes.push(wgsl::sky(Some(&own)));
            }
            if s.wgsl.contains(&format!("fn far_{}(", s.name)) {
                codes.push(wgsl::far(std::slice::from_ref(&own)));
            }
            if codes.is_empty() {
                codes.push(wgsl::group(std::slice::from_ref(&own), wgsl::Alpha::Solid));
            }
            let all = codes.iter().flat_map(|c| (0..Uses::ALL_BITS as u8).map(|bits| Uses::from_bits(bits).code(c)));
            all.into_iter().find_map(|code| pipelines(&code).err().map(|e| e.told(s, &code)))
        })
        .collect();
    if said.is_empty() { Ok(()) } else { Err(said.join("\n")) }
}

fn part(s: &ShaderModule) -> ZoneShader {
    let moves = s.wgsl.contains(&format!("fn move_{}(", s.name));
    let far = s.wgsl.contains(&format!("fn far_{}(", s.name));
    ZoneShader { name: s.name.clone(), wgsl: s.wgsl.clone(), moves, far }
}

/// What naga says, and where in the text.
struct Refused {
    says: String,
    at: Option<naga::SourceLocation>,
}

impl Refused {
    /// In the author's terms: the shader's name, and the line of its own text.
    fn told(&self, s: &ShaderModule, code: &str) -> String {
        let head = format!("shader {}: Firefox and the Mac app don't take it: {}", s.name, self.says);
        let begins = code.find(&s.wgsl);
        let line = self.at.zip(begins).and_then(|(at, begins)| {
            let own = (at.offset as usize).checked_sub(begins).filter(|&o| o < s.wgsl.len())?;
            let before = s.wgsl[..own].matches('\n').count();
            Some((before + 1, s.wgsl.lines().nth(before)?.trim()))
        });
        match line {
            Some((n, text)) => format!("{head}\n  line {n} of its WGSL: {text}"),
            None => format!("{head}\n  naga names no line of the shader's own"),
        }
    }
}

/// What wgpu does with a module for each of its pipelines: read, check, work out the constants, check again, write it for the
/// card. Some faults show only in the last steps.
fn pipelines(code: &str) -> std::result::Result<(), Refused> {
    /// An error and all that caused it: naga puts the cause itself last.
    fn whole(e: &dyn std::error::Error) -> String {
        let mut says = e.to_string();
        let mut next = e.source();
        while let Some(e) = next {
            says = format!("{says}: {e}");
            next = e.source();
        }
        says
    }
    /// Of the places that naga names, often the whole function among them, the one that says most.
    fn narrowest<E>(e: &naga::WithSpan<E>, code: &str) -> Option<naga::SourceLocation> {
        e.spans().map(|(at, _)| at.location(code)).filter(|at| at.length > 0).min_by_key(|at| at.length)
    }
    let module = naga::front::wgsl::parse_str(code).map_err(|e| Refused { says: e.message().into(), at: e.location(code) })?;
    let info = Validator::new(ValidationFlags::all(), Capabilities::all())
        .validate(&module)
        .map_err(|e| Refused { says: whole(e.as_inner()), at: narrowest(&e, code) })?;
    for e in &module.entry_points {
        let (m, i) = process_overrides(&module, &info, Some((e.stage, e.name.as_str())), &Default::default())
            .map_err(|e| match e {
                PipelineConstantError::ValidationError(e) => Refused { says: whole(e.as_inner()), at: narrowest(&e, code) },
                e => Refused { says: whole(&e), at: None },
            })?;
        let options = msl::Options { fake_missing_bindings: true, lang_version: (2, 4), ..Default::default() };
        let pipe = msl::PipelineOptions { entry_point: Some((e.stage, e.name.clone())), ..Default::default() };
        msl::write_string(&m, &i, &options, &pipe).map_err(|e| Refused { says: whole(&e), at: None })?;
    }
    Ok(())
}
