// Memory of processes, from the kernel's own ledger: the number Activity Monitor shows.
// Reading it costs the process nothing, unlike `footprint`, which walks its whole memory.
// ru <pid>... prints: pid, bytes now, highest bytes ever.
#include <libproc.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>
int main(int argc, char **argv) {
  for (int i = 1; i < argc; i++) {
    struct rusage_info_v4 r;
    int pid = atoi(argv[i]);
    if (proc_pid_rusage(pid, RUSAGE_INFO_V4, (rusage_info_t *)&r) == 0)
      printf("%d %llu %llu\n", pid, r.ri_phys_footprint, r.ri_lifetime_max_phys_footprint);
  }
}
