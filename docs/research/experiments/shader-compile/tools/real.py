# pair converted vert+frag into one module set with group remap; keep only pairs a WebGPU pipeline can take
import json,re,os
R=json.load(open('out/conv.json')); A=json.load(open('out/all.json')); out=[];meta=[]
for i,st,o,x in R:
    if st!='ok': continue
    v=open(f'conv/{i}/vert.wgsl').read(); f=open(f'conv/{i}/frag.wgsl').read()
    out.append({'v':v,'f':f,'zone':A[i]['zone'],'names':A[i]['names'],'i':i}); meta.append((len(v),len(f),x.get('pp_vert'),x.get('pp_frag')))
json.dump(out,open('out/real-pairs.json','w')); m=lambda k:sorted(t[k] or 0 for t in meta)
q=lambda a,p:a[min(len(a)-1,int(len(a)*p))]
for k,n in enumerate(['wgsl vert','wgsl frag','pp vert','pp frag']): a=m(k); print(n,'p10',q(a,.1),'med',q(a,.5),'p90',q(a,.9),'max',a[-1])
