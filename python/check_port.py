"""Check that the Python engine and the JavaScript engine agree exactly.

    .venv/bin/python python/check_port.py               quick: 60 saved games and 10 random games of each setup
    .venv/bin/python python/check_port.py --all         every saved game (minutes)

Compares the game data, then every position, every list of legal moves (order included) and, for the saved games, the
model inputs already computed by JavaScript (data/model/search.*).
"""
import argparse, hashlib, json, subprocess, sys
from multiprocessing import Pool
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'python'))
from brass import data as D, engine as E, inputs as I  # noqa: E402

GAMES = ROOT / 'data/selfplay/night1.jsonl'


def js(*args):
    p = subprocess.Popen(['node', 'tools/port-digest.mjs', *map(str, args)], cwd=ROOT, stdout=subprocess.PIPE, text=True)
    yield from p.stdout
    if p.wait(): raise RuntimeError('node failed')


def digest(v): return hashlib.sha1(json.dumps(v, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()[:10]


def check_game(line):
    g = json.loads(line)
    s = E.new_game(seed=g['seed'], start_player=g['start'], variant_id=g['variant'])
    rows = []
    for i, m in enumerate(g['moves']):
        where = f"{g['variant']} seed {g['seed']} move {i}"
        if digest(s) != g['states'][i]: return f'{where}: positions differ', 0, rows
        if digest(E.legal_moves(s)) != g['legal'][i]: return f'{where}: legal moves differ', 0, rows
        if digest(E.legal_moves(s, 'auto', 'auto')) != g['auto'][i]: return f'{where}: legal moves (auto cards) differ', 0, rows
        if i % 10 == 0 and not E.is_legal(s, m): return f'{where}: is_legal refuses a legal move', 0, rows
        if len(s['players']) == 2 and g['variant'] == 'alt-2p' and g['start'] == 0:
            rows += [((g['seed'], i, v), list(I.inputs(s, v).values())) for v in (0, 1)]
        E.apply_move(s, m, trust=True)
    return (None if digest(s) == g['states'][-1] else f"seed {g['seed']}: final positions differ"), len(g['moves']), rows


def check_data():
    d = json.loads(next(js('--data', 1)))
    assert {i: {str(l): t._asdict() for l, t in ls.items()} for i, ls in D.TILES.items()} == d['tiles'], 'tiles differ'
    for k, m in D.MAPS.items():
        j = d['maps'][k]
        assert (m.locations, m.external, sorted(m.trade_icons), [list(l) for l in m.links], m.market['coal'], m.market['iron'], m.dcm_track) == \
            tuple(j[x] for x in ('locations', 'external', 'tradeIcons', 'links', 'coalMarket', 'ironMarket', 'dcmTrack')), f'map {k} differs'
        assert list(m.locations) == list(j['locations']), f'map {k}: order of places differs'
    for k, v in D.VARIANTS.items():
        j = d['variants'][k]
        assert (v.map, v.players, v.start_money, v.deck, v.dcm_tiles, v.rounds) == tuple(j[x] for x in ('map', 'players', 'startMoney', 'deck', 'dcmTiles', 'rounds')), f'variant {k} differs'
    print('game data: same')


COAL_CHECK = r'''
import * as E from './engine.js'; import fs from 'fs';
const lines = fs.readFileSync('fixtures/game8.json', 'utf8').split('\n');
const s = JSON.parse(lines[lines.indexOf('FEEDBACK') + 1])[0].state;
const L = E.M(s).links, ix = (a, b) => L.findIndex((l) => l[0] === a && l[1] === b || l[0] === b && l[1] === a);
const move = { type: 'network', cards: ['I:port'], links: [ix('Bolton', 'Manchester'), ix('Warrington', 'Manchester')], coal: ['Manchester|0', 'Manchester|0'] };
const before = JSON.parse(JSON.stringify(s)); E.applyMove(s, move, { trust: true });
console.log(JSON.stringify({ before, move, after: s }));
'''


def check_coal_choice():
    """A player's choice between equally close coal mines (game 8, Rail round 1): both engines take the same cubes."""
    out = subprocess.run(['node', '--input-type=module', '-e', COAL_CHECK], cwd=ROOT, capture_output=True, text=True, check=True).stdout
    j = json.loads(out); s = j['before']
    E.apply_move(s, j['move'], trust=True)
    assert digest(s) == digest(j['after']), 'coal choice differs'
    print('coal choice: same')


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--all', action='store_true'); a = ap.parse_args()
    check_data()
    check_coal_choice()
    table = None
    if (ROOT / 'data/model/search.json').exists():
        import numpy as np
        info = json.load(open(ROOT / 'data/model/search.json')); n = info['rows']
        x = np.memmap(ROOT / 'data/model/search.x.f32', np.float32, 'r').reshape(n, -1)
        meta = np.fromfile(ROOT / 'data/model/search.meta.f64', np.float64).reshape(n, -1)[:, :3].astype(int)
        table = {tuple(k): i for i, k in enumerate(meta.tolist())}
        assert list(I.inputs(E.new_game(), 0)) == info['inputs'], 'input names differ'
    runs = [['--random', 200 if a.all else 10, '--variant', v] for v in D.VARIANTS]
    if GAMES.exists(): runs.insert(0, ['--games', GAMES] + ([] if a.all else ['--limit', 60]))
    failed = False
    with Pool() as pool:
        for args in runs:
            games = steps = compared = 0; worst = 0.0; errors = []
            for err, n, rows in pool.imap_unordered(check_game, js(*args), chunksize=4):
                games += 1; steps += n
                if err: errors.append(err)
                if table and rows:
                    got = np.array([r for _, r in rows]); want = x[[table[k] for k, _ in rows]]
                    worst = max(worst, float(np.abs(got - want).max())); compared += len(rows)
            label = 'saved games' if args[0] == '--games' else args[-1] + ' random games'
            print(f'{label}: {games} games, {steps} moves, {len(errors)} with differences' + (f'; {compared} input rows, largest difference {worst:.1e}' if compared else ''), flush=True)
            for e in errors[:5]: print('  ', e)
            failed |= bool(errors) or worst > 1e-6
    sys.exit(failed)


if __name__ == '__main__': main()
