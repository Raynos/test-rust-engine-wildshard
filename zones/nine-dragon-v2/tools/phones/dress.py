# dress.py FULL.wspack LEAN.wspack OUT.wspack: the plain houses that stand in for V2's walls in the phones' city get the colour of the wall that stands there in FULL, one plain colour for each front (what lies in one plane and hangs together).
# Their shaders give such a front its paint times the light that falls there, without the zone's grey wash.
import json,struct,sys,re,collections,hashlib
import numpy as np
def load(p):
    f=open(p,'rb');h=f.read(16);n=struct.unpack('<I',h[8:12])[0]; return f,h,json.loads(f.read(n)),(16+n+15)//16*16
A=load(sys.argv[1]);B=load(sys.argv[2])
def arr(o,r,c,t='<f4'): o[0].seek(o[3]+r['at']);return np.frombuffer(o[0].read(r['n']*c*4),t).reshape(-1,c)
short=lambda s:re.sub(r'^world/|Group\d+/','',s)
SAT=float(__import__('os').environ.get('SAT','1.6')); LOW=np.array([-300.,-262.,-300.]); N=np.array([600,460,600]); grid=[np.zeros(N,'u2'),np.zeros(N,'u2')]
def spots(T,step=.8,most=4000):
    """points on triangles, about one each step m: which triangle, where"""
    a,u,v=T[:,0],T[:,1]-T[:,0],T[:,2]-T[:,0]; L=np.maximum(np.linalg.norm(u,axis=1),np.maximum(np.linalg.norm(v,axis=1),np.linalg.norm(u-v,axis=1))); n=np.clip(np.ceil(L/step).astype(int),1,60)
    for k in np.unique(n):
        q=np.flatnonzero(n==k); s,t=np.meshgrid((np.arange(k)+.33)/k,(np.arange(k)+.33)/k,indexing='ij'); s,t=s.ravel(),t.ravel(); g=s+t<1; s,t=s[g],t[g]
        for c in range(0,len(q),max(1,2000000//len(s))): i=q[c:c+max(1,2000000//len(s))]; yield np.repeat(i,len(s)),(a[i][:,None]+u[i][:,None]*s[None,:,None]+v[i][:,None]*t[None,:,None]).reshape(-1,3)
def code(c): q=np.clip(np.round(np.sqrt(np.clip(c,0,1))*31),0,31).astype(int); return (q[:,0]<<10|q[:,1]<<5|q[:,2])+1
def colour(k): k=np.asarray(k)-1; return (np.stack([k>>10,k>>5&31,k&31],1)/31.)**2
j=A[2]; area=0
for flat in (True,False): # V2's own walls go over its flat fronts
    for i in j['instances']:
        m=j['meshes'][i['mesh']]; s=short(m['name'])
        if not s.startswith('flat front large' if flat else 'once stuff') or i['xf']['n']!=1: continue
        x=arr(A,i['xf'],12).reshape(3,4).astype(float); T=(arr(A,m['pos'],3).astype(float)@x[:,:3].T+x[:,3]); ix=arr(A,m['idx'],1,'<u4').reshape(-1,3); col=arr(A,m['col'],4)[ix[:,0],:3]
        if flat: w=next(e for e in m['extra'] if e['name']=='aWhat'); kind=((arr(A,w['data'],1)[ix[:,0],0]+2048.5).astype(int))&7; g=kind==0; ix=ix[g]; col=col[g]**2
        else: col=col*.84
        T=T[ix]; c=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]); l=np.linalg.norm(c,axis=1)+1e-12; g=(np.abs(c[:,1])/l<.3)&(l>.8); T,col,c=T[g],col[g],c[g]
        if not len(T): continue
        area+=l[g].sum()/2; k=code(col); side=(np.abs(c[:,0])>np.abs(c[:,2])).astype(int)
        for t,p in spots(T):
            q=np.floor(p-LOW).astype(int); ok=((q>=0)&(q<N)).all(1)
            for d in (0,1): e=ok&(side[t]==d); grid[d][q[e,0],q[e,1],q[e,2]]=k[t[e]]
print('walls of FULL:',int(area),'m2,',int((grid[0]>0).sum()+(grid[1]>0).sum()),'cells',flush=True)
l=B[2]; B[0].seek(0,2); size=B[0].tell()-B[3]; end=(size+15)//16*16; more=[]
def put(a):
    global end
    b=np.ascontiguousarray(a).tobytes(); n=end; b+=bytes(-len(b)%16); more.append(b); end+=len(b); return n
uses=collections.Counter(i['mesh'] for i in l['instances']); order={s['name']:s['usesExtra'] for s in l['shaders']}; told=collections.Counter()
for i in l['instances']:
    m=l['meshes'][i['mesh']]; mat=l['materials'][i['material']]['name']
    if mat not in('home','block') or i['xf']['n']!=1 or uses[i['mesh']]!=1 or i.get('mover') is not None or m.get('panels'): continue
    x=arr(B,i['xf'],12).reshape(3,4).astype(float); pos=arr(B,m['pos'],3); P=pos.astype(float)@x[:,:3].T+x[:,3]; ix=arr(B,m['idx'],1,'<u4').reshape(-1,3); T=P[ix]; c=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]); a=np.linalg.norm(c,axis=1)+1e-12; n=c/a[:,None]; wall=(np.abs(n[:,1])<.4)&(a>.02); told[mat+' m2']+=a[wall].sum()/2
    if not wall.any(): continue
    # fronts: triangles of one plane that share corners
    plane=np.c_[np.round(n*20),np.round((T[:,0]*n).sum(1)*10)].astype(np.int64); _,pl=np.unique(plane,axis=0,return_inverse=True); _,w=np.unique(np.round(P*200).astype(np.int64),axis=0,return_inverse=True); w=w.reshape(-1)[ix]; k=(pl.reshape(-1)[:,None].astype(np.int64)<<32)|w; _,k=np.unique(k,return_inverse=True); k=k.reshape(-1,3); lab=np.arange(k.max()+1)
    while True:
        lo=lab[k].min(1); z=lab.copy(); np.minimum.at(z,k.ravel(),np.repeat(lo,3)); z=z[z]
        if (z==lab).all(): break
        lab=z
    _,front=np.unique(lab[k[:,0]],return_inverse=True); front=front.reshape(-1); F=front.max()+1; side=(np.abs(n[:,0])>np.abs(n[:,2])).astype(int); votes=collections.defaultdict(collections.Counter); asked=np.zeros(F); reach=(0,1,-1,2,-2,3); big=np.zeros(F); np.add.at(big,front,np.where(wall,a/2,0)); top=np.full(F,-1e9); low=-top; np.maximum.at(top,front,T[:,:,1].max(1)); np.minimum.at(low,front,T[:,:,1].min(1)); house=(big>30)&(top-low>5)
    wi=np.flatnonzero(wall)
    for t,p in spots(T[wi],1.2):
        t=wi[t]; got=np.zeros(len(p),int)
        for s in reach:
            q=np.floor(p+n[t]*s-LOW).astype(int); ok=((q>=0)&(q<N)).all(1)&(got==0)
            for d in (0,1): e=np.flatnonzero(ok&(side[t]==d)); got[e]=grid[d][q[e,0],q[e,1],q[e,2]]
        np.add.at(asked,front[t],1); h=got>0; u,cn=np.unique(np.stack([front[t][h],got[h]]),axis=1,return_counts=True)
        for a_,b_,c_ in zip(*u.tolist(),cn.tolist()): votes[a_][b_]+=c_
    new=np.zeros(F,int)
    for a_,v in votes.items():
        if sum(v.values())>=asked[a_]*(.25 if mat=='home' else .4) and (mat=='home' or house[a_]): new[a_]=v.most_common(1)[0][0]
    hit=wall&(new[front]>0); told[mat+' dressed m2']+=a[hit].sum()/2
    if not hit.any(): continue
    v=np.r_[ix[~hit].ravel(),ix[hit].ravel()]; g=np.r_[np.zeros((~hit).sum()*3,int),np.repeat(new[front[hit]],3)]; u,inv=np.unique(np.stack([v,g]),axis=1,return_inverse=True); inv=inv.reshape(-1); old,own=u
    # (the triangles stay in their order: what is solid asks for none of it, but nothing should move)
    at=np.empty(len(ix)*3,'<u4'); tri=np.r_[np.repeat(np.flatnonzero(~hit),3)*3+np.tile([0,1,2],(~hit).sum()),np.repeat(np.flatnonzero(hit),3)*3+np.tile([0,1,2],hit.sum())]; at[tri]=inv
    col=arr(B,m['col'],4)[old].copy(); d=own>0; y=colour(own[d]); g_=y@np.array([.3,.55,.15]); col[d,:3]=np.clip(g_[:,None]+(y-g_[:,None])*SAT,.01,1); K=len(old)
    m['pos']={'at':put(pos[old]),'n':K}; m['col']={'at':put(col.astype('<f4')),'n':K}; m['idx']={'at':put(at),'n':len(at)}
    for a_,c_ in (('nrm',3),('uv',2)):
        if m.get(a_): m[a_]={'at':put(arr(B,m[a_],c_)[old]),'n':K}
    first=order[mat][0]; ex=[]
    for e in m['extra']:
        z=arr(B,e['data'],e['size'])[old].copy()
        if e['name']==first: z[d,0]=200.
        ex.append({**e,'data':{'at':put(z.astype('<f4')),'n':K}})
    m['extra']=ex; told[mat+' corners more']+=K-len(pos)
for name in('home','block'):
    s=next(s for s in l['shaders'] if s['name']==name); w=s['wgsl']; head=f'fn surface_{name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {{\n'; assert head in w
    w=w.replace(head,head+f'  if (p.extra.x > 150.0) {{ return {name}_end(p.col.rgb * {name}_falls({name}_air(m, p.pos, p.nrm, 2.4), p.nrm, p.sun * {name}_sun(m, p.pos, p.nrm, p.dist)), p.nrm); }}\n'); s.update(wgsl=w,hash=hashlib.sha256(w.encode()).hexdigest())
print({k:int(v) for k,v in told.items()})
text=json.dumps(l,separators=(',',':'),ensure_ascii=False).encode(); first=(16+len(text)+15)//16*16
with open(sys.argv[3],'wb') as g:
    g.write(B[1][:8]+struct.pack('<I',len(text))+B[1][12:16]+text+bytes(first-16-len(text))); B[0].seek(B[3])
    while d:=B[0].read(1<<24): g.write(d)
    g.write(bytes(-size%16)+b''.join(more))
