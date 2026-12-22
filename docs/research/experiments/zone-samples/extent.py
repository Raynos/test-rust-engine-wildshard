import json,glob,os,struct,collections,hashlib
def J(z,p):
    f=f'x/{z}/sections/{p}'; return json.load(open(f)) if os.path.exists(f) else {}
def count_poses(o):
    n=0
    if isinstance(o,dict):
        for k,v in o.items():
            if k in('poses','instances') and isinstance(v,list): n+=len(v)
            else: n+=count_poses(v)
    elif isinstance(o,list):
        for v in o: n+=count_poses(v)
    return n
for z in sorted(os.listdir('x')):
    lo,hi=1e9,-1e9
    for t in J(z,'world/tiles.json').get('tiles',[]):
        b=t.get('bounds')
        if b and t['triangles']:
            a=b['min'];c=b['max']
            lo=min(lo,a[1]);hi=max(hi,c[1])
    far=J(z,'world/tiles.json').get('far') or {}
    fb=far.get('bounds'); 
    hl,hh=1e9,-1e9; wn=0; res=collections.Counter()
    for f in glob.glob(f'x/{z}/blobs/**/*.wtt',recursive=True):
        b=open(f,'rb').read(); r=struct.unpack('<H',b[6:8])[0]; h=struct.unpack('<%df'%(r*r),b[32:32+4*r*r]); hl=min(hl,*h);hh=max(hh,*h); wn+=1; res[(r,round(struct.unpack('<f',b[20:24])[0],1))]+=1
    ps=sum(count_poses(json.load(open(f))) for f in glob.glob(f'x/{z}/**/*.json',recursive=True) if os.path.getsize(f)<20e6)
    im=collections.Counter(); 
    for f in glob.glob(f'x/{z}/**/*',recursive=True):
        e=f.rsplit('.',1)[-1]
        if e in('png','jpg','jpeg','webp','ktx2','hdr','avif'): im[e]+=1
    print(z,'| lodtiles y',(round(lo,1),round(hi,1)) if lo<1e8 else None,'| far y',(round(fb['min'][1],1),round(fb['max'][1],1),fb['min'][0],fb['max'][0]) if fb else None,'| heightfield',(round(hl,1),round(hh,1),dict(res)) if wn else None,'| poses',ps,'| images',dict(im),'| maxGeomErr',max([t.get('geometricError',0) for t in J(z,'world/tiles.json').get('tiles',[])] or [0]))
