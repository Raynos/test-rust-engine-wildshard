import json,subprocess,time,re
d='/private/tmp/claude-501/s/418837297372/scratchpad/rooms-as-code/'
import os
for r in ['pine-hollow','cratefall','signal-dunes','brasscap','sky-reach','driftwood','nalati','mossgate']:
    hs=[];ws=[];mb=0
    for i in range(2):
        t=time.time()
        p=subprocess.run(['/usr/bin/time','-l','node','--import','./node-hooks.mjs',r+'.ts'],cwd=d,capture_output=True,text=True,env={**os.environ,'EMIT':'1','SEED':'1'},timeout=170)
        ws.append(round(time.time()-t,1)); m=re.search(r'(\d+)\s+maximum resident',p.stderr); mb=max(mb,int(m.group(1))//1048576)
        o=json.load(open(d+'out-%s.json'%r)); hs.append(o['hash'])
    print(r,o['runtime'],'wall',ws,'MB',mb,'same twice',hs[0]==hs[1],'exit',p.returncode,o['meshes'],o['uniqueTris'],o['placedTris'],o.get('colliders'),o.get('failed'),o.get('started'),flush=True)
