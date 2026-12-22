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
/// Fills up to 1 m behind walls and ground, so that a ray which clips the corner between two steps ends inside.
fn fill(grid: &mut Grid) {
    let mut inside = vec![];
    for (at, i) in grid.list() {
        let c = grid.cells[i];
        for face in 0..6 {
            // Both ways in one octant: a thin board, with nothing inside.
            for o in (0..8).filter(|o| (c.faces[face] & !c.faces[face ^ 1]) >> o & 1 == 1) {
                let (a, back) = (face / 2, if face % 2 == 1 { -1 } else { 1 });
                let mut p = [0, 1, 2].map(|k| at[k] * 2 + (o >> k & 1));
                for _ in 0..2 {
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
    fill(&mut grid);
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
                seen[cell].store(1, Relaxed);
                left *= grid.passes(cell, way, metres);
                left > 0.03
            });
        } }
    }); });
    let kept: Vec<_> = list.iter().filter(|c| seen[c.1].load(Relaxed) != 0).copied().collect();
    println!("{:.1} s  {} can be seen from outside, {:.0} %", clock.elapsed().as_secs_f32(), kept.len(), kept.len() as f32 / list.len() as f32 * 100.0);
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
        // Children of one word side by side, in the order of their octants.
        words.sort_by_key(|w| (w.at.map(|v| v.div_euclid(2)), octant(w.at)));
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
    // Coarse first. Four numbers a word: octants and coverage, first child, colour from above and from the side.
    levels.reverse();
    let (mut bytes, mut before) = (vec![], 0u32);
    for (k, l) in levels.iter().enumerate() {
        let next = before + l.len() as u32;
        for w in l {
            let c = w.cover.map(|c| (c * 31.0).round() as u32);
            // Square roots of a sixteenth of the light, ten bits each.
            let [top, side] = w.color.map(|c| (0..3).map(|k| ((c[k] / 16.0).clamp(0.0, 1.0).sqrt() * 1023.0).round() as u32 * (1 << (k * 10))).sum::<u32>());
            for v in [w.octants as u32 | c[0] << 8 | c[1] << 13 | c[2] << 18, if k == 5 { 0 } else { next + w.first }, top, side] { bytes.extend(v.to_le_bytes()); }
        }
        before = next;
    }
    std::fs::write(format!("{out}/tree.bin"), bytes).unwrap();
    let roots: Vec<_> = levels[0].iter().map(|w| w.at).collect();
    let sizes: Vec<_> = levels.iter().map(|l| l.len()).collect();
    std::fs::write(format!("{out}/tree.json"), format!("{{\"words\":{sizes:?},\"roots\":{roots:?}}}")).unwrap();
    println!("words of 32 to 1 m: {sizes:?}, {} in all", sizes.iter().sum::<usize>());
}
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    match a[0].as_str() { "cells" => cells(&a[1], &a[2]), _ => tree(&a[1]) }
}
