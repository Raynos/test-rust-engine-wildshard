// Slows a whole process down, every thread of it: slow <pid> <times>
// Chrome's own CPU throttling slows only a page's main thread, and the engine runs in a
// worker. So this stops the process for part of every 4 ms. Ends when its input closes,
// and always leaves the process running.
#include <fcntl.h>
#include <mach/mach_time.h>
#include <pthread.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>

static pid_t pid;
static void done(int s) { (void)s; kill(pid, SIGCONT); _exit(0); }

int main(int argc, char **argv) {
  if (argc != 3) return 1;
  pid = atoi(argv[1]);
  double times = atof(argv[2]);
  if (pid <= 1 || times < 1 || kill(pid, 0)) return 1;
  signal(SIGTERM, done); signal(SIGINT, done); signal(SIGHUP, done); signal(SIGPIPE, done);
  fcntl(0, F_SETFL, O_NONBLOCK);
  pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE, 0);
  mach_timebase_info_data_t base;
  mach_timebase_info(&base);
  const uint64_t period = 4000000ull * base.denom / base.numer, run = (uint64_t)(period / times);
  for (uint64_t next = mach_absolute_time();; next += period) {
    char c;
    if (read(0, &c, 1) == 0) done(0);
    kill(pid, SIGCONT);
    mach_wait_until(next + run);
    if (kill(pid, SIGSTOP)) return 0;       // the process has gone
    mach_wait_until(next + period);
    if (mach_absolute_time() > next + 20 * period) next = mach_absolute_time();
  }
}
