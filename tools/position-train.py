"""Train the position model and compare it with the search's own forecasts on held-back games.

  .venv/bin/python tools/position-train.py --out results/2026-12-04/position1

Split by game (seed % 10): 0-1 held back for the test, 2 for choosing when to stop, the rest for training.
Writes <out>.json (results, the network's shape and every epoch of every fit under "history"), <out>.log lines on
stdout, and data/model/<name>.json (weights that value.js can run). Plot with tools/position-plot.py <out>.json.
--search lists the search-game row sets to use (from position-data.mjs), e.g. search,search2. Another setup:
--search full2p-search --fast full2p-fast --variant full-2p --name full2p-position1.
"""
import argparse, json, os, time
import numpy as np, torch, torch.nn as nn
from sklearn.ensemble import HistGradientBoostingRegressor

ap = argparse.ArgumentParser()
ap.add_argument('--out', required=True)
ap.add_argument('--data', default='data/model')
ap.add_argument('--hidden', default='64,32')
ap.add_argument('--seed', type=int, default=1)
ap.add_argument('--name', default='position1', help='name of the exported weights file in --data')
ap.add_argument('--search', default='search', help='comma-separated search-game row sets')
ap.add_argument('--fast', default='fast', help='fast-player row set (standardisation and the first fit)')
ap.add_argument('--variant', default='alt-2p', help='setup the games come from; written into the exported weights')
a = ap.parse_args()
torch.set_num_threads(6)
hidden = [int(h) for h in a.hidden.split(',')]

def load(name):
    info = json.load(open(f'{a.data}/{name}.json')); n = info['rows']
    x = np.fromfile(f'{a.data}/{name}.x.f32', np.float32).reshape(n, -1)
    y = np.fromfile(f'{a.data}/{name}.y.f32', np.float32).reshape(n, -1)
    m = np.fromfile(f'{a.data}/{name}.meta.f64', np.float64).reshape(n, -1)
    assert np.isfinite(x).all() and np.isfinite(y).all()
    return x, y, {k: m[:, i] for i, k in enumerate(info['meta'])}, info

parts = [load(n) for n in a.search.split(',')]
X = np.concatenate([p[0] for p in parts]); Y = np.concatenate([p[1] for p in parts])
M = {k: np.concatenate([p[2][k] for p in parts]) for k in parts[0][2]}; info = parts[0][3]
FX, FY, FM, _ = load(a.fast)
fold = M['seed'].astype(int) % 10
test, val, train = fold < 2, fold == 2, fold > 2
mean, sd = FX.mean(0), FX.std(0); sd[sd < 1e-3] = 1
tmean, tsd = FY.mean(0), FY.std(0) + 1e-6
norm = lambda x: torch.tensor(np.clip((x - mean) / sd, -6, 6))
ynorm = lambda y: torch.tensor((y - tmean) / tsd)
# 2 players: target 0 is the margin. 3-4 players: one gap target per opponent (gain1, gain2, ...), all weighted fully.
n_gain = max(1, sum(t.startswith('gain') and t != 'gain' for t in info['targets']))
W = torch.tensor([1.0] * n_gain + [0.1] * (Y.shape[1] - n_gain))
VX, VY = norm(X[val]), Y[val][:, 0]

def net():
    layers, n = [], X.shape[1]
    for h in hidden: layers += [nn.Linear(n, h), nn.ReLU()]; n = h
    return nn.Sequential(*layers, nn.Linear(n, Y.shape[1]))

def predict(f, x):
    with torch.no_grad(): return f(x)[:, 0].numpy() * tsd[0] + tmean[0]

history = []   # one row per epoch of every fit
def fit(f, x, y, lr, epochs, vx, vy, patience=4, wd=1e-4, bs=512, name=''):
    opt = torch.optim.AdamW(f.parameters(), lr=lr, weight_decay=wd)
    best, state, bad = 1e9, None, 0
    for e in range(epochs):
        for g in opt.param_groups: g['lr'] = lr * (0.5 ** (e // 4))
        perm = torch.randperm(len(x)); tot = 0.0
        for i in range(0, len(x), bs):
            k = perm[i:i + bs]
            loss = (((f(x[k]) - y[k]) ** 2) * W).mean()
            opt.zero_grad(); loss.backward(); opt.step(); tot += float(loss.detach()) * len(k)
        r = float(np.sqrt(np.mean((predict(f, vx) - vy) ** 2)))
        history.append({'fit': name, 'epoch': e + 1, 'lr': opt.param_groups[0]['lr'], 'train_loss': tot / len(x), 'val_rmse': r, 'rows': len(x), 'seconds': round(time.time() - t0, 1)})
        print(f'  {name} epoch {e+1}: lr {opt.param_groups[0]["lr"]:.2e}, train loss {tot/len(x):.4f}, val RMSE {r:.3f}', flush=True)
        if r < best - 1e-3: best, state, bad = r, {k: v.clone() for k, v in f.state_dict().items()}, 0
        else:
            bad += 1
            if bad >= patience: break
    f.load_state_dict(state)
    return best, e + 1

def export(f, name):
    layers = [{'n': l.in_features, 'm': l.out_features, 'w': l.weight.detach().numpy().ravel().round(5).tolist(), 'b': l.bias.detach().numpy().round(5).tolist()} for l in f if isinstance(l, nn.Linear)]
    json.dump({'variant': a.variant, 'inputs': info['inputs'], 'targets': info['targets'], 'mean': mean.tolist(), 'sd': sd.tolist(), 'tMean': tmean.tolist(), 'tSd': tsd.tolist(), 'layers': layers}, open(f'{a.data}/{name}.json', 'w'))

preds = {}   # name -> predicted margin for every search row of the test and val games
tv = test | val
def keep(name, gain): preds[name] = gain + M['gap'][tv]
TX = norm(X[tv])

torch.manual_seed(a.seed); t0 = time.time()
base = net()
fast_val = FM['seed'].astype(int) % 20 == 0
best, e = fit(base, norm(FX[~fast_val]), ynorm(FY[~fast_val]), 2e-3, 24, norm(FX[fast_val]), FY[fast_val][:, 0], name='fast games only')
print(f'fast-player games only: {e} epochs, RMSE on its own held-back games {best:.2f}  ({time.time()-t0:.0f} s)', flush=True)
keep('fast games only', predict(base, TX))
games = np.unique(M['seed'][train]); np.random.default_rng(a.seed).shuffle(games)
for frac in (0.25, 0.5, 1.0):
    rows = np.isin(M['seed'], games[:int(len(games) * frac)]) & train
    x, y = norm(X[rows]), ynorm(Y[rows])
    for pre in (False, True):
        torch.manual_seed(a.seed); f = net()
        if pre: f.load_state_dict(base.state_dict())
        name = f"network, {int(len(games)*frac)} games{', fast games first' if pre else ''}"
        best, e = fit(f, x, y, 3e-4 if pre else 1e-3, 24, VX, VY, name=name)
        print(f'{name}: {e} epochs, val RMSE {best:.2f}  ({time.time()-t0:.0f} s)', flush=True)
        keep(name, predict(f, TX))
        if frac == 1 and pre: export(f, a.name); final = name; final_net = f
    h = HistGradientBoostingRegressor(max_iter=600, learning_rate=0.05, max_leaf_nodes=15, min_samples_leaf=200, l2_regularization=5, early_stopping=False, random_state=a.seed)
    h.fit(X[rows], Y[rows][:, 0])
    # choose the number of trees on the validation games
    errs = [np.mean((p - VY) ** 2) for p in h.staged_predict(X[val])]; k = int(np.argmin(errs))
    for i, p in enumerate(h.staged_predict(X[tv])):
        if i == k: keep(f'trees, {int(len(games)*frac)} games', p); break
    print(f'trees, {int(len(games)*frac)} games: {k+1} trees, val RMSE {errs[k]**.5:.2f}  ({time.time()-t0:.0f} s)', flush=True)

if n_gain > 1:  # 3-4 players: no search forecast to compare with (the search aims at places, not a margin)
    with torch.no_grad(): P = final_net(norm(X[test])).numpy()[:, :n_gain] * tsd[:n_gain] + tmean[:n_gain]
    R = Y[test][:, :n_gain]; tg = len(np.unique(M['seed'][test]))
    rm = lambda d: float(np.sqrt(np.mean(d ** 2)))
    res = {info['targets'][k]: {'rmse': rm(P[:, k] - R[:, k]), 'no_change': rm(R[:, k]), 'corr': float(np.corrcoef(P[:, k], R[:, k])[0, 1])} for k in range(n_gain)}
    print(f"\n{tg} held-back games, {int(test.sum())} positions. Typical error (RMSE, VP) of the change in the final gap to each opponent")
    print("(opponents ordered strongest first, by VP at the time; 'no change' = always predict the gap stays as it is)")
    for k, v in res.items(): print(f"  {k}: {v['rmse']:.2f}  (no change {v['no_change']:.2f}, correlation {v['corr']:.3f})")
    json.dump({'test_games': tg, 'targets': info['targets'], 'exported': a.name, 'final': final, 'hidden': hidden, 'results': res, 'history': history}, open(a.out + '.json', 'w'), indent=1)
    raise SystemExit
# ---- Test: positions where the mover's search left a forecast ----
sub = {k: v[tv] for k, v in M.items()}; real = Y[tv][:, 0] + sub['gap']
has = (sub['mover'] == 1) & np.isfinite(sub['est']); t = has & test[tv]; v = has & val[tv]
preds['search forecast'] = sub['est']
tr = train & (M['mover'] == 1) & np.isfinite(M['est'])
cal = np.full(len(real), np.nan); treal = Y[:, 0] + M['gap']
for r in (0, 1):
    for rd in range(1, 11):
        q = tr & (M['rail'] == r) & (M['round'] == rd); z = (sub['rail'] == r) & (sub['round'] == rd)
        c = np.polyfit(M['est'][q], treal[q], 1); cal[z] = np.polyval(c, sub['est'][z])
preds['search forecast, bias corrected'] = cal
A = np.c_[preds[final][v], cal[v]]; w = np.linalg.lstsq(A, real[v], rcond=None)[0]
preds['network + corrected forecast'] = w[0] * preds[final] + w[1] * cal

seeds = sub['seed'][t]; u, inv = np.unique(seeds, return_inverse=True); rng = np.random.default_rng(0)
boots = [np.bincount(rng.integers(0, len(u), len(u)), minlength=len(u))[inv] for _ in range(400)]
def compare(p, ref):
    d = (p[t] - real[t]) ** 2; e = (ref[t] - real[t]) ** 2
    diffs = [np.sqrt((b * d).sum() / b.sum()) - np.sqrt((b * e).sum() / b.sum()) for b in boots]
    return np.percentile(diffs, [2.5, 97.5])
phases = [('Canal 1-5', 0, 1, 5), ('Canal 6-10', 0, 6, 10), ('Rail 1-5', 1, 1, 5), ('Rail 6-10', 1, 6, 10)]
out = {'test_games': len(u), 'test_positions': int(t.sum()), 'train_games': len(games), 'blend_weights': w.tolist(), 'hidden': hidden,
       'inputs': info['inputs'], 'targets': info['targets'], 'search_sets': a.search.split(','), 'exported': a.name, 'final': final,
       'phases': [n for n, *_ in phases], 'models': {}, 'history': history}
print(f"\n{len(u)} held-back games, {t.sum()} positions. Typical error (RMSE, VP) of the predicted final margin\n")
print(f"{'':44}{'all':>7}" + ''.join(f'{n:>12}' for n, *_ in phases) + f"{'bias':>7}{'corr':>7}   vs corrected forecast")
for name, p in preds.items():
    rm = lambda q: float(np.sqrt(np.mean((p[q] - real[q]) ** 2)))
    ph = [rm(t & (sub['rail'] == r) & (sub['round'] >= lo) & (sub['round'] <= hi)) for _, r, lo, hi in phases]
    ci = compare(p, cal)
    out['models'][name] = {'rmse': rm(t), 'phases': ph, 'bias': float((p[t] - real[t]).mean()), 'diff_vs_corrected': ci.tolist()}
    print(f"{name:44}{rm(t):7.2f}" + ''.join(f'{q:12.2f}' for q in ph) + f"{(p[t]-real[t]).mean():7.2f}{np.corrcoef(p[t],real[t])[0,1]:7.3f}   [{ci[0]:+.2f}, {ci[1]:+.2f}]")
print('always predict the current VP gap: %.2f; always predict 0: %.2f' % (np.sqrt(np.mean((sub['gap'][t]-real[t])**2)), np.sqrt(np.mean(real[t]**2))))
print('blend weights (network, forecast):', w.round(2))
json.dump(out, open(a.out + '.json', 'w'), indent=1)
