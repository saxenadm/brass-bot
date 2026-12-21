"""Fit quickScore's weights to the search's choices (scoring fit, step 2; owner, 10 Dec). One setup per run.

Rows come from tools/quick-data.mjs. The softmax runs over every legal move by default (--set all). With --set
shortlist it runs over the moves the search compared only; that fit ranks the rest badly, since the shortlist was
chosen by the current weights (10 Dec: the search's move in the top 12 fell from 90% to 71%). Model: at each decision the search picked one move; P(move) = softmax(scale * score), score = sum of parts x weights, one weight per part and era.
The fit starts from the current weights (QUICK_DEFAULTS) and is pulled back toward them (L2, strength chosen on
validation games seed % 10 == 2). Held-back games (seed % 10 in 0-1) are only scored, never fitted.
Weights stay in quickScore's units (VP-equivalents): the fitted scale is the one for the current weights, so the
fast player's noise (uniform 0-1.5) keeps the same meaning.

  .venv/bin/python tools/quick-fit.py --data data/quick/full2p [--data more] --out data/quick/full2p-fit

Writes <out>.json: the weights that differ from the defaults ({'c.part': w, 'r.part': w}, for setQuickWeights or
CONFIG.quickWeights), the report numbers, and per-part details.
"""
import argparse, json
import numpy as np
import scipy.sparse as sp
from scipy.optimize import minimize

ap = argparse.ArgumentParser()
ap.add_argument('--data', action='append', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--alphas', default='0.3,0.1,0.03,0.01,0.003,0.001')
ap.add_argument('--noise', type=float, default=1.5, help="fast player's noise width (policyMove)")
ap.add_argument('--draws', type=int, default=32, help='noise draws for the noisy-policy agreement')
ap.add_argument('--set', default='all', choices=['all', 'shortlist'],
                help="moves each decision is fitted over: every legal move (default) or only the search's shortlist")
ap.add_argument('--fit-other', type=int, default=1, help='also fit on the moves of the seat at the other (150) budget')
args = ap.parse_args()


def load(name):
    meta = json.load(open(name + '.json'))
    rd = lambda ext, dt: np.fromfile(name + ext, dtype=dt)
    cand, h = rd('.cand.u8', np.uint8), rd('.h.f32', np.float32)
    fptr, fcol, fval = rd('.fptr.i32', np.int32), rd('.fcol.i16', np.int16), rd('.fval.f32', np.float32)
    X = sp.csr_matrix((fval.astype(np.float64), fcol.astype(np.int32), fptr), shape=(len(cand), len(meta['parts'])))
    return meta, cand, h, X


metas, cands, hs, Xs, decs = [], [], [], [], []
off = 0
for name in args.data:
    m, c, h, X = load(name)
    if metas and (m['parts'] != metas[0]['parts'] or m['variant'] != metas[0]['variant']):
        raise SystemExit('data files from different setups or code')
    d = np.array(m['decisions'], dtype=np.int64).reshape(-1, 8)
    d[:, 5] += off
    off += len(c)
    metas.append(m); cands.append(c); hs.append(h); Xs.append(X); decs.append(d)
meta = metas[0]
parts, P = meta['parts'], len(meta['parts'])
cand, h, X, dec = np.concatenate(cands), np.concatenate(hs), sp.vstack(Xs).tocsr(), np.concatenate(decs)
seed, era, other, start, n = dec[:, 0], dec[:, 2], dec[:, 4], dec[:, 5], dec[:, 6]
D = len(dec)
dec_of = np.repeat(np.arange(D), n)
chosen_flag = (cand & 1) == 1
in_list = (cand & 2) == 2


def default_weights():
    w = np.zeros(2 * P)
    for e, pre in ((0, 'c.'), (1, 'r.')):
        for i, p in enumerate(parts):
            v = meta['defaults'].get(pre + p, meta['defaults'].get(p))
            if p == 'cash.short': v = -meta['cashPenalty']
            if p == 'sell.wait': v = 0.0  # CONFIG.sellWait = 0 when the games were played
            w[e * P + i] = v
    return w


def era_blocked(rows):
    """Candidate rows -> [X if canal | X if rail], so one weight vector holds both eras."""
    Xr = X[rows]
    e = era[dec_of[rows]]
    return sp.hstack([sp.diags((e == 0).astype(float)) @ Xr, sp.diags((e == 1).astype(float)) @ Xr]).tocsr()


w0 = default_weights()
X2 = era_blocked(np.arange(len(cand)))
err = np.abs(X2 @ w0 - h).max()
print(f"{meta['variant']}: {D} decisions, {len(cand)} candidates; defaults reproduce the saved scores to {err:.2g}")
print(f"chosen move in the replayed shortlist: {np.mean(in_list[chosen_flag]):.1%} "
      f"(main seat {np.mean(in_list[chosen_flag][other == 0]):.1%})")

held = np.isin(seed % 10, [0, 1])
val = seed % 10 == 2
train = ~held & ~val
if not args.fit_other: train &= other == 0


class Segs:
    """Candidates of a set of decisions, contiguous per decision."""
    def __init__(self, dmask, shortlist_only):
        keep = dmask[dec_of] & (in_list if shortlist_only else True)
        keep &= dmask[dec_of] & np.isin(dec_of, np.flatnonzero(dmask))
        # decisions whose chosen move is among the kept rows
        ok = np.zeros(D, bool); ok[dec_of[keep & chosen_flag]] = True
        keep &= ok[dec_of]
        self.rows = np.flatnonzero(keep)
        self.X = X2[self.rows]
        d = dec_of[self.rows]
        self.dec = np.unique(d)
        self.starts = np.flatnonzero(np.r_[True, d[1:] != d[:-1]])
        self.seg = np.repeat(np.arange(len(self.starts)), np.diff(np.r_[self.starts, len(self.rows)]))
        self.y = chosen_flag[self.rows].astype(float)
        self.other = other[self.dec]
        self.nd = len(self.starts)

    def logp(self, s):
        mx = np.maximum.reduceat(s, self.starts)
        z = np.exp(s - mx[self.seg])
        lse = np.log(np.add.reduceat(z, self.starts)) + mx
        return s - lse[self.seg]

    def nll(self, w):
        lp = self.logp(self.X @ w)
        return -np.add.reduceat(lp * self.y, self.starts)  # per decision

    def grad(self, w):
        s = self.X @ w
        p = np.exp(self.logp(s))
        return self.X.T @ (p - self.y) / self.nd

    def top1(self, w, noise=0.0, rng=None):
        s = self.X @ w
        if noise: s = s + rng.random(len(s)) * noise
        mx = np.maximum.reduceat(s, self.starts)
        sc = np.add.reduceat(s * self.y, self.starts)
        return sc >= mx  # per decision; ties count as agreement

    def recall(self, w, k):
        s = self.X @ w
        sc = np.add.reduceat(s * self.y, self.starts)
        above = np.add.reduceat((s > sc[self.seg]).astype(float), self.starts)
        return above < k


tr_list, va_list = Segs(train, args.set == 'shortlist'), Segs(val, args.set == 'shortlist')
print(f'train {tr_list.nd} decisions, validation {va_list.nd}, held back {held.sum()}')

# 1. The scale of the current weights (logit units per VP-equivalent).
lams = np.exp(np.linspace(np.log(0.05), np.log(5), 60))
lam = lams[np.argmin([tr_list.nll(l * w0).mean() for l in lams])]
print(f'scale of the current weights: {lam:.3f}')

# 2. Fit, pulled toward lam * w0; parts that never occur in training keep their default.
seen = np.asarray((abs(tr_list.X) > 0).sum(axis=0)).ravel() > 0


def fit(alpha):
    b0 = lam * w0

    def f(b):
        b = np.where(seen, b, b0)
        d = b - b0
        return tr_list.nll(b).mean() + alpha * d @ d, (tr_list.grad(b) + 2 * alpha * d) * seen
    r = minimize(f, b0, jac=True, method='L-BFGS-B', options={'maxiter': 500})
    return np.where(seen, r.x, b0) / lam


fits = {}
for a in [float(x) for x in args.alphas.split(',')]:
    w = fit(a)
    fits[a] = (w, va_list.nll(lam * w).mean())
    print(f'  alpha {a:g}: validation loss {fits[a][1]:.4f}  (current weights {va_list.nll(lam * w0).mean():.4f})')
alpha = min(fits, key=lambda a: fits[a][1])
w1 = fits[alpha][0]
print(f'chosen alpha {alpha:g}')

# 3. Report on the held-back games.
rng = np.random.default_rng(1)
ho_list, ho_all = Segs(held, True), Segs(held, False)
rep = {}
for label, sel in (('main seat', 0), ('other seat (150)', 1)):
    if not (ho_all.other == sel).any(): continue
    ml, ma = ho_list.other == sel, ho_all.other == sel
    row = {'decisions': int(ma.sum())}
    for nm, w in (('current', w0), ('fitted', w1)):
        noisy = np.mean([ho_all.top1(w, args.noise, rng)[ma].mean() for _ in range(args.draws)])
        row[nm] = {'shortlist loss': float(ho_list.nll(lam * w)[ml].mean()),
                   'top pick = search (shortlist)': float(ho_list.top1(w)[ml].mean()),
                   'top pick = search (all moves)': float(ho_all.top1(w)[ma].mean()),
                   'search move in top 4': float(ho_all.recall(w, 4)[ma].mean()),
                   'search move in top 12': float(ho_all.recall(w, 12)[ma].mean()),
                   'fast player picks it (with noise)': noisy}
    rep[label] = row
    print(f"\nheld back, {label}: {row['decisions']} decisions")
    for k in row['current']:
        print(f"  {k:36s} current {row['current'][k]:.3f}   fitted {row['fitted'][k]:.3f}")

# Per-part changes, largest first.
names = [pre + p for pre in ('c.', 'r.') for p in parts]
freq = np.asarray((abs(tr_list.X) > 0).mean(axis=0)).ravel()
changes = sorted(((names[i], w0[i], w1[i], freq[i]) for i in range(2 * P) if seen[i] and abs(w1[i] - w0[i]) > 1e-6),
                 key=lambda r: -abs(r[2] - r[1]) * max(r[3], 1e-3) ** 0.5)
print('\nlargest changes (part, current -> fitted, share of shortlisted moves with the part):')
for nm, a0, a1, fr in changes[:25]:
    print(f'  {nm:28s} {a0:7.2f} -> {a1:7.2f}   {fr:.1%}')

out = {'tool': 'quick-fit', 'variant': meta['variant'], 'data': args.data, 'alpha': alpha, 'scale': lam,
       'weights': {nm: round(float(a1), 4) for nm, a0, a1, fr in changes},
       'report': rep, 'parts': [{'part': nm, 'current': a0, 'fitted': a1, 'share': fr} for nm, a0, a1, fr in changes]}
json.dump(out, open(args.out + '.json', 'w'), indent=1)
print(f'\nwrote {args.out}.json ({len(changes)} weights changed)')
