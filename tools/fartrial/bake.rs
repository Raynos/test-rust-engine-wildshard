// A trial, not part of the engine. Turns a placed pack into a sparse tree of coverage for drawing it from afar.
//   bake cells <manifest> <out>   triangles -> 1 m cells, and places to ask the shaders about
//   bake tree <out>               cells and the shaders' answers -> the tree
// A word of width s says which of its eight octants (s/2) hold something, what colour it is, and how much of the
// view along each axis it covers. Words are 1, 2, 4, 8, 16 and 32 m wide.
use std::fs::File;
use std::io::{BufWriter, Read, Seek, SeekFrom, Write};
use std::sync::atomic::{AtomicU8, AtomicUsize, Ordering::Relaxed};

type V = [f32; 3];
fn dot(a: V, b: V) -> f32 { a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
fn unit(a: V) -> V { let l = dot(a, a).sqrt().max(1e-12); a.map(|v| v / l) }
fn cross(a: V, b: V) -> V { [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] }
fn sub(a: V, b: V) -> V { [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
/// Coverage of a 1 m cell is counted on 8 x 8 points a side.
const FINE: f32 = 8.0;
/// Places to ask about: half of them where the cell is seen from above, half from the side.
const KEEP: usize = 4;
const BRICK: usize = 8;

#[derive(Clone, Copy)]
struct Hit { group: u32, copy: u32, tri: u32, b: f32, c: f32 }
const NO: Hit = Hit { group: u32::MAX, copy: 0, tri: 0, b: 0.0, c: 0.0 };
#[derive(Clone, Copy)]
struct Cell { cover: [u64; 3], octants: u8, inner: u8, faces: [u8; 6], hits: [u32; 2], kept: [Hit; KEEP] }
const EMPTY: Cell = Cell { cover: [0; 3], octants: 0, inner: 0, faces: [0; 6], hits: [0; 2], kept: [NO; KEEP] };

struct Grid { lo: [i32; 3], n: [usize; 3], bricks: Vec<u32>, cells: Vec<Cell> }
impl Grid {
    fn new(lo: V, hi: V) -> Self {
        // Whole 32 m words.
        let lo = lo.map(|v| (v / 32.0).floor() as i32 * 32);
        let n = [0, 1, 2].map(|a| (((hi[a] - lo[a] as f32) / 32.0).ceil() as usize).max(1) * 32 / BRICK);
        Self { lo, n, bricks: vec![u32::MAX; n[0] * n[1] * n[2]], cells: vec![] }
    }
    fn place(&self, c: [i32; 3]) -> Option<(usize, usize)> {
        let c = [0, 1, 2].map(|a| c[a] - self.lo[a]);
        if (0..3).any(|a| c[a] < 0 || c[a] as usize >= self.n[a] * BRICK) { return None; }
        let c = c.map(|v| v as usize);
        let (b, i) = (c.map(|v| v / BRICK), c.map(|v| v % BRICK));
        Some(((b[1] * self.n[2] + b[2]) * self.n[0] + b[0], (i[1] * BRICK + i[2]) * BRICK + i[0]))
    }
    fn at(&mut self, c: [i32; 3]) -> Option<&mut Cell> {
        let (b, i) = self.place(c)?;
        if self.bricks[b] == u32::MAX {
            self.bricks[b] = self.cells.len() as u32;
            self.cells.resize(self.cells.len() + BRICK * BRICK * BRICK, EMPTY);
        }
        Some(&mut self.cells[self.bricks[b] as usize + i])
    }
    fn list(&self) -> Vec<([i32; 3], usize)> {
        let mut out = vec![];
        for (b, &first) in self.bricks.iter().enumerate().filter(|b| *b.1 != u32::MAX) {
            let c = [b % self.n[0], b / self.n[0] / self.n[2], b / self.n[0] % self.n[2]];
            for i in 0..BRICK * BRICK * BRICK {
                if self.cells[first as usize + i].octants != 0 {
                    let q = [i % BRICK, i / BRICK / BRICK, i / BRICK % BRICK];
                    out.push(([0, 1, 2].map(|a| self.lo[a] + (c[a] * BRICK + q[a]) as i32), first as usize + i));
                }
            }
        }
        out
    }
    /// Walks the filled 1 m cells along a line, with the metres spent in each. Stops when `each` says so.
    fn walk(&self, from: V, way: V, far: f32, mut each: impl FnMut(usize, f32) -> bool) {
        let way = way.map(|v| if v.abs() < 1e-6 { 1e-6 } else { v });
        let (mut t, mut end) = (0f32, far);
        for a in 0..3 {
            let lo = (self.lo[a] as f32 - from[a]) / way[a];
            let hi = ((self.lo[a] + (self.n[a] * BRICK) as i32) as f32 - from[a]) / way[a];
            t = t.max(lo.min(hi));
            end = end.min(lo.max(hi));
        }
        t += 1e-3;
        while t < end {
            let c = [0, 1, 2].map(|a| (from[a] + way[a] * t).floor() as i32);
            let Some((b, i)) = self.place(c) else { return };
            let empty = self.bricks[b] == u32::MAX;
            // Whole empty bricks in one step.
            let step = if empty { BRICK as i32 } else { 1 };
            let mut out = f32::INFINITY;
            for a in 0..3 {
                let low = self.lo[a] + (c[a] - self.lo[a]).div_euclid(step) * step;
                let side = if way[a] > 0.0 { low + step } else { low } as f32;
                out = out.min((side - from[a]) / way[a]);
            }
            let next = out.max(t) + 1e-3;
            if !empty {
                let cell = self.bricks[b] as usize + i;
                if self.cells[cell].octants != 0 && !each(cell, next - t) { return; }
            }
            t = next;
        }
    }
    /// How much light passes a cell along a way, for so many metres.
    fn passes(&self, cell: usize, way: V, metres: f32) -> f32 {
        let deep: f32 = (0..3).map(|a| way[a].abs() * thick(self.cells[cell].cover[a].count_ones() as f32 / 64.0)).sum();
        (-deep * metres).exp()
    }
}
fn thick(cover: f32) -> f32 { -(1.0 - cover.min(0.985)).ln() }

struct Group { pos: Vec<V>, nrm: Vec<V>, uv: Vec<[f32; 2]>, col: Vec<[f32; 4]>, extra: Vec<[f32; 4]>, idx: Vec<u32>, xf: Vec<[f32; 12]>, tint: Vec<[f32; 4]>, space: u32, material: u32, double: bool }
struct Pack { file: File, base: u64 }
impl Pack {
    fn floats<const N: usize>(&mut self, at: i64, n: usize) -> Vec<[f32; N]> {
        if at < 0 { return vec![]; }
        let mut bytes = vec![0u8; n * N * 4];
        self.file.seek(SeekFrom::Start(self.base + at as u64)).unwrap();
        self.file.read_exact(&mut bytes).unwrap();
        bytes.chunks_exact(N * 4).map(|c| std::array::from_fn(|i| f32::from_le_bytes(c[i * 4..i * 4 + 4].try_into().unwrap()))).collect()
    }
}
fn place(m: &[f32; 12], p: V) -> V { [0, 1, 2].map(|a| m[a * 4] * p[0] + m[a * 4 + 1] * p[1] + m[a * 4 + 2] * p[2] + m[a * 4 + 3]) }
fn mix<const N: usize>(list: &[[f32; N]], t: [usize; 3], w: V, or: [f32; N]) -> [f32; N] {
    if list.is_empty() { or } else { std::array::from_fn(|i| (0..3).map(|k| list[t[k]][i] * w[k]).sum()) }
}

/// Seen along each axis at 8 points a metre: exact for large faces, right on average for tiny ones.
fn stamp(grid: &mut Grid, p: [V; 3], one_sided: bool, dice: &mut u32, hit: impl Fn(f32, f32) -> Hit, ask: usize) {
    // A one-sided face at least 30 cm across every way is a wall or ground, with something behind it.
    let e = [sub(p[1], p[0]), sub(p[2], p[1]), sub(p[0], p[2])];
    let n = cross(e[0], e[1]);
    let solid = one_sided && dot(n, n).sqrt() > 0.3 * e.iter().map(|e| dot(*e, *e)).fold(0.0, f32::max).sqrt();
    let most = (0..3).max_by(|a, b| n[*a].abs().total_cmp(&n[*b].abs())).unwrap();
    for axis in 0..3 {
        let (u, v) = ((axis + 1) % 3, (axis + 2) % 3);
        let q = p.map(|p| [p[u] * FINE - 0.5, p[v] * FINE - 0.5]);
        let two = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]);
        if two.abs() < 1e-9 { continue; }
        let range = |k: usize| (q[0][k].min(q[1][k]).min(q[2][k]).ceil() as i32, q[0][k].max(q[1][k]).max(q[2][k]).floor() as i32);
        let ((x0, x1), (y0, y1)) = (range(0), range(1));
        for y in y0..=y1 {
            for x in x0..=x1 {
                let (dx, dy) = (x as f32 - q[0][0], y as f32 - q[0][1]);
                let b = (dx * (q[2][1] - q[0][1]) - dy * (q[2][0] - q[0][0])) / two;
                let c = ((q[1][0] - q[0][0]) * dy - (q[1][1] - q[0][1]) * dx) / two;
                if b < 0.0 || c < 0.0 || b + c > 1.0 { continue; }
                let mut at = [0f32; 3];
                at[axis] = p[0][axis] + (p[1][axis] - p[0][axis]) * b + (p[2][axis] - p[0][axis]) * c;
                at[u] = (x as f32 + 0.5) / FINE;
                at[v] = (y as f32 + 0.5) / FINE;
                let whole = at.map(|v| v.floor());
                let Some(cell) = grid.at(whole.map(|v| v as i32)) else { continue };
                let octant = 1 << (0..3).map(|a| ((at[a] - whole[a] >= 0.5) as u8) << a).sum::<u8>();
                cell.octants |= octant;
                if solid && axis == most { cell.faces[axis * 2 + usize::from(n[axis] > 0.0)] |= octant; }
                cell.cover[axis] |= 1u64 << (x.rem_euclid(8) + 8 * y.rem_euclid(8));
                let way = usize::from(axis != 1);
                cell.hits[way] += 1;
                *dice ^= *dice << 13;
                *dice ^= *dice >> 17;
                *dice ^= *dice << 5;
                let k = if cell.hits[way] as usize <= ask { cell.hits[way] as usize - 1 } else { (*dice % cell.hits[way]) as usize };
                if k < ask { cell.kept[way * KEEP / 2 + k] = hit(b, c); }
            }
        }
    }
}

/// Which octants stand in the same column along an axis: of the 8 x 8 points, a quarter.
fn quarter(o: usize, a: usize) -> u64 { 0x0f0f_0f0f << ((o >> ((a + 1) % 3) & 1) * 4 + (o >> ((a + 2) % 3) & 1) * 32) }
/// Fills `deep` octants of half a metre behind walls and ground, so that a ray which clips the corner between two steps ends inside.
fn fill(grid: &mut Grid, deep: usize) {
    let mut inside = vec![];
    for (at, i) in grid.list() {
        let c = grid.cells[i];
        for face in 0..6 {
            // Both ways in one octant: a thin board, with nothing inside.
            for o in (0..8).filter(|o| (c.faces[face] & !c.faces[face ^ 1]) >> o & 1 == 1) {
                let (a, back) = (face / 2, if face % 2 == 1 { -1 } else { 1 });
                let mut p = [0, 1, 2].map(|k| at[k] * 2 + (o >> k & 1));
                for _ in 0..deep {
                    p[a] += back;
                    let (to, o) = (p.map(|v| v.div_euclid(2)), (0..3).map(|k| p[k].rem_euclid(2) << k).sum::<i32>() as usize);
                    let Some(cell) = grid.at(to) else { break };
                    if cell.octants >> o & 1 == 1 { break; }
                    inside.push((to, o, i));
                }
            }
        }
    }
    for (to, o, from) in inside {
        let kept = grid.cells[from].kept;
        let cell = grid.at(to).unwrap();
        cell.inner |= 1 << o;
        // Nothing of its own to look like: it takes after the face in front.
        if cell.hits == [0; 2] && cell.kept[0].group == u32::MAX { cell.kept = kept; }
    }
    for cell in &mut grid.cells {
        for o in (0..8).filter(|o| cell.inner >> o & 1 == 1) { for a in 0..3 { cell.cover[a] |= quarter(o, a); } }
        cell.octants |= cell.inner;
    }
}

fn cells(manifest: &str, out: &str) {
    let clock = std::time::Instant::now();
    let number = |name: &str, or: usize| std::env::var(name).ok().and_then(|v| v.parse().ok()).unwrap_or(or);
    let ask = number("ASK", KEEP / 2).min(KEEP / 2);
    let text = std::fs::read_to_string(manifest).unwrap();
    let mut lines = text.lines();
    let mut head = lines.next().unwrap().split('\t');
    let (path, base) = (head.next().unwrap(), head.next().unwrap().parse().unwrap());
    let b: Vec<f32> = head.map(|v| v.parse().unwrap()).collect();
    let mut pack = Pack { file: File::open(path).unwrap(), base };
    let suns: Vec<V> = lines.next().unwrap().split('\t').map(|s| { let v: Vec<f32> = s.split(',').map(|v| v.parse().unwrap()).collect(); unit([v[0], v[1], v[2]]) }).collect();
    let mut grid = Grid::new([b[0], b[1], b[2]], [b[3], b[4], b[5]]);
    let mut groups = vec![];
    let (mut dice, mut tris) = (1u32, 0u64);
    for line in lines {
        let v: Vec<i64> = line.split('\t').map(|v| v.parse().unwrap()).collect();
        let [pos_at, n, nrm_at, uv_at, col_at, idx_at, idx_n, xf_at, xf_n, tint_at, space, material, double] = v[..13] else { panic!() };
        let n = n as usize;
        let mut extra = vec![[0f32; 4]; if v.len() > 13 { n } else { 0 }];
        let mut k = 0;
        for e in v[13..].chunks_exact(2) {
            let size = e[1] as usize;
            let some: Vec<[f32; 1]> = pack.floats(e[0], n * size);
            for j in 0..size { if k < 4 { for i in 0..n { extra[i][k] = some[i * size + j][0]; } k += 1; } }
        }
        let g = Group {
            pos: pack.floats(pos_at, n), nrm: pack.floats(nrm_at, n), uv: pack.floats(uv_at, n), col: pack.floats(col_at, n), extra,
            idx: pack.floats::<1>(idx_at, idx_n as usize).iter().map(|v| v[0].to_bits()).collect(),
            xf: pack.floats(xf_at, xf_n as usize), tint: pack.floats(tint_at, xf_n as usize), space: space as u32, material: material as u32, double: double != 0,
        };
        let group = groups.len() as u32;
        let mut w = vec![[0f32; 3]; g.pos.len()];
        for (copy, m) in g.xf.iter().enumerate() {
            for (w, p) in w.iter_mut().zip(&g.pos) { *w = place(m, *p); }
            for (tri, t) in g.idx.chunks_exact(3).enumerate() {
                tris += 1;
                stamp(&mut grid, [w[t[0] as usize], w[t[1] as usize], w[t[2] as usize]], !g.double, &mut dice, |b, c| Hit { group, copy: copy as u32, tri: tri as u32, b, c }, ask);
            }
        }
        groups.push(g);
    }
    let before = grid.list().len();
    fill(&mut grid, number("FILL", 1));
    let list = grid.list();
    println!("{:.1} s  {tris} triangles, {before} cells of 1 m and {} filled behind them", clock.elapsed().as_secs_f32(), list.len() - before);

    // What can be seen from outside: rays from all over the sky and a little below the horizon.
    let size = grid.n.map(|n| (n * BRICK) as f32);
    let middle: V = [0, 1, 2].map(|a| grid.lo[a] as f32 + size[a] / 2.0);
    let reach = dot(size, size).sqrt() / 2.0;
    let (many, gap) = (number("WAYS", 160), number("GAP_CM", 90) as f32 / 100.0);
    let ways: Vec<V> = (0..many).map(|i| { let y = -0.12 + 1.12 * (i as f32 + 0.5) / many as f32; let r = (1.0 - y * y).max(0.0).sqrt(); let a = i as f32 * 2.399_963; [r * a.cos(), y, r * a.sin()] }).collect();
    let seen: Vec<AtomicU8> = (0..grid.cells.len()).map(|_| AtomicU8::new(0)).collect();
    let next = AtomicUsize::new(0);
    std::thread::scope(|s| for _ in 0..6 { s.spawn(|| while let Some(&up) = ways.get(next.fetch_add(1, Relaxed)) {
        let x = unit(cross(if up[1].abs() > 0.9 { [1.0, 0.0, 0.0] } else { [0.0, 1.0, 0.0] }, up));
        let (y, way) = (cross(up, x), up.map(|v| -v));
        let n = (reach / gap) as i32;
        for j in -n..=n { for k in -n..=n {
            let (a, b) = ((j as f32 + (up[0] * 77.7).fract()) * gap, (k as f32 + (up[2] * 33.3).fract()) * gap);
            let from = [0, 1, 2].map(|q| middle[q] + up[q] * reach + x[q] * a + y[q] * b);
            let mut left = 1f32;
            grid.walk(from, way, 4.0 * reach, |cell, metres| {
                // What only fills the inside matters where a good part of a ray gets that far.
                if left > 0.15 || grid.cells[cell].inner != grid.cells[cell].octants { seen[cell].store(1, Relaxed); }
                left *= grid.passes(cell, way, metres);
                left > 0.03
            });
        } }
    }); });
    let kept: Vec<_> = list.iter().filter(|c| seen[c.1].load(Relaxed) != 0).copied().collect();
    let filling = |c: &&([i32; 3], usize)| grid.cells[c.1].inner == grid.cells[c.1].octants;
    println!("{:.1} s  {} can be seen from outside, {:.0} %; {} of them only fill", clock.elapsed().as_secs_f32(), kept.len(), kept.len() as f32 / list.len() as f32 * 100.0, kept.iter().filter(filling).count());
    for s in [2, 4, 8, 16, 32] {
        let count = |l: &[([i32; 3], usize)]| { let mut v: Vec<_> = l.iter().map(|c| c.0.map(|v| v.div_euclid(s))).collect(); v.sort_unstable(); v.dedup(); v.len() };
        println!("words of {s:>2} m: {:>9} in all, {:>9} seen", count(&list), count(&kept));
    }
    let kept = if std::env::var("KEEP_ALL").is_ok() { list } else { kept };

    // The cells, and what to ask the shaders: 32 numbers a place, sorted by material and space.
    let make = |name: &str| BufWriter::new(File::create(format!("{out}/{name}")).unwrap());
    let mut file = make("cells.bin");
    let mut asks: Vec<(u32, u32, u32, Hit)> = vec![];
    for (n, (at, i)) in kept.iter().enumerate() {
        let c = &grid.cells[*i];
        for v in at { file.write_all(&(*v as i16).to_le_bytes()).unwrap(); }
        file.write_all(&[c.octants, 0]).unwrap();
        for a in 0..3 { file.write_all(&(c.cover[a].count_ones() as f32 / 64.0).to_le_bytes()).unwrap(); }
        for (k, h) in c.kept.iter().enumerate().filter(|h| h.1.group != u32::MAX) { let g = &groups[h.group as usize]; asks.push((g.material, g.space, n as u32 * 2 + u32::from(k >= KEEP / 2), *h)); }
    }
    asks.sort_by_key(|a| (a.0, a.1, a.2));
    let (mut file, mut owner) = (make("asks.bin"), make("owner.bin"));
    let index: String = asks.chunk_by(|a, b| (a.0, a.1) == (b.0, b.1)).map(|s| format!("{}\t{}\t{}\n", s[0].0, s[0].1, s.len())).collect();
    std::fs::write(format!("{out}/asks.txt"), index).unwrap();
    for (k, (_, _, n, h)) in asks.iter().enumerate() {
        let g = &groups[h.group as usize];
        let m = &g.xf[h.copy as usize];
        let t: [usize; 3] = std::array::from_fn(|k| g.idx[h.tri as usize * 3 + k] as usize);
        let w = [1.0 - h.b - h.c, h.b, h.c];
        let pos = place(m, mix(&g.pos, t, w, [0.0; 3]));
        let (r0, r1, r2) = ([m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]);
        let local = mix(&g.nrm, t, w, [0.0, 1.0, 0.0]);
        let mut nrm = unit([dot(cross(r1, r2), local), dot(cross(r2, r0), local), dot(cross(r0, r1), local)]);
        // Two-sided things show either side equally often.
        let back = g.double && k % 2 == 1;
        if back { nrm = nrm.map(|v| -v); }
        let (uv, mut col, extra) = (mix(&g.uv, t, w, [0.0; 2]), mix(&g.col, t, w, [1.0; 4]), mix(&g.extra, t, w, [0.0; 4]));
        if let Some(t) = g.tint.get(h.copy as usize) { for i in 0..4 { col[i] *= t[i]; } }
        // How far uv moves in half a metre, for picking a mip.
        let p = t.map(|i| place(m, g.pos[i]));
        let area = { let c = cross(sub(p[1], p[0]), sub(p[2], p[0])); dot(c, c).sqrt() };
        let per = if g.uv.is_empty() || area < 1e-9 { 0.0 } else { let q = t.map(|i| g.uv[i]); (((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0])).abs() / area).sqrt() * 0.5 };
        let sun = suns[g.space as usize];
        let mut light = 1f32;
        let from = [0, 1, 2].map(|a| pos[a] + nrm[a] * 0.9 + sun[a] * 1.2);
        grid.walk(from, sun, 400.0, |c, metres| { light *= grid.passes(c, sun, metres); light > 0.02 });
        // The inside of a wall and the heart of a crown share a cell with what is seen; they count for what gets out.
        let mut open = 0f32;
        for out in [nrm, unit([nrm[0], nrm[1] + 0.7, nrm[2]]), unit([nrm[0] + 1e-3, 0.15, nrm[2]])] {
            let from = [0, 1, 2].map(|a| pos[a] + nrm[a] * 0.9 + out[a] * 0.9);
            let mut left = 1f32;
            grid.walk(from, out, 40.0, |c, metres| { left *= grid.passes(c, out, metres); left > 0.02 });
            open = open.max(left);
        }
        let all = [
            pos[0], pos[1], pos[2], (n % 2) as f32, nrm[0], nrm[1], nrm[2], light, uv[0], uv[1], m[11], back as u8 as f32, col[0], col[1], col[2], col[3],
            extra[0], extra[1], extra[2], extra[3], per, 0.0, 0.0, per, 0.5, 0.0, 0.0, m[3], 0.0, 0.0, 0.5, m[7],
        ];
        for v in all { file.write_all(&v.to_le_bytes()).unwrap(); }
        owner.write_all(&n.to_le_bytes()).unwrap();
        owner.write_all(&open.max(0.03).to_le_bytes()).unwrap();
    }
    println!("{:.1} s  {} places to ask about", clock.elapsed().as_secs_f32(), asks.len());
}

struct Word { at: [i32; 3], octants: u8, cover: V, color: [V; 2], weight: [f32; 2], first: u32 }
fn octant(at: [i32; 3]) -> i32 { (0..3).map(|a| at[a].rem_euclid(2) << a).sum() }
/// Neighbours in space are neighbours in the list, at every level alike, and children stand in the order of their octants.
fn along(at: [i32; 3], level: u32) -> u64 { let p = at.map(|v| (v + (4096 >> level)) as u64); (0..14).map(|b| (0..3).map(|a| (p[a] >> b & 1) << (b * 3 + a)).sum::<u64>()).sum() }
fn tree(out: &str) {
    let read = |n: &str| std::fs::read(format!("{out}/{n}")).unwrap();
    let (cells, owner, looks) = (read("cells.bin"), read("owner.bin"), read("looks.bin"));
    assert_eq!(owner.len() * 2, looks.len(), "one answer for each question");
    let f = |b: &[u8], i: usize| f32::from_le_bytes(b[i * 4..i * 4 + 4].try_into().unwrap());
    let mut sums = vec![[0f32; 4]; cells.len() / 10];
    for (i, o) in owner.chunks_exact(8).enumerate() {
        let s = &mut sums[u32::from_le_bytes(o[..4].try_into().unwrap()) as usize];
        for k in 0..3 { s[k] += f(&looks, i * 4 + k) * f(o, 1); }
        s[3] += f(o, 1);
    }
    let mut words: Vec<Word> = cells.chunks_exact(20).zip(sums.chunks_exact(2)).map(|(c, s)| {
        let at = [0, 1, 2].map(|a| i16::from_le_bytes([c[a * 2], c[a * 2 + 1]]) as i32);
        let cover = [0, 1, 2].map(|a| f(&c[8..], a));
        let weight = [cover[1].max(0.01), (cover[0] + cover[2]).max(0.01)];
        // Never seen from above, or never from the side: the other will do.
        let color = [0, 1].map(|w| { let s = if s[w][3] > 0.0 { s[w] } else { s[1 - w] }; [0, 1, 2].map(|k| s[k] / s[3].max(1e-6)) });
        Word { at, octants: c[6], cover, color, weight, first: 0 }
    }).collect();
    let mut levels = vec![];
    for level in 0..6 {
        words.sort_by_cached_key(|w| along(w.at, level));
        if level == 5 { break; }
        let mut up: Vec<Word> = vec![];
        for (i, w) in words.iter().enumerate() {
            let at = w.at.map(|v| v.div_euclid(2));
            if up.last().is_none_or(|u| u.at != at) { up.push(Word { at, octants: 0, cover: [0.0; 3], color: [[0.0; 3]; 2], weight: [0.0; 2], first: i as u32 }); }
            let u = up.last_mut().unwrap();
            u.octants |= 1 << octant(w.at);
            for s in 0..2 {
                for k in 0..3 { u.color[s][k] += w.color[s][k] * w.weight[s]; }
                u.weight[s] += w.weight[s];
            }
        }
        for u in &mut up {
            for s in 0..2 { u.color[s] = u.color[s].map(|c| c / u.weight[s]); u.weight[s] /= 4.0; }
            // Two deep and four wide along each axis.
            for a in 0..3 {
                let mut through = [1f32; 4];
                for w in &words[u.first as usize..][..u.octants.count_ones() as usize] { through[(w.at[(a + 1) % 3].rem_euclid(2) + 2 * w.at[(a + 2) % 3].rem_euclid(2)) as usize] *= 1.0 - w.cover[a]; }
                u.cover[a] = 1.0 - through.iter().sum::<f32>() / 4.0;
            }
        }
        levels.push(std::mem::replace(&mut words, up));
    }
    levels.push(words);
    // Coarse first.
    levels.reverse();
    let colours = palette(&levels);
    pages(out, &levels, &colours);
}

/// Square roots of a sixteenth of the light, so that dark things get their share.
fn six(w: &Word) -> [f32; 6] { std::array::from_fn(|i| (w.color[i / 3][i % 3] / 16.0).clamp(0.0, 1.0).sqrt()) }
fn apart(a: &[f32; 6], b: &[f32; 6]) -> f32 { (0..6).map(|i| (a[i] - b[i]) * (a[i] - b[i])).sum() }
fn nearest(list: &[[f32; 6]], c: &[f32; 6]) -> usize { (0..list.len()).min_by(|a, b| apart(&list[*a], c).total_cmp(&apart(&list[*b], c))).unwrap() }
/// Which entry a word takes. A colour between two entries goes to either, by its place, so that many together have the
/// right one: soft light must not fall into bands.
fn choose(list: &[[f32; 6]], c: &[f32; 6], at: [i32; 3]) -> usize {
    let a = nearest(list, c);
    let mut best = (apart(&list[a], c), a, 0f32);
    for (b, to) in list.iter().enumerate().filter(|b| b.0 != a) {
        let (mut along, mut len) = (0f32, 0f32);
        for i in 0..6 { let d = to[i] - list[a][i]; along += d * (c[i] - list[a][i]); len += d * d; }
        // Not between two that are far apart: that would be noise.
        if len > 0.004 { continue; }
        let t = (along / len.max(1e-9)).clamp(0.0, 0.5);
        let off = (0..6).map(|i| { let d = list[a][i] + (to[i] - list[a][i]) * t - c[i]; d * d }).sum::<f32>();
        if off < best.0 { best = (off, b, t); }
    }
    let h = (at[0] as u32).wrapping_mul(73_856_093) ^ (at[1] as u32).wrapping_mul(19_349_663) ^ (at[2] as u32).wrapping_mul(83_492_791);
    let h = (h ^ h >> 15).wrapping_mul(0x2c1b_3c6d);
    if (((h ^ h >> 12) & 0xffff) as f32) < best.2 * 65536.0 { best.1 } else { a }
}
/// 256 pairs of colours for the whole zone, by ten rounds of k-means over a sample of its words.
fn palette(levels: &[Vec<Word>]) -> Vec<[f32; 6]> {
    let all: Vec<_> = levels.iter().flatten().collect();
    let sample: Vec<_> = (0..40_000.min(all.len())).map(|i| six(all[(i as u64 * 2_654_435_761 % all.len() as u64) as usize])).collect();
    // Starts far from each other, so that a rare red flag gets an entry.
    let mut list = vec![sample[0]];
    let mut far: Vec<f32> = sample.iter().map(|c| apart(c, &list[0])).collect();
    while list.len() < 256 {
        let next = sample[(0..far.len()).max_by(|a, b| far[*a].total_cmp(&far[*b])).unwrap()];
        for (f, c) in far.iter_mut().zip(&sample) { *f = f.min(apart(c, &next)); }
        list.push(next);
    }
    for _ in 0..10 {
        let mut sums = vec![([0f32; 6], 0f32); 256];
        for c in &sample { let s = &mut sums[nearest(&list, c)]; for i in 0..6 { s.0[i] += c[i]; } s.1 += 1.0; }
        for (l, s) in list.iter_mut().zip(&sums) { if s.1 > 0.0 { *l = s.0.map(|v| v / s.1); } }
    }
    list
}

/// A page is 4,096 numbers. Words lie in runs: 16 numbers that say where the runs of their children start, 0 for not
/// here, then blocks of nine: how many children come before this block, and eight words.
const TABLE: usize = 16;
const EACH: usize = (4096 - TABLE) / 9 * 8;
fn long(words: usize) -> usize { TABLE + words.div_ceil(8) * 9 }
struct Page { level: usize, low: [i32; 3], high: [i32; 3], runs: Vec<usize> }
fn pages(out: &str, levels: &[Vec<Word>], colours: &[[f32; 6]]) {
    let code = |w: &Word| {
        let c = w.cover.map(|c| (c * 31.0).round() as u32);
        w.octants as u32 | c[0] << 8 | c[1] << 13 | c[2] << 18 | (choose(colours, &six(w), w.at) as u32) << 24
    };
    let coded: Vec<Vec<u32>> = levels.iter().map(|l| std::thread::scope(|s| {
        let parts: Vec<_> = l.chunks(l.len().div_ceil(6)).map(|part| s.spawn(move || part.iter().map(code).collect::<Vec<_>>())).collect();
        parts.into_iter().flat_map(|p| p.join().unwrap()).collect()
    })).collect();
    let low = [0, 1, 2].map(|a| levels[0].iter().map(|w| w.at[a]).min().unwrap());
    let size = [0, 1, 2].map(|a| (levels[0].iter().map(|w| w.at[a]).max().unwrap() - low[a] + 1) as usize);
    // The root is as many whole pages as it needs: 256 pairs of colours, which word stands in which 32 m, the 32 m words,
    // and the 16 m words too if they still fit.
    let base = 512 + size[0] * size[1] * size[2];
    let both = base + long(levels[0].len()) + long(levels[1].len()) <= 4096;
    let root = (base + long(levels[0].len())).div_ceil(4096);
    let mut data = vec![0u32; root * 4096];
    for (i, c) in colours.iter().enumerate() { for s in 0..2 { data[i * 2 + s] = (0..3).map(|k| ((c[s * 3 + k] * 1023.0).round() as u32) << (k * 10)).sum(); } }
    for (i, w) in levels[0].iter().enumerate() { let r = [0, 1, 2].map(|a| (w.at[a] - low[a]) as usize); data[512 + (r[1] * size[2] + r[2]) * size[0] + r[0]] = i as u32 + 1; }
    // Level and box in metres, for whoever decides what to load.
    let around = |level: usize, from: usize, to: usize, runs: Vec<usize>| {
        let w = 32 >> level;
        let l = &levels[level][from..to];
        Page { level, low: [0, 1, 2].map(|a| l.iter().map(|q| q.at[a]).min().unwrap() * w), high: [0, 1, 2].map(|a| (l.iter().map(|q| q.at[a]).max().unwrap() + 1) * w), runs }
    };
    let mut about: Vec<Page> = (0..root).map(|i| around(0, 0, levels[0].len(), if i == 0 { vec![base] } else { vec![] })).collect();
    // Where a run starts, its level and its words.
    let mut todo = std::collections::VecDeque::from([(base, 0usize, 0usize, levels[0].len())]);
    while let Some((run, level, from, to)) = todo.pop_front() {
        let first = levels[level][from].first as usize;
        for i in from..to {
            let (at, n) = (run + TABLE + (i - from) / 8 * 9, (i - from) % 8);
            if n == 0 && level < 5 { data[at] = levels[level][i].first - first as u32; }
            data[at + 1 + n] = coded[level][i];
        }
        if level == 5 { continue; }
        let end = if to < levels[level].len() { levels[level][to].first as usize } else { levels[level + 1].len() };
        assert!((end - first).div_ceil(EACH) <= TABLE, "too many children");
        for (k, start) in (first..end).step_by(EACH).enumerate() {
            let stop = end.min(start + EACH);
            let child = if level == 0 && both { let at = base + long(levels[0].len()); about[0].runs.push(at); at } else {
                about.push(around(level + 1, start, stop, vec![0]));
                data.resize(data.len() + 4096, 0);
                data.len() - 4096
            };
            data[run + k] = child as u32;
            todo.push_back((child, level + 1, start, stop));
        }
    }
    std::fs::write(format!("{out}/pages.bin"), data.iter().flat_map(|v| v.to_le_bytes()).collect::<Vec<_>>()).unwrap();
    let list: Vec<_> = about.iter().map(|p| format!("[{},{:?},{:?},{:?}]", p.level, p.low, p.high, p.runs)).collect();
    std::fs::write(format!("{out}/pages.json"), format!("{{\"size\":{size:?},\"base\":{base},\"root\":{root},\"pages\":[{}]}}", list.join(","))).unwrap();
    let words: Vec<_> = levels.iter().map(|l| l.len()).collect();
    let count: Vec<_> = (0..6).map(|l| about.iter().filter(|p| p.level == l).count()).collect();
    println!("words of 32 to 1 m: {words:?}, {} in all", words.iter().sum::<usize>());
    println!("pages of 16 KiB:    {count:?}, {} in all; {:.0} % full", about.len(), words.iter().sum::<usize>() as f32 / (about.len() * EACH) as f32 * 100.0);
}

fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    match a[0].as_str() { "cells" => cells(&a[1], &a[2]), _ => tree(&a[1]) }
}
