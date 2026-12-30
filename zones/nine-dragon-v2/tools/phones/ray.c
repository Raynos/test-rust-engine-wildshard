// nearest hit of short rays among many triangles, by a hashed grid of 1 m cells
#include <math.h>
#include <stdlib.h>
#include <string.h>
#define H (1<<22)
static unsigned h3(int x,int y,int z){return ((unsigned)x*73856093u^(unsigned)y*19349663u^(unsigned)z*83492791u)&(H-1);}
static int fl(float v){return (int)floorf(v);}
void ray(long n,const float*T,long m,const float*O,const float*D,const float*F,float*t,int*id,int cull){
  unsigned*s=calloc(H+1,4); 
  #define EACH(body) for(long i=0;i<n;i++){const float*a=T+i*9;int lo[3],hi[3];for(int k=0;k<3;k++){float p=fminf(a[k],fminf(a[k+3],a[k+6])),q=fmaxf(a[k],fmaxf(a[k+3],a[k+6]));lo[k]=fl(p-1e-3f);hi[k]=fl(q+1e-3f);} for(int x=lo[0];x<=hi[0];x++)for(int y=lo[1];y<=hi[1];y++)for(int z=lo[2];z<=hi[2];z++){unsigned c=h3(x,y,z);body}}
  EACH(s[c+1]++;) for(long c=0;c<H;c++)s[c+1]+=s[c]; unsigned tot=s[H]; int*L=malloc(4L*tot+4); unsigned*w=malloc(4L*H); memcpy(w,s,4L*H); EACH(L[w[c]++]=i;) free(w);
  for(long r=0;r<m;r++){const float*o=O+r*3,*d=D+r*3;float best=F[r];int bi=-1;int c[3],st[3];float tm[3],td[3];
    for(int k=0;k<3;k++){c[k]=fl(o[k]);st[k]=d[k]>0?1:-1;if(fabsf(d[k])<1e-9f){tm[k]=1e30f;td[k]=1e30f;}else{tm[k]=((d[k]>0?c[k]+1:c[k])-o[k])/d[k];td[k]=1/fabsf(d[k]);}}
    float at=0;while(at<=best){unsigned q=h3(c[0],c[1],c[2]);for(unsigned e=s[q];e<s[q+1];e++){const float*a=T+9L*L[e];float e1[3],e2[3],p[3],tv[3],qv[3];for(int k=0;k<3;k++){e1[k]=a[k+3]-a[k];e2[k]=a[k+6]-a[k];tv[k]=o[k]-a[k];}
        p[0]=d[1]*e2[2]-d[2]*e2[1];p[1]=d[2]*e2[0]-d[0]*e2[2];p[2]=d[0]*e2[1]-d[1]*e2[0];float det=e1[0]*p[0]+e1[1]*p[1]+e1[2]*p[2];if(fabsf(det)<1e-12f||(cull&&det<0))continue;float u=(tv[0]*p[0]+tv[1]*p[1]+tv[2]*p[2])/det;if(u<-1e-5f||u>1.00001f)continue;
        qv[0]=tv[1]*e1[2]-tv[2]*e1[1];qv[1]=tv[2]*e1[0]-tv[0]*e1[2];qv[2]=tv[0]*e1[1]-tv[1]*e1[0];float v=(d[0]*qv[0]+d[1]*qv[1]+d[2]*qv[2])/det;if(v<-1e-5f||u+v>1.00001f)continue;float x=(e2[0]*qv[0]+e2[1]*qv[1]+e2[2]*qv[2])/det;if(x>1e-4f&&x<best){best=x;bi=L[e];}}
      int k=tm[0]<tm[1]?(tm[0]<tm[2]?0:2):(tm[1]<tm[2]?1:2);at=tm[k];tm[k]+=td[k];c[k]+=st[k];}
    t[r]=best;id[r]=bi;}
  free(L);free(s);}
