"""Start a long queue in its own session, so it keeps running after the terminal or Claude session closes.
Usage: python tools/start-detached.py tools/queue-resume.sh [ENV=VALUE ...]
Keeps the Mac awake (caffeinate -i) while it runs; the lid must stay open or the Mac on power with sleep off.
Writes the process id to results/queue.pid (PIDFILE=name.pid to use another file, for a second queue)."""
import os, subprocess, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
env = dict(os.environ, **dict(a.split('=', 1) for a in sys.argv[2:]))
p = subprocess.Popen(['caffeinate', '-i', 'sh', sys.argv[1]], cwd=root, env=env, start_new_session=True,
                     stdin=subprocess.DEVNULL, stdout=open(os.path.join(root, 'results', 'queue-detached.out'), 'a'),
                     stderr=subprocess.STDOUT)
open(os.path.join(root, 'results', env.get('PIDFILE', 'queue.pid')), 'w').write(str(p.pid))
print('started', p.pid)
