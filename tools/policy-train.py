"""Learned move scorer (roadmap item 6; owner, 19 Dec). One setup per run.

Rows come from tools/quick-data.mjs --after 1. At each decision the search chose one move among every move the bot
could make. Each candidate is described by: the position-model inputs before the move (value.js), their change after
the move (policy.js), quickScore's parts, and quickScore's total. A small network scores each candidate; a softmax
over the decision's candidates is fitted to the search's choice.

Games are split by seed: seed % 10 in 0-1 held back (only scored), 2 validation (early stopping), 3-9 training.
By default only the main seat's decisions are fitted (the other seat searched at 150 simulations).

Soft labels (21 Dec, AlphaZero-style): --data takes several exports (comma-separated, same setup). Where an export
has the search's candidates (<data>.an.f32 from collect-games 'alts'), the target is each compared move's share of the
simulations (mixed with the chosen move by --soft: 1 = simulations only, 0 = chosen move only); elsewhere it is the
chosen move.

  .venv/bin/python tools/policy-train.py --data data/policy/full3p --name full3p-policy1 [--hidden 64,32] [--epochs 20]

Writes data/policy/<name>.json (weights; same layout as value.js's position models: mean, sd, layers) and
results/<today>/<name>.json (training curve and the held-back report).
"""
import argparse, json, os, time, datetime
import numpy as np
import scipy.sparse as sp
import torch
import torch.nn as nn

ap = argparse.ArgumentParser()
ap.add_argument('--data', required=True)
ap.add_argument('--name', required=True)
ap.add_argument('--hidden', default='64,32')
ap.add_argument('--epochs', type=int, default=20)
ap.add_argument('--batch', type=int, default=256, help='decisions per batch')
ap.add_argument('--lr', type=float, default=1e-3)
ap.add_argument('--wd', type=float, default=1e-4)
ap.add_argument('--fit-other', type=int, default=0)
ap.add_argument('--max-train', type=int, default=0, help='cap on training decisions (quick tests)')
ap.add_argument('--codes', type=int, default=1, help='use the move codes (<data>.cptr.i32 etc.) when present')
ap.add_argument('--threads', type=int, default=0)
ap.add_argument('--soft', type=float, default=1.0, help='weight of the simulation shares in the target (decisions with alts)')
a = ap.parse_args()
if a.threads: torch.set_num_threads(a.threads)
torch.manual_seed(1); rng = np.random.default_rng(1)

prefixes = a.data.split(',')
name = prefixes[0]
parts_l, F_l, D_l, C_l, XB_l, dec_l, cand_l, h_l, an_l = [], [], [], [], [], [], [], [], []
meta = None; off = 0; cnames = None
use_codes = a.codes and all(os.path.exists(x + '.cptr.i32') for x in prefixes)
for pre in prefixes:
    m = json.load(open(pre + '.json'))
    if meta is None: meta = m
    assert m['variant'] == meta['variant'] and m['inputNames'] == meta['inputNames'] and m['parts'] == meta['parts'], pre + ': other setup or inputs'
    rd = lambda ext, dt: np.fromfile(pre + ext, dtype=dt)
    cand_ = rd('.cand.u8', np.uint8); Cn = len(cand_); Pn, Nn = len(m['parts']), len(m['inputNames'])
    cand_l.append(cand_); h_l.append(rd('.h.f32', np.float32))
    an_l.append(rd('.an.f32', np.float32) if os.path.exists(pre + '.an.f32') else np.zeros(Cn, np.float32))
    F_l.append(sp.csr_matrix((rd('.fval.f32', np.float32), rd('.fcol.i16', np.int16).astype(np.int32), rd('.fptr.i32', np.int32)), shape=(Cn, Pn)))
    D_l.append(sp.csr_matrix((rd('.dval.f32', np.float32), rd('.dcol.i16', np.int16).astype(np.int32), rd('.dptr.i32', np.int32)), shape=(Cn, Nn)))
    if use_codes:
        cn = json.load(open(pre + '.codes.json'))['codeNames']; assert cnames is None or cn == cnames; cnames = cn
        C_l.append(sp.csr_matrix((rd('.cval.f32', np.float32), rd('.ccol.i16', np.int16).astype(np.int32), rd('.cptr.i32', np.int32)), shape=(Cn, len(cn))))
    d_ = np.array(m['decisions'], dtype=np.int64).reshape(-1, 8); d_[:, 5] += off; off += Cn
    dec_l.append(d_); XB_l.append(rd('.xb.f32', np.float32).reshape(len(d_), Nn))
    print(f"{pre}: {len(d_)} decisions, {Cn} candidates, with the search's candidates: {m.get('withAlts', 0)}")
cnames = cnames or []
cand, h, an = np.concatenate(cand_l), np.concatenate(h_l), np.concatenate(an_l)
parts, inames = meta['parts'], meta['inputNames']
P, N, C = len(parts), len(inames), len(cand)
F, Dl = sp.vstack(F_l).tocsr(), sp.vstack(D_l).tocsr()
Cc = sp.vstack(C_l).tocsr() if use_codes else None
dec = np.concatenate(dec_l); XB = np.concatenate(XB_l)
seed, other, start, n = dec[:, 0], dec[:, 4], dec[:, 5], dec[:, 6]
chosen = (cand & 1) == 1
inlist = (cand & 2) == 2
# Target per candidate: the chosen move, or (decisions with the search's candidates) its share of the simulations.
dec_of = np.repeat(np.arange(len(dec)), n)
sims = np.bincount(dec_of, weights=an, minlength=len(dec))
soft = sims[dec_of] > 0
target = chosen.astype(np.float32)
target[soft] = (1 - a.soft) * target[soft] + a.soft * an[soft] / sims[dec_of][soft]
has_alts = sims > 0
print(f"decisions with soft targets: {has_alts.sum()} of {len(dec)}")
print(f"{meta['variant']}: {len(dec)} decisions, {C} candidates, {N} inputs, {P} parts, {len(cnames)} move codes")

held = np.isin(seed % 10, [0, 1]); val = seed % 10 == 2; train = ~held & ~val
if not a.fit_other: train &= other == 0
tr_idx = np.flatnonzero(train)
if a.max_train: tr_idx = rng.permutation(tr_idx)[:a.max_train]
names = [f'before.{k}' for k in inames] + [f'delta.{k}' for k in inames] + [f'part.{k}' for k in parts] + ['quickScore', 'quickGap'] + [f'code.{k}' for k in cnames]
K = len(names)


def rows_of(d):
    """Dense features and labels for decisions d (candidates in order), plus segment ids."""
    r = np.concatenate([np.arange(start[i], start[i] + n[i]) for i in d])
    seg = np.repeat(np.arange(len(d)), n[d])
    X = np.empty((len(r), K), np.float32)
    X[:, :N] = XB[d][seg]
    X[:, N:2 * N] = Dl[r].toarray()
    X[:, 2 * N:2 * N + P] = F[r].toarray()
    q = 2 * N + P
    X[:, q] = h[r]
    best = np.full(len(d), -np.inf, np.float32); np.maximum.at(best, seg, h[r])
    X[:, q + 1] = h[r] - best[seg]
    if use_codes: X[:, q + 2:] = Cc[r].toarray()  # quickScore minus the decision's best
    return X, chosen[r], seg, r, target[r]


# Normalisation from a sample of training candidates.
Xs, _, _, _, _ = rows_of(rng.choice(tr_idx, min(3000, len(tr_idx)), replace=False))
mean, sd = Xs.mean(0), Xs.std(0); sd[sd < 1e-3] = 1
mean_t, sd_t = torch.tensor(mean), torch.tensor(sd)
norm = lambda X: torch.clamp((torch.tensor(X) - mean_t) / sd_t, -6, 6)

hidden = [int(x) for x in a.hidden.split(',') if x]
layers, k = [], K
for w in hidden: layers += [nn.Linear(k, w), nn.ReLU()]; k = w
net = nn.Sequential(*layers, nn.Linear(k, 1))
opt = torch.optim.AdamW(net.parameters(), lr=a.lr, weight_decay=a.wd)


def seg_logsoftmax(s, seg, nd):
    mx = torch.full((nd,), -1e30).scatter_reduce(0, seg, s, 'amax')
    z = torch.exp(s - mx[seg])
    lse = torch.log(torch.zeros(nd).index_add(0, seg, z)) + mx
    return s - lse[seg]


def evaluate(d, chunk=512):
    """Per decision: loss, and the rank of the search's move under the net and under quickScore."""
    out = {'loss': [], 'rank': [], 'rank_q': [], 'rank_l': [], 'n': []}
    net.eval()
    with torch.no_grad():
        for i in range(0, len(d), chunk):
            dd = d[i:i + chunk]
            X, y, seg, r, _ = rows_of(dd)
            s = net(norm(X))[:, 0]
            lp = seg_logsoftmax(s, torch.tensor(seg), len(dd)).numpy()
            s = s.numpy()
            for name_, sc in (('rank', s), ('rank_q', h[r])):
                cs = np.zeros(len(dd)); cs[seg[y]] = sc[y]
                out[name_].append(np.bincount(seg, weights=(sc > cs[seg]).astype(float), minlength=len(dd)))
            cs = np.zeros(len(dd)); cs[seg[y]] = s[y]  # rank among the search's shortlist only
            out['rank_l'].append(np.bincount(seg, weights=((s > cs[seg]) & inlist[r]).astype(float), minlength=len(dd)))
            out['loss'].append(-lp[y]); out['n'].append(n[dd])
    net.train()
    return {k: np.concatenate(v) for k, v in out.items()}


va_idx = np.flatnonzero(val & (other == 0))
history, best, best_state = [], 1e9, None
t0 = time.time()
for ep in range(a.epochs):
    perm = rng.permutation(tr_idx); tot = 0.0
    for i in range(0, len(perm), a.batch):
        d = perm[i:i + a.batch]
        X, y, seg, _, tg = rows_of(d)
        s = net(norm(X))[:, 0]
        lp = seg_logsoftmax(s, torch.tensor(seg), len(d))
        loss = -(lp * torch.tensor(tg)).sum() / len(d)
        opt.zero_grad(); loss.backward(); opt.step()
        tot += float(loss.detach()) * len(d)
    ev = evaluate(va_idx)
    row = {'epoch': ep + 1, 'train': tot / len(perm), 'val': float(ev['loss'].mean()), 'val_top1': float((ev['rank'] < 1).mean()),
           'val_top12': float((ev['rank'] < 12).mean()), 'val_top1_list': float((ev['rank_l'] < 1).mean()), 'secs': round(time.time() - t0)}
    history.append(row)
    print(f"epoch {ep + 1}: train {row['train']:.4f}  val {row['val']:.4f}  top1 {row['val_top1']:.3f}  top12 {row['val_top12']:.3f}  top1 in list {row['val_top1_list']:.3f}  [{row['secs']}s]", flush=True)
    if row['val'] < best: best, best_state = row['val'], {k: v.clone() for k, v in net.state_dict().items()}
net.load_state_dict(best_state)

# Held-back report, main seat and other seat separately; against quickScore's ranking on the same decisions.
rep = {}
for label, sel, only in (('main seat', 0, False), ('other seat (150)', 1, False), ('main seat, new games (with candidates)', 0, True)):
    d = np.flatnonzero(held & (other == sel) & (has_alts if only else True))
    if not len(d): continue
    ev = evaluate(d)
    row = {'decisions': int(len(d)), 'moves per decision': float(ev['n'].mean()), 'loss': float(ev['loss'].mean())}
    for k in (1, 4, 8, 12, 16, 20, 24):
        row[f'net top {k}'] = float((ev['rank'] < k).mean()); row[f'quickScore top {k}'] = float((ev['rank_q'] < k).mean())
    rep[label] = row
    print(f"\nheld back, {label}: {row['decisions']} decisions, {row['moves per decision']:.0f} moves each, loss {row['loss']:.3f}")
    row['net top 1 within the shortlist'] = float((ev['rank_l'] < 1).mean())
    print(f"  net's best of the search's shortlist = search's move: {row['net top 1 within the shortlist']:.3f}")
    for k in (1, 4, 8, 12, 16, 20, 24): print(f"  search's move in top {k:2d}: net {row[f'net top {k}']:.3f}   quickScore {row[f'quickScore top {k}']:.3f}")

lin = [l for l in net if isinstance(l, nn.Linear)]
model = {'kind': 'move-scorer', 'variant': meta['variant'], 'inputs': names, 'mean': mean.tolist(), 'sd': sd.tolist(),
         'tMean': [0], 'tSd': [1], 'hidden': hidden,
         'layers': [{'n': l.in_features, 'm': l.out_features, 'w': l.weight.detach().numpy().ravel().round(5).tolist(),
                     'b': l.bias.detach().numpy().round(5).tolist()} for l in lin]}
json.dump(model, open(os.path.join(os.path.dirname(name), a.name + '.json'), 'w'))
rdir = f'results/{datetime.date.today().isoformat()}'; os.makedirs(rdir, exist_ok=True)
json.dump({'tool': 'policy-train', 'args': vars(a), 'variant': meta['variant'], 'history': history, 'report': rep},
          open(f'{rdir}/{a.name}.json', 'w'), indent=1)
print(f'\nwrote {os.path.dirname(name)}/{a.name}.json and {rdir}/{a.name}.json')
