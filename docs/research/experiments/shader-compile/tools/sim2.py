import io,contextlib,math
src=open('tools/sim.py').read().split("print('R G |")[0]; exec(src)
def test(R,G,slots,svc):
    out=[]
    for name,ps,T in(('ground',[ground(a,ox) for a in(0,.3,.785) for ox in(0,281)],30),('dive',[dive(3000,281,281),dive(3000,0,0)],14)):
        w=0;n=0
        for p in ps:
            lt.clear();done.clear();r=run(p,R,G,slots=slots,svc=svc,T=T);n=max(n,r[3]);w=max(w,r[4])
            if len(done)<len(lt):w=max(w,99)
        out.append(f'{name}:{n} late {w:.1f}s')
    return out
lt={};done={}
for slots,svc in((4,.8),(8,.9),(16,1.1),(16,2.2),(16,4.4)):
    for R in(590,800,1000):
        for G in(4,8,12): print(f'{slots} slots {svc}s = {slots/svc:.1f}/s R{R} G{G}',test(R,G,slots,svc))
