"""How much of Brass is luck? (21 Dec; method from AlphaBurgundy's luck-vs-skill study, tabletopzero.com.)

1. Luck floor: self-play games where every seat is the same bot (no 'other' seat). With no skill difference, the spread
   of the final margin is all luck (cards, deck order, Cotton Market tiles) plus seat order. Reported: the SD of one
   seat's margin over the best other player, and each seat's win rate.
2. Skill gaps on the same ruler: saved harness matches (paired deals, seats rotated): A's mean margin, in VP and in
   units of the luck floor's SD, and A's score.
3. Why paired deals: the SD of one game's margin vs the SD of a deal's average over its seat rotations.

  .venv/bin/python tools/luck-skill.py [--out results/luck-skill.json]
"""
import argparse, glob, json, math, os
import numpy as np

ap = argparse.ArgumentParser(); ap.add_argument('--out', default='results/luck-skill.json'); a = ap.parse_args()
SELF = {'alt-2p': 'data/selfplay/night[1-5].jsonl', 'full-2p': 'data/selfplay/full2p-night*.jsonl',
        'full-3p': 'data/selfplay/full3p-night*.jsonl', 'full-4p': 'data/selfplay/full4p-night*.jsonl'}
out = {'floor': {}, 'matches': []}
for v, pat in SELF.items():
    vps = []
    for f in sorted(glob.glob(pat)):
        for line in open(f):
            if '"moves"' not in line: continue
            g = json.loads(line)
            if 'other' in g: continue
            vps.append(g['vp'])
    vp = np.array(vps, float); n = vp.shape[1]
    margin = np.stack([vp[:, i] - np.delete(vp, i, 1).max(1) for i in range(n)], 1)  # each seat vs the best other
    win = np.stack([(vp[:, i] > np.delete(vp, i, 1).max(1)) + 0.5 * (vp[:, i] == np.delete(vp, i, 1).max(1)) for i in range(n)], 1)
    sd = float(margin[:, 0].std()) if n == 2 else float(margin.std())
    out['floor'][v] = {'games': len(vp), 'players': n, 'sd': sd, 'seatWin': win.mean(0).tolist(), 'seatMargin': margin.mean(0).tolist(),
                       'avgVP': float(vp.mean()), 'margins0': margin[:, 0].round(1).tolist()}
    print(f"{v}: {len(vp)} identical-bot games, margin SD {sd:.1f} VP, seat win rates {' '.join(f'{x:.1%}' for x in win.mean(0))}, "
          f"seat 1 margin {margin[:, 0].mean():+.1f} VP, average {vp.mean():.0f} VP")

MATCHES = [  # (setup, label, file)
    ('alt-2p', 'Heuristic player: 1 Dec rules vs the original', 'results/2026-12-01/policy-current-vs-original-3000.jsonl'),
    ('alt-2p', 'Search: 24 candidate moves vs 12 (Deep)', 'results/2026-12-03/search-shortlist24.jsonl'),
    ('alt-2p', 'Position model (4 turns) vs Normal (150 sims to the end)', 'results/2026-12-04/value-t4.jsonl'),
    ('alt-2p', 'Position model 2 vs Deep (1,200 sims to the end)', 'results/2026-12-05/value-deep-position2.jsonl'),
    ('alt-2p', 'More search with the model: 4,000 vs 1,000 sims', 'results/2026-12-05/value-scale-position2.jsonl'),
    ('alt-2p', 'Move scorer picks the shortlist vs Model', 'results/2026-12-21/alt2p-scorer-vs-model.jsonl'),
    ('full-2p', 'Position model 2 vs Deep', 'results/2026-12-08/full2p-position2-vs-deep-new.jsonl'),
    ('full-2p', 'Move scorer picks the shortlist vs Model', 'results/2026-12-21/full2p-scorer-vs-model.jsonl'),
    ('full-3p', 'Model vs Normal', 'results/2026-12-09/3p-model-place-vs-normal-lead.jsonl'),
    ('full-3p', 'Position model 2 vs 1', 'results/2026-12-19/3p-position2-vs-position1.jsonl'),
    ('full-3p', 'Gumbel search vs Model', 'results/2026-12-19/3p-gumbel16-vs-model.jsonl'),
    ('full-3p', 'Move scorer picks the shortlist vs Model', 'results/2026-12-21/3p-scorer-vs-model.jsonl'),
    ('full-4p', 'Model vs Normal', 'results/2026-12-09/4p-model-place-vs-normal-lead.jsonl'),
    ('full-4p', 'Position model 2 vs 1', 'results/2026-12-19/4p-position2-vs-position1.jsonl'),
    ('full-4p', 'Move scorer picks the shortlist vs Model', 'results/2026-12-21/4p-scorer-vs-model.jsonl'),
]
for v, label, f in MATCHES:
    if not os.path.exists(f): continue
    gs = [json.loads(l) for l in open(f) if '"deal"' in l]
    deals = {}
    for g in gs: deals.setdefault(g['deal'], []).append(g)
    full = [d for d in deals.values() if len(d) == d[0]['n']]
    gm = np.array([g['margin'] for d in full for g in d]); dm = np.array([np.mean([g['margin'] for g in d]) for d in full])
    sc = np.array([np.mean([g['score'] for g in d]) for d in full])
    pl = [np.mean([g['place'] for g in d]) for d in full] if 'place' in gs[0] else None
    sd = out['floor'][v]['sd']; n = full[0][0]['n']
    # Equal bots' expected margin vs the best other (0 with 2 players, negative with 3-4): from the luck floor.
    base = float(np.mean(out['floor'][v]['seatMargin']))
    row = {'setup': v, 'label': label, 'file': f, 'deals': len(full), 'games': len(gm), 'margin': float(dm.mean()),
           'marginCI': float(1.96 * dm.std(ddof=1) / math.sqrt(len(dm))), 'edge': float(dm.mean() - base), 'edgeSD': float((dm.mean() - base) / sd),
           'score': float(sc.mean()), 'equalScore': 1 / n, 'place': float(np.mean(pl)) if pl else None,
           'gameSD': float(gm.std(ddof=1)), 'dealSD': float(dm.std(ddof=1))}
    out['matches'].append(row)
    print(f"{v:8s} {label[:58]:58s} {len(full):4d} deals  edge {row['edge']:+6.1f} VP = {row['edgeSD']:+.2f} SD  score {sc.mean():.1%} (equal {1/n:.0%})"
          f"{'' if not pl else f'  place {np.mean(pl):.2f}'}  one game SD {row['gameSD']:.1f}, deal average SD {row['dealSD']:.1f}")
os.makedirs(os.path.dirname(a.out) or '.', exist_ok=True)
json.dump(out, open(a.out, 'w'))
print('wrote', a.out)
