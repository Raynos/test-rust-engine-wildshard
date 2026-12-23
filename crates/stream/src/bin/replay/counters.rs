//! macOS process counters for a single-threaded native replay.
//! Compare like work. These totals include other threads in this process.

use std::io;

#[repr(C)]
#[derive(Default)]
struct Timebase {
    numer: u32,
    denom: u32,
}

// sys/resource.h, struct rusage_info_v4. Keep the entire output buffer.
// Use named fields for the counters we read. The rest are 64-bit quantities.
#[repr(C)]
#[derive(Default)]
struct Usage {
    uuid: [u8; 16],
    user: u64,
    system_through_lifetime_peak: [u64; 28],
    instructions: u64,
    cycles: u64,
    energy_through_runnable: [u64; 4],
}

unsafe extern "C" {
    fn proc_pid_rusage(pid: i32, flavor: i32, info: *mut Usage) -> i32;
    fn mach_timebase_info(info: *mut Timebase) -> i32;
}

pub struct Meter {
    pid: i32,
    base: Timebase,
}

#[derive(Clone, Copy, Default)]
pub struct Sample {
    pub instructions: u64,
    pub user_ns: u64,
    pub cycles: u64,
}

impl Meter {
    pub fn new() -> Self {
        let mut base = Timebase::default();
        // SAFETY: mach_timebase_info writes the two u32 fields above.
        assert_eq!(unsafe { mach_timebase_info(&mut base) }, 0);
        assert!(base.denom != 0 && base.numer != 0);
        Self {
            pid: std::process::id() as i32,
            base,
        }
    }

    fn read(&self) -> Usage {
        const RUSAGE_INFO_V4: i32 = 4;
        let mut info = Usage::default();
        // SAFETY: proc_pid_rusage writes one v4 record to the supplied buffer.
        if unsafe { proc_pid_rusage(self.pid, RUSAGE_INFO_V4, &mut info) } != 0 {
            panic!("proc_pid_rusage failed: {}", io::Error::last_os_error());
        }
        info
    }

    pub fn measure(&self, work: impl FnOnce()) -> Sample {
        let a = self.read();
        work();
        let b = self.read();
        let ticks = b.user - a.user;
        let ns = u128::from(ticks) * u128::from(self.base.numer) / u128::from(self.base.denom);
        Sample {
            instructions: b.instructions - a.instructions,
            user_ns: ns as u64,
            cycles: b.cycles - a.cycles,
        }
    }

    pub fn calibration(&self) {
        let mut sum = Sample::default();
        for _ in 0..256 {
            let s = self.measure(|| ());
            sum.instructions += s.instructions;
            sum.user_ns += s.user_ns;
        }
        println!("EMPTY {} {} 256", sum.instructions, sum.user_ns);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sdk_layout_and_live_counters() {
        assert_eq!(size_of::<Usage>(), 296);
        assert_eq!(std::mem::offset_of!(Usage, instructions), 248);
        let meter = Meter::new();
        let s = meter.measure(|| {
            for i in 0..1_000_000 {
                std::hint::black_box(i);
            }
        });
        assert!(s.instructions >= 1_000_000 && s.user_ns > 0 && s.cycles > 0);
    }
}
