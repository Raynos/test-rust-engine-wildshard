#include <libproc.h>
#include <sys/resource.h>
#include <stdio.h>
#include <string.h>
int main(){int p[8192];int n=proc_listallpids(p,sizeof p);char nm[256];for(int i=0;i<n;i++){nm[0]=0;proc_name(p[i],nm,256);if(!strstr(nm,"MTLCompiler"))continue;struct rusage_info_v6 r;if(proc_pid_rusage(p[i],RUSAGE_INFO_V6,(rusage_info_t*)&r))continue;printf("%d %.3f %.3f %.3f %.3f %.3f\n",p[i],r.ri_instructions/1e9,r.ri_cycles/1e9,r.ri_pinstructions/1e9,r.ri_pcycles/1e9,(r.ri_user_time+r.ri_system_time)*125/3/1e9);}}
