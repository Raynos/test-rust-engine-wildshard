// Drops a file's pages from the system's file cache (msync MS_INVALIDATE), then says how many are left.
#include <stdio.h>
#include <stdlib.h>
#include <fcntl.h>
#include <unistd.h>
#include <sys/mman.h>
#include <sys/stat.h>
int main(int c,char**v){ for(int i=1;i<c;i++){int f=open(v[i],O_RDONLY);struct stat s;if(f<0||fstat(f,&s)||!s.st_size)continue;
 fcntl(f,F_FULLFSYNC);
 void*p=mmap(0,s.st_size,PROT_READ,MAP_SHARED,f,0);if(p==MAP_FAILED)continue;
 int r=msync(p,s.st_size,MS_INVALIDATE);
 long pg=getpagesize(),n=(s.st_size+pg-1)/pg,in=0;char*m=malloc(n);mincore(p,s.st_size,m);for(long k=0;k<n;k++)in+=m[k]&1;
 printf("%s %lld bytes, msync %d, resident %ld of %ld\n",v[i],(long long)s.st_size,r,in,n);munmap(p,s.st_size);close(f);} }
