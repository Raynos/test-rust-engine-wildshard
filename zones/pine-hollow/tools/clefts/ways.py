# go.py NEW: is every way on foot of base.solid still open in NEW.solid? The steps of tools/ways/ways.sh with a finished program (no cargo here).
import os, shutil, subprocess, sys
new, at = sys.argv[1] + '.solid', '0,0'; os.makedirs('out', exist_ok=True); os.makedirs('w', exist_ok=True); os.chmod('passages', 0o755)
env = dict(os.environ, WAYS_THREADS='4'); boxes = dict(env, BOXES='w/mask')
def run(log, *a, env=env):
    with open(f'out/{log}.txt', 'w') as out: c = subprocess.run(a, env=env, stdout=out, stderr=out).returncode
    print(log, 'ends with', c, flush=True); return c
run('same', './passages', 'same', 'base.solid', new, at)
run('diff', './passages', 'diff', 'base.solid', new, 'w/mask', at)
run('flood-old', './passages', 'flood', 'base.solid', 'w/old.bin', at, env=boxes)
run('flood-new', './passages', 'flood', new, 'w/new.bin', at, env=boxes)
run('compare', './passages', 'compare', new, 'w/old.bin', 'w/new.bin', at, env=boxes)
shutil.copy('out/compare.txt', 'w/compare.txt')
run('judge', 'python3', '-I', 'judge.py', './passages', 'base.solid', new, at, 'w')
for f in 'look.txt', 'compare.txt':
    if os.path.exists('w/' + f): shutil.copy('w/' + f, 'out/' + f)
