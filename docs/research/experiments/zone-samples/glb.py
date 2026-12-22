# per-zone GLB census: python3 -I glb.py  -> glb.json
import json,struct,glob,os,hashlib,collections
def head(p):
    b=open(p,'rb').read()
    if b[:4]!=b'glTF': return None,b
    n=struct.unpack('<I',b[12:16])[0]; return json.loads(b[20:20+n]),b
out={}
for z in sorted(os.listdir('x')):
    tl=json.load(open(f'x/{z}/sections/world/tiles.json')) if os.path.exists(f'x/{z}/sections/world/tiles.json') else {}
    role={}
    for t in tl.get('tiles',[]):
        for f in t['files']: role.setdefault(f,'lod%d'%t['lod'])
    for f in (tl.get('far') or {}).get('files',[]): role.setdefault(f,'far')
    for f in (tl.get('near') or {}).get('content',[]): role.setdefault(f,'near')
    R=collections.defaultdict(lambda: collections.Counter()); ext=collections.Counter(); attr=collections.Counter(); seen=set(); tex=0; skins=0; an=0; inst=0; lo=1e9; hi=-1e9; big=(0,''); mats=set(); placed=0; imgdim=collections.Counter(); meshh=set()
    for p in glob.glob(f'x/{z}/**/*.glb',recursive=True):
        b=open(p,'rb').read(); h=hashlib.sha256(b).hexdigest()
        if h in seen: continue
        seen.add(h); g,_=head(p)
        if g is None: continue
        r=role.get(os.path.basename(p)[:64]) or ('mount' if '/mounts/' in p else 'lib')
        acc=g.get('accessors',[]); mt=[]
        for m in g.get('meshes',[]):
            t=0
            for q in m['primitives']:
                n=acc[q['indices']]['count'] if 'indices' in q else acc[q['attributes']['POSITION']]['count']
                t+= n//3 if q.get('mode',4)==4 else 0
                R[r]['prims']+=1; R[r]['verts']+=acc[q['attributes']['POSITION']]['count']
                for a in q['attributes']: attr[a]+=1
            mt.append(t); R[r]['tris']+=t; R[r]['meshes']+=1
        R[r]['files']+=1; R[r]['bytes']+=len(b); R[r]['materials']+=len(g.get('materials',[])); R[r]['images']+=len(g.get('images',[]))
        for m in g.get('materials',[]): mats.add(m.get('name') or json.dumps(m,sort_keys=True))
        for n in g.get('nodes',[]):
            c=1; e=n.get('extensions',{}).get('EXT_mesh_gpu_instancing')
            if e: c=acc[next(iter(e['attributes'].values()))]['count']; inst+=c
            if 'mesh' in n: R[r]['placed']+=c*mt[n['mesh']]; R[r]['nodes']+=c
        skins+=len(g.get('skins',[])); an+=len(g.get('animations',[]))
        for e in g.get('extensionsUsed',[]): ext[e]+=1
        T=R[r]['tris']
        if sum(mt)>big[0]: big=(sum(mt),os.path.basename(p)[:30]+' '+r)
    out[z]=dict(roles={k:dict(v) for k,v in R.items()},ext=dict(ext),attr=dict(attr),skins=skins,anims=an,inst=inst,mats=len(mats),biggest=big)
    print(z,json.dumps(out[z]))
json.dump(out,open('glb.json','w'))
