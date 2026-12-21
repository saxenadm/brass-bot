"""Position model inputs: the Python copy of value.js. Describes a 2-player position as numbers, as `viewer` sees it.

Uses only what the viewer can see: never the other hand, the deck or the order of the Cotton Market tiles.
"""
from . import data as D
from . import engine as E
from .data import COTTON, INDUSTRIES, PORT, TILES


def _can_sell(s, loc):
    if s['dcm']['pos'] < E.the_map(s).dcm_x: return E.trade_connected(s, [loc])
    return any(t and t['ind'] == PORT and not t['flipped'] for l in E.distances(s, [loc]) for t in s['board'].get(l, []))


def _player(s, p, net):
    pl, m, x = s['players'][p], E.the_map(s), {}
    x['money'] = pl['money'] / 20
    x['poor'] = min(pl['money'], 10) / 10
    x['income'] = E.income_level(pl['incomeSpace']) / 10
    x['vp'] = pl['vp'] / 50
    x['spent'] = pl['spent'] / 20

    mine = [link for link, built in zip(m.links, s['links']) if built and built['owner'] == p]
    ends = [loc for link in mine for loc in (link.a, link.b)]
    x['links'] = len(mine) / 7
    x['linkNow'] = sum(E.location_link_value(s, loc) for loc in ends) / 20
    x['linkLater'] = sum(1 for loc in ends for t in s['board'].get(loc, []) if t and not t['flipped']) / 10

    count = flipped_vp = kept_vp = waiting_income = 0
    vp = dict.fromkeys(('sellable', 'stuck', 'port', 'coal', 'iron'), 0)
    number = dict.fromkeys(('sellable', 'stuck', 'port'), 0)
    cubes = dict.fromkeys(('coal', 'iron'), 0)
    for loc, _, t in E.tiles(s):
        if t['owner'] != p: continue
        spec = TILES[t['ind']][t['level']]
        worth = spec.vp * (2 if s['era'] == 'canal' and t['level'] >= 2 else 1)  # level II+ tiles score in both eras
        count += 1
        if t['flipped']:
            flipped_vp += worth
            if t['level'] >= 2: kept_vp += spec.vp
            continue
        waiting_income += spec.income
        kind = t['ind'] if t['ind'] != COTTON else 'sellable' if _can_sell(s, loc) else 'stuck'
        vp[kind] += worth
        if kind in number: number[kind] += 1
        if kind in cubes: cubes[kind] += t['cubes']
    x['tiles'] = count / 10
    x['flippedVp'] = flipped_vp / 30
    x['keptVp'] = kept_vp / 20
    x['waitingIncome'] = waiting_income / 10
    x.update({f'waitingVp.{k}': v / 10 for k, v in vp.items()})
    x.update({f'waiting.{k}': v / 2 for k, v in number.items()})
    x.update({f'cubes.{k}': v / 5 for k, v in cubes.items()})

    for ind in INDUSTRIES:
        level = E.lowest_level(pl, ind)
        x[f'nextLevel.{ind}'] = (D.MAX_LEVEL[ind] + 1 if level is None else level) / 4
        x[f'left.{ind}'] = sum(pl['mat'][ind].values()) / 6
    x['network'] = len(net) / 10
    x['openInNetwork'] = sum(1 for loc in net for t in s['board'].get(loc, []) if not t) / 10
    return x


def inputs(s, viewer):
    """{input name: value}, in the order the model expects."""
    opp, m, turn, rounds = 1 - viewer, E.the_map(s), E.current_player(s), E.variant(s).rounds
    rail, left, dcm = s['era'] == 'rail', rounds[s['era']] - s['round'] + 1, s['dcm']
    x = {
        'rail': int(rail), 'roundsLeftEra': left / 10, 'roundsLeft': (left + (0 if rail else rounds['rail'])) / 20,
        'canalLeft': 0 if rail else left / 10, 'loans': int(E.loans_allowed(s)),
        'myActions': s['actionsLeft'] / 2 if turn == viewer else 0, 'oppActions': s['actionsLeft'] / 2 if turn == opp else 0,
        'myTurnToCome': int(s['turnOrder'].index(viewer) > s['turnIdx']), 'oppTurnToCome': int(s['turnOrder'].index(opp) > s['turnIdx']),
        'coalMarket': s['coalMarket'] / len(m.market['coal']), 'ironMarket': s['ironMarket'] / len(m.market['iron']),
        'dcmPos': dcm['pos'] / m.dcm_x, 'dcmClosed': int(dcm['pos'] >= m.dcm_x),
        'dcmPileMean': -sum(dcm['pile']) / len(dcm['pile']) / 4 if dcm['pile'] else 0,
    }
    open_at = {loc: [spec for spec, t in zip(specs, s['board'][loc]) if not t] for loc, specs in m.locations.items()}
    for ind in INDUSTRIES: x[f'open.{ind}'] = sum(ind in spec for specs in open_at.values() for spec in specs) / 8
    x['freeLinks'] = sum(1 for l, built in zip(m.links, s['links']) if not built and (l.rail if rail else l.canal)) / 24

    net = E.network(s, viewer)
    x.update({f'me.{k}': v for k, v in _player(s, viewer, net).items()})
    x.update({f'opp.{k}': v for k, v in _player(s, opp, E.network(s, opp)).items()})

    hand = s['players'][viewer]['hand']
    places = [c[2:] for c in hand if c.startswith('L:')]
    x['hand'] = len(hand) / 8
    x['hand.locOpen'] = sum(1 for loc in places if open_at.get(loc)) / 4
    x['hand.locNetwork'] = sum(1 for loc in places if loc in net) / 4
    for ind in INDUSTRIES: x[f'hand.{ind}'] = hand.count(f'I:{ind}') / 2
    return x
