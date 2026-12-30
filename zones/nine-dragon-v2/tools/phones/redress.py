"""redress.py FULL.wspack IN.wspack OUT.wspack LIST.json: what dress.py painted, once more and rightly.
1. A plain front gets the colour of the OUTERMOST wall that stands there in FULL (a ray from outside), never that of a layer behind it, and no more colour than that has.
2. A house's front of 30 m2 and 5 m height on, with no real window before it in IN, gets back the windows that the wall's own shader paints, with their light (its kind + 32: also near by).
3. Plain fronts share few colours, no step to be seen (0.02 in OKLab), and no numbers of their own, so that neighbours are one piece again.
4. What one sees from the south gate keeps its look: only 3 there.
6. The far stand-ins of the houses (home and block with holes, `comes`) step back near by again, as on computers: dress.py's early way out of the shader had left that out, so they hid the real houses.
   On phones the real walls end at 110 m, so the stand-ins come at 66 to 86 m, not at 118 to 138. Where the phones' pack lacks the real wall, the stand-in stays (200); else it goes (220).
7. The wall's own windows are painted from 125 to 145 m on, not from 92 to 112: until 140 m the lit panes are there."""
import json,struct,sys,os,re,ctypes,collections
import numpy as np
HERE=os.path.dirname(os.path.abspath(__file__)); RAY=ctypes.CDLL(os.path.join(HERE,'ray.dylib')); pt=lambda a:a.ctypes.data_as(ctypes.c_void_p)
SMALL,TALL,STEP=30.,5.,.02
def load(p):
    f=open(p,'rb');h=f.read(16);n=struct.unpack('<I',h[8:12])[0]; return f,h,json.loads(f.read(n)),(16+n+15)//16*16
A,B=load(sys.argv[1]),load(sys.argv[2])
def arr(o,r,c,t='<f4'): o[0].seek(o[3]+r['at']);return np.frombuffer(o[0].read(r['n']*c*4),t).reshape(-1,c)
short=lambda s:re.sub(r'^world/|Group\d+/','',s)
def tris(o,mats,most=400):
    """triangles in the world, their colour as it is seen, their first number, which material; flat fronts: walls 0, anything else 1"""
    j=o[2]; T=[];C=[];K=[];M=[]
    for i in j['instances']:
        m=j['meshes'][i['mesh']]; mt=j['materials'][i['material']]['name']
        if mt not in mats or i.get('mover') is not None or i['xf']['n']>most: continue
        p=arr(o,m['pos'],3); ix=arr(o,m['idx'],1,'<u4').reshape(-1,3); c=(arr(o,m['col'],4)[:,:3] if m.get('col') else np.ones((len(p),3),'f4'))[ix].mean(1); k=np.zeros(len(ix),'f4')
        if mt in('home','block'): k=arr(o,m['extra'][0]['data'],m['extra'][0]['size'])[ix[:,0],0]
        if mt=='front': w=next(e for e in m['extra'] if e['name']=='aWhat'); k=(((arr(o,w['data'],w['size'])[ix[:,0],0]+2048.5).astype(int)&7)!=0).astype('f4'); c=c**2
        if mt in('stuff','outer'): c=c*.84
        for x in arr(o,i['xf'],12).reshape(-1,3,4): T.append((p@x[:,:3].T+x[:,3])[ix].astype('f4')); C.append(c); K.append(k); M.append(np.full(len(ix),mats.index(mt)))
    return np.concatenate(T),np.concatenate(C),np.concatenate(K),np.concatenate(M)
def cast(V,o,d,far):
    t=np.zeros(len(o),'f4'); h=np.full(len(o),-1,'i4'); V=np.ascontiguousarray(V.reshape(-1,9)); RAY.ray(ctypes.c_long(len(V)),pt(V),ctypes.c_long(len(o)),pt(np.ascontiguousarray(o,'f4')),pt(np.ascontiguousarray(d,'f4')),pt(np.full(len(o),far,'f4')),pt(t),pt(h),ctypes.c_int(0)); return t,h
j=B[2]; uses=collections.Counter(i['mesh'] for i in j['instances']); own=[]
for q,i in enumerate(j['instances']):
    m=j['meshes'][i['mesh']]; mt=j['materials'][i['material']]['name']
    if mt not in('home','block') or i['xf']['n']!=1 or uses[i['mesh']]!=1 or i.get('mover') is not None or m.get('panels'): continue
    k=arr(B,m['extra'][0]['data'],m['extra'][0]['size'])[:,0]
    if (k>150).any(): own.append(q)
T=[];C=[];W=[];I=[];AC=[]
for q in own:
    i=j['instances'][q]; m=j['meshes'][i['mesh']]; x=arr(B,i['xf'],12).reshape(3,4); ix=arr(B,m['idx'],1,'<u4').reshape(-1,3); k=arr(B,m['extra'][0]['data'],m['extra'][0]['size'])[ix,0].min(1)>150; r=np.flatnonzero(k)
    T.append((arr(B,m['pos'],3)@x[:,:3].T+x[:,3])[ix[r]].astype('f4')); C.append(arr(B,m['col'],4)[ix[r,0],:3]); W.append(np.full(len(r),q)); I.append(r); AC.append(np.ptp(arr(B,m['extra'][1]['data'],m['extra'][1]['size'])[ix[r],0],axis=1))
T,C,W,I,AC=map(np.concatenate,(T,C,W,I,AC)); n=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]).astype(float); a=np.linalg.norm(n,axis=1)+1e-12; n/=a[:,None]; a/=2
key=np.c_[W,np.round(n*20),np.round((T[:,0]*n).sum(1)*5),np.round(C*250)].astype(np.int64); _,F=np.unique(key,axis=0,return_inverse=True); F=F.reshape(-1); N=F.max()+1; area=np.bincount(F,a); top=np.full(N,-1e9); low=np.full(N,1e9); np.maximum.at(top,F,T[:,:,1].max(1)); np.minimum.at(low,F,T[:,:,1].min(1)); first=np.unique(F,return_index=True)[1]
print('painted by dress.py:',len(T),'triangles,',N,'fronts,',int(area.sum()),'m2',flush=True)
rng=np.random.default_rng(12); o=[];w=[]
for r in range(14):
    s=np.flatnonzero(a>(0 if r<3 else 4 if r<7 else 20)); u=rng.random((len(s),2)); u=np.where(u.sum(1,keepdims=True)>1,1-u,u); V=T[s]; o.append(V[:,0]+(V[:,1]-V[:,0])*u[:,:1]+(V[:,2]-V[:,0])*u[:,1:]+n[s]*3); w.append(s)
o=np.concatenate(o); w=np.concatenate(w); asked=np.bincount(F[w],minlength=N)
def real_walls(p):
    j=p[2]; T=[]
    for i in j['instances']:
        mt=j['materials'][i['material']]; m=j['meshes'][i['mesh']]
        if i.get('mover') is not None or i.get('starts') or i['xf']['n']>400 or (i.get('gone') or 1e9)<100 or mt['name'] not in('stuff','outer','home','block','front','awning','bar'): continue
        if mt['name'] in('home','block') and mt['alpha']=='mask' and abs(mt['surface']['params'][4])==1: continue
        v=arr(p,m['pos'],3); ix=arr(p,m['idx'],1,'<u4').reshape(-1,3)
        for x in arr(p,i['xf'],12).reshape(-1,3,4): T.append((v@x[:,:3].T+x[:,3])[ix].astype('f4'))
    return np.concatenate(T)
stand=np.array([j['materials'][j['instances'][q]['material']]['alpha']=='mask' for q in W[first]]); share=[]
for p in (A,B):
    V=real_walls(p); t,h=cast(V,o,-n[w],4.6); share.append(np.bincount(F[w[(h>=0)&(t>1.)]],minlength=N)/np.maximum(asked,1)); del V
back=stand&(share[1]>=share[0]*.85)&(share[1]>=.5)
if len(sys.argv)>5: # HOLES.json: points on stand-ins behind which computers have a wall and the phones nothing. A front with such a point stays from near by on: holes come before everything.
    left=[]; was=int(back.sum())
    for q in np.array(json.load(open(sys.argv[5])),'f4').reshape(-1,3):
        e=np.flatnonzero(back[F]&(np.abs(((q-T[:,0])*n).sum(1))<.15)&((T.min(1)-.15<=q)&(T.max(1)+.15>=q)).all(1)); back[F[e]]=False; left.append(len(e))
    print('kept from near by because of holes:',was-int(back.sum()),'fronts; points without a front that steps back any more',sum(x==0 for x in left))
print('stand-ins:',int(stand.sum()),'fronts',int(area[stand].sum()),'m2; step back near by:',int(back.sum()),int(area[back].sum()),'m2; stay, the real wall is not whole behind them:',int((stand&~back).sum()),int(area[stand&~back].sum()),'m2',flush=True)
AT,AC_,AK,AM=tris(A,['home','block','stuff','outer','front']); print('FULL',len(AT),'triangles',flush=True)
t,h=cast(AT,o,-n[w],4.2); ok=(h>=0)&(t>1.8)&~((AM[h]==4)&(AK[h]>0)); f=F[w[ok]]; h=h[ok]
code=np.round(np.sqrt(np.clip(AC_[h],0,1))*40).astype(np.int64); code=code[:,0]*10000+code[:,1]*100+code[:,2]
def most(f,c,weight=None):
    u,cn=np.unique(np.stack([f,c]),axis=1,return_counts=True); r=np.lexsort((-cn,u[0])); g=np.unique(u[0][r],return_index=True); return g[0],u[1][r][g[1]],cn[r][g[1]]
new=C[first].astype(float).copy(); fs,cs,cn=most(f,code); known=np.bincount(f,minlength=N); g=(known[fs]>=asked[fs]*.25)&(cn>=2); fs,cs=fs[g],cs[g]; new[fs]=(np.stack([cs//10000,cs//100%100,cs%100],1)/40.)**2
hm=AM<2; t,h=cast(AT[hm&(AK<150)],o,-n[w],3.4); ok=(h>=0)&(t>2.6); fk,ks,_=most(F[w[ok]],np.round(AK[hm&(AK<150)][h[ok]]).astype(np.int64)); kind=np.full(N,-1); kind[fk]=ks
del AT,AC_,AK,AM
BT,_,BK,BM=tris(B,['lit','pane','front','home','block','stuff'],10**9); g=(BM<2)|((BM==2)&(BK>0)) # only what one sees: a room behind the wall is no window
t,h=cast(BT,o,-n[w],4.); real=np.bincount(F[w[(h>=0)&g[h]]],minlength=N)/np.maximum(asked,1); del BT
mid=np.stack([np.bincount(F,a*T.mean(1)[:,c])/area for c in range(3)],1); nf=n[first]; home=np.array([j['materials'][j['instances'][q]['material']]['name']=='home' for q in W[first]]); wall=np.abs(nf[:,1])<.4
gate=(np.abs(mid[:,0])<45)&(mid[:,2]>150)&(mid[:,2]<252)&(nf[:,2]>-.5); new[gate|~wall]=C[first][gate|~wall]
back&=~gate; print('of these the south gate keeps its stand-ins; step back in the end:',int(back.sum()),int(area[back].sum()),'m2')
spread=np.zeros(N); np.maximum.at(spread,F,AC); seen=home&wall&~gate&(area>=SMALL)&(top-low>=TALL)&(real<.04)&(spread>0); EY=np.unique(np.floor(np.array(json.load(open(os.environ['EYES']))['eyes'])/4)*4+2,axis=0); far=np.array([np.linalg.norm(EY-v,axis=1).min() for v in mid])
wide=home&wall&~gate&(area>=SMALL)&(top-low>=TALL)&(spread>0); kinds=np.where((kind>=64)&(kind<96),kind,80); seen=seen&~back; more=wide&~seen&(back|(~stand&(far>100))); kinds=kinds+np.where(seen,32,0); seen=seen|more
print('windows only from 125 m on:',int(more.sum()),'fronts; ',end='')
print('fronts with windows of their own already:',int((real>=.04).sum()),'; get the painted ones back:',int(seen.sum()),'fronts',int(area[seen].sum()),'m2; kinds',collections.Counter(kinds[seen].tolist()).most_common(6),'; seen from the south gate, kept:',int(gate.sum()),flush=True)
def lab(c):
    m=np.cbrt(np.clip(c,0,1)@np.array([[.4122214708,.2119034982,.0883024619],[.5363325363,.6806995451,.2817188376],[.0514459929,.1073969566,.6299787005]])); return m@np.array([[.2104542553,1.9779984951,.0259040371],[.793617785,-2.428592205,.7827717662],[-.0040720468,.4505937099,-.808675766]])
L=lab(new); order=np.argsort(-area); pal=np.zeros((0,3)); pc=[]; pick=np.zeros(N,int)
for f in order:
    d=np.linalg.norm(pal-L[f],axis=1) if len(pal) else np.array([9.])
    if d.min()>STEP: pal=np.r_[pal,L[f][None]]; pc.append(new[f]); pick[f]=len(pc)-1
    else: pick[f]=d.argmin()
pc=np.array(pc); new=pc[pick]; print('colours:',len(np.unique(np.round(C[first],3),axis=0)),'>',len(pc),flush=True)
moved=np.linalg.norm(lab(new)-lab(C[first]),axis=1); rows=[dict(at=mid[f].round(1).tolist(),name=short(j['meshes'][j['instances'][W[first[f]]]['mesh']]['name']),m2=round(float(area[f]),1),was=C[first[f]].round(3).tolist(),now=new[f].round(3).tolist(),step=round(float(moved[f]),3),windows=bool(seen[f])) for f in range(N) if moved[f]>STEP or seen[f]]
rows.sort(key=lambda r:sum(r['was'])); json.dump(rows,open(sys.argv[4],'w')); print('change by more than a step to be seen:',int((moved>STEP).sum()),'fronts',int(area[moved>STEP].sum()),'m2',flush=True)
B[0].seek(0,2); size=B[0].tell()-B[3]; end=(size+15)//16*16; more=[]
def put(v):
    global end
    b=np.ascontiguousarray(v).tobytes(); k=end; b+=bytes(-len(b)%16); more.append(b); end+=len(b); return k
corners=[0,0]
for q in own:
    m=j['meshes'][j['instances'][q]['mesh']]; ix=arr(B,m['idx'],1,'<u4').reshape(-1,3); s=W==q; r=I[s]; f=F[s]; v=ix.ravel(); col=arr(B,m['col'],4)[v].copy(); ex=[arr(B,e['data'],e['size'])[v].copy() for e in m['extra']]
    c=np.repeat(r,3)*3+np.tile([0,1,2],len(r)); ff=np.repeat(f,3); col[c,:3]=new[ff]; sw=seen[ff]
    for k,e in enumerate(ex): e[c[~sw]]=0.
    ex[0][c[~sw],0]=np.where(back[ff[~sw]],220.,200.)
    ex[0][c[sw],0]=kinds[ff[sw]]; col[c[sw],3]=0.
    all_=np.concatenate([arr(B,m['pos'],3)[v],arr(B,m['nrm'],3)[v],col]+ex,axis=1).astype('<f4'); u,inv=np.unique(all_,axis=0,return_inverse=True); corners[0]+=m['pos']['n']; corners[1]+=len(u); K=len(u)
    m['pos']={'at':put(u[:,:3]),'n':K}; m['nrm']={'at':put(u[:,3:6]),'n':K}; m['col']={'at':put(u[:,6:10]),'n':K}; m['idx']={'at':put(inv.reshape(-1).astype('<u4')),'n':len(v)}; m.pop('uv',None); at=10; e2=[]
    for e in m['extra']: e2.append({**e,'data':{'at':put(u[:,at:at+e['size']]),'n':K}}); at+=e['size']
    m['extra']=e2
print('corners',corners[0],'>',corners[1])
# 5. A lit shop that is glaring white on a phone (the pane's own colour is white there, the reckoned room isn't drawn) gets the lamplight that most lit panes have.
white=0
for i in j['instances']:
    if j['materials'][i['material']]['name']!='pane': continue
    m=j['meshes'][i['mesh']]; c=arr(B,m['col'],4).copy(); e=next(e for e in m['extra'] if e['name']=='aLit'); g=(c[:,:3].min(1)>.95)&(arr(B,e['data'],e['size'])[:,0]>0)
    if g.any(): c[g,:3]=np.array([1.,.75,.47])*.6; m['col']={'at':put(c),'n':len(c)}; white+=int(g.sum())
print('corners of white lit panes, now lamplight:',white)
for name in('home','block'):
    q=next(q for q in j['shaders'] if q['name']==name); v=q['wgsl']
    def put_in(a,b,k=1):
        global v
        assert v.count(a)==k,(name,v.count(a),a); v=v.replace(a,b)
    i=v.index('if (p.extra.x > 150.0) { return '); e=v.index('; }',i); ends=v[i+len('if (p.extra.x > 150.0) { return '):e]
    put_in(v[i:e+3],'if (p.extra.x > 150.0) { let plain = '+ends+'; if (p.extra.x > 210.0) { return '+name+'_ends(plain, p, m); } return plain; }')
    put_in('smoothstep(118.0, 138.0, p.dist)','smoothstep(66.0, 86.0, p.dist)')
    if name=='home': # a painted front of a stand-in that stays is there from near by on, too
        i=v.index('  return home_ends(home_end(c * '); e=v.index(';\n}',i); old=v[i:e+1]; inner=old[len('  return home_ends('):old.rindex(', p, m);')]
        put_in(old,'  let made = '+inner+';\n  if (painted > 0.0) { return made; }\n  return home_ends(made, p, m);')
    if name=='home': put_in('home_soft(92.0, 112.0, p.dist)','select(home_soft(125.0, 145.0, p.dist), 1.0, m.p[1].x > 0.5)') # a stand-in stands before the lit panes, so it has its windows as soon as it's there
    q.update(wgsl=v,hash=__import__('hashlib').sha256(v.encode()).hexdigest())
text=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode(); start=(16+len(text)+15)//16*16
if sys.argv[3]=='-': sys.exit() # only told, nothing written
open(sys.argv[4]+'.wgsl','w').write('\n'.join(q['wgsl'] for q in j['shaders'] if q['name'] in('home','block')))
with open(sys.argv[3],'xb') as g:
    g.write(B[1][:8]+struct.pack('<I',len(text))+B[1][12:16]+text+bytes(start-16-len(text))); B[0].seek(B[3])
    while d:=B[0].read(1<<24): g.write(d)
    g.write(bytes(-size%16)+b''.join(more))
