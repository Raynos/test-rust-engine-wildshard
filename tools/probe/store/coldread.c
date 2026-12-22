// Random reads past the file cache (F_NOCACHE): what the disk itself does.
#include <stdio.h>
#include <stdlib.h>
#include <fcntl.h>
#include <unistd.h>
#include <time.h>
#include <sys/stat.h>
static double now(){struct timespec t;clock_gettime(CLOCK_MONOTONIC,&t);return t.tv_sec+t.tv_nsec*1e-9;}
static int cmp(const void*a,const void*b){double x=*(double*)a,y=*(double*)b;return x<y?-1:x>y;}
int main(int c,char**v){int f=open(v[1],O_RDONLY);struct stat s;fstat(f,&s);fcntl(f,F_NOCACHE,1);fcntl(f,F_RDAHEAD,0);
 int sz[]={4096,16384,65536,262144,1048576};char*b;posix_memalign((void**)&b,16384,1<<20);srandom(5);
 for(int k=0;k<5;k++){int n=k<3?800:300;double*t=malloc(n*8),a=now();for(int i=0;i<n;i++){off_t o=((off_t)(random()%(s.st_size/sz[k]-1)))*sz[k];double q=now();if(pread(f,b,sz[k],o)!=sz[k])return 1;t[i]=now()-q;}double e=now()-a;qsort(t,n,8,cmp);
 printf("%7d bytes: %6.0f MB/s  median %.3f ms  p99 %.3f  worst %.3f\n",sz[k],n*(double)sz[k]/e/1e6,t[n/2]*1e3,t[n*99/100]*1e3,t[n-1]*1e3);}}
