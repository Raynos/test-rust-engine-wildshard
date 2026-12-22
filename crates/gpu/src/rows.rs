//! The fixed-size records the shaders read, and how big each pool is.
//! `wgsl/world.wgsl` has the same records; a test checks that the sizes agree.

use bytemuck::{Pod, Zeroable};
use glam::{Mat4, Quat, Vec3, Vec4};

/// Metres from one cell's centre to the next.
pub const CELL_METRES: f32 = 562.5;
pub const PAGE_BYTES: u32 = 16_384;
/// Tiles are 128 x 128 ASTC 4x4, eight to a layer of the pool texture.
pub const TILE_BYTES: u32 = 16_384;
pub const TILES_PER_LAYER: u32 = 8;
/// Marks an unused texture, tile or extra-data reference.
pub const NONE: u32 = u32::MAX;
/// The first placed clusters are kept for hidden first draws: one for each of the eight
/// functions in a group.
pub const WARM_CLUSTERS: u32 = 8;

#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct FrameRow {
    pub view_proj: [[f32; 4]; 4],
    pub planes: [[f32; 4]; 5],
    pub cam_pos: [f32; 4],
    pub cam_cell: [i32; 4],
    pub screen: [f32; 4],
    pub blend: [f32; 4],
    pub right: [f32; 4],
    pub up: [f32; 4],
    pub forward: [f32; 4],
    pub world: [f32; 4],
}

/// Light and air of one space. The spare `w`s are given in architecture.md section 5.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct ZoneRow {
    /// `w`: metres where fog starts.
    pub sun_dir: [f32; 4],
    /// `w`: exposure.
    pub sun_col: [f32; 4],
    /// `w`: density of the low fog at y 0. 0 means none.
    pub sky_zenith: [f32; 4],
    /// `w`: metres up in which low fog thins to 37%.
    pub sky_horizon: [f32; 4],
    /// `w`: strength of the glow round things brighter than white. 0 means none.
    pub sky_ground: [f32; 4],
    pub amb_up: [f32; 4],
    pub amb_down: [f32; 4],
    /// `w`: density.
    pub fog: [f32; 4],
}

#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct MaterialRow {
    pub params: [[f32; 4]; 8],
    pub textures: [u32; 16],
}

#[repr(C)]
#[derive(Clone, Copy, Debug, PartialEq, Pod, Zeroable)]
pub struct InstanceRow {
    /// 3 x 4, row major.
    pub transform: [f32; 12],
    pub tint: [f32; 4],
    pub cell: [i32; 2],
    pub space: u32,
    pub seed: f32,
}

#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct PlacedRow {
    /// Where the cluster's record starts in the page pool, in words.
    pub cluster: u32,
    pub instance: u32,
    pub material: u32,
    pub bits: u32,
}

impl PlacedRow {
    /// The word where cluster `index` of the page in `slot` starts. `cluster_offset` comes
    /// from the page's header.
    pub fn cluster_word(slot: u32, cluster_offset: u32, index: u32) -> u32 {
        slot * (PAGE_BYTES / 4) + cluster_offset / 4 + index * 16
    }

    /// Add this to `bits` for a material with `screen: "mirror"`.
    pub const MIRROR: u32 = 1 << 15;
    /// Add this for a material with `fog: false`.
    pub const NO_FOG: u32 = 1 << 14;

    pub fn bits(function: u32, moves: bool, list: u32, cutoff: u8) -> u32 {
        debug_assert!(function < 8 && list < 1024);
        function | (moves as u32) << 3 | list << 4 | (cutoff as u32) << 16
    }
}

/// `drawIndexedIndirect` arguments.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq, Pod, Zeroable)]
pub struct DrawArgs {
    pub count: u32,
    pub instances: u32,
    pub first: u32,
    pub base: i32,
    pub first_instance: u32,
}

/// How many of everything. Taken once at the start, never grown.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct PoolSizes {
    pub pages: u32,
    pub tiles: u32,
    pub placed: u32,
    pub instances: u32,
    pub spaces: u32,
    pub materials: u32,
    pub live: u32,
    pub tex_table: u32,
    pub indices: u32,
    pub draw_lists: u32,
}

impl PoolSizes {
    /// The numbers in architecture.md section 7.
    pub const LAPTOP: PoolSizes = PoolSizes {
        pages: 49_152,
        tiles: 16_384,
        placed: 65_536,
        instances: 65_536,
        spaces: 1_024,
        materials: 8_192,
        live: 1_024,
        tex_table: 65_536,
        indices: 12 * 1024 * 1024,
        draw_lists: 256,
    };
    /// Same shape, small enough for a quick check or a phone.
    pub const SMALL: PoolSizes = PoolSizes {
        pages: 4_096,
        tiles: 1_024,
        ..Self::LAPTOP
    };

    pub fn bytes(&self) -> u64 {
        let n = |count: u32, size: usize| count as u64 * size as u64;
        n(self.pages, PAGE_BYTES as usize)
            + n(self.tiles, TILE_BYTES as usize)
            + n(self.pages, 4)
            + n(self.placed, size_of::<PlacedRow>())
            + n(self.instances, size_of::<InstanceRow>())
            + n(self.spaces, size_of::<ZoneRow>())
            + n(self.materials, size_of::<MaterialRow>())
            + n(self.live + self.tex_table + self.indices, 4)
            + 2 * n(self.draw_lists, size_of::<DrawArgs>())
    }
}

/// Where the camera is and how it looks.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct View {
    pub cell: [i32; 2],
    /// Metres inside the cell.
    pub pos: Vec3,
    pub rotation: Quat,
    /// Top to bottom, in radians.
    pub fov_y: f32,
    pub near: f32,
    /// The space the camera is in, which owns the sky.
    pub space: u32,
    /// Parameters and textures of that space's own sky shader, if it has one.
    pub sky_material: u32,
    /// Seconds.
    pub time: f32,
    /// The real shaders are fully in at `.0` metres and gone at `.1`.
    pub blend: (f32, f32),
    /// For test tools: marks sky that shows through where there should be land. Holds the
    /// first and last cell of the land.
    pub holes: Option<([i32; 2], [i32; 2])>,
}

impl View {
    /// Fills the shader's record. The world is drawn relative to the camera, so nothing
    /// loses precision far from the centre. Depth is reversed: 1 is near, 0 is infinity.
    pub fn row(&self, width: u32, height: u32) -> FrameRow {
        let aspect = width as f32 / height as f32;
        let f = 1.0 / (self.fov_y * 0.5).tan();
        let proj = Mat4::from_cols(
            Vec4::new(f / aspect, 0.0, 0.0, 0.0),
            Vec4::new(0.0, f, 0.0, 0.0),
            Vec4::new(0.0, 0.0, 0.0, -1.0),
            Vec4::new(0.0, 0.0, self.near, 0.0),
        );
        let view_proj = proj * Mat4::from_quat(self.rotation.conjugate());
        let r = view_proj.transpose();
        let (x, y, w) = (r.x_axis, r.y_axis, r.w_axis);
        // The front plane sits at the eye, which is a little safe.
        let planes = [w + x, w - x, w + y, w - y, w].map(|p| (p / p.truncate().length()).into());
        let axis = |v: Vec3, scale: f32| (self.rotation * v * scale).extend(0.0).into();
        let (first, last) = self.holes.unwrap_or_default();
        let edge = |cell: i32, i: usize, side: f32| {
            ((cell - self.cell[i]) as f32 + side) * CELL_METRES - [self.pos.x, self.pos.z][i]
        };
        let world = [
            edge(first[0], 0, -0.5),
            edge(first[1], 1, -0.5),
            edge(last[0], 0, 0.5),
            edge(last[1], 1, 0.5),
        ];
        FrameRow {
            view_proj: view_proj.to_cols_array_2d(),
            planes,
            cam_pos: self.pos.extend(self.time).into(),
            cam_cell: [
                self.cell[0],
                self.cell[1],
                self.space as i32,
                self.holes.is_some() as i32,
            ],
            screen: [
                width as f32,
                height as f32,
                1.0 / width as f32,
                1.0 / height as f32,
            ],
            blend: [self.blend.0, self.blend.1, self.sky_material as f32, 0.0],
            right: axis(Vec3::X, aspect / f),
            up: axis(Vec3::Y, 1.0 / f),
            forward: axis(Vec3::NEG_Z, 1.0),
            world,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn view() -> View {
        View {
            cell: [3, -2],
            pos: Vec3::new(10.0, 20.0, 30.0),
            rotation: Quat::from_rotation_y(0.7) * Quat::from_rotation_x(-0.3),
            fov_y: 60f32.to_radians(),
            near: 0.1,
            space: 0,
            sky_material: 0,
            time: 0.0,
            blend: (160.0, 240.0),
            holes: None,
        }
    }

    #[test]
    fn depth_is_reversed_and_never_runs_out() {
        let m = Mat4::from_cols_array_2d(&view().row(1600, 900).view_proj);
        let forward = view().rotation * Vec3::NEG_Z;
        let depth = |metres: f32| {
            let c = m * (forward * metres).extend(1.0);
            c.z / c.w
        };
        assert!((depth(0.1) - 1.0).abs() < 1e-4);
        assert!(depth(100.0) > depth(60_000.0) && depth(60_000.0) > 0.0);
    }

    #[test]
    fn planes_agree_with_the_picture() {
        let row = view().row(1600, 900);
        let m = Mat4::from_cols_array_2d(&row.view_proj);
        let mut inside = 0;
        for i in 0..2000 {
            let a = i as f32;
            let p = Vec3::new((a * 1.7).sin(), (a * 2.3).cos(), (a * 0.9).sin()) * 50.0;
            let c = m * p.extend(1.0);
            let seen = c.w > 0.0 && c.x.abs() <= c.w && c.y.abs() <= c.w;
            let kept = row
                .planes
                .iter()
                .all(|q| Vec4::from(*q).dot(p.extend(1.0)) >= 0.0);
            assert_eq!(seen, kept, "{p}");
            inside += seen as u32;
        }
        assert!(inside > 50);
    }

    #[test]
    fn sky_axes_reach_the_corner() {
        let v = view();
        let row = v.row(1600, 900);
        let sum = |a: [f32; 4], b: [f32; 4]| Vec4::from(a) + Vec4::from(b);
        let corner = sum(row.forward, row.right) + Vec4::from(row.up);
        let c = Mat4::from_cols_array_2d(&row.view_proj) * corner.truncate().extend(1.0);
        assert!((c.x / c.w - 1.0).abs() < 1e-4 && (c.y / c.w - 1.0).abs() < 1e-4);
    }

    #[test]
    fn laptop_pools_match_the_plan() {
        let p = PoolSizes::LAPTOP;
        assert_eq!(p.pages as u64 * PAGE_BYTES as u64, 768 << 20);
        assert_eq!(p.tiles as u64 * TILE_BYTES as u64, 256 << 20);
        assert!(p.bytes() <= 1_144 << 20, "{} bytes", p.bytes());
    }
}
