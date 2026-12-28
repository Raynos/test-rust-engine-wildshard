# go.py SETS SPOTS SEED PARTS: walks of 20 s beside the clefts. SETS: names of .solid files, with commas. SPOTS: numbers with commas, or all.
# Each set and each part of the starts is a process of its own, four at once. Results: out/SET-SEEDPART.txt; each try's number counts within its part.
import json, os, shutil, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
sets, spots, seed, parts = sys.argv[1].split(','), sys.argv[2], sys.argv[3], int(sys.argv[4])
def starts(s): return [s for s in json.load(open(f'starts-{s}.json' if os.path.exists(f'starts-{s}.json') else 'starts.json'))['starts'] if spots == 'all' or str(s[3]) in spots.split(',')]
os.makedirs('out', exist_ok=True); os.chmod('stroll', 0o755)
for s in sets:
    for end in 'water', 'winds': shutil.copy(f'pine-hollow.{end}', f'{s}.{end}')
def walk(job):
    s, p = job; mine = starts(s)[p::parts]
    env = dict(os.environ, FROM=','.join(f'{x},{y},{z}' for x, y, z, n in mine), SECS='20', SEED=seed)
    with open(f'out/{s}-{seed}{p}.txt', 'w') as out: subprocess.run(['./stroll', f'{s}.solid', str(len(mine))], env=env, stdout=out, stderr=out)
    return job
with ThreadPoolExecutor(int(os.environ.get('AT_ONCE', '4'))) as pool:
    for s, p in pool.map(walk, [(s, p) for p in range(parts) for s in sets]):
        print(s, p, [l.strip()[:90] for l in open(f'out/{s}-{seed}{p}.txt') if 'STUCK ' in l and ' of ' in l], flush=True)
