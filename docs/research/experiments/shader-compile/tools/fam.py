import json,re,subprocess,os,collections,concurrent.futures as cf
W=os.getcwd(); G=f'{W}/dl/glslang/glslang/16.7.0/bin/glslang'; ENV=dict(os.environ,DYLD_LIBRARY_PATH=f'{W}/dl/spirv-tools/spirv-tools/1.4.370.0/lib')
A=json.load(open('out/all.json'))
def pp(i):
    r=[]
    for e in('vert','frag'):
        o=subprocess.run([G,'-E',f'conv/{i}/a.{e}'],capture_output=True,text=True,env=ENV).stdout; o=re.sub(r'(?m)^#.*$','',o); r.append(re.sub(r'\s+',' ',o))
    return r
with cf.ThreadPoolExecutor(6) as ex: P=list(ex.map(pp,range(len(A))))
def main(s): 
    m=re.search(r'void main\s*\(\s*(void)?\s*\)',s); return s[m.start():] if m else s
def feat(q,v,f):
    vn=main(v); F=set(); al=v+f
    if re.search(r'\b(u?[tT]ime|uClock|uT|uWind\w*|uNow|uSway\w*|uGust\w*|uPhase)\b',v) and re.search(r'sin|cos|texture',v): F.add('vertex motion')
    if re.search(r'\b\w*([tT]ime|Clock)\b',f): F.add('pixel animation')
    if re.search(r'uniform (highp |mediump )?sampler2D \w*([sS]cene|[dD]epth[TB]|tDiffuse|[rR]efl|[mM]irror|[oO]paque|Behind|Screen)\w*',f): F.add('screen/reflection read')
    if 'discard' in f: F.add('cutout')
    if q['transparent']: F.add('blended')
    if re.search(r'\bfor\s*\(',f): F.add('loop')
    if re.search(r'(noise|fbm|hash|worley|voronoi)\w*\s*\(',f,re.I): F.add('procedural noise')
    if re.search(r'gl_InstanceID|instanceMatrix|attribute \w+ i[A-Z]|\bin \w+ (i[A-Z]|a(Seed|Inst|Phase))',v): F.add('instanced')
    if re.search(r'texture\w*\s*\(',vn): F.add('vertex texture')
    if re.search(r'(dFdx|dFdy|fwidth)\s*\(',f): F.add('derivatives')
    if len(re.findall(r'uniform (?:highp |mediump |lowp )?\w*sampler\w+',al))>8: F.add('>8 samplers')
    if re.search(r'gl_PointSize',v): F.add('points')
    if re.search(r'gl_FragDepth',f): F.add('writes depth')
    return F
C=collections.defaultdict(collections.Counter); size=collections.defaultdict(list); tot=collections.Counter()
for i,q in enumerate(A):
    v,f=P[i]; c=q['cls']; k='brasscap(all)' if q['zone']=='brasscap' else 'world' if any(c.get(x) for x in('world','mover','grass')) else 'fx+sky' if c.get('fx') else 'actor/backdrop' if c else 'shadow/post/other'
    tot[k]+=1; size[k].append(len(f)); q['k2']=k; q['feat']=sorted(feat(q,v,f)); q['ppf']=len(f); q['ppv']=len(v)
    for x in feat(q,v,f): C[x][k]+=1
print(dict(tot)); 
for k,s in size.items(): s.sort(); print(k,'live FS chars med',s[len(s)//2],'p90',s[int(len(s)*.9)],'max',s[-1])
for x,c in sorted(C.items(),key=lambda z:-sum(z[1].values())): print(f'{x:24}',dict(c),sum(c.values()))
print(collections.Counter((q['zone'],q['k2']) for q in A))
json.dump([{k:q[k] for k in('zone','names','k2','feat','ppf','ppv','tris','calls')} for q in A],open('out/fam.json','w'))
for z in ['sky-reach','nalati','mossgate','driftwood','cratefall','pine-hollow','signal-dunes']:
    L=sorted([q for q in A if q['zone']==z and q['k2'] in('world','fx+sky')],key=lambda q:-q['ppf'])[:9]; print('==',z); [print('  ',q['ppf'],q['ppv'],q['names'][:3],q['feat']) for q in L]
