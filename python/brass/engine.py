"""Rules engine: the Python copy of engine.js, function for function.

A game state is a plain dict with the same keys as the JavaScript state, so json.load / json.dump move positions between
the two. (That is why tile counts on the player mat use text keys: state['players'][0]['mat']['cotton']['1'].)
A move is a dict too: {'type': 'build', 'cards': [...], 'loc': ..., 'slot': ..., 'ind': ...}; see CLAUDE.md for the others.
"""
import copy
from functools import lru_cache

from . import data as D
from .data import COAL, COTTON, INDUSTRIES, IRON, PORT, SHIPYARD, TILES


class IllegalMove(Exception):
    pass


def the_map(s): return D.MAPS[s.get('map', 'alternate')]
def variant(s): return D.VARIANTS[s.get('variant', 'alt-2p')]
def rounds_in_era(s): return variant(s).rounds[s['era']]
def current_player(s): return s['turnOrder'][s['turnIdx']]
def clone(s): return copy.deepcopy(s)


# --- Random numbers: the same sequence as makeRng in engine.js, so the same seed gives the same game ---------------------
def _imul(a, b): return (a * b) & 0xFFFFFFFF


def make_rng(seed=1):
    a = int(seed) & 0xFFFFFFFF

    def rng():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = _imul(a ^ (a >> 15), a | 1)
        t ^= (t + _imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF
        return (t ^ (t >> 14)) / 4294967296
    return rng


def shuffle(cards, rng):
    for i in range(len(cards) - 1, 0, -1):
        j = int(rng() * (i + 1))
        cards[i], cards[j] = cards[j], cards[i]
    return cards


def _rng_for(s):
    rng = make_rng(s['seed'])
    # JavaScript does this sum in floating point and loses the last digits; copy that exactly.
    s['seed'] = int(float(s['seed']) * 1103515245.0 + 12345.0) & 0x7FFFFFFF
    return rng


# --- Income track -------------------------------------------------------------------------------------------------------
MAX_SPACE = 99


def income_level(space):
    if space <= 10: return space - 10
    if space <= 30: return 1 + (space - 11) // 2
    if space <= 60: return 11 + (space - 31) // 3
    return min(30, 21 + (space - 61) // 4)


def top_space_of_level(level):
    if level <= 0: return level + 10
    if level <= 10: return 10 + 2 * level
    if level <= 20: return 30 + 3 * (level - 10)
    return min(MAX_SPACE, 60 + 4 * (level - 20))


# --- Setup --------------------------------------------------------------------------------------------------------------
def _take_top(deck, n):
    """Remove the last n cards (the top of the deck) and return them."""
    cut = max(0, len(deck) - n)
    cards = deck[cut:]
    del deck[cut:]
    return cards


def new_game(seed=1, start_player=None, turn_order=None, variant_id='alt-2p'):
    v = D.VARIANTS[variant_id]
    m, n = D.MAPS[v.map], v.players
    rng = make_rng(seed)
    deck = shuffle(list(v.deck), rng)
    under = deck[:n]  # Canal Era: one card per player under the Deck tile, unused
    del deck[:n]
    players = [{
        'money': v.start_money, 'incomeSpace': D.START_INCOME_SPACE, 'vp': 0, 'spent': 0,
        'hand': _take_top(deck, D.HAND_SIZE), 'discard': [],
        'mat': {ind: {str(level): t.count for level, t in TILES[ind].items()} for ind in INDUSTRIES},
        'linksLeft': D.LINK_TILES_PER_PLAYER,
    } for _ in range(n)]
    seats = list(range(n))
    if turn_order: order = list(turn_order)
    elif start_player is None: order = shuffle(seats, rng)
    else: order = seats[start_player:] + seats[:start_player]
    return {
        'variant': variant_id, 'map': v.map, 'era': 'canal', 'round': 1, 'turnOrder': order, 'turnIdx': 0, 'actionsLeft': 1, 'gameOver': False,
        'players': players, 'board': {loc: [None] * len(slots) for loc, slots in m.locations.items()}, 'links': [None] * len(m.links),
        'coalMarket': len(m.market[COAL]), 'ironMarket': len(m.market[IRON]),
        'dcm': {'pos': 0, 'pile': shuffle(list(v.dcm_tiles), rng), 'discards': []},
        'deck': deck, 'underTile': under, 'deckAtRoundStart': len(deck), 'seed': int(rng() * 2 ** 31),
    }


def loans_allowed(s):
    """Always in the Canal Era. In the Rail Era, until the Deck tile (2 cards per player beneath it) has been passed."""
    if s['era'] == 'canal': return True
    if 'deckAtRoundStart' not in s: return s['round'] <= rounds_in_era(s) - 4
    return s['deckAtRoundStart'] >= 2 * len(s['players'])


# --- Board queries ------------------------------------------------------------------------------------------------------
@lru_cache(maxsize=50000)
def _distances(map_id, built, start):
    m = D.MAPS[map_id]
    neighbours = {loc: [] for loc in m.all_locations}
    for i in built:
        a, b = m.links[i].a, m.links[i].b
        neighbours[a].append(b)
        neighbours[b].append(a)
    dist = {loc: 0 for loc in start}
    queue = list(dist)
    for x in queue:  # grows while we walk it
        for y in neighbours[x]:
            if y not in dist:
                dist[y] = dist[x] + 1
                queue.append(y)
    return dist


def distances(s, start, extra_links=()):
    """Links between each reachable place and the nearest of `start`. Do not change the returned dict: it is cached."""
    built = tuple(i for i, l in enumerate(s['links']) if l or i in extra_links)
    return _distances(s.get('map', 'alternate'), built, tuple(start))


def tiles(s):
    """Every tile on the board as (place, space, tile)."""
    return [(loc, i, t) for loc, slots in s['board'].items() for i, t in enumerate(slots) if t]


def set_tile(s, loc, slot, tile): s['board'][loc][slot] = tile


def is_trade_location(s, loc):
    return loc in the_map(s).trade_icons or any(t and t['ind'] == PORT for t in s['board'].get(loc, []))


def trade_connected(s, start, extra_links=()):
    return any(is_trade_location(s, loc) for loc in distances(s, start, extra_links))


def has_presence(s, p):
    return any(t['owner'] == p for _, _, t in tiles(s)) or any(l and l['owner'] == p for l in s['links'])


def network(s, p):
    net = {loc for loc, _, t in tiles(s) if t['owner'] == p}
    for link, built in zip(the_map(s).links, s['links']):
        if built and built['owner'] == p: net.update((link.a, link.b))
    return net


def _market_key(ind): return 'coalMarket' if ind == COAL else 'ironMarket'


def _cubes_everywhere(s, ind):
    return s[_market_key(ind)] + sum(t['cubes'] for _, _, t in tiles(s) if t['ind'] == ind)


# --- Coal and iron ------------------------------------------------------------------------------------------------------
def _market_cost(count, n, prices):
    """Price of n cubes when `count` are in the market: cheapest first, then £5 each."""
    first = len(prices) - count
    return sum(prices[first + k] if first + k < len(prices) else D.EMPTY_MARKET_PRICE for k in range(n))


def _take_from(sources, n):
    """Take n cubes from [(loc, slot, cubes)] in order. Returns the takes and how many are still missing."""
    takes = []
    for loc, slot, cubes in sources:
        if not n: break
        k = min(n, cubes)
        takes.append({'loc': loc, 'slot': slot, 'k': k})
        n -= k
    return takes, n


def plan_coal(s, p, start, n, extra_links=(), used=None, picks=None):
    """Where n coal for a build at `start` would come from: closest mine first, ties to the player's own, then the market.

    Returns {'takes', 'market', 'cost'}, or None if it cannot be had. `used` = cubes already spoken for.
    """
    if n == 0: return {'takes': [], 'market': 0, 'cost': 0}
    used = used or {}
    dist = distances(s, start, extra_links)
    mines = []
    for loc, slot, t in tiles(s):
        if t['ind'] != COAL or t['flipped'] or loc not in dist: continue
        cubes = t['cubes'] - used.get((loc, slot), 0)
        if cubes > 0: mines.append((dist[loc], t['owner'] != p, loc, slot, cubes))
    mines.sort(key=lambda m: m[:2])
    if picks:  # the player's choice among equally close mines: one 'loc|slot' (or None = default) per cube
        mines = [list(m) for m in mines]
        takes, missing = [], n
        for c in range(n):
            left = [m for m in mines if m[4] > 0]
            if not left: break
            m = left[0]
            if c < len(picks) and picks[c]:
                m = next((x for x in left if x[0] == left[0][0] and f'{x[2]}|{x[3]}' == picks[c]), None)
                if m is None: return None
            t = next((t for t in takes if t['loc'] == m[2] and t['slot'] == m[3]), None)
            if t: t['k'] += 1
            else: takes.append({'loc': m[2], 'slot': m[3], 'k': 1})
            m[4] -= 1
            missing -= 1
    else:
        takes, missing = _take_from([m[2:] for m in mines], n)
    if not missing: return {'takes': takes, 'market': 0, 'cost': 0}
    if not any(is_trade_location(s, loc) for loc in dist): return None
    in_market = max(0, s['coalMarket'] - used.get('market', 0))
    return {'takes': takes, 'market': missing, 'cost': _market_cost(in_market, missing, the_map(s).market[COAL])}


def plan_iron(s, p, n):
    """Iron needs no connection: own works first, then those with most cubes, then the market."""
    if n == 0: return {'takes': [], 'market': 0, 'cost': 0}
    works = [(loc, slot, t['cubes'], t['owner'] != p) for loc, slot, t in tiles(s) if t['ind'] == IRON and not t['flipped'] and t['cubes'] > 0]
    works.sort(key=lambda w: (w[3], -w[2]))
    takes, missing = _take_from([w[:3] for w in works], n)
    return {'takes': takes, 'market': missing, 'cost': _market_cost(s['ironMarket'], missing, the_map(s).market[IRON])}


def flip(s, t):
    if t['flipped']: return
    t['flipped'] = True
    pl = s['players'][t['owner']]
    pl['incomeSpace'] = min(MAX_SPACE, pl['incomeSpace'] + TILES[t['ind']][t['level']].income)


def _use_cubes(s, plan, ind):
    for take in plan['takes']:
        t = s['board'][take['loc']][take['slot']]
        t['cubes'] -= take['k']
        if t['cubes'] == 0: flip(s, t)
    key = _market_key(ind)
    s[key] = max(0, s[key] - plan['market'])


def _sell_cubes_to_market(s, t):
    prices, key = the_map(s).market[t['ind']], _market_key(t['ind'])
    while t['cubes'] > 0 and s[key] < len(prices):
        s['players'][t['owner']]['money'] += prices[len(prices) - 1 - s[key]]  # dearest empty space first
        s[key] += 1
        t['cubes'] -= 1
    if t['cubes'] == 0: flip(s, t)


# --- Building -----------------------------------------------------------------------------------------------------------
def lowest_level(pl, ind):
    for level in TILES[ind]:
        if pl['mat'][ind][str(level)] > 0: return level
    return None


def build_slots(s, p, loc, ind):
    """Spaces at loc where player p may put their next `ind` tile, ignoring cards and cost."""
    slots = s['board'].get(loc)
    level = lowest_level(s['players'][p], ind)
    if slots is None or level is None or TILES[ind][level].era not in (D.ANY, s['era']): return []
    spec = the_map(s).locations[loc]
    already_here = s['era'] == 'canal' and any(t and t['owner'] == p for t in slots)  # Canal Era: one tile per place
    out = []
    if not already_here:
        free = [i for i, t in enumerate(slots) if not t and ind in spec[i]]
        free.sort(key=lambda i: len(spec[i]) > 1)  # a space for this industry only must be used before a shared one
        out += free[:1]
    for i, t in enumerate(slots):
        if not t or t['ind'] != ind or t['level'] >= level: continue
        if t['owner'] == p: out.append(i)
        elif ind in (COAL, IRON) and _cubes_everywhere(s, ind) == 0 and not already_here: out.append(i)
    return out


def build_cost(s, p, loc, ind):
    """{'total', 'coal', 'iron', 'level'} for the next `ind` tile at loc, or None if impossible or too dear."""
    level = lowest_level(s['players'][p], ind)
    spec = TILES[ind][level]
    coal = plan_coal(s, p, [loc], spec.coal)
    if coal is None: return None
    iron = plan_iron(s, p, spec.iron)
    total = spec.cost + coal['cost'] + iron['cost']
    if total > s['players'][p]['money']: return None
    return {'total': total, 'coal': coal, 'iron': iron, 'level': level}


def rail_coal_cost(s, p, links):
    """Market cost of the coal for rail links built in this order (one each), or None if there is none to be had."""
    used, cost, placed = {'market': 0}, 0, []
    for i in links:
        placed.append(i)
        link = the_map(s).links[i]
        plan = plan_coal(s, p, [link.a, link.b], 1, placed, used)
        if plan is None: return None
        cost += plan['cost']
        for t in plan['takes']: used[t['loc'], t['slot']] = used.get((t['loc'], t['slot']), 0) + t['k']
        used['market'] += plan['market']
    return cost


def rail_coal_sources(s, p, links):
    """Where rail links built in this order take their coal: each cube's mine (sorted) and the market count, or None."""
    used, placed, src = {'market': 0}, [], []
    for i in links:
        placed.append(i)
        link = the_map(s).links[i]
        plan = plan_coal(s, p, [link.a, link.b], 1, placed, used)
        if plan is None: return None
        for t in plan['takes']:
            used[t['loc'], t['slot']] = used.get((t['loc'], t['slot']), 0) + t['k']
            src.append(f"{t['loc']}|{t['slot']}")
        used['market'] += plan['market']
    return ','.join(sorted(src)) + '/' + str(used['market'])


# --- Legal moves --------------------------------------------------------------------------------------------------------
def legal_moves(s, discard=None, double_pair=None, all_doubles=False):
    """Every legal move, in the same order as legalMoves in engine.js.

    discard      which card pays for a non-build action: None = list every distinct card; 'auto' = the card enabling the
                 fewest builds (what the bot uses); or a card
    double_pair  the two cards for a double-action build: None = the first two, 'auto', or a list of two
    all_doubles  also list double-action builds that a single card would allow
    """
    if s['gameOver']: return []
    p = current_player(s)
    pl, m = s['players'][p], the_map(s)
    hand, distinct = pl['hand'], list(dict.fromkeys(pl['hand']))
    net, presence = network(s, p), has_presence(s, p)

    # The next tile of each industry has the same spaces and cost whatever the card, so work them out once.
    buildable = {(loc, ind): build_slots(s, p, loc, ind) for loc in m.locations for ind in INDUSTRIES}
    for (loc, ind), slots in buildable.items():
        if slots and build_cost(s, p, loc, ind) is None: buildable[loc, ind] = []

    moves = []
    for card in distinct:
        kind, _, name = card.partition(':')
        if kind == 'L': places = [(name, ind) for ind in INDUSTRIES] if name in m.locations else []
        elif kind == 'I': places = [(loc, name) for loc in m.locations if not presence or loc in net]
        else: places = []  # 'U', an unknown card
        moves += [{'type': 'build', 'cards': [card], 'loc': loc, 'slot': slot, 'ind': ind} for loc, ind in places for slot in buildable[loc, ind]]

    ranked = hand
    if 'auto' in (discard, double_pair):
        uses = {c: sum(mv['cards'][0] == c for mv in moves) for c in distinct}
        ranked = sorted(sorted(hand, reverse=True), key=uses.get)
    cards = [ranked[0]] if discard == 'auto' else [discard] if discard else distinct

    if s['actionsLeft'] == 2 and len(hand) >= 2:  # both actions and any two cards: build anywhere
        pair = ranked[:2] if double_pair == 'auto' else double_pair or hand[:2]
        covered = set() if all_doubles else {(mv['loc'], mv['slot'], mv['ind']) for mv in moves}
        moves += [{'type': 'build', 'cards': list(pair), 'loc': loc, 'slot': slot, 'ind': ind, 'double': True}
                  for (loc, ind), slots in buildable.items() for slot in slots if (loc, slot, ind) not in covered]

    others = _network_moves(s, p, net) + _develop_moves(s, p)
    others += [{'type': 'sell', 'sales': sales} for sales in sell_options(s, p)]
    if loans_allowed(s):
        others += [{'type': 'loan', 'amount': amount} for amount in (10, 20, 30) if income_level(pl['incomeSpace']) - amount // 10 >= -10]
    others.append({'type': 'pass'})
    return moves + [{**mv, 'cards': [card]} for card in cards for mv in others]


def _network_moves(s, p, net):
    pl, links = s['players'][p], the_map(s).links
    if pl['linksLeft'] <= 0: return []

    def touches(i, places): return links[i].a in places or links[i].b in places

    if s['era'] == 'canal':
        if pl['money'] < D.LINK_COST_CANAL: return []
        return [{'type': 'network', 'links': [i]} for i, l in enumerate(links) if l.canal and not s['links'][i] and touches(i, net)]
    out, singles = [], []
    free = [i for i, l in enumerate(links) if l.rail and not s['links'][i]]
    for i in free:
        if not touches(i, net): continue
        coal = rail_coal_cost(s, p, [i])
        if coal is None: continue
        singles.append(i)
        if pl['money'] >= D.LINK_COST_RAIL_1 + coal: out.append({'type': 'network', 'links': [i]})
    if pl['linksLeft'] >= 2 and pl['money'] >= D.LINK_COST_RAIL_2:
        for i in singles:
            ends = (links[i].a, links[i].b)
            for j in free:
                if j == i or not (touches(j, net) or touches(j, ends)): continue
                # the same pair in the other order, already listed, unless the order changes where the coal comes from
                if touches(j, net) and j < i and j in singles and rail_coal_sources(s, p, [i, j]) == rail_coal_sources(s, p, [j, i]): continue
                coal = rail_coal_cost(s, p, [i, j])
                if coal is not None and pl['money'] >= D.LINK_COST_RAIL_2 + coal: out.append({'type': 'network', 'links': [i, j]})
    return out


def _develop_moves(s, p):
    pl, out = s['players'][p], []
    inds = [ind for ind in INDUSTRIES if lowest_level(pl, ind) is not None]
    one, two = (plan_iron(s, p, n)['cost'] <= pl['money'] for n in (1, 2))
    for a, first in enumerate(inds):
        if one: out.append({'type': 'develop', 'inds': [first]})
        for second in inds[a:]:
            if first == second and sum(pl['mat'][first].values()) < 2: continue
            if two: out.append({'type': 'develop', 'inds': [first, second]})
    return out


def sell_options(s, p, cap=4096):  # was 64 until 5 Dec (hid four-mill sales), as in engine.js
    """Every way to sell: each own unflipped mill is kept, sold through a connected unflipped port, or to the Distant Market."""
    mills = [(loc, slot) for loc, slot, t in tiles(s) if t['owner'] == p and t['ind'] == COTTON and not t['flipped']]
    ports = [(loc, slot) for loc, slot, t in tiles(s) if t['ind'] == PORT and not t['flipped']]
    choices = []
    for loc, _ in mills:
        dist = distances(s, [loc])
        options = [{'port': list(port)} for port in ports if port[0] in dist]
        if s['dcm']['pos'] < the_map(s).dcm_x and any(is_trade_location(s, l) for l in dist): options.append({'dcm': True})
        choices.append(options)
    out = []

    def extend(i, chosen):
        if len(out) >= cap: return
        if i == len(mills):
            if chosen: out.append([c for c in chosen if 'port' in c] + [c for c in chosen if 'dcm' in c])
            return
        extend(i + 1, chosen)
        for option in choices[i]:
            if 'port' in option and any(c.get('port') == option['port'] for c in chosen): continue
            extend(i + 1, chosen + [{'mill': list(mills[i]), **option}])
    extend(0, [])
    return out


def _same_move(a, b):
    def key(m): return {**m, 'cards': sorted(m['cards']), 'links': sorted(m.get('links', []))}
    return key(a) == key(b)


def is_legal(s, move):
    """Also works when the player's hand is unknown ('U' cards)."""
    p = current_player(s)
    hand = list(s['players'][p]['hand'])
    for c in move['cards']:
        if c in hand: hand.remove(c)
        elif 'U' in hand: hand.remove('U')
        else: return False
    players = list(s['players'])
    players[p] = {**players[p], 'hand': move['cards'] + hand}
    moves = legal_moves({**s, 'players': players}, discard=None if move['type'] == 'build' else move['cards'][0],
                        double_pair=move['cards'] if move.get('double') else None, all_doubles=True)
    return any(_same_move(move, m) for m in moves)


# --- Applying moves -----------------------------------------------------------------------------------------------------
def apply_move(s, move, dcm_tiles=None, trust=False):
    """Play a move, changing s. Checks that it is legal unless trust=True. Returns the Distant Market tiles drawn.

    dcm_tiles: the tiles really drawn, for live games.
    """
    if not trust and not is_legal(s, move): raise IllegalMove(move)
    p = current_player(s)
    pl = s['players'][p]
    for c in move['cards']:
        if c not in pl['hand'] and 'U' not in pl['hand']: raise IllegalMove(f'card {c} not in hand')
        pl['hand'].remove(c if c in pl['hand'] else 'U')
        pl['discard'].append(c)
    drawn, kind = [], move['type']
    if kind == 'build': _build(s, p, move)
    elif kind == 'network': _network(s, p, move)
    elif kind == 'develop': _develop(s, p, move)
    elif kind == 'sell': drawn = _sell(s, p, move, dcm_tiles or [])
    elif kind == 'loan':
        pl['incomeSpace'] = top_space_of_level(income_level(pl['incomeSpace']) - move['amount'] // 10)
        pl['money'] += move['amount']
    elif kind != 'pass': raise IllegalMove('unknown move type')
    s['actionsLeft'] -= 2 if move.get('double') else 1
    if s['actionsLeft'] <= 0 or not pl['hand']: _end_turn(s)
    return drawn


def _pay(pl, amount):
    pl['money'] -= amount
    pl['spent'] += amount


def _build(s, p, m):
    pl, ind = s['players'][p], m['ind']
    c = build_cost(s, p, m['loc'], ind)
    if m.get('coal'): c['coal'] = plan_coal(s, p, [m['loc']], TILES[ind][c['level']].coal, picks=m['coal'])
    _pay(pl, c['total'])
    _use_cubes(s, c['coal'], COAL)
    _use_cubes(s, c['iron'], IRON)
    pl['mat'][ind][str(c['level'])] -= 1
    tile = {'owner': p, 'ind': ind, 'level': c['level'], 'flipped': False, 'cubes': TILES[ind][c['level']].cubes}
    set_tile(s, m['loc'], m['slot'], tile)  # a tile built over leaves the game
    if ind == SHIPYARD: flip(s, tile)
    if ind == IRON or (ind == COAL and trade_connected(s, [m['loc']])): _sell_cubes_to_market(s, tile)


def _network(s, p, m):
    pl = s['players'][p]
    if s['era'] == 'canal':
        s['links'][m['links'][0]] = {'owner': p, 'kind': 'canal'}
        pl['linksLeft'] -= 1
        _pay(pl, D.LINK_COST_CANAL)
        return
    total = D.LINK_COST_RAIL_2 if len(m['links']) == 2 else D.LINK_COST_RAIL_1
    for k, i in enumerate(m['links']):
        s['links'][i] = {'owner': p, 'kind': 'rail'}
        link = the_map(s).links[i]
        plan = plan_coal(s, p, [link.a, link.b], 1, picks=[m['coal'][k]] if m.get('coal') else None)
        total += plan['cost']
        _use_cubes(s, plan, COAL)
        pl['linksLeft'] -= 1
    _pay(pl, total)


def _develop(s, p, m):
    pl = s['players'][p]
    for ind in m['inds']:
        plan = plan_iron(s, p, 1)
        _pay(pl, plan['cost'])
        _use_cubes(s, plan, IRON)
        pl['mat'][ind][str(lowest_level(pl, ind))] -= 1


def _sell(s, p, m, dcm_tiles):
    drawn, dcm, closed, pl = [], s['dcm'], the_map(s).dcm_x, s['players'][p]
    for sale in m['sales']:
        mill = s['board'][sale['mill'][0]][sale['mill'][1]]
        if 'port' in sale:
            flip(s, s['board'][sale['port'][0]][sale['port'][1]])
            flip(s, mill)
            continue
        if dcm['pos'] >= closed: break
        if len(dcm_tiles) > len(drawn):
            value = dcm_tiles[len(drawn)]
            if value in dcm['pile']: dcm['pile'].remove(value)
        else: value = dcm['pile'].pop()
        drawn.append(value)
        dcm['discards'].append(value)
        dcm['pos'] = min(closed, dcm['pos'] - value)
        if dcm['pos'] >= closed: break  # the market closes: the mill is not sold
        pl['incomeSpace'] = min(MAX_SPACE, pl['incomeSpace'] + the_map(s).dcm_track[dcm['pos']])
        flip(s, mill)
    return drawn


# --- Turns, rounds and eras ---------------------------------------------------------------------------------------------
def _end_turn(s):
    pl = s['players'][current_player(s)]
    while len(pl['hand']) < D.HAND_SIZE and s['deck']: pl['hand'].append(s['deck'].pop())
    s['turnIdx'] += 1
    if s['turnIdx'] >= len(s['players']): _end_round(s)
    else: s['actionsLeft'] = 1 if s['era'] == 'canal' and s['round'] == 1 else 2


def _end_round(s):
    s['turnOrder'] = sorted(s['turnOrder'], key=lambda p: s['players'][p]['spent'])  # least spent first, ties keep their order
    last = not s['deck'] and all(not pl['hand'] for pl in s['players'])
    for pl in s['players']: pl['spent'] = 0
    if not (last and s['era'] == 'rail'):
        for p in range(len(s['players'])): _collect_income(s, p)
    if last: _end_era(s)
    else: s.update(round=s['round'] + 1, turnIdx=0, actionsLeft=2, deckAtRoundStart=len(s['deck']))


def _collect_income(s, p):
    pl = s['players'][p]
    income = income_level(pl['incomeSpace'])
    if income >= 0 or pl['money'] >= -income:
        pl['money'] += income
        return
    # Cannot pay: sell own tiles for half their cost, unflipped and cheapest first; then lose VP.
    owned = [x for x in tiles(s) if x[2]['owner'] == p]
    owned.sort(key=lambda x: (x[2]['flipped'], TILES[x[2]['ind']][x[2]['level']].cost))
    for loc, slot, t in owned:
        if pl['money'] >= -income: break
        pl['money'] += TILES[t['ind']][t['level']].cost // 2
        set_tile(s, loc, slot, None)
    short = -income - pl['money']
    if short > 0:
        pl['money'] = 0
        pl['vp'] = max(0, pl['vp'] - short)
    else: pl['money'] += income


def location_link_value(s, loc):
    ext = the_map(s).external
    return ext[loc] if loc in ext else sum(1 for t in s['board'][loc] if t and t['flipped'])


def _end_era(s):
    m = the_map(s)
    for link, built in zip(m.links, s['links']):
        if built: s['players'][built['owner']]['vp'] += location_link_value(s, link.a) + location_link_value(s, link.b)
    for _, _, t in tiles(s):
        if t['flipped']: s['players'][t['owner']]['vp'] += TILES[t['ind']][t['level']].vp
    s['links'] = [None] * len(m.links)
    for pl in s['players']: pl['linksLeft'] = D.LINK_TILES_PER_PLAYER
    if s['era'] == 'rail':
        for pl in s['players']: pl['vp'] += pl['money'] // 10
        s['gameOver'] = True
        return
    for slots in s['board'].values():
        slots[:] = [None if t and t['level'] == 1 else t for t in slots]
    rng = _rng_for(s)
    s['dcm'] = {'pos': 0, 'pile': shuffle(list(variant(s).dcm_tiles), rng), 'discards': []}
    deck = s['underTile'] + s['deck']
    for pl in s['players']:
        deck += pl['discard']
        pl['discard'] = []
    s['deck'] = ['U'] * len(deck) if s.get('live') else shuffle(deck, rng)  # live game: the real order is unknown
    s['underTile'] = []
    for pl in s['players']: pl['hand'] = _take_top(s['deck'], D.HAND_SIZE)
    s.update(era='rail', round=1, turnIdx=0, actionsLeft=2, deckAtRoundStart=len(s['deck']))
