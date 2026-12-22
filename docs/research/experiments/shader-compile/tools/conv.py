import json,re,subprocess,os,sys,collections,concurrent.futures as cf
W=os.getcwd(); G=f'{W}/dl/glslang/glslang/16.7.0/bin/glslang'; O=f'{W}/dl/spirv-tools/spirv-tools/1.4.370.0/bin/spirv-opt'; N=f'{W}/naga/bin/naga'
A=json.load(open('out/all.json')); os.makedirs('conv',exist_ok=True)
ENV=dict(os.environ,DYLD_LIBRARY_PATH=f'{W}/dl/spirv-tools/spirv-tools/1.4.370.0/lib')
def run(*a,cwd=None): 
    r=subprocess.run(a,env=ENV,cwd=cwd,capture_output=True,text=True,timeout=120); return r.returncode,(r.stdout+r.stderr)
def fix(s):
    s=re.sub(r'#version 300 es','#version 450',s,count=1); s=re.sub(r'(?m)^\s*#extension.*$','',s)
    s=re.sub(r'(?m)^\s*precision\s+\w+\s+\w+\s*;','',s); s=s.replace('gl_VertexID','gl_VertexIndex').replace('gl_InstanceID','gl_InstanceIndex')
    def mm(m): 
        n=int(m[2]); return ''.join(f'in vec{n} {m[3]}_c{k};\n' for k in range(n))+f'#define {m[3]} mat{n}('+','.join(f'{m[3]}_c{k}' for k in range(n))+')\n'
    s=re.sub(r'(?m)^\s*(attribute|in)\s+(?:highp\s+)?mat([34])\s+(\w+)\s*;',mm,s)
    s=re.sub(r'gl_PointSize\s*=','float ws_ps_unused; ws_ps_unused =',s) if s.count('gl_PointSize')==1 else re.sub(r'gl_PointSize','ws_ps',s).replace('void main()','float ws_ps;\nvoid main()',1) if 'gl_PointSize' in s else s
    return s
def one(iq):
    i,q=iq; d=f'conv/{i}'; os.makedirs(d,exist_ok=True)
    if not q['v'] or not q['f']: return i,'nosrc','',{}
    open(d+'/a.vert','w').write(fix(q['v'])); open(d+'/a.frag','w').write(fix(q['f'])); st={}
    for e in('vert','frag'):
        c,o=run(G,'-E',f'{d}/a.{e}'); st['pp_'+e]=len(re.sub(r'\s+',' ',re.sub(r'(?m)^#.*$','',o)))
    c,o=run(G,'-V','-R','--aml','--amb','-l','a.vert','a.frag',cwd=f'{W}/{d}')
    if not os.path.exists(d+'/frag.spv') or not os.path.exists(d+'/vert.spv'): return i,'glslang',o[-700:],st
    for e in('vert','frag'):
        c,o=run(O,'--eliminate-dead-functions','--inline-entry-points-exhaustive','--eliminate-dead-functions','--scalar-replacement=0','--ssa-rewrite','--eliminate-dead-code-aggressive','--eliminate-dead-branches','--simplify-instructions','--eliminate-dead-code-aggressive','--split-combined-image-sampler','--resolve-binding-conflicts',f'{d}/{e}.spv','-o',f'{d}/{e}2.spv')
        if c: return i,'spirv-opt '+e,o[-400:],st
        c,o=run(N,f'{d}/{e}2.spv',f'{d}/{e}.wgsl')
        if c or not os.path.exists(f'{d}/{e}.wgsl'): return i,'naga '+e,re.sub(r'\x1b\[[0-9;]*m','',o)[-500:],st
        st['wgsl_'+e]=os.path.getsize(f'{d}/{e}.wgsl')
    return i,'ok','',st
sel=range(len(A)) if len(sys.argv)<2 else map(int,sys.argv[1:])
with cf.ThreadPoolExecutor(8) as ex: R=list(ex.map(one,[(i,A[i]) for i in sel]))
C=collections.Counter(r[1] for r in R); print(C)
json.dump(R,open('out/conv.json','w'))
ex=collections.Counter(re.sub(r'\d+','#',(re.findall(r'(ERROR[^\n]*|error[^\n]*)',r[2]) or [r[2][:150]])[0])[:170] for r in R if r[1]!='ok')
for k,n in ex.most_common(25): print(n,k)
