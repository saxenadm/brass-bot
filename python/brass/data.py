"""Static game data: the Python copy of data.js. python/check_port.py fails if the two differ."""
from collections import namedtuple

COTTON, PORT, SHIPYARD, IRON, COAL = 'cotton', 'port', 'shipyard', 'iron', 'coal'
INDUSTRIES = [COTTON, PORT, SHIPYARD, IRON, COAL]
ANY, CANAL_ONLY, RAIL_ONLY, NEVER = 'any', 'canal', 'rail', 'never'

# cost in £, coal and iron needed, VP, income-track spaces gained, cubes produced, tiles per player, era it can be built in
Tile = namedtuple('Tile', 'cost coal iron vp income cubes count era')
TILES = {
    COTTON: {1: Tile(12, 0, 0, 5, 5, 0, 3, CANAL_ONLY), 2: Tile(14, 1, 0, 5, 4, 0, 3, ANY), 3: Tile(16, 1, 1, 9, 3, 0, 3, ANY), 4: Tile(18, 1, 1, 12, 2, 0, 3, ANY)},
    PORT: {1: Tile(6, 0, 0, 2, 3, 0, 2, CANAL_ONLY), 2: Tile(7, 0, 0, 4, 3, 0, 2, ANY), 3: Tile(8, 0, 0, 6, 4, 0, 2, ANY), 4: Tile(9, 0, 0, 9, 4, 0, 2, ANY)},
    SHIPYARD: {0: Tile(0, 0, 0, 0, 0, 0, 2, NEVER), 1: Tile(16, 1, 1, 10, 2, 0, 2, CANAL_ONLY), 2: Tile(25, 1, 1, 18, 1, 0, 2, RAIL_ONLY)},
    IRON: {1: Tile(5, 1, 0, 3, 3, 4, 1, CANAL_ONLY), 2: Tile(7, 1, 0, 5, 3, 4, 1, ANY), 3: Tile(9, 1, 0, 7, 2, 5, 1, ANY), 4: Tile(12, 1, 0, 9, 1, 6, 1, ANY)},
    COAL: {1: Tile(5, 0, 0, 1, 4, 2, 1, CANAL_ONLY), 2: Tile(7, 0, 0, 2, 7, 3, 2, ANY), 3: Tile(8, 0, 1, 3, 6, 4, 2, ANY), 4: Tile(10, 0, 1, 4, 5, 5, 2, ANY)},
}
MIN_LEVEL = {ind: min(levels) for ind, levels in TILES.items()}
MAX_LEVEL = {ind: max(levels) for ind, levels in TILES.items()}

LINK_COST_CANAL, LINK_COST_RAIL_1, LINK_COST_RAIL_2 = 3, 5, 15
LINK_TILES_PER_PLAYER = 14
EMPTY_MARKET_PRICE = 5
START_INCOME_SPACE = 10
HAND_SIZE = 8

Link = namedtuple('Link', 'a b canal rail', defaults=(True,))


class Map:
    def __init__(self, id, locations, external, trade_icons, links, coal_market, iron_market, dcm_track):
        self.id = id
        self.locations = locations          # building spaces: for each, the industries it accepts
        self.external = external            # off-map places: printed link VP
        self.trade_icons = trade_icons
        self.links = [Link(*l) for l in links]
        self.market = {COAL: coal_market, IRON: iron_market}   # prices, cheapest first; cubes fill the dearest spaces
        self.dcm_track = dcm_track          # Distant Cotton Market income bonuses
        self.dcm_x = len(dcm_track)         # position of the X: market closed
        self.all_locations = [*locations, *external]


_C, _P, _S, _I, _K = [COTTON], [PORT], [SHIPYARD], [IRON], [COAL]
_CP, _CK = [COTTON, PORT], [COTTON, COAL]
_DCM_TRACK = [3, 3, 2, 2, 1, 1, 0, 0]

_ALTERNATE_LOCATIONS = {
    'Barrow-in-Furness': [_S, _I], 'Lancaster': [_P, _CP], 'Fleetwood': [_P], 'Preston': [_CP, _I, _P],
    'Blackburn': [_CK, _CK, _I], 'Burnley': [_CK, _CK], 'Colne': [_C, _C], 'Bury': [_CK, _CK], 'Wigan': [_K, _K],
    'Bolton': [_CK, _CK, _I], 'Manchester': [_CK, _CK, _CK, _I], 'Warrington': [_P, _CK], 'Liverpool': [_P, _P, _S, _P],
}
_FULL_LOCATIONS = {
    'Barrow-in-Furness': [_S, _I], 'Lancaster': [_P, _CP], 'Fleetwood': [_P], 'Preston': [_CP, _I, _P],
    'Blackburn': [_CK, _CK, _I], 'Burnley': [_CK, _CK], 'Colne': [_C, _C], 'Bury': [_CK, _CK],
    'Rochdale': [_CK, _CK, _I], 'Oldham': [_CK, _CK], 'Wigan': [_K, _K], 'Bolton': [_CK, _CK, _I],
    'Manchester': [_CK, _CK, _CK, _I], 'Stockport': [_C, _C], 'Macclesfield': [_C, _C], 'Warrington': [_P, _CK],
    'Liverpool': [_P, _P, _S, _P], 'Birkenhead': [_S], 'Ellesmere Port': [_P],
}
MAPS = {
    'alternate': Map(
        'alternate', _ALTERNATE_LOCATIONS, {'Scotland': 2, 'Yorkshire': 2, 'Blackpool': 2, 'Southport': 2}, {'Scotland', 'Yorkshire'},
        [('Scotland', 'Lancaster', True), ('Lancaster', 'Preston', True), ('Fleetwood', 'Preston', True),
         ('Preston', 'Wigan', True), ('Wigan', 'Liverpool', True), ('Wigan', 'Warrington', True),
         ('Wigan', 'Blackburn', True), ('Blackburn', 'Burnley', True), ('Burnley', 'Colne', True),
         ('Colne', 'Yorkshire', True), ('Bolton', 'Bury', True), ('Bolton', 'Manchester', True),
         ('Bury', 'Manchester', True), ('Warrington', 'Manchester', True),
         ('Barrow-in-Furness', 'Lancaster', False), ('Blackpool', 'Preston', False), ('Preston', 'Southport', False),
         ('Preston', 'Blackburn', False), ('Southport', 'Liverpool', False), ('Southport', 'Wigan', False),
         ('Wigan', 'Bolton', False), ('Blackburn', 'Bolton', False), ('Burnley', 'Bury', False),
         ('Liverpool', 'Warrington', False)],
        [2, 2, 3, 3, 4, 4], [2, 2, 3, 3, 4, 4], _DCM_TRACK),
    'full': Map(
        'full', _FULL_LOCATIONS,
        {'Scotland': 2, 'Yorkshire': 2, 'Blackpool': 2, 'Southport': 2, 'Northwich': 2, 'The Midlands': 2}, {'Scotland', 'Yorkshire', 'The Midlands'},
        [('Barrow-in-Furness', 'Lancaster', False), ('Scotland', 'Lancaster', False), ('Lancaster', 'Preston', True),
         ('Fleetwood', 'Preston', True), ('Blackpool', 'Preston', False), ('Preston', 'Southport', False),
         ('Preston', 'Wigan', True), ('Preston', 'Blackburn', False), ('Southport', 'Wigan', False),
         ('Southport', 'Liverpool', False), ('Wigan', 'Liverpool', True), ('Wigan', 'Blackburn', True),
         ('Wigan', 'Bolton', False), ('Wigan', 'Warrington', True), ('Blackburn', 'Burnley', True),
         ('Blackburn', 'Bolton', False), ('Burnley', 'Colne', True), ('Colne', 'Yorkshire', True),
         ('Burnley', 'Bury', False), ('Bolton', 'Bury', True), ('Bolton', 'Manchester', True),
         ('Bury', 'Manchester', True), ('Bury', 'Rochdale', False), ('Rochdale', 'Yorkshire', True),
         ('Rochdale', 'Oldham', True), ('Oldham', 'Manchester', True), ('Manchester', 'Stockport', True),
         ('Stockport', 'Macclesfield', True), ('Macclesfield', 'The Midlands', True), ('Northwich', 'The Midlands', True),
         ('Ellesmere Port', 'Northwich', True), ('Ellesmere Port', 'Birkenhead', False), ('Liverpool', 'Ellesmere Port', True, False),
         ('Ellesmere Port', 'Warrington', True), ('Liverpool', 'Warrington', False), ('Warrington', 'Manchester', True)],
        [1, 1, 2, 2, 3, 3, 4, 4], [1, 1, 2, 2, 3, 3, 4, 4], _DCM_TRACK),
}


class Variant:
    """A map, player count, deck, starting money and Distant Cotton Market tiles. Cards are 'L:<place>' or 'I:<industry>'."""

    def __init__(self, id, map, players, start_money, locations, industries, dcm_tiles):
        self.id, self.map, self.players, self.start_money, self.dcm_tiles = id, map, players, start_money, dcm_tiles
        self.deck = [f'L:{l}' for l, n in locations.items() for _ in range(n)] + [f'I:{i}' for i, n in industries.items() for _ in range(n)]
        cards = len(self.deck)
        self.rounds = {'canal': 1 + ((cards - players) // players - 1) // 2, 'rail': cards // players // 2}


_ROXLEY_2P_DCM = [-1, -2, -2, -2, -3, -3, -3, -4]
VARIANTS = {v.id: v for v in [
    Variant('alt-2p', 'alternate', 2, 25,
            {'Burnley': 2, 'Colne': 2, 'Barrow-in-Furness': 2, 'Fleetwood': 1, 'Lancaster': 2, 'Blackburn': 2, 'Liverpool': 3,
             'Warrington': 2, 'Preston': 2, 'Bolton': 2, 'Wigan': 1, 'Bury': 1, 'Manchester': 3},
            {IRON: 2, COAL: 4, PORT: 3, SHIPYARD: 1, COTTON: 5}, [-4, -3, -3, -2, -2, -2, -2, -1]),
    Variant('full-2p', 'full', 2, 30,
            {'Birkenhead': 2, 'Ellesmere Port': 1, 'Liverpool': 3, 'Warrington': 2, 'Preston': 3, 'Bolton': 2, 'Wigan': 2, 'Bury': 1,
             'Manchester': 4, 'Oldham': 2, 'Rochdale': 2, 'Stockport': 2, 'Macclesfield': 2},
            {IRON: 3, COAL: 3, PORT: 3, SHIPYARD: 3}, _ROXLEY_2P_DCM),
    Variant('full-3p', 'full', 3, 30,
            {'Barrow-in-Furness': 2, 'Fleetwood': 1, 'Lancaster': 2, 'Blackburn': 2, 'Birkenhead': 2, 'Ellesmere Port': 1, 'Liverpool': 3,
             'Warrington': 2, 'Preston': 3, 'Bolton': 2, 'Wigan': 2, 'Bury': 1, 'Manchester': 4, 'Oldham': 2, 'Rochdale': 2, 'Stockport': 2, 'Macclesfield': 2},
            {IRON: 3, COAL: 4, PORT: 4, SHIPYARD: 3, COTTON: 5}, _ROXLEY_2P_DCM + [0, -2]),
    Variant('full-4p', 'full', 4, 30,
            {'Burnley': 2, 'Colne': 2, 'Barrow-in-Furness': 2, 'Fleetwood': 1, 'Lancaster': 3, 'Blackburn': 2, 'Birkenhead': 2, 'Ellesmere Port': 1,
             'Liverpool': 4, 'Warrington': 2, 'Preston': 3, 'Bolton': 2, 'Wigan': 2, 'Bury': 1, 'Manchester': 4, 'Oldham': 2, 'Rochdale': 2, 'Stockport': 2, 'Macclesfield': 2},
            {IRON: 3, COAL: 4, PORT: 5, SHIPYARD: 3, COTTON: 8}, _ROXLEY_2P_DCM + [0, -2, 0, -1]),
]}
