"""Plot a training run of tools/position-train.py: validation error and training loss per epoch for every fit, and the
test error by phase of the game for every model.

  .venv/bin/python tools/position-plot.py results/2026-12-05/position1-rerun.json      writes the .png beside it
"""
import json, sys
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

f = sys.argv[1]; r = json.load(open(f))
fits = list(dict.fromkeys(h['fit'] for h in r['history']))
fig, ax = plt.subplots(1, 3, figsize=(18, 5.5))
colour = {n: f'C{i % 10}' for i, n in enumerate(fits)}   # one colour per fit in every panel
for name in fits:
    h = [x for x in r['history'] if x['fit'] == name]
    style = '-' if 'first' in name else ('--' if name.startswith('network') else ':')
    for a, key in ((ax[0], 'val_rmse'), (ax[1], 'train_loss')):
        if key == 'val_rmse' and name == 'fast games only': continue   # its own validation set, not comparable
        a.plot([x['epoch'] for x in h], [x[key] for x in h], style, marker='.', label=name, color=colour[name])
ax[0].set(title='Validation error per epoch (VP, games with seed % 10 = 2)', xlabel='epoch', ylabel='RMSE of the final margin')
ax[1].set(title='Training loss per epoch (weighted, scaled targets)', xlabel='epoch', ylabel='loss')
ax[0].legend(fontsize=7); ax[1].legend(fontsize=7)
names = [n for n in r['models'] if n.startswith('network') or n.startswith('search') or n.startswith('fast')]
cols = ['all'] + r.get('phases', ['Canal 1-5', 'Canal 6-10', 'Rail 1-5', 'Rail 6-10'])
w = 0.8 / len(names)
for i, n in enumerate(names):
    m = r['models'][n]; vals = [m['rmse']] + m['phases']
    ax[2].bar([j + i * w for j in range(len(cols))], vals, w, label=n)
ax[2].set_xticks([j + 0.4 - w / 2 for j in range(len(cols))], cols)
ax[2].set(title=f"Test error by phase ({r['test_games']} held-back games)", ylabel='RMSE (VP)')
ax[2].legend(fontsize=7)
fig.tight_layout(); out = f.rsplit('.', 1)[0] + '.png'; fig.savefig(out, dpi=110); print(out)
