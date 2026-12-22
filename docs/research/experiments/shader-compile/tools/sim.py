# deadline-first compile queue; 16 slots x 1.1 s = 14.5/s (measured, loaded Mac)
import math,random,heapq
P=562.5;H=250
def d(px,pz,h,i,j):
    dx=max(0,abs(px-i*P)-H);dz=max(0,abs(pz-j*P)-H);return math.sqrt(dx*dx+dz*dz+h*h)
def run(path,R,G,slots=16,svc=1.1,fetch=.25,T=60,dt=.05,keep=1e9):
    ready={};busy=[];q={};late=0;lmax=0;live=0;mx=0;ent=0;x,z,h=path(0)
    n=int(1300/P)+2
    # start warm: everything in range is ready
    first=True;t=0
    while t<T:
        x,z,h=path(t);ci=round(x/P);cj=round(z/P)
        while busy and busy[0][0]<=t:
            _,k=heapq.heappop(busy);ready[k]=ready.get(k,0)+1
        cnt=0;lv=0
        for i in range(ci-n,ci+n+1):
            for j in range(cj-n,cj+n+1):
                D=d(x,z,h,i,j)
                if D<R:
                    cnt+=1;k=(i,j)
                    if first: ready[k]=G;q[k]=[0,t]
                    elif k not in q: q[k]=[G,t+fetch];ent+=1
                    q[k].append(D) if len(q[k])<3 else q[k].__setitem__(2,D)
                    if D<240:
                        lv+=1
                        if ready.get(k,0)<G: late=max(late,0);lt.setdefault(k,t); 
                    if k in lt and ready.get(k,0)>=G and k not in done: done[k]=t-lt[k]
        first=False;mx=max(mx,cnt);live=max(live,lv)
        o=sorted((k for k in q if q[k][0]>0 and q[k][1]<=t),key=lambda k:q[k][2])
        for k in o:
            while q[k][0]>0 and len(busy)<slots: heapq.heappush(busy,(t+svc,k));q[k][0]-=1
        t+=dt
    return mx,live,ent/T*G,len(lt),max(done.values(),default=0)
def ground(a,ox=0,oz=0,v=100): return lambda t:(ox+v*t*math.cos(a),oz+v*t*math.sin(a),2)
def skim(h,a,ox=0): return lambda t:(ox+max(100,.3*h)*t*math.cos(a),max(100,.3*h)*t*math.sin(a),h)
def dive(h0,ox,oz):
    def f(t):
        h=h0;s=0
        if h0>333.33:
            t1=math.log(h0/333.33)/.3
            if t<t1:return(ox,oz,h0*math.exp(-.3*t))
            return(ox,oz,max(2,333.33-100*(t-t1)))
        return(ox,oz,max(2,h0-100*t))
    return f
print('R G | path | max zones ready, live, groups/s, zones late, worst late s')
for R in(590,800,1000,1200):
  for G in(4,8,12):
    for name,ps,T in(('ground',[ground(a,ox) for a in(0,.3,.785) for ox in(0,281)],40),('skim',[skim(h,.4) for h in(300,450)],30),('dive',[dive(3000,281,281),dive(3000,0,0)],14)):
        r=[]
        for p in ps:
            lt={};done={};r.append(run(p,R,G,T=T))
        print(R,G,name,[round(max(c),2) for c in zip(*r)])
